// The winner moment: a giant dancing snake, a falling crown, confetti and fireworks.
import * as THREE from 'three';
import { emoji } from './emoji';

const CONFETTI = 260;
type Place = (
  mesh: THREE.InstancedMesh,
  x: number,
  y: number,
  z: number,
  scale: number,
  spin?: number,
) => void;

function makeCrown() {
  const gold = new THREE.MeshStandardMaterial({
    color: '#ffd23f',
    emissive: '#b7791f',
    emissiveIntensity: 0.6,
    metalness: 0.4,
    roughness: 0.3,
    side: THREE.DoubleSide,
  });
  const gem = new THREE.MeshStandardMaterial({
    color: '#fb7185',
    emissive: '#fb7185',
    emissiveIntensity: 0.8,
  });
  const crown = new THREE.Group();
  crown.add(new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.3, 0.9, 32, 1, true), gold));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.4, 1.2, 12), gold);
    spike.position.set(Math.cos(a) * 1.4, 1, Math.sin(a) * 1.4);
    const jewel = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), gem);
    jewel.position.set(Math.cos(a) * 1.45, 1.7, Math.sin(a) * 1.45);
    crown.add(spike, jewel);
  }
  return crown;
}

function makeRocket() {
  const paint = (color: string, glow = 0.25) =>
    new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: glow });
  const rocket = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2, 5, 32), paint('#e2e8f0'));
  hull.position.y = 2.5;
  rocket.add(hull);
  for (let i = 0; i < 4; i++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.3, 2.4, 1.8), paint('#fb7185'));
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    fin.position.set(Math.sin(a) * 2.4, 1, Math.cos(a) * 2.4);
    fin.rotation.y = a;
    rocket.add(fin);
  }
  const flame = new THREE.Mesh(new THREE.ConeGeometry(1.4, 4, 24), paint('#fb923c', 1.2));
  flame.rotation.x = Math.PI;
  flame.position.y = -2;
  rocket.add(flame);
  rocket.userData['flame'] = flame;
  return rocket;
}

function makeDisco() {
  const ball = new THREE.Mesh(
    new THREE.IcosahedronGeometry(2, 2),
    new THREE.MeshStandardMaterial({
      color: '#e2e8f0',
      emissive: '#64748b',
      metalness: 0.8,
      roughness: 0.15,
      flatShading: true,
    }),
  );
  const lights = ['#f472b6', '#38bdf8', '#facc15'].map(
    (color) => new THREE.PointLight(color, 300, 40),
  );
  return { ball, lights };
}

function makeShades() {
  const black = new THREE.MeshStandardMaterial({
    color: '#05070f',
    roughness: 0.15,
    metalness: 0.6,
  });
  const shades = new THREE.Group();
  for (const x of [-0.85, 0, 0.85]) {
    const part = new THREE.Mesh(new THREE.BoxGeometry(x ? 1.3 : 0.6, x ? 0.8 : 0.15, 0.2), black);
    part.position.x = x;
    shades.add(part);
  }
  return shades;
}

interface ConfettiBit {
  x: number;
  y: number;
  z: number;
  fall: number;
  spin: number;
}

