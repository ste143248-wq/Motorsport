import * as THREE from 'three';

export type TrackBiome = 'HARBOUR' | 'PARK' | 'NIGHT' | 'DESERT';

function setupTex(
  canvas: HTMLCanvasElement,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1,
  clamp = false
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 1024x1024 high-res dark asphalt with fine aggregate grain, crisp white edge lines,
 * and realistic darkened rubber racing groove down the centerline.
 */
export function createTrackAsphaltTexture(
  isWet: boolean,
  isNight: boolean,
  maxAnisotropy = 8
): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const base = isWet ? '#14181f' : isNight ? '#1b2029' : '#262a31';
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);

  // Subtle asphalt mineral grain
  for (let i = 0; i < 24000; i++) {
    const x = (i * 197 + (i % 7) * 13) % size;
    const y = (i * 353 + (i % 11) * 29) % size;
    const lum = isWet
      ? 16 + ((i * 17) % 24)
      : isNight
        ? 22 + ((i * 17) % 26)
        : 32 + ((i * 17) % 30);
    ctx.fillStyle = `rgb(${lum},${lum + 1},${lum + 4})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Dark rubberized racing groove (centerline + slight twin tire tracks)
  const grooveGrad = ctx.createLinearGradient(0, 0, size, 0);
  grooveGrad.addColorStop(0.0, 'rgba(0,0,0,0)');
  grooveGrad.addColorStop(0.24, 'rgba(0,0,0,0.08)');
  grooveGrad.addColorStop(0.36, isWet ? 'rgba(0,0,0,0.34)' : 'rgba(0,0,0,0.28)');
  grooveGrad.addColorStop(0.5, isWet ? 'rgba(0,0,0,0.24)' : 'rgba(0,0,0,0.18)');
  grooveGrad.addColorStop(0.64, isWet ? 'rgba(0,0,0,0.34)' : 'rgba(0,0,0,0.28)');
  grooveGrad.addColorStop(0.76, 'rgba(0,0,0,0.08)');
  grooveGrad.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = grooveGrad;
  ctx.fillRect(0, 0, size, size);

  // Subtle tire scrub longitudinal lines
  ctx.fillStyle = 'rgba(0,0,0,0.14)';
  for (let i = 0; i < 42; i++) {
    const x = size * 0.25 + ((i * 71) % Math.floor(size * 0.5));
    const w = 1 + (i % 3);
    ctx.fillRect(x, 0, w, size);
  }

  // Subtle wet sky specular streaks
  if (isWet) {
    ctx.fillStyle = 'rgba(186,230,253,0.07)';
    ctx.fillRect(size * 0.31, 0, size * 0.08, size);
    ctx.fillRect(size * 0.61, 0, size * 0.07, size);
  }

  // Crisp bright white boundary lines inside edge
  const lineCol = isNight ? 'rgba(241,245,249,0.95)' : 'rgba(248,250,252,0.92)';
  ctx.fillStyle = lineCol;
  ctx.fillRect(20, 0, 18, size);
  ctx.fillRect(size - 38, 0, 18, size);

  // Subtle dashed centerline guide faint rubber edge
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  ctx.fillRect(0, 0, 12, size);
  ctx.fillRect(size - 12, 0, 12, size);

  return setupTex(canvas, maxAnisotropy, 1, 56, false);
}

export function createCurbBiomeTexture(
  biome: TrackBiome,
  maxAnisotropy = 8
): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const primary =
    biome === 'HARBOUR'
      ? '#0284c7'
      : biome === 'NIGHT'
        ? '#0ea5e9'
        : '#dc2626';
  const secondary = '#f4f4f5';

  const stripes = 8;
  const sh = h / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? primary : secondary;
    ctx.fillRect(0, i * sh, w, sh);
    // Subtle bevel shading across curb width
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.fillRect(0, i * sh, 20, sh);
    ctx.fillRect(w - 22, i * sh, 22, sh);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(w * 0.42, i * sh, w * 0.16, sh);
  }

  return setupTex(canvas, maxAnisotropy, 1, 8, false);
}

export function createStartFinishTexture(maxAnisotropy = 8): THREE.CanvasTexture {
  const w = 512;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const cols = 16;
  const rows = 4;
  const cw = w / cols;
  const ch = h / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#f8fafc' : '#0f172a';
      ctx.fillRect(c * cw, r * ch, cw, ch);
    }
  }
  return setupTex(canvas, maxAnisotropy, 1, 1, true);
}

export function createPitLaneTexture(maxAnisotropy = 8): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#333740';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 6500; i++) {
    const x = (i * 127) % size;
    const y = (i * 223) % size;
    const s = 44 + (i % 18);
    ctx.fillStyle = `rgb(${s},${s + 2},${s + 5})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Yellow pit lane speed-limit stripe & white borders
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(10, 0, 12, size);
  ctx.fillRect(size - 22, 0, 12, size);

  ctx.fillStyle = '#facc15';
  for (let y = 0; y < size; y += 64) {
    ctx.fillRect(size * 0.56, y + 8, 12, 36);
  }

  return setupTex(canvas, maxAnisotropy, 1, 10, false);
}

