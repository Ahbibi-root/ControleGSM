import fs from 'node:fs';
import path from 'node:path';
import selfsigned from 'selfsigned';

const CERT_DAYS = 365;
const RENEW_BEFORE_MS = 10 * 24 * 60 * 60 * 1000;

/**
 * Makes sure a self-signed certificate exists for localhost and the current
 * LAN IPv4 address. The phone will show a one-time "not private" warning.
 */
export function ensureCertificate(certsDir, lanIp) {
  fs.mkdirSync(certsDir, { recursive: true });
  const certPath = path.join(certsDir, 'cert.pem');
  const keyPath = path.join(certsDir, 'key.pem');
  const metaPath = path.join(certsDir, 'cert.json');

  let meta = null;
  try {
    meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  } catch {
    meta = null;
  }

  const filesExist = fs.existsSync(certPath) && fs.existsSync(keyPath);
  const expired = !meta || !(Number(meta.generatedAt) + Number(meta.days) * 86400000 - RENEW_BEFORE_MS > Date.now());
  const ipChanged = !meta || meta.ip !== lanIp || !Array.isArray(meta.altIps) || !meta.altIps.includes(lanIp);

  if (!filesExist || expired || ipChanged) {
    const altNames = [
      { type: 2, value: 'localhost' },
      { type: 7, ip: '127.0.0.1' },
      { type: 7, ip: '::1' },
    ];
    const altIps = [];
    if (lanIp) {
      altNames.push({ type: 7, ip: lanIp });
      altIps.push(lanIp);
    }

    const pems = selfsigned.generate(
      [
        { name: 'commonName', value: 'Controle GSM Local' },
        { name: 'organizationName', value: 'Controle GSM' },
      ],
      {
        days: CERT_DAYS,
        keySize: 2048,
        algorithm: 'sha256',
        extensions: [
          { name: 'basicConstraints', cA: false },
          { name: 'keyUsage', digitalSignature: true, keyEncipherment: true },
          { name: 'extKeyUsage', serverAuth: true },
          { name: 'subjectAltName', altNames },
        ],
      },
    );

    fs.writeFileSync(certPath, pems.cert, { encoding: 'utf8', mode: 0o600 });
    fs.writeFileSync(keyPath, pems.private, { encoding: 'utf8', mode: 0o600 });
    meta = { ip: lanIp, altIps, generatedAt: Date.now(), days: CERT_DAYS };
    fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2), 'utf8');
    return { cert: pems.cert, key: pems.private, regenerated: true };
  }

  return {
    cert: fs.readFileSync(certPath, 'utf8'),
    key: fs.readFileSync(keyPath, 'utf8'),
    regenerated: false,
  };
}
