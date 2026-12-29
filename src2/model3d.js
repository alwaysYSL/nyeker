// Karakter versi 3: model 3D (assets/model/<nama>.glb, dibuat oleh tools/model/pelari.py)
// dipasang ke rig karakter versi 2. Sendi, pose, dan animasi tidak berubah: rig v2 tetap
// dibuat (bagian tubuhnya disembunyikan) dan dipakai sebagai tulang SkinnedMesh.
//
// Model di file .glb dibentuk dalam pose ikat: lengan dibuka BIND.arm rad dan kaki BIND.leg rad.
// Rig diputar ke pose yang sama saat diikat, lalu dikembalikan ke nol.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createCharacter2, OUTFITS2, jerseyTex, shortsTex, canvasTex } from "./character2.js";
import { comicMat, INK } from "./comic.js";
import { bakeCharacter } from "./bake.js";
import { mergeGeometries } from "three/addons/BufferGeometryUtils.js";

const BIND = { arm: 0.5, leg: 0.1 }; // sama dengan ARM_OUT / LEG_OUT di tools/model/pelari.py
const OUTLINE = 0.0075; // tebal garis tepi (m)
const BONES = ["pelvis", "spine", "chest", "neck", "head", "shoulderL", "elbowL", "handL", "hipL", "kneeL", "ankleL", "shoulderR", "elbowR", "handR", "hipR", "kneeR", "ankleR"];

const loader = new GLTFLoader();
const cache = new Map();
export function loadModel(url) {
  if (!cache.has(url)) cache.set(url, loader.loadAsync(url));
  return cache.get(url);
}

// Garis tepi: cangkang yang didorong sepanjang normal SETELAH skinning, jadi tebalnya tetap
// walau sendi menekuk.
const outlineMat = (() => {
  const m = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace(
      "#include <skinning_vertex>",
      `#include <skinning_vertex>\n  transformed += normalize( objectNormal ) * ${OUTLINE.toFixed(4)};`,
    );
  };
  m.customProgramCacheKey = () => "outline3d";
  return m;
})();

// ---------- wajah anime (decal) ----------
// Mata digambar di canvas: putih mata, iris besar dengan kilau, garis bulu mata tebal.
// grit: kelopak atas turun dan miring ke dalam (fokus, menantang).
function eyeTex(iris, grit) {
  return canvasTex(256, 192, (x, w, h) => {
    x.clearRect(0, 0, w, h);
    const lid = grit ? 0.14 : 0.06; // seberapa jauh kelopak atas turun
    // bentuk mata: atas melengkung, bawah lebih datar; sudut dalam (kiri) sedikit lebih rendah
    const eye = () => {
      x.beginPath();
      x.moveTo(20, 104);
      x.bezierCurveTo(60, 40 + h * lid, 170, 22 + h * lid * 0.6, 236, 70 + h * lid * 0.4);
      x.bezierCurveTo(226, 120, 190, 160, 128, 162);
      x.bezierCurveTo(70, 162, 36, 138, 20, 104);
      x.closePath();
    };
    x.save();
    eye();
    x.fillStyle = "#fdf8ee";
    x.fill();
    x.clip();
    // iris besar dengan gradasi gelap ke terang dari atas ke bawah
    const g = x.createLinearGradient(0, 40, 0, 170);
    g.addColorStop(0, "#120c0c");
    g.addColorStop(0.55, iris);
    g.addColorStop(1, "#f0b060");
    x.fillStyle = g;
    x.beginPath();
    x.ellipse(118, 104, 52, 64, 0, 0, Math.PI * 2);
    x.fill();
    x.fillStyle = "#0b0707";
    x.beginPath();
    x.ellipse(118, 100, 24, 32, 0, 0, Math.PI * 2);
    x.fill();
    // kilau
    x.fillStyle = "#ffffff";
    x.beginPath();
    x.ellipse(98, 76, 15, 13, -0.4, 0, Math.PI * 2);
    x.fill();
    x.beginPath();
    x.ellipse(142, 130, 7, 6, 0, 0, Math.PI * 2);
    x.fill();
    // bayangan kelopak di atas iris
    x.fillStyle = "rgba(29,18,32,.35)";
    x.fillRect(0, 0, w, 50 + h * lid);
    x.restore();
    // bulu mata atas tebal, ujung luar melancip ke atas
    x.strokeStyle = "#1d1220";
    x.lineCap = "round";
    x.lineWidth = 16;
    x.beginPath();
    x.moveTo(16, 106);
    x.bezierCurveTo(60, 40 + h * lid, 170, 22 + h * lid * 0.6, 240, 66 + h * lid * 0.4);
    x.stroke();
    x.lineWidth = 10;
    x.beginPath();
    x.moveTo(226, 70 + h * lid * 0.4);
    x.lineTo(250, 46 + h * lid * 0.4);
    x.stroke();
    // garis bawah tipis
    x.lineWidth = 5;
    x.beginPath();
    x.moveTo(60, 150);
    x.bezierCurveTo(100, 166, 170, 164, 214, 128);
    x.stroke();
  });
}

