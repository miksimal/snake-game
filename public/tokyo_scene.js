import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';
import { TRAIN_HALF_WIDTH, TRAIN_LEN } from './tokyo.js';

function paint(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'), width, height);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function seeded(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function streetMap() {
  return paint(1024, 1024, (ctx, w) => {
    const rng = seeded(109);
    ctx.fillStyle = '#292b3d';
    ctx.fillRect(0, 0, w, w);
    ctx.fillStyle = '#171d2c';
    ctx.fillRect(44, 44, w - 88, w - 88);
    for (const [x, y, color] of [[180, 195, '#b9238c55'], [850, 165, '#196cc988'],
      [755, 802, '#9229c455'], [203, 820, '#e759644a'], [510, 531, '#096a934a']]) {
      const glow = ctx.createRadialGradient(x, y, 0, x, y, 245);
      glow.addColorStop(0, color);
      glow.addColorStop(1, 'transparent');
      ctx.fillStyle = glow;
      ctx.fillRect(x - 245, y - 245, 490, 490);
    }
    for (let i = 0; i < 8500; i++) {
      ctx.fillStyle = i % 4 ? '#c6dbff0b' : '#00000038';
      ctx.fillRect(rng() * w, rng() * w, 1 + rng() * (i % 7 ? 9 : 34), 1 + rng() * 2);
    }
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.translate(w / 2, w / 2);
      ctx.rotate(i * Math.PI / 2);
      ctx.fillStyle = '#fcd16d';
      for (let x = -430; x <= 430; x += 14) ctx.fillRect(x, 460, 9, 4);
      ctx.fillRect(-420, 437, 840, 2);
      ctx.fillStyle = '#e9eff7';
      for (let x = -180; x <= 180; x += 29) ctx.fillRect(x, 313, 15, 94);
      ctx.fillRect(-190, 302, 389, 4);
      ctx.fillRect(-190, 413, 389, 4);
      ctx.restore();
    }
    for (const angle of [-Math.PI / 4, Math.PI / 4]) {
      ctx.save();
      ctx.translate(w / 2, w / 2);
      ctx.rotate(angle);
      ctx.fillStyle = '#e2eaf5';
      for (let x = -543; x < 550; x += 31) ctx.fillRect(x, -53, 17, 106);
      ctx.globalAlpha = 0.5;
      ctx.fillRect(-553, -66, 1106, 3);
      ctx.fillRect(-553, 63, 1106, 3);
      ctx.restore();
    }
    ctx.fillStyle = '#c6d2eb23';
    for (let i = 0; i < 90; i++) ctx.fillRect(rng() * w, rng() * w, rng() * 25, 1);
  });
}

function box(parent, material, x, y, z, w, h, d) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

const lit = (color) => new THREE.MeshBasicMaterial({ color });
const solid = (color, roughness = 0.7, metalness = 0.15) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
const litMap = (map) => new THREE.MeshBasicMaterial({ map });

function facade(seed, base, accents, cols, rows) {
  const texture = paint(256, 512, (ctx, w, h) => {
    const rng = seeded(seed);
    const glass = ctx.createLinearGradient(0, 0, w, h);
    glass.addColorStop(0, base);
    glass.addColorStop(1, '#0f1326');
    ctx.fillStyle = glass;
    ctx.fillRect(0, 0, w, h);
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const x = (i + 0.16) * w / cols;
        const y = (j + 0.19) * h / rows;
        const width = 0.71 * w / cols;
        const height = 0.61 * h / rows;
        ctx.fillStyle = rng() > 0.53 ? accents[Math.floor(rng() * accents.length)] : '#111b30';
        ctx.fillRect(x, y, width, height);
        ctx.fillStyle = '#e2f6ff25';
        ctx.fillRect(x, y, width, 1);
      }
    }
  });
  const glass = new THREE.MeshStandardMaterial({
    map: texture, emissiveMap: texture, emissive: '#a6c2ff', emissiveIntensity: 0.5,
    roughness: 0.3, metalness: 0.3,
  });
  const roof = solid('#17192f');
  return [glass, glass, roof, roof, glass, glass];
}