export function createParty(scene: THREE.Scene) {
  const rocket = makeRocket();
  const disco = makeDisco();
  const shades = makeShades();
  const food = Array.from({ length: 40 }, (_, i) => {
    const sprite = new THREE.Sprite(emoji(['🌮', '🍕', '🍩', '🥨'][i % 4]));
    sprite.scale.setScalar(1.8);
    return sprite;
  });
  const extras: THREE.Object3D[] = [rocket, shades, disco.ball, ...disco.lights, ...food];
  scene.add(...extras);
  const crown = makeCrown();
  const tongue = new THREE.Mesh(
    new THREE.BoxGeometry(0.35, 0.12, 1.6),
    new THREE.MeshBasicMaterial({ color: '#f43f5e' }),
  );
  const confetti = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.45, 0.7),
    new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
    CONFETTI,
  );
  confetti.frustumCulled = false;
  const hues = ['#facc15', '#fb7185', '#38bdf8', '#4ade80', '#c084fc', '#ffffff'].map(
    (c) => new THREE.Color(c),
  );
  const bits: ConfettiBit[] = Array.from({ length: CONFETTI }, (_, i) => {
    confetti.setColorAt(i, hues[i % hues.length]);
    return { x: 0, y: 0, z: 0, fall: 0, spin: 0 };
  });
  scene.add(crown, tongue, confetti);
  const dummy = new THREE.Object3D();
  const reset = (b: ConfettiBit, height: number) =>
    Object.assign(b, {
      x: (Math.random() - 0.5) * 24,
      y: height,
      z: (Math.random() - 0.5) * 18,
      fall: 3 + Math.random() * 4,
      spin: Math.random() * 6,
    });

  let age = 0;
  let on = false;
  const hide = () => {
    on = false;
    for (const o of [crown, tongue, confetti, ...extras]) o.visible = false;
  };
  hide();

  // Each show places the winner's snake and returns where its head is.
  function dance(place: Place, body: THREE.InstancedMesh): [number, number] {
    const sway = Math.sin(age * 5) * 1.3;
    const headY = 7 + Math.abs(Math.sin(age * 5)) * 0.7;
    for (let i = 1; i < 44; i++) {
      const a = i * 0.34 + age * 2.2;
      const r = Math.min(i * 0.45, 4.6);
      const y = Math.max(1, headY - i * 0.27) + Math.sin(age * 8 - i * 0.6) * 0.3;
      const blend = Math.max(0, 1 - i / 8);
      place(
        body,
        Math.cos(a) * r + sway * blend,
        y,
        Math.sin(a) * r,
        Math.max(1.1, 2.4 - i * 0.03),
      );
    }
    return [sway, headY];
  }

  // The winner blasts off, coiled round a rocket.
  function liftoff(place: Place, body: THREE.InstancedMesh): [number, number] {
    const climb = Math.min(3, Math.max(0, age - 1) ** 2 * 0.8);
    const rumble = Math.sin(age * 60) * (age < 1.4 ? 0.2 : 0.05);
    rocket.visible = true;
    rocket.position.set(rumble, 0.8 + climb, 0);
    rocket.scale.setScalar(0.75);
    (rocket.userData['flame'] as THREE.Mesh).scale.set(
      1,
      0.4 + Math.random() * 0.4 + Math.min(1, age) * 0.5,
      1,
    );
    for (let i = 0; i < 40; i++) {
      const a = i * 0.45 + age * 3;
      place(body, rumble + Math.cos(a) * 1.9, climb + 4.2 - i * 0.09, Math.sin(a) * 1.9, 1.1);
    }
    return [rumble, climb + 5.4];
  }

  // Sunglasses, disco ball and a rain of snacks.
  function discoDance(place: Place, body: THREE.InstancedMesh): [number, number] {
    const headY = 5 + Math.abs(Math.sin(age * 6)) * 1.4;
    const headX = Math.sin(age * 3) * 2;
    for (let i = 1; i < 36; i++) {
      const x = headX + Math.sin(i * 0.35 - age * 6) * Math.min(i * 0.4, 6);
      place(body, x, Math.max(1, headY - i * 0.22), -i * 0.2, 2.2 - i * 0.03);
    }
    disco.ball.visible = true;
    disco.ball.position.set(-7, 10, -3);
    disco.ball.rotation.y = age * 2;
    disco.lights.forEach((light, i) => {
      light.visible = true;
      const a = age * 3 + (i / 3) * Math.PI * 2;
      light.position.set(Math.cos(a) * 9, 8, Math.sin(a) * 9);
    });
    food.forEach((sprite, i) => {
      sprite.visible = true;
      sprite.position.set(
        ((i * 7.3) % 24) - 12,
        18 - ((age * (4 + (i % 4)) + i * 1.9) % 18),
        ((i * 3.7) % 14) - 7,
      );
    });
    shades.visible = true;
    shades.position.set(headX, headY + 0.7, 2.25);
    return [headX, headY];
  }

  function frame(
    dt: number,
    place: Place,
    body: THREE.InstancedMesh,
    eyes: THREE.InstancedMesh,
    pupils: THREE.InstancedMesh,
    show: number,
  ) {
    if (!on) {
      on = true;
      age = 0;
      bits.forEach((b) => reset(b, 8 + Math.random() * 20));
      crown.visible = tongue.visible = confetti.visible = true;
    }
    age += dt;
    const [sway, headY] = [dance, liftoff, discoDance][show](place, body);
    const grow = Math.min(1, age / 0.5);

    place(body, sway, headY, 0, grow * 3.8);
    for (const side of [-1, 1]) {
      place(eyes, sway + side * 0.75, headY + 0.7, 1.55, grow * 1.1);
      place(pupils, sway + side * 0.75, headY + 0.72, 2.1, grow * 0.5);
    }
    tongue.position.set(sway, headY - 0.6, 2.2 + Math.max(0, Math.sin(age * 14)) * 0.7);

    const t = Math.min(1, Math.max(0, (age - 0.6) / 0.8));
    const bounce = t < 0.75 ? 1 - (t / 0.75) ** 2 : Math.sin(((t - 0.75) / 0.25) * Math.PI) * 0.08;
    crown.position.set(sway, headY + 2 + bounce * 14, 0);
    crown.rotation.set(0, age * 2, Math.sin(age * 5) * 0.12);

    bits.forEach((b, i) => {
      b.y -= b.fall * dt;
      if (b.y < 0) reset(b, 18 + Math.random() * 6);
      dummy.position.set(b.x + Math.sin(age * 3 + b.spin), b.y, b.z);
      dummy.rotation.set(age * b.spin, age * 2, b.spin);
      dummy.updateMatrix();
      confetti.setMatrixAt(i, dummy.matrix);
    });
    confetti.instanceMatrix.needsUpdate = true;
  }

  return { frame, hide };
}
