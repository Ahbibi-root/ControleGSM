import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { WebSocketServer } from 'ws';

import { findLanIp } from './network.js';
import { Store, PAIR_TTL_MS, PHOTO_MIME, EXT_MIME, MIME_BY_EXT } from './store.js';
import { ensureCertificate } from './cert.js';
import { Hub } from './hub.js';
import {
  parseCookies,
  sendJson,
  sendText,
  readJsonBody,
  isLoopback,
  contentDisposition,
  nowIso,
} from './utils.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const DATA_DIR = process.env.CONTROLEGSM_DATA
  ? path.resolve(process.env.CONTROLEGSM_DATA)
  : path.join(ROOT_DIR, 'data');
const JSPDF_FILE = path.join(ROOT_DIR, 'node_modules', 'jspdf', 'dist', 'jspdf.umd.min.js');

const PC_PORT = envPort('PC_PORT', 3000);
const HTTPS_PORT = envPort('HTTPS_PORT', 3443);
const PC_COOKIE = 'pc_session';
const MAX_PHOTO_BYTES = 60 * 1024 * 1024;
const MAX_SCAN_BYTES = 25 * 1024 * 1024;
const NO_OPEN = process.argv.includes('--no-open') || process.env.NO_OPEN === '1';

function envPort(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value > 0 && value < 65536 ? value : fallback;
}

const CSP = [
  "default-src 'self'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "connect-src 'self' ws: wss:",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self'",
  "worker-src 'self' blob:",
  "font-src 'self' data:",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
  "form-action 'self'",
].join('; ');

const STATIC_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
};

const MIME = {
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  avif: 'image/avif',
  gif: 'image/gif',
  bmp: 'image/bmp',
  heic: 'image/heic',
  heif: 'image/heif',
};

function fail(code, message) {
  const err = new Error(message || code);
  err.code = code;
  return err;
}

function decodePathname(rawPathname) {
  try {
    return decodeURIComponent(rawPathname);
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------ bootstrap
const lanIp = await findLanIp();
if (!lanIp) {
  console.error('\n[ERREUR] Aucune adresse IPv4 locale trouvee. Connectez le PC au Wi-Fi puis relancez.\n');
  process.exit(1);
}

const store = new Store({ rootDir: ROOT_DIR, dataDir: DATA_DIR });
const cert = ensureCertificate(store.certsDir, lanIp);

let pairPayload = null;
let pairTimer = null;
let pairChain = Promise.resolve();

function buildPairPayload() {
  return (async () => {
    const pair = store.config.pair;
    const url = `https://${lanIp}:${HTTPS_PORT}/phone?pair=${pair.code}`;
    const qr = await QRCode.toDataURL(url, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 480,
      color: { dark: '#0b1220', light: '#ffffff' },
    });
    return { code: pair.code, expiresAt: pair.expiresAt, url, qr };
  })();
}

async function getPair() {
  const current = store.config.pair;
  if (!pairPayload || pairPayload.code !== current.code || pairPayload.expiresAt !== current.expiresAt) {
    pairPayload = await buildPairPayload();
  }
  return pairPayload;
}

function schedulePairTimer() {
  if (pairTimer) clearTimeout(pairTimer);
  const delay = Math.max(1500, store.config.pair.expiresAt - Date.now() + 150);
  pairTimer = setTimeout(() => {
    requestRotatePair(true).catch((err) => console.error('[pair] rotation error:', err.message));
  }, delay);
}

async function rotatePairNow(broadcast) {
  store.regeneratePair();
  pairPayload = await buildPairPayload();
  schedulePairTimer();
  if (broadcast) hub.broadcastPC({ type: 'pair', pair: pairPayload });
  return pairPayload;
}

function requestRotatePair(broadcast = true) {
  pairChain = pairChain.then(() => rotatePairNow(broadcast)).catch((err) => {
    console.error('[pair] rotation error:', err.message);
  });
  return pairChain;
}

const hub = new Hub({
  store,
  getPair,
  onPairRegenerate: () => requestRotatePair(true),
});

// ------------------------------------------------------------- HTTP helpers
function setSecurityHeaders(res, isHtml = false) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (isHtml) res.setHeader('Content-Security-Policy', CSP);
}

