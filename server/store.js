import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { randomId, randomToken, safeEqual, sanitizeDisplayName, sanitizeFilename, sha256 } from './utils.js';

export const PAIR_TTL_MS = 10 * 60 * 1000;

const DEFAULT_CONFIG = () => ({
  version: 1,
  pcKey: randomToken(24),
  pair: null,
  devices: [],
});

function readJson(file, fallback) {
  try {
    const raw = fs.readFileSync(file, 'utf8');
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(file, value) {
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

function newPairCode(previous) {
  for (let i = 0; i < 20; i += 1) {
    const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
    if (code !== previous) return code;
  }
  return String(Date.now()).slice(-6);
}

export class Store {
  constructor({ rootDir, dataDir }) {
    this.rootDir = rootDir;
    this.dataDir = dataDir;
    this.certsDir = path.join(dataDir, 'certs');
    this.photosDir = path.join(dataDir, 'photos');
    this.scansDir = path.join(dataDir, 'scans');
    this.configFile = path.join(dataDir, 'config.json');
    this.photosFile = path.join(dataDir, 'photos.json');
    this.scansFile = path.join(dataDir, 'scans.json');

    for (const dir of [this.dataDir, this.certsDir, this.photosDir, this.scansDir]) {
      fs.mkdirSync(dir, { recursive: true });
    }

    this.config = readJson(this.configFile, null) || DEFAULT_CONFIG();
    this.config.version = 1;
    this.config.pcKey ||= randomToken(24);
    this.config.devices = Array.isArray(this.config.devices) ? this.config.devices : [];
    this.config.pair ||= { code: newPairCode(), expiresAt: Date.now() + PAIR_TTL_MS };

    this.photos = readJson(this.photosFile, []);
    if (!Array.isArray(this.photos)) this.photos = [];
    this.scans = readJson(this.scansFile, []);
    if (!Array.isArray(this.scans)) this.scans = [];

    // Drop metadata whose file disappeared (e.g. manual cleanup of data/).
    this.photos = this.photos.filter((p) => p && p.id && fs.existsSync(path.join(this.photosDir, p.file)));
    this.scans = this.scans.filter((s) => s && s.id && fs.existsSync(path.join(this.scansDir, s.file)));

    this.ensurePairValid();
    this.saveConfig();
    this.savePhotos();
    this.saveScans();
  }

  saveConfig() {
    writeJsonAtomic(this.configFile, this.config);
  }

  savePhotos() {
    writeJsonAtomic(this.photosFile, this.photos);
  }

  saveScans() {
    writeJsonAtomic(this.scansFile, this.scans);
  }

  // ----- PC authentication -----
  get pcSessionValue() {
    return sha256(`controle-gsm-pc-session:${this.config.pcKey}`);
  }

  isValidPcKey(key) {
    return typeof key === 'string' && key.length > 0 && safeEqual(key, this.config.pcKey);
  }

  isValidPcSession(value) {
    return typeof value === 'string' && value.length > 0 && safeEqual(value, this.pcSessionValue);
  }

  // ----- Pairing -----
  ensurePairValid() {
    const now = Date.now();
    if (!this.config.pair || typeof this.config.pair.code !== 'string' || !(this.config.pair.expiresAt > now)) {
      this.config.pair = {
        code: newPairCode(this.config.pair?.code),
        expiresAt: now + PAIR_TTL_MS,
      };
      return true;
    }
    return false;
  }

  regeneratePair() {
    this.config.pair = {
      code: newPairCode(this.config.pair?.code),
      expiresAt: Date.now() + PAIR_TTL_MS,
    };
    this.saveConfig();
    return this.config.pair;
  }

  consumePairCode(code) {
    this.ensurePairValid();
    const candidate = String(code ?? '').trim();
    const current = this.config.pair;
    if (!current || !(current.expiresAt > Date.now())) return false;
    if (!/^\d{6}$/.test(candidate)) return false;
    if (!safeEqual(candidate, current.code)) return false;
    // Invalidate immediately; the server generates a fresh code right after.
    current.expiresAt = 0;
    this.saveConfig();
    return true;
  }

  // ----- Devices -----
  createDevice(info = {}) {
    const fallbackName = info.platform === 'ios' ? 'iPhone' : 'هاتف';
    const name = sanitizeDisplayName(info.name, fallbackName);
    const token = randomToken(32);
    const device = {
      id: randomId(6),
      name,
      tokenHash: sha256(token),
      createdAt: new Date().toISOString(),
      lastSeenAt: null,
      info: {
        platform: sanitizeDisplayName(info.platform || '', '').slice(0, 24),
        browser: sanitizeDisplayName(info.browser || '', '').slice(0, 40),
      },
    };
    this.config.devices.push(device);
    this.saveConfig();
    return { device, token };
  }

  findDeviceByToken(token) {
    if (typeof token !== 'string' || token.length < 20 || token.length > 200) return null;
    const hash = sha256(token);
    for (const device of this.config.devices) {
      if (!device?.tokenHash) continue;
      if (safeEqual(hash, device.tokenHash)) return device;
    }
    return null;
  }

  getDevice(id) {
    return this.config.devices.find((d) => d.id === id) || null;
  }

  removeDevice(id) {
    const idx = this.config.devices.findIndex((d) => d.id === id);
    if (idx < 0) return null;
    const [device] = this.config.devices.splice(idx, 1);
    this.saveConfig();
    return device;
  }

  touchDevice(id, iso = new Date().toISOString()) {
    const device = this.getDevice(id);
    if (!device) return;
    device.lastSeenAt = iso;
    this.saveConfig();
  }

  publicDevice(device) {
    return {
      id: device.id,
      name: device.name,
      createdAt: device.createdAt,
      lastSeenAt: device.lastSeenAt,
      platform: device.info?.platform || '',
      browser: device.info?.browser || '',
    };
  }

  // ----- Photos -----
  addPhoto({ buffer, originalName, mime, ext, device }) {
    const id = randomId(10);
    const file = `${id}.${ext}`;
    fs.writeFileSync(path.join(this.photosDir, file), buffer);
    const meta = {
      id,
      file,
      name: sanitizeFilename(originalName, `photo_${Date.now()}.${ext}`),
      mime,
      ext,
      size: buffer.length,
      deviceId: device.id,
      deviceName: device.name,
      createdAt: new Date().toISOString(),
    };
    this.photos.push(meta);
    this.savePhotos();
    return this.publicPhoto(meta);
  }

  publicPhoto(meta) {
    const { file, ...rest } = meta;
    return rest;
  }

  listPhotos() {
    return this.photos
      .slice()
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      .map((p) => this.publicPhoto(p));
  }

  getPhoto(id) {
    return this.photos.find((p) => p.id === id) || null;
  }

  removePhoto(id) {
    const idx = this.photos.findIndex((p) => p.id === id);
    if (idx < 0) return null;
    const [meta] = this.photos.splice(idx, 1);
    this.savePhotos();
    try {
      fs.unlinkSync(path.join(this.photosDir, meta.file));
    } catch {
      // File may already be missing; metadata removal is what matters.
    }
    return this.publicPhoto(meta);
  }

  // ----- Scans (document scanner pages) -----
  addScan({ buffer, ext, mime, device, batchId, width, height }) {
    const id = randomId(10);
    const file = `${id}.${ext}`;
    fs.writeFileSync(path.join(this.scansDir, file), buffer);
    const safeBatch = String(batchId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || `batch-${Date.now()}`;
    const stamp = new Date();
    const p = (n) => String(n).padStart(2, '0');
    const name = `scan_${stamp.getFullYear()}${p(stamp.getMonth() + 1)}${p(stamp.getDate())}_${p(stamp.getHours())}${p(stamp.getMinutes())}${p(stamp.getSeconds())}.${ext}`;
    const meta = {
      id,
      file,
      name,
      mime,
      ext,
      size: buffer.length,
      width: Number.isFinite(width) && width > 0 ? Math.round(width) : null,
      height: Number.isFinite(height) && height > 0 ? Math.round(height) : null,
      batchId: safeBatch,
      deviceId: device.id,
      deviceName: device.name,
      createdAt: stamp.toISOString(),
    };
    this.scans.push(meta);
    this.saveScans();
    return this.publicScan(meta);
  }

  publicScan(meta) {
    const { file, ...rest } = meta;
    return rest;
  }

  listScans() {
    // Oldest first inside a batch (page order), batches appear newest first on the client.
    return this.scans
      .slice()
      .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
      .map((s) => this.publicScan(s));
  }

  getScan(id) {
    return this.scans.find((s) => s.id === id) || null;
  }

  removeScan(id) {
    const idx = this.scans.findIndex((s) => s.id === id);
    if (idx < 0) return null;
    const [meta] = this.scans.splice(idx, 1);
    this.saveScans();
    try {
      fs.unlinkSync(path.join(this.scansDir, meta.file));
    } catch {
      // ignore
    }
    return this.publicScan(meta);
  }

  removeScanBatch(batchId) {
    const removed = [];
    for (let i = this.scans.length - 1; i >= 0; i -= 1) {
      if (this.scans[i].batchId === batchId) {
        const [meta] = this.scans.splice(i, 1);
        try {
          fs.unlinkSync(path.join(this.scansDir, meta.file));
        } catch {
          // ignore
        }
        removed.push(this.publicScan(meta));
      }
    }
    if (removed.length) this.saveScans();
    return removed;
  }
}

export const PHOTO_MIME = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/pjpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/bmp': 'bmp',
  'image/avif': 'avif',
  'image/heic': 'heic',
  'image/heif': 'heif',
};

export const EXT_MIME = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
  avif: 'image/avif',
  heic: 'image/heic',
  heif: 'image/heif',
};

export const MIME_BY_EXT = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
  avif: 'image/avif',
  heic: 'image/heic',
  heif: 'image/heif',
};
