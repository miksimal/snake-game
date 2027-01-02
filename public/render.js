// three.js view of the continuous game state. Reads state, never changes it.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';
import { SIZE, DONUT, CHILLI, CROWN_DONUT, CROWN_DONUT_POINTS, CROWN_KILL_POINTS, TICK_HZ, DEFAULT_TUNING, wallAhead } from './game.js';
import { emoji } from './emoji.js';
import { createParty } from './party.js';
import { createTokyoScene } from './tokyo_scene.js';
import { TRAIN_FOOD_CAP, TRAIN_HALF_WIDTH, TRAIN_LEN } from './tokyo.js';

export const COLORS = ['#4ade80', '#38bdf8', '#facc15', '#c084fc', '#fb923c', '#f472b6', '#2dd4bf', '#f87171'];
const MAX_SEGMENTS = 700;
const GOLD = '#ffd700';

export function createRenderer(canvas, labels, minimap, myId) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#100e25');
  scene.fog = new THREE.Fog('#100e25', 38, 92);

  const camera = new THREE.PerspectiveCamera(62, 1, 0.08, 220);
  const half = SIZE / 2;
  const world = (v) => v - half;

  scene.add(new THREE.HemisphereLight('#9fb4ff', '#0a0d18', 1.15));
  const sun = new THREE.DirectionalLight('#ffffff', 1.35);
  sun.position.set(-12, 28, 10);
  scene.add(sun);
  const rim = new THREE.PointLight('#60c8ff', 45, 50);
  rim.position.set(0, 10, 0);
  scene.add(rim);

  const updateTokyo = createTokyoScene(scene, SIZE);

  // Hazard-striped walls and a red floor band so the edge reads as danger from far away.
  const stripes = document.createElement('canvas');
  stripes.width = stripes.height = 64;
  const sctx = stripes.getContext('2d');
  sctx.fillStyle = '#211425';
  sctx.fillRect(0, 0, 64, 64);
  sctx.fillStyle = '#d2476d';
  for (let i = -64; i < 128; i += 32) {
    sctx.beginPath();
    sctx.moveTo(i, 64);
    sctx.lineTo(i + 16, 64);
    sctx.lineTo(i + 80, 0);
    sctx.lineTo(i + 64, 0);
    sctx.fill();
  }
  const stripeMap = new THREE.CanvasTexture(stripes);
  stripeMap.colorSpace = THREE.SRGBColorSpace;
  stripeMap.wrapS = stripeMap.wrapT = THREE.RepeatWrapping;
  stripeMap.repeat.set(SIZE / 1.6, 1);
  const wallMat = new THREE.MeshStandardMaterial({
    color: '#ffffff', map: stripeMap, emissive: '#ff3b5c', emissiveMap: stripeMap, emissiveIntensity: 0.55, roughness: 0.5,
  });
  const neonMat = new THREE.MeshBasicMaterial({ color: '#ff5a7a' });
  const fade = document.createElement('canvas');
  fade.width = 4;
  fade.height = 64;
  const fctx = fade.getContext('2d');
  const grad = fctx.createLinearGradient(0, 0, 0, 64);
  grad.addColorStop(0, '#ff3b5c');
  grad.addColorStop(1, 'transparent');
  fctx.fillStyle = grad;
  fctx.fillRect(0, 0, 4, 64);
  const bandMat = new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(fade), transparent: true, opacity: 0.42, depthWrite: false,
  });
  const BAND = 2.6;
  for (const angle of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const band = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, BAND), bandMat);
    band.rotation.set(-Math.PI / 2, 0, angle);
    band.position.set(-Math.sin(angle) * (half - BAND / 2), 0.03, -Math.cos(angle) * (half - BAND / 2));
    scene.add(band);
  }
  const wallH = 1.3;
  const walls = [
    [0, wallH / 2, -half, SIZE + 0.4, wallH, 0.35],
    [0, wallH / 2, half, SIZE + 0.4, wallH, 0.35],
    [-half, wallH / 2, 0, 0.35, wallH, SIZE + 0.4],
    [half, wallH / 2, 0, 0.35, wallH, SIZE + 0.4],
  ];
  for (const [x, y, z, w, h, d] of walls) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
    mesh.position.set(x, y, z);
    scene.add(mesh);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, 0.08, d + 0.05), neonMat);
    strip.position.set(x, wallH + 0.02, z);
    scene.add(strip);
  }
  for (const [x, z] of [[-half, -half], [half, -half], [-half, half], [half, half]]) {
    const pylon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.34, 5.2, 10),
      new THREE.MeshStandardMaterial({ color: '#16324a', emissive: '#38bdf8', emissiveIntensity: 0.7 }),
    );
    pylon.position.set(x, 2.6, z);
    scene.add(pylon);
  }

  function pool(geometry, material, count) {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.frustumCulled = false;
    mesh.count = 0;
    scene.add(mesh);
    return mesh;
  }
  const glow = (color, strength) => new THREE.MeshStandardMaterial({
    color, emissive: color, emissiveIntensity: strength, roughness: 0.32,
  });

  const sphere = new THREE.SphereGeometry(0.5, 14, 10);
  const bodies = COLORS.map((c) => pool(sphere, glow(c, 0.42), MAX_SEGMENTS));
  const heads = COLORS.map((c) => pool(new THREE.SphereGeometry(0.62, 16, 12), glow(c, 0.7), 8));
  const eyes = pool(sphere, new THREE.MeshBasicMaterial({ color: '#ffffff' }), 40);
  const pupils = pool(sphere, new THREE.MeshBasicMaterial({ color: '#05070f' }), 40);
  const spooky = pool(sphere, new THREE.MeshStandardMaterial({
    color: '#ffffff', emissive: '#a5b4fc', emissiveIntensity: 0.55, transparent: true, opacity: 0.42,
  }), MAX_SEGMENTS);

  const snacks = Array.from({ length: TRAIN_FOOD_CAP + 1 }, () => {
    const sprite = new THREE.Sprite();
    scene.add(sprite);
    return sprite;
  });
  const beacons = Array.from({ length: 6 }, () => {
    const group = new THREE.Group();
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.22, 9, 10, 1, true),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.28, side: THREE.DoubleSide }),
    );
    beam.position.y = 4.6;
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 12, 10),
      new THREE.MeshBasicMaterial({ color: '#ffffff' }),
    );
    cap.position.y = 9.1;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.75, 1.05, 32),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    group.add(beam, cap, ring);
    group.visible = false;
    scene.add(group);
    return group;
  });

  const crown = new THREE.Group();
  const crownMat = glow(GOLD, 0.7);
  const crownBand = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.32, 0.18, 20), crownMat);
  crown.add(crownBand);
  const crownSpike = new THREE.ConeGeometry(0.16, 0.37, 4);
  for (let i = 0; i < 5; i++) {
    const angle = i * Math.PI * 2 / 5;
    const spike = new THREE.Mesh(crownSpike, crownMat);
    spike.position.set(0.29 * Math.cos(angle), 0.22, 0.29 * Math.sin(angle));
    spike.rotation.y = -angle;
    crown.add(spike);
  }
  crown.visible = false;
  scene.add(crown);

  const rushBeacon = new THREE.Group();
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.13, 0.46, 12, 24, 1, true),
    new THREE.MeshBasicMaterial({
      color: GOLD, transparent: true, opacity: 0.48, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
    }),
  );
  beam.position.y = 6;
  const rushRing = new THREE.Mesh(
    new THREE.RingGeometry(1.6, 1.83, 48),
    new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, depthWrite: false }),
  );
  rushRing.rotation.x = -Math.PI / 2;
  rushRing.position.y = 0.07;
  const countdownRing = new THREE.Mesh(
    new THREE.RingGeometry(1.9, 2.06, 48),
    new THREE.MeshBasicMaterial({ color: '#fff4aa' }),
  );
  countdownRing.rotation.x = -Math.PI / 2;
  countdownRing.position.y = 0.09;
  rushBeacon.add(beam, rushRing, countdownRing);
  rushBeacon.visible = false;
  scene.add(rushBeacon);

  const dummy = new THREE.Object3D();
  function place(mesh, x, y, z, scale, spin = 0) {
    if (mesh.count >= mesh.instanceMatrix.count) return;
    dummy.position.set(x, y, z);
    dummy.scale.setScalar(scale);
    dummy.rotation.set(0, spin, 0);
    dummy.updateMatrix();
    mesh.setMatrixAt(mesh.count++, dummy.matrix);
  }

  const party = createParty(scene);
  const SNACK = '🍎';
  const TREATS = { [DONUT]: '🍩', [CHILLI]: '🌶️', [CROWN_DONUT]: '🍩' };
  const BEACON = { [DONUT]: '#ffd23f', [CHILLI]: '#ff5a36', [CROWN_DONUT]: GOLD };

  let mode = 'fp';
  let tuning = { ...DEFAULT_TUNING };
  let prev = null;
  let cur = null;
  let alpha = 1;
  let shake = 0;
  let bank = 0;
  let fov = 62;
  const camPos = new THREE.Vector3(0, 18, 22);
  const camLook = new THREE.Vector3(0, 0, 0);
  let sparks = [];
  const sparkGeometry = new THREE.BoxGeometry(0.18, 0.18, 0.18);
  const sparkMaterials = new Map();

  function burst(x, y, color, n = 14, height = 0.6) {
    if (!sparkMaterials.has(color)) sparkMaterials.set(color, new THREE.MeshBasicMaterial({ color }));
    const material = sparkMaterials.get(color);
    for (let i = 0; i < n; i++) {
      const mesh = new THREE.Mesh(sparkGeometry, material);
      mesh.position.set(world(x), height, world(y));
      scene.add(mesh);
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.9 + 0.25, Math.random() - 0.5).multiplyScalar(8);
      sparks.push({ mesh, v, life: 0.55 + Math.random() * 0.4 });
    }
  }

  function lerp(a, b, t) { return a + (b - a) * t; }
  function lerpAngle(a, b, t) {
    let d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return a + d * t;
  }

  function interpSnake(s) {
    const old = prev?.snakes.find((o) => o.id === s.id && o.alive);
    if (!old) return s;
    const t = alpha;
    const segs = s.segs.map((p, i) => {
      const q = old.segs[i] ?? old.segs[old.segs.length - 1] ?? p;
      return [lerp(q[0], p[0], t), lerp(q[1], p[1], t)];
    });
    return {
      ...s,
      x: lerp(old.x, s.x, t),
      y: lerp(old.y, s.y, t),
      heading: lerpAngle(old.heading, s.heading, t),
      segs,
    };
  }

  function cloneView(state) {
    return {
      ...state,
      snakes: (state.snakes || []).map((s) => ({
        ...s,
        segs: (s.segs || s.b || []).map((p) => [p[0], p[1]]),
      })),
      food: (state.food || []).map((f) => (Array.isArray(f) ? [...f] : { ...f })),
      events: state.events || [],
      train: state.train ? { ...state.train } : null,
    };
  }

  function update(state, nextAlpha = 1) {
    alpha = nextAlpha;
    if (cur && state.tick === cur.tick && state.phase === cur.phase) return;
    prev = cur;
    cur = cloneView(state);
    for (const e of state.events || []) {
      if (e.type === 'death') {
        const old = prev?.snakes.find((s) => s.id === e.id) ?? state.snakes.find((s) => s.id === e.id);
        const x = e.x ?? old?.x ?? SIZE / 2;
        const y = e.y ?? old?.y ?? SIZE / 2;
        burst(x, y, COLORS[(old?.c ?? 0) % 8], 22, 0.7);
        if (e.bounty) burst(x, y, GOLD, 28, 0.9);
        if (e.id === myId) shake = 1;
      }
      if (e.type === 'eat' || e.type === 'power') {
        burst(e.x, e.y, BEACON[e.kind] ?? '#fb7185', 10, 0.8);
      }
    }
  }

  // 0 when the wall is far ahead, 1 when the head is about to hit it.
  function meDanger() {
    const me = cur?.snakes.find((s) => s.id === myId && s.alive);
    if (!me || cur.phase !== 'playing') return 0;
    const reach = Math.max(4, (me.speed || DEFAULT_TUNING.baseSpeed) * 0.75);
    return Math.max(0, Math.min(1, 1 - wallAhead(me.x, me.y, me.heading) / reach));
  }

  function setMyId(next) { myId = next; }
  function setMode(next) { mode = next; }
  function getMode() { return mode; }
  function setTuning(next) { tuning = { ...tuning, ...next }; }
  function pulseShake(amount = 0.35) { shake = Math.max(shake, amount); }
  function trainCut(x, y) {
    burst(x, y, '#ffc36e', 16, 0.65);
    burst(x, y, '#74eaff', 7, 0.55);
  }

  const ctx = labels.getContext('2d');
  const map = minimap.getContext('2d');
  let width = 0;
  let height = 0;
  let last = performance.now();
  const look = new THREE.Vector3();
  const desired = new THREE.Vector3();
  const desiredLook = new THREE.Vector3();

  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (w === width && h === height) return;
    width = w;
    height = h;
    renderer.setSize(width, height, false);
    labels.width = width * devicePixelRatio;
    labels.height = height * devicePixelRatio;
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
  }

  const boardCorners = [
    [-half, 0, -half], [half, 0, -half], [-half, 0, half], [half, 0, half],
    [-half, 2.6, -half], [half, 2.6, -half], [-half, 2.6, half], [half, 2.6, half],
  ];
  const skylineBounds = [[-18, 12, -18], [16, 16.2, -20], [-15, 3, 19], [18, 3, 19]];
  const cityBounds = [...boardCorners, ...skylineBounds];
  function boardLookHeight() {
    return camera.aspect < 1 ? 0 : 2;
  }
  function boardFov() {
    return camera.aspect < 1 ? 68 : 42;
  }
  function fitBoardPose(tilt = camera.aspect < 1 ? 0.3 : 0.78) {
    const probe = camera.clone();
    probe.fov = boardFov();
    probe.aspect = camera.aspect;
    const bounds = camera.aspect < 1 ? boardCorners : cityBounds;
    for (let dist = 20; dist < 90; dist += 0.6) {
      probe.position.set(0, dist * 0.82, dist * tilt);
      probe.lookAt(0, boardLookHeight(), 0);
      probe.updateMatrixWorld();
      probe.updateProjectionMatrix();
      const fits = bounds.every(([x, y, z]) => {
        const p = new THREE.Vector3(x, y, z).project(probe);
        return Math.abs(p.x) < 0.95 && Math.abs(p.y) < 0.9 && p.z < 1;
      });
      if (fits) return probe.position.clone();
    }
    return new THREE.Vector3(0, 48, 46);
  }

  function clampInside(v, inset = 0.85) {
    const limit = half - inset;
    v.x = Math.max(-limit, Math.min(limit, v.x));
    v.z = Math.max(-limit, Math.min(limit, v.z));
    return v;
  }

  function drawMinimap(snakes, food, me, leader, rush, train, now) {
    const w = minimap.width;
    const h = minimap.height;
    map.clearRect(0, 0, w, h);
    map.save();
    map.translate(w / 2, h / 2);
    const heading = me?.heading ?? 0;
    map.rotate(-heading - Math.PI / 2);
    const scale = (w * 0.42) / half;
    map.strokeStyle = '#4ade80';
    map.lineWidth = 3;
    map.strokeRect(-half * scale, -half * scale, SIZE * scale, SIZE * scale);
    map.fillStyle = '#0b1220cc';
    map.fillRect(-half * scale, -half * scale, SIZE * scale, SIZE * scale);
    if (train) {
      const y = world(train.y) * scale;
      if (train.phase === 'telegraph') {
        map.fillStyle = `rgba(255, 186, 90, ${0.25 + 0.14 * Math.sin(now / 85)})`;
        map.fillRect(-half * scale, y - TRAIN_HALF_WIDTH * scale, SIZE * scale, TRAIN_HALF_WIDTH * 2 * scale);
      }
      map.fillStyle = train.phase === 'telegraph' ? '#ffcb78' : '#44cce1';
      map.fillRect(-half * scale, y - 0.6, SIZE * scale, 1.2);
      if (train.phase === 'passing') {
        const tail = train.x - TRAIN_LEN * train.dir;
        const start = Math.max(0, Math.min(train.x, tail));
        const end = Math.min(SIZE, Math.max(train.x, tail));
        if (end > start) {
          map.fillStyle = '#e1faff';
          map.fillRect(world(start) * scale, y - TRAIN_HALF_WIDTH * scale, (end - start) * scale, TRAIN_HALF_WIDTH * 2 * scale);
        }
      }
    }
    for (const f of food) {
      map.fillStyle = BEACON[f.kind] ?? '#fb7185';
      map.beginPath();
      map.arc(world(f.x) * scale, world(f.y) * scale, f.kind ? 3.4 : 2.2, 0, Math.PI * 2);
      map.fill();
    }
    for (const s of snakes) {
      if (!s.alive) continue;
      map.strokeStyle = COLORS[s.c % 8];
      map.lineWidth = s.id === myId ? 3 : 2;
      map.beginPath();
      s.segs.forEach(([x, y], i) => {
        const px = world(x) * scale;
        const py = world(y) * scale;
        if (i === 0) map.moveTo(px, py);
        else map.lineTo(px, py);
      });
      map.stroke();
    }
    map.strokeStyle = GOLD;
    map.lineWidth = 2;
    if (rush) {
      map.beginPath();
      map.arc(world(rush.x) * scale, world(rush.y) * scale, 7 + 2 * Math.sin(now / 160), 0, Math.PI * 2);
      map.stroke();
    }
    if (leader) {
      map.beginPath();
      map.arc(world(leader.x) * scale, world(leader.y) * scale, 5, 0, Math.PI * 2);
      map.stroke();
    }
    map.restore();
    map.fillStyle = '#ffffff';
    map.beginPath();
    map.moveTo(w / 2, 10);
    map.lineTo(w / 2 - 6, 22);
    map.lineTo(w / 2 + 6, 22);
    map.closePath();
    map.fill();
  }

  function drawLabels(snakes, leader, rush, useFp) {
    const taken = [];
    const projection = new THREE.Vector3();
    function labelPoint(x, y, z) {
      const p = projection.set(x, y, z).project(camera);
      if (p.z < -1 || p.z >= 1 || Math.abs(p.x) > 1 || Math.abs(p.y) > 1) return null;
      return [((p.x + 1) / 2) * labels.width, ((1 - p.y) / 2) * labels.height];
    }
    if (rush) {
      const at = labelPoint(world(rush.x), rush.phase === 'telegraph' ? 2 : 2.8, world(rush.y));
      if (at) {
        const [x, y] = at;
        const size = 18 * devicePixelRatio;
        const text = rush.phase === 'telegraph'
          ? `👑🍩 IN ${Math.ceil(rush.ticksLeft / TICK_HZ)}s`
          : `👑🍩 +${CROWN_DONUT_POINTS}`;
        ctx.font = `800 ${size}px system-ui`;
        ctx.textAlign = 'center';
        ctx.lineWidth = 4 * devicePixelRatio;
        ctx.strokeStyle = '#211600';
        ctx.fillStyle = GOLD;
        ctx.strokeText(text, x, y);
        ctx.fillText(text, x, y);
        const w = ctx.measureText(text).width;
        taken.push([x - w / 2, y - size, x + w / 2, y]);
      }
    }
    const ordered = [...snakes].sort((a, b) => (b === leader) - (a === leader) || (b.id === myId) - (a.id === myId));
    for (const s of ordered) {
      const mine = s.id === myId;
      if (mine && useFp && s !== leader) continue;
      const at = labelPoint(world(s.x), 1.9, world(s.y));
      if (!at) continue;
      const [x, y] = at;
      const size = (mine ? 13 : useFp ? 11 : 10) * devicePixelRatio;
      ctx.font = `700 ${size}px system-ui`;
      ctx.textAlign = 'center';
      ctx.fillStyle = mine ? '#ffffff' : '#cbd5e1';
      const effects = `${s.fast > 0 ? ' 🌶️' : ''}${s.slipstream > 0 ? ' 💨' : ''}${s.shield > 0 ? ' 🛡️' : ''}`;
      const text = `${mine ? 'YOU' : s.name.replace(' (bot)', '')}${effects}`;
      const w = ctx.measureText(text).width;
      const box = [x - w / 2, y - size, x + w / 2, y];
      if (s !== leader && taken.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue;
      taken.push(box);
      ctx.fillText(text, x, y);
      if (s === leader) {
        ctx.font = `800 ${16 * devicePixelRatio}px system-ui`;
        ctx.fillStyle = GOLD;
        ctx.fillText(`👑 +${CROWN_KILL_POINTS}`, x, y - 14 * devicePixelRatio);
      }
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    resize();
    ctx.clearRect(0, 0, labels.width, labels.height);

    shake = Math.max(0, shake - dt * 2.2);
    sparks = sparks.filter((p) => {
      p.life -= dt;
      p.v.y -= 18 * dt;
      p.mesh.position.addScaledVector(p.v, dt);
      p.mesh.scale.setScalar(Math.max(0, p.life));
      if (p.life > 0) return true;
      scene.remove(p.mesh);
      return false;
    });

    for (const mesh of [...bodies, ...heads, eyes, pupils, spooky]) mesh.count = 0;
    const ahead = meDanger();
    wallMat.emissiveIntensity = 0.55 + ahead * (1.2 + 0.6 * Math.sin(now / 70));
    neonMat.color.set(ahead > 0.5 && Math.floor(now / 90) % 2 ? '#ffffff' : '#ff5a7a');
    for (const sprite of snacks) sprite.visible = false;
    for (const b of beacons) b.visible = false;
    crown.visible = false;
    rushBeacon.visible = false;

    const winner = cur?.phase === 'over' ? cur.winner : null;
    const meLive = cur?.snakes.find((s) => s.id === myId);
    const drawn = cur ? cur.snakes.filter((s) => s.alive).map(interpSnake) : [];
    const me = drawn.find((s) => s.id === myId) ?? (meLive?.alive ? interpSnake(meLive) : null);
    let train = cur?.phase === 'playing' ? cur.train : null;
    if (train?.phase === 'passing' && prev?.train?.phase === 'passing' && prev.train.dir === train.dir) {
      train = { ...train, x: lerp(prev.train.x, train.x, alpha) };
    }
    updateTokyo(train, now);
    if (me && mode === 'fp' && train?.phase === 'passing') {
      const dx = Math.abs(me.x - (train.x - train.dir * TRAIN_LEN / 2));
      const dy = Math.abs(me.y - train.y);
      pulseShake(0.28 * Math.max(0, 1 - dx / 7) * Math.max(0, 1 - dy / 5));
    }
    const useFp = mode === 'fp' && me && cur?.phase !== 'over';
    const leader = drawn.find((s) => s.id === cur.crown);
    const rush = cur?.phase === 'playing' && cur.goldenRush;
    const visibleRush = rush?.phase === 'telegraph' || rush?.phase === 'active' ? rush : null;

    if (winner) {
      party.frame(dt, place, bodies[winner.c % 8], eyes, pupils, (cur.round ?? 0) % 3);
      if (camera.aspect < 1) {
        desired.set(0, 6.5, 19 / Math.max(0.45, camera.aspect));
        desiredLook.set(0, 3.5, 0);
      } else {
        desired.copy(fitBoardPose(0.78));
        desired.y += 2;
        desiredLook.set(0, 4, 0);
      }
      camera.fov += (boardFov() - camera.fov) * Math.min(1, dt * 3);
    } else {
      party.hide();
      if (cur) {
        let beacon = 0;
        cur.food.slice(0, snacks.length).forEach((f, i) => {
          const sprite = snacks[i];
          sprite.material = emoji(TREATS[f.kind] ?? SNACK);
          const isCrownDonut = f.kind === CROWN_DONUT;
          sprite.position.set(world(f.x), (isCrownDonut ? 1.45 : 0.85) + 0.12 * Math.sin(now / 250 + f.x), world(f.y));
          const near = Math.min(1, Math.max(0.3, (sprite.position.distanceTo(camPos) - 0.8) / 3.5));
          sprite.scale.setScalar((f.kind ? (isCrownDonut ? 2.65 : 1.9) + 0.15 * Math.sin(now / 150) : 1.05) * near);
          sprite.visible = true;
          if (f.kind && !isCrownDonut && beacon < beacons.length) {
            const g = beacons[beacon++];
            g.visible = true;
            g.position.set(world(f.x), 0, world(f.y));
            const color = BEACON[f.kind];
            g.children[0].material.color.set(color);
            g.children[1].material.color.set(color);
            g.children[2].material.color.set(color);
            g.children[2].scale.setScalar(1 + 0.12 * Math.sin(now / 150));
          }
        });

        for (const s of drawn) {
          const faded = s.shield > 0 && (s.shield > 40 || Math.floor(now / 120) % 2);
          const mesh = faded ? spooky : bodies[s.c % 8];
          s.segs.forEach(([x, y], i) => {
            if (i === 0) return;
            if (useFp && s.id === myId && i < 3) return;
            const taper = Math.max(0.5, 0.82 - i * 0.008);
            place(mesh, world(x), 0.4, world(y), taper);
          });
          const hx = world(s.x);
          const hz = world(s.y);
          place(heads[s.c % 8], hx, 0.5, hz, 0.92, -s.heading);
          const fx = Math.cos(s.heading);
          const fz = Math.sin(s.heading);
          for (const side of [-1, 1]) {
            const ex = hx + fx * 0.28 - fz * 0.26 * side;
            const ez = hz + fz * 0.28 + fx * 0.26 * side;
            place(eyes, ex, 0.98, ez, 0.32);
            place(pupils, ex + fx * 0.1, 1.08, ez + fz * 0.1, 0.16);
          }
          if (s === leader) {
            const forward = useFp && s === me ? 0.45 : 0;
            crown.visible = true;
            crown.position.set(hx + fx * forward, 1.24 + 0.08 * Math.sin(now / 230), hz + fz * forward);
            crown.rotation.y = now / 850;
          }
        }
        if (visibleRush) {
          rushBeacon.visible = true;
          rushBeacon.position.set(world(rush.x), 0, world(rush.y));
          rushRing.material.opacity = 0.76 + 0.22 * Math.sin(now / 170);
          countdownRing.visible = rush.phase === 'telegraph';
          if (countdownRing.visible) {
            const oldRush = prev?.goldenRush;
            const from = oldRush?.phase === 'telegraph' ? oldRush.ticksLeft : rush.ticksLeft;
            countdownRing.scale.setScalar(0.24 + 0.76 * lerp(from, rush.ticksLeft, alpha) / rush.totalTicks);
          }
        }
      }

      if (useFp) {
        const fx = Math.cos(me.heading);
        const fz = Math.sin(me.heading);
        const dist = tuning.camDistance;
        const heightCam = tuning.camHeight;
        desired.set(world(me.x) - fx * dist, heightCam, world(me.y) - fz * dist);
        clampInside(desired);
        desiredLook.set(world(me.x) + fx * 6.4, 0.42, world(me.y) + fz * 6.4);
        const targetBank = -(me.steer || 0) * tuning.camBank;
        bank += (targetBank - bank) * Math.min(1, dt * 6);
        const targetFov = me.fast > 0 ? 74 : me.slipstream > 0 ? 69 : 62;
        fov += (targetFov - fov) * Math.min(1, dt * 4);
      } else {
        desired.copy(fitBoardPose());
        desiredLook.set(0, boardLookHeight(), 0);
        bank += (0 - bank) * Math.min(1, dt * 5);
        fov += (boardFov() - fov) * Math.min(1, dt * 3);
      }
    }

    camPos.lerp(desired, Math.min(1, dt * (useFp ? 8 : 3.2)));
    if (useFp) clampInside(camPos);
    camLook.lerp(desiredLook, Math.min(1, dt * (useFp ? 9 : 3.2)));
    camera.position.copy(camPos);
    camera.up.set(0, 1, 0);
    camera.lookAt(camLook);
    camera.rotateZ(bank);
    camera.fov = fov;
    camera.updateProjectionMatrix();
    camera.position.x += (Math.random() - 0.5) * shake * 0.35;
    camera.position.y += (Math.random() - 0.5) * shake * 0.2;

    if (cur) {
      if (!winner) {
        camera.updateMatrixWorld();
        drawLabels(drawn, leader, visibleRush, useFp);
      }
      drawMinimap(drawn, cur.food, me, leader, visibleRush, train ?? { y: half }, now);
    }

    for (const mesh of [...bodies, ...heads, eyes, pupils, spooky]) mesh.instanceMatrix.needsUpdate = true;
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);

  return { update, setMode, getMode, setTuning, pulseShake, trainCut, setMyId, danger: meDanger };
}
