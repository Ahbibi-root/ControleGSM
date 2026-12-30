import { mountIconSprite, hydrateIcons, icon } from './icons.js';
import {
  defaultQuad,
  fullQuad,
  cloneQuad,
  clamp01,
  isConvexQuad,
  detectDocumentCorners,
  warpPerspective,
  applyScanFilter,
} from './scanner-core.js';

mountIconSprite();
hydrateIcons();

// ============================================================================
//  Constantes & utilitaires
// ============================================================================
const LS_TOKEN = 'controle-gsm-phone-token';
const PHOTO_MAX_BYTES = 60 * 1024 * 1024;
const SCAN_MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const QUALITIES = ['480p', '720p', '1080p', 'max'];
const MAX_CAPTURE_DIM = 2400;
const PREVIEW_DIM = 1000;
const FILTER_LABELS = { original: 'أصلي', enhance: 'محسّن', gray: 'رمادي', bw: 'أبيض وأسود' };
const IMG_BY_EXT = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
  bmp: 'image/bmp', avif: 'image/avif', heic: 'image/heic', heif: 'image/heif',
};

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const el = {
  viewLoading: $('#viewLoading'),
  viewPair: $('#viewPair'),
  viewUnpaired: $('#viewUnpaired'),
  viewApp: $('#viewApp'),

  pairForm: $('#pairForm'),
  pairCodeInput: $('#pairCodeInput'),
  pairError: $('#pairError'),
  pairSubmit: $('#pairSubmit'),
  pairSubmitLabel: $('#pairSubmitLabel'),
  pairConnectBox: $('#pairConnectBox'),
  pairConnectTitle: $('#pairConnectTitle'),
  pairConnectText: $('#pairConnectText'),

  unpairTitle: $('#unpairTitle'),
  unpairText: $('#unpairText'),
  unpairReload: $('#unpairReload'),

  deviceNameLabel: $('#deviceNameLabel'),
  pcPill: $('#pcPill'),
  pcPillText: $('#pcPillText'),
  batteryPill: $('#batteryPill'),
  batteryText: $('#batteryText'),
  wsPill: $('#wsPill'),
  btnUnpairLocal: $('#btnUnpairLocal'),

  tabCamera: $('#tabCamera'),
  tabScan: $('#tabScan'),
  tabPhotos: $('#tabPhotos'),
  navBtns: $$('.bnav-btn'),

  camStage: $('#camStage'),
  localVideo: $('#localVideo'),
  camOff: $('#camOff'),
  camLoading: $('#camLoading'),
  camLoadingText: $('#camLoadingText'),
  camLivePill: $('#camLivePill'),
  micLivePill: $('#micLivePill'),
  camError: $('#camError'),
  camErrorTitle: $('#camErrorTitle'),
  camErrorText: $('#camErrorText'),
  btnCamRetry: $('#btnCamRetry'),
  btnCamEnable: $('#btnCamEnable'),
  btnCamToggle: $('#btnCamToggle'),
  btnMicToggle: $('#btnMicToggle'),
  btnSwitchCam: $('#btnSwitchCam'),
  btnTorch: $('#btnTorch'),
  camToggleLabel: $('#camToggleLabel'),
  micToggleLabel: $('#micToggleLabel'),
  torchLabel: $('#torchLabel'),
  qualitySelect: $('#qualitySelect'),

  scanStage: $('#scanStage'),
  scanVideo: $('#scanVideo'),
  scanGuide: $('#scanGuide'),
  scanOff: $('#scanOff'),
  scanLoading: $('#scanLoading'),
  scanLoadingText: $('#scanLoadingText'),
  scanHintPill: $('#scanHintPill'),
  scanError: $('#scanError'),
  scanErrorTitle: $('#scanErrorTitle'),
  scanErrorText: $('#scanErrorText'),
  btnScanRetry: $('#btnScanRetry'),
  btnScanEnable: $('#btnScanEnable'),
  btnScanTorch: $('#btnScanTorch'),
  btnCapture: $('#btnCapture'),
  btnScanSwitch: $('#btnScanSwitch'),
  scanBatchTitle: $('#scanBatchTitle'),
  scanBatchInfo: $('#scanBatchInfo'),
  btnNewBatch: $('#btnNewBatch'),
  scanSessionPages: $('#scanSessionPages'),

  photoInput: $('#photoInput'),
  btnPickPhotos: $('#btnPickPhotos'),
  btnClearQueue: $('#btnClearQueue'),
  queueSummary: $('#queueSummary'),
  uploadQueue: $('#uploadQueue'),
  queueEmpty: $('#queueEmpty'),
  scanBadge: $('#scanBadge'),
  photosBadge: $('#photosBadge'),

  scanEditor: $('#scanEditor'),
  editorBack: $('#editorBack'),
  editorTitle: $('#editorTitle'),
  editorSubtitle: $('#editorSubtitle'),
  editorStepPill: $('#editorStepPill'),
  cropStep: $('#cropStep'),
  cropViewport: $('#cropViewport'),
  cropStage: $('#cropStage'),
  cropImage: $('#cropImage'),
  cropPolygon: $('#cropPolygon'),
  cropHandles: $$('.crop-handle'),
  btnAutoCrop: $('#btnAutoCrop'),
  btnFullCrop: $('#btnFullCrop'),
  btnCropRotate: $('#btnCropRotate'),
  btnCropReset: $('#btnCropReset'),
  cropHint: $('#cropHint'),
  btnCropCancel: $('#btnCropCancel'),
  btnCropNext: $('#btnCropNext'),
  filterStep: $('#filterStep'),
  filterPreview: $('#filterPreview'),
  filterChips: $('#filterChips'),
  filterChipBtns: $$('#filterChips .filter-chip'),
  filterHint: $('#filterHint'),
  sendStatus: $('#sendStatus'),
  btnFilterBack: $('#btnFilterBack'),
  btnSendScan: $('#btnSendScan'),
  btnSendScanLabel: $('#btnSendScanLabel'),
  editorBusy: $('#editorBusy'),
  editorBusyText: $('#editorBusyText'),

  toastStack: $('#toastStack'),
};