function browTex(color) {
  return canvasTex(256, 96, (x, w, h) => {
    x.clearRect(0, 0, w, h);
    x.fillStyle = color;
    x.strokeStyle = "#1d1220";
    x.lineWidth = 6;
    x.beginPath();
    x.moveTo(14, 70);
    x.quadraticCurveTo(110, 18, 244, 30);
    x.lineTo(238, 52);
    x.quadraticCurveTo(120, 48, 24, 88);
    x.closePath();
    x.fill();
    x.stroke();
  });
}

// grit: gigi dikatupkan (menggertak), terlihat jelas dari jauh. Kalau mulut membuka (anim.js
// menarik skala tinggi), bagian gelap di atas dan bawah gigi ikut melebar.
function mouthTex() {
  return canvasTex(256, 128, (x, w, h) => {
    x.clearRect(0, 0, w, h);
    x.fillStyle = "#1d1220";
    x.beginPath();
    x.moveTo(14, 46);
    x.quadraticCurveTo(128, 18, 242, 46);
    x.quadraticCurveTo(206, 118, 128, 120);
    x.quadraticCurveTo(50, 118, 14, 46);
    x.fill();
    x.fillStyle = "#fdf8ee";
    x.beginPath();
    x.moveTo(34, 50);
    x.quadraticCurveTo(128, 30, 222, 50);
    x.quadraticCurveTo(196, 96, 128, 98);
    x.quadraticCurveTo(60, 96, 34, 50);
    x.fill();
    x.strokeStyle = "#1d1220";
    x.lineWidth = 6;
    x.beginPath();
    x.moveTo(40, 70);
    x.quadraticCurveTo(128, 60, 216, 70);
    x.stroke();
    for (const gx of [84, 128, 172]) { x.beginPath(); x.moveTo(gx, 44); x.lineTo(gx, 92); x.stroke(); }
  });
}

function mustacheTex(color) {
  return canvasTex(256, 96, (x, w, h) => {
    x.clearRect(0, 0, w, h);
    x.fillStyle = color;
    x.strokeStyle = "#1d1220";
    x.lineWidth = 5;
    x.beginPath();
    x.moveTo(128, 22);
    x.quadraticCurveTo(190, 8, 248, 70);
    x.quadraticCurveTo(190, 50, 128, 58);
    x.quadraticCurveTo(66, 50, 8, 70);
    x.quadraticCurveTo(66, 8, 128, 22);
    x.fill();
    x.stroke();
  });
}

const decalMat = (map) =>
  new THREE.MeshBasicMaterial({ map, transparent: true, alphaTest: 0.35, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 });

