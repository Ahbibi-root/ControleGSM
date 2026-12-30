import { mountIconSprite, hydrateIcons, icon } from './icons.js';

mountIconSprite();
hydrateIcons();

// ============================================================================
//  Raccourcis DOM & utilitaires
// ============================================================================
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const el = {
  wsStatus: $('#wsStatus'),
  lanAddress: $('#lanAddress'),
  pairExpiry: $('#pairExpiry'),
  qrFrame: $('#qrFrame'),
  qrImage: $('#qrImage'),
  qrShade: $('#qrShade'),
  pairUrl: $('#pairUrl'),
  pairCode: $('#pairCode'),
  copyPairLink: $('#copyPairLink'),
  regeneratePair: $('#regeneratePair'),
  devicesList: $('#devicesList'),
  deviceCount: $('#deviceCount'),
  activeDeviceChip: $('#activeDeviceChip'),
  activeDeviceDot: $('#activeDeviceDot'),
  activeDeviceName: $('#activeDeviceName'),
  tabs: $$('.tab'),
  panelLive: $('#panel-live'),
  panelScanner: $('#panel-scanner'),
  panelGallery: $('#panel-gallery'),
  scannerBadge: $('#scannerBadge'),
  galleryBadge: $('#galleryBadge'),
  stage: $('#stage'),
  remoteVideo: $('#remoteVideo'),
  stagePlaceholder: $('#stagePlaceholder'),
  liveBadge: $('#liveBadge'),
  audioOnlyPill: $('#audioOnlyPill'),
  scanModePill: $('#scanModePill'),
  resolutionPill: $('#resolutionPill'),
  stageDeviceName: $('#stageDeviceName'),
  recOverlays: $('.rec-overlays'),
  videoRecChip: $('#videoRecChip'),
  audioRecChip: $('#audioRecChip'),
  videoRecTime: $('#videoRecTime'),
  audioRecTime: $('#audioRecTime'),
  audioViz: $('#audioViz'),
  vizBars: $('#vizBars'),
  stageFullscreenBtn: $('#stageFullscreenBtn'),
  btnCamToggle: $('#btnCamToggle'),
  btnMicToggle: $('#btnMicToggle'),
  camToggleLabel: $('#camToggleLabel'),
  micToggleLabel: $('#micToggleLabel'),
  btnSwitchCam: $('#btnSwitchCam'),
  btnTorch: $('#btnTorch'),
  torchLabel: $('#torchLabel'),
  qualitySelect: $('#qualitySelect'),
  btnMute: $('#btnMute'),
  volumeRange: $('#volumeRange'),
  levelMeter: $('#levelMeter'),
  audioPlayLabel: $('#audioPlayLabel'),
  btnRecordVideo: $('#btnRecordVideo'),
  recordVideoLabel: $('#recordVideoLabel'),
  btnSnapshot: $('#btnSnapshot'),
  btnRecordAudio: $('#btnRecordAudio'),
  recordAudioLabel: $('#recordAudioLabel'),
  recordHint: $('#recordHint'),
  scanSummary: $('#scanSummary'),
  scansList: $('#scansList'),
  gallerySearch: $('#gallerySearch'),
  galleryDeviceFilter: $('#galleryDeviceFilter'),
  galleryCount: $('#galleryCount'),
  galleryRefresh: $('#galleryRefresh'),
  galleryGrid: $('#galleryGrid'),
  lightbox: $('#lightbox'),
  lightboxImg: $('#lightboxImg'),
  lightboxFallback: $('#lightboxFallback'),
  lightboxName: $('#lightboxName'),
  lightboxMeta: $('#lightboxMeta'),
  lightboxDownload: $('#lightboxDownload'),
  lightboxDelete: $('#lightboxDelete'),
  lightboxPrev: $('#lightboxPrev'),
  lightboxNext: $('#lightboxNext'),
  lightboxClose: $('#lightboxClose'),
  confirmModal: $('#confirmModal'),
  confirmIcon: $('#confirmIcon'),
  confirmTitle: $('#confirmTitle'),
  confirmMessage: $('#confirmMessage'),
  confirmCancel: $('#confirmCancel'),
  confirmOk: $('#confirmOk'),
  toastStack: $('#toastStack'),
};

const PHOTO_MAX_BYTES = 60 * 1024 * 1024;

const state = {
  ws: null,
  wsConnected: false,
  wsRetryTimer: null,
  wsEverConnected: false,
  wsHadError: false,
  pair: null,
  pairRegenRequested: false,
  pairExpiryTimer: null,
  devices: [],
  selectedDeviceId: null,
  call: null,
  audio: { enabled: false, volume: 0.85 },
  audioRec: null,
  audioSaving: false,
  videoRec: null,
  videoSaving: false,
  videoSavingId: null,
  tab: 'live',
  photos: [],
  photosLoaded: false,
  photosRefreshing: false,
  photosPending: false,
  photosTimer: null,
  newPhotoIds: new Set(),
  gallerySearch: '',
  galleryDeviceFilter: '',
  galleryDeviceSig: '',
  scans: [],
  scansLoaded: false,
  scansRefreshing: false,
  scansPending: false,
  scansTimer: null,
  batches: [],
  lightboxItems: [],
  lightboxIndex: -1,
  confirmResolver: null,
  lastPlaceholderKey: '',
  meterRaf: 0,
  meterLevel: 0,
  pdfBusy: null,
  recSeq: 0,
};

// ============================================================================
//  Utilitaires génériques
// ============================================================================
function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} بايت`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} ك.ب`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} م.ب`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} غ.ب`;
}

const AR_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const pad2 = (n) => String(n).padStart(2, '0');

function formatDateTime(iso, { withTime = true } = {}) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  let text = `${d.getDate()} ${AR_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  if (withTime) text += `، ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  return text;
}