function sign(lines, background, accent, vertical = false) {
  return litMap(paint(vertical ? 160 : 640, vertical ? 512 : 256, (ctx, w, h) => {
    const gradient = ctx.createLinearGradient(0, h, w, 0);
    gradient.addColorStop(0, background);
    gradient.addColorStop(1, '#11162f');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 4;
    ctx.strokeRect(7, 7, w - 14, h - 14);
    for (let i = 18; i < h; i += 7) {
      ctx.fillStyle = '#aee3ff12';
      ctx.fillRect(8, i, w - 16, 1);
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    lines.forEach((line, i) => {
      const size = vertical ? 72 : i === 0 ? 96 : 28;
      ctx.font = `900 ${size}px system-ui, sans-serif`;
      ctx.shadowColor = accent;
      ctx.shadowBlur = i === 0 || vertical ? 20 : 10;
      ctx.fillStyle = i === 0 || vertical ? '#ffffff' : accent;
      const y = vertical ? h / (lines.length + 1) * (i + 1) : i === 0 ? 103 : 170 + (i - 1) * 39;
      ctx.fillText(line, w / 2, y, w - 29);
    });
  }));
}

function panel(parent, material, x, y, z, w, h, yaw = 0) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
  mesh.position.set(x, y, z);
  mesh.rotation.y = yaw;
  parent.add(mesh);
}

function cylinder(parent, material, x, y, z, top, bottom, height, segments = 36) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(top, bottom, height, segments), material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

function shibuya109(city, x, z) {
  const magenta = lit('#ff4eaf');
  const pink = lit('#ffa5d5');
  const dark = solid('#342644', 0.41);
  cylinder(city, dark, x, 4.5, z, 3, 3.15, 9);
  cylinder(city, dark, x, 9.6, z, 2.84, 3.25, 2.3);
  cylinder(city, dark, x, 11.1, z, 2.6, 3, 0.7);
  for (const y of [1.1, 2.38, 3.65, 4.92, 6.2, 7.45, 8.72, 10.74]) {
    cylinder(city, y === 10.74 ? pink : magenta, x, y, z, y === 10.74 ? 3.05 : 3.21, y === 10.74 ? 3.05 : 3.21, 0.075);
  }
  const badge = sign(['109', 'SHIBUYA'], '#5c1145', '#ff83c1');
  panel(city, badge, x, 9.52, z + 3.29, 5.16, 2.07);
  panel(city, badge, x + 3.29, 9.52, z, 4.8, 1.92, Math.PI / 2);
  for (let i = 0; i < 18; i++) {
    const a = i * Math.PI / 9;
    cylinder(city, pink, x + 2.51 * Math.cos(a), 11.68, z + 2.51 * Math.sin(a), 0.053, 0.09, 0.83, 5);
  }
}

function scrambleSquare(city, x, z) {
  const glass = facade(37, '#244e71', ['#4483ab', '#74c9d9', '#4e6187', '#dfbd94'], 9, 23);
  const blue = lit('#59d9fa');
  box(city, glass, x, 7.5, z, 5.2, 15, 5.1);
  box(city, glass, x, 15.5, z, 4.66, 1, 4.62);
  box(city, blue, x, 15.08, z, 5.35, 0.095, 5.25);
  box(city, blue, x, 16.03, z, 4.8, 0.08, 4.78);
  const badge = sign(['SKY', 'SHIBUYA SCRAMBLE SQUARE'], '#173d62', '#83edff');
  panel(city, badge, x, 13.5, z + 2.56, 4.75, 1.9);
  panel(city, badge, x - 2.61, 13.5, z, 4.75, 1.9, -Math.PI / 2);
}