// Tempel bidang kecil di permukaan kepala (dicari dengan raycast dari depan, pose ikat).
function stick(head, target, local, size, map, tilt = 0) {
  const ray = new THREE.Raycaster();
  head.updateMatrixWorld(true);
  const from = head.localToWorld(new THREE.Vector3(local[0], local[1], -0.4));
  const dir = head.localToWorld(new THREE.Vector3(local[0], local[1], 0)).sub(from).normalize();
  ray.set(from, dir);
  const hit = ray.intersectObject(target, false)[0];
  const p = hit ? head.worldToLocal(hit.point.clone()) : new THREE.Vector3(local[0], local[1], -0.1);
  // normal permukaan (kepala tidak berputar di pose ikat, jadi arah dunia = arah lokal kepala);
  // dicampur dengan arah depan supaya decal tidak terlalu miring di pipi
  const n = hit ? hit.face.normal.clone().transformDirection(target.matrixWorld) : new THREE.Vector3(0, 0, -1);
  n.lerp(new THREE.Vector3(0, 0, -1), 0.7).normalize();
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size[0], size[1]), decalMat(map));
  m.position.copy(p).addScaledVector(n, 0.0015);
  // bidang menghadap ke luar dengan sumbu atas tetap tegak: setFromUnitVectors memutar hampir 180 derajat
  // pada sumbu yang bergantung pada kemiringan normal, sehingga decal ikut terguling (mata jadi miring)
  const ex = new THREE.Vector3(0, 1, 0).cross(n).normalize();
  m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(ex, n.clone().cross(ex), n));
  m.rotateZ(tilt);
  m.userData.noInk = true;
  m.renderOrder = 2;
  head.add(m);
  return m;
}

