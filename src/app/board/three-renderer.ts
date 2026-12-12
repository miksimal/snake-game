// three.js view of the game state. Reads state, never changes it.
import * as THREE from 'three';
import {
  CHILLI,
  DIRS,
  DONUT,
  GHOST,
  SIZE,
  TICK_MS,
  type Cell,
  type GameState,
  type TreatKind,
} from '../core/game';
import { COLORS } from '../core/colors';
import { emoji } from './emoji';
import { createParty } from './party';
const MAX_SEGMENTS = 500;

export interface GameRenderer {
  update(state: GameState): void;
  destroy(): void;
}

interface Spark {
  mesh: THREE.Mesh;
  v: THREE.Vector3;
  life: number;
}

export function createRenderer(
  canvas: HTMLCanvasElement,
  labels: HTMLCanvasElement,
  myId: string,
): GameRenderer {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0b1020');

  // Tilted camera, pulled back until the whole board fits.
  const camera = new THREE.PerspectiveCamera(36, 1, 1, 200);
  const half = SIZE / 2;
  const corners: [number, number][] = [
    [-half, -half],
    [half, -half],
    [-half, half],
    [half, half],
  ];
  for (let dist = 30; dist < 120; dist += 0.5) {
    camera.position.set(0, dist * 0.9, dist * 0.44);
    camera.lookAt(0, 0, 1);
    camera.updateMatrixWorld();
    const fits = corners.every(([x, z]) => {
      const p = new THREE.Vector3(x, 0.5, z).project(camera);
      return Math.abs(p.x) < 0.98 && Math.abs(p.y) < 0.98;
    });
    if (fits) break;
  }
  const home = camera.position.clone();

  scene.add(new THREE.HemisphereLight('#cbd5ff', '#10131f', 1.4));
  const sun = new THREE.DirectionalLight('#ffffff', 1.6);
  sun.position.set(-10, 25, 12);
  scene.add(sun);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(SIZE, SIZE),
    new THREE.MeshStandardMaterial({ color: '#131c33' }),
  );
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  const grid = new THREE.GridHelper(SIZE, SIZE, '#26335c', '#1d2745');
  grid.position.y = 0.01;
  scene.add(grid);
  const edge = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(SIZE, 0.6, SIZE)),
    new THREE.LineBasicMaterial({ color: '#4ade80' }),
  );
  edge.position.y = 0.3;
  scene.add(edge);

  function pool(geometry: THREE.BufferGeometry, material: THREE.Material, count: number) {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.frustumCulled = false;
    mesh.count = 0;
    scene.add(mesh);
    return mesh;
  }
  const glow = (color: string, strength: number) =>
    new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: strength,
      roughness: 0.35,
    });

  const sphere = new THREE.SphereGeometry(0.5, 16, 12);
  const bodies = COLORS.map((c) => pool(sphere, glow(c, 0.35), MAX_SEGMENTS));
  const eyes = pool(sphere, new THREE.MeshBasicMaterial({ color: '#ffffff' }), 40);
  const pupils = pool(sphere, new THREE.MeshBasicMaterial({ color: '#05070f' }), 40);
  const snacks = Array.from({ length: 60 }, () => {
    const sprite = new THREE.Sprite();
    scene.add(sprite);
    return sprite;
  });
  const spooky = pool(
    sphere,
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      emissive: '#a5b4fc',
      emissiveIntensity: 0.5,
      transparent: true,
      opacity: 0.4,
    }),
    MAX_SEGMENTS,
  );
  const SNACKS = ['🍕', '🍓', '🌮', '🍎', '🥨'];
  const TREATS: Partial<Record<TreatKind, [string, string]>> = {
    [DONUT]: ['🍩', '#ffd23f'],
    [CHILLI]: ['🌶️', '#ff5a36'],
    [GHOST]: ['👻', '#a5b4fc'],
  };
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.85, 1.1, 32),
    new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8 }),
  );
  ring.rotation.x = -Math.PI / 2;
  scene.add(ring);

  const dummy = new THREE.Object3D();
  function place(
    mesh: THREE.InstancedMesh,
    x: number,
    y: number,
    z: number,
    scale: number,
    spin = 0,
  ) {
    if (mesh.count >= mesh.instanceMatrix.count) return;
    dummy.position.set(x, y, z);
    dummy.scale.setScalar(scale);
    dummy.rotation.set(0, spin, 0);
    dummy.updateMatrix();
    mesh.setMatrixAt(mesh.count++, dummy.matrix);
  }

  const party = createParty(scene);
  const look = new THREE.Vector3(0, 0, 1);
  const partyEye = new THREE.Vector3(0, 17, 33);
  const partyLook = new THREE.Vector3(0, 5, 0);
  let zoom = 0;
  let nextFirework = 0;

  let prev: GameState | null = null;
  let cur: GameState | null = null;
  let curAt = 0;
  let shake = 0;
  let sparks: Spark[] = [];
  const sparkGeometry = new THREE.BoxGeometry(0.3, 0.3, 0.3);
  const world = (v: number) => v - half + 0.5;

  const sparkMaterials = new Map<string, THREE.MeshBasicMaterial>();
  function burst(cells: Cell[], color: string, height = 0.5) {
    if (!sparkMaterials.has(color))
      sparkMaterials.set(color, new THREE.MeshBasicMaterial({ color }));
    const material = sparkMaterials.get(color)!;
    for (const [x, y] of cells.slice(0, 30)) {
      for (let i = 0; i < 4; i++) {
        const mesh = new THREE.Mesh(sparkGeometry, material);
        mesh.position.set(world(x), height, world(y));
        scene.add(mesh);
        const v = new THREE.Vector3(
          Math.random() - 0.5,
          Math.random() * 0.8 + 0.2,
          Math.random() - 0.5,
        ).multiplyScalar(9);
        sparks.push({ mesh, v, life: 0.7 + Math.random() * 0.4 });
      }
    }
  }

  function update(state: GameState) {
    prev = cur;
    cur = state;
    curAt = performance.now();
    for (const e of state.events) {
      const old = prev?.snakes.find((s) => s.id === e.id);
      if (old) burst(old.b, COLORS[old.c % 8]);
      if (e.id === myId) shake = 0.8;
    }
  }

  const labelContext = labels.getContext('2d');
  if (!labelContext) throw new Error('2D canvas is unavailable');
  const ctx: CanvasRenderingContext2D = labelContext;
  let width = 0;
  let last = performance.now();
  let raf = 0;
  let destroyed = false;

  function frame(now: number) {
    if (destroyed) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (canvas.clientWidth !== width) {
      width = canvas.clientWidth;
      renderer.setSize(width, width, false);
      labels.width = labels.height = width * devicePixelRatio;
    }
    ctx.clearRect(0, 0, labels.width, labels.height);

    shake = Math.max(0, shake - dt * 2);
    const winner = cur?.phase === 'over' ? cur.winner : null;
    zoom += ((winner ? 1 : 0) - zoom) * Math.min(1, dt * 4);
    camera.position.lerpVectors(home, partyEye, zoom);
    camera.lookAt(look.set(0, 0, 1).lerp(partyLook, zoom));
    camera.updateMatrixWorld();
    camera.position.x += (Math.random() - 0.5) * shake;
    camera.position.z += (Math.random() - 0.5) * shake;

    sparks = sparks.filter((p) => {
      p.life -= dt;
      p.v.y -= 20 * dt;
      p.mesh.position.addScaledVector(p.v, dt);
      p.mesh.scale.setScalar(Math.max(0, p.life));
      if (p.life > 0) return true;
      scene.remove(p.mesh);
      return false;
    });

    for (const mesh of [...bodies, eyes, pupils, spooky]) mesh.count = 0;
    ring.visible = false;
    for (const sprite of snacks) sprite.visible = false;

    if (winner) {
      party.frame(dt, place, bodies[winner.c % 8], eyes, pupils, (cur?.round ?? 0) % 3);
      if (now > nextFirework) {
        nextFirework = now + 350;
        const cell: Cell = [4 + Math.random() * 22, 3 + Math.random() * 14];
        burst([cell, cell, cell], COLORS[Math.floor(Math.random() * 8)], 7 + Math.random() * 6);
      }
    } else if (cur) {
      party.hide();
      cur.food.slice(0, snacks.length).forEach(([x, y, kind], i) => {
        const sprite = snacks[i];
        const [char, halo] = (kind && TREATS[kind]) || [
          SNACKS[(x * 7 + y) % SNACKS.length],
          undefined,
        ];
        sprite.material = emoji(char, halo);
        sprite.position.set(world(x), 0.8 + 0.15 * Math.sin(now / 250 + x), world(y));
        sprite.scale.setScalar(kind ? 2.6 + 0.25 * Math.sin(now / 150) : 1.35);
        sprite.visible = true;
      });

      // Interpolate between the last two ticks so movement looks smooth.
      const t = Math.min(1, (now - curAt) / TICK_MS);
      const lerp = (a: number, b: number) => (Math.abs(a - b) > 2.5 ? b : a + (b - a) * t);

      for (const s of cur.snakes) {
        if (!s.alive) continue;
        const old = prev?.snakes.find((o) => o.id === s.id && o.alive);
        const pts = s.b.map(([x, y], i): [number, number] => {
          const from = old?.b[i] ?? old?.b[old.b.length - 1] ?? [x, y];
          return [world(lerp(from[0], x)), world(lerp(from[1], y))];
        });
        // A ghost flickers back to solid just before the effect wears off.
        const faded = s.ghost > 0 && (s.ghost > 12 || Math.floor(now / 120) % 2);
        const mesh = faded ? spooky : bodies[s.c % 8];
        pts.forEach(([x, z], i) => {
          const taper = i === 0 ? 1.25 : Math.max(0.7, 1.05 - i * 0.012);
          place(mesh, x, 0.5, z, taper);
          const n = pts[i + 1];
          if (n && Math.abs(n[0] - x) <= 1.5 && Math.abs(n[1] - z) <= 1.5) {
            place(mesh, (x + n[0]) / 2, 0.5, (z + n[1]) / 2, taper * 0.95);
          }
        });
        const [hx, hz] = pts[0];
        const [dx, dz] = DIRS[s.d];
        for (const side of [-1, 1]) {
          const ex = hx + dx * 0.3 - dz * 0.27 * side;
          const ez = hz + dz * 0.3 + dx * 0.27 * side;
          place(eyes, ex, 0.95, ez, 0.36);
          place(pupils, ex + dx * 0.1, 1.07, ez + dz * 0.1, 0.18);
        }
        const mine = s.id === myId;
        if (mine) {
          ring.visible = true;
          ring.position.set(hx, 0.05, hz);
          ring.scale.setScalar(1 + 0.15 * Math.sin(now / 150));
        }
        const p = new THREE.Vector3(hx, 1.8, hz).project(camera);
        ctx.font = `700 ${(mine ? 13 : 11) * devicePixelRatio}px system-ui`;
        ctx.textAlign = 'center';
        ctx.fillStyle = mine ? '#ffffff' : '#cbd5e1';
        const lx = ((p.x + 1) / 2) * labels.width;
        const ly = ((1 - p.y) / 2) * labels.height;
        const effects = `${s.fast > 0 ? ' 🌶️' : ''}${s.ghost > 0 ? ' 👻' : ''}`;
        ctx.fillText(`${mine ? 'YOU' : s.name}${effects}`, lx, ly);
        if (cur.crown === s.id) {
          ctx.font = `${17 * devicePixelRatio}px system-ui`;
          ctx.fillText('👑', lx, ly - 14 * devicePixelRatio);
        }
      }
    }

    for (const mesh of [...bodies, eyes, pupils, spooky]) mesh.instanceMatrix.needsUpdate = true;
    renderer.render(scene, camera);
  }
  raf = requestAnimationFrame(frame);

  return {
    update,
    destroy() {
      destroyed = true;
      cancelAnimationFrame(raf);
      renderer.dispose();
    },
  };
}
