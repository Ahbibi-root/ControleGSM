import dgram from 'node:dgram';
import os from 'node:os';

function isPrivateIp(ip) {
  if (ip.startsWith('192.168.')) return true;
  if (ip.startsWith('10.')) return true;
  const m = /^172\.(\d+)\./.exec(ip);
  return !!m && Number(m[1]) >= 16 && Number(m[1]) <= 31;
}

/**
 * Finds the IPv4 address of this computer on the local network.
 * The UDP "connect" does not send any packet: it only asks the OS which
 * local interface would be used to reach the outside world.
 */
export async function findLanIp() {
  const override = (process.env.LAN_IP || '').trim();
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(override)) return override;

  const fromRoute = await new Promise((resolve) => {
    try {
      const socket = dgram.createSocket('udp4');
      const timer = setTimeout(() => {
        try { socket.close(); } catch { /* ignore */ }
        resolve(null);
      }, 800);
      socket.on('error', () => {
        clearTimeout(timer);
        try { socket.close(); } catch { /* ignore */ }
        resolve(null);
      });
      socket.connect(53, '8.8.8.8', () => {
        clearTimeout(timer);
        let address = null;
        try { address = socket.address().address; } catch { /* ignore */ }
        try { socket.close(); } catch { /* ignore */ }
        resolve(address);
      });
    } catch {
      resolve(null);
    }
  });

  if (fromRoute && /^\d{1,3}(\.\d{1,3}){3}$/.test(fromRoute) && !fromRoute.startsWith('127.')) {
    return fromRoute;
  }

  const candidates = [];
  for (const [name, entries] of Object.entries(os.networkInterfaces())) {
    for (const entry of entries || []) {
      if (entry.family !== 'IPv4' || entry.internal) continue;
      if (entry.address.startsWith('169.254.')) continue;
      candidates.push({ name, address: entry.address });
    }
  }
  candidates.sort((a, b) => {
    const score = (c) => {
      let s = 0;
      if (isPrivateIp(c.address)) s += 2;
      if (/wi-?fi|wlan|wireless|sans.?fil/i.test(c.name)) s += 2;
      if (/ethernet|eth/i.test(c.name)) s += 1;
      if (/vethernet|virtual|vmware|vbox|hyper-v|wsl|docker|loopback|tailscale|zerotier/i.test(c.name)) s -= 5;
      return s;
    };
    return score(b) - score(a);
  });
  return candidates[0]?.address || null;
}