function qfront(city, x, z) {
  const shell = facade(88, '#493251', ['#a479a8', '#6f478f', '#d5a3a7', '#8c8dcc'], 8, 12);
  box(city, shell, x, 4.15, z - 0.9, 8, 8.3, 5.6);
  cylinder(city, solid('#262039'), x, 3.8, z, 3.61, 3.61, 7.6);
  const screen = new THREE.Mesh(
    new THREE.CylinderGeometry(3.69, 3.69, 3.2, 36, 1, true, -1.18, 2.36),
    sign(['SHIBUYA', '渋 谷   /   TOKYO', 'Q F R O N T'], '#902054', '#77edf9'),
  );
  screen.position.set(x, 5.15, z);
  city.add(screen);
  const band = lit('#f6a2fc');
  for (const y of [3.47, 6.83, 7.65]) cylinder(city, band, x, y, z, 3.74, 3.74, 0.065);
  panel(city, sign(['TSUTAYA'], '#15274b', '#aab5ff'), x, 1.64, z + 3.66, 3.3, 1.32);
}

function hachiko(city, x, z) {
  const stone = solid('#575166');
  const bronze = solid('#9b7050', 0.46, 0.46);
  box(city, stone, x, 0.18, z, 4.4, 0.36, 3.2);
  box(city, solid('#3e3a4b'), x, 0.55, z, 1.7, 0.42, 1.36);
  panel(city, sign(['HACHIKŌ', '忠犬ハチ公'], '#44263e', '#ffbd9e'), x, 0.56, z - 0.69, 1.45, 0.4, Math.PI);
  const sphere = new THREE.SphereGeometry(1, 12, 10);
  const piece = (dx, y, dz, sx, sy, sz) => {
    const mesh = new THREE.Mesh(sphere, bronze);
    mesh.position.set(x + dx, y, z + dz);
    mesh.scale.set(sx, sy, sz);
    city.add(mesh);
    return mesh;
  };
  piece(0, 1.12, 0.09, 0.42, 0.43, 0.4);
  piece(0, 1.48, -0.15, 0.26, 0.46, 0.28).rotation.x = 0.23;
  piece(0, 1.86, -0.28, 0.29, 0.26, 0.28);
  piece(0, 1.77, -0.51, 0.18, 0.14, 0.21);
  for (const side of [-1, 1]) {
    piece(side * 0.17, 1.07, -0.36, 0.095, 0.32, 0.12);
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.34, 5), bronze);
    ear.position.set(x + side * 0.19, 2.12, z - 0.27);
    ear.rotation.z = -side * 0.2;
    city.add(ear);
  }
  piece(0.36, 1.03, 0.41, 0.28, 0.15, 0.16).rotation.z = 0.45;
}

function sakura(city, x, z, seed) {
  const rng = seeded(seed);
  const bark = solid('#543344');
  cylinder(city, bark, x, 1.19, z, 0.13, 0.22, 2.38, 8);
  const florets = [
    new THREE.MeshStandardMaterial({ color: '#f37ebc', emissive: '#cb3279', emissiveIntensity: 0.67, roughness: 0.9 }),
    new THREE.MeshStandardMaterial({ color: '#ffc0df', emissive: '#ec5495', emissiveIntensity: 0.52, roughness: 0.9 }),
  ];
  const geometry = new THREE.IcosahedronGeometry(1, 1);
  for (let i = 0; i < 14; i++) {
    const a = i * 2.399;
    const r = (i % 5) * 0.31;
    const s = 0.36 + rng() * 0.39;
    const mesh = new THREE.Mesh(geometry, florets[i % 2]);
    mesh.position.set(x + r * Math.cos(a), 2.18 + rng() * 1.12, z + r * Math.sin(a));
    mesh.scale.set(s * 1.25, s * 0.7, s);
    city.add(mesh);
  }
}

