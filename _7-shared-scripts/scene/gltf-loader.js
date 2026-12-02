// Shared Draco support for GLTFLoader. Compressed site models (Videos tablet,
// About cube, Clock parts) need it; uncompressed models load unchanged.
// One decoder (and its worker pool) is shared by every loader on the page.
import { BufferAttribute } from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const FALLBACK_DECODER_PATH = 'https://unpkg.com/three@0.159.0/examples/jsm/libs/draco/gltf/';
let draco = null;

function decoderPath() {
  // Follow the page's import map so the decoder always matches the three.js build.
  try {
    const loaderUrl = import.meta.resolve?.('three/addons/loaders/DRACOLoader.js');
    if (loaderUrl) return new URL('../libs/draco/gltf/', loaderUrl).href;
  } catch { /* fall back */ }
  return FALLBACK_DECODER_PATH;
}

/**
 * Meshopt-compressed models can decode to interleaved attributes, which lack
 * per-component accessors. Code that edits vertices in place calls this first.
 * Uncompressed models are left untouched.
 */
export function deinterleaveGeometry(root) {
  root.traverse(object => {
    const geometry = object.geometry;
    if (!geometry) return;
    for (const [name, attribute] of Object.entries(geometry.attributes)) {
      if (!attribute.isInterleavedBufferAttribute) continue;
      // Copied by hand: InterleavedBufferAttribute.clone() logs once per attribute.
      const { itemSize, count, offset, data } = attribute;
      const array = new data.array.constructor(count * itemSize);
      for (let i = 0; i < count; i++) {
        for (let k = 0; k < itemSize; k++) array[i * itemSize + k] = data.array[i * data.stride + offset + k];
      }
      geometry.setAttribute(name, new BufferAttribute(array, itemSize, attribute.normalized));
    }
  });
  return root;
}

/** Adds the shared Draco decoder to a GLTFLoader and returns the loader. */
export function withDraco(loader) {
  draco ||= new DRACOLoader().setDecoderPath(decoderPath());
  loader.setDRACOLoader(draco);
  loader.setMeshoptDecoder(MeshoptDecoder);
  return loader;
}
