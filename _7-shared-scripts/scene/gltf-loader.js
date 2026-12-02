// Shared Draco support for GLTFLoader. Compressed site models (Videos tablet,
// About cube, Clock parts) need it; uncompressed models load unchanged.
// One decoder (and its worker pool) is shared by every loader on the page.
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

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

/** Adds the shared Draco decoder to a GLTFLoader and returns the loader. */
export function withDraco(loader) {
  draco ||= new DRACOLoader().setDecoderPath(decoderPath());
  loader.setDRACOLoader(draco);
  return loader;
}