const state = {
  view: 'loading',
  token: '',
  deviceId: null,
  deviceName: '',
  tab: 'camera',

  ws: null,
  wsConnected: false,
  wsRetryTimer: null,
  wsFailStreak: 0,
  wsEverOpened: false,
  wsManualClose: false,
  revokedFlag: false,
  replacedFlag: false,
  loadingFallbackTimer: null,
  pairing: false,
  pcOnline: false,

  cam: {
    userOn: false, userFacing: 'environment', userQuality: '1080p', scanFacing: 'environment', scanQuality: 'max',
    on: false, facing: 'environment', facingActual: 'environment',
    quality: '1080p', qualityActual: '1080p', purpose: 'stream', sig: '',
    track: null, stream: null, settings: null,
    torchSupported: false, torchOn: false,
    busy: false, error: null, failedSig: '', queue: Promise.resolve(),
  },
  mic: { desired: false, track: null, stream: null, busy: false, queue: Promise.resolve() },

  rtc: null,

  battery: { supported: false, level: null, charging: false },
  wakeLock: null,

  uploadQueue: [],
  uploadSeq: 0,
  uploading: false,
  uploadAnnounced: 0,

  scan: {
    batchId: '',
    pages: [],
    pageSeq: 0,
    editorOpen: false,
    step: 'crop',
    busy: false,
    sending: false,
    srcCanvas: null,
    srcW: 0,
    srcH: 0,
    cropUrl: '',
    quad: defaultQuad(),
    autoQuad: null,
    drag: null,
    detectSeq: 0,
    warpFull: null,
    previewRgba: null,
    previewW: 0,
    previewH: 0,
    filter: 'original',
    previewUrls: new Map(),
    filterJob: 0,
  },
};

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} بايت`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} ك.ب`;
  return `${(n / (1024 * 1024)).toFixed(1)} م.ب`;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function newBatchId() {
  return `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function readStoredToken() {
  try { return localStorage.getItem(LS_TOKEN) || ''; } catch { return state.token || ''; }
}

function storeToken(token) {
  try {
    if (token) localStorage.setItem(LS_TOKEN, token);
    else localStorage.removeItem(LS_TOKEN);
  } catch { /* stockage indisponible (navigation privée) */ }
}

function showToast(message, type = 'info', iconName = null) {
  const icons = { success: 'check-circle', error: 'alert', info: 'info' };
  const node = document.createElement('div');
  node.className = `toast ${type}`;
  node.setAttribute('role', type === 'error' ? 'alert' : 'status');
  node.innerHTML = `${icon(iconName || icons[type] || 'info')}<span>${esc(message)}</span>`;
  el.toastStack.appendChild(node);
  while (el.toastStack.children.length > 3) el.toastStack.firstElementChild.remove();
  setTimeout(() => {
    node.classList.add('out');
    setTimeout(() => node.remove(), 260);
  }, type === 'error' ? 5600 : 3800);
}

// ============================================================================
//  Vues & appairage
// ============================================================================
function setView(view) {
  state.view = view;
  el.viewLoading.classList.toggle('hidden', view !== 'loading');
  el.viewPair.classList.toggle('hidden', view !== 'pair');
  el.viewUnpaired.classList.toggle('hidden', view !== 'unpaired');
  el.viewApp.classList.toggle('hidden', view !== 'app');
}

function detectPlatform() {
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'other';
}

function detectBrowser() {
  const ua = navigator.userAgent || '';
  if (/Edg\//.test(ua)) return 'Edge';
  if (/OPR\//.test(ua)) return 'Opera';
  if (/Firefox\//.test(ua)) return 'Firefox';
  if (/Chrome\//.test(ua)) return 'Chrome';
  if (/Safari\//.test(ua)) return 'Safari';
  return 'browser';
}

function cleanUrl() {
  try { history.replaceState(null, '', '/phone'); } catch { /* ignore */ }
}

function showPairError(message) {
  el.pairError.textContent = message;
  el.pairError.classList.remove('hidden');
}

function clearPairError() {
  el.pairError.classList.add('hidden');
  el.pairError.textContent = '';
  el.pairCodeInput.classList.remove('is-invalid');
}

function markPairInvalid() {
  el.pairCodeInput.classList.remove('is-invalid');
  // Force le redémarrage de l'animation de secousse.
  void el.pairCodeInput.offsetWidth;
  el.pairCodeInput.classList.add('is-invalid');
  try { el.pairCodeInput.focus(); } catch { /* ignore */ }
}

function setPairBusy(busy) {
  el.pairSubmit.disabled = busy;
  el.pairCodeInput.disabled = busy;
  el.pairSubmitLabel.textContent = busy ? 'جارٍ التحقق من الرمز...' : 'ربط الهاتف';
  const holder = el.pairSubmit.firstElementChild;
  if (holder) holder.innerHTML = busy ? '<span class="spinner"></span>' : icon('link');
  el.pairConnectBox.classList.toggle('hidden', !busy);
  if (busy) {
    el.pairConnectTitle.textContent = 'جارٍ الربط بالحاسوب...';
    el.pairConnectText.textContent = 'يتم الآن التحقق من الرمز وإنشاء اتصال مباشر داخل شبكتك المحلية.';
  }
}

async function submitPair(rawCode) {
  if (state.pairing) return;
  const code = String(rawCode ?? '').trim();
  if (!/^\d{6}$/.test(code)) {
    showPairError('أدخل الرمز المكوّن من 6 أرقام كما يظهر على شاشة الحاسوب.');
    markPairInvalid();
    return;
  }
  state.pairing = true;
  clearPairError();
  setPairBusy(true);
  try {
    const res = await fetch('/api/pair', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code,
        info: { platform: detectPlatform(), browser: detectBrowser() },
      }),
    });
    let data = null;
    try { data = await res.json(); } catch { data = null; }
    if (res.status === 201 && data && data.token) {
      state.token = data.token;
      state.deviceId = data.deviceId || null;
      state.deviceName = data.name || 'هاتف';
      storeToken(data.token);
      cleanUrl();
      state.pcOnline = false;
      showApp();
      connectWS();
      showToast(`تم ربط الهاتف «${state.deviceName}» بالحاسوب بنجاح.`, 'success', 'check-circle');
      return;
    }
    if (res.status === 403) {
      showPairError(data?.message || 'الرمز غير صحيح أو انتهت صلاحيته. اطلب رمزًا جديدًا من الحاسوب.');
    } else if (res.status === 429) {
      showPairError(data?.message || 'محاولات كثيرة غير صحيحة. انتظر دقيقة ثم أعد المحاولة.');
    } else {
      showPairError(data?.message || `تعذّر الربط (رمز ${res.status}). أعد المحاولة.`);
    }
    markPairInvalid();
  } catch {
    showPairError('تعذّر الوصول إلى الخادم. تأكد من أن الحاسوب مشغّل وأن الهاتف على نفس شبكة الواي فاي.');
  } finally {
    state.pairing = false;
    setPairBusy(false);
  }
}

el.pairForm.addEventListener('submit', (ev) => {
  ev.preventDefault();
  submitPair(el.pairCodeInput.value);
});

el.pairCodeInput.addEventListener('input', () => {
  const digits = el.pairCodeInput.value.replace(/\D/g, '').slice(0, 6);
  if (el.pairCodeInput.value !== digits) el.pairCodeInput.value = digits;
  el.pairCodeInput.classList.remove('is-invalid');
  if (el.pairError.textContent) clearPairError();
  if (digits.length === 6 && !state.pairing) submitPair(digits);
});

el.unpairReload.addEventListener('click', () => {
  window.location.href = '/phone';
});

function showUnpaired(reason = 'revoked') {
  state.wsManualClose = true;
  clearTimeout(state.wsRetryTimer);
  clearTimeout(state.loadingFallbackTimer);
  const ws = state.ws;
  state.ws = null;
  state.wsConnected = false;
  if (ws) { try { ws.close(); } catch { /* ignore */ } }
  closeRtc();
  if (state.scan.editorOpen) closeEditor();
  releaseCamera();
  releaseMic();
  if (reason !== 'replaced') {
    state.token = '';
    storeToken('');
  }
  setView('unpaired');
  if (reason === 'replaced') {
    el.unpairTitle.textContent = 'تم فتح المنصة في نافذة أخرى';
    el.unpairText.textContent = 'يُسمح باتصال واحد لكل هاتف. هذه الصفحة لم تعد متصلة بالحاسوب؛ استعمل النافذة الأحدث في متصفح هاتفك، أو اضغط الزر أدناه لإعادة الاتصال من هنا.';
  } else if (reason === 'invalid') {
    el.unpairTitle.textContent = 'انتهت صلاحية الربط';
    el.unpairText.textContent = 'لم يعد رمز هذا الهاتف صالحًا على الحاسوب (ربما أُعيد ضبط الخادم أو حُذف الهاتف). امسح رمز QR الظاهر على شاشة الحاسوب من جديد.';
  } else {
    el.unpairTitle.textContent = 'تم إلغاء ربط هذا الهاتف';
    el.unpairText.textContent = 'لم يعد هذا الهاتف مرتبطًا بالحاسوب. لاستعماله من جديد امسح رمز QR الظاهر على شاشة الحاسوب من كاميرا هاتفك.';
  }
  updateWakeLock();
}

el.btnUnpairLocal.addEventListener('click', () => {
  // Déconnexion locale uniquement : l'appareil reste appairé côté PC.
  state.wsManualClose = true;
  clearTimeout(state.wsRetryTimer);
  const ws = state.ws;
  state.ws = null;
  state.wsConnected = false;
  if (ws) ws.close();
  closeRtc();
  releaseCamera();
  releaseMic();
  state.token = '';
  storeToken('');
  el.pairCodeInput.value = '';
  el.pairCodeInput.disabled = false;
  clearPairError();
  setView('pair');
  updateWakeLock();
  showToast('تم فصل هذا الهاتف من الصفحة. يمكنك إدخال رمز جديد من الحاسوب.', 'info', 'info');
});

// ============================================================================
//  WebSocket (signalisation, commandes, présence du PC)
// ============================================================================
function sendWs(payload) {
  const ws = state.ws;
  if (!ws || ws.readyState !== 1) return false;
  try { ws.send(JSON.stringify(payload)); return true; } catch { return false; }
}

function setPcOnline(online) {
  state.pcOnline = !!online;
  renderConnectionUI();
}

function renderConnectionUI() {
  if (state.wsConnected) {
    el.wsPill.className = 'pill pill-success';
    el.wsPill.innerHTML = `${icon('wifi')}<span>متصل</span>`;
  } else {
    el.wsPill.className = 'pill pill-warning';
    el.wsPill.innerHTML = '<span class="spinner small"></span><span>جارٍ الاتصال</span>';
  }
  const pc = state.wsConnected && state.pcOnline;
  el.pcPill.className = `pc-presence ${pc ? 'is-online' : 'is-offline'}`;
  el.pcPillText.textContent = !state.wsConnected
    ? 'جارٍ الاتصال بالخادم...'
    : (pc ? 'الحاسوب متصل' : 'الحاسوب غير متصل — افتح لوحة التحكم على الحاسوب');
}

function scheduleWsReconnect() {
  clearTimeout(state.wsRetryTimer);
  const delay = Math.min(5000, 1200 * Math.max(1, state.wsFailStreak || 1));
  state.wsRetryTimer = setTimeout(() => {
    if (state.wsManualClose || !state.token || state.view === 'unpaired') return;
    connectWS();
  }, delay);
}

async function verifyTokenViaPing() {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2500);
    const res = await fetch('/api/ping', {
      cache: 'no-store',
      signal: ctrl.signal,
      headers: { 'Authorization': `Bearer ${state.token}` },
    });
    clearTimeout(timer);
    if (res.status === 401 && state.token && !state.wsConnected && state.view !== 'pair' && !state.wsManualClose) {
      showUnpaired('invalid');
    }
  } catch {
    // Serveur injoignable : on continue simplement les tentatives de reconnexion.
  }
}

function connectWS() {
  if (!state.token) return;
  clearTimeout(state.wsRetryTimer);
  state.wsManualClose = false;
  const previous = state.ws;
  state.ws = null;
  if (previous) { try { previous.close(); } catch { /* ignore */ } }

  let ws;
  try {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    ws = new WebSocket(`${proto}//${location.host}/ws?token=${encodeURIComponent(state.token)}`);
  } catch {
    scheduleWsReconnect();
    return;
  }
  state.ws = ws;
  let opened = false;

  ws.addEventListener('open', () => {
    if (state.ws !== ws) return;
    opened = true;
    state.wsConnected = true;
    state.wsEverOpened = true;
    state.wsFailStreak = 0;
    clearTimeout(state.loadingFallbackTimer);
    if (state.view !== 'app') showApp();
    renderConnectionUI();
    sendStatus();
  });

  ws.addEventListener('message', (ev) => {
    if (state.ws !== ws) return;
    let msg;
    try { msg = JSON.parse(ev.data); } catch { return; }
    handleWsMessage(msg);
  });

  ws.addEventListener('close', (ev) => {
    if (state.ws !== ws) return;
    state.ws = null;
    state.wsConnected = false;
    closeRtc();

    if (state.revokedFlag || ev.code === 4001) {
      state.revokedFlag = false;
      showUnpaired('revoked');
      return;
    }
    if (state.replacedFlag || ev.code === 4002) {
      state.replacedFlag = false;
      showUnpaired('replaced');
      return;
    }
    if (state.wsManualClose) return;

    renderConnectionUI();
    if (!opened) {
      state.wsFailStreak = (state.wsFailStreak || 0) + 1;
      verifyTokenViaPing();
    }
    scheduleWsReconnect();
  });

  ws.addEventListener('error', () => {
    // 'close' suit et gère la reconnexion.
  });
}

function handleWsMessage(msg) {
  switch (msg.type) {
    case 'hello':
      if (msg.device) {
        state.deviceId = msg.device.id || state.deviceId;
        state.deviceName = msg.device.name || state.deviceName;
        el.deviceNameLabel.textContent = state.deviceName || 'هاتف';
      }
      setPcOnline(!!msg.pcOnline);
      break;
    case 'pc:presence':
      setPcOnline(!!msg.online);
      break;
    case 'signal':
      handleSignal(msg.data);
      break;
    case 'command':
      handleRemoteCommand(msg.command);
      break;
    case 'revoked':
      state.revokedFlag = true;
      break;
    case 'replaced':
      state.replacedFlag = true;
      break;
    case 'device:renamed':
      if (msg.name) {
        state.deviceName = msg.name;
        el.deviceNameLabel.textContent = msg.name;
      }
      break;
    default:
      break;
  }
}

function renderBattery() {
  const b = state.battery;
  if (!b.supported || typeof b.level !== 'number') {
    el.batteryPill.classList.add('hidden');
    return;
  }
  el.batteryPill.classList.remove('hidden');
  el.batteryText.textContent = `${Math.round(b.level * 100)}%`;
  el.batteryPill.classList.toggle('is-low', b.level <= 0.15 && !b.charging);
  el.batteryPill.classList.toggle('is-charging', !!b.charging);
  el.batteryPill.title = b.charging ? 'البطارية قيد الشحن' : 'مستوى بطارية الهاتف';
}

function initBattery() {
  if (typeof navigator.getBattery !== 'function') return;
  navigator.getBattery().then((bat) => {
    state.battery.supported = true;
    const update = () => {
      state.battery.level = typeof bat.level === 'number' ? bat.level : null;
      state.battery.charging = !!bat.charging;
      renderBattery();
      sendStatus();
    };
    bat.addEventListener('levelchange', update);
    bat.addEventListener('chargingchange', update);
    update();
  }).catch(() => { /* API absente ou refusée */ });
}

