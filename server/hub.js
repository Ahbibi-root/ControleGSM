import { sanitizeDisplayName } from './utils.js';

const QUALITIES = new Set(['480p', '720p', '1080p', 'max']);
const ACTIONS = new Set(['camera', 'mic', 'torch', 'switch-camera', 'quality']);

function parseMessage(raw) {
  try {
    const text = typeof raw === 'string' ? raw : raw.toString('utf8');
    if (text.length > 256 * 1024) return null;
    const data = JSON.parse(text);
    return data && typeof data === 'object' && !Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}

function safeSend(ws, payload) {
  if (!ws || ws.readyState !== 1) return;
  try {
    ws.send(typeof payload === 'string' ? payload : JSON.stringify(payload));
  } catch {
    // Socket is going away; close handlers will clean up.
  }
}

function sanitizeStatus(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const battery = Number(raw.battery);
  return {
    cameraOn: !!raw.cameraOn,
    micOn: !!raw.micOn,
    facing: raw.facing === 'user' ? 'user' : 'environment',
    torchSupported: !!raw.torchSupported,
    torchOn: !!raw.torchOn,
    quality: QUALITIES.has(raw.quality) ? raw.quality : '1080p',
    purpose: raw.purpose === 'scan' ? 'scan' : 'stream',
    battery: Number.isFinite(battery) && battery >= 0 && battery <= 1 ? Math.round(battery * 100) / 100 : null,
    charging: !!raw.charging,
  };
}

function sanitizeCommand(raw) {
  if (!raw || typeof raw !== 'object' || !ACTIONS.has(raw.action)) return null;
  switch (raw.action) {
    case 'camera':
    case 'mic':
    case 'torch':
      return { action: raw.action, value: !!raw.value };
    case 'switch-camera':
      return { action: 'switch-camera' };
    case 'quality':
      return QUALITIES.has(raw.value) ? { action: 'quality', value: raw.value } : null;
    default:
      return null;
  }
}

export class Hub {
  constructor({ store, getPair, onPairRegenerate }) {
    this.store = store;
    this.getPair = getPair;
    this.onPairRegenerate = onPairRegenerate;
    /** @type {Set<import('ws').WebSocket>} */
    this.pcClients = new Set();
    /** @type {Map<string, {ws: import('ws').WebSocket, status: object|null}>} */
    this.phoneClients = new Map();
  }

  get pcOnline() {
    return this.pcClients.size > 0;
  }

  getDevices() {
    return this.store.config.devices.map((device) => {
      const entry = this.phoneClients.get(device.id);
      return {
        ...this.store.publicDevice(device),
        online: !!entry,
        status: entry?.status || null,
      };
    });
  }

  broadcastPC(payload) {
    const text = JSON.stringify(payload);
    for (const ws of this.pcClients) safeSend(ws, text);
  }

  broadcastPhones(payload) {
    const text = JSON.stringify(payload);
    for (const entry of this.phoneClients.values()) safeSend(entry.ws, text);
  }

  broadcastDevices() {
    this.broadcastPC({ type: 'devices', devices: this.getDevices() });
  }

  notifyPcPresence() {
    this.broadcastPhones({ type: 'pc:presence', online: this.pcOnline });
  }

  attachHeartbeat(ws) {
    ws.isAlive = true;
    ws.on('pong', () => {
      ws.isAlive = true;
    });
  }

  heartbeat() {
    const check = (ws) => {
      if (ws.isAlive === false) {
        try { ws.terminate(); } catch { /* ignore */ }
        return;
      }
      ws.isAlive = false;
      try { ws.ping(); } catch { /* ignore */ }
    };
    for (const ws of this.pcClients) check(ws);
    for (const entry of this.phoneClients.values()) check(entry.ws);
  }

  // ------------------------------------------------------------------ PC side
  async handlePcSocket(ws) {
    this.attachHeartbeat(ws);
    const wasOffline = this.pcClients.size === 0;
    this.pcClients.add(ws);
    if (wasOffline) this.notifyPcPresence();

    let pair = null;
    try {
      pair = await this.getPair();
    } catch (err) {
      console.error('[hub] Impossible de générer le QR code :', err.message);
    }
    if (ws.readyState === 1) {
      safeSend(ws, { type: 'hello', pair, devices: this.getDevices() });
    }

    ws.on('message', async (raw) => {
      const msg = parseMessage(raw);
      if (!msg) return;
      try {
        if (msg.type === 'pair:regenerate') {
          if (typeof this.onPairRegenerate === 'function') await this.onPairRegenerate();
        } else if (msg.type === 'signal') {
          const target = this.phoneClients.get(String(msg.deviceId || ''));
          if (target && msg.data && typeof msg.data === 'object') {
            safeSend(target.ws, { type: 'signal', data: msg.data });
          }
        } else if (msg.type === 'command') {
          const target = this.phoneClients.get(String(msg.deviceId || ''));
          const command = sanitizeCommand(msg.command);
          if (target && command) {
            safeSend(target.ws, { type: 'command', command });
          }
        } else if (msg.type === 'device:remove') {
          const deviceId = String(msg.deviceId || '');
          const removed = this.store.removeDevice(deviceId);
          if (removed) {
            this.revokeDevice(deviceId);
            this.broadcastDevices();
          }
        } else if (msg.type === 'device:rename') {
          const device = this.store.getDevice(String(msg.deviceId || ''));
          if (device) {
            device.name = sanitizeDisplayName(msg.name, device.name);
            this.store.saveConfig();
            const entry = this.phoneClients.get(device.id);
            if (entry) {
              entry.status = entry.status || null;
              safeSend(entry.ws, { type: 'device:renamed', name: device.name });
            }
            this.broadcastDevices();
          }
        }
      } catch (err) {
        console.error('[hub] PC message error:', err.message);
      }
    });

    ws.on('close', () => {
      this.pcClients.delete(ws);
      if (this.pcClients.size === 0) this.notifyPcPresence();
    });
    ws.on('error', () => {
      // 'close' follows and cleans up.
    });
  }

  // --------------------------------------------------------------- Phone side
  handlePhoneSocket(ws, device) {
    this.attachHeartbeat(ws);
    const previous = this.phoneClients.get(device.id);
    if (previous && previous.ws !== ws) {
      safeSend(previous.ws, { type: 'replaced' });
      try { previous.ws.close(4002, 'replaced'); } catch { /* ignore */ }
    }

    const entry = { ws, status: null };
    this.phoneClients.set(device.id, entry);
    this.store.touchDevice(device.id);

    safeSend(ws, {
      type: 'hello',
      device: this.store.publicDevice(device),
      pcOnline: this.pcOnline,
      serverTime: Date.now(),
    });
    this.broadcastDevices();

    ws.on('message', (raw) => {
      const msg = parseMessage(raw);
      if (!msg) return;
      if (msg.type === 'signal') {
        if (msg.data && typeof msg.data === 'object') {
          this.broadcastPC({ type: 'signal', deviceId: device.id, data: msg.data });
        }
      } else if (msg.type === 'status') {
        entry.status = sanitizeStatus(msg.status);
        this.broadcastDevices();
      }
    });

    ws.on('close', () => {
      const current = this.phoneClients.get(device.id);
      if (current && current.ws === ws) {
        this.phoneClients.delete(device.id);
        this.store.touchDevice(device.id);
        this.broadcastDevices();
      }
    });
    ws.on('error', () => {
      // 'close' follows and cleans up.
    });
  }

  revokeDevice(deviceId) {
    const entry = this.phoneClients.get(deviceId);
    if (entry) {
      this.phoneClients.delete(deviceId);
      safeSend(entry.ws, { type: 'revoked' });
      try { entry.ws.close(4001, 'revoked'); } catch { /* ignore */ }
    }
  }

  closeAll() {
    for (const ws of this.pcClients) {
      try { ws.close(1001, 'server_shutdown'); } catch { /* ignore */ }
    }
    for (const entry of this.phoneClients.values()) {
      try { entry.ws.close(1001, 'server_shutdown'); } catch { /* ignore */ }
    }
    this.pcClients.clear();
    this.phoneClients.clear();
  }
}