function formatTimeOnly(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function formatTimestampForFile(date = new Date()) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}_${pad2(date.getHours())}-${pad2(date.getMinutes())}-${pad2(date.getSeconds())}`;
}

function formatClock(ms) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  return h > 0 ? `${h}:${pad2(m)}:${pad2(s)}` : `${pad2(m)}:${pad2(s)}`;
}

function pagesLabel(n) {
  if (n === 1) return 'صفحة واحدة';
  if (n === 2) return 'صفحتان';
  if (n >= 3 && n <= 10) return `${n} صفحات`;
  return `${n} صفحة`;
}

function photosLabel(n) {
  if (n === 1) return 'صورة واحدة';
  if (n === 2) return 'صورتان';
  if (n >= 3 && n <= 10) return `${n} صور`;
  return `${n} صورة`;
}

function setBtnIcon(btn, name) {
  const holder = btn.querySelector('span');
  if (holder) holder.innerHTML = icon(name);
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error || new Error('read_error'));
    reader.readAsDataURL(blob);
  });
}

function loadImageSize(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => reject(new Error('image_load_error'));
    img.src = src;
  });
}

function toast(message, type = 'info', iconName = null) {
  const icons = { success: 'check-circle', error: 'alert', info: 'info' };
  const node = document.createElement('div');
  node.className = `toast ${type}`;
  node.setAttribute('role', type === 'error' ? 'alert' : 'status');
  node.innerHTML = `${icon(iconName || icons[type] || 'info')}<span>${esc(message)}</span>`;
  el.toastStack.appendChild(node);
  while (el.toastStack.children.length > 4) el.toastStack.firstElementChild.remove();
  setTimeout(() => {
    node.classList.add('out');
    setTimeout(() => node.remove(), 260);
  }, type === 'error' ? 5600 : 4200);
}

async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

async function apiFetch(url, options = {}) {
  let res;
  try {
    res = await fetch(url, { credentials: 'same-origin', ...options });
  } catch {
    return { ok: false, status: 0, data: null, networkError: true };
  }
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (res.status === 401 && !state.sessionExpiredNotified) {
    state.sessionExpiredNotified = true;
    toast('انتهت صلاحية جلسة الحاسوب. أعد تشغيل start.bat ثم حدّث الصفحة.', 'error');
  }
  return { ok: res.ok, status: res.status, data, networkError: false };
}

// ============================================================================
//  Modale de confirmation
// ============================================================================
function openConfirm({ title, message, confirmText = 'حذف', cancelText = 'إلغاء', iconName = 'trash' }) {
  if (state.confirmResolver) {
    const previous = state.confirmResolver;
    state.confirmResolver = null;
    previous(false);
  }
  return new Promise((resolve) => {
    state.confirmResolver = resolve;
    el.confirmTitle.textContent = title;
    el.confirmMessage.textContent = message;
    el.confirmOk.textContent = confirmText;
    el.confirmCancel.textContent = cancelText;
    const holder = el.confirmIcon.querySelector('span') || el.confirmIcon;
    holder.innerHTML = icon(iconName);
    el.confirmModal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    setTimeout(() => el.confirmCancel.focus(), 30);
  });
}

function closeConfirm(result) {
  if (el.confirmModal.classList.contains('hidden')) return;
  el.confirmModal.classList.add('hidden');
  const resolver = state.confirmResolver;
  state.confirmResolver = null;
  if (!el.lightbox.classList.contains('hidden')) {
    document.body.style.overflow = 'hidden';
  } else {
    document.body.style.overflow = '';
  }
  if (resolver) resolver(result);
}

el.confirmCancel.addEventListener('click', () => closeConfirm(false));
el.confirmOk.addEventListener('click', () => closeConfirm(true));
el.confirmModal.addEventListener('pointerdown', (e) => {
  if (e.target === el.confirmModal) closeConfirm(false);
});

// ============================================================================
//  WebSocket (signalisation, appareils, code d'appairage)
// ============================================================================
function connectWS() {
  clearTimeout(state.wsRetryTimer);
  setWsStatus('connecting');
  let ws;
  try {
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  } catch {
    scheduleWsReconnect();
    return;
  }
  state.ws = ws;
  state.wsHadError = false;

  ws.addEventListener('open', () => {
    if (state.ws !== ws) return;
    state.wsConnected = true;
    setWsStatus('online');
  });

  ws.addEventListener('message', (ev) => {
    if (state.ws !== ws) return;
    let msg;
    try {
      msg = JSON.parse(ev.data);
    } catch {
      return;
    }
    handleWsMessage(msg);
  });

  ws.addEventListener('close', () => {
    if (state.ws !== ws) return;
    state.wsConnected = false;
    state.ws = null;
    if (state.wsEverConnected && !state.sessionExpiredNotified) {
      setWsStatus('offline');
    } else {
      setWsStatus('offline');
    }
    markDevicesOffline();
    closeCall('ws_closed');
    scheduleWsReconnect();
  });

  ws.addEventListener('error', () => {
    state.wsHadError = true;
  });
}

function scheduleWsReconnect() {
  clearTimeout(state.wsRetryTimer);
  state.wsRetryTimer = setTimeout(() => connectWS(), 1800);
}

function sendWs(payload) {
  if (!state.ws || state.ws.readyState !== 1) return false;
  try {
    state.ws.send(JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

function setWsStatus(mode) {
  if (mode === 'online') {
    el.wsStatus.className = 'pill pill-success';
    el.wsStatus.innerHTML = `${icon('wifi')}<span>الخادم متصل</span>`;
    if (!state.wsEverConnected) state.wsEverConnected = true;
  } else if (mode === 'connecting') {
    el.wsStatus.className = 'pill pill-accent';
    el.wsStatus.innerHTML = '<span class="spinner"></span><span>جارٍ الاتصال بالخادم...</span>';
  } else {
    el.wsStatus.className = 'pill pill-danger';
    el.wsStatus.innerHTML = `${icon('wifi-off')}<span>انقطع الاتصال — جارٍ إعادة المحاولة</span>`;
  }
}

function handleWsMessage(msg) {
  switch (msg.type) {
    case 'hello':
      if (msg.pair) updatePair(msg.pair);
      applyDevices(Array.isArray(msg.devices) ? msg.devices : []);
      break;
    case 'pair':
      if (msg.pair) updatePair(msg.pair);
      break;
    case 'devices':
      applyDevices(Array.isArray(msg.devices) ? msg.devices : []);
      break;
    case 'signal':
      handleSignal(msg.deviceId, msg.data);
      break;
    case 'photos:changed':
      requestPhotosRefresh();
      break;
    case 'scans:changed':
      requestScansRefresh();
      break;
    default:
      break;
  }
}

function markDevicesOffline() {
  if (!state.devices.length) return;
  state.devices = state.devices.map((d) => ({ ...d, online: false, status: null }));
  renderDevices();
  renderActiveChip();
  renderLiveUI();
}

// ============================================================================
//  Appairage (QR + code)
// ============================================================================
function updatePair(pair) {
  const previousCode = state.pair?.code;
  state.pair = pair;
  state.pairRegenRequested = false;
  el.qrShade.classList.add('hidden');
  el.qrFrame.classList.remove('is-loading');
  const target = pair.url || '';
  if (target && el.qrImage.dataset.url !== target) {
    el.qrImage.dataset.url = target;
    el.qrFrame.classList.add('is-loading');
    el.qrImage.onload = () => el.qrFrame.classList.remove('is-loading');
    el.qrImage.onerror = () => el.qrFrame.classList.remove('is-loading');
    el.qrImage.src = pair.qr || '';
  }
  el.pairUrl.textContent = target || '—';
  el.pairUrl.title = target;
  el.pairCode.textContent = pair.code || '••••••';
  if (previousCode && previousCode !== pair.code) {
    // Nouveau code : le compte à rebours repart automatiquement.
  }
  tickPairCountdown();
}

function tickPairCountdown() {
  if (!state.pair) return;
  const remaining = state.pair.expiresAt - Date.now();
  if (remaining <= 0) {
    el.pairExpiry.textContent = 'جارٍ التجديد...';
    el.pairExpiry.classList.add('is-expired');
    if (!state.pairRegenRequested) {
      state.pairRegenRequested = true;
      if (!sendWs({ type: 'pair:regenerate' })) state.pairRegenRequested = false;
    }
    return;
  }
  const totalSec = Math.ceil(remaining / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  el.pairExpiry.textContent = `صالِح ${pad2(m)}:${pad2(s)}`;
  if (totalSec < 60) el.pairExpiry.classList.add('is-expired');
  else el.pairExpiry.classList.remove('is-expired');
}

el.regeneratePair.addEventListener('click', () => {
  if (!sendWs({ type: 'pair:regenerate' })) {
    toast('لا يمكن تجديد الرمز الآن: الخادم غير متصل.', 'error');
    return;
  }
  state.pairRegenRequested = true;
  el.qrShade.classList.remove('hidden');
  el.pairExpiry.textContent = 'جارٍ التجديد...';
});

el.copyPairLink.addEventListener('click', async () => {
  const url = state.pair?.url;
  if (!url) return;
  const ok = await copyText(url);
  if (ok) toast('تم نسخ رابط الربط. افتحه في متصفح الهاتف.', 'success', 'link');
  else toast('تعذّر النسخ التلقائي. انسخ الرابط يدويًا.', 'error');
});

// ============================================================================
//  Appareils
// ============================================================================
function applyDevices(devices) {
  const prevIds = new Set(state.devices.map((d) => d.id));
  const hadDevices = state.devices.length > 0;
  state.devices = devices;

  // Un téléphone vient d'être appairé : il devient le téléphone actif.
  const fresh = hadDevices ? devices.find((d) => !prevIds.has(d.id)) : null;
  if (fresh) {
    state.selectedDeviceId = fresh.id;
    persistSelectedDevice();
  }

  ensureSelection();

  // Le téléphone sélectionné est hors ligne alors qu'un autre est en ligne : basculer.
  const selected = getSelectedDevice();
  if (selected && !selected.online) {
    const online = devices.find((d) => d.online);
    if (online && online.id !== selected.id) {
      state.selectedDeviceId = online.id;
      persistSelectedDevice();
    }
  }

  renderDevices();
  renderActiveChip();
  syncCall();
  renderLiveUI();
}

function persistSelectedDevice() {
  if (!state.selectedDeviceId) return;
  try { localStorage.setItem('controle-gsm-selected-device', state.selectedDeviceId); } catch { /* ignore */ }
}

function ensureSelection() {
  if (state.selectedDeviceId && state.devices.some((d) => d.id === state.selectedDeviceId)) return;
  let saved = null;
  try {
    saved = localStorage.getItem('controle-gsm-selected-device');
  } catch {
    saved = null;
  }
  const candidate =
    (saved && state.devices.find((d) => d.id === saved)) ||
    state.devices.find((d) => d.online) ||
    state.devices[0] ||
    null;
  state.selectedDeviceId = candidate ? candidate.id : null;
  persistSelectedDevice();
}

function getSelectedDevice() {
  return state.devices.find((d) => d.id === state.selectedDeviceId) || null;
}

function describeDeviceStatus(dev) {
  if (!dev.online) return 'غير متصل';
  const s = dev.status;
  if (!s || (!s.cameraOn && !s.micOn)) return 'متصل • جاهز';
  if (s.cameraOn && s.micOn) return s.purpose === 'scan' ? 'متصل • مسح ضوئي نشط' : 'متصل • الكاميرا والميكروفون';
  if (s.cameraOn) return s.purpose === 'scan' ? 'متصل • يمسح مستندًا' : 'متصل • الكاميرا تعمل';
  return 'متصل • الميكروفون يعمل';
}

function renderDevices() {
  const onlineCount = state.devices.filter((d) => d.online).length;
  el.deviceCount.textContent = `${onlineCount}/${state.devices.length}`;
  el.deviceCount.title = `${onlineCount} متصل من أصل ${state.devices.length}`;

  if (!state.devices.length) {
    el.devicesList.innerHTML = `
      <div class="devices-empty">
        <span class="de-icon">${icon('smartphone')}</span>
        <b>لا يوجد هاتف مرتبط بعد</b>
        <span>امسح رمز QR الموجود بالأعلى من كاميرا هاتفك لبدء الربط خلال ثوانٍ.</span>
      </div>`;
    return;
  }

  el.devicesList.innerHTML = state.devices.map((dev) => {
    const active = dev.id === state.selectedDeviceId;
    const online = !!dev.online;
    const statusText = describeDeviceStatus(dev);
    return `
      <div class="device-item ${active ? 'is-active' : ''}" data-device-id="${esc(dev.id)}">
        <button class="device-main" type="button" data-action="select" aria-pressed="${active}">
          <span class="device-avatar">
            ${icon('smartphone')}
            <span class="device-online-dot ${online ? 'online' : ''}"></span>
          </span>
          <span class="device-info">
            <span class="device-name">${esc(dev.name || 'هاتف')}</span>
            <span class="device-status ${online ? 'online' : ''}">${esc(statusText)}</span>
          </span>
        </button>
        <button class="device-remove btn btn-icon btn-sm btn-ghost" type="button" data-action="remove" title="إلغاء ربط هذا الهاتف" aria-label="إلغاء ربط ${esc(dev.name || 'الهاتف')}">
          ${icon('trash')}
        </button>
      </div>`;
  }).join('');
}

function renderActiveChip() {
  const dev = getSelectedDevice();
  if (!dev) {
    el.activeDeviceName.textContent = 'لم يتم اختيار هاتف';
    el.activeDeviceDot.className = 'dot';
    return;
  }
  el.activeDeviceName.textContent = dev.online ? dev.name : `${dev.name} • غير متصل`;
  el.activeDeviceDot.className = `dot ${dev.online ? 'online' : ''}`;
}

el.devicesList.addEventListener('click', async (ev) => {
  const item = ev.target.closest('.device-item');
  if (!item) return;
  const deviceId = item.dataset.deviceId;
  const dev = state.devices.find((d) => d.id === deviceId);
  if (!dev) return;
  if (ev.target.closest('[data-action="remove"]')) {
    const ok = await openConfirm({
      title: 'إلغاء ربط الهاتف؟',
      message: `سيتم حذف «${dev.name}» من قائمة الهواتف، وستحتاج إلى مسح رمز QR من جديد لاستعماله مع الحاسوب.`,
      confirmText: 'إلغاء الربط',
      iconName: 'trash',
    });
    if (!ok) return;
    if (!sendWs({ type: 'device:remove', deviceId })) {
      toast('تعذّر إلغاء الربط: الخادم غير متصل.', 'error');
      return;
    }
    toast(`تم إلغاء ربط «${dev.name}».`, 'success', 'smartphone');
    return;
  }
  if (ev.target.closest('[data-action="select"]')) {
    if (state.selectedDeviceId === deviceId) return;
    state.selectedDeviceId = deviceId;
    try { localStorage.setItem('controle-gsm-selected-device', deviceId); } catch { /* ignore */ }
    renderDevices();
    renderActiveChip();
    closeCall('switch_device');
    syncCall();
    renderLiveUI();
  }
});

// ============================================================================
//  WebRTC — le PC est l'offreur (reçoit vidéo + audio du téléphone)
// ============================================================================
function newCallId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function isCallConnected(call = state.call) {
  return !!call && !!call.pc && ['connected', 'completed'].includes(call.pc.connectionState);
}

function safePlayVideo() {
  try {
    const p = el.remoteVideo.play();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch {
    // ignore
  }
}

function syncCall() {
  const dev = getSelectedDevice();
  if (!dev || !dev.online) {
    if (state.call) closeCall('device_offline');
    return;
  }
  if (!state.call || state.call.deviceId !== dev.id) {
    startCall(dev);
  }
}

async function startCall(device) {
  if (!state.wsConnected) return;
  closeCall('restart');
  const call = {
    deviceId: device.id,
    callId: newCallId(),
    pc: null,
    stream: new MediaStream(),
    pendingCandidates: [],
    remoteDescSet: false,
    closed: false,
    retryTimer: null,
    audioGraph: null,
    streamAttached: false,
  };
  state.call = call;
  try {
    const pc = new RTCPeerConnection({ iceServers: [] });
    call.pc = pc;
    pc.addTransceiver('video', { direction: 'recvonly' });
    pc.addTransceiver('audio', { direction: 'recvonly' });

    pc.onicecandidate = (ev) => {
      if (!ev.candidate || call.closed) return;
      sendWs({
        type: 'signal',
        deviceId: call.deviceId,
        data: { callId: call.callId, kind: 'candidate', candidate: ev.candidate.toJSON ? ev.candidate.toJSON() : ev.candidate },
      });
    };

    pc.ontrack = (ev) => {
      if (call.closed || state.call !== call) return;
      const track = ev.track;
      if (!call.stream.getTracks().includes(track)) {
        try { call.stream.addTrack(track); } catch { /* ignore */ }
      }
      if (!call.streamAttached) {
        call.streamAttached = true;
        attachRemoteStream(call);
      }
      if (track.kind === 'audio') {
        ensureAudioGraph();
      }
      if (track.kind === 'video') {
        track.addEventListener('unmute', () => renderLiveUI());
        track.addEventListener('mute', () => renderLiveUI());
        track.addEventListener('ended', () => renderLiveUI());
      }
      renderLiveUI();
    };

    pc.onconnectionstatechange = () => {
      if (call.closed || state.call !== call) return;
      const cs = pc.connectionState;
      if (cs === 'failed') scheduleCallRetry(call, 1200);
      else if (cs === 'disconnected') scheduleCallRetry(call, 3200);
      else if (cs === 'connected') clearTimeout(call.retryTimer);
      renderLiveUI();
    };

    const offer = await pc.createOffer();
    if (call.closed || state.call !== call) return;
    await pc.setLocalDescription(offer);
    if (call.closed || state.call !== call) return;
    const sent = sendWs({
      type: 'signal',
      deviceId: call.deviceId,
      data: { callId: call.callId, kind: 'offer', sdp: pc.localDescription.sdp },
    });
    if (!sent) scheduleCallRetry(call, 1200);
    renderLiveUI();
  } catch (err) {
    console.error('[WebRTC] startCall', err);
    if (state.call === call) scheduleCallRetry(call, 2000);
  }
}

function attachRemoteStream(call) {
  el.remoteVideo.srcObject = call.stream;
  applyAudioPlayback();
  safePlayVideo();
}

function scheduleCallRetry(call, delay = 1500) {
  if (!call || call.closed || state.call !== call) return;
  clearTimeout(call.retryTimer);
  call.retryTimer = setTimeout(() => {
    if (call.closed || state.call !== call) return;
    const dev = getSelectedDevice();
    if (dev && dev.online && state.wsConnected) startCall(dev);
  }, delay);
}

async function handleSignal(deviceId, data) {
  const call = state.call;
  if (!call || call.closed || !data || deviceId !== call.deviceId || data.callId !== call.callId) return;
  try {
    if (data.kind === 'answer') {
      if (call.remoteDescSet) return;
      await call.pc.setRemoteDescription({ type: 'answer', sdp: data.sdp });
      call.remoteDescSet = true;
      const queued = call.pendingCandidates.splice(0);
      for (const candidate of queued) {
        try { await call.pc.addIceCandidate(candidate); } catch { /* ignore obsolete candidate */ }
      }
      renderLiveUI();
    } else if (data.kind === 'candidate' && data.candidate) {
      if (call.remoteDescSet && call.pc.remoteDescription) {
        try { await call.pc.addIceCandidate(data.candidate); } catch { /* ignore */ }
      } else {
        call.pendingCandidates.push(data.candidate);
      }
    }
  } catch (err) {
    console.warn('[WebRTC] signal', err);
  }
}

function closeCall(reason = 'closed') {
  const call = state.call;
  if (!call) return;
  state.call = null;
  call.closed = true;
  clearTimeout(call.retryTimer);

  // Finalise proprement les enregistrements en cours avant de fermer le flux.
  let audioStop = Promise.resolve();
  if (state.audioRec) audioStop = stopAudioRecording();
  if (state.videoRec) stopVideoRecording();

  if (call.pc) {
    try {
      call.pc.onicecandidate = null;
      call.pc.ontrack = null;
      call.pc.onconnectionstatechange = null;
      call.pc.close();
    } catch { /* ignore */ }
  }
  const graph = call.audioGraph;
  call.audioGraph = null;
  audioStop.finally(() => {
    try { graph?.ctx.close(); } catch { /* ignore */ }
  });

  el.remoteVideo.srcObject = null;
  call.stream.getTracks().forEach((t) => { try { t.stop(); } catch { /* ignore */ } });
  state.lastPlaceholderKey = '';
  renderLiveUI();
}

// ============================================================================
//  Audio : lecture sur le PC + graphe WebAudio (vumètre + WAV)
// ============================================================================
function ensureAudioGraph() {
  const call = state.call;
  if (!call || call.closed) return null;
  if (call.audioGraph) return call.audioGraph;
  if (!call.stream.getAudioTracks().length) return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  try {
    const ctx = new Ctx();
    const source = ctx.createMediaStreamSource(call.stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 128;
    analyser.smoothingTimeConstant = 0.76;
    source.connect(analyser);
    const graph = {
      ctx,
      source,
      analyser,
      data: new Uint8Array(analyser.frequencyBinCount),
      workletPromise: null,
    };
    if (ctx.audioWorklet && typeof ctx.audioWorklet.addModule === 'function') {
      graph.workletPromise = ctx.audioWorklet.addModule('/js/wav-worklet.js')
        .then(() => true)
        .catch((err) => {
          console.warn('[WAV] AudioWorklet indisponible', err);
          return false;
        });
    } else {
      graph.workletPromise = Promise.resolve(false);
    }
    call.audioGraph = graph;
    ctx.resume().catch(() => {});
    return graph;
  } catch (err) {
    console.warn('[Audio] AudioContext indisponible', err);
    return null;
  }
}

function primeAudioContext() {
  const graph = state.call?.audioGraph;
  if (graph && graph.ctx.state === 'suspended') graph.ctx.resume().catch(() => {});
}

function applyAudioPlayback() {
  el.remoteVideo.muted = !state.audio.enabled;
  el.remoteVideo.volume = state.audio.volume;
  if (state.audio.enabled) {
    primeAudioContext();
    safePlayVideo();
  }
  updateAudioPlaybackUI();
}

function updateAudioPlaybackUI() {
  const enabled = state.audio.enabled;
  el.btnMute.classList.toggle('is-on', enabled);
  setBtnIcon(el.btnMute, enabled ? 'volume' : 'volume-x');
  el.btnMute.title = enabled ? 'كتم صوت الهاتف على الحاسوب' : 'تشغيل صوت الهاتف على الحاسوب';
  el.audioPlayLabel.textContent = enabled ? 'الصوت مسموع على الحاسوب' : 'الصوت مكتوم';
  el.audioPlayLabel.classList.toggle('is-on', enabled);
}

el.btnMute.addEventListener('click', () => {
  state.audio.enabled = !state.audio.enabled;
  applyAudioPlayback();
});

el.volumeRange.addEventListener('input', () => {
  state.audio.volume = Math.max(0, Math.min(1, Number(el.volumeRange.value) / 100));
  el.remoteVideo.volume = state.audio.volume;
});

// Vumètre : 12 barres animées à partir de l'AnalyserNode.
function initMeter() {
  el.levelMeter.innerHTML = Array.from({ length: 12 }, () => '<span></span>').join('');
  el.levelMeter.classList.add('is-idle');
  el.volumeRange.value = String(Math.round(state.audio.volume * 100));
  el.vizBars.innerHTML = Array.from({ length: 27 }, (_, i) => {
    const dur = (0.75 + ((i * 7) % 9) * 0.07).toFixed(2);
    const delay = (-((i * 13) % 11) * 0.09).toFixed(2);
    return `<span style="animation-duration:${dur}s;animation-delay:${delay}s"></span>`;
  }).join('');
  updateAudioPlaybackUI();
  state.meterRaf = requestAnimationFrame(meterTick);
}

function meterTick(now) {
  let level = 0;
  const call = state.call;
  const graph = call?.audioGraph;
  const dev = getSelectedDevice();
  const active = !!graph && graph.ctx.state === 'running' && isCallConnected(call) && !!dev?.status?.micOn;
  if (active) {
    graph.analyser.getByteFrequencyData(graph.data);
    const bins = Math.min(graph.data.length, 44);
    let sum = 0;
    for (let i = 0; i < bins; i += 1) sum += graph.data[i] * (1 - i / (bins * 1.6));
    const avg = sum / bins / 255;
    level = Math.min(1, Math.pow(avg, 1.25) * 2.4);
  }
  state.meterLevel = active ? level : 0;
  const bars = el.levelMeter.children;
  for (let i = 0; i < bars.length; i += 1) {
    const t = bars.length > 1 ? i / (bars.length - 1) : 0.5;
    const shape = 0.42 + 0.58 * Math.sin(Math.PI * Math.min(1, t + 0.08));
    const wiggle = 0.045 * Math.sin(now / 85 + i * 1.7);
    const value = state.meterLevel > 0
      ? Math.min(1, 0.1 + state.meterLevel * shape * 0.95 + wiggle)
      : 0.1;
    bars[i].style.transform = `scaleY(${Math.max(0.08, value).toFixed(3)})`;
  }
  el.levelMeter.classList.toggle('is-idle', state.meterLevel <= 0.006);
  el.levelMeter.classList.toggle('is-hot', state.meterLevel > 0.58);
  el.levelMeter.classList.toggle('is-clip', state.meterLevel > 0.87);
  state.meterRaf = requestAnimationFrame(meterTick);
}

// ============================================================================
//  Sauvegarde des enregistrements (File System Access API + repli download)
// ============================================================================
class ChunkSaver {
  constructor({ filename, mime, description, extensions }) {
    this.filename = filename;
    this.mime = mime;
    this.description = description;
    this.extensions = extensions;
    this.mode = 'memory';
    this.writable = null;
    this.buffered = [];
    this.queue = Promise.resolve();
    this.error = null;
  }

  async init() {
    if (typeof window.showSaveFilePicker === 'function') {
      try {
        const handle = await window.showSaveFilePicker({
          suggestedName: this.filename,
          types: [{ description: this.description, accept: { [this.mime]: this.extensions } }],
        });
        this.writable = await handle.createWritable();
        this.mode = 'file';
      } catch (err) {
        if (err && err.name === 'AbortError') {
          const e = new Error('user_abort');
          e.code = 'USER_ABORT';
          throw e;
        }
        console.warn('[Saver] Sélecteur de fichier indisponible, repli sur Téléchargements :', err?.name || err);
        this.mode = 'memory';
      }
    }
  }

  write(data) {
    if (this.mode === 'file') {
      this.queue = this.queue
        .then(() => {
          if (this.error) return undefined;
          return this.writable.write(data);
        })
        .catch((err) => { this.error = err; });
    } else {
      this.buffered.push(data);
    }
  }

  async finish() {
    await this.queue;
    if (this.error) throw this.error;
    if (this.mode === 'file') {
      await this.writable.close();
      return { mode: 'file' };
    }
    const blob = new Blob(this.buffered, { type: this.mime });
    triggerDownload(blob, this.filename);
    return { mode: 'download' };
  }

  async abort() {
    if (this.mode === 'file' && this.writable) {
      try { await this.writable.abort(); } catch { /* ignore */ }
    }
    this.buffered = [];
  }
}

function buildWavHeader(sampleRate, dataBytes, channels = 1, bitsPerSample = 16) {
  const buffer = new ArrayBuffer(44);
  const view = new DataView(buffer);
  const writeStr = (offset, text) => {
    for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
  };
  const byteRate = sampleRate * channels * (bitsPerSample / 8);
  const blockAlign = channels * (bitsPerSample / 8);
  const size = Math.min(0xffffffff, dataBytes + 36);
  writeStr(0, 'RIFF');
  view.setUint32(4, size, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeStr(36, 'data');
  view.setUint32(40, Math.min(0xffffffff, dataBytes), true);
  return buffer;
}

class WavSaver {
  constructor(filename) {
    this.filename = filename;
    this.mode = 'memory';
    this.writable = null;
    this.buffered = [];
    this.queue = Promise.resolve();
    this.error = null;
    this.dataBytes = 0;
    this.sampleRate = 48000;
  }

  async init() {
    if (typeof window.showSaveFilePicker === 'function') {
      try {
        const handle = await window.showSaveFilePicker({
          suggestedName: this.filename,
          types: [{ description: 'تسجيل صوتي WAV', accept: { 'audio/wav': ['.wav'] } }],
        });
        this.writable = await handle.createWritable();
        this.mode = 'file';
      } catch (err) {
        if (err && err.name === 'AbortError') {
          const e = new Error('user_abort');
          e.code = 'USER_ABORT';
          throw e;
        }
        console.warn('[WavSaver] Sélecteur indisponible, repli sur Téléchargements :', err?.name || err);
        this.mode = 'memory';
      }
    }
  }

  begin(sampleRate) {
    this.sampleRate = sampleRate || 48000;
    if (this.mode === 'file') {
      this.queue = this.queue
        .then(() => this.writable.write(buildWavHeader(this.sampleRate, 0)))
        .catch((err) => { this.error = err; });
    }
  }

  writeSamples(samples) {
    const count = samples.length;
    if (!count) return;
    const buffer = new ArrayBuffer(count * 2);
    const view = new DataView(buffer);
    for (let i = 0; i < count; i += 1) {
      let s = samples[i];
      if (s > 1) s = 1;
      else if (s < -1) s = -1;
      const int16 = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
      view.setInt16(i * 2, int16, true);
    }
    this.dataBytes += count * 2;
    if (this.mode === 'file') {
      this.queue = this.queue
        .then(() => {
          if (this.error) return undefined;
          return this.writable.write(buffer);
        })
        .catch((err) => { this.error = err; });
    } else {
      this.buffered.push(buffer);
    }
  }

  async finish() {
    await this.queue;
    if (this.error) throw this.error;
    const header = buildWavHeader(this.sampleRate, this.dataBytes);
    if (this.mode === 'file') {
      await this.writable.write({ type: 'write', data: header, position: 0 });
      await this.writable.close();
      return { mode: 'file' };
    }
    const blob = new Blob([header, ...this.buffered], { type: 'audio/wav' });
    triggerDownload(blob, this.filename);
    return { mode: 'download' };
  }

  async abort() {
    if (this.mode === 'file' && this.writable) {
      try { await this.writable.abort(); } catch { /* ignore */ }
    }
    this.buffered = [];
  }
}

// ============================================================================
//  Enregistrement vidéo (MediaRecorder)
// ============================================================================
function pickVideoMime(hasAudio) {
  const candidates = hasAudio
    ? ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4']
    : ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];
  if (typeof MediaRecorder === 'undefined') return '';
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch { /* continue */ }
  }
  return '';
}

async function startVideoRecording() {
  if (state.videoRec || state.videoSaving) return;
  const call = state.call;
  const dev = getSelectedDevice();
  const status = dev?.status;
  if (!call || call.closed || !isCallConnected(call) || !status?.cameraOn || !el.remoteVideo.videoWidth) {
    toast('الكاميرا غير جاهزة للتسجيل بعد.', 'error');
    return;
  }
  const hasAudio = !!status.micOn;
  const chosen = pickVideoMime(hasAudio);
  if (!chosen) {
    toast('تسجيل الفيديو غير مدعوم في هذا المتصفح.', 'error');
    return;
  }
  const isMp4 = chosen.includes('mp4');
  const ext = isMp4 ? 'mp4' : 'webm';
  const baseMime = isMp4 ? 'video/mp4' : 'video/webm';
  const filename = `ControleGSM_video_${formatTimestampForFile(new Date())}.${ext}`;
  const saver = new ChunkSaver({
    filename,
    mime: baseMime,
    description: isMp4 ? 'ملف فيديو MP4' : 'ملف فيديو WebM',
    extensions: [`.${ext}`],
  });
  try {
    await saver.init();
  } catch (err) {
    if (err?.code === 'USER_ABORT') toast('تم إلغاء بدء تسجيل الفيديو.', 'info', 'info');
    else toast('تعذّر فتح ملف الفيديو.', 'error');
    return;
  }

  let recorder = null;
  const optionsList = [
    { mimeType: chosen, videoBitsPerSecond: 5_000_000, audioBitsPerSecond: 128_000 },
    { mimeType: baseMime, videoBitsPerSecond: 5_000_000, audioBitsPerSecond: 128_000 },
    { videoBitsPerSecond: 5_000_000 },
  ];
  for (const opts of optionsList) {
    try {
      recorder = new MediaRecorder(call.stream, opts);
      break;
    } catch {
      recorder = null;
    }
  }
  if (!recorder) {
    await saver.abort();
    toast('تعذّر بدء تسجيل الفيديو على هذا المتصفح.', 'error');
    return;
  }

  state.recSeq += 1;
  const rec = {
    id: state.recSeq,
    recorder,
    saver,
    filename,
    startedAt: Date.now(),
    stopping: false,
  };
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) saver.write(ev.data);
  };
  recorder.onerror = (ev) => {
    console.error('[MediaRecorder vidéo]', ev?.error || ev);
    toast('حدث خطأ أثناء تسجيل الفيديو.', 'error');
  };
  recorder.onstop = async () => {
    try {
      const res = await saver.finish();
      if (res.mode === 'file') toast(`تم حفظ الفيديو: ${filename}`, 'success', 'video');
      else toast(`تم تنزيل الفيديو: ${filename}`, 'success', 'video');
    } catch (err) {
      console.error('[Vidéo] sauvegarde', err);
      toast('تعذّر حفظ ملف الفيديو.', 'error');
    } finally {
      if (state.videoSavingId === rec.id) {
        state.videoSaving = false;
        state.videoSavingId = null;
      }
      updateRecordingUI();
      renderLiveUI();
    }
  };

  state.videoRec = rec;
  try {
    recorder.start(1000);
  } catch (err) {
    console.error('[Vidéo] start', err);
    state.videoRec = null;
    await saver.abort();
    toast('تعذّر بدء تسجيل الفيديو.', 'error');
    updateRecordingUI();
    return;
  }
  updateRecordingUI();
  renderLiveUI();
}

function stopVideoRecording() {
  const rec = state.videoRec;
  if (!rec) return;
  state.videoRec = null;
  if (!rec.stopping) {
    rec.stopping = true;
    state.videoSaving = true;
    state.videoSavingId = rec.id;
    try {
      if (rec.recorder.state !== 'inactive') rec.recorder.stop();
      else {
        state.videoSaving = false;
        state.videoSavingId = null;
      }
    } catch (err) {
      console.warn('[Vidéo] stop', err);
      state.videoSaving = false;
      state.videoSavingId = null;
    }
  }
  updateRecordingUI();
  renderLiveUI();
}

// ============================================================================
//  Enregistrement audio WAV (AudioWorklet)
// ============================================================================
async function startAudioRecording() {
  if (state.audioRec || state.audioSaving) return;
  const call = state.call;
  const dev = getSelectedDevice();
  if (!call || call.closed || !isCallConnected(call) || !dev?.status?.micOn) {
    toast('الميكروفون غير جاهز لتسجيل الصوت بعد.', 'error');
    return;
  }
  const filename = `ControleGSM_audio_${formatTimestampForFile(new Date())}.wav`;
  const saver = new WavSaver(filename);
  try {
    await saver.init();
  } catch (err) {
    if (err?.code === 'USER_ABORT') toast('تم إلغاء بدء تسجيل الصوت.', 'info', 'info');
    else toast('تعذّر فتح ملف الصوت.', 'error');
    return;
  }

  let graph = null;
  let worklet = null;
  let sink = null;
  try {
    graph = ensureAudioGraph();
    if (!graph) throw new Error('no_audio_graph');
    const workletOk = await (graph.workletPromise || Promise.resolve(false));
    if (!workletOk) throw new Error('audio_worklet_unavailable');
    if (state.call !== call || call.closed) throw new Error('call_closed');
    await graph.ctx.resume();
    worklet = new AudioWorkletNode(graph.ctx, 'pcm-capture-processor', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [1],
      channelCount: 1,
      channelCountMode: 'explicit',
      channelInterpretation: 'speakers',
      processorOptions: { chunkSize: 4096 },
    });
    sink = graph.ctx.createGain();
    sink.gain.value = 0;
    graph.source.connect(worklet);
    worklet.connect(sink);
    sink.connect(graph.ctx.destination);
    saver.begin(graph.ctx.sampleRate);

    const rec = {
      id: Date.now(),
      saver,
      filename,
      graph,
      worklet,
      sink,
      startedAt: Date.now(),
      flushResolve: null,
    };
    worklet.port.onmessage = (ev) => {
      const msg = ev.data || {};
      if (msg.type === 'chunk' && msg.samples) {
        rec.saver.writeSamples(msg.samples);
      } else if (msg.type === 'flushed') {
        const resolve = rec.flushResolve;
        rec.flushResolve = null;
        if (resolve) resolve();
      }
    };
    state.audioRec = rec;
    updateRecordingUI();
    renderLiveUI();
  } catch (err) {
    console.error('[WAV] démarrage', err);
    try { await saver.abort(); } catch { /* ignore */ }
    if (worklet) { try { worklet.disconnect(); } catch { /* ignore */ } }
    if (sink) { try { sink.disconnect(); } catch { /* ignore */ } }
    const msg = err?.message === 'audio_worklet_unavailable'
      ? 'تسجيل الصوت WAV غير مدعوم في هذا المتصفح.'
      : 'تعذّر بدء تسجيل الصوت.';
    toast(msg, 'error');
  }
}

function stopAudioRecording() {
  const rec = state.audioRec;
  if (!rec) return Promise.resolve();
  state.audioRec = null;
  state.audioSaving = true;
  updateRecordingUI();
  renderLiveUI();

  const job = (async () => {
    try {
      const flushed = new Promise((resolve) => {
        rec.flushResolve = resolve;
      });
      try { rec.worklet.port.postMessage({ type: 'flush' }); } catch { /* ignore */ }
      await Promise.race([flushed, new Promise((resolve) => setTimeout(resolve, 900))]);
      try { rec.worklet.port.postMessage({ type: 'stop' }); } catch { /* ignore */ }
      try { rec.graph.source.disconnect(rec.worklet); } catch { /* ignore */ }
      try { rec.worklet.disconnect(); } catch { /* ignore */ }
      try { rec.sink.disconnect(); } catch { /* ignore */ }
      const res = await rec.saver.finish();
      if (res.mode === 'file') toast(`تم حفظ التسجيل الصوتي: ${rec.filename}`, 'success', 'mic');
      else toast(`تم تنزيل التسجيل الصوتي: ${rec.filename}`, 'success', 'mic');
    } catch (err) {
      console.error('[WAV] sauvegarde', err);
      toast('تعذّر حفظ التسجيل الصوتي.', 'error');
      try { await rec.saver.abort(); } catch { /* ignore */ }
    } finally {
      state.audioSaving = false;
      updateRecordingUI();
      renderLiveUI();
    }
  })();
  rec.finishing = job;
  return job;
}

function updateRecordingUI() {
  const videoRec = state.videoRec;
  const audioRec = state.audioRec;
  el.videoRecChip.classList.toggle('hidden', !videoRec);
  el.audioRecChip.classList.toggle('hidden', !audioRec);
  if (!videoRec) el.videoRecTime.textContent = '00:00';
  if (!audioRec) el.audioRecTime.textContent = '00:00';
  if (state.tab !== 'live') return;
  updateMediaButtons();
}

function updateRecordingTimers() {
  const now = Date.now();
  if (state.videoRec) el.videoRecTime.textContent = formatClock(now - state.videoRec.startedAt);
  if (state.audioRec) el.audioRecTime.textContent = formatClock(now - state.audioRec.startedAt);
}

setInterval(updateRecordingTimers, 500);

// ============================================================================
//  Contrôles à distance + rendu de la scène
// ============================================================================
function sendCommand(command) {
  const dev = getSelectedDevice();
  if (!dev || !dev.online) {
    toast('الهاتف غير متصل.', 'error');
    return;
  }
  if (!sendWs({ type: 'command', deviceId: dev.id, command })) {
    toast('تعذّر إرسال الأمر إلى الهاتف.', 'error');
  }
}

el.btnCamToggle.addEventListener('click', () => {
  const dev = getSelectedDevice();
  sendCommand({ action: 'camera', value: !dev?.status?.cameraOn });
});
el.btnMicToggle.addEventListener('click', () => {
  const dev = getSelectedDevice();
  sendCommand({ action: 'mic', value: !dev?.status?.micOn });
});
el.btnSwitchCam.addEventListener('click', () => sendCommand({ action: 'switch-camera' }));
el.btnTorch.addEventListener('click', () => {
  const dev = getSelectedDevice();
  sendCommand({ action: 'torch', value: !dev?.status?.torchOn });
});
el.qualitySelect.addEventListener('change', () => {
  sendCommand({ action: 'quality', value: el.qualitySelect.value });
});

function updateRemoteControls(dev, status, online) {
  const camOn = !!status?.cameraOn;
  const micOn = !!status?.micOn;

  el.btnCamToggle.disabled = !online;
  el.btnCamToggle.classList.toggle('is-on', camOn);
  el.btnCamToggle.setAttribute('aria-pressed', camOn ? 'true' : 'false');
  setBtnIcon(el.btnCamToggle, camOn ? 'camera' : 'camera-off');
  el.camToggleLabel.textContent = camOn ? 'الكاميرا مفعّلة' : 'الكاميرا متوقفة';

  el.btnMicToggle.disabled = !online;
  el.btnMicToggle.classList.toggle('is-on', micOn);
  el.btnMicToggle.setAttribute('aria-pressed', micOn ? 'true' : 'false');
  setBtnIcon(el.btnMicToggle, micOn ? 'mic' : 'mic-off');
  el.micToggleLabel.textContent = micOn ? 'الميكروفون مفعّل' : 'الميكروفون متوقف';

  el.btnSwitchCam.disabled = !online;

  const torchAvailable = online && camOn && !!status?.torchSupported;
  const torchOn = torchAvailable && !!status?.torchOn;
  el.btnTorch.disabled = !torchAvailable;
  el.btnTorch.classList.toggle('is-on', torchOn);
  el.btnTorch.setAttribute('aria-pressed', torchOn ? 'true' : 'false');
  setBtnIcon(el.btnTorch, torchOn ? 'zap' : 'zap-off');
  el.torchLabel.textContent = torchOn ? 'الفلاش مفعّل' : 'الفلاش';
  el.btnTorch.title = torchAvailable ? 'تشغيل/إطفاء فلاش الهاتف' : 'الفلاش غير متاح (يتطلب كاميرا خلفية تدعمه)';

  el.qualitySelect.disabled = !online;
  if (status?.quality && ['480p', '720p', '1080p', 'max'].includes(status.quality)) {
    if (el.qualitySelect.value !== status.quality) el.qualitySelect.value = status.quality;
  }
}

function updateMediaButtons(dev, status, call, connected, videoReady, audioOnly) {
  const online = !!dev?.online;
  const canVideo = online && connected && !!status?.cameraOn && videoReady;
  const canAudio = online && connected && !!status?.micOn && (videoReady || audioOnly || isCallConnected(call));

  // --- Vidéo
  if (state.videoRec) {
    el.btnRecordVideo.disabled = false;
    el.btnRecordVideo.classList.add('is-recording');
    setBtnIcon(el.btnRecordVideo, 'stop');
    el.recordVideoLabel.textContent = 'إيقاف تسجيل الفيديو';
  } else if (state.videoSaving) {
    el.btnRecordVideo.disabled = true;
    el.btnRecordVideo.classList.remove('is-recording');
    const holder = el.btnRecordVideo.querySelector('span');
    if (holder) holder.innerHTML = '<span class="spinner"></span>';
    el.recordVideoLabel.textContent = 'جارٍ حفظ الفيديو...';
  } else {
    el.btnRecordVideo.disabled = !canVideo;
    el.btnRecordVideo.classList.remove('is-recording');
    setBtnIcon(el.btnRecordVideo, 'record');
    el.recordVideoLabel.textContent = 'تسجيل الفيديو';
  }

  // --- Audio
  if (state.audioRec) {
    el.btnRecordAudio.disabled = false;
    el.btnRecordAudio.classList.add('is-recording');
    setBtnIcon(el.btnRecordAudio, 'stop');
    el.recordAudioLabel.textContent = 'إيقاف تسجيل الصوت';
  } else if (state.audioSaving) {
    el.btnRecordAudio.disabled = true;
    el.btnRecordAudio.classList.remove('is-recording');
    const holder = el.btnRecordAudio.querySelector('span');
    if (holder) holder.innerHTML = '<span class="spinner"></span>';
    el.recordAudioLabel.textContent = 'جارٍ حفظ الصوت...';
  } else {
    el.btnRecordAudio.disabled = !canAudio;
    el.btnRecordAudio.classList.remove('is-recording');
    setBtnIcon(el.btnRecordAudio, 'record');
    el.recordAudioLabel.textContent = 'تسجيل الصوت';
  }

  // --- Capture
  el.btnSnapshot.disabled = !canVideo;
}

el.btnRecordVideo.addEventListener('click', () => {
  if (state.videoRec) stopVideoRecording();
  else startVideoRecording();
});
el.btnRecordAudio.addEventListener('click', () => {
  if (state.audioRec) stopAudioRecording();
  else startAudioRecording();
});
el.btnSnapshot.addEventListener('click', takeSnapshot);

function takeSnapshot() {
  const call = state.call;
  if (!call || !isCallConnected(call) || !el.remoteVideo.videoWidth) {
    toast('لا توجد صورة مباشرة لالتقاطها الآن.', 'error');
    return;
  }
  const canvas = document.createElement('canvas');
  canvas.width = el.remoteVideo.videoWidth;
  canvas.height = el.remoteVideo.videoHeight;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(el.remoteVideo, 0, 0, canvas.width, canvas.height);
  canvas.toBlob((blob) => {
    if (!blob) {
      toast('تعذّر إنشاء اللقطة.', 'error');
      return;
    }
    triggerDownload(blob, `ControleGSM_photo_${formatTimestampForFile(new Date())}.png`);
    toast('تم حفظ اللقطة في مجلد التنزيلات.', 'success', 'camera');
  }, 'image/png');
}

function setPlaceholder({ iconName, title, text, spinner = false, soft = false }) {
  const key = `${iconName}|${title}|${text}|${spinner ? 1 : 0}|${soft ? 1 : 0}`;
  if (state.lastPlaceholderKey === key) return;
  state.lastPlaceholderKey = key;
  el.stagePlaceholder.innerHTML = `
    <div class="ph-icon ${soft ? 'is-soft' : ''}">${icon(iconName)}</div>
    <div class="ph-title">${esc(title)}</div>
    <p class="ph-text">${text}</p>
    ${spinner ? '<div class="ph-loader"><span class="spinner"></span><span>يرجى الانتظار</span></div>' : ''}`;
}

function updateStageBadge(node, visible) {
  node.classList.toggle('hidden', !visible);
}

function renderLiveUI() {
  const dev = getSelectedDevice();
  const online = !!dev?.online;
  const status = online ? dev.status : null;
  const call = state.call;
  const callForSelected = !!call && !!dev && call.deviceId === dev.id && !call.closed;
  const pcState = callForSelected ? call.pc.connectionState : 'none';
  const connected = callForSelected && (pcState === 'connected' || pcState === 'completed');
  const camOn = online && !!status?.cameraOn;
  const micOn = online && !!status?.micOn;
  const videoReady = connected && camOn && el.remoteVideo.videoWidth > 0 && el.remoteVideo.readyState >= 2;
  const audioOnly = connected && !camOn && micOn;

  el.stage.classList.toggle('has-video', videoReady);
  el.stage.classList.toggle('has-audio-only', audioOnly);
  updateStageBadge(el.liveBadge, videoReady);
  updateStageBadge(el.audioOnlyPill, audioOnly);
  updateStageBadge(el.scanModePill, connected && camOn && status?.purpose === 'scan');

  if (videoReady) {
    el.resolutionPill.textContent = `${el.remoteVideo.videoWidth}×${el.remoteVideo.videoHeight}`;
    el.resolutionPill.classList.remove('hidden');
  } else {
    el.resolutionPill.classList.add('hidden');
  }
  el.stageDeviceName.textContent = dev ? (online ? (dev.name || 'هاتف') : `${dev.name || 'هاتف'} • غير متصل`) : '';

  // Message affiché quand aucune vidéo / audio-only n'est visible.
  if (!videoReady && !audioOnly) {
    if (!dev) {
      setPlaceholder({
        iconName: 'smartphone',
        title: 'لا يوجد هاتف مرتبط بعد',
        text: 'امسح رمز QR الموجود في الأعلى من كاميرا هاتفك، ثم افتح الرابط الظاهر على شاشة الهاتف. <b>الهاتف والحاسوب على نفس شبكة الواي فاي.</b>',
      });
    } else if (!online) {
      setPlaceholder({
        iconName: 'wifi-off',
        soft: true,
        title: 'الهاتف غير متصل',
        text: 'شغّل صفحة المنصة على الهاتف وتأكد من بقاء الشاشة مفتوحة ومن اتصال الهاتف بنفس شبكة الواي فاي. سيعود الاتصال تلقائيًا.',
      });
    } else if (callForSelected && (pcState === 'failed' || pcState === 'disconnected')) {
      setPlaceholder({
        iconName: 'switch',
        spinner: true,
        title: 'جارٍ إعادة الاتصال بالهاتف...',
        text: 'انقطع الاتصال المباشر مؤقتًا، وتجري إعادة إنشائه تلقائيًا.',
      });
    } else if (camOn || micOn) {
      if (!connected) {
        setPlaceholder({
          iconName: camOn ? 'camera' : 'mic',
          spinner: true,
          title: camOn ? 'جارٍ تشغيل البث المباشر...' : 'جارٍ تشغيل صوت الهاتف...',
          text: 'يتم الآن إنشاء اتصال مباشر ومشفّر بين الهاتف وهذا الحاسوب عبر شبكتك المحلية.',
        });
      } else if (camOn) {
        setPlaceholder({
          iconName: 'camera',
          spinner: true,
          title: 'جارٍ تجهيز الكاميرا...',
          text: 'أول إطار من كاميرا الهاتف في الطريق إلى الحاسوب.',
        });
      }
    } else {
      setPlaceholder({
        iconName: 'camera-off',
        soft: true,
        title: 'الكاميرا والميكروفون متوقفان',
        text: 'شغّلهما من الهاتف، أو استخدم أزرار <b>«التحكم عن بُعد»</b> بالأسفل لبدء البث دون لمس الهاتف.',
      });
    }
  }

  // Bouton plein écran visible uniquement quand quelque chose est diffusé.
  el.stageFullscreenBtn.classList.toggle('hidden', !(videoReady || audioOnly));
  if (!videoReady && el.stage.classList.contains('pseudo-fullscreen')) {
    el.stage.classList.remove('pseudo-fullscreen');
    updateFullscreenIcon();
  }

  updateRemoteControls(dev, status, online);
  updateMediaButtons(dev, status, callForSelected ? call : null, connected, videoReady, audioOnly);
  updateAudioGraphIfNeeded(connected, micOn || camOn);
}

let graphAttemptedCallId = null;
function updateAudioGraphIfNeeded(connected, hasAudio) {
  const call = state.call;
  if (!call || !connected || !hasAudio) return;
  if (call.audioGraph) {
    if (call.audioGraph.ctx.state === 'suspended') {
      // Ne pas insister : le navigateur autorise la reprise après un geste utilisateur.
    }
    return;
  }
  if (graphAttemptedCallId !== call.callId) {
    graphAttemptedCallId = call.callId;
    ensureAudioGraph();
  }
}

el.remoteVideo.addEventListener('loadedmetadata', () => renderLiveUI());
el.remoteVideo.addEventListener('resize', () => renderLiveUI());
el.remoteVideo.addEventListener('playing', () => renderLiveUI());
el.remoteVideo.addEventListener('canplay', () => renderLiveUI());

// ============================================================================
//  Plein écran
// ============================================================================
function isStageFullscreen() {
  return document.fullscreenElement === el.stage || el.stage.classList.contains('pseudo-fullscreen');
}

function updateFullscreenIcon() {
  setBtnIcon(el.stageFullscreenBtn, isStageFullscreen() ? 'minimize' : 'maximize');
  el.stageFullscreenBtn.title = isStageFullscreen() ? 'الخروج من ملء الشاشة' : 'ملء الشاشة';
}

async function toggleStageFullscreen() {
  if (document.fullscreenElement === el.stage) {
    try { await document.exitFullscreen(); } catch { /* ignore */ }
    return;
  }
  if (el.stage.classList.contains('pseudo-fullscreen')) {
    el.stage.classList.remove('pseudo-fullscreen');
    updateFullscreenIcon();
    return;
  }
  if (typeof el.stage.requestFullscreen === 'function') {
    try {
      await el.stage.requestFullscreen();
      return;
    } catch { /* fallback below */ }
  }
  el.stage.classList.add('pseudo-fullscreen');
  updateFullscreenIcon();
}

el.stageFullscreenBtn.addEventListener('click', toggleStageFullscreen);
document.addEventListener('fullscreenchange', () => {
  updateFullscreenIcon();
  renderLiveUI();
});

// ============================================================================
//  Onglets
// ============================================================================
function switchTab(tab) {
  if (!['live', 'scanner', 'gallery'].includes(tab)) return;
  state.tab = tab;
  el.tabs.forEach((btn) => {
    const active = btn.dataset.tab === tab;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  el.panelLive.classList.toggle('hidden', tab !== 'live');
  el.panelScanner.classList.toggle('hidden', tab !== 'scanner');
  el.panelGallery.classList.toggle('hidden', tab !== 'gallery');
  if (tab === 'gallery') renderGallery();
  if (tab === 'scanner') renderScans();
  if (tab === 'live') renderLiveUI();
}

el.tabs.forEach((btn) => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));

// ============================================================================
//  Galerie photos
// ============================================================================
function requestPhotosRefresh() {
  state.photosPending = true;
  clearTimeout(state.photosTimer);
  state.photosTimer = setTimeout(flushPhotosRefresh, 180);
}

async function flushPhotosRefresh() {
  if (state.photosRefreshing) return;
  state.photosRefreshing = true;
  try {
    do {
      state.photosPending = false;
      await loadPhotos(true);
    } while (state.photosPending);
  } finally {
    state.photosRefreshing = false;
  }
}

async function loadPhotos(notify) {
  const res = await apiFetch('/api/photos');
  if (!res.ok || !res.data || !Array.isArray(res.data.photos)) return;
  const previous = state.photos;
  const previousIds = new Set(previous.map((p) => p.id));
  const next = res.data.photos;
  const fresh = next.filter((p) => !previousIds.has(p.id));
  const wasLoaded = state.photosLoaded;
  state.photos = next;
  state.photosLoaded = true;

  if (notify && wasLoaded && fresh.length) {
    const names = Array.from(new Set(fresh.map((p) => p.deviceName).filter(Boolean)));
    const source = names.length ? ` من ${names.join('، ')}` : '';
    toast(`تم استلام ${photosLabel(fresh.length)} جديدة${source}.`, 'success', 'images');
    fresh.forEach((p) => state.newPhotoIds.add(p.id));
    setTimeout(() => {
      let changed = false;
      fresh.forEach((p) => {
        if (state.newPhotoIds.delete(p.id)) changed = true;
      });
      if (changed && state.tab === 'gallery') renderGallery();
    }, 18000);
  }
  renderGallery();
}

function getFilteredPhotos() {
  const q = state.gallerySearch.trim().toLowerCase();
  return state.photos.filter((p) => {
    if (state.galleryDeviceFilter && p.deviceId !== state.galleryDeviceFilter) return false;
    if (q) {
      const hay = `${p.name || ''} ${p.deviceName || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function renderGallery() {
  const total = state.photos.length;
  if (el.galleryBadge) {
    el.galleryBadge.textContent = String(total);
    el.galleryBadge.classList.toggle('hidden', total === 0);
  }

  // Filtre par appareil (mis à jour seulement si la liste des appareils change).
  const sources = Array.from(
    state.photos.reduce((map, p) => {
      const key = p.deviceId || 'unknown';
      if (!map.has(key)) map.set(key, p.deviceName || 'هاتف');
      return map;
    }, new Map()).entries(),
  );
  const sig = sources.map(([id, name]) => `${id}:${name}`).join('|');
  if (sig !== state.galleryDeviceSig) {
    state.galleryDeviceSig = sig;
    if (state.galleryDeviceFilter && !sources.some(([id]) => id === state.galleryDeviceFilter)) {
      state.galleryDeviceFilter = '';
    }
    el.galleryDeviceFilter.innerHTML = `<option value="">كل الهواتف</option>` + sources
      .map(([id, name]) => `<option value="${esc(id)}">${esc(name)}</option>`)
      .join('');
    el.galleryDeviceFilter.value = state.galleryDeviceFilter;
  }

  const filtered = getFilteredPhotos();
  el.galleryCount.textContent = filtered.length === total
    ? photosLabel(total)
    : `${filtered.length} من ${photosLabel(total)}`;

  if (!total) {
    el.galleryGrid.innerHTML = `
      <div class="card empty-state gallery-empty">
        <span class="empty-icon">${icon('images')}</span>
        <h4>المعرض فارغ</h4>
        <p>من هاتفك: افتح المنصة، انتقل إلى تبويب <b>«الصور»</b>، ثم اضغط <b>«اختيار صور من الهاتف»</b> وحدّد ما تريد إرساله. ستظهر الصور هنا فورًا.</p>
      </div>`;
    return;
  }

  if (!filtered.length) {
    el.galleryGrid.innerHTML = `
      <div class="card empty-state gallery-empty">
        <span class="empty-icon">${icon('search')}</span>
        <h4>لا توجد نتائج مطابقة</h4>
        <p>جرّب تعديل كلمة البحث أو اختيار هاتف آخر من القائمة.</p>
      </div>`;
    return;
  }

  el.galleryGrid.innerHTML = filtered.map((p) => {
    const ext = String(p.ext || p.name?.split('.').pop() || 'IMG').toUpperCase();
    const isNew = state.newPhotoIds.has(p.id);
    return `
      <article class="photo-card card" data-photo-id="${esc(p.id)}">
        <button class="photo-thumb" type="button" data-action="open" aria-label="معاينة ${esc(p.name || 'الصورة')}">
          <img src="/api/photos/${esc(p.id)}/file" alt="${esc(p.name || 'صورة من الهاتف')}" loading="lazy" decoding="async">
          <span class="photo-kind">${esc(ext)}</span>
          ${isNew ? '<span class="photo-new">جديدة</span>' : ''}
        </button>
        <div class="photo-body">
          <div class="photo-name" title="${esc(p.name || '')}">${esc(p.name || 'صورة')}</div>
          <div class="photo-meta">
            <span>${esc(formatDateTime(p.createdAt))}</span>
            <span>•</span>
            <span>${esc(formatBytes(p.size))}</span>
          </div>
          <div class="photo-foot">
            <span class="photo-device" title="${esc(p.deviceName || '')}">${icon('smartphone')}<span>${esc(p.deviceName || 'هاتف')}</span></span>
            <span class="photo-actions">
              <a class="btn btn-icon btn-sm btn-ghost" href="/api/photos/${esc(p.id)}/download" download title="تنزيل الصورة" aria-label="تنزيل ${esc(p.name || 'الصورة')}">${icon('download')}</a>
              <button class="btn btn-icon btn-sm btn-ghost photo-del" type="button" data-action="delete" title="حذف الصورة" aria-label="حذف ${esc(p.name || 'الصورة')}">${icon('trash')}</button>
            </span>
          </div>
        </div>
      </article>`;
  }).join('');

  $$('.photo-thumb img', el.galleryGrid).forEach((img) => {
    const markError = () => img.closest('.photo-thumb')?.classList.add('thumb-error');
    img.addEventListener('error', markError);
    if (img.complete && img.naturalWidth === 0) markError();
  });
}

el.galleryGrid.addEventListener('click', (ev) => {
  const card = ev.target.closest('.photo-card');
  if (!card) return;
  const photoId = card.dataset.photoId;
  if (ev.target.closest('[data-action="delete"]')) {
    ev.preventDefault();
    ev.stopPropagation();
    deletePhotoFlow(photoId);
    return;
  }
  if (ev.target.closest('[data-action="open"]')) openPhotoLightbox(photoId);
});

el.gallerySearch.addEventListener('input', () => {
  state.gallerySearch = el.gallerySearch.value;
  renderGallery();
});

el.galleryDeviceFilter.addEventListener('change', () => {
  state.galleryDeviceFilter = el.galleryDeviceFilter.value;
  renderGallery();
});

el.galleryRefresh.addEventListener('click', async () => {
  const holder = el.galleryRefresh.querySelector('span');
  const original = holder ? holder.innerHTML : '';
  if (holder) holder.innerHTML = '<span class="spinner spin-inline"></span>';
  el.galleryRefresh.disabled = true;
  await loadPhotos(false);
  el.galleryRefresh.disabled = false;
  if (holder) holder.innerHTML = original;
});

async function deletePhotoFlow(photoId) {
  const photo = state.photos.find((p) => p.id === photoId);
  if (!photo) return;
  const ok = await openConfirm({
    title: 'حذف الصورة؟',
    message: `سيتم حذف «${photo.name || 'الصورة'}» نهائيًا من الحاسوب. لا يمكن التراجع عن هذا الإجراء.`,
    confirmText: 'حذف الصورة',
    iconName: 'trash',
  });
  if (!ok) return;
  const res = await apiFetch(`/api/photos/${encodeURIComponent(photoId)}`, { method: 'DELETE' });
  if (!res.ok) {
    toast(res.data?.message || 'تعذّر حذف الصورة.', 'error');
    return;
  }
  state.photos = state.photos.filter((p) => p.id !== photoId);
  state.newPhotoIds.delete(photoId);
  if (state.lightboxKind === 'photo' && !el.lightbox.classList.contains('hidden')) {
    closeLightbox();
  }
  toast('تم حذف الصورة.', 'success', 'trash');
  renderGallery();
}

// ============================================================================
//  Visionneuse (photos + pages scannées)
// ============================================================================
function openPhotoLightbox(photoId) {
  const filtered = getFilteredPhotos();
  const items = filtered.map((p) => ({
    kind: 'photo',
    id: p.id,
    name: p.name || 'صورة',
    meta: `${formatDateTime(p.createdAt)} • ${formatBytes(p.size)} • ${p.deviceName || 'هاتف'}`,
    fileUrl: `/api/photos/${p.id}/file`,
    downloadUrl: `/api/photos/${p.id}/download`,
  }));
  const index = items.findIndex((it) => it.id === photoId);
  if (index < 0) return;
  openLightboxItems('photo', items, index);
}

function openScanLightbox(batch, scanId) {
  const items = batch.pages.map((p, i) => ({
    kind: 'scan',
    id: p.id,
    batchId: batch.id,
    name: `جلسة مسح ${formatDateTime(batch.createdAt)} — صفحة ${i + 1}`,
    meta: `${formatDateTime(p.createdAt)}${p.width && p.height ? ` • ${p.width}×${p.height} بكسل` : ''} • ${formatBytes(p.size)}`,
    fileUrl: `/api/scans/${p.id}/file`,
    downloadUrl: `/api/scans/${p.id}/download`,
  }));
  const index = items.findIndex((it) => it.id === scanId);
  if (index < 0) return;
  openLightboxItems('scan', items, index);
}

function openLightboxItems(kind, items, index) {
  state.lightboxKind = kind;
  state.lightboxItems = items;
  state.lightboxIndex = index;
  el.lightbox.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  renderLightbox();
  setTimeout(() => el.lightboxClose.focus(), 30);
}

function renderLightbox() {
  const items = state.lightboxItems;
  const item = items[state.lightboxIndex];
  if (!item) {
    closeLightbox();
    return;
  }
  const multiple = items.length > 1;
  el.lightboxPrev.disabled = !multiple;
  el.lightboxNext.disabled = !multiple;
  el.lightboxPrev.classList.toggle('hidden', !multiple);
  el.lightboxNext.classList.toggle('hidden', !multiple);
  el.lightboxName.textContent = item.name;
  const posLabel = multiple
    ? (item.kind === 'scan' ? `الصفحة ${state.lightboxIndex + 1} من ${items.length}` : `الصورة ${state.lightboxIndex + 1} من ${items.length}`)
    : '';
  el.lightboxMeta.textContent = posLabel ? `${item.meta} • ${posLabel}` : item.meta;
  el.lightboxDownload.href = item.downloadUrl;
  el.lightboxDownload.setAttribute('download', '');
  el.lightboxImg.classList.remove('hidden');
  el.lightboxFallback.classList.add('hidden');
  el.lightboxImg.onload = () => {
    el.lightboxImg.classList.remove('hidden');
    el.lightboxFallback.classList.add('hidden');
  };
  el.lightboxImg.onerror = () => {
    el.lightboxImg.classList.add('hidden');
    el.lightboxFallback.classList.remove('hidden');
  };
  el.lightboxImg.alt = item.name;
  el.lightboxImg.src = item.fileUrl;
}

function closeLightbox() {
  if (el.lightbox.classList.contains('hidden')) return;
  el.lightbox.classList.add('hidden');
  el.lightboxImg.onload = null;
  el.lightboxImg.onerror = null;
  el.lightboxImg.removeAttribute('src');
  state.lightboxItems = [];
  state.lightboxIndex = -1;
  if (el.confirmModal.classList.contains('hidden')) document.body.style.overflow = '';
}

function navLightbox(step) {
  const count = state.lightboxItems.length;
  if (count < 2) return;
  state.lightboxIndex = (state.lightboxIndex + step + count) % count;
  renderLightbox();
}

el.lightboxClose.addEventListener('click', closeLightbox);
el.lightboxPrev.addEventListener('click', () => navLightbox(-1));
el.lightboxNext.addEventListener('click', () => navLightbox(1));
el.lightbox.addEventListener('pointerdown', (e) => {
  if (e.target === el.lightbox) closeLightbox();
});
el.lightboxDownload.addEventListener('click', (e) => {
  const item = state.lightboxItems[state.lightboxIndex];
  if (!item) {
    e.preventDefault();
    return;
  }
  toast('بدأ تنزيل الملف.', 'info', 'download');
});
el.lightboxDelete.addEventListener('click', async () => {
  const item = state.lightboxItems[state.lightboxIndex];
  if (!item) return;
  if (item.kind === 'photo') await deletePhotoFlow(item.id);
  else await deleteScanFlow(item.id);
});

// ============================================================================
//  Scanner : pages reçues du téléphone, lots, export PDF
// ============================================================================
function requestScansRefresh() {
  state.scansPending = true;
  clearTimeout(state.scansTimer);
  state.scansTimer = setTimeout(flushScansRefresh, 180);
}

async function flushScansRefresh() {
  if (state.scansRefreshing) return;
  state.scansRefreshing = true;
  try {
    do {
      state.scansPending = false;
      await loadScans(true);
    } while (state.scansPending);
  } finally {
    state.scansRefreshing = false;
  }
}

function groupScans(scans) {
  const map = new Map();
  for (const scan of scans) {
    const key = scan.batchId || 'default';
    let batch = map.get(key);
    if (!batch) {
      batch = { id: key, pages: [], createdAt: scan.createdAt, updatedAt: scan.createdAt, deviceName: scan.deviceName || 'هاتف' };
      map.set(key, batch);
    }
    batch.pages.push(scan); // déjà triées de la plus ancienne à la plus récente
    if (String(scan.createdAt) > String(batch.updatedAt)) batch.updatedAt = scan.createdAt;
  }
  return Array.from(map.values()).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
}

async function loadScans(notify) {
  const res = await apiFetch('/api/scans');
  if (!res.ok || !res.data || !Array.isArray(res.data.scans)) return;
  const previous = state.scans;
  const previousIds = new Set(previous.map((s) => s.id));
  const next = res.data.scans;
  const fresh = next.filter((s) => !previousIds.has(s.id));
  const wasLoaded = state.scansLoaded;
  state.scans = next;
  state.scansLoaded = true;
  state.batches = groupScans(next);

  if (notify && wasLoaded && fresh.length) {
    const deviceNames = Array.from(new Set(fresh.map((s) => s.deviceName).filter(Boolean)));
    const source = deviceNames.length ? ` من ${deviceNames.join('، ')}` : '';
    toast(`وصلت ${pagesLabel(fresh.length)} ممسوحة جديدة${source} إلى الماسح الضوئي.`, 'success', 'scan');
  }
  renderScans();
}

function renderScans() {
  const total = state.scans.length;
  el.scannerBadge.textContent = String(total);
  el.scannerBadge.classList.toggle('hidden', total === 0);
  const batches = state.batches.length ? state.batches : groupScans(state.scans);
  state.batches = batches;
  el.scanSummary.textContent = total
    ? `${pagesLabel(total)} في ${batches.length} ${batches.length === 1 ? 'جلسة' : 'جلسات'}`
    : 'لا توجد صفحات بعد';

  if (!total) {
    el.scansList.innerHTML = `
      <div class="card empty-state scan-empty">
        <span class="empty-icon">${icon('doc-scan')}</span>
        <h4>الماسح الضوئي جاهز</h4>
        <p>من هاتفك افتح تبويب <b>«المسح»</b>، صوّر المستند، عدّل الزوايا واختر الفلتر، ثم اضغط <b>«إرسال إلى الحاسوب»</b>. تظهر الصفحة هنا مباشرة.</p>
        <div class="scan-steps">
          <span class="scan-step"><b>1</b> صوّر المستند من الهاتف</span>
          <span class="scan-step"><b>2</b> اضبط الزوايا والفلتر</span>
          <span class="scan-step"><b>3</b> احفظ الصفحات في ملف PDF</span>
        </div>
      </div>`;
    return;
  }

  el.scansList.innerHTML = batches.map((batch) => {
    const n = batch.pages.length;
    const batchName = `جلسة مسح ${formatDateTime(batch.createdAt)}`;
    return `
      <section class="scan-batch card" data-batch-id="${esc(batch.id)}">
        <div class="batch-head">
          <div class="batch-title-wrap">
            <span class="batch-icon">${icon('scan')}</span>
            <div>
              <h3>${esc(batchName)}</h3>
              <p>${esc(pagesLabel(n))} • من <b>${esc(batch.deviceName)}</b></p>
            </div>
          </div>
          <div class="batch-actions">
            <button class="btn btn-sm btn-primary" type="button" data-action="batch-pdf" data-batch-id="${esc(batch.id)}">
              ${icon('pdf')}<span>حفظ PDF (${n})</span>
            </button>
            <button class="btn btn-sm btn-danger" type="button" data-action="batch-delete" data-batch-id="${esc(batch.id)}">
              ${icon('trash')}<span>حذف الجلسة</span>
            </button>
          </div>
        </div>
        <div class="scan-pages">
          ${batch.pages.map((p, i) => `
            <article class="scan-page" data-scan-id="${esc(p.id)}">
              <button class="scan-page-thumb" type="button" data-action="scan-preview" data-batch-id="${esc(batch.id)}" data-scan-id="${esc(p.id)}" aria-label="معاينة الصفحة ${i + 1} من ${esc(batchName)}">
                <img src="/api/scans/${esc(p.id)}/file" alt="صفحة ${i + 1} — ${esc(batchName)}" loading="lazy" decoding="async">
                <span class="scan-page-num">${icon('file')} صفحة ${i + 1}</span>
              </button>
              <div class="scan-page-bar">
                <time datetime="${esc(p.createdAt)}">${esc(formatTimeOnly(p.createdAt))}</time>
                <div class="scan-page-btns">
                  <a class="btn btn-icon btn-sm btn-ghost" href="/api/scans/${esc(p.id)}/download" download title="تنزيل الصفحة" aria-label="تنزيل الصفحة ${i + 1}">${icon('download')}</a>
                  <button class="btn btn-icon btn-sm btn-ghost scan-del" type="button" data-action="scan-delete" data-scan-id="${esc(p.id)}" title="حذف الصفحة" aria-label="حذف الصفحة ${i + 1}">${icon('trash')}</button>
                </div>
              </div>
            </article>`).join('')}
        </div>
      </section>`;
  }).join('');
}

el.scansList.addEventListener('click', (ev) => {
  const actionEl = ev.target.closest('[data-action]');
  if (!actionEl) return;
  const action = actionEl.dataset.action;
  if (action === 'scan-preview') {
    const batch = state.batches.find((b) => b.id === actionEl.dataset.batchId);
    if (batch) openScanLightbox(batch, actionEl.dataset.scanId);
  } else if (action === 'scan-delete') {
    deleteScanFlow(actionEl.dataset.scanId);
  } else if (action === 'batch-delete') {
    deleteBatchFlow(actionEl.dataset.batchId);
  } else if (action === 'batch-pdf') {
    exportBatchPdf(actionEl.dataset.batchId, actionEl);
  }
});

async function deleteScanFlow(scanId) {
  const scan = state.scans.find((s) => s.id === scanId);
  if (!scan) return;
  const ok = await openConfirm({
    title: 'حذف الصفحة الممسوحة؟',
    message: 'سيتم حذف هذه الصفحة نهائيًا من جلسة المسح. يمكنك إعادة تصويرها من الهاتف.',
    confirmText: 'حذف الصفحة',
    iconName: 'trash',
  });
  if (!ok) return;
  const res = await apiFetch(`/api/scans/${encodeURIComponent(scanId)}`, { method: 'DELETE' });
  if (!res.ok) {
    toast(res.data?.message || 'تعذّر حذف الصفحة.', 'error');
    return;
  }
  state.scans = state.scans.filter((s) => s.id !== scanId);
  state.batches = groupScans(state.scans);
  if (state.lightboxKind === 'scan' && state.lightboxItems.some((it) => it.id === scanId)) closeLightbox();
  toast('تم حذف الصفحة.', 'success', 'trash');
  renderScans();
}

async function deleteBatchFlow(batchId) {
  const batch = state.batches.find((b) => b.id === batchId);
  if (!batch) return;
  const n = batch.pages.length;
  const ok = await openConfirm({
    title: 'حذف جلسة المسح كاملة؟',
    message: `سيتم حذف ${pagesLabel(n)} من هذه الجلسة نهائيًا من الحاسوب. لا يمكن التراجع.`,
    confirmText: 'حذف الجلسة',
    iconName: 'trash',
  });
  if (!ok) return;
  const res = await apiFetch(`/api/scans/batch/${encodeURIComponent(batchId)}`, { method: 'DELETE' });
  if (!res.ok) {
    toast(res.data?.message || 'تعذّر حذف الجلسة.', 'error');
    return;
  }
  const removedIds = new Set(batch.pages.map((p) => p.id));
  state.scans = state.scans.filter((s) => !removedIds.has(s.id));
  state.batches = groupScans(state.scans);
  if (state.lightboxKind === 'scan' && state.lightboxItems.some((it) => removedIds.has(it.id))) closeLightbox();
  toast('تم حذف جلسة المسح.', 'success', 'trash');
  renderScans();
}

async function exportBatchPdf(batchId, button) {
  const batch = state.batches.find((b) => b.id === batchId);
  if (!batch) return;
  if (state.pdfBusy) {
    toast('جارٍ إنشاء ملف PDF آخر، انتظر لحظة.', 'info');
    return;
  }
  const JsPDF = window.jspdf?.jsPDF;
  if (!JsPDF) {
    toast('تعذّر تحميل مولّد PDF. أعد تشغيل الخادم ثم حدّث الصفحة.', 'error');
    return;
  }
  state.pdfBusy = batchId;
  const original = button.innerHTML;
  button.disabled = true;
  button.innerHTML = '<span class="spinner spin-inline"></span><span>جارٍ إنشاء PDF...</span>';
  try {
    const pagesData = [];
    for (const page of batch.pages) {
      const response = await fetch(`/api/scans/${encodeURIComponent(page.id)}/file`, { credentials: 'same-origin' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      const dataUrl = await blobToDataUrl(blob);
      const size = await loadImageSize(dataUrl);
      pagesData.push({ page, dataUrl, width: size.width, height: size.height });
    }
    if (!pagesData.length) throw new Error('empty_batch');

    const orientationFor = (w, h) => (w > h ? 'landscape' : 'portrait');
    const doc = new JsPDF({
      unit: 'pt',
      format: 'a4',
      orientation: orientationFor(pagesData[0].width, pagesData[0].height),
      compress: true,
    });
    const margin = 16;
    pagesData.forEach((item, index) => {
      const orientation = orientationFor(item.width, item.height);
      if (index > 0) doc.addPage('a4', orientation);
      const pageW = doc.internal.pageSize.getWidth();
      const pageH = doc.internal.pageSize.getHeight();
      const areaW = pageW - margin * 2;
      const areaH = pageH - margin * 2;
      const scale = Math.min(areaW / item.width, areaH / item.height);
      const w = item.width * scale;
      const h = item.height * scale;
      const x = (pageW - w) / 2;
      const y = (pageH - h) / 2;
      const type = item.page.mime === 'image/png' ? 'PNG' : 'JPEG';
      doc.addImage(item.dataUrl, type, x, y, w, h, undefined, 'FAST');
    });
    const filename = `ControleGSM_Scan_${formatTimestampForFile(new Date(batch.createdAt))}_${pagesData.length}p.pdf`;
    doc.save(filename);
    toast(`تم إنشاء ملف PDF من ${pagesLabel(pagesData.length)}: ${filename}`, 'success', 'pdf');
  } catch (err) {
    console.error('[PDF]', err);
    toast('تعذّر إنشاء ملف PDF. تأكد من أن الصور ما تزال موجودة.', 'error');
  } finally {
    state.pdfBusy = null;
    if (button.isConnected) {
      button.disabled = false;
      button.innerHTML = original;
    }
  }
}

// ============================================================================
//  Clavier, fermeture de page, démarrage
// ============================================================================
document.addEventListener('keydown', (ev) => {
  if (!el.confirmModal.classList.contains('hidden')) {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      closeConfirm(false);
    }
    return;
  }
  if (!el.lightbox.classList.contains('hidden')) {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      closeLightbox();
    } else if (ev.key === 'ArrowLeft') {
      ev.preventDefault();
      navLightbox(1);
    } else if (ev.key === 'ArrowRight') {
      ev.preventDefault();
      navLightbox(-1);
    }
    return;
  }
  if (ev.key === 'Escape' && el.stage.classList.contains('pseudo-fullscreen')) {
    el.stage.classList.remove('pseudo-fullscreen');
    updateFullscreenIcon();
    renderLiveUI();
  }
});

window.addEventListener('beforeunload', (ev) => {
  if (state.videoRec || state.audioRec) {
    ev.preventDefault();
    ev.returnValue = '';
  }
});

document.addEventListener('pointerdown', () => {
  primeAudioContext();
}, { passive: true });

async function fetchBootstrap() {
  const res = await apiFetch('/api/bootstrap');
  if (!res.ok || !res.data) return;
  if (res.data.server) {
    el.lanAddress.textContent = `${res.data.server.lanIp}:${res.data.server.httpsPort}`;
    el.lanAddress.title = `عنوان الهاتف على الشبكة: https://${res.data.server.lanIp}:${res.data.server.httpsPort}/phone`;
  }
  if (res.data.pair && !state.pair) updatePair(res.data.pair);
}

async function init() {
  initMeter();
  updateFullscreenIcon();
  state.pairExpiryTimer = setInterval(tickPairCountdown, 500);
  connectWS();
  fetchBootstrap();
  loadPhotos(false);
  loadScans(false);
  renderDevices();
  renderActiveChip();
  renderLiveUI();
}

init();
