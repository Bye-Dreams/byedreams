// Shared asset loading (lead-owned). Everything is cached, so several modules can ask for the
// same texture/model and only one request is made.
//
//   texRes(quality)                         → '2k' on the high tier, otherwise '1k'
//   loadTexture(url, {srgb, repeat})        → Promise<THREE.Texture>
//   loadTextureSet(name, res)               → Promise<{ map, normalMap, armMap }>
//        Poly Haven PBR sets in assets/tex/<name>/{diff,nor,arm}_<res>.jpg
//        map = sRGB albedo · normalMap = OpenGL (+Y) tangent normals · armMap = R:AO G:roughness B:metalness
//        (in MeshStandardMaterial assign armMap to aoMap, roughnessMap and metalnessMap)
//        Falls back to 1k when a 2k file is missing.
//   loadGLTF(url)                           → Promise<GLTF> (three/addons GLTFLoader)
//   loadManifest()                          → Promise<object> assets/manifest.json (or {} if absent)
//
// Texture sets available (CC0, polyhaven.com): cliff_side (layered strata rock — primary cave wall),
// rock_face (warm craggy red-brown rock), seaside_rock (dark wet sea rock), aerial_beach_01 (rippled
// pale sand), coast_sand_01 (beach sand with grains), damp_beach_sand (wet sand), palm_tree_bark (1k only),
// thatch_roof_angled, weathered_planks, worn_planks. See assets/polyhaven.json + assets/manifest.json.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const texLoader = new THREE.TextureLoader();
const gltfLoader = new GLTFLoader();
const cache = new Map();

let maxAniso = 8;
export function setMaxAnisotropy(renderer) {
  try { maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy()); } catch { /* keep default */ }
}

export const texRes = (quality) => (quality && quality.tier === 'high' ? '2k' : '1k');

export function loadTexture(url, { srgb = false, repeat = true } = {}) {
  const key = `${url}|${srgb ? 's' : 'l'}|${repeat ? 'r' : 'c'}`;
  if (!cache.has(key)) {
    cache.set(key, new Promise((resolve, reject) => {
      texLoader.load(url, (t) => {
        t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = maxAniso;
        t.generateMipmaps = true;
        t.minFilter = THREE.LinearMipmapLinearFilter;
        resolve(t);
      }, undefined, (err) => { cache.delete(key); reject(err); });
    }));
  }
  return cache.get(key);
}

export async function loadTextureSet(name, res = '1k') {
  const get = async (kind, srgb) => {
    try { return await loadTexture(`assets/tex/${name}/${kind}_${res}.jpg`, { srgb }); } catch (err) {
      if (res !== '1k') return loadTexture(`assets/tex/${name}/${kind}_1k.jpg`, { srgb });
      throw err;
    }
  };
  const [map, normalMap, armMap] = await Promise.all([get('diff', true), get('nor', false), get('arm', false)]);
  return { map, normalMap, armMap };
}

export function loadGLTF(url) {
  if (!cache.has(url)) {
    const p = gltfLoader.loadAsync(url);
    p.catch(() => cache.delete(url));
    cache.set(url, p);
  }
  return cache.get(url);
}

let manifestP = null;
export function loadManifest() {
  if (!manifestP) manifestP = fetch('assets/manifest.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  return manifestP;
}
