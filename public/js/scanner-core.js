/*
 * scanner-core.js
 * Traitement d'image pur (sans dépendance) pour le scanner de documents :
 *  - détection automatique des 4 coins de la feuille (flood fill depuis les bords)
 *  - correction de perspective (homographie + interpolation bilinéaire)
 *  - filtres : original, amélioré (couleur), niveaux de gris, noir & blanc (Sauvola)
 *
 * Ce fichier est un module ES utilisé par le téléphone (phone.js) et par les tests Node.
 */

export const SCAN_FILTERS = ['original', 'enhance', 'gray', 'bw'];

export function defaultQuad() {
  return [
    { x: 0.045, y: 0.06 },
    { x: 0.955, y: 0.06 },
    { x: 0.955, y: 0.94 },
    { x: 0.045, y: 0.94 },
  ];
}

export function fullQuad() {
  return [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ];
}

export function cloneQuad(quad) {
  return quad.map((p) => ({ x: p.x, y: p.y }));
}

export function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Ordonne 4 points en [haut-gauche, haut-droit, bas-droit, bas-gauche]. */
export function orderCorners(points) {
  const pts = points.map((p) => ({ x: p.x, y: p.y }));
  const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
  pts.sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
  let start = 0;
  let best = Infinity;
  for (let i = 0; i < pts.length; i += 1) {
    const s = pts[i].x + pts[i].y;
    if (s < best) {
      best = s;
      start = i;
    }
  }
  return [...pts.slice(start), ...pts.slice(0, start)];
}