// ============================================================================
//  Statut envoyé au PC + caméra / micro
// ============================================================================
function buildStatus() {
  const cam = state.cam;
  const mic = state.mic;
  const camLive = !!(cam.track && cam.track.readyState === 'live');
  const micLive = !!(mic.track && mic.track.readyState === 'live');
  return {
    cameraOn: camLive,
    micOn: micLive,
    facing: cam.facingActual === 'user' ? 'user' : 'environment',
    torchSupported: !!cam.torchSupported,
    torchOn: !!(camLive && cam.torchOn),
    quality: QUALITIES.includes(cam.qualityActual) ? cam.qualityActual : '1080p',
    purpose: cam.purpose === 'scan' ? 'scan' : 'stream',
    battery: state.battery.supported && typeof state.battery.level === 'number' ? state.battery.level : null,
    charging: !!state.battery.charging,
  };
}

function sendStatus() {
  if (!state.wsConnected) return;
  sendWs({ type: 'status', status: buildStatus() });
}

function getLiveVideoTrack() {
  const t = state.cam.track;
  return t && t.readyState === 'live' ? t : null;
}

function getLiveAudioTrack() {
  const t = state.mic.track;
  return t && t.readyState === 'live' ? t : null;
}

function oppositeFacing(facing) {
  return facing === 'environment' ? 'user' : 'environment';
}

function targetSig(target) {
  return `${target.purpose}|${target.facing}|${target.quality}`;
}

function effectiveTarget() {
  if (state.tab === 'scan') {
    return { on: true, facing: state.cam.scanFacing, quality: state.cam.scanQuality || 'max', purpose: 'scan' };
  }
  return { on: state.cam.userOn, facing: state.cam.userFacing, quality: state.cam.userQuality, purpose: 'stream' };
}

function qualityConstraints(quality) {
  switch (quality) {
    case '480p':
      return { width: { ideal: 854 }, height: { ideal: 480 }, frameRate: { ideal: 30, max: 30 } };
    case '720p':
      return { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 } };
    case '1080p':
      return { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30, max: 30 } };
    default:
      return { width: { ideal: 3840 }, height: { ideal: 2160 }, frameRate: { ideal: 30 } };
  }
}

function videoEls() {
  return [el.localVideo, el.scanVideo];
}

function detachVideo() {
  for (const v of videoEls()) {
    try { v.srcObject = null; } catch { /* ignore */ }
  }
}

function attachVideoStream(stream) {
  for (const v of videoEls()) {
    try {
      v.srcObject = stream;
      const p = v.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch { /* ignore */ }
  }
}

function tryPlayVideos() {
  for (const v of videoEls()) {
    if (!v.srcObject) continue;
    try {
      const p = v.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch { /* ignore */ }
  }
}

function makeMediaError(name, message) {
  const err = new Error(message || name || 'media_error');
  err.name = name || 'MediaError';
  return err;
}

async function acquireCameraStream(target) {
  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
    throw makeMediaError('NotSupportedError', 'unsupported');
  }
  const full = qualityConstraints(target.quality);
  const profiles = [];
  profiles.push({ facing: target.facing, constraints: { ...full, facingMode: { ideal: target.facing } } });
  if (target.facing === 'environment') {
    profiles.push({ facing: 'user', constraints: { ...full, facingMode: { ideal: 'user' } } });
  }
  profiles.push({ facing: target.facing, constraints: { facingMode: { ideal: target.facing } } });
  if (target.facing === 'environment') {
    profiles.push({ facing: 'user', constraints: { facingMode: { ideal: 'user' } } });
  }
  let lastErr = null;
  for (const profile of profiles) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: profile.constraints });
      if (!stream.getVideoTracks().length) {
        stream.getTracks().forEach((t) => { try { t.stop(); } catch { /* ignore */ } });
        throw makeMediaError('NotFoundError', 'no_video_track');
      }
      return { stream, actualFacing: profile.facing, profileFacing: target.facing };
    } catch (err) {
      lastErr = err || makeMediaError('NotFoundError');
      const name = lastErr.name || '';
      if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') break;
      if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') break;
      if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        // Caméra arrière absente : on tente encore la caméra avant.
        if (profile.facing === target.facing && target.facing === 'environment') continue;
        break;
      }
      // OverconstrainedError, TypeError... : on essaie le profil suivant, moins strict.
    }
  }
  throw lastErr || makeMediaError('NotFoundError');
}

function mapCameraError(err, target) {
  const name = err?.name || '';
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
    return {
      title: 'لم يُسمح بالوصول إلى الكاميرا',
      text: 'اضغط على رمز القفل أو معلومات الموقع بجانب العنوان في المتصفح، واسمح بالوصول إلى الكاميرا، ثم أعد المحاولة.',
    };
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return { title: 'لم يتم العثور على كاميرا', text: 'تأكد من أن الهاتف يحتوي على كاميرا متاحة، ثم أعد المحاولة.' };
  }
  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') {
    return { title: 'الكاميرا مشغولة', text: 'قد يستعملها تطبيق آخر. أغلق التطبيقات التي تستعمل الكاميرا ثم أعد المحاولة.' };
  }
  if (name === 'OverconstrainedError') {
    return { title: 'دقة الكاميرا غير مدعومة', text: `تعذّر تشغيل الكاميرا بالدقة «${target.quality}». جرّب دقة أقل ثم أعد المحاولة.` };
  }
  if (name === 'NotSupportedError') {
    return { title: 'المتصفح لا يدعم الكاميرا', text: 'افتح هذه الصفحة في متصفح حديث (Chrome أو Safari) عبر رابط HTTPS الظاهر على الحاسوب.' };
  }
  return { title: 'تعذّر تشغيل الكاميرا', text: 'تحقق من أذونات الكاميرا في إعدادات المتصفح ثم أعد المحاولة.' };
}

function mapMicError(err) {
  const name = err?.name || '';
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
    return 'لم يُسمح بالوصول إلى الميكروفون. اسمح به من إعدادات المتصفح ثم أعد المحاولة.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') return 'لم يتم العثور على ميكروفون في هذا الهاتف.';
  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') return 'الميكروفون مشغول بتطبيق آخر. أغلقه ثم أعد المحاولة.';
  if (name === 'NotSupportedError' || !navigator.mediaDevices?.getUserMedia) return 'هذا المتصفح لا يدعم التقاط الصوت.';
  return 'تعذّر تشغيل الميكروفون. تحقق من الأذونات ثم أعد المحاولة.';
}

function releaseCamera() {
  const cam = state.cam;
  if (cam.track) { try { cam.track.onended = null; } catch { /* ignore */ } }
  if (cam.stream) {
    cam.stream.getTracks().forEach((t) => { try { t.stop(); } catch { /* ignore */ } });
  }
  detachVideo();
  cam.track = null;
  cam.stream = null;
  cam.sig = '';
  cam.on = false;
  cam.busy = false;
  cam.torchOn = false;
  cam.torchSupported = false;
  cam.settings = null;
  bindTrack('video', null);
}

function reconcileCamera() {
  const cam = state.cam;
  cam.queue = cam.queue.then(runCameraReconcile, runCameraReconcile);
}

function maybeReconcileCamera() {
  const cam = state.cam;
  const target = effectiveTarget();
  const sig = targetSig(target);
  if (cam.busy) return;
  if (!target.on) {
    if (cam.track || cam.on) reconcileCamera();
    return;
  }
  if (cam.track && cam.track.readyState === 'live' && cam.sig === sig) return;
  if (cam.error && cam.failedSig === sig) return;
  reconcileCamera();
}

function handleCameraEnded(track) {
  const cam = state.cam;
  if (cam.track !== track) return;
  cam.track = null;
  cam.stream = null;
  cam.sig = '';
  cam.on = false;
  cam.busy = false;
  cam.torchOn = false;
  cam.torchSupported = false;
  cam.settings = null;
  detachVideo();
  bindTrack('video', null);
  const target = effectiveTarget();
  if (target.on) {
    // La caméra du scanner est demandée en qualité maximale ; certaines caméras
    // (ou le pilote) coupent le flux 4K. On retombe automatiquement sur 1080p.
    if (target.purpose === 'scan' && cam.scanQuality === 'max') {
      cam.scanQuality = '1080p';
      cam.error = null;
      cam.failedSig = '';
      renderCamUI();
      sendStatus();
      updateWakeLock();
      showToast('دقة كاميرا المسح القصوى غير مستقرة على هذا الجهاز؛ تم التبديل تلقائيًا إلى 1080p.', 'info', 'info');
      reconcileCamera();
      return;
    }
    cam.error = {
      title: 'توقفت الكاميرا',
      text: 'أوقفت الكاميرا نفسها (ربما بسبب استعمال تطبيق آخر للكاميرا أو إطفاء الشاشة). اضغط «إعادة المحاولة» لاستئناف البث.',
    };
    cam.failedSig = targetSig(target);
    if (target.purpose === 'stream') cam.userOn = false;
  }
  renderCamUI();
  sendStatus();
  updateWakeLock();
}

async function runCameraReconcile() {
  const cam = state.cam;
  let target;
  let sig;
  try {
    target = effectiveTarget();
    sig = targetSig(target);
  } catch { return; }
  if (!target.on) {
    const hadStream = !!(cam.track || cam.stream || cam.busy);
    cam.error = null;
    cam.failedSig = '';
    cam.busy = false;
    releaseCamera();
    cam.purpose = target.purpose;
    cam.facing = target.facing;
    cam.facingActual = target.facing;
    cam.quality = target.quality;
    cam.qualityActual = target.quality;
    renderCamUI();
    if (hadStream) sendStatus();
    updateWakeLock();
    return;
  }

  if (cam.track && cam.track.readyState === 'live' && cam.sig === sig) {
    cam.error = null;
    cam.failedSig = '';
    cam.busy = false;
    renderCamUI();
    return;
  }
  if (cam.error && cam.failedSig === sig) {
    cam.busy = false;
    renderCamUI();
    return;
  }

  if (cam.track || cam.stream) releaseCamera();
  cam.busy = true;
  cam.error = null;
  cam.failedSig = '';
  cam.purpose = target.purpose;
  cam.facing = target.facing;
  cam.quality = target.quality;
  renderCamUI();

  let acquired = null;
  try {
    acquired = await acquireCameraStream(target);
  } catch (err) {
    cam.busy = false;
    cam.error = mapCameraError(err, target);
    cam.failedSig = sig;
    cam.track = null;
    cam.stream = null;
    cam.sig = '';
    cam.on = false;
    cam.torchOn = false;
    cam.torchSupported = false;
    cam.qualityActual = target.quality;
    if (target.purpose === 'stream') cam.userOn = false;
    detachVideo();
    renderCamUI();
    sendStatus();
    updateWakeLock();
    maybeReconcileCamera();
    return;
  }

  // La cible a changé pendant l'acquisition (onglet quitté, qualité modifiée...).
  const after = effectiveTarget();
  if (!after.on || targetSig(after) !== sig) {
    try { acquired.stream.getTracks().forEach((t) => t.stop()); } catch { /* ignore */ }
    cam.busy = false;
    renderCamUI();
    reconcileCamera();
    return;
  }

  const track = acquired.stream.getVideoTracks()[0];
  cam.track = track;
  cam.stream = acquired.stream;
  cam.sig = sig;
  cam.on = true;
  cam.busy = false;
  cam.error = null;
  cam.failedSig = '';
  cam.facingActual = acquired.actualFacing;
  cam.qualityActual = target.quality;
  let settings = {};
  try { settings = track.getSettings() || {}; } catch { settings = {}; }
  cam.settings = { width: settings.width || 0, height: settings.height || 0 };
  let caps = {};
  try {
    caps = (typeof track.getCapabilities === 'function' ? track.getCapabilities() : {}) || {};
  } catch { caps = {}; }
  cam.torchSupported = caps.torch === true && typeof track.applyConstraints === 'function';
  cam.torchOn = false;
  track.addEventListener('ended', () => handleCameraEnded(track));
  attachVideoStream(acquired.stream);
  bindTrack('video', track);
  renderCamUI();
  sendStatus();
  updateWakeLock();
  maybeReconcileCamera();
}

