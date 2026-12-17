import * as THREE from 'three/webgpu';

const gold = new THREE.MeshPhysicalMaterial({
  color: '#ffc14a',
  metalness: 1,
  roughness: 0.2,
  emissive: '#8a4b00',
  emissiveIntensity: 0.62,
  clearcoat: 1,
  clearcoatRoughness: 0.16,
  envMapIntensity: 1.35,
});
const icing = new THREE.MeshPhysicalMaterial({
  color: '#fff4e4',
  metalness: 0.02,
  roughness: 0.28,
  clearcoat: 0.9,
  clearcoatRoughness: 0.12,
  emissive: '#ffe9c2',
  emissiveIntensity: 0.22,
});
const chilliMat = new THREE.MeshPhysicalMaterial({
  color: '#e11d1d',
  roughness: 0.28,
  metalness: 0.06,
  clearcoat: 0.75,
  clearcoatRoughness: 0.22,
  emissive: '#ff2a00',
  emissiveIntensity: 0.7,
});
const stemMat = new THREE.MeshStandardMaterial({
  color: '#3c8f30',
  roughness: 0.55,
  emissive: '#14300f',
  emissiveIntensity: 0.25,
});
const ghostMat = new THREE.MeshPhysicalMaterial({
  color: '#e7ecff',
  emissive: '#9aa6ff',
  emissiveIntensity: 0.9,
  transparent: true,
  opacity: 0.62,
  roughness: 0.12,
  metalness: 0.05,
  depthWrite: false,
});
const stone = new THREE.MeshStandardMaterial({ color: '#8d857b', roughness: 0.86, metalness: 0.04 });
const flame = new THREE.MeshStandardMaterial({
  color: '#ff7a18',
  emissive: '#ff5a00',
  emissiveIntensity: 2.4,
  roughness: 0.4,
});
const flameCore = new THREE.MeshBasicMaterial({ color: '#fff1c2' });
const sprinkleColors = ['#fb7185', '#38bdf8', '#f8fafc', '#4ade80', '#c084fc', '#facc15'];
const sprinkleMats = sprinkleColors.map((color) => new THREE.MeshStandardMaterial({
  color,
  roughness: 0.32,
  metalness: 0.04,
  emissive: color,
  emissiveIntensity: 0.4,
}));

const torus = new THREE.TorusGeometry(0.36, 0.15, 18, 40);
const icingGeo = new THREE.TorusGeometry(0.36, 0.072, 12, 32, Math.PI * 1.45);
const dripGeo = new THREE.SphereGeometry(0.05, 8, 6);
const sprinkleGeo = new THREE.CapsuleGeometry(0.018, 0.075, 2, 6);
const leafGeo = new THREE.SphereGeometry(0.08, 8, 6);
const ghostBody = new THREE.IcosahedronGeometry(0.3, 1);
const ghostCore = new THREE.SphereGeometry(0.1, 10, 8);
const crownBand = new THREE.CylinderGeometry(0.3, 0.26, 0.12, 8, 1, true);
const crownSpike = new THREE.ConeGeometry(0.07, 0.2, 5);

function shade(object) {
  object.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  return object;
}

export function makeDonut() {
  const group = new THREE.Group();
  const dough = new THREE.Mesh(torus, gold);
  dough.rotation.x = Math.PI / 2;
  group.add(dough);
  const glaze = new THREE.Mesh(icingGeo, icing);
  glaze.rotation.x = Math.PI / 2;
  glaze.rotation.z = 0.35;
  glaze.position.y = 0.045;
  group.add(glaze);
  [[0.3, 0.12], [-0.12, 0.32], [0.18, -0.3]].forEach(([x, z], i) => {
    const drip = new THREE.Mesh(dripGeo, icing);
    drip.position.set(x, -0.02, z);
    drip.scale.set(0.65, 1.35 + i * 0.1, 0.65);
    group.add(drip);
  });
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + 0.15;
    const sprinkle = new THREE.Mesh(sprinkleGeo, sprinkleMats[i % sprinkleMats.length]);
    sprinkle.position.set(Math.cos(a) * 0.36, 0.11, Math.sin(a) * 0.36);
    sprinkle.rotation.set(0.7, a, 1.1);
    group.add(sprinkle);
  }
  return shade(group);
}