export function createRunoffTexture(
  biome: TrackBiome,
  maxAnisotropy = 8
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  if (biome === 'HARBOUR' || biome === 'NIGHT') {
    ctx.fillStyle = biome === 'NIGHT' ? '#0f2744' : '#1d4f7a';
    ctx.fillRect(0, 0, size, size);
    // Painted high-grip diagonal runoff chevrons
    ctx.strokeStyle = biome === 'NIGHT' ? 'rgba(56,189,248,0.42)' : 'rgba(224,242,254,0.34)';
    ctx.lineWidth = 18;
    for (let y = -size; y < size * 2; y += 84) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y + 180);
      ctx.stroke();
    }
    return setupTex(canvas, maxAnisotropy, 1, 22, false);
  }

  // Gravel trap texture (Park / Desert)
  const base = biome === 'DESERT' ? '#b8945e' : '#9c9282';
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 16000; i++) {
    const x = (i * 151) % size;
    const y = (i * 277) % size;
    const d = (i % 5) * 9 - 18;
    const r = (biome === 'DESERT' ? 184 : 156) + d;
    const g = (biome === 'DESERT' ? 148 : 146) + d;
    const b = (biome === 'DESERT' ? 94 : 130) + d;
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(x, y, 2, 2);
  }
  // Raked gravel trap contour lines
  ctx.fillStyle = 'rgba(0,0,0,0.06)';
  for (let x = 0; x < size; x += 28) {
    ctx.fillRect(x, 0, 5, size);
  }

  return setupTex(canvas, maxAnisotropy, 1, 28, false);
}

export function createBiomeGroundTexture(
  biome: TrackBiome,
  maxAnisotropy = 8
): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  if (biome === 'PARK') {
    // Lush striped manicured lawn
    const bands = 8;
    const bw = size / bands;
    for (let i = 0; i < bands; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#2f5d2a' : '#356a2f';
      ctx.fillRect(i * bw, 0, bw, size);
    }
    for (let i = 0; i < 32000; i++) {
      const x = (i * 211) % size;
      const y = (i * 389) % size;
      const g = 78 + ((i * 19) % 44);
      ctx.fillStyle = `rgba(${34 + (i % 20)},${g},${30 + (i % 16)},0.55)`;
      ctx.fillRect(x, y, 3, 3);
    }
    return setupTex(canvas, maxAnisotropy, 18, 18, false);
  }

  if (biome === 'DESERT') {
    ctx.fillStyle = '#d3a86b';
    ctx.fillRect(0, 0, size, size);
    // Warm golden wind-rippled dune waves
    for (let y = 0; y < size; y += 6) {
      const wave = Math.sin((y / size) * Math.PI * 10) * 14;
      ctx.fillStyle =
        wave > 0 ? 'rgba(255,232,190,0.16)' : 'rgba(138,88,36,0.14)';
      ctx.fillRect(0, y, size, 4);
    }
    for (let i = 0; i < 24000; i++) {
      const x = (i * 163) % size;
      const y = (i * 313) % size;
      const d = (i % 4) * 7 - 10;
      ctx.fillStyle = `rgba(${210 + d},${168 + d},${106 + d},0.55)`;
      ctx.fillRect(x, y, 2, 2);
    }
    return setupTex(canvas, maxAnisotropy, 16, 16, false);
  }

  if (biome === 'NIGHT') {
    ctx.fillStyle = '#141923';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(148,163,184,0.1)';
    ctx.lineWidth = 4;
    for (let i = 0; i <= size; i += 128) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }
    for (let i = 0; i < 12000; i++) {
      const x = (i * 179) % size;
      const y = (i * 293) % size;
      const s = 18 + (i % 16);
      ctx.fillStyle = `rgb(${s},${s + 4},${s + 12})`;
      ctx.fillRect(x, y, 3, 3);
    }
    return setupTex(canvas, maxAnisotropy, 18, 18, false);
  }

  // HARBOUR: light Mediterranean stone promenade
  ctx.fillStyle = '#b9b4a8';
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(82,78,70,0.22)';
  ctx.lineWidth = 3;
  for (let i = 0; i <= size; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }
  for (let i = 0; i < 14000; i++) {
    const x = (i * 149) % size;
    const y = (i * 269) % size;
    const s = 165 + (i % 34);
    ctx.fillStyle = `rgba(${s},${s - 4},${s - 12},0.45)`;
    ctx.fillRect(x, y, 3, 3);
  }
  return setupTex(canvas, maxAnisotropy, 20, 20, false);
}

export function createGrandstandCrowdTexture(maxAnisotropy = 8): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#27272a';
  ctx.fillRect(0, 0, w, h);

  const colors = ['#e11d48', '#f59e0b', '#38bdf8', '#f8fafc', '#10b981', '#a855f7', '#52525b', '#e4e4e7'];
  const rows = 12;
  const rh = h / rows;
  for (let r = 0; r < rows; r++) {
    ctx.fillStyle = '#18181b';
    ctx.fillRect(0, r * rh, w, 3);
    for (let x = 4; x < w - 4; x += 8) {
      if (((x * 17 + r * 31) % 7) !== 0) {
        ctx.fillStyle = colors[(x * 7 + r * 13) % colors.length];
        ctx.fillRect(x, r * rh + 4, 5, rh - 7);
      }
    }
  }
  return setupTex(canvas, maxAnisotropy, 2, 1, false);
}
