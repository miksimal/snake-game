import * as THREE from 'three/webgpu';
import { DIRS, SIZE, wrapDelta } from '../shared/sim.js';
import { makeBrazier, makeChilli, makeCrown, makeDonut, makeGhost, makePillar, makeSnack } from './food.js';
import { addEnvironment, attachPost } from './post.js';

export const COLORS = ['#4ade80', '#38bdf8', '#facc15', '#c084fc', '#fb923c', '#f472b6', '#2dd4bf', '#f87171'];
const CELL = 1.65;
const COARSE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
const SPAN = COARSE ? 10 : 12;
const YAW = [0, -Math.PI / 2, Math.PI, Math.PI / 2];
const mod = (v) => ((v % SIZE) + SIZE) % SIZE;

function damp(current, target, lambda, dt) {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

function dampAngle(current, target, lambda, dt) {
  const delta = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  return current + delta * (1 - Math.exp(-lambda * dt));
}

function hash(x, y) {
  let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  n = (n ^ (n >>> 13)) >>> 0;
  return n;
}

function segment(snake, prevSnake, index, alpha) {
  const cur = snake?.b?.[index];
  if (!cur) return null;
  const prev = prevSnake?.b?.[index] ?? (prevSnake?.b?.length ? prevSnake.b[prevSnake.b.length - 1] : cur);
  return [
    prev[0] + wrapDelta(cur[0], prev[0]) * alpha,
    prev[1] + wrapDelta(cur[1], prev[1]) * alpha,
  ];
}

export async function createView(canvas, labels) {
  const params = new URLSearchParams(location.search);
  const renderer = new THREE.WebGPURenderer({
    canvas,
    antialias: true,
    alpha: false,
    forceWebGL: params.get('gl') === '1',
  });
  await renderer.init();
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, COARSE ? 1.5 : 2));

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#141824');
  scene.fog = new THREE.FogExp2('#141824', 0.066);
  const ibl = addEnvironment(renderer, scene);

  const camera = new THREE.PerspectiveCamera(76, 1, 0.08, 90);
  const rig = new THREE.Group();
  scene.add(rig);
  rig.add(camera);
  camera.rotation.order = 'YXZ';

  const sun = new THREE.DirectionalLight('#fff1d6', 2.7);
  sun.position.set(14, 28, 9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(COARSE ? 512 : 1024, COARSE ? 512 : 1024);
  sun.shadow.camera.near = 4;
  sun.shadow.camera.far = 64;
  sun.shadow.camera.left = -26;
  sun.shadow.camera.right = 26;
  sun.shadow.camera.top = 26;
  sun.shadow.camera.bottom = -26;
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 0.04;
  scene.add(sun);
  scene.add(new THREE.HemisphereLight('#c9d7ff', '#3a2a22', 0.58));
  const rim = new THREE.DirectionalLight('#8eb4ff', 0.75);
  rim.position.set(-16, 12, -10);
  scene.add(rim);

  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 4;
  skyCanvas.height = 256;
  const skyCtx = skyCanvas.getContext('2d');
  const gradient = skyCtx.createLinearGradient(0, 0, 0, 256);
  gradient.addColorStop(0, '#070910');
  gradient.addColorStop(0.45, '#151a2e');
  gradient.addColorStop(0.72, '#2c3348');
  gradient.addColorStop(1, '#3d312c');
  skyCtx.fillStyle = gradient;
  skyCtx.fillRect(0, 0, 4, 256);
  const skyMap = new THREE.CanvasTexture(skyCanvas);
  skyMap.colorSpace = THREE.SRGBColorSpace;
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(68, 28, 18),
    new THREE.MeshBasicMaterial({ map: skyMap, side: THREE.BackSide, depthWrite: false, fog: false }),
  );
  scene.add(sky);

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(46, 40),
    new THREE.MeshStandardMaterial({ color: '#10131c', roughness: 1, metalness: 0 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.09;
  ground.receiveShadow = true;
  scene.add(ground);

  const tileMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.92, metalness: 0.04 });
  const tiles = new THREE.InstancedMesh(new THREE.BoxGeometry(CELL * 0.9, 0.16, CELL * 0.9), tileMat, (SPAN * 2 + 1) ** 2);
  tiles.receiveShadow = true;
  tiles.frustumCulled = false;
  scene.add(tiles);
  const stoneColors = ['#1b2133', '#222a3e', '#2a241c', '#171c2a', '#31384c', '#3a3229'].map((c) => new THREE.Color(c));
  const inlay = new THREE.Color('#66738a');
  const tint = new THREE.Color();

  const bodyGeo = new THREE.SphereGeometry(0.42, 12, 8);
  const bodies = COLORS.map((color) => {
    const mesh = new THREE.InstancedMesh(bodyGeo, new THREE.MeshStandardMaterial({
      color,
      roughness: 0.36,
      metalness: 0.1,
      emissive: color,
      emissiveIntensity: 0.42,
    }), 280);
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  });
  const ghosts = new THREE.InstancedMesh(bodyGeo, new THREE.MeshStandardMaterial({
    color: '#ffffff',
    emissive: '#c7d2fe',
    emissiveIntensity: 0.85,
    transparent: true,
    opacity: 0.38,
    roughness: 0.15,
    depthWrite: false,
  }), 280);
  ghosts.frustumCulled = false;
  scene.add(ghosts);
  const ghostTint = COLORS.map((c) => new THREE.Color(c));
  const eyes = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 8, 6), new THREE.MeshBasicMaterial({ color: '#f8fafc' }), 40);
  const pupils = new THREE.InstancedMesh(new THREE.SphereGeometry(0.055, 8, 6), new THREE.MeshBasicMaterial({ color: '#070910' }), 40);
  eyes.frustumCulled = false;
  pupils.frustumCulled = false;
  scene.add(eyes, pupils);
  const shadowMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  const headShadows = Array.from({ length: 8 }, () => {
    const mesh = new THREE.Mesh(bodyGeo, shadowMat);
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  });

  const donuts = [makeDonut(), makeDonut()];
  const chillies = [makeChilli(), makeChilli()];
  const spectres = [makeGhost(), makeGhost()];
  const snacks = Array.from({ length: 40 }, (_, i) => makeSnack(i));
  const pillars = [[10, 10], [20, 12], [8, 21], [16, 18], [12, 5], [22, 20], [5, 14], [18, 8]].map((cell) => {
    const pillar = makePillar();
    pillar.userData.cell = cell;
    return pillar;
  });
  const braziers = [[2, 2], [2, 27], [27, 2], [27, 27]].map((cell) => {
    const brazier = makeBrazier();
    brazier.userData.cell = cell;
    return brazier;
  });
  const crown = makeCrown();
  for (const object of [...donuts, ...chillies, ...spectres, ...snacks, ...pillars, ...braziers, crown]) {
    object.visible = false;
    scene.add(object);
  }

  const snoutMat = new THREE.MeshStandardMaterial({ color: COLORS[0], roughness: 0.45, emissive: COLORS[0], emissiveIntensity: 0.08 });
  const snout = new THREE.Group();
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8), snoutMat);
  nose.scale.set(1.35, 0.45, 1.45);
  nose.position.set(0, -0.34, -0.78);
  const tongue = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.012, 0.2), new THREE.MeshBasicMaterial({ color: '#fb7185' }));
  tongue.position.set(0, -0.26, -0.62);
  snout.add(nose, tongue);
  for (const x of [-0.055, 0.055]) {
    const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 6), new THREE.MeshBasicMaterial({ color: '#140808' }));
    nostril.position.set(x, -0.22, -0.58);
    snout.add(nostril);
  }
  camera.add(snout);
  const boost = new THREE.PointLight('#ff6a2a', 0, 9, 2);
  boost.position.set(0, -0.12, -0.9);
  camera.add(boost);

  const debrisGeo = new THREE.BoxGeometry(0.16, 0.16, 0.16);
  const debrisMats = COLORS.map((color) => new THREE.MeshStandardMaterial({
    color, emissive: color, emissiveIntensity: 0.4, roughness: 0.45,
  }));
  const debrisPool = Array.from({ length: 40 }, () => {
    const mesh = new THREE.Mesh(debrisGeo, debrisMats[0]);
    mesh.visible = false;
    mesh.castShadow = true;
    scene.add(mesh);
    return mesh;
  });
  const bits = [];

  const wantPost = params.get('fx') !== '0';
  const post = wantPost ? attachPost(renderer, scene, camera, { heavy: !COARSE }) : null;
  const labelCtx = labels.getContext('2d');
  const labelPoint = new THREE.Vector3();
  const labelView = new THREE.Vector3();
  const dummy = new THREE.Object3D();
  let yaw = 0;
  let yawReady = false;
  let camY = 0.02;
  let camZ = 0.12;
  let camPitch = -0.2;
  let shake = 0;
  let width = 0;
  let height = 0;

  function place(mesh, x, y, z, scale) {
    if (mesh.count >= mesh.instanceMatrix.count) return;
    dummy.position.set(x, y, z);
    dummy.scale.setScalar(scale);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    mesh.setMatrixAt(mesh.count++, dummy.matrix);
  }

  function burst(cells, colorIndex) {
    for (const [x, y] of cells.slice(0, 14)) {
      const mesh = debrisPool.find((item) => !item.visible);
      if (!mesh) break;
      mesh.material = debrisMats[colorIndex % debrisMats.length];
      mesh.visible = true;
      bits.push({
        mesh,
        gx: x + (Math.random() - 0.5) * 0.3,
        gy: y + (Math.random() - 0.5) * 0.3,
        z: 0.45,
        vgx: (Math.random() - 0.5) * 5,
        vgy: (Math.random() - 0.5) * 5,
        vz: 2.2 + Math.random() * 3,
        life: 0.85,
      });
    }
  }

  function resize() {
    const nextWidth = canvas.clientWidth || 1;
    const nextHeight = canvas.clientHeight || 1;
    if (nextWidth === width && nextHeight === height) return;
    width = nextWidth;
    height = nextHeight;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    const ratio = renderer.getPixelRatio();
    labels.width = Math.floor(width * ratio);
    labels.height = Math.floor(height * ratio);
  }

  function update({ prev, cur, alpha, dt, now, id, predictedAim }) {
    resize();
    if (!cur) return;
    const blend = prev ? alpha : 1;
    const me = cur.snakes.find((s) => s.id === id && s.alive && s.b.length);
    const focus = me
      || cur.snakes.find((s) => s.id === cur.crown && s.alive && s.b.length)
      || cur.snakes.find((s) => s.alive && s.b.length);
    const fps = !!me;
    const prevFocus = focus && prev?.snakes.find((s) => s.id === focus.id);
    const head = focus ? segment(focus, prevFocus, 0, blend) : null;

    if (prev) {
      for (const old of prev.snakes) {
        const nowSnake = cur.snakes.find((s) => s.id === old.id);
        if (old.alive && nowSnake && !nowSnake.alive) {
          burst(old.b, old.c);
          if (old.id === id) shake = 0.45;
        }
      }
    }

    const hx = head?.[0] ?? 0;
    const hy = head?.[1] ?? 0;
    const aim = fps && predictedAim != null ? predictedAim : (focus?.aim ?? focus?.d ?? 0);
    const targetYaw = YAW[aim] ?? 0;
    const jumped = head && yawReady && Math.hypot(wrapDelta(hx, update.lastX ?? hx), wrapDelta(hy, update.lastY ?? hy)) > 4;
    yaw = !yawReady || jumped ? targetYaw : dampAngle(yaw, targetYaw, fps ? 7.5 : 4, dt);
    yawReady = !!head;
    update.lastX = hx;
    update.lastY = hy;

    const goal = fps
      ? { y: 0.03, z: 0.1, pitch: -0.2 }
      : { y: 5.4, z: 8.4, pitch: -0.5 };
    camY = damp(camY, goal.y, 4, dt);
    camZ = damp(camZ, goal.z, 4, dt);
    camPitch = damp(camPitch, goal.pitch, 4, dt);
    const bob = fps ? Math.sin(now / (me?.fast > 0 ? 70 : 150)) * 0.028 : 0;
    shake = Math.max(0, shake - dt * 2.4);
    rig.position.set((Math.random() - 0.5) * shake, 0.9 + bob + (Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    rig.rotation.y = yaw;
    camera.position.set(0, camY, camZ);
    camera.rotation.x = camPitch;
    camera.rotation.y = 0;
    camera.rotation.z = 0;
    const wantFov = fps && me?.fast > 0 ? 90 : 76;
    if (Math.abs(camera.fov - wantFov) > 0.05) {
      camera.fov = damp(camera.fov, wantFov, 3.5, dt);
      camera.updateProjectionMatrix();
    }
    rig.updateMatrixWorld(true);

    snout.visible = fps;
    if (me) {
      snoutMat.color.set(COLORS[me.c % COLORS.length]);
      snoutMat.emissive.set(COLORS[me.c % COLORS.length]);
    }
    tongue.scale.z = 0.35 + Math.max(0, Math.sin(now / 160)) * 1.1;
    boost.intensity = fps && me?.fast > 0 ? 7 : 0;

    let tile = 0;
    const originX = Math.round(hx);
    const originY = Math.round(hy);
    for (let dz = -SPAN; dz <= SPAN; dz++) {
      for (let dx = -SPAN; dx <= SPAN; dx++) {
        const gx = mod(originX + dx);
        const gy = mod(originY + dz);
        const wx = wrapDelta(gx, hx) * CELL;
        const wz = wrapDelta(gy, hy) * CELL;
        const raised = hash(gx, gy) % 11 === 0 ? 1.7 : 1;
        dummy.position.set(wx, raised > 1 ? 0.06 : 0.02, wz);
        dummy.scale.set(1, raised, 1);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        tiles.setMatrixAt(tile, dummy.matrix);
        tint.copy(stoneColors[hash(gx, gy) % stoneColors.length]);
        if (gx % 5 === 0 || gy % 5 === 0) tint.lerp(inlay, 0.45);
        tiles.setColorAt(tile, tint);
        tile++;
      }
    }
    tiles.count = tile;
    tiles.instanceMatrix.needsUpdate = true;
    if (tiles.instanceColor) tiles.instanceColor.needsUpdate = true;

    for (const mesh of [...bodies, ghosts, eyes, pupils]) mesh.count = 0;
    const drawn = [];
    for (const snake of cur.snakes) {
      if (!snake.alive || !snake.b.length) continue;
      const previous = prev?.snakes.find((s) => s.id === snake.id && s.alive);
      const points = [];
      for (let i = 0; i < snake.b.length; i++) {
        const cell = segment(snake, previous, i, blend);
        if (!cell) continue;
        const x = wrapDelta(cell[0], hx) * CELL;
        const z = wrapDelta(cell[1], hy) * CELL;
        if (x * x + z * z > (SPAN * CELL) ** 2) continue;
        points.push([x, z]);
      }
      const ownHead = fps && snake.id === id;
      const faded = snake.ghost > 0 && (snake.ghost > 8 || Math.floor(now / 120) % 2 === 0);
      const mesh = faded ? ghosts : bodies[snake.c % bodies.length];
      points.forEach(([x, z], i) => {
        if (ownHead && i === 0) {
          const neck = points[1];
          if (neck) place(mesh, (x + neck[0]) / 2, 0.28, (z + neck[1]) / 2, 0.72);
          return;
        }
        const taper = i === 0 ? 1.22 : Math.max(0.62, 1.05 - i * 0.012);
        const y = 0.34 * taper + (i === 0 ? 0.08 : 0);
        place(mesh, x, y, z, taper);
        if (faded) ghosts.setColorAt(ghosts.count - 1, ghostTint[snake.c % ghostTint.length]);
        const next = points[i + 1];
        if (next && Math.hypot(next[0] - x, next[1] - z) < CELL * 1.4) {
          place(mesh, (x + next[0]) / 2, y * 0.92, (z + next[1]) / 2, taper * 0.92);
          if (faded) ghosts.setColorAt(ghosts.count - 1, ghostTint[snake.c % ghostTint.length]);
        }
      });
      if (points.length && !(ownHead && fps)) {
        const [x, z] = points[0];
        const [fx, fz] = DIRS[snake.d] ?? [0, -1];
        for (const side of [-1, 1]) {
          const ex = x + fx * 0.28 - fz * 0.16 * side;
          const ez = z + fz * 0.28 + fx * 0.16 * side;
          place(eyes, ex, 0.62, ez, 1);
          place(pupils, ex + fx * 0.07, 0.66, ez + fz * 0.07, 1);
        }
      }
      if (points.length) drawn.push({ snake, x: points[0][0], z: points[0][1] });
    }
    headShadows.forEach((mesh, index) => {
      const item = drawn[index];
      mesh.visible = !!item;
      if (item) mesh.position.set(item.x, 0.45, item.z);
    });
    for (const mesh of [...bodies, ghosts, eyes, pupils]) mesh.instanceMatrix.needsUpdate = true;
    if (ghosts.instanceColor) ghosts.instanceColor.needsUpdate = true;

    const pools = { 1: donuts, 2: chillies, 3: spectres, 0: snacks };
    const used = { 0: 0, 1: 0, 2: 0, 3: 0 };
    for (const pool of Object.values(pools)) for (const item of pool) item.visible = false;
    for (const [x, y, kind] of cur.food) {
      const key = kind || 0;
      const pool = pools[key] ?? snacks;
      const slot = key in pools ? key : 0;
      const mesh = pool[used[slot]++];
      if (!mesh) continue;
      const wx = wrapDelta(x, hx) * CELL;
      const wz = wrapDelta(y, hy) * CELL;
      if (wx * wx + wz * wz > (SPAN * CELL) ** 2) continue;
      mesh.visible = true;
      mesh.position.set(wx, 0.48 + Math.sin(now / 280 + x * 2) * 0.08, wz);
      mesh.rotation.y += dt * (key === 1 ? 0.9 : 0.45);
      if (key === 2) mesh.rotation.z = Math.sin(now / 380 + y) * 0.12;
    }

    for (const pillar of pillars) {
      const [x, y] = pillar.userData.cell;
      const wx = wrapDelta(x + 0.42, hx) * CELL;
      const wz = wrapDelta(y + 0.42, hy) * CELL;
      pillar.visible = wx * wx + wz * wz < (SPAN * CELL) ** 2;
      pillar.position.set(wx, 0, wz);
    }
    braziers.forEach((brazier, index) => {
      const [x, y] = brazier.userData.cell;
      const wx = wrapDelta(x, hx) * CELL;
      const wz = wrapDelta(y, hy) * CELL;
      brazier.visible = wx * wx + wz * wz < (SPAN * CELL) ** 2;
      brazier.position.set(wx, 0, wz);
      if (brazier.userData.light) brazier.userData.light.intensity = 16 + Math.sin(now / 90 + index) * 5;
    });

    const leader = drawn.find((item) => item.snake.id === cur.crown);
    crown.visible = !!leader;
    if (leader) {
      crown.position.set(leader.x, 1.45 + Math.sin(now / 200) * 0.06, leader.z);
      crown.rotation.y += dt * 1.4;
    }

    for (let i = bits.length - 1; i >= 0; i--) {
      const bit = bits[i];
      bit.life -= dt;
      bit.gx += bit.vgx * dt;
      bit.gy += bit.vgy * dt;
      bit.vz -= 9 * dt;
      bit.z += bit.vz * dt;
      if (bit.life <= 0 || bit.z < 0) {
        bit.mesh.visible = false;
        bits.splice(i, 1);
        continue;
      }
      bit.mesh.position.set(wrapDelta(bit.gx, hx) * CELL, bit.z, wrapDelta(bit.gy, hy) * CELL);
      bit.mesh.rotation.x += dt * 4;
      bit.mesh.rotation.y += dt * 3;
      bit.mesh.scale.setScalar(Math.max(0.2, bit.life));
    }

    const ratio = renderer.getPixelRatio();
    labelCtx.setTransform(1, 0, 0, 1, 0, 0);
    labelCtx.clearRect(0, 0, labels.width, labels.height);
    labelCtx.setTransform(ratio, 0, 0, ratio, 0, 0);
    labelCtx.font = '700 13px system-ui';
    labelCtx.textAlign = 'center';
    for (const item of drawn) {
      if (fps && item.snake.id === id) continue;
      const dist2 = item.x * item.x + item.z * item.z;
      if (dist2 > (10 * CELL) ** 2) continue;
      labelView.set(item.x, 1.35, item.z).applyMatrix4(camera.matrixWorldInverse);
      if (labelView.z > -0.3) continue;
      labelPoint.copy(labelView).applyMatrix4(camera.projectionMatrix);
      if (labelPoint.z < -1 || labelPoint.z > 1 || Math.abs(labelPoint.x) > 1 || Math.abs(labelPoint.y) > 1) continue;
      const lx = (labelPoint.x * 0.5 + 0.5) * width;
      const ly = (-labelPoint.y * 0.5 + 0.5) * height;
      labelCtx.fillStyle = 'rgba(5, 8, 16, 0.55)';
      const text = `${item.snake.name}${item.snake.fast > 0 ? ' 🌶' : ''}${item.snake.ghost > 0 ? ' 👻' : ''}`;
      const metrics = labelCtx.measureText(text);
      labelCtx.fillRect(lx - metrics.width / 2 - 6, ly - 14, metrics.width + 12, 18);
      labelCtx.fillStyle = COLORS[item.snake.c % COLORS.length];
      labelCtx.fillText(text, lx, ly);
    }

    if (usePost && post) post.render();
    else renderer.render(scene, camera);
  }

  let usePost = post && params.get('fx') !== '0';

  async function warmup() {
    resize();
    const hidden = [];
    const show = (object) => {
      hidden.push([object, object.visible]);
      object.visible = true;
    };
    rig.position.set(0, 1.4, 0);
    rig.rotation.set(0, 0, 0);
    camera.position.set(0, 0.4, 6);
    camera.rotation.set(-0.15, 0, 0);
    camera.fov = 76;
    camera.updateProjectionMatrix();
    rig.updateMatrixWorld(true);
    dummy.position.set(0, 0.4, 0);
    dummy.scale.set(1, 1, 1);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    tiles.setMatrixAt(0, dummy.matrix);
    tiles.count = 1;
    bodies.forEach((mesh, index) => {
      dummy.position.set((index - 3.5) * 0.9, 0.5, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(0, dummy.matrix);
      mesh.count = 1;
    });
    dummy.position.set(0, 0.8, 1);
    dummy.updateMatrix();
    ghosts.setMatrixAt(0, dummy.matrix);
    ghosts.count = 1;
    eyes.setMatrixAt(0, dummy.matrix);
    eyes.count = 1;
    pupils.setMatrixAt(0, dummy.matrix);
    pupils.count = 1;
    [donuts[0], chillies[0], spectres[0], snacks[0], crown, debrisPool[0], pillars[0], braziers[0]].forEach((object, index) => {
      if (!object) return;
      object.position.set((index - 3) * 0.8, 0.6, -1);
      show(object);
    });
    boost.intensity = 4;
    try {
      if (renderer.compileAsync) await renderer.compileAsync(scene, camera);
    } catch (error) {
      console.warn('Shader warmup skipped', error);
    }
    for (let i = 0; i < 3; i++) {
      if (usePost && post) post.render();
      else renderer.render(scene, camera);
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    boost.intensity = 0;
    for (const mesh of [...bodies, ghosts, eyes, pupils]) mesh.count = 0;
    tiles.count = 0;
    for (const [object, visible] of hidden) object.visible = visible;
    if (document.fonts?.ready) await document.fonts.ready;
    try { await document.fonts?.load?.('700 16px system-ui'); } catch { /* optional */ }
  }

  return {
    update,
    setLoop: (callback) => renderer.setAnimationLoop(callback),
    warmup,
    mobile: COARSE,
    setQuality(level) {
      if (level === 'low') {
        usePost = false;
        renderer.setPixelRatio(1);
        this.gi = ibl ? 'IBL' : 'lights';
      }
    },
    backend: renderer.backend?.isWebGPUBackend ? 'WebGPU' : 'WebGL',
    gi: post?.gi ?? (ibl ? 'IBL' : 'lights'),
    ibl,
  };
}