async function serveFile(res, filePath, { status = 200, headers = {}, req = null } = {}) {
  let stat;
  try {
    stat = await fsp.stat(filePath);
  } catch {
    sendText(res, 404, 'Not found');
    return;
  }
  if (!stat.isFile()) {
    sendText(res, 404, 'Not found');
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  const type = STATIC_TYPES[ext] || 'application/octet-stream';
  const isHtml = ext === '.html';
  setSecurityHeaders(res, isHtml);
  res.writeHead(status, {
    'Content-Type': type,
    'Content-Length': stat.size,
    'Cache-Control': isHtml ? 'no-store' : 'no-cache',
    ...headers,
  });
  if (req && req.method === 'HEAD') {
    res.end();
    return;
  }
  await new Promise((resolve) => {
    const stream = fs.createReadStream(filePath);
    stream.on('error', () => {
      if (!res.headersSent) sendText(res, 500, 'Read error');
      else res.end();
      resolve();
    });
    stream.on('end', resolve);
    res.on('close', resolve);
    stream.pipe(res);
  });
}

function resolvePublicFile(pathname) {
  if (pathname === '/vendor/jspdf.umd.min.js') {
    return JSPDF_FILE;
  }
  if (!(pathname.startsWith('/css/') || pathname.startsWith('/js/') || pathname.startsWith('/assets/'))) {
    return null;
  }
  if (pathname.includes('\0') || pathname.includes('\\')) return null;
  const rel = path.posix.normalize(pathname).replace(/^\/+/, '');
  if (rel.startsWith('..') || rel.split('/').includes('..')) return null;
  const full = path.resolve(PUBLIC_DIR, rel);
  const rootWithSep = PUBLIC_DIR.endsWith(path.sep) ? PUBLIC_DIR : PUBLIC_DIR + path.sep;
  if (!full.startsWith(rootWithSep)) return null;
  return full;
}

function servePublic(res, relPath, options = {}) {
  return serveFile(res, path.join(PUBLIC_DIR, relPath), options);
}

function pcAuthenticated(req) {
  const cookies = parseCookies(req.headers.cookie);
  return store.isValidPcSession(cookies[PC_COOKIE] || '');
}

function bearerDevice(req) {
  const header = String(req.headers.authorization || '');
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) return null;
  return store.findDeviceByToken(match[1].trim());
}

function readBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length']);
    if (Number.isFinite(declared) && declared > maxBytes) {
      reject(fail('TOO_LARGE'));
      return;
    }
    let total = 0;
    let settled = false;
    const chunks = [];
    req.on('data', (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        settled = true;
        chunks.length = 0;
        reject(fail('TOO_LARGE'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks, total));
    });
    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

function handleBodyError(res, err) {
  if (err?.code === 'TOO_LARGE') {
    res.setHeader('Connection', 'close');
    sendJson(res, 413, { error: 'too_large', message: 'الملف أكبر من الحجم المسموح به.' });
    return true;
  }
  if (err?.code === 'INVALID_JSON') {
    sendJson(res, 400, { error: 'invalid_json' });
    return true;
  }
  if (err?.code === 'PAYLOAD_TOO_LARGE') {
    res.setHeader('Connection', 'close');
    sendJson(res, 413, { error: 'too_large' });
    return true;
  }
  return false;
}

// -------------------------------------------------------- pair rate limiting
const pairFailures = new Map();
const PAIR_WINDOW_MS = 5 * 60 * 1000;
const PAIR_MAX_FAILURES = 8;

function pairBlocked(ip) {
  const item = pairFailures.get(ip);
  if (!item) return false;
  if (Date.now() > item.resetAt) {
    pairFailures.delete(ip);
    return false;
  }
  return item.count >= PAIR_MAX_FAILURES;
}

function registerPairFailure(ip) {
  const now = Date.now();
  const item = pairFailures.get(ip);
  if (!item || now > item.resetAt) {
    pairFailures.set(ip, { count: 1, resetAt: now + PAIR_WINDOW_MS });
  } else {
    item.count += 1;
  }
  if (pairFailures.size > 500) {
    for (const [key, value] of pairFailures) {
      if (now > value.resetAt) pairFailures.delete(key);
    }
  }
}