function cityBlock(city) {
  const rng = seeded(304);
  const palettes = [
    ['#273555', ['#3b5e86', '#718eab', '#8f5957', '#dba579']],
    ['#342b55', ['#584572', '#a350a2', '#cd83b4', '#754964']],
    ['#263b56', ['#284865', '#426584', '#498da6', '#a3b9c7']],
  ];
  const blocks = palettes.map(([base, accents], i) => facade(901 + i, base, accents, 5, 11));
  const trim = [lit('#30758e'), lit('#9b4e82'), lit('#a1766c')];
  const skyline = [
    [-24, -22, 7, 13], [-28, -11, 6, 13], [-24, -4, 7, 9], [-26, 7, 6, 11],
    [-26, 18, 7, 10], [-16, -26, 6, 11], [-6, -26, 7, 13], [5, -27, 6, 8],
    [15, -28, 7, 17], [25, -26, 8, 13], [26, -14, 6, 10], [24, -4, 7, 9],
    [25, 7, 6, 12], [26, 17, 7, 8], [22, 27, 6, 7], [-23, 26, 6, 7],
  ];
  skyline.forEach(([x, z, w, height], i) => {
    const variant = i % blocks.length;
    const h = height * (0.85 + rng() * 0.24);
    box(city, blocks[variant], x, h / 2, z, w, h, w * 0.8);
    box(city, trim[variant], x, h, z, w + 0.07, 0.075, w * 0.8 + 0.07);
  });
  const sidewalk = solid('#302b45');
  for (const [x, z, w, d] of [[0, -18, 46, 5.7], [0, 18, 46, 5.7], [-18, 0, 5.7, 30], [18, 0, 5.7, 30]]) {
    box(city, sidewalk, x, 0.04, z, w, 0.12, d);
  }
  box(city, solid('#101424'), 0, -0.17, 0, 146, 0.25, 146);
  shibuya109(city, -17.35, -17.6);
  qfront(city, -2.6, -20.1);
  scrambleSquare(city, 15.9, -19.5);
  hachiko(city, -13, 17.6);
  for (const [i, [x, z]] of [[-18, 15.6], [-9, 18.3], [-16.6, 20], [17.5, 16.9], [18.6, -9.6]].entries()) {
    sakura(city, x, z, 17 + i);
  }
  const pole = solid('#232938');
  const lamp = lit('#ffd3a0');
  for (const [i, [x, z, yaw]] of [[-16.6, -9, Math.PI / 2], [16.7, 7, -Math.PI / 2], [7.3, -16.6, 0],
    [-8.5, -16.7, 0], [10.8, 16.7, Math.PI], [-16.7, 8.5, Math.PI / 2]].entries()) {
    cylinder(city, pole, x, 1.61, z, 0.063, 0.09, 3.2, 6);
    box(city, lamp, x, 3.22, z, 0.41, 0.17, 0.41);
    panel(city, sign([...(i % 2 ? '渋谷' : '東京')], i % 2 ? '#4e1c64' : '#203863', i % 2 ? '#ff88d5' : '#79e6ff', true),
      x + Math.sin(yaw) * 0.13, 2.44, z + Math.cos(yaw) * 0.13, 0.5, 1.6, yaw);
  }
}

function buildTrain(parent) {
  const train = new THREE.Group();
  train.visible = false;
  parent.add(train);
  const pearl = solid('#edf7ff', 0.3, 0.2);
  const blue = solid('#1263ac', 0.37);
  const glass = solid('#192e53', 0.25);
  const lamp = lit('#e3fdff');
  const cabin = lit('#92dfff');
  const warm = lit('#ffd59e');
  function ovoid(mat, x, y, z, sx, sy, sz) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 26, 14), mat);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    train.add(mesh);
  }
  box(train, pearl, -3.48, 0.94, 0, 3.26, 1.28, 1.82);
  ovoid(pearl, -1.89, 0.83, 0, 1.89, 0.68, 0.91);
  ovoid(glass, -1.65, 1.39, 0, 0.65, 0.19, 0.61);
  ovoid(blue, -1.83, 0.64, 0, 1.46, 0.18, 0.94);
  box(train, glass, -5.25, 0.83, 0, 0.36, 1.04, 1.56);
  box(train, pearl, -6.08, 0.93, 0, 1.46, 1.25, 1.81);
  ovoid(pearl, -6.54, 0.91, 0, TRAIN_LEN - 6.54, 0.64, 0.91);
  for (const side of [-1, 1]) {
    box(train, blue, -3.55, 0.65, side * 0.92, 3.1, 0.17, 0.045);
    box(train, blue, -6.03, 0.65, side * 0.92, 1.57, 0.17, 0.045);
    ovoid(lamp, -0.21, 0.81, side * 0.25, 0.13, 0.09, 0.12);
    for (const [i, x] of [-2.4, -2.94, -3.48, -4.02, -4.56, -5.72, -6.26].entries()) {
      box(train, i % 3 === 0 ? warm : cabin, x, 1.16, side * 0.92, 0.37, 0.24, 0.04);
    }
  }
  const wake = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: i === 0 ? '#c3ffff' : '#30c9fc', transparent: true, depthWrite: false });
      const ribbon = box(train, mat, -4.6 - i * 0.57, 0.24 + i * 0.08, side * (1.55 + 0.5 * i), 8.1 - i * 0.8, 0.038, 0.065);
      wake.push(ribbon);
    }
  }
  return { train, wake };
}

