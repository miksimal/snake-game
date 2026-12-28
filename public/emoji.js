// Emoji as three.js sprite materials.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';

const cache = new Map();

export function emoji(char, halo) {
  const name = `${char}${halo ?? ''}`;
  if (!cache.has(name)) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (halo) {
      const glow = ctx.createRadialGradient(64, 64, 8, 64, 64, 64);
      glow.addColorStop(0, halo);
      glow.addColorStop(1, 'transparent');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, 128, 128);
    }
    // Safari paints colour emoji through fillStyle, so a gradient left here turns them into a blob.
    ctx.fillStyle = '#000';
    ctx.font = `${halo ? 92 : 104}px system-ui`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(char, 64, 70);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    cache.set(name, new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false }));
  }
  return cache.get(name);
}