// ---------- karakter ----------
export function createCharacter3(outfitName, gltf, { expression = "grit" } = {}) {
  const O = OUTFITS2[outfitName];
  const root = createCharacter2(outfitName, { expression });
  const J = root.userData.joints;
  // bagian tubuh v2 hanya jadi tulang; ekor ikat kepala tetap dipakai (berkibar di anim.js)
  const keep = new Set();
  if (J.tails) for (const t of J.tails) t.t1.traverse((o) => keep.add(o));
  root.traverse((o) => { if (o.isMesh && !keep.has(o)) o.visible = false; });
  if (J.tails) for (const [i, t] of J.tails.entries()) t.t1.position.set(i ? 0.028 : -0.028, 0.105, 0.128);
  if (J.tails) bakeCharacter(root); // hanya ekor yang terlihat: 2 draw call

  // pose ikat
  J.shoulderL.rotation.set(0, 0, -BIND.arm);
  J.shoulderR.rotation.set(0, 0, BIND.arm);
  J.hipL.rotation.set(0, 0, -BIND.leg);
  J.hipR.rotation.set(0, 0, BIND.leg);
  J.pelvis.position.y = root.userData.hipY;
  root.updateMatrixWorld(true);
  const rootInv = root.matrixWorld.clone().invert();
  const bones = BONES.map((n) => J[n]);
  const inverses = bones.map((b) => rootInv.clone().multiply(b.matrixWorld).invert());
  const skeleton = new THREE.Skeleton(bones, inverses);

  const mats = {
    kulit: comicMat({ color: O.skin }),
    wajah: comicMat({ color: O.skin }),
    jersey: comicMat({ color: 0xffffff, map: jerseyTex(O) }),
    lengan: comicMat({ color: O.shirt }),
    list: comicMat({ color: O.sleeves ? 0x1d1220 : O.shirt }),
    celana: comicMat({ color: 0xffffff, map: shortsTex(O) }),
    rambut: comicMat({ color: O.hair }),
    ikat: comicMat({ color: O.band || O.wrist || 0xffe600 }),
    rantai: comicMat({ color: O.chain || 0xf2c94c }),
  };
  // geometri per material dari .glb; indeks tulang dipetakan lewat nama
  const parts = [];
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    const names = o.skeleton.bones.map((b) => b.name);
    const remap = names.map((n) => BONES.indexOf(n));
    if (remap.includes(-1)) throw new Error("tulang tidak dikenal di model: " + names.filter((n) => !BONES.includes(n)));
    const g = o.geometry.clone();
    g.applyMatrix4(o.matrixWorld);
    // glTF menyimpan v terbalik (v = 1 - v Blender); tekstur canvas di game memakai flipY biasa
    const uv = g.attributes.uv;
    if (uv) for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
    const si = g.attributes.skinIndex;
    for (let i = 0; i < si.count; i++) si.setXYZW(i, remap[si.getX(i)], remap[si.getY(i)], remap[si.getZ(i)], remap[si.getW(i)]);
    parts.push({ g, name: o.material.name });
  });
  // material polos digabung jadi satu mesh berwarna per vertex; yang bertekstur tetap terpisah.
  // Garis tepi: satu cangkang untuk seluruh tubuh. Total 3-4 draw call + garis tepi.
  const keepAttr = (g) => {
    for (const k of Object.keys(g.attributes)) if (!["position", "normal", "uv", "skinIndex", "skinWeight"].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    return g;
  };
  const solid = [], textured = [];
  for (const { g, name } of parts) {
    keepAttr(g);
    const mat = mats[name] || mats.kulit;
    if (mat.map) textured.push({ g, mat, name });
    else {
      const c = new THREE.Color(mat.color), n = g.attributes.position.count, col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
      g.setAttribute("color", new THREE.BufferAttribute(col, 3));
      solid.push({ g, name });
    }
  }
  const meshes = [];
  const add = (g, mat, name, outline = false) => {
    const sm = new THREE.SkinnedMesh(g, mat);
    sm.name = name;
    sm.castShadow = !outline;
    sm.frustumCulled = false; // karakter selalu dekat kamera; bounding sphere tidak ikut animasi
    if (outline) sm.userData.outline = true;
    root.add(sm);
    sm.bind(skeleton, new THREE.Matrix4());
    if (!outline) meshes.push(sm);
    return sm;
  };
  const solidGeo = mergeGeometries(solid.map((p) => p.g));
  add(solidGeo, comicMat({ vertexColors: true }), "tubuh");
  for (const { g, mat, name } of textured) add(g, mat, name);
  const shell = mergeGeometries(parts.map((p) => { const g = p.g.clone(); g.deleteAttribute("color"); return g; }));
  add(shell, outlineMat, "garis", true);
  // permukaan wajah untuk menempel decal: geometri kulit+wajah saja
  const faceSrc = solid.filter((p) => p.name === "wajah" || p.name === "kulit").map((p) => p.g);
  const faceMesh = new THREE.SkinnedMesh(mergeGeometries(faceSrc), new THREE.MeshBasicMaterial()); // sisi depan: raycast kena permukaan wajah
  root.add(faceMesh);
  faceMesh.bind(skeleton, new THREE.Matrix4());
  // wajah anime ditempel di permukaan kepala (pose ikat)
  const face = faceMesh;
  root.updateMatrixWorld(true);
  const grit = expression === "grit" || expression === "shout";
  const iris = outfitName === "bongkeng" ? "#6b3a1c" : "#8a3a12";
  const eye = eyeTex(iris, grit);
  const browCol = O.hairStyle === "buzz" ? "#2a1a10" : "#" + new THREE.Color(O.hair).getHexString();
  const brow = browTex(browCol);
  for (const s of [-1, 1]) {
    const e = stick(J.head, face, [s * 0.041, 0.006], [0.056, 0.042], eye);
    if (s < 0) e.scale.x = -1; // mata kiri dicerminkan
    const b = stick(J.head, face, [s * 0.043, 0.037], [0.052, 0.0195], brow, s * (grit ? -0.28 : -0.08));
    if (s < 0) b.scale.x = -1;
  }
  const mouth = stick(J.head, face, [0, -0.052], [0.046, 0.026], mouthTex());
  mouth.userData.baseY = grit ? 0.8 : 0.5;
  mouth.scale.y = mouth.userData.baseY;
  J.mouth = mouth; // anim.js membuka mulut saat ngebut / ngos-ngosan
  if (O.mustache) stick(J.head, face, [0, -0.031], [0.058, 0.022], mustacheTex("#2a1a10"));
  root.remove(faceMesh);

  // kembali ke pose nol (anim.js / setPose2 mengatur sendi tiap frame)
  for (const n of ["shoulderL", "shoulderR", "hipL", "hipR"]) J[n].rotation.set(0, 0, 0);
  root.userData.model3d = meshes;
  return root;
}
