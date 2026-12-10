// The winner moment: a giant dancing snake, a falling crown, confetti and fireworks.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';

const CONFETTI = 260;

function makeCrown() {
  const gold = new THREE.MeshStandardMaterial({ color: '#ffd23f', emissive: '#b7791f', emissiveIntensity: 0.6, metalness: 0.4, roughness: 0.3, side: THREE.DoubleSide });
  const gem = new THREE.MeshStandardMaterial({ color: '#fb7185', emissive: '#fb7185', emissiveIntensity: 0.8 });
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

export function createParty(scene) {
  const crown = makeCrown();
  const tongue = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.12, 1.6), new THREE.MeshBasicMaterial({ color: '#f43f5e' }));
  const confetti = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.45, 0.7),
    new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
    CONFETTI,
  );
  confetti.frustumCulled = false;
  const hues = ['#facc15', '#fb7185', '#38bdf8', '#4ade80', '#c084fc', '#ffffff'].map((c) => new THREE.Color(c));
  const bits = Array.from({ length: CONFETTI }, (_, i) => {
    confetti.setColorAt(i, hues[i % hues.length]);
    return { x: 0, y: 0, z: 0, fall: 0, spin: 0 };
  });
  scene.add(crown, tongue, confetti);
  const dummy = new THREE.Object3D();
  const reset = (b, height) => Object.assign(b, {
    x: (Math.random() - 0.5) * 24, y: height, z: (Math.random() - 0.5) * 18,
    fall: 3 + Math.random() * 4, spin: Math.random() * 6,
  });

  let age = 0;
  let on = false;
  const hide = () => { on = false; crown.visible = tongue.visible = confetti.visible = false; };
  hide();

  // place(mesh, x, y, z, scale) is the renderer's instancing helper.
  function frame(dt, place, body, eyes, pupils) {
    if (!on) {
      on = true;
      age = 0;
      bits.forEach((b) => reset(b, 8 + Math.random() * 20));
      crown.visible = tongue.visible = confetti.visible = true;
    }
    age += dt;
    const grow = Math.min(1, age / 0.5);
    const sway = Math.sin(age * 5) * 1.3;
    const headY = 7 + Math.abs(Math.sin(age * 5)) * 0.7;

    for (let i = 1; i < 44; i++) {
      const a = i * 0.34 + age * 2.2;
      const r = Math.min(i * 0.45, 4.6);
      const y = Math.max(1, headY - i * 0.27) + Math.sin(age * 8 - i * 0.6) * 0.3;
      const blend = Math.max(0, 1 - i / 8); // neck follows the head
      place(body, Math.cos(a) * r + sway * blend, y, Math.sin(a) * r, grow * Math.max(1.1, 2.4 - i * 0.03));
    }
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
