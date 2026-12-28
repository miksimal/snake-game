// Emoji as three.js sprite materials.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';

const cache = new Map();

export function emoji(char) {
  if (!cache.has(char)) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.font = '104px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(char, 64, 70);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    cache.set(char, new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false }));
  }
  return cache.get(char);
}