export function quadArea(quad) {
  let sum = 0;
  for (let i = 0; i < quad.length; i += 1) {
    const a = quad[i];
    const b = quad[(i + 1) % quad.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

/** Vrai si le quadrilatère est simple et convexe (dans l'ordre TL, TR, BR, BL). */
export function isConvexQuad(quad) {
  let sign = 0;
  for (let i = 0; i < 4; i += 1) {
    const a = quad[i];
    const b = quad[(i + 1) % 4];
    const c = quad[(i + 2) % 4];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 1e-7) return false;
    const s = cross > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return quadArea(quad) > 0.002;
}

// ------------------------------------------------------------------ detection

function otsuThreshold(histogram, total) {
  let sum = 0;
  for (let i = 0; i < 256; i += 1) sum += i * histogram[i];
  let sumB = 0;
  let weightB = 0;
  let best = 0;
  let bestVariance = -1;
  for (let t = 0; t < 256; t += 1) {
    weightB += histogram[t];
    if (weightB === 0) continue;
    const weightF = total - weightB;
    if (weightF === 0) break;
    sumB += t * histogram[t];
    const meanB = sumB / weightB;
    const meanF = (sum - sumB) / weightF;
    const diff = meanB - meanF;
    const variance = weightB * weightF * diff * diff;
    if (variance > bestVariance) {
      bestVariance = variance;
      best = t;
    }
  }
  return best;
}

/**
 * Détecte le plus grand quadrilatère ressemblant à une feuille.
 * @param {Uint8ClampedArray|Uint8Array} rgba
 * @returns {{corners: {x:number,y:number}[], found: boolean, areaRatio: number, fallback: boolean}}
 */
export function detectDocumentCorners(rgba, width, height) {
  if (!rgba || width < 40 || height < 40) {
    return { corners: defaultQuad(), found: false, areaRatio: 0, fallback: true };
  }

  const maxDim = 420;
  const scale = Math.min(1, maxDim / Math.max(width, height));
  const dw = Math.max(24, Math.round(width * scale));
  const dh = Math.max(24, Math.round(height * scale));

  // 1) Niveaux de gris (échantillonnage du centre de chaque bloc).
  const gray = new Float32Array(dw * dh);
  const stepX = width / dw;
  const stepY = height / dh;
  for (let y = 0; y < dh; y += 1) {
    const sy = Math.min(height - 1, Math.floor((y + 0.5) * stepY));
    const rowOffset = y * dw;
    const srcRow = sy * width;
    for (let x = 0; x < dw; x += 1) {
      const sx = Math.min(width - 1, Math.floor((x + 0.5) * stepX));
      const i = (srcRow + sx) * 4;
      gray[rowOffset + x] = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
    }
  }

  // 2) Flou gaussien 3x3.
  const blur = new Float32Array(dw * dh);
  for (let y = 0; y < dh; y += 1) {
    const y0 = Math.max(0, y - 1);
    const y1 = Math.min(dh - 1, y + 1);
    for (let x = 0; x < dw; x += 1) {
      const x0 = Math.max(0, x - 1);
      const x1 = Math.min(dw - 1, x + 1);
      const v =
        gray[y0 * dw + x0] + 2 * gray[y0 * dw + x] + gray[y0 * dw + x1] +
        2 * gray[y * dw + x0] + 4 * gray[y * dw + x] + 2 * gray[y * dw + x1] +
        gray[y1 * dw + x0] + 2 * gray[y1 * dw + x] + gray[y1 * dw + x1];
      blur[y * dw + x] = v / 16;
    }
  }

  // 3) Sobel + histogramme pour le seuillage d'Otsu.
  const mag = new Uint8Array(dw * dh);
  const hist = new Uint32Array(256);
  for (let y = 1; y < dh - 1; y += 1) {
    for (let x = 1; x < dw - 1; x += 1) {
      const i = y * dw + x;
      const tl = blur[i - dw - 1];
      const tc = blur[i - dw];
      const tr = blur[i - dw + 1];
      const ml = blur[i - 1];
      const mr = blur[i + 1];
      const bl = blur[i + dw - 1];
      const bc = blur[i + dw];
      const br = blur[i + dw + 1];
      const gx = tr + 2 * mr + br - (tl + 2 * ml + bl);
      const gy = bl + 2 * bc + br - (tl + 2 * tc + tr);
      const m = Math.min(255, Math.round((Math.abs(gx) + Math.abs(gy)) * 0.25));
      mag[i] = m;
      hist[m] += 1;
    }
  }
  const otsu = otsuThreshold(hist, (dw - 2) * (dh - 2));
  const threshold = Math.max(20, Math.min(110, otsu));

  // 4) Carte de contours + dilatation (comble les petits trous du contour).
  let edges = new Uint8Array(dw * dh);
  for (let i = 0; i < edges.length; i += 1) edges[i] = mag[i] > threshold ? 1 : 0;
  for (let pass = 0; pass < 2; pass += 1) {
    const next = new Uint8Array(edges);
    for (let y = 1; y < dh - 1; y += 1) {
      for (let x = 1; x < dw - 1; x += 1) {
        const i = y * dw + x;
        if (edges[i]) continue;
        if (edges[i - 1] || edges[i + 1] || edges[i - dw] || edges[i + dw]) next[i] = 1;
      }
    }
    edges = next;
  }

  // 5) Remplissage (flood fill) du fond depuis les bords.
  const visited = new Uint8Array(dw * dh);
  const queue = new Int32Array(dw * dh);
  let head = 0;
  let tail = 0;
  const pushBg = (idx) => {
    if (idx < 0 || idx >= edges.length) return;
    if (visited[idx] || edges[idx]) return;
    visited[idx] = 1;
    queue[tail++] = idx;
  };
  for (let x = 0; x < dw; x += 1) {
    pushBg(x);
    pushBg((dh - 1) * dw + x);
  }
  for (let y = 0; y < dh; y += 1) {
    pushBg(y * dw);
    pushBg(y * dw + dw - 1);
  }
  while (head < tail) {
    const idx = queue[head++];
    const x = idx % dw;
    if (x > 0) pushBg(idx - 1);
    if (x < dw - 1) pushBg(idx + 1);
    if (idx >= dw) pushBg(idx - dw);
    if (idx < edges.length - dw) pushBg(idx + dw);
  }

  // 6) Plus grande composante non visitée = intérieur de la feuille.
  let bestSize = 0;
  let best = null;
  const compQueue = new Int32Array(dw * dh);
  for (let start = 0; start < edges.length; start += 1) {
    if (visited[start] || edges[start]) continue;
    let cHead = 0;
    let cTail = 0;
    compQueue[cTail++] = start;
    visited[start] = 1;
    let minSum = Infinity;
    let maxSum = -Infinity;
    let maxDiff = -Infinity;
    let minDiff = Infinity;
    let tl = null;
    let br = null;
    let tr = null;
    let bl = null;
    while (cHead < cTail) {
      const idx = compQueue[cHead++];
      const x = idx % dw;
      const y = (idx - x) / dw;
      const sum = x + y;
      const diff = x - y;
      if (sum < minSum) { minSum = sum; tl = { x, y }; }
      if (sum > maxSum) { maxSum = sum; br = { x, y }; }
      if (diff > maxDiff) { maxDiff = diff; tr = { x, y }; }
      if (diff < minDiff) { minDiff = diff; bl = { x, y }; }
      const neighbours = [x > 0 ? idx - 1 : -1, x < dw - 1 ? idx + 1 : -1, idx >= dw ? idx - dw : -1, idx < edges.length - dw ? idx + dw : -1];
      for (const n of neighbours) {
        if (n < 0 || visited[n] || edges[n]) continue;
        visited[n] = 1;
        compQueue[cTail++] = n;
      }
    }
    if (cTail > bestSize) {
      bestSize = cTail;
      best = { tl, tr, br, bl };
    }
  }

  const total = dw * dh;
  const areaRatio = bestSize / total;
  if (!best || !best.tl || bestSize < total * 0.06 || areaRatio > 0.94) {
    return { corners: defaultQuad(), found: false, areaRatio, fallback: true };
  }

  // 7) Retour aux coordonnées normalisées + léger agrandissement pour retrouver
  //    le bord réel de la feuille (le flood fill s'arrête à l'intérieur du trait).
  let corners = [
    { x: best.tl.x / (dw - 1), y: best.tl.y / (dh - 1) },
    { x: best.tr.x / (dw - 1), y: best.tr.y / (dh - 1) },
    { x: best.br.x / (dw - 1), y: best.br.y / (dh - 1) },
    { x: best.bl.x / (dw - 1), y: best.bl.y / (dh - 1) },
  ];
  const center = corners.reduce((acc, p) => ({ x: acc.x + p.x / 4, y: acc.y + p.y / 4 }), { x: 0, y: 0 });
  corners = corners.map((p) => ({
    x: clamp01(center.x + (p.x - center.x) * 1.025),
    y: clamp01(center.y + (p.y - center.y) * 1.025),
  }));
  corners = orderCorners(corners);

  const distinctEnough = corners.every((p, i) => {
    const q = corners[(i + 1) % 4];
    return Math.hypot((p.x - q.x) * (width / height), p.y - q.y) > 0.08;
  });
  if (!distinctEnough || !isConvexQuad(corners)) {
    return { corners: defaultQuad(), found: false, areaRatio, fallback: true };
  }
  return { corners, found: true, areaRatio, fallback: false };
}

// --------------------------------------------------------------- perspective

/**
 * Transforme la zone délimitée par `corners` (TL, TR, BR, BL normalisés) en
 * rectangle redressé. Retourne des pixels RGBA.
 */
export function warpPerspective(rgba, width, height, corners, { maxDim = 2400 } = {}) {
  const pts = corners.map((p) => ({ x: p.x * width, y: p.y * height }));
  const [tl, tr, br, bl] = pts;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  let outW = Math.max(dist(tl, tr), dist(bl, br));
  let outH = Math.max(dist(tl, bl), dist(tr, br));
  const limit = Math.min(1, maxDim / Math.max(outW, outH, 1));
  outW = Math.max(2, Math.round(outW * limit));
  outH = Math.max(2, Math.round(outH * limit));

  // Homographie : carré unité -> quadrilatère source.
  const x0 = tl.x, y0 = tl.y;
  const x1 = tr.x, y1 = tr.y;
  const x2 = br.x, y2 = br.y;
  const x3 = bl.x, y3 = bl.y;
  const dx1 = x1 - x2;
  const dx2 = x3 - x2;
  const dx3 = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2;
  const dy2 = y3 - y2;
  const dy3 = y0 - y1 + y2 - y3;
  let a, b, c, d, e, f, g, h;
  c = x0;
  f = y0;
  if (Math.abs(dx3) < 1e-9 && Math.abs(dy3) < 1e-9) {
    a = x1 - x0;
    b = x3 - x0;
    d = y1 - y0;
    e = y3 - y0;
    g = 0;
    h = 0;
  } else {
    const den = dx1 * dy2 - dx2 * dy1;
    if (Math.abs(den) < 1e-9) {
      // Quadrilatère dégénéré : retourne une image vide plutôt que de planter.
      return { data: new Uint8ClampedArray(outW * outH * 4), width: outW, height: outH };
    }
    g = (dx3 * dy2 - dx2 * dy3) / den;
    h = (dx1 * dy3 - dx3 * dy1) / den;
    a = x1 - x0 + g * x1;
    b = x3 - x0 + h * x3;
    d = y1 - y0 + g * y1;
    e = y3 - y0 + h * y3;
  }

  // Centre du pixel source = indice + 0.5 : on décale donc de -0.5.
  c -= 0.5;
  f -= 0.5;
  const out = new Uint8ClampedArray(outW * outH * 4);
  const stepU = 1 / outW;
  const stepV = 1 / outH;
  const incX = a * stepU;
  const incY = d * stepU;
  const incZ = g * stepU;

  for (let y = 0; y < outH; y += 1) {
    const v = (y + 0.5) * stepV;
    let nx = a * (0.5 * stepU) + b * v + c;
    let ny = d * (0.5 * stepU) + e * v + f;
    let nz = g * (0.5 * stepU) + h * v + 1;
    let o = y * outW * 4;
    for (let x = 0; x < outW; x += 1) {
      const fx = nx / nz;
      const fy = ny / nz;
      nx += incX;
      ny += incY;
      nz += incZ;
      const ix = Math.floor(fx);
      const iy = Math.floor(fy);
      const tx = fx - ix;
      const ty = fy - iy;
      const cx0 = ix < 0 ? 0 : ix >= width ? width - 1 : ix;
      const cx1 = ix + 1 < 0 ? 0 : ix + 1 >= width ? width - 1 : ix + 1;
      const cy0 = iy < 0 ? 0 : iy >= height ? height - 1 : iy;
      const cy1 = iy + 1 < 0 ? 0 : iy + 1 >= height ? height - 1 : iy + 1;
      const i00 = (cy0 * width + cx0) * 4;
      const i10 = (cy0 * width + cx1) * 4;
      const i01 = (cy1 * width + cx0) * 4;
      const i11 = (cy1 * width + cx1) * 4;
      const w00 = (1 - tx) * (1 - ty);
      const w10 = tx * (1 - ty);
      const w01 = (1 - tx) * ty;
      const w11 = tx * ty;
      out[o] = rgba[i00] * w00 + rgba[i10] * w10 + rgba[i01] * w01 + rgba[i11] * w11 + 0.5;
      out[o + 1] = rgba[i00 + 1] * w00 + rgba[i10 + 1] * w10 + rgba[i01 + 1] * w01 + rgba[i11 + 1] * w11 + 0.5;
      out[o + 2] = rgba[i00 + 2] * w00 + rgba[i10 + 2] * w10 + rgba[i01 + 2] * w01 + rgba[i11 + 2] * w11 + 0.5;
      out[o + 3] = 255;
      o += 4;
    }
  }
  return { data: out, width: outW, height: outH };
}

// -------------------------------------------------------------------- filters

function percentileRange(histogram, total, lowPct, highPct) {
  const lowTarget = total * lowPct;
  const highTarget = total * highPct;
  let cum = 0;
  let lo = 0;
  let hi = 255;
  for (let i = 0; i < 256; i += 1) {
    cum += histogram[i];
    if (cum >= lowTarget) { lo = i; break; }
  }
  cum = 0;
  for (let i = 0; i < 256; i += 1) {
    cum += histogram[i];
    if (cum >= highTarget) { hi = i; break; }
  }
  if (hi - lo < 12) {
    lo = Math.max(0, lo - 12);
    hi = Math.min(255, hi + 12);
  }
  return [lo, hi];
}

function buildLevelsLut(lo, hi) {
  const lut = new Uint8ClampedArray(256);
  const span = Math.max(1, hi - lo);
  for (let i = 0; i < 256; i += 1) {
    const v = ((i - lo) / span) * 255;
    lut[i] = v < 0 ? 0 : v > 255 ? 255 : v;
  }
  return lut;
}

function filterOriginal(data) {
  return new Uint8ClampedArray(data);
}

function filterEnhance(data, width, height) {
  const pixels = width * height;
  const step = Math.max(1, Math.floor(pixels / 180000));
  const histR = new Uint32Array(256);
  const histG = new Uint32Array(256);
  const histB = new Uint32Array(256);
  let count = 0;
  for (let p = 0; p < pixels; p += step) {
    const i = p * 4;
    histR[data[i]] += 1;
    histG[data[i + 1]] += 1;
    histB[data[i + 2]] += 1;
    count += 1;
  }
  const [rLo, rHi] = percentileRange(histR, count, 0.012, 0.988);
  const [gLo, gHi] = percentileRange(histG, count, 0.012, 0.988);
  const [bLo, bHi] = percentileRange(histB, count, 0.012, 0.988);
  const lutR = buildLevelsLut(rLo, rHi);
  const lutG = buildLevelsLut(gLo, gHi);
  const lutB = buildLevelsLut(bLo, bHi);
  const out = new Uint8ClampedArray(data.length);
  for (let i = 0; i < data.length; i += 4) {
    let r = lutR[data[i]];
    let g = lutG[data[i + 1]];
    let b = lutB[data[i + 2]];
    // Légère saturation pour garder les cachets / surlignages lisibles.
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    r = lum + (r - lum) * 1.08;
    g = lum + (g - lum) * 1.08;
    b = lum + (b - lum) * 1.08;
    out[i] = r;
    out[i + 1] = g;
    out[i + 2] = b;
    out[i + 3] = data[i + 3];
  }
  return out;
}

function luminanceArray(data, width, height) {
  const pixels = width * height;
  const gray = new Uint8ClampedArray(pixels);
  for (let p = 0, i = 0; p < pixels; p += 1, i += 4) {
    gray[p] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2] + 0.5;
  }
  return gray;
}

function filterGray(data, width, height) {
  const pixels = width * height;
  const gray = luminanceArray(data, width, height);
  const step = Math.max(1, Math.floor(pixels / 180000));
  const hist = new Uint32Array(256);
  let count = 0;
  for (let p = 0; p < pixels; p += step) {
    hist[gray[p]] += 1;
    count += 1;
  }
  const [lo, hi] = percentileRange(hist, count, 0.015, 0.985);
  const lut = buildLevelsLut(lo, hi);
  const out = new Uint8ClampedArray(data.length);
  for (let p = 0, i = 0; p < pixels; p += 1, i += 4) {
    const v = lut[gray[p]];
    out[i] = v;
    out[i + 1] = v;
    out[i + 2] = v;
    out[i + 3] = 255;
  }
  return out;
}

/**
 * Seuillage local adaptatif (Sauvola simplifié) via images intégrales :
 * très lisible pour du texte photographié sous un éclairage inégal.
 */
function filterBlackWhite(data, width, height) {
  const pixels = width * height;
  const gray = luminanceArray(data, width, height);
  const stride = width + 1;
  const integral = new Uint32Array(stride * (height + 1));
  const integralSq = new Float64Array(stride * (height + 1));
  for (let y = 1; y <= height; y += 1) {
    let rowSum = 0;
    let rowSq = 0;
    const rowBase = y * width - width;
    const prevBase = (y - 1) * stride;
    const curBase = y * stride;
    for (let x = 1; x <= width; x += 1) {
      const v = gray[rowBase + x - 1];
      rowSum += v;
      rowSq += v * v;
      integral[curBase + x] = integral[prevBase + x] + rowSum;
      integralSq[curBase + x] = integralSq[prevBase + x] + rowSq;
    }
  }

  const radius = Math.max(10, Math.round(Math.min(width, height) / 30));
  const k = 0.24;
  const out = new Uint8ClampedArray(data.length);
  for (let y = 0; y < height; y += 1) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(height - 1, y + radius);
    const rowA = (y1 + 1) * stride;
    const rowB = y0 * stride;
    for (let x = 0; x < width; x += 1) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(width - 1, x + radius);
      const area = (x1 - x0 + 1) * (y1 - y0 + 1);
      const sum = integral[rowA + x1 + 1] - integral[rowA + x0] - integral[rowB + x1 + 1] + integral[rowB + x0];
      const sq = integralSq[rowA + x1 + 1] - integralSq[rowA + x0] - integralSq[rowB + x1 + 1] + integralSq[rowB + x0];
      const mean = sum / area;
      let variance = sq / area - mean * mean;
      if (variance < 0) variance = 0;
      const std = Math.sqrt(variance);
      const threshold = mean * (1 + k * (std / 128 - 1));
      const p = y * width + x;
      const value = gray[p] < threshold ? 0 : 255;
      const i = p * 4;
      out[i] = value;
      out[i + 1] = value;
      out[i + 2] = value;
      out[i + 3] = 255;
    }
  }
  return out;
}

/**
 * Applique un filtre et retourne un nouveau tableau RGBA (l'entrée n'est pas modifiée).
 * @param {'original'|'enhance'|'gray'|'bw'} filter
 */
export function applyScanFilter(rgba, width, height, filter) {
  switch (filter) {
    case 'enhance':
      return filterEnhance(rgba, width, height);
    case 'gray':
      return filterGray(rgba, width, height);
    case 'bw':
      return filterBlackWhite(rgba, width, height);
    case 'original':
    default:
      return filterOriginal(rgba);
  }
}