function releaseMic() {
  const mic = state.mic;
  if (mic.track) { try { mic.track.onended = null; } catch { /* ignore */ } }
  if (mic.stream) {
    mic.stream.getTracks().forEach((t) => { try { t.stop(); } catch { /* ignore */ } });
  }
  mic.track = null;
  mic.stream = null;
  mic.desired = false;
  mic.busy = false;
  bindTrack('audio', null);
}

function setMicDesired(value) {
  const mic = state.mic;
  mic.desired = !!value;
  mic.queue = mic.queue.then(runMicReconcile, runMicReconcile);
  renderCamUI();
}

async function runMicReconcile() {
  const mic = state.mic;
  try {
    if (mic.desired && !mic.track) {
      mic.busy = true;
      renderCamUI();
      let stream = null;
      try {
        if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
          throw makeMediaError('NotSupportedError', 'unsupported');
        }
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          video: false,
        });
        if (!mic.desired) {
          stream.getTracks().forEach((t) => { try { t.stop(); } catch { /* ignore */ } });
          mic.busy = false;
          renderCamUI();
          return;
        }
        const track = stream.getAudioTracks()[0];
        if (!track) throw makeMediaError('NotFoundError', 'no_audio_track');
        mic.stream = stream;
        mic.track = track;
        track.addEventListener('ended', () => {
          if (mic.track !== track) return;
          releaseMic();
          renderCamUI();
          sendStatus();
          updateWakeLock();
        });
        bindTrack('audio', track);
        mic.busy = false;
        renderCamUI();
        sendStatus();
        updateWakeLock();
      } catch (err) {
        if (stream) stream.getTracks().forEach((t) => { try { t.stop(); } catch { /* ignore */ } });
        mic.desired = false;
        mic.track = null;
        mic.stream = null;
        mic.busy = false;
        showToast(mapMicError(err), 'error');
        renderCamUI();
        sendStatus();
        updateWakeLock();
      }
      return;
    }
    if (!mic.desired && (mic.track || mic.stream)) {
      releaseMic();
      renderCamUI();
      sendStatus();
      updateWakeLock();
      return;
    }
    renderCamUI();
  } catch (err) {
    mic.busy = false;
    renderCamUI();
  }
}

async function setTorch(value) {
  const cam = state.cam;
  const track = getLiveVideoTrack();
  if (!track || !cam.torchSupported) {
    if (value) showToast('الفلاش غير متاح مع الكاميرا الحالية.', 'error');
    cam.torchOn = false;
    renderCamUI();
    return;
  }
  try {
    await track.applyConstraints({ advanced: [{ torch: !!value }] });
    cam.torchOn = !!value;
  } catch (err) {
    console.warn('[torch]', err);
    cam.torchOn = false;
    showToast('تعذّر تغيير حالة الفلاش على هذه الكاميرا.', 'error');
  }
  renderCamUI();
  sendStatus();
}

function switchCamera() {
  const cam = state.cam;
  cam.error = null;
  cam.failedSig = '';
  if (state.tab === 'scan') cam.scanFacing = oppositeFacing(cam.scanFacing);
  else cam.userFacing = oppositeFacing(cam.userFacing);
  reconcileCamera();
  renderCamUI();
}

function handleRemoteCommand(command) {
  if (!command || typeof command !== 'object') return;
  const cam = state.cam;
  switch (command.action) {
    case 'camera':
      cam.userOn = !!command.value;
      if (cam.userOn) { cam.error = null; cam.failedSig = ''; }
      reconcileCamera();
      break;
    case 'mic':
      setMicDesired(!!command.value);
      break;
    case 'torch':
      setTorch(!!command.value);
      break;
    case 'switch-camera':
      switchCamera();
      break;
    case 'quality':
      if (QUALITIES.includes(command.value)) {
        cam.userQuality = command.value;
        cam.failedSig = '';
        if (state.tab !== 'scan') reconcileCamera();
        renderCamUI();
      }
      break;
    default:
      break;
  }
}

// ============================================================================
//  Rendu de l'interface caméra / micro
// ============================================================================
function renderCamUI() {
  const cam = state.cam;
  const mic = state.mic;
  const camLive = !!(cam.track && cam.track.readyState === 'live');
  const micLive = !!(mic.track && mic.track.readyState === 'live');
  const camBusy = !!cam.busy;
  const scanTab = state.tab === 'scan';

  // --- Onglet caméra
  el.camStage.classList.toggle('is-off', !camLive && !camBusy);
  el.camOff.classList.toggle('hidden', camLive || camBusy);
  el.camLoading.classList.toggle('hidden', !camBusy);
  el.camLivePill.classList.toggle('hidden', !camLive);
  el.micLivePill.classList.toggle('hidden', !micLive);

  // --- Onglet scanner
  const scanReady = camLive && !camBusy;
  el.scanStage.classList.toggle('is-off', !scanReady);
  el.scanOff.classList.toggle('hidden', camLive || camBusy);
  el.scanLoading.classList.toggle('hidden', !camBusy);
  el.scanHintPill.classList.toggle('hidden', !scanReady);

  // --- Erreur caméra (bloc d'erreur dans la scène visible)
  if (cam.error) {
    el.camErrorTitle.textContent = cam.error.title;
    el.camErrorText.textContent = cam.error.text;
    el.scanErrorTitle.textContent = cam.error.title;
    el.scanErrorText.textContent = cam.error.text;
  }
  const showError = !!cam.error && !camBusy;
  el.camError.classList.toggle('hidden', !showError || state.tab !== 'camera');
  el.scanError.classList.toggle('hidden', !showError || !scanTab);

  // Miroir uniquement pour la caméra avant dans l'onglet caméra.
  el.localVideo.classList.toggle('mirror', cam.facingActual === 'user');

  // --- Boutons de l'onglet caméra
  el.btnCamToggle.classList.toggle('is-on', !!cam.userOn);
  el.btnCamToggle.setAttribute('aria-pressed', cam.userOn ? 'true' : 'false');
  const camIcon = el.btnCamToggle.querySelector('.action-icon');
  if (camIcon) camIcon.innerHTML = icon(cam.userOn ? 'camera' : 'camera-off');
  el.camToggleLabel.textContent = cam.userOn ? 'إيقاف الكاميرا' : 'تشغيل الكاميرا';

  const micOn = !!mic.desired || micLive;
  el.btnMicToggle.classList.toggle('is-on', micOn);
  el.btnMicToggle.classList.toggle('is-busy', !!mic.busy);
  el.btnMicToggle.setAttribute('aria-pressed', micOn ? 'true' : 'false');
  const micIcon = el.btnMicToggle.querySelector('.action-icon');
  if (micIcon) micIcon.innerHTML = icon(micOn ? 'mic' : 'mic-off');
  el.micToggleLabel.textContent = micOn ? 'إيقاف الميكروفون' : 'تشغيل الميكروفون';

  el.btnSwitchCam.disabled = !(camLive || camBusy);
  el.btnSwitchCam.classList.toggle('is-busy', camBusy);

  const torchOn = camLive && !!cam.torchOn;
  el.btnTorch.disabled = !(camLive && cam.torchSupported);
  el.btnTorch.classList.toggle('is-on', torchOn);
  el.btnTorch.setAttribute('aria-pressed', torchOn ? 'true' : 'false');
  const torchIcon = el.btnTorch.querySelector('.action-icon');
  if (torchIcon) torchIcon.innerHTML = icon(torchOn ? 'zap' : 'zap-off');
  el.torchLabel.textContent = torchOn ? 'الفلاش مفعّل' : 'الفلاش';

  if (el.qualitySelect.value !== cam.userQuality) el.qualitySelect.value = cam.userQuality;

  // --- Boutons de l'onglet scanner
  el.btnScanTorch.disabled = !(camLive && cam.torchSupported);
  el.btnScanTorch.classList.toggle('is-on', torchOn);
  el.btnScanTorch.setAttribute('aria-pressed', torchOn ? 'true' : 'false');
  el.btnScanTorch.innerHTML = icon(torchOn ? 'zap' : 'zap-off');
  el.btnScanSwitch.disabled = !(camLive || camBusy);
  el.btnCapture.disabled = !scanReady;
  el.btnScanEnable.disabled = camBusy;
}

// ============================================================================
//  Onglets & verrouillage d'écran
// ============================================================================
function setTab(tab) {
  if (!['camera', 'scan', 'photos'].includes(tab)) return;
  if (state.tab === tab) {
    if (tab === 'camera' || tab === 'scan') tryPlayVideos();
    return;
  }
  const prev = state.tab;
  state.tab = tab;
  el.tabCamera.classList.toggle('hidden', tab !== 'camera');
  el.tabScan.classList.toggle('hidden', tab !== 'scan');
  el.tabPhotos.classList.toggle('hidden', tab !== 'photos');
  for (const btn of el.navBtns) {
    const active = btn.dataset.phoneTab === tab;
    btn.classList.toggle('is-active', active);
    if (active) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  }

  if (tab === 'scan' && prev !== 'scan') {
    // Le scanner démarre toujours avec la caméra arrière en haute définition.
    state.cam.scanFacing = 'environment';
    state.cam.scanQuality = 'max';
    state.cam.error = null;
    state.cam.failedSig = '';
  }
  if (tab !== 'scan' && prev === 'scan') {
    // À la sortie du scanner, on réessaiera la qualité maximale à la prochaine visite.
    state.cam.scanQuality = 'max';
    state.cam.error = null;
    state.cam.failedSig = '';
  }

  if (tab === 'camera' || tab === 'scan') tryPlayVideos();
  reconcileCamera();
  renderCamUI();
}

