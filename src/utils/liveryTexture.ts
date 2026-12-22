import * as THREE from 'three';
import { LiveryConfig, LiveryPattern, TireCompound } from '../types/game';

export function getTireCompoundColor(compound: TireCompound): string {
  switch (compound) {
    case TireCompound.SOFT:
      return '#ef4444'; // Rosso
    case TireCompound.MEDIUM:
      return '#eab308'; // Giallo
    case TireCompound.HARD:
      return '#f4f4f5'; // Bianco
    case TireCompound.INTERMEDIATE:
      return '#22c55e'; // Verde
    case TireCompound.WET:
      return '#3b82f6'; // Blu
  }
}

export function createLiveryTexture(
  livery: LiveryConfig,
  teamShortCode = 'FER',
  maxAnisotropy = 8
): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Smooth automotive metallic base coat (zero grid/blocky pattern)
  const baseGrad = ctx.createLinearGradient(0, 0, 0, size);
  baseGrad.addColorStop(0, livery.primaryColor);
  baseGrad.addColorStop(0.75, livery.primaryColor);
  baseGrad.addColorStop(1, '#09090b');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, size, size);

  // Sleek aerodynamic highlight sheen
  const sheen = ctx.createRadialGradient(size * 0.5, size * 0.3, 40, size * 0.5, size * 0.45, size * 0.65);
  sheen.addColorStop(0, 'rgba(255,255,255,0.14)');
  sheen.addColorStop(1, 'rgba(0,0,0,0.08)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, size, size);

  // High-resolution smooth patterns
  if (livery.pattern === LiveryPattern.STRIPES) {
    ctx.fillStyle = livery.secondaryColor;
    ctx.fillRect(368, 0, 288, size);
    ctx.fillStyle = livery.accentColor;
    ctx.fillRect(344, 0, 24, size);
    ctx.fillRect(656, 0, 24, size);
  } else if (livery.pattern === LiveryPattern.DIAGONAL) {
    ctx.fillStyle = livery.secondaryColor;
    ctx.beginPath();
    ctx.moveTo(0, size);
    ctx.bezierCurveTo(size * 0.32, size * 0.62, size * 0.68, size * 0.42, size, size * 0.18);
    ctx.lineTo(size, size);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = livery.accentColor;
    ctx.lineWidth = 34;
    ctx.beginPath();
    ctx.moveTo(0, size * 0.96);
    ctx.bezierCurveTo(size * 0.32, size * 0.58, size * 0.68, size * 0.38, size, size * 0.14);
    ctx.stroke();
  } else if (livery.pattern === LiveryPattern.ARROW) {
    ctx.fillStyle = livery.secondaryColor;
    ctx.beginPath();
    ctx.moveTo(size * 0.5, 48);
    ctx.bezierCurveTo(size * 0.72, 260, size * 0.92, 620, size * 0.96, 980);
    ctx.lineTo(size * 0.5, 780);
    ctx.lineTo(size * 0.04, 980);
    ctx.bezierCurveTo(size * 0.08, 620, size * 0.28, 260, size * 0.5, 48);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = livery.accentColor;
    ctx.lineWidth = 26;
    ctx.stroke();
  } else if (livery.pattern === LiveryPattern.CHEVRON) {
    // Sleek sweeping aerodynamic V-curves
    ctx.fillStyle = livery.secondaryColor;
    for (let i = 0; i < 3; i++) {
      const y = 120 + i * 260;
      ctx.beginPath();
      ctx.moveTo(0, y + 110);
      ctx.quadraticCurveTo(size * 0.5, y - 35, size, y + 110);
      ctx.lineTo(size, y + 195);
      ctx.quadraticCurveTo(size * 0.5, y + 50, 0, y + 195);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = livery.accentColor;
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.moveTo(0, 560);
    ctx.quadraticCurveTo(size * 0.5, 415, size, 560);
    ctx.stroke();
  } else {
    // CARBON_FADE smooth flow
    const grad = ctx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0, livery.primaryColor);
    grad.addColorStop(0.58, livery.secondaryColor);
    grad.addColorStop(1, '#0c0c0f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    ctx.fillStyle = livery.accentColor;
    ctx.fillRect(size * 0.482, 0, size * 0.036, size);
    ctx.fillRect(0, size * 0.54, size, 24);
  }

  // Crisp subtle sponsor racing pinstripes on side edge
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(28, 0, 6, size);
  ctx.fillRect(size - 34, 0, 6, size);

  // Team crest emblem mark
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = 'bold 104px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(teamShortCode, size * 0.5, size * 0.42);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function createAsphaltTexture(isWet: boolean, maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = isWet ? '#171a20' : '#252830';
  ctx.fillRect(0, 0, 512, 512);

  // Fine aggregate grain
  for (let i = 0; i < 6500; i++) {
    const x = (i * 73) % 512;
    const y = (i * 137) % 512;
    const shade = (i % 3) * 14 + (isWet ? 18 : 30);
    ctx.fillStyle = `rgb(${shade},${shade},${shade + 4})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Track rubber racing groove & white edge lines
  ctx.fillStyle = 'rgba(244,244,245,0.85)';
  ctx.fillRect(10, 0, 12, 512);
  ctx.fillRect(490, 0, 12, 512);

  const rubber = ctx.createLinearGradient(0, 0, 512, 0);
  rubber.addColorStop(0, 'rgba(0,0,0,0)');
  rubber.addColorStop(0.35, 'rgba(0,0,0,0.22)');
  rubber.addColorStop(0.65, 'rgba(0,0,0,0.22)');
  rubber.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = rubber;
  ctx.fillRect(0, 0, 512, 512);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1, 36);
  texture.needsUpdate = true;
  return texture;
}

export function createCurbTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const stripeH = 64;
  for (let y = 0; y < 512; y += stripeH) {
    ctx.fillStyle = (y / stripeH) % 2 === 0 ? '#dc2626' : '#f4f4f5';
    ctx.fillRect(0, y, 128, stripeH);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1, 48);
  texture.needsUpdate = true;
  return texture;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(128, 128, 18, 128, 128, 124);
  grad.addColorStop(0, 'rgba(0,0,0,0.85)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.38)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}
