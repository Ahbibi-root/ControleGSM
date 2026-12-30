/*
 * Tests d'intégration du serveur Contrôle GSM.
 * Lance une instance isolée (ports et dossier de données temporaires), puis vérifie :
 *  - authentification PC par clé / cookie
 *  - appairage du téléphone par code à 6 chiffres
 *  - envoi de photos et de scans avec jeton Bearer, listes et suppressions côté PC
 *  - ping public / ping avec jeton révoqué
 */
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PC_PORT = 3210 + Math.floor(Math.random() * 200);
const HTTPS_PORT = 3643 + Math.floor(Math.random() * 200);
const PC_BASE = `http://127.0.0.1:${PC_PORT}`;
const HTTPS_BASE = `https://127.0.0.1:${HTTPS_PORT}`;
const DATA_DIR = mkdtempSync(path.join(tmpdir(), 'controle-gsm-test-'));

process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

let child = null;
let pcKey = '';
let cookie = '';
let pairCode = '';
let token = '';
let deviceId = '';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 0, 0, 0, 0]);

async function waitFor(fn, timeoutMs = 12000, label = 'serveur') {
  const start = Date.now();
  let lastErr = null;
  while (Date.now() - start < timeoutMs) {
    try {
      const value = await fn();
      if (value) return value;
    } catch (err) { lastErr = err; }
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error(`${label} indisponible: ${lastErr?.message || ''}`);
}

async function pcFetch(pathname, options = {}) {
  return fetch(`${PC_BASE}${pathname}`, {
    redirect: 'manual',
    ...options,
    headers: { ...(options.headers || {}), ...(cookie ? { Cookie: cookie } : {}) },
  });
}

async function phoneFetch(pathname, options = {}) {
  return fetch(`${HTTPS_BASE}${pathname}`, options);
}

before(async () => {
  child = spawn(process.execPath, ['server/server.js', '--no-open'], {
    cwd: ROOT,
    env: {
      ...process.env,
      PC_PORT: String(PC_PORT),
      HTTPS_PORT: String(HTTPS_PORT),
      CONTROLEGSM_DATA: DATA_DIR,
      LAN_IP: '127.0.0.1',
      NO_OPEN: '1',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  child.stdout.on('data', (d) => { logs += d.toString(); });
  child.stderr.on('data', (d) => { logs += d.toString(); });
  child.on('exit', (code) => { if (code && code !== 0) console.error('server exit', code, logs); });

  await waitFor(async () => {
    const r = await pcFetch('/api/bootstrap');
    return r.status === 401;
  }, 12000, 'serveur PC');

  const cfgPath = path.join(DATA_DIR, 'config.json');
  await waitFor(() => existsSync(cfgPath), 4000, 'config.json');
  pcKey = JSON.parse(readFileSync(cfgPath, 'utf8')).pcKey;

  const login = await fetch(`${PC_BASE}/?key=${encodeURIComponent(pcKey)}`, { redirect: 'manual' });
  assert.equal(login.status, 302);
  const setCookie = login.headers.get('set-cookie') || '';
  cookie = (setCookie.match(/pc_session=[^;]+/) || [''])[0];
  assert.ok(cookie.startsWith('pc_session='), 'cookie de session PC absent');
});

after(() => {
  if (child) {
    try { child.kill(); } catch { /* ignore */ }
  }
  try { rmSync(DATA_DIR, { recursive: true, force: true }); } catch { /* ignore */ }
});

test('PC : accès protégé par clé et cookie', async () => {
  const noAuth = await fetch(`${PC_BASE}/api/bootstrap`, { redirect: 'manual' });
  assert.equal(noAuth.status, 401);
  const html = await fetch(`${PC_BASE}/`, { redirect: 'manual' });
  assert.equal(html.status, 401);
  const body = await html.text();
  assert.match(body, /Contrôle GSM/i);

  const badKey = await fetch(`${PC_BASE}/?key=deadbeef`, { redirect: 'manual' });
  assert.equal(badKey.status, 401);

  const boot = await pcFetch('/api/bootstrap');
  assert.ok(boot.status === 200 || boot.status === 201, `statut bootstrap inattendu: ${boot.status}`);
  const data = await boot.json();
  assert.match(data.pair.code, /^\d{6}$/);
  assert.equal(data.server.lanIp, '127.0.0.1');
  assert.equal(data.server.httpsPort, HTTPS_PORT);
  pairCode = data.pair.code;
  assert.equal(data.devices.length, 0);
});

test('téléphone : appairage par code, erreurs et rotation du code', async () => {
  const bad = await phoneFetch('/api/pair', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: '000000', info: { name: 'Pixel de test', platform: 'android', browser: 'Chrome' } }),
  });
  assert.equal(bad.status, 403);

  const ok = await phoneFetch('/api/pair', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: pairCode, info: { name: 'Pixel de test', platform: 'android', browser: 'Chrome' } }),
  });
  assert.equal(ok.status, 201);
  const data = await ok.json();
  assert.ok(data.token.length >= 32);
  assert.ok(data.deviceId);
  token = data.token;
  deviceId = data.deviceId;

  // Le code est à usage unique : le même code ne doit plus fonctionner.
  const replay = await phoneFetch('/api/pair', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: pairCode, info: {} }),
  });
  assert.equal(replay.status, 403);

  const boot = await pcFetch('/api/bootstrap');
  const bootData = await boot.json();
  assert.equal(bootData.devices.length, 1);
  assert.equal(bootData.devices[0].id, deviceId);
  assert.notEqual(bootData.pair.code, pairCode, 'le code aurait dû tourner après appairage');
});