async function updateWakeLock() {
  const want = state.view === 'app' && !document.hidden
    && (!!state.cam.track || !!state.cam.busy || !!state.mic.track);
  try {
    if (want && !state.wakeLock && navigator.wakeLock && typeof navigator.wakeLock.request === 'function') {
      const lock = await navigator.wakeLock.request('screen');
      state.wakeLock = lock;
      lock.addEventListener('release', () => {
        if (state.wakeLock === lock) state.wakeLock = null;
      });
    } else if (!want && state.wakeLock) {
      const lock = state.wakeLock;
      state.wakeLock = null;
      try { await lock.release(); } catch { /* ignore */ }
    }
  } catch {
    state.wakeLock = null;
  }
}

// ============================================================================
//  Événements caméra / micro
// ============================================================================
el.btnCamToggle.addEventListener('click', () => {
  const cam = state.cam;
  cam.userOn = !cam.userOn;
  if (cam.userOn) { cam.error = null; cam.failedSig = ''; }
  reconcileCamera();
  renderCamUI();
});

el.btnCamEnable.addEventListener('click', () => {
  const cam = state.cam;
  cam.userOn = true;
  cam.error = null;
  cam.failedSig = '';
  reconcileCamera();
  renderCamUI();
});

el.btnCamRetry.addEventListener('click', () => {
  const cam = state.cam;
  cam.userOn = true;
  cam.error = null;
  cam.failedSig = '';
  reconcileCamera();
  renderCamUI();
});

el.btnMicToggle.addEventListener('click', () => {
  const mic = state.mic;
  setMicDesired(!(mic.desired || mic.track));
});

el.btnSwitchCam.addEventListener('click', switchCamera);
el.btnTorch.addEventListener('click', () => setTorch(!state.cam.torchOn));

el.qualitySelect.addEventListener('change', () => {
  const cam = state.cam;
  cam.userQuality = QUALITIES.includes(el.qualitySelect.value) ? el.qualitySelect.value : '1080p';
  cam.failedSig = '';
  if (state.tab !== 'scan') reconcileCamera();
  renderCamUI();
});

el.btnScanEnable.addEventListener('click', () => {
  const cam = state.cam;
  cam.error = null;
  cam.failedSig = '';
  reconcileCamera();
  renderCamUI();
});

el.btnScanRetry.addEventListener('click', () => {
  const cam = state.cam;
  cam.error = null;
  cam.failedSig = '';
  reconcileCamera();
  renderCamUI();
});

el.btnScanSwitch.addEventListener('click', switchCamera);
el.btnScanTorch.addEventListener('click', () => setTorch(!state.cam.torchOn));

for (const btn of el.navBtns) {
  btn.addEventListener('click', () => setTab(btn.dataset.phoneTab));
}

document.addEventListener('visibilitychange', () => {
  if (state.view !== 'app') return;
  if (!document.hidden) {
    tryPlayVideos();
    updateWakeLock();
    sendStatus();
  }
});

// ============================================================================
//  WebRTC (le téléphone est « answerer » : le PC crée toujours l'offre)
// ============================================================================
let pendingCandidates = new Map();

function sendSignal(data) {
  sendWs({ type: 'signal', data });
}

function closeRtc() {
  const rtc = state.rtc;
  pendingCandidates.clear();
  state.rtc = null;
  if (!rtc) return;
  try { rtc.pc.onicecandidate = null; } catch { /* ignore */ }
  try { rtc.pc.onconnectionstatechange = null; } catch { /* ignore */ }
  try { rtc.pc.close(); } catch { /* ignore */ }
}

function trackForKind(kind) {
  if (kind === 'video') return getLiveVideoTrack();
  if (kind === 'audio') return getLiveAudioTrack();
  return null;
}

function bindTrack(kind, track) {
  const rtc = state.rtc;
  if (!rtc) return;
  const transceivers = typeof rtc.pc.getTransceivers === 'function' ? rtc.pc.getTransceivers() : [];
  for (const tr of transceivers) {
    const trKind = tr.receiver && tr.receiver.track ? tr.receiver.track.kind : (tr.sender && tr.sender.track ? tr.sender.track.kind : '');
    if (trKind !== kind) continue;
    try { tr.direction = 'sendonly'; } catch { /* ignore */ }
    try {
      const p = tr.sender.replaceTrack(track || null);
      if (p && typeof p.catch === 'function') p.catch((err) => console.warn('[rtc] replaceTrack', kind, err));
    } catch (err) {
      console.warn('[rtc] replaceTrack', kind, err);
    }
  }
}

function bindAllTracks() {
  if (!state.rtc) return;
  bindTrack('video', getLiveVideoTrack());
  bindTrack('audio', getLiveAudioTrack());
}

async function flushPendingCandidates(rtc, callId) {
  const list = pendingCandidates.get(callId) || [];
  pendingCandidates.delete(callId);
  for (const candidate of list) {
    if (state.rtc !== rtc || !rtc.pc.remoteDescription) break;
    try { await rtc.pc.addIceCandidate(candidate); } catch (err) { console.warn('[rtc] addIceCandidate', err); }
  }
}

async function handleOffer(data) {
  const callId = String(data.callId);
  closeRtc();
  let pc;
  try {
    pc = new RTCPeerConnection({ iceServers: [] });
  } catch (err) {
    console.warn('[rtc] RTCPeerConnection indisponible', err);
    return;
  }
  const rtc = { pc, callId, remoteSet: false };
  state.rtc = rtc;

  pc.onicecandidate = (ev) => {
    if (state.rtc !== rtc) return;
    if (!ev.candidate) return;
    let cand = null;
    try { cand = typeof ev.candidate.toJSON === 'function' ? ev.candidate.toJSON() : ev.candidate; } catch { cand = null; }
    if (!cand) return;
    sendSignal({ callId, kind: 'candidate', candidate: cand });
  };
  pc.onconnectionstatechange = () => {
    if (state.rtc !== rtc) return;
    const s = pc.connectionState;
    if (s === 'failed' || s === 'closed' || s === 'disconnected') {
      // Le PC relancera une offre (bouton « إعادة المحاولة » أو إعادة الاتصال تلقائيًا).
    }
  };

  try {
    await pc.setRemoteDescription({ type: 'offer', sdp: data.sdp });
    rtc.remoteSet = true;
    if (state.rtc !== rtc) return;

    // Chaque transceiver reçu du PC devient « envoi uniquement » avec la piste courante.
    const list = pc.getTransceivers();
    for (const tr of list) {
      try { tr.direction = 'sendonly'; } catch { /* ignore */ }
      const kind = tr.receiver?.track?.kind || '';
      const track = trackForKind(kind);
      try { await tr.sender.replaceTrack(track || null); } catch (err) { console.warn('[rtc] initial replaceTrack', err); }
    }

    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    if (state.rtc !== rtc) return;
    sendSignal({ callId, kind: 'answer', sdp: pc.localDescription?.sdp || answer.sdp });
    await flushPendingCandidates(rtc, callId);
  } catch (err) {
    console.warn('[rtc] offer failed', err);
    if (state.rtc === rtc) closeRtc();
  }
}

async function handleCandidate(data) {
  const callId = String(data.callId);
  const candidate = data.candidate;
  if (!candidate) return;
  const rtc = state.rtc;
  if (!rtc || rtc.callId !== callId) {
    // Candidat d'un appel obsolète : on l'ignore.
    return;
  }
  if (!rtc.remoteSet || !rtc.pc.remoteDescription) {
    const list = pendingCandidates.get(callId) || [];
    if (list.length < 80) list.push(candidate);
    pendingCandidates.set(callId, list);
    return;
  }
  try { await rtc.pc.addIceCandidate(candidate); } catch (err) { console.warn('[rtc] addIceCandidate', err); }
}

function handleSignal(data) {
  if (!data || typeof data !== 'object') return;
  if (typeof data.callId !== 'string' || !data.callId) return;
  if (data.kind === 'offer') {
    if (typeof data.sdp === 'string' && data.sdp) handleOffer(data);
    return;
  }
  if (data.kind === 'candidate') {
    handleCandidate(data);
    return;
  }
  // 'answer' ignorée : le téléphone ne crée jamais d'offre.
}

// ============================================================================
//  Photos : file d'envoi séquentielle (XHR avec progression)
// ============================================================================
function extOf(name) {
  const m = /\.([a-z0-9]+)$/i.exec(String(name || ''));
  return m ? m[1].toLowerCase() : '';
}

function resolveMime(file) {
  const t = String(file.type || '').toLowerCase();
  if (t) return t;
  return IMG_BY_EXT[extOf(file.name)] || 'application/octet-stream';
}

function queueItemNode(id) {
  return el.uploadQueue.querySelector(`.queue-item[data-id="${id}"]`);
}

function updatePhotoBadge() {
  const active = state.uploadQueue.filter((it) => it.status === 'waiting' || it.status === 'uploading' || it.status === 'error').length;
  el.photosBadge.classList.toggle('hidden', active === 0);
  el.photosBadge.textContent = String(active);
}

function renderQueueSummary() {
  const items = state.uploadQueue;
  const done = items.filter((it) => it.status === 'done').length;
  const active = items.filter((it) => it.status === 'waiting' || it.status === 'uploading').length;
  const errors = items.filter((it) => it.status === 'error').length;
  if (!items.length) {
    el.queueSummary.textContent = 'لا توجد صور';
  } else if (active > 0) {
    el.queueSummary.textContent = `جارٍ الإرسال: ${done} / ${items.length}`;
  } else if (errors > 0) {
    el.queueSummary.textContent = `${errors} فشلت — ${done} أُرسلت`;
  } else {
    el.queueSummary.textContent = `أُرسلت ${done} ${done === 1 ? 'صورة' : 'صور'}`;
  }
  el.btnClearQueue.classList.toggle('hidden', !items.some((it) => it.status === 'done'));
  el.queueEmpty.classList.toggle('hidden', items.length > 0);
  updatePhotoBadge();
}

function statusLabel(it) {
  switch (it.status) {
    case 'waiting': return 'في الانتظار';
    case 'uploading': return `جارٍ الإرسال ${Math.round(it.progress * 100)}%`;
    case 'done': return 'تم الإرسال إلى الحاسوب';
    case 'error': return it.error || 'فشل الإرسال';
    default: return '';
  }
}

