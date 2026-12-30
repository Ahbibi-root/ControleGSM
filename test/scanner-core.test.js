import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyScanFilter,
  defaultQuad,
  detectDocumentCorners,
  isConvexQuad,
  orderCorners,
  quadArea,
  warpPerspective,
} from '../public/js/scanner-core.js';

function makeCanvas(width, height, fn) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [r, g, b] = fn(x, y);
      const i = (y * width + x) * 4;
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 255;
    }
  }
  return data;
}

function insidePolygon(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const xi = poly[i][0], yi = poly[i][1];
    const xj = poly[j][0], yj = poly[j][1];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function makeDocumentPhoto(width = 640, height = 860) {
  const page = [[140, 110], [510, 140], [480, 760], [110, 720]];
  return makeCanvas(width, height, (x, y) => {
    if (!insidePolygon(x, y, page)) {
      // Fond bois / bureau avec un peu de bruit.
      const n = ((x * 13 + y * 7) % 17) - 8;
      return [70 + n, 52 + n, 38 + n];
    }
    // Feuille blanche avec lignes de texte et un cachet rouge.
    const relX = (x - 110) / 400;
    const relY = (y - 110) / 650;
    if (relY > 0.08 && relY < 0.86 && relX > 0.1 && relX < 0.9) {
      const row = Math.floor((relY - 0.08) / 0.055);
      const inRow = (relY - 0.08) % 0.055 < 0.022;
      const lineEnd = 0.86 - ((row * 37) % 11) * 0.02;
      if (inRow && row < 14 && relX < lineEnd) {
        if (relX > 0.72 && relY > 0.55 && relY < 0.7) return [180, 30, 40];
        return [28, 32, 42];
      }
    }
    const shade = 238 - Math.round(relY * 14);
    return [shade, shade - 2, shade - 6];
  });
}

test('orderCorners et isConvexQuad', () => {
  const corners = orderCorners([
    { x: 0.8, y: 0.8 },
    { x: 0.1, y: 0.1 },
    { x: 0.9, y: 0.1 },
    { x: 0.1, y: 0.9 },
  ]);
  assert.deepEqual(corners, [
    { x: 0.1, y: 0.1 },
    { x: 0.9, y: 0.1 },
    { x: 0.8, y: 0.8 },
    { x: 0.1, y: 0.9 },
  ]);
  assert.equal(isConvexQuad(defaultQuad()), true);
  assert.equal(isConvexQuad([{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 1, y: 0 }, { x: 0, y: 1 }]), false);
  assert.ok(quadArea(defaultQuad()) > 0.7);
});

test('détection automatique des coins du document', () => {
  const width = 640;
  const height = 860;
  const rgba = makeDocumentPhoto(width, height);
  const result = detectDocumentCorners(rgba, width, height);
  assert.equal(result.found, true, 'le document doit être détecté');
  assert.equal(result.fallback, false);
  const expected = [
    [140 / width, 110 / height],
    [510 / width, 140 / height],
    [480 / width, 760 / height],
    [110 / width, 720 / height],
  ];
  result.corners.forEach((corner, i) => {
    assert.ok(
      Math.abs(corner.x - expected[i][0]) < 0.035 && Math.abs(corner.y - expected[i][1]) < 0.035,
      `coin ${i} détecté (${corner.x.toFixed(3)}, ${corner.y.toFixed(3)}) au lieu de (${expected[i][0].toFixed(3)}, ${expected[i][1].toFixed(3)})`,
    );
  });
});

test('détection : fond uni sans document -> repli sur le cadre par défaut', () => {
  const width = 320;
  const height = 240;
  const rgba = makeCanvas(width, height, () => [120, 120, 120]);
  const result = detectDocumentCorners(rgba, width, height);
  assert.equal(result.found, false);
  assert.equal(result.fallback, true);
  assert.equal(result.corners.length, 4);
});

test('warpPerspective redresse une feuille et conserve les couleurs', () => {
  const width = 640;
  const height = 860;
  const rgba = makeDocumentPhoto(width, height);
  const detection = detectDocumentCorners(rgba, width, height);
  const warped = warpPerspective(rgba, width, height, detection.corners, { maxDim: 700 });
  assert.ok(warped.width > 250 && warped.width < 500, `largeur inattendue ${warped.width}`);
  assert.ok(warped.height > 450 && warped.height < 720, `hauteur inattendue ${warped.height}`);
  // Le papier est clair : la majorité des pixels doit être claire.
  let bright = 0;
  for (let i = 0; i < warped.data.length; i += 4) {
    if (warped.data[i] + warped.data[i + 1] + warped.data[i + 2] > 500) bright += 1;
  }
  const ratio = bright / (warped.width * warped.height);
  assert.ok(ratio > 0.55, `ratio de papier clair trop faible : ${ratio.toFixed(2)}`);
});

test('warpPerspective quadratique : identité approximative sur une image entière', () => {
  const width = 80;
  const height = 60;
  const rgba = makeCanvas(width, height, (x, y) => [x * 3, y * 4, 100]);
  const warped = warpPerspective(rgba, width, height, [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ]);
  assert.equal(warped.width, width);
  assert.equal(warped.height, height);
  // Le pixel (40,30) doit rester proche de la source.
  const o = (30 * width + 40) * 4;
  assert.ok(Math.abs(warped.data[o] - rgba[o]) <= 4);
  assert.ok(Math.abs(warped.data[o + 1] - rgba[o + 1]) <= 4);
  assert.equal(warped.data[o + 3], 255);
});

test('filtres : original, amélioré, gris et noir & blanc', () => {
  const width = 200;
  const height = 280;
  // Utilise directement une page blanche avec texte.
  const page = makeCanvas(width, height, (x, y) => {
    const inText = y > 40 && y < 240 && x > 30 && x < 150 && Math.floor(y / 16) % 2 === 0 && (y % 16) < 7;
    if (inText) return [30, 30, 34];
    return [225, 223, 218];
  });
  const original = applyScanFilter(page, width, height, 'original');
  assert.deepEqual(original, page, 'original ne doit pas modifier les pixels');

  const enhance = applyScanFilter(page, width, height, 'enhance');
  assert.equal(enhance.length, page.length);
  assert.notDeepEqual(enhance, page);

  const gray = applyScanFilter(page, width, height, 'gray');
  for (let i = 0; i < gray.length; i += 4) {
    assert.equal(gray[i], gray[i + 1]);
    assert.equal(gray[i + 1], gray[i + 2]);
  }

  const bw = applyScanFilter(page, width, height, 'bw');
  let black = 0;
  let white = 0;
  for (let i = 0; i < bw.length; i += 4) {
    assert.ok(bw[i] === 0 || bw[i] === 255, 'le filtre N&B doit être binaire');
    assert.equal(bw[i], bw[i + 1]);
    assert.equal(bw[i], bw[i + 2]);
    if (bw[i] === 0) black += 1;
    else white += 1;
  }
  assert.ok(black > 1000, `le texte doit devenir noir (${black} px)`);
  assert.ok(white > black * 2, `le fond doit rester majoritairement blanc (${white} px)`);
  // L'entrée n'est jamais modifiée.
  assert.equal(page[0], 225);
});

test('filtre N&B robuste à un éclairage inégal', () => {
  const width = 300;
  const height = 360;
  const page = makeCanvas(width, height, (x, y) => {
    const lighting = 0.55 + 0.45 * (x / width); // ombre à gauche
    const inText = y > 60 && y < 300 && x > 50 && x < 240 && Math.floor(y / 22) % 2 === 0 && (y % 22) < 9 && (x % 40) < 28;
    const base = inText ? 35 : 235;
    const v = Math.round(base * lighting);
    return [v, v, v];
  });
  const bw = applyScanFilter(page, width, height, 'bw');
  // Vérifie un pixel de fond à gauche (ombre) et un pixel de texte à droite.
  const bgShadow = (100 * width + 20) * 4; // x=20, y=100 : fond dans l'ombre
  assert.equal(bw[bgShadow], 255, 'le fond ombragé doit rester blanc');
  const textRight = (92 * width + 100) * 4; // ligne de texte, x=100, y=92
  assert.equal(bw[textRight], 0, 'le texte doit rester noir');
});