test('téléphone : ping public, ping avec jeton, rejet des jetons invalides', async () => {
  const pub = await phoneFetch('/api/ping');
  assert.equal(pub.status, 200);
  const good = await phoneFetch('/api/ping', { headers: { Authorization: `Bearer ${token}` } });
  assert.equal(good.status, 200);
  const bad = await phoneFetch('/api/ping', { headers: { Authorization: 'Bearer ' + 'x'.repeat(48) } });
  assert.equal(bad.status, 401);
});

test('photos : envoi brut Bearer, liste PC, fichier, téléchargement, suppression', async () => {
  const noAuth = await phoneFetch('/api/photos/upload?name=a.jpg', {
    method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: JPEG,
  });
  assert.equal(noAuth.status, 401);

  const badType = await phoneFetch('/api/photos/upload?name=a.txt', {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'text/plain' }, body: 'hello',
  });
  assert.equal(badType.status, 415);

  const up1 = await phoneFetch(`/api/photos/upload?name=${encodeURIComponent('صورة العائلة.jpg')}`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'image/jpeg' }, body: JPEG,
  });
  assert.equal(up1.status, 201);
  const p1 = (await up1.json()).photo;
  assert.equal(p1.mime, 'image/jpeg');
  assert.equal(p1.deviceId, deviceId);
  assert.ok(p1.id);

  const up2 = await phoneFetch('/api/photos/upload?name=shot.png', {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'image/png' }, body: PNG,
  });
  assert.equal(up2.status, 201);
  const p2 = (await up2.json()).photo;
  assert.equal(p2.ext, 'png');

  const listRes = await pcFetch('/api/photos');
  assert.equal(listRes.status, 200);
  const list = (await listRes.json()).photos;
  assert.equal(list.length, 2);

  const file = await pcFetch(`/api/photos/${p1.id}/file`);
  assert.equal(file.status, 200);
  const bytes = Buffer.from(await file.arrayBuffer());
  assert.deepEqual(bytes, JPEG);

  const dl = await pcFetch(`/api/photos/${p1.id}/download`);
  assert.equal(dl.status, 200);
  assert.match(dl.headers.get('content-disposition') || '', /attachment/i);

  const del = await pcFetch(`/api/photos/${p1.id}`, { method: 'DELETE' });
  assert.ok(del.status === 200 || del.status === 204);
  const afterDel = (await (await pcFetch('/api/photos')).json()).photos;
  assert.equal(afterDel.length, 1);
  assert.equal(afterDel[0].id, p2.id);
});

test('scans : envoi par lot, métadonnées, suppression par page et par lot', async () => {
  const noAuth = await phoneFetch('/api/scans/upload', {
    method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: JPEG,
  });
  assert.equal(noAuth.status, 401);

  const badType = await phoneFetch('/api/scans/upload', {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'image/gif' }, body: JPEG,
  });
  assert.equal(badType.status, 415);

  const batch = 'batch_test_01';
  const mk = (w, h) => phoneFetch('/api/scans/upload', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'image/jpeg',
      'X-Scan-Batch': batch,
      'X-Scan-Width': String(w),
      'X-Scan-Height': String(h),
    },
    body: JPEG,
  });
  const s1 = await mk(1200, 1700);
  assert.equal(s1.status, 201);
  const scan1 = (await s1.json()).scan;
  assert.equal(scan1.batchId, batch);
  assert.equal(scan1.width, 1200);
  assert.equal(scan1.height, 1700);
  assert.equal(scan1.ext, 'jpg');
  const s2 = await mk(1200, 1700);
  assert.equal(s2.status, 201);
  const scan2 = (await s2.json()).scan;

  const list = (await (await pcFetch('/api/scans')).json()).scans;
  assert.equal(list.length, 2);
  const file = await pcFetch(`/api/scans/${scan1.id}/file`);
  assert.equal(file.status, 200);
  assert.deepEqual(Buffer.from(await file.arrayBuffer()), JPEG);

  const delOne = await pcFetch(`/api/scans/${scan1.id}`, { method: 'DELETE' });
  assert.ok(delOne.status === 200 || delOne.status === 204);
  assert.equal((await (await pcFetch('/api/scans')).json()).scans.length, 1);

  const s3 = await mk(1200, 1700);
  const scan3 = (await s3.json()).scan;
  const delBatch = await pcFetch(`/api/scans/batch/${batch}`, { method: 'DELETE' });
  assert.ok(delBatch.status === 200 || delBatch.status === 204);
  assert.equal((await (await pcFetch('/api/scans')).json()).scans.length, 0);
  assert.ok(scan2.id !== scan3.id);
});

test('téléphone : limite de tentatives d’appairage (429)', async () => {
  let got429 = false;
  for (let i = 0; i < 12; i += 1) {
    const res = await phoneFetch('/api/pair', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: String(100000 + i), info: {} }),
    });
    if (res.status === 429) { got429 = true; break; }
  }
  assert.ok(got429, 'la limite de tentatives devrait répondre 429');
});
