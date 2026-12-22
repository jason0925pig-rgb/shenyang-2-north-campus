// Survival-mode WebGPU runtime. Bundled with esbuild into
// src/vendor/rime-gpu.min.js as a classic script that exposes window.RimeGPU.
// It carries an isolated copy of three r186 (three/webgpu + three/tsl) and the
// three-avbd GPU rigid body solver. The tour keeps its own r160 global THREE.
import * as THREE from 'three/webgpu';
import { World, BodyMesh, recommendedLimits, convexHull } from 'three-avbd';
import {
  makeSky, makeGround, makeStone, makeLeaf, makeGlass, addGlow
} from './materials.js';
import { createFlurry } from './flurry.js';

// Adapter limits are requested as early as possible so the renderer can be
// built synchronously on the menu click; main.js awaits limitsReady first.
const limitsReady = (async () => {
  try {
    const adapter = await navigator.gpu?.requestAdapter();
    if (!adapter) return null;
    const { maxStorageBuffersPerShaderStage, maxStorageBufferBindingSize, maxBufferSize } = adapter.limits;
    return { maxStorageBuffersPerShaderStage, maxStorageBufferBindingSize, maxBufferSize };
  } catch (_) { return null; }
})();

const RimeGPU = {
  THREE,
  WebGPURenderer: THREE.WebGPURenderer,
  World, BodyMesh, recommendedLimits, convexHull,
  limits: null,
  limitsReady,
  makeSky, makeGround, makeStone, makeLeaf, makeGlass, addGlow, createFlurry,
  createWorld(renderer, options) {
    return World.create({ renderer, ...options });
  }
};
window.RimeGPU = RimeGPU;
limitsReady.then(limits => { RimeGPU.limits = limits; }, () => {});