function queueItemHtml(it) {
  const iconName = it.isImage ? 'image' : 'file';
  const actions = [];
  if (it.status === 'error') actions.push(`<button class="btn btn-icon btn-sm retry-btn" type="button" data-action="retry" title="إعادة المحاولة" aria-label="إعادة المحاولة">${icon('refresh')}</button>`);
  if (it.status !== 'uploading') actions.push(`<button class="btn btn-icon btn-sm" type="button" data-action="remove" title="إزالة من القائمة" aria-label="إزالة من القائمة">${icon('x')}</button>`);
  return `
    <div class="queue-item is-${it.status}" data-id="${it.id}">
      <div class="queue-thumb">${it.url ? `<img src="${it.url}" alt="">` : icon(iconName)}</div>
      <div class="queue-body">
        <div class="queue-name">${esc(it.name)}</div>
        <div class="queue-meta">
          <span class="queue-status">${esc(statusLabel(it))}</span>
          <span class="queue-size">${esc(formatBytes(it.size))}</span>
        </div>
        <div class="queue-bar"><span style="width:${Math.round(it.progress * 100)}%"></span></div>
      </div>
      <div class="queue-actions">${actions.join('')}</div>
    </div>`;
}

function renderQueue() {
  el.uploadQueue.innerHTML = state.uploadQueue.map(queueItemHtml).join('');
  renderQueueSummary();
}

function refreshQueueItem(it) {
  const node = queueItemNode(it.id);
  if (!node) { renderQueue(); return; }
  const tmp = document.createElement('div');
  tmp.innerHTML = queueItemHtml(it);
  const fresh = tmp.firstElementChild;
  node.replaceWith(fresh);
  renderQueueSummary();
}

function revokeItemUrl(it) {
  if (it.url) {
    try { URL.revokeObjectURL(it.url); } catch { /* ignore */ }
    it.url = '';
  }
}

function addPhotoFiles(fileList) {
  const files = Array.from(fileList || []);
  if (!files.length) return;
  let added = 0;
  for (const file of files) {
    const id = `p${++state.uploadSeq}`;
    const isImage = /^image\//i.test(file.type || '') || !!IMG_BY_EXT[extOf(file.name)];
    const it = {
      id,
      file,
      name: file.name || `صورة-${id}`,
      size: file.size || 0,
      mime: resolveMime(file),
      isImage,
      url: isImage ? URL.createObjectURL(file) : '',
      status: 'waiting',
      progress: 0,
      error: '',
      xhr: null,
    };
    if (!isImage) {
      it.status = 'error';
      it.error = 'ليس ملف صورة مدعومًا';
    } else if (it.size <= 0) {
      it.status = 'error';
      it.error = 'الملف فارغ';
    } else if (it.size > PHOTO_MAX_BYTES) {
      it.status = 'error';
      it.error = 'الحجم يتجاوز 60 م.ب';
    }
    state.uploadQueue.push(it);
    added += 1;
  }
  renderQueue();
  if (added) processUploadQueue();
}

function processUploadQueue() {
  if (state.uploading) return;
  const next = state.uploadQueue.find((it) => it.status === 'waiting');
  if (!next) {
    renderQueueSummary();
    return;
  }
  state.uploading = true;
  next.status = 'uploading';
  next.progress = 0;
  refreshQueueItem(next);

  const xhr = new XMLHttpRequest();
  next.xhr = xhr;
  const finish = (ok, message) => {
    if (next.xhr !== xhr) return;
    next.xhr = null;
    state.uploading = false;
    if (ok) {
      next.status = 'done';
      next.progress = 1;
      next.error = '';
    } else {
      next.status = 'error';
      next.error = message || 'فشل الإرسال';
    }
    refreshQueueItem(next);
    processUploadQueue();
  };

  xhr.open('POST', `/api/photos/upload?name=${encodeURIComponent(next.name)}`, true);
  xhr.setRequestHeader('Authorization', `Bearer ${state.token}`);
  xhr.setRequestHeader('Content-Type', next.mime);
  xhr.upload.addEventListener('progress', (ev) => {
    if (next.xhr !== xhr) return;
    if (ev.lengthComputable && ev.total > 0) {
      next.progress = Math.min(0.99, ev.loaded / ev.total);
      const node = queueItemNode(next.id);
      if (node) {
        const bar = node.querySelector('.queue-bar > span');
        const label = node.querySelector('.queue-status');
        if (bar) bar.style.width = `${Math.round(next.progress * 100)}%`;
        if (label) label.textContent = statusLabel(next);
      }
    }
  });
  xhr.addEventListener('load', () => {
    if (xhr.status >= 200 && xhr.status < 300) {
      let photo = null;
      try { photo = JSON.parse(xhr.responseText).photo || null; } catch { photo = null; }
      finish(true);
      if (!state.uploadAnnounced) {
        state.uploadAnnounced = 1;
      }
      console.info('[photo] uploaded', photo?.id || '');
    } else {
      let message = '';
      try { message = JSON.parse(xhr.responseText).message || ''; } catch { message = ''; }
      if (xhr.status === 401) {
        finish(false, 'انتهت صلاحية الربط');
        handleAuthLost();
        return;
      }
      if (xhr.status === 413) message = message || 'الملف أكبر من 60 م.ب';
      finish(false, message || `فشل الإرسال (رمز ${xhr.status})`);
    }
  });
  xhr.addEventListener('error', () => {
    finish(false, 'تعذّر الاتصال بالحاسوب');
  });
  xhr.addEventListener('abort', () => {
    finish(false, 'أُلغي الإرسال');
  });
  xhr.addEventListener('timeout', () => {
    finish(false, 'انتهت مهلة الإرسال');
  });
  xhr.send(next.file);
}

function handleAuthLost() {
  if (state.view !== 'app') return;
  if (state.scan.editorOpen) closeEditor();
  showUnpaired('invalid');
}

el.btnPickPhotos.addEventListener('click', () => {
  el.photoInput.value = '';
  el.photoInput.click();
});

el.photoInput.addEventListener('change', () => {
  if (el.photoInput.files && el.photoInput.files.length) addPhotoFiles(el.photoInput.files);
});

el.btnClearQueue.addEventListener('click', () => {
  const remaining = [];
  for (const it of state.uploadQueue) {
    if (it.status === 'done') revokeItemUrl(it);
    else remaining.push(it);
  }
  state.uploadQueue = remaining;
  renderQueue();
});

el.uploadQueue.addEventListener('click', (ev) => {
  const btn = ev.target.closest('button[data-action]');
  if (!btn) return;
  const node = btn.closest('.queue-item');
  if (!node) return;
  const it = state.uploadQueue.find((x) => x.id === node.dataset.id);
  if (!it) return;
  const action = btn.dataset.action;
  if (action === 'retry' && it.status === 'error' && !state.uploading) {
    it.status = 'waiting';
    it.error = '';
    it.progress = 0;
    refreshQueueItem(it);
    processUploadQueue();
  } else if (action === 'remove' && it.status !== 'uploading') {
    revokeItemUrl(it);
    state.uploadQueue = state.uploadQueue.filter((x) => x !== it);
    renderQueue();
  }
});

// ============================================================================
//  Scanner : capture, éditeur de perspective, filtres, envoi
// ============================================================================
function canvasToBlob(canvas, type = 'image/jpeg', quality = 0.9) {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('toBlob_failed'));
      }, type, quality);
    } catch (err) { reject(err); }
  });
}

function rgbaToCanvas(data, width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const clamped = data instanceof Uint8ClampedArray
    ? data
    : new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength);
  ctx.putImageData(new ImageData(clamped, width, height), 0, 0);
  return canvas;
}

function currentBatchPages() {
  return state.scan.pages.filter((p) => p.batchId === state.scan.batchId);
}

function renderSessionPages() {
  const pages = currentBatchPages();
  el.scanSessionPages.innerHTML = pages.map((p, i) => `
    <div class="session-thumb" title="الصفحة ${i + 1}">
      <img src="${p.thumbUrl}" alt="الصفحة ${i + 1}">
      <span>${i + 1}</span>
    </div>`).join('');
  el.scanBatchTitle.textContent = pages.length ? `جلسة المسح الحالية — ${pages.length} ${pages.length === 1 ? 'صفحة' : 'صفحات'}` : 'جلسة مسح جديدة';
  el.scanBatchInfo.textContent = pages.length
    ? 'أُرسلت هذه الصفحات إلى الحاسوب وتظهر في تبويب «المسح الضوئي» ضمن نفس الدفعة. يمكنك حفظها في ملف PDF واحد من الحاسوب.'
    : 'الصفحات التي ترسلها الآن ستُجمع في جلسة واحدة على الحاسوب لتسهيل حفظها في ملف PDF واحد.';
  el.scanBadge.classList.toggle('hidden', pages.length === 0);
  el.scanBadge.textContent = String(pages.length);
}

function startNewBatch(announce = true) {
  if (state.scan.sending) return;
  for (const p of state.scan.pages) {
    try { URL.revokeObjectURL(p.thumbUrl); } catch { /* ignore */ }
  }
  state.scan.pages = [];
  state.scan.batchId = newBatchId();
  state.scan.pageSeq = 0;
  renderSessionPages();
  if (announce) showToast('بدأت جلسة مسح جديدة. الصفحات التالية ستُجمع في دفعة منفصلة على الحاسوب.', 'info', 'plus');
}

function setCropHint(text, isError = false) {
  el.cropHint.textContent = text;
  el.cropHint.classList.toggle('is-error', !!isError);
}

function updateCropOverlay() {
  const scan = state.scan;
  const pts = scan.quad.map((p) => `${(p.x * 1000).toFixed(2)},${(p.y * 1000).toFixed(2)}`).join(' ');
  el.cropPolygon.setAttribute('points', pts);
  const w = el.cropStage.clientWidth;
  const h = el.cropStage.clientHeight;
  el.cropHandles.forEach((handle, i) => {
    const p = scan.quad[i] || { x: 0, y: 0 };
    handle.style.left = `${p.x * w}px`;
    handle.style.top = `${p.y * h}px`;
    handle.style.transform = 'translate(-50%, -50%)';
  });
  const valid = isConvexQuad(scan.quad);
  el.cropStage.classList.toggle('is-invalid', !valid);
  el.btnCropNext.disabled = !valid;
  if (!valid) {
    setCropHint('الزوايا غير صالحة: يجب أن تشكّل النقاط الأربع شكلًا رباعيًا محدّبًا دون تقاطع. حرّك الزوايا لتصحيح الوضع.', true);
  } else {
    setCropHint('اسحب الدوائر الزرقاء إلى زوايا الورقة الأربع، ثم اضغط «متابعة إلى الفلتر».', false);
  }
  return valid;
}

function layoutCropStage() {
  const scan = state.scan;
  if (!scan.editorOpen || scan.step !== 'crop' || !scan.srcW || !scan.srcH) return;
  const vw = Math.max(80, el.cropViewport.clientWidth - 24);
  const vh = Math.max(80, el.cropViewport.clientHeight - 24);
  const scale = Math.min(vw / scan.srcW, vh / scan.srcH);
  const w = Math.max(40, Math.floor(scan.srcW * scale));
  const h = Math.max(40, Math.floor(scan.srcH * scale));
  el.cropStage.style.width = `${w}px`;
  el.cropStage.style.height = `${h}px`;
  updateCropOverlay();
}

