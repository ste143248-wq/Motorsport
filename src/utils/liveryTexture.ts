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
  teamShortCode = 'APX',
  maxAnisotropy = 4
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Base primary coat
  ctx.fillStyle = livery.primaryColor;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle carbon weave overlay
  ctx.fillStyle = 'rgba(0,0,0,0.08)';
  for (let y = 0; y < 512; y += 8) {
    ctx.fillRect(0, y, 512, 2);
  }

  // Pattern rendering
  if (livery.pattern === LiveryPattern.STRIPES) {
    ctx.fillStyle = livery.secondaryColor;
    ctx.fillRect(180, 0, 152, 512);
    ctx.fillStyle = livery.accentColor;
    ctx.fillRect(166, 0, 14, 512);
    ctx.fillRect(332, 0, 14, 512);
  } else if (livery.pattern === LiveryPattern.DIAGONAL) {
    ctx.fillStyle = livery.secondaryColor;
    ctx.beginPath();
    ctx.moveTo(0, 512);
    ctx.lineTo(512, 120);
    ctx.lineTo(512, 512);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = livery.accentColor;
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.moveTo(0, 500);
    ctx.lineTo(512, 108);
    ctx.stroke();
  } else if (livery.pattern === LiveryPattern.ARROW) {
    ctx.fillStyle = livery.secondaryColor;
    ctx.beginPath();
    ctx.moveTo(256, 40);
    ctx.lineTo(480, 460);
    ctx.lineTo(256, 360);
    ctx.lineTo(32, 460);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = livery.accentColor;
    ctx.lineWidth = 16;
    ctx.stroke();
  } else if (livery.pattern === LiveryPattern.CHEVRON) {
    ctx.fillStyle = livery.secondaryColor;
    for (let i = 0; i < 4; i++) {
      const y = i * 130;
      ctx.beginPath();
      ctx.moveTo(0, y + 60);
      ctx.lineTo(256, y);
      ctx.lineTo(512, y + 60);
      ctx.lineTo(512, y + 100);
      ctx.lineTo(256, y + 40);
      ctx.lineTo(0, y + 100);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = livery.accentColor;
    ctx.fillRect(0, 240, 512, 18);
  } else {
    // CARBON_FADE
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, livery.primaryColor);
    grad.addColorStop(0.55, livery.secondaryColor);
    grad.addColorStop(1, '#111114');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);
    ctx.fillStyle = livery.accentColor;
    ctx.fillRect(0, 250, 512, 16);
    ctx.fillRect(246, 0, 20, 512);
  }

  // Team emblem mark
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.font = 'bold 54px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(teamShortCode, 256, 275);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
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

  // Subtle racing line darker rubber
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