export function createTokyoScene(scene, size) {
  const half = size / 2;
  const city = new THREE.Group();
  scene.add(city);
  cityBlock(city);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(size, size),
    new THREE.MeshStandardMaterial({ map: streetMap(), roughness: 0.51, metalness: 0.22 }));
  road.rotation.x = -Math.PI / 2;
  city.add(road);

  const track = new THREE.Group();
  city.add(track);
  const trackLength = size + 2 * TRAIN_LEN;
  box(track, solid('#101427'), 0, -0.033, 0, trackLength, 0.092, TRAIN_HALF_WIDTH * 2);
  const rails = lit('#729ab6');
  const guides = lit('#33d4f2');
  const sleeper = solid('#41435a');
  for (const side of [-1, 1]) {
    box(track, rails, 0, 0.065, side * 0.62, trackLength, 0.08, 0.075);
    box(track, guides, 0, 0.062, side * TRAIN_HALF_WIDTH, size, 0.036, 0.055);
    box(track, lit('#224869'), 0, 0.026, side * 1.26, size, 0.025, 0.18);
  }
  for (let x = -trackLength / 2 + 0.4; x < trackLength / 2; x += 0.61) {
    box(track, sleeper, x, 0.027, 0, 0.18, 0.046, 1.68);
  }
  const arrows = new THREE.Group();
  track.add(arrows);
  const amber = lit('#ffc460');
  for (let x = -half + 1; x < half; x += 2.25) {
    for (const z of [-1.6, 1.6]) {
      for (const side of [-1, 1]) {
        const mesh = box(arrows, amber, x, 0.068, z + side * 0.18, 0.57, 0.045, 0.093);
        mesh.rotation.y = side * 0.65;
      }
    }
  }
  const { train, wake } = buildTrain(track);

  return function update(state, now) {
    track.position.z = (state?.y ?? half) - half;
    const warning = state?.phase === 'telegraph';
    arrows.visible = warning;
    guides.color.set(warning ? '#ffb94d' : '#39d8fa');
    if (warning) {
      const pulse = (Math.sin(now / 84) + 1) / 2;
      guides.color.lerp(new THREE.Color('#79f2ff'), pulse * 0.83);
      amber.color.set('#ffbf61').multiplyScalar(0.55 + pulse * 0.45);
      arrows.rotation.y = state.dir > 0 ? 0 : Math.PI;
      arrows.position.x = state.dir * ((now / 425) % 2.25 - 1.125);
    }
    train.visible = state?.phase === 'passing';
    if (train.visible) {
      train.position.x = state.x - half;
      train.rotation.y = state.dir > 0 ? 0 : Math.PI;
      wake.forEach((ribbon, i) => {
        ribbon.material.opacity = 0.3 + 0.22 * Math.sin(now / 69 + i);
        ribbon.scale.x = 1 + 0.14 * Math.sin(now / 97 + i);
      });
    }
  };
}