function runAutoDetect(apply) {
  const scan = state.scan;
  let result = { corners: defaultQuad(), found: false, fallback: true, areaRatio: 0 };
  try {
    if (scan.srcData) {
      result = detectDocumentCorners(scan.srcData.data, scan.srcW, scan.srcH);
    }
  } catch (err) {
    console.warn('[scan] detect failed', err);
  }
  if (apply) {
    scan.quad = cloneQuad(result.corners);
    scan.autoQuad = result.found ? cloneQuad(result.corners) : null;
    updateCropOverlay();
  }
  return result;
}

function makeCaptureCanvas() {
  const video = el.scanVideo;
  if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return null;
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const scale = Math.min(1, MAX_CAPTURE_DIM / Math.max(vw, vh));
  const w = Math.max(2, Math.round(vw * scale));
  const h = Math.max(2, Math.round(vh * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(video, 0, 0, w, h);
  return canvas;
}

function clearPreviewCache() {
  const scan = state.scan;
  for (const url of scan.previewUrls.values()) {
    try { URL.revokeObjectURL(url); } catch { /* ignore */ }
  }
  scan.previewUrls.clear();
  scan.previewRgba = null;
  scan.previewW = 0;
  scan.previewH = 0;
  scan.warpFull = null;
}

function capturedDataUrl(canvas) {
  try { return canvas.toDataURL('image/jpeg', 0.92); } catch { return ''; }
}

async function openScanEditor() {
  const scan = state.scan;
  if (scan.editorOpen || scan.busy || scan.sending) return;
  const cam = state.cam;
  if (!cam.track || cam.track.readyState !== 'live') {
    showToast('شغّل كاميرا المسح أولًا ثم التقط المستند.', 'error');
    return;
  }
  const canvas = makeCaptureCanvas();
  if (!canvas) {
    showToast('الكاميرا لم تجهّز الصورة بعد. انتظر لحظة ثم أعد المحاولة.', 'error');
    return;
  }
  scan.busy = true;
  el.btnCapture.disabled = true;
  try {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const srcW = canvas.width;
    const srcH = canvas.height;
    const imageData = ctx.getImageData(0, 0, srcW, srcH);
    scan.srcCanvas = canvas;
    scan.srcData = imageData;
    scan.srcW = srcW;
    scan.srcH = srcH;
    scan.cropUrl = capturedDataUrl(canvas);
    clearPreviewCache();
    scan.editorOpen = true;
    scan.step = 'crop';
    scan.filter = 'original';
    scan.drag = null;
    scan.sendError = '';
    scan.autoQuad = null;
    scan.quad = cloneQuad(defaultQuad());
    el.cropImage.src = scan.cropUrl;
    el.sendStatus.classList.add('hidden');
    el.sendStatus.textContent = '';
    el.sendStatus.classList.remove('is-info', 'is-error');
    el.btnSendScan.disabled = false;
    el.btnSendScanLabel.textContent = 'إرسال إلى الحاسوب';
    showEditorStep('crop');
    el.scanEditor.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    runAutoDetect(true);
    requestAnimationFrame(() => {
      layoutCropStage();
      requestAnimationFrame(layoutCropStage);
    });
    if (!scan.autoQuad) {
      setCropHint('لم يُعثر على حدود المستند تلقائيًا. اسحب الدوائر إلى زوايا الورقة يدويًا أو استخدم «كامل الصورة».', false);
    } else {
      setCropHint('تم اكتشاف حواف المستند تلقائيًا. يمكنك سحب الدوائر لضبط الزوايا ثم «متابعة».', false);
    }
  } catch (err) {
    console.warn('[scan] capture failed', err);
    showToast('تعذّر تجهيز الصورة الملتقطة. أعد المحاولة.', 'error');
    closeEditor();
  } finally {
    scan.busy = false;
    renderCamUI();
  }
}

function showEditorStep(step) {
  const scan = state.scan;
  scan.step = step;
  const crop = step === 'crop';
  el.cropStep.classList.toggle('hidden', !crop);
  el.filterStep.classList.toggle('hidden', crop);
  el.editorStepPill.textContent = crop ? 'الخطوة 1 من 2' : 'الخطوة 2 من 2';
  if (crop) {
    el.editorTitle.textContent = 'ضبط زوايا المستند';
    el.editorSubtitle.textContent = 'اسحب الدوائر الأربع إلى زوايا الورقة';
    el.btnCropNext.disabled = !isConvexQuad(scan.quad);
    requestAnimationFrame(() => {
      layoutCropStage();
      requestAnimationFrame(layoutCropStage);
    });
  } else {
    el.editorTitle.textContent = 'اختيار الفلتر والإرسال';
    el.editorSubtitle.textContent = 'اختر مظهر المستند ثم أرسله إلى الحاسوب';
  }
}

function hideEditorBusy() {
  el.editorBusy.classList.add('hidden');
  el.editorBusyText.textContent = 'جارٍ معالجة الصورة...';
}

function closeEditor() {
  const scan = state.scan;
  scan.editorOpen = false;
  scan.drag = null;
  scan.srcCanvas = null;
  scan.srcData = null;
  scan.srcW = 0;
  scan.srcH = 0;
  scan.cropUrl = '';
  el.cropImage.removeAttribute('src');
  el.filterPreview.removeAttribute('src');
  clearPreviewCache();
  hideEditorBusy();
  el.sendStatus.classList.add('hidden');
  el.sendStatus.textContent = '';
  el.scanEditor.classList.add('hidden');
  document.body.style.overflow = '';
  scan.sending = false;
  scan.busy = false;
  renderCamUI();
}

function rotateSourceCanvas() {
  const scan = state.scan;
  if (!scan.srcCanvas || scan.busy || scan.sending) return;
  const old = scan.srcCanvas;
  const canvas = document.createElement('canvas');
  canvas.width = old.height;
  canvas.height = old.width;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.translate(canvas.width, 0);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(old, 0, 0);
  try {
    scan.srcCanvas = canvas;
    scan.srcW = canvas.width;
    scan.srcH = canvas.height;
    scan.srcData = ctx.getImageData(0, 0, scan.srcW, scan.srcH);
    scan.cropUrl = capturedDataUrl(canvas);
    el.cropImage.src = scan.cropUrl;
  } catch (err) {
    console.warn('[scan] rotate failed', err);
    showToast('تعذّر تدوير الصورة.', 'error');
    return;
  }
  clearPreviewCache();
  const res = runAutoDetect(true);
  layoutCropStage();
  if (res.found) setCropHint('تم تدوير الصورة واكتشاف الحواف من جديد. اضبط الزوايا إن لزم ثم «متابعة».', false);
  else setCropHint('تم تدوير الصورة. اضبط الزوايا يدويًا ثم «متابعة».', false);
}

// --- Glisser-déposer des poignées de recadrage
function beginCropDrag(ev, handle) {
  const scan = state.scan;
  if (!scan.editorOpen || scan.step !== 'crop') return;
  const index = Number(handle.dataset.corner);
  if (!Number.isInteger(index) || index < 0 || index > 3) return;
  ev.preventDefault();
  scan.drag = { index, pointerId: ev.pointerId };
  handle.classList.add('is-dragging');
  try { handle.setPointerCapture(ev.pointerId); } catch { /* ignore */ }
}

function moveCropDrag(ev) {
  const scan = state.scan;
  const drag = scan.drag;
  if (!drag || drag.pointerId !== ev.pointerId) return;
  const rect = el.cropStage.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  const x = clamp01((ev.clientX - rect.left) / rect.width);
  const y = clamp01((ev.clientY - rect.top) / rect.height);
  scan.quad[drag.index] = { x, y };
  updateCropOverlay();
}

function endCropDrag(ev) {
  const scan = state.scan;
  const drag = scan.drag;
  if (!drag || (ev && drag.pointerId !== ev.pointerId)) return;
  scan.drag = null;
  const handle = el.cropHandles[drag.index];
  if (handle) handle.classList.remove('is-dragging');
}

el.cropHandles.forEach((handle) => {
  handle.addEventListener('pointerdown', (ev) => beginCropDrag(ev, handle));
  handle.addEventListener('pointermove', moveCropDrag);
  handle.addEventListener('pointerup', endCropDrag);
  handle.addEventListener('pointercancel', endCropDrag);
  handle.addEventListener('lostpointercapture', endCropDrag);
});

el.btnAutoCrop.addEventListener('click', () => {
  if (state.scan.busy || state.scan.sending) return;
  const res = runAutoDetect(true);
  if (res.found) {
    setCropHint('تم اكتشاف حواف المستند تلقائيًا. يمكنك سحب الزوايا لضبطها ثم «متابعة».', false);
    showToast('تم اكتشاف حدود المستند تلقائيًا.', 'success', 'sparkles');
  } else {
    setCropHint('لم يُعثر على مستند واضح تلقائيًا. استخدم الإطار الافتراضي أو اضبط الزوايا يدويًا.', false);
    showToast('لم يُعثر على حدود مستند واضحة. اضبط الزوايا يدويًا.', 'info', 'info');
  }
});

el.btnFullCrop.addEventListener('click', () => {
  if (state.scan.busy || state.scan.sending) return;
  state.scan.quad = fullQuad();
  updateCropOverlay();
  setCropHint('سيُستخدم كامل الصورة دون قصّ. اضغط «متابعة إلى الفلتر».', false);
});

el.btnCropReset.addEventListener('click', () => {
  if (state.scan.busy || state.scan.sending) return;
  const scan = state.scan;
  scan.quad = cloneQuad(scan.autoQuad || defaultQuad());
  updateCropOverlay();
  setCropHint(scan.autoQuad ? 'أُعيدت الزوايا إلى الاكتشاف التلقائي.' : 'أُعيدت الزوايا إلى الوضع الافتراضي.', false);
});

el.btnCropRotate.addEventListener('click', rotateSourceCanvas);

el.btnCropCancel.addEventListener('click', () => {
  if (state.scan.sending) return;
  closeEditor();
});

el.editorBack.addEventListener('click', () => {
  const scan = state.scan;
  if (scan.sending) return;
  if (scan.step === 'filter') showEditorStep('crop');
  else closeEditor();
});

el.btnCropNext.addEventListener('click', () => {
  const scan = state.scan;
  if (scan.sending) return;
  if (!updateCropOverlay()) return;
  enterFilterStep();
});

el.btnFilterBack.addEventListener('click', () => {
  if (state.scan.sending) return;
  showEditorStep('crop');
});

// --- Étape 2 : aperçu filtré puis envoi
async function renderFilterPreview(filter, force = false) {
  const scan = state.scan;
  if (!scan.previewRgba || !scan.previewW || !scan.previewH) return;
  if (!force && scan.previewUrls.has(filter)) {
    el.filterPreview.src = scan.previewUrls.get(filter);
    return;
  }
  const job = ++scan.filterJob;
  if (scan.previewUrls.has(filter)) {
    try { URL.revokeObjectURL(scan.previewUrls.get(filter)); } catch { /* ignore */ }
    scan.previewUrls.delete(filter);
  }
  const filtered = applyScanFilter(new Uint8ClampedArray(scan.previewRgba), scan.previewW, scan.previewH, filter);
  const canvas = rgbaToCanvas(filtered, scan.previewW, scan.previewH);
  const blob = await canvasToBlob(canvas, 'image/jpeg', 0.88);
  if (job !== scan.filterJob) return;
  const url = URL.createObjectURL(blob);
  if (!scan.editorOpen || scan.step !== 'filter') {
    URL.revokeObjectURL(url);
    return;
  }
  scan.previewUrls.set(filter, url);
  if (scan.filter === filter) el.filterPreview.src = url;
}

function setFilterLabel(filter) {
  el.filterHint.textContent = `الفلتر الحالي: ${FILTER_LABELS[filter] || filter}. تُطبَّق المعالجة الكاملة عند الإرسال إلى الحاسوب.`;
}

async function enterFilterStep() {
  const scan = state.scan;
  if (scan.busy || scan.sending) return;
  if (!scan.previewRgba) {
    scan.busy = true;
    showEditorStep('filter');
    el.editorBusy.classList.remove('hidden');
    el.editorBusyText.textContent = 'جارٍ تصحيح منظور المستند...';
    await sleep(40);
    try {
      const warp = warpPerspective(scan.srcData.data, scan.srcW, scan.srcH, scan.quad, { maxDim: PREVIEW_DIM });
      scan.previewRgba = new Uint8ClampedArray(warp.data);
      scan.previewW = warp.width;
      scan.previewH = warp.height;
    } catch (err) {
      console.warn('[scan] preview warp failed', err);
      scan.busy = false;
      hideEditorBusy();
      showEditorStep('crop');
      setCropHint('تعذّر تصحيح المنظور بهذه الزوايا. عدّل الزوايا ثم أعد المحاولة.', true);
      return;
    }
    if (scan.filter === 'original') {
      // Le premier aperçu est déjà calculé juste après.
    }
    setFilterChipUI(scan.filter);
    el.sendStatus.classList.add('hidden');
    try {
      await renderFilterPreview(scan.filter, true);
      setFilterLabel(scan.filter);
    } catch (err) {
      console.warn('[scan] preview filter failed', err);
      hideEditorBusy();
      scan.busy = false;
      showEditorStep('crop');
      showToast('تعذّر تجهيز معاينة المستند. أعد المحاولة.', 'error');
      return;
    }
    hideEditorBusy();
    scan.busy = false;
    if (scan.editorOpen) showEditorStep('filter');
    return;
  }
  showEditorStep('filter');
}

function setFilterChipUI(filter) {
  el.filterChipBtns.forEach((btn) => {
    const active = btn.dataset.filter === filter;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-checked', active ? 'true' : 'false');
  });
}

el.filterChipBtns.forEach((btn) => {
  btn.addEventListener('click', async () => {
    const scan = state.scan;
    if (scan.sending || scan.busy || scan.step !== 'filter') return;
    const filter = btn.dataset.filter;
    if (!FILTER_LABELS[filter] || filter === scan.filter) return;
    scan.filter = filter;
    setFilterChipUI(filter);
    setFilterLabel(filter);
    el.sendStatus.classList.add('hidden');
    el.sendStatus.textContent = '';
    try {
      await renderFilterPreview(filter);
    } catch (err) {
      console.warn('[scan] filter failed', err);
      showToast('تعذّر تطبيق الفلتر. جرّب فلترًا آخر.', 'error');
    }
  });
});

function setSendError(message) {
  el.sendStatus.textContent = message;
  el.sendStatus.classList.remove('hidden', 'is-info');
  el.sendStatus.classList.add('is-error');
}

function setSendingState(sending) {
  const scan = state.scan;
  scan.sending = !!sending;
  el.btnSendScan.disabled = !!sending;
  el.btnFilterBack.disabled = !!sending;
  el.editorBack.disabled = !!sending;
  el.btnSendScanLabel.textContent = sending ? 'جارٍ الإرسال...' : 'إرسال إلى الحاسوب';
  const holder = el.btnSendScan.querySelector(':scope > span:first-child');
  if (holder) holder.innerHTML = sending ? '<span class="spinner small"></span>' : icon('upload');
}

async function sendScanToPc() {
  const scan = state.scan;
  if (scan.sending || scan.busy || !scan.editorOpen) return;
  if (!isConvexQuad(scan.quad)) {
    setSendError('الزوايا المحددة غير صالحة. ارجع واضبط الزوايا أولًا.');
    return;
  }
  setSendingState(true);
  el.sendStatus.classList.add('hidden');
  el.editorBusy.classList.remove('hidden');
  el.editorBusyText.textContent = 'جارٍ تصحيح المنظور ومعالجة الصورة...';
  await sleep(40);

  const filter = scan.filter;
  let previewUrl = null;
  try {
    const warp = warpPerspective(scan.srcData.data, scan.srcW, scan.srcH, cloneQuad(scan.quad), { maxDim: MAX_CAPTURE_DIM });
    const filtered = applyScanFilter(warp.data, warp.width, warp.height, filter);
    const canvas = rgbaToCanvas(filtered, warp.width, warp.height);
    el.editorBusyText.textContent = 'جارٍ ضغط الصورة وإرسالها إلى الحاسوب...';
    await sleep(20);
    const blob = await canvasToBlob(canvas, 'image/jpeg', 0.9);
    if (!blob || !blob.size) throw new Error('empty_blob');
    if (blob.size > SCAN_MAX_UPLOAD_BYTES) {
      const err = new Error('too_large');
      err.userMessage = 'الصورة الناتجة أكبر من 25 م.ب. جرّب فلترًا أخف أو أعد التصوير.';
      throw err;
    }

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 90000);
    let res;
    try {
      res = await fetch('/api/scans/upload', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${state.token}`,
          'Content-Type': 'image/jpeg',
          'X-Scan-Batch': scan.batchId,
          'X-Scan-Width': String(warp.width),
          'X-Scan-Height': String(warp.height),
        },
        body: blob,
        signal: ctrl.signal,
      });
    } finally {
      clearTimeout(timer);
    }
    let data = null;
    try { data = await res.json(); } catch { data = null; }
    if (res.status !== 201) {
      if (res.status === 401) {
        handleAuthLost();
        return;
      }
      const err = new Error(`http_${res.status}`);
      err.userMessage = data?.message || (res.status === 413 ? 'حجم الصفحة أكبر من الحد المسموح (25 م.ب).' : `تعذّر إرسال الصفحة (رمز ${res.status}). أعد المحاولة.`);
      throw err;
    }

    // Le PC a bien reçu la page : on la garde dans la bande de session.
    previewUrl = scan.previewUrls.get(filter) || null;
    if (previewUrl) scan.previewUrls.delete(filter);
    if (!previewUrl) previewUrl = URL.createObjectURL(blob);
    const page = {
      id: data?.scan?.id || `local-${Date.now()}`,
      batchId: scan.batchId,
      thumbUrl: previewUrl,
      filter,
      width: warp.width,
      height: warp.height,
    };
    previewUrl = null;
    scan.pages.push(page);
    scan.pageSeq += 1;
    const pageNumber = currentBatchPages().length;
    renderSessionPages();
    hideEditorBusy();
    closeEditor();
    showToast(`أُرسلت الصفحة ${pageNumber} إلى الحاسوب وأُضيفت إلى جلسة المسح.`, 'success', 'check-circle');
  } catch (err) {
    console.warn('[scan] send failed', err);
    hideEditorBusy();
    let message = err?.userMessage;
    if (!message && err?.name === 'AbortError') message = 'انتهت مهلة الإرسال. تأكد من اتصال الهاتف بالحاسوب ثم أعد المحاولة.';
    if (!message) message = 'تعذّر الوصول إلى الحاسوب. تأكد من أن لوحة التحكم مفتوحة وأن الهاتف على نفس الشبكة ثم أعد المحاولة.';
    if (state.view === 'app') {
      setSendError(message);
      showToast(message, 'error');
    }
    if (previewUrl) { try { URL.revokeObjectURL(previewUrl); } catch { /* ignore */ } }
    setSendingState(false);
  }
}

el.btnSendScan.addEventListener('click', sendScanToPc);
el.btnNewBatch.addEventListener('click', () => startNewBatch(true));
el.btnCapture.addEventListener('click', openScanEditor);

window.addEventListener('resize', () => {
  if (state.scan.editorOpen && state.scan.step === 'crop') layoutCropStage();
});
window.addEventListener('orientationchange', () => {
  setTimeout(() => {
    if (state.scan.editorOpen && state.scan.step === 'crop') layoutCropStage();
  }, 220);
});

// ============================================================================
//  Démarrage
// ============================================================================
function showApp() {
  clearTimeout(state.loadingFallbackTimer);
  if (state.view !== 'app') {
    setView('app');
    el.deviceNameLabel.textContent = state.deviceName || 'هاتف';
    if (!state.scan.batchId) state.scan.batchId = newBatchId();
    renderConnectionUI();
    renderSessionPages();
    renderQueue();
    renderCamUI();
  }
  updateWakeLock();
}

function boot() {
  initBattery();
  const params = new URLSearchParams(location.search);
  const pairCode = String(params.get('pair') || '').replace(/\D/g, '').slice(0, 6);
  if (params.has('pair')) cleanUrl();

  if (pairCode.length === 6) {
    setView('pair');
    el.pairCodeInput.value = pairCode;
    submitPair(pairCode);
    return;
  }

  const token = readStoredToken();
  if (token) {
    state.token = token;
    setView('loading');
    state.loadingFallbackTimer = setTimeout(() => {
      if (state.view === 'loading' && !state.wsConnected) {
        setView('pair');
        showPairError('تعذّر الاتصال بالخادم. تأكد من أن الحاسوب مشغّل ولوحة التحكم مفتوحة وأن الهاتف على نفس شبكة الواي فاي.');
      }
    }, 5200);
    connectWS();
    return;
  }

  setView('pair');
  try { el.pairCodeInput.focus(); } catch { /* ignore */ }
}

window.addEventListener('pagehide', () => {
  state.wsManualClose = true;
  clearTimeout(state.wsRetryTimer);
  closeRtc();
  const ws = state.ws;
  state.ws = null;
  state.wsConnected = false;
  if (ws) { try { ws.close(); } catch { /* ignore */ } }
});

boot();