export function makeChilli() {
  const group = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.02, 0),
    new THREE.Vector3(0.045, 0.14, 0.02),
    new THREE.Vector3(0.11, 0.28, -0.015),
    new THREE.Vector3(0.07, 0.42, 0.03),
    new THREE.Vector3(-0.01, 0.54, 0.01),
    new THREE.Vector3(-0.1, 0.64, 0.02),
  ]);
  group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 28, 0.058, 8, false), chilliMat));
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 8), chilliMat);
  tip.position.set(-0.13, 0.7, 0.02);
  tip.rotation.z = 0.65;
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.024, 0.15, 6), stemMat);
  stem.position.set(-0.14, 0.82, 0.02);
  stem.rotation.z = 0.45;
  const leaf = new THREE.Mesh(leafGeo, stemMat);
  leaf.scale.set(1.9, 0.28, 0.75);
  leaf.position.set(-0.02, 0.78, 0.05);
  leaf.rotation.z = -0.5;
  group.add(tip, stem, leaf);
  group.scale.set(1.2, 1.35, 0.92);
  return shade(group);
}

export function makeGhost() {
  const group = new THREE.Group();
  const body = new THREE.Mesh(ghostBody, ghostMat);
  const core = new THREE.Mesh(ghostCore, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85 }));
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.32, 6), ghostMat);
  tail.rotation.x = Math.PI;
  tail.position.y = -0.3;
  group.add(body, core, tail);
  return group;
}

const snackGeos = [
  new THREE.OctahedronGeometry(0.22, 0),
  new THREE.SphereGeometry(0.2, 12, 8),
  new THREE.ConeGeometry(0.18, 0.38, 7),
];
const snackColors = ['#fb7185', '#fb923c', '#facc15', '#4ade80', '#38bdf8', '#e879f9'];

export function makeSnack(index) {
  const color = snackColors[index % snackColors.length];
  const mesh = new THREE.Mesh(
    snackGeos[index % snackGeos.length],
    new THREE.MeshStandardMaterial({
      color,
      roughness: 0.38,
      metalness: 0.12,
      emissive: color,
      emissiveIntensity: 0.28,
    }),
  );
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function makePillar() {
  const group = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 1.7, 6), stone);
  shaft.position.y = 0.85;
  const cap = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, 0.5), stone);
  cap.position.y = 1.75;
  cap.rotation.y = 0.4;
  const chip = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.28, 0.22), stone);
  chip.position.set(0.12, 1.95, 0.04);
  chip.rotation.z = 0.3;
  group.add(shaft, cap, chip);
  return shade(group);
}

export function makeBrazier() {
  const group = new THREE.Group();
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.22, 0.28, 8), stone);
  bowl.position.y = 0.7;
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.7, 5), stone);
  leg.position.y = 0.32;
  const outer = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.42, 7), flame);
  outer.position.y = 1.05;
  const core = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.26, 6), flameCore);
  core.position.y = 1.08;
  group.add(bowl, leg, outer, core);
  const light = new THREE.PointLight('#ff8a3d', 18, 16, 2);
  light.position.y = 1.15;
  group.add(light);
  group.userData.light = light;
  return shade(group);
}

const crownMat = new THREE.MeshPhysicalMaterial({
  color: '#ffd76a',
  metalness: 1,
  roughness: 0.22,
  emissive: '#b7791f',
  emissiveIntensity: 0.7,
  clearcoat: 0.6,
});

export function makeCrown() {
  const group = new THREE.Group();
  group.add(new THREE.Mesh(crownBand, crownMat));
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const spike = new THREE.Mesh(crownSpike, crownMat);
    spike.position.set(Math.cos(a) * 0.26, 0.14, Math.sin(a) * 0.26);
    group.add(spike);
  }
  const gem = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.06, 0),
    new THREE.MeshStandardMaterial({ color: '#fb7185', emissive: '#fb7185', emissiveIntensity: 0.8, roughness: 0.3 }),
  );
  gem.position.y = 0.08;
  group.add(gem);
  return shade(group);
}
