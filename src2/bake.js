// Panggang karakter versi 2 (puluhan mesh kecil per sendi) jadi beberapa SkinnedMesh.
//
// Tiap bagian tubuh tetap ada di rig sebagai "tulang" (disembunyikan), jadi animasi dan
// pose (setPose2, anim.js) tidak berubah. Yang digambar hanya satu mesh per jenis material:
// badan berwarna, badan bertekstur (per tekstur), mata/mulut, dan cangkang outline.
// Satu karakter turun dari ±128 draw call jadi 4-6.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/BufferGeometryUtils.js";
import { comicMat, rigidSkin, INK } from "./comic.js";

const basicMat = rigidSkin(new THREE.MeshBasicMaterial({ vertexColors: true }));
const outlineMat = rigidSkin(new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide }));
const rigidDone = new WeakSet();

function skinned(mat) {
  if (!rigidDone.has(mat)) {
    rigidSkin(mat);
    rigidDone.add(mat);
  }
  return mat;
}

const I4 = new THREE.Matrix4();
const isIdentity = (m) => m.equals(I4);

export function bakeCharacter(root) {
  root.updateMatrixWorld(true);
  const rootInv = root.matrixWorld.clone().invert();
  const meshes = [];
  root.traverse((o) => { if (o.isMesh && o.visible) meshes.push(o); });

  const bones = [];
  const inverses = [];
  const boneOf = new Map();
  const groups = new Map();
  const color = new THREE.Color();
  for (const m of meshes) {
    const mat = m.material;
    let key;
    if (m.userData.outline) key = "outline";
    else if (mat.userData.comic) key = "comic|" + (mat.map ? mat.map.uuid : "");
    else if (mat.isMeshBasicMaterial) key = "basic";
    else continue;

    // cangkang outline menempel tanpa transformasi di bagiannya: pakai tulang yang sama
    const host = m.userData.outline && boneOf.has(m.parent) && isIdentity(m.matrix) ? m.parent : m;
    let bi = boneOf.get(host);
    if (bi === undefined) {
      bi = bones.length;
      bones.push(host);
      boneOf.set(host, bi);
      inverses.push(rootInv.clone().multiply(host.matrixWorld).invert());
    }
    const rel = rootInv.clone().multiply(m.matrixWorld);

    const src = m.geometry;
    const g = new THREE.BufferGeometry();
    g.setIndex(src.index.clone());
    g.setAttribute("position", src.attributes.position.clone());
    g.setAttribute("normal", src.attributes.normal.clone());
    const n = src.attributes.position.count;
    if (key.startsWith("comic")) {
      // arsiran tetap memakai koordinat lokal bagian tubuh, sama seperti sebelum dipanggang
      g.setAttribute("hatchPos", src.attributes.position.clone());
      g.setAttribute("hatchNormal", src.attributes.normal.clone());
      if (mat.map) g.setAttribute("uv", src.attributes.uv.clone());
    }
    if (key !== "outline") {
      color.copy(mat.color);
      const c = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) c.set([color.r, color.g, color.b], i * 3);
      g.setAttribute("color", new THREE.BufferAttribute(c, 3));
    }
    const si = new Uint16Array(n * 4);
    const sw = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      si[i * 4] = bi;
      sw[i * 4] = 1;
    }
    g.setAttribute("skinIndex", new THREE.BufferAttribute(si, 4));
    g.setAttribute("skinWeight", new THREE.BufferAttribute(sw, 4));
    g.applyMatrix4(rel);
    if (!groups.has(key)) groups.set(key, { mat, geos: [], castShadow: m.castShadow });
    groups.get(key).geos.push(g);
  }

  const skeleton = new THREE.Skeleton(bones, inverses);
  const out = [];
  for (const [key, grp] of groups) {
    let mat;
    if (key === "outline") mat = outlineMat;
    else if (key === "basic") mat = basicMat;
    else mat = skinned(comicMat({ vertexColors: true, map: grp.mat.map, hatchAttr: true }));
    const sm = new THREE.SkinnedMesh(mergeGeometries(grp.geos), mat);
    sm.castShadow = key.startsWith("comic") && grp.castShadow;
    sm.frustumCulled = false; // karakter selalu dekat kamera; bounding sphere tidak ikut animasi
    if (key === "outline") sm.userData.outline = true;
    root.add(sm);
    sm.bind(skeleton, new THREE.Matrix4());
    out.push(sm);
  }
  // bagian asli jadi tulang saja: tetap di rig, tidak digambar
  for (const m of meshes) m.visible = false;
  root.userData.baked = out;
  return out;
}