// ----------------------------------------------------------------- PC server
async function handlePcApi(req, res, url, pathname) {
  const method = req.method || 'GET';

  if (pathname === '/api/bootstrap' && method === 'GET') {
    const pair = await getPair();
    sendJson(res, 200, {
      pair,
      devices: hub.getDevices(),
      server: { lanIp, httpsPort: HTTPS_PORT, now: Date.now() },
    });
    return;
  }

  // ----- Photos
  if (pathname === '/api/photos' && method === 'GET') {
    sendJson(res, 200, { photos: store.listPhotos() });
    return;
  }

  let m = /^\/api\/photos\/([a-f0-9]{8,32})(?:\/(file|download))?$/.exec(pathname);
  if (m) {
    const photo = store.getPhoto(m[1]);
    const action = m[2] || '';
    if (!action && method === 'DELETE') {
      const removed = store.removePhoto(m[1]);
      if (!removed) {
        sendJson(res, 404, { error: 'not_found' });
        return;
      }
      hub.broadcastPC({ type: 'photos:changed' });
      sendJson(res, 200, { ok: true, removed });
      return;
    }
    if ((action === 'file' || action === 'download') && method === 'GET') {
      if (!photo) {
        sendJson(res, 404, { error: 'not_found' });
        return;
      }
      const filePath = path.join(store.photosDir, photo.file);
      const inline = action === 'file';
      await serveFile(res, filePath, {
        headers: {
          'Content-Type': photo.mime || MIME[photo.ext] || 'application/octet-stream',
          'Content-Disposition': contentDisposition(inline ? 'inline' : 'attachment', photo.name || `photo.${photo.ext}`),
          'Cache-Control': inline ? 'private, max-age=86400, immutable' : 'no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      });
      return;
    }
    sendJson(res, 405, { error: 'method_not_allowed' });
    return;
  }

  // ----- Scans
  if (pathname === '/api/scans' && method === 'GET') {
    sendJson(res, 200, { scans: store.listScans() });
    return;
  }

  m = /^\/api\/scans\/batch\/([a-zA-Z0-9_-]{1,64})$/.exec(pathname);
  if (m && method === 'DELETE') {
    const removed = store.removeScanBatch(m[1]);
    if (!removed.length) {
      sendJson(res, 404, { error: 'not_found' });
      return;
    }
    hub.broadcastPC({ type: 'scans:changed' });
    sendJson(res, 200, { ok: true, removed: removed.length });
    return;
  }

  m = /^\/api\/scans\/([a-f0-9]{8,32})(?:\/(file|download))?$/.exec(pathname);
  if (m) {
    const scan = store.getScan(m[1]);
    const action = m[2] || '';
    if (!action && method === 'DELETE') {
      const removed = store.removeScan(m[1]);
      if (!removed) {
        sendJson(res, 404, { error: 'not_found' });
        return;
      }
      hub.broadcastPC({ type: 'scans:changed' });
      sendJson(res, 200, { ok: true, removed });
      return;
    }
    if ((action === 'file' || action === 'download') && method === 'GET') {
      if (!scan) {
        sendJson(res, 404, { error: 'not_found' });
        return;
      }
      const filePath = path.join(store.scansDir, scan.file);
      const inline = action === 'file';
      await serveFile(res, filePath, {
        headers: {
          'Content-Type': scan.mime || MIME[scan.ext] || 'application/octet-stream',
          'Content-Disposition': contentDisposition(inline ? 'inline' : 'attachment', scan.name || `scan.${scan.ext}`),
          'Cache-Control': inline ? 'private, max-age=86400, immutable' : 'no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      });
      return;
    }
    sendJson(res, 405, { error: 'method_not_allowed' });
    return;
  }

  sendJson(res, 404, { error: 'not_found' });
}

async function handlePcRequest(req, res) {
  const url = new URL(req.url || '/', `http://localhost:${PC_PORT}`);
  const pathname = decodePathname(url.pathname);
  if (!pathname) {
    sendText(res, 400, 'Bad request');
    return;
  }
  const method = req.method || 'GET';

  if (pathname === '/favicon.ico') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (pathname === '/' && method === 'GET') {
    const key = url.searchParams.get('key');
    if (key) {
      if (store.isValidPcKey(key)) {
        res.writeHead(302, {
          Location: '/',
          'Set-Cookie': `${PC_COOKIE}=${store.pcSessionValue}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000`,
          'Cache-Control': 'no-store',
        });
        res.end();
        return;
      }
    }
    if (pcAuthenticated(req)) {
      await servePublic(res, 'index.html', { req });
    } else {
      await servePublic(res, 'locked.html', { status: 401, req });
    }
    return;
  }

  const publicFile = resolvePublicFile(pathname);
  if (publicFile && (method === 'GET' || method === 'HEAD')) {
    await serveFile(res, publicFile, { req });
    return;
  }

  if (pathname.startsWith('/api/')) {
    if (!pcAuthenticated(req)) {
      sendJson(res, 401, { error: 'unauthorized' });
      return;
    }
    await handlePcApi(req, res, url, pathname);
    return;
  }

  sendText(res, 404, 'Not found');
}

// -------------------------------------------------------------- HTTPS server
async function handlePair(req, res) {
  const ip = String(req.socket.remoteAddress || 'unknown');
  if (pairBlocked(ip)) {
    sendJson(res, 429, { error: 'too_many_attempts', message: 'محاولات كثيرة غير صحيحة. انتظر دقيقة ثم أعد المحاولة.' });
    return;
  }
  let body;
  try {
    body = await readJsonBody(req, 16 * 1024);
  } catch (err) {
    if (handleBodyError(res, err)) return;
    throw err;
  }
  const code = String(body.code ?? '').trim();
  if (!store.consumePairCode(code)) {
    registerPairFailure(ip);
    sendJson(res, 403, { error: 'invalid_code', message: 'الرمز غير صحيح أو انتهت صلاحيته. اطلب رمزًا جديدًا من الحاسوب.' });
    return;
  }
  pairFailures.delete(ip);
  const info = body.info && typeof body.info === 'object' ? body.info : {};
  const { device, token } = store.createDevice({
    name: info.name,
    platform: info.platform,
    browser: info.browser,
  });
  await requestRotatePair(true);
  sendJson(res, 201, {
    deviceId: device.id,
    token,
    name: device.name,
  });
}

async function handlePhotoUpload(req, res, url) {
  const device = bearerDevice(req);
  if (!device) {
    sendJson(res, 401, { error: 'unauthorized', message: 'إعادة الربط مطلوبة.' });
    return;
  }
  const originalName = url.searchParams.get('name') || '';
  let mime = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  if (!mime || mime === 'application/octet-stream') {
    const extGuess = path.extname(originalName).slice(1).toLowerCase();
    mime = EXT_MIME[extGuess] || mime;
  }
  const ext = PHOTO_MIME[mime];
  if (!ext) {
    sendJson(res, 415, { error: 'unsupported_type', message: 'نوع الملف غير مدعوم. اختر صورة.' });
    return;
  }
  let buffer;
  try {
    buffer = await readBody(req, MAX_PHOTO_BYTES);
  } catch (err) {
    if (handleBodyError(res, err)) return;
    throw err;
  }
  if (!buffer.length) {
    sendJson(res, 400, { error: 'empty_file' });
    return;
  }
  const normalizedMime = mime === 'image/jpg' || mime === 'image/pjpeg' ? 'image/jpeg' : mime;
  const photo = store.addPhoto({ buffer, originalName, mime: normalizedMime, ext, device });
  store.touchDevice(device.id);
  hub.broadcastPC({ type: 'photos:changed' });
  sendJson(res, 201, { photo });
}

async function handleScanUpload(req, res, url) {
  const device = bearerDevice(req);
  if (!device) {
    sendJson(res, 401, { error: 'unauthorized', message: 'إعادة الربط مطلوبة.' });
    return;
  }
  let mime = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  const allowed = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
  if (!allowed[mime]) {
    sendJson(res, 415, { error: 'unsupported_type', message: 'صيغة الصفحة الممسوحة غير مدعومة.' });
    return;
  }
  let buffer;
  try {
    buffer = await readBody(req, MAX_SCAN_BYTES);
  } catch (err) {
    if (handleBodyError(res, err)) return;
    throw err;
  }
  if (!buffer.length) {
    sendJson(res, 400, { error: 'empty_file' });
    return;
  }
  const width = Number(req.headers['x-scan-width']);
  const height = Number(req.headers['x-scan-height']);
  const batchId = String(req.headers['x-scan-batch'] || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  const scan = store.addScan({
    buffer,
    ext: allowed[mime],
    mime,
    device,
    batchId,
    width: Number.isFinite(width) ? width : null,
    height: Number.isFinite(height) ? height : null,
  });
  store.touchDevice(device.id);
  hub.broadcastPC({ type: 'scans:changed' });
  sendJson(res, 201, { scan });
}

async function handleHttpsApi(req, res, url, pathname) {
  const method = req.method || 'GET';
  if (pathname === '/api/ping' && method === 'GET') {
    // Ping public, mais si un jeton d'appareil est fourni il doit être valide :
    // le téléphone s'en sert pour détecter une révocation / un serveur réinitialisé.
    const auth = req.headers.authorization;
    if (auth && !bearerDevice(req)) {
      sendJson(res, 401, { error: 'unauthorized' });
      return;
    }
    sendJson(res, 200, { ok: true, time: Date.now() });
    return;
  }
  if (pathname === '/api/pair') {
    if (method !== 'POST') {
      sendJson(res, 405, { error: 'method_not_allowed' });
      return;
    }
    await handlePair(req, res);
    return;
  }
  if (pathname === '/api/photos/upload') {
    if (method !== 'POST') {
      sendJson(res, 405, { error: 'method_not_allowed' });
      return;
    }
    await handlePhotoUpload(req, res, url);
    return;
  }
  if (pathname === '/api/scans/upload') {
    if (method !== 'POST') {
      sendJson(res, 405, { error: 'method_not_allowed' });
      return;
    }
    await handleScanUpload(req, res, url);
    return;
  }
  sendJson(res, 404, { error: 'not_found' });
}

async function handleHttpsRequest(req, res) {
  const url = new URL(req.url || '/', `https://localhost:${HTTPS_PORT}`);
  const pathname = decodePathname(url.pathname);
  if (!pathname) {
    sendText(res, 400, 'Bad request');
    return;
  }
  const method = req.method || 'GET';

  if (pathname === '/favicon.ico') {
    res.writeHead(204);
    res.end();
    return;
  }
  if (pathname === '/' || pathname === '/phone/' || pathname === '/phone') {
    if (method !== 'GET' && method !== 'HEAD') {
      sendText(res, 405, 'Method not allowed');
      return;
    }
    await servePublic(res, 'phone.html', { req });
    return;
  }

  const publicFile = resolvePublicFile(pathname);
  if (publicFile && (method === 'GET' || method === 'HEAD')) {
    await serveFile(res, publicFile, { req });
    return;
  }

  if (pathname.startsWith('/api/')) {
    await handleHttpsApi(req, res, url, pathname);
    return;
  }

  sendText(res, 404, 'Not found');
}

// ------------------------------------------------------------------ servers
const pcServer = http.createServer((req, res) => {
  handlePcRequest(req, res).catch((err) => {
    console.error('[PC]', err);
    if (!res.headersSent) sendJson(res, 500, { error: 'server_error' });
    else res.end();
  });
});

const httpsServer = https.createServer({ key: cert.key, cert: cert.cert }, (req, res) => {
  handleHttpsRequest(req, res).catch((err) => {
    console.error('[HTTPS]', err);
    if (!res.headersSent) sendJson(res, 500, { error: 'server_error' });
    else res.end();
  });
});

const pcWss = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 });
const phoneWss = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 });

pcWss.on('connection', (ws) => {
  hub.handlePcSocket(ws).catch((err) => {
    console.error('[WS PC]', err);
    try { ws.close(1011, 'error'); } catch { /* ignore */ }
  });
});

phoneWss.on('connection', (ws, device) => {
  hub.handlePhoneSocket(ws, device);
});

pcServer.on('upgrade', (req, socket, head) => {
  let url;
  try {
    url = new URL(req.url || '/', `http://localhost:${PC_PORT}`);
  } catch {
    socket.destroy();
    return;
  }
  if (url.pathname !== '/ws' || !pcAuthenticated(req)) {
    socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
    socket.destroy();
    return;
  }
  pcWss.handleUpgrade(req, socket, head, (ws) => pcWss.emit('connection', ws, req));
});

httpsServer.on('upgrade', (req, socket, head) => {
  let url;
  try {
    url = new URL(req.url || '/', `https://localhost:${HTTPS_PORT}`);
  } catch {
    socket.destroy();
    return;
  }
  if (url.pathname !== '/ws') {
    socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
    socket.destroy();
    return;
  }
  const token = url.searchParams.get('token') || '';
  const device = store.findDeviceByToken(token);
  if (!device) {
    socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
    socket.destroy();
    return;
  }
  phoneWss.handleUpgrade(req, socket, head, (ws) => phoneWss.emit('connection', ws, device));
});

// ------------------------------------------------------------------ startup
function listen(server, port, host) {
  return new Promise((resolve, reject) => {
    const onError = (err) => {
      server.off('listening', onListening);
      reject(err);
    };
    const onListening = () => {
      server.off('error', onError);
      resolve();
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, host);
  });
}

function openBrowser(url) {
  try {
    if (process.platform === 'win32') {
      spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
    }
  } catch {
    // Opening the browser is a convenience; the URL is printed below.
  }
}

try {
  await listen(pcServer, PC_PORT, '127.0.0.1');
  await listen(httpsServer, HTTPS_PORT, '0.0.0.0');
} catch (err) {
  if (err.code === 'EADDRINUSE') {
    console.error(`\n[ERREUR] Un port est deja utilise (PC: ${PC_PORT}, HTTPS: ${HTTPS_PORT}).`);
    console.error('Fermez l\'autre programme (ou une autre instance de Controle GSM) puis relancez start.bat.\n');
  } else {
    console.error('[ERREUR] Impossible de demarrer les serveurs :', err.message);
  }
  process.exit(1);
}

await getPair();
schedulePairTimer();

const heartbeatTimer = setInterval(() => hub.heartbeat(), 25000);
heartbeatTimer.unref?.();

const pcUrl = `http://localhost:${PC_PORT}/?key=${encodeURIComponent(store.config.pcKey)}`;
const phoneUrl = `https://${lanIp}:${HTTPS_PORT}/phone`;

console.log('');
console.log('  ===============================================================');
console.log('     Controle GSM - serveur local demarre');
console.log('  ===============================================================');
console.log(`  PC (navigateur)  : http://localhost:${PC_PORT}`);
console.log(`  Telephone        : ${phoneUrl}`);
console.log(`  Reseau local     : ${lanIp}  |  Certificat HTTPS ${cert.regenerated ? 'genere' : 'charge'}`);
console.log('  ---------------------------------------------------------------');
console.log('  Le code QR de liaison et le code a 6 chiffres sont dans le tableau de bord.');
console.log('  Autorisez Node.js dans le pare-feu Windows (reseau prive) si demande.');
console.log('');

if (!NO_OPEN) {
  setTimeout(() => openBrowser(pcUrl), 400);
}

let shuttingDown = false;
function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  clearInterval(heartbeatTimer);
  if (pairTimer) clearTimeout(pairTimer);
  hub.closeAll();
  try { pcServer.close(); } catch { /* ignore */ }
  try { httpsServer.close(); } catch { /* ignore */ }
  try { pcWss.close(); } catch { /* ignore */ }
  try { phoneWss.close(); } catch { /* ignore */ }
  setTimeout(() => process.exit(0), 400).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.on('SIGBREAK', shutdown);

// Helpful, non-fatal guards: a single bad request must never kill the LAN server.
process.on('unhandledRejection', (reason) => {
  console.error('[unhandledRejection]', reason);
});
process.on('uncaughtException', (err) => {
  console.error('[uncaughtException]', err);
});
