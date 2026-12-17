import * as THREE from 'three/webgpu';
import { emissive, mrt, normalView, output, pass } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { denoise } from 'three/addons/tsl/display/DenoiseNode.js';
import { ssgi } from 'three/addons/tsl/display/SSGINode.js';

function panel(color, x, y, z, rx = 0) {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(4, 4),
    new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }),
  );
  mesh.position.set(x, y, z);
  mesh.rotation.x = rx;
  return mesh;
}

// Image-based lighting, so metals pick up the room even before screen-space GI.
export function addEnvironment(renderer, scene) {
  try {
    const room = new THREE.Scene();
    room.add(new THREE.HemisphereLight('#d5e2ff', '#4a3428', 0.8));
    const sun = new THREE.Mesh(new THREE.SphereGeometry(1.2, 16, 12), new THREE.MeshBasicMaterial({ color: '#ffe0b0' }));
    sun.position.set(3, 4, 1);
    room.add(sun);
    room.add(panel('#ffb15a', -5, 2, -2));
    room.add(panel('#7aa2ff', 5, 3, 2));
    room.add(panel('#2a211c', 0, -1, 0, -Math.PI / 2));
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(room, 0.04).texture;
    scene.environmentIntensity = 0.9;
    pmrem.dispose();
    return true;
  } catch (error) {
    console.warn('IBL skipped', error);
    return false;
  }
}

export function attachPost(renderer, scene, camera, { heavy = true } = {}) {
  const webgpu = renderer.backend?.isWebGPUBackend === true;
  let ssgiReady = false;
  try {
    ssgiReady = heavy && webgpu && renderer.hasFeature('rg11b10ufloat-renderable');
  } catch {
    ssgiReady = false;
  }

  const scenePass = pass(scene, camera);
  scenePass.setMRT(mrt({ output, normal: normalView, emissive }));
  const color = scenePass.getTextureNode('output');
  const depth = scenePass.getTextureNode('depth');
  const normal = scenePass.getTextureNode('normal');
  const glow = scenePass.getTextureNode('emissive');
  const bloomPass = bloom(glow, 0.55, 0.32, 0.15);

  let outputNode = color.add(bloomPass);
  let gi = 'bloom';
  try {
    if (!heavy) {
      gi = 'bloom';
    } else if (ssgiReady) {
      const giPass = ssgi(color, depth, normal, camera);
      giPass.useTemporalFiltering = false;
      giPass.sliceCount.value = 1;
      giPass.stepCount.value = 8;
      giPass.radius.value = 7;
      giPass.giIntensity.value = 18;
      giPass.aoIntensity.value = 1.15;
      giPass.resolutionScale = 0.6;
      giPass.thickness.value = 0.8;
      const indirect = denoise(giPass.getGINode(), depth, normal, camera);
      const occlusion = denoise(giPass.getAONode(), depth, normal, camera);
      outputNode = color.mul(occlusion.r).add(indirect).add(bloomPass);
      gi = 'SSGI';
    } else {
      const aoPass = ao(depth, normal, camera);
      aoPass.resolutionScale = 0.6;
      outputNode = color.mul(aoPass.getTextureNode().r).add(bloomPass);
      gi = 'GTAO';
    }
  } catch (error) {
    console.warn('GI setup failed', error);
    outputNode = color.add(bloomPass);
    gi = 'bloom';
  }

  const pipeline = new THREE.RenderPipeline(renderer);
  pipeline.outputNode = outputNode;
  let plain = false;
  return {
    webgpu,
    gi,
    render() {
      if (plain) {
        renderer.render(scene, camera);
        return;
      }
      try {
        pipeline.render();
      } catch (error) {
        console.warn('Post-processing failed, drawing the scene directly', error);
        plain = true;
        this.gi = 'scene';
        renderer.render(scene, camera);
      }
    },
  };
}
