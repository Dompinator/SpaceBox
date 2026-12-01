// WebGPU where available; Three.js falls back to WebGL 2 by itself.
import * as THREE from 'three';
import { GRAPHICS } from '../config/settings.js';

async function start(container, forceWebGL) {
  const renderer = new THREE.WebGPURenderer({ antialias: true, logarithmicDepthBuffer: true, forceWebGL });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, GRAPHICS.maxPixelRatio));
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  await renderer.init();
  return renderer;
}

export async function createRenderer(container) {
  // ?webgl in the address forces the fallback, which helps when testing.
  const forced = new URLSearchParams(location.search).has('webgl');
  let renderer;
  try {
    renderer = await start(container, forced);
  } catch (error) {
    if (forced) throw error;
    console.warn('WebGPU start-up failed, using WebGL 2:', error);
    renderer = await start(container, true);
  }
  container.appendChild(renderer.domElement);
  return { renderer, backend: renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL 2' };
}
