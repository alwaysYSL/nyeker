// Arena balap lari: jalan gang malam hari, dinding penonton, rumah, tiang listrik, lampu HP.
import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/addons/BufferGeometryUtils.js";
import { toonGradient, toon } from "./character.js";
import { addBob } from "../src2/comic.js";
import { placeCrowd } from "./crowd-place.js";

export const ROAD_W = 4.2;
const H = ROAD_W / 2;

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function colored(geo, color) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute("uv");
  const c = new THREE.Color(color);
  const arr = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < arr.length; i += 3) { arr[i] = c.r; arr[i + 1] = c.g; arr[i + 2] = c.b; }
  g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
  return g;
}

export function glowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const x = c.getContext("2d");
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.15, "rgba(255,250,230,0.9)");
  g.addColorStop(0.4, "rgba(255,220,160,0.25)");
  g.addColorStop(1, "rgba(255,200,120,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const GLOW = glowTexture();
export function glow(color, size, opacity = 1) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity }));
  s.scale.setScalar(size);
  return s;
}

// Banyak titik cahaya dalam satu draw call (lampu HP penonton, jendela).
// Ukuran dalam meter; uPx = piksel per meter pada jarak 1 (diisi oleh updateGlowPoints).
const glowPointMats = [];
export function glowPoints(list) {
  const pos = new Float32Array(list.length * 3);
  const col = new Float32Array(list.length * 3);
  const size = new Float32Array(list.length);
  const c = new THREE.Color();
  list.forEach((g, i) => {
    pos.set([g.x, g.y, g.z], i * 3);
    c.set(g.color);
    col.set([c.r * g.opacity, c.g * g.opacity, c.b * g.opacity], i * 3);
    size[i] = g.size;
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  geo.setAttribute("size", new THREE.BufferAttribute(size, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { map: { value: GLOW }, uPx: { value: 400 }, uMaxPx: { value: 140 } },
    vertexShader: `attribute float size; attribute vec3 color; varying vec3 vC; varying float vF; uniform float uPx, uMaxPx;
      void main(){ vC = color; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
        gl_PointSize = min(uMaxPx, size * uPx / -mv.z); vF = 1.0 - smoothstep(30.0, 75.0, -mv.z); }`,
    fragmentShader: `uniform sampler2D map; varying vec3 vC; varying float vF;
      void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vC * t.rgb * t.a * vF, 1.0); }`,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
  });
  glowPointMats.push(mat);
  return new THREE.Points(geo, mat);
}

export function updateGlowPoints(camera, drawingBufferHeight) {
  const px = drawingBufferHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
  glowPointMats.forEach((m) => (m.uniforms.uPx.value = px));
}

function textTex(text, { w = 1024, h = 192, bg = "#ffe600", fg = "#111", font = "120px Anton", stroke = null } = {}) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const x = c.getContext("2d");
  x.fillStyle = bg;
  x.fillRect(0, 0, w, h);
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.font = font;
  if (stroke) { x.lineWidth = 10; x.strokeStyle = stroke; x.strokeText(text, w / 2, h / 2 + 6); }
  x.fillStyle = fg;
  x.fillText(text, w / 2, h / 2 + 6, w * 0.94);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// ---- penonton (instanced) ----
const SHIRTS = [0xf2f2f2, 0x1c1c24, 0x2f6fd8, 0xd8312f, 0x3a8f5a, 0x8a8f99, 0xe8a93a, 0x5b3c8f, 0x14304f, 0xb5482e];
const SKINS = [0xc68a5a, 0xa8714a, 0xd9a273, 0x8f5e3c];

// Rencana satu varian penonton: semua pilihan acak (baju, topi, tangan) diambil sekali,
// lalu geometrinya bisa dibuat dalam beberapa tingkat detail (LOD) dengan rupa yang sama.
function crowdPlan(r, armsUp, phone, index) {
  const shirt = SHIRTS[(index * 3) % SHIRTS.length]; // semua warna baju terpakai merata
  const skin = SKINS[Math.floor(r() * SKINS.length)];
  const pants = r() < 0.5 ? 0x22222a : 0x3d4a66;
  const parts = [];
  const add = (kind, args, c, x, y, z, rx = 0, rz = 0) => parts.push({ kind, args, c, x, y, z, rx, rz });
  const mark = (flags) => Object.assign(parts[parts.length - 1], flags);
  // proporsi mengikuti rangka pelari (src2/character2.js): pinggul 0,93, bahu 1,40,
  // pusat kepala 1,69, radius kepala 0,112. Detailnya jauh lebih sedikit.
  for (const s of [-1, 1]) {
    add("tube", [0.085, 0.05, 0.93, 5], pants, s * 0.095, 0.475, 0);
    add("box", [0.085, 0.055, 0.19], skin, s * 0.095, 0.03, -0.04); // telapak kaki
    mark({ near: true, noShell: true });
  }
  // badan: pinggang ramping, bahu lebar, dipipihkan depan-belakang
  add("torso", [[0.165, 0.89], [0.16, 1.1], [0.2, 1.36], [0.165, 1.46], [0.05, 1.53]], shirt, 0, 0, 0);
  // motif: garis dada pada sebagian baju (hanya dekat kamera)
  if ((shirt + skin) % 5 < 2) {
    add("band", [0.197, 0.185, 0.08, 6], shirt === 0xf2f2f2 ? 0x1c1c24 : 0xf2f2f2, 0, 1.25, 0);
    mark({ near: true, noShell: true });
  }
  add("tube", [0.048, 0.055, 0.12, 5], skin, 0, 1.56, 0); // leher
  mark({ farSkip: true }); // dari jauh tertutup kepala dan kerah
  add("sph", [0.112, 7, 5], skin, 0, 1.69, 0);
  const hat = r();
  if (hat < 0.25) add("cyl", [0.11, 0.12, 0.07, 6], r() < 0.5 ? 0x1c1c24 : 0xd8312f, 0, 1.785, 0);
  else if (hat < 0.4) add("sph", [0.128, 7, 5, 0, Math.PI * 2, 0, 1.4], r() < 0.5 ? 0x2a2a30 : 0x6b3a2a, 0, 1.7, 0); // hoodie
  else add("sph", [0.118, 7, 4, 0, Math.PI * 2, 0, 1.3], 0x15110f, 0, 1.71, 0.006);
  const masked = r() < 0.45;
  if (masked) {
    add("box", [0.12, 0.048, 0.02], 0x5aa6e8, 0, 1.65, -0.105); // masker
    mark({ noShell: true, farSkip: true }); // cangkangnya menyatu dengan mata jadi mirip kacamata hitam
  }
  // wajah: mata & mulut datar (hanya dekat kamera)
  const face = (w, h, x, y) => {
    add("flat", [w, h], 0x1d1220, x, y, -0.116);
    mark({ near: true, noShell: true });
  };
  for (const s of [-1, 1]) face(0.026, 0.02, s * 0.038, 1.7);
  if (!masked) face(0.044, armsUp ? 0.032 : 0.011, 0, 1.647); // yang angkat tangan sedang berteriak
  // lengan sepanjang lengan pelari; diangkat nyaris tegak supaya tidak masuk ke tetangga
  for (const s of [-1, 1]) {
    const up = armsUp && (s === 1 || r() < 0.5);
    if (up) add("tube", [0.034, 0.052, 0.55, 5], skin, s * 0.232, 1.66, 0, 0, -s * 0.06);
    else add("tube", [0.058, 0.036, 0.55, 5], shirt, s * 0.228, 1.125, 0, 0, s * 0.05);
    add("box", [0.07, 0.085, 0.07], skin, s * (up ? 0.25 : 0.243), up ? 1.96 : 0.82, 0); // kepalan
    mark({ near: true, noShell: true });
  }
  if (phone) add("box", [0.075, 0.14, 0.02], 0x111111, 0.11, 1.36, -0.16, 0.4, 0);
  return parts;
}

// lod 0 = detail penuh (sama seperti sebelumnya), 1 = sedang, 2 = jauh (kepala ±10 piksel:
// tanpa leher dan masker, tabung segitiga, bola paling kasar)
const LOD_SEG = [(n) => n, (n) => Math.max(5, n - 2), (n) => (n > 5 ? 4 : 3)];
const LOD_SPH = [(w, h) => [w, h], () => [6, 4], () => [4, 3]];
function crowdVariant(plan, lod = 0, shell = false) {
  const geos = plan.filter((p) => (!p.near || lod === 0) && !(p.farSkip && lod === 2) && !(shell && p.noShell)).map((p) => {
    const A = p.args;
    let g;
    if (p.kind === "box") g = new THREE.BoxGeometry(...A);
    else if (p.kind === "flat") g = new THREE.PlaneGeometry(...A).rotateY(Math.PI);
    else if (p.kind === "torso") g = new THREE.LatheGeometry(A.filter((_, i) => lod === 0 || i !== 1).map(([x, y]) => new THREE.Vector2(x, y)), Math.max(4, LOD_SEG[lod](6))).scale(1, 1, 0.7);
    else if (p.kind === "band") g = new THREE.CylinderGeometry(A[0], A[1], A[2], LOD_SEG[lod](A[3]), 1, true).scale(1, 1, 0.7);
    else if (p.kind === "cyl") g = new THREE.CylinderGeometry(A[0], A[1], A[2], LOD_SEG[lod](A[3]));
    // kaki, leher, lengan: tanpa tutup (ujungnya tertanam di badan, kepalan, atau tanah)
    else if (p.kind === "tube") g = new THREE.CylinderGeometry(A[0], A[1], A[2], LOD_SEG[lod](A[3]), 1, true);
    else {
      const [w, h] = LOD_SPH[lod](A[1], A[2]);
      g = new THREE.SphereGeometry(A[0], w, h, ...A.slice(3));
    }
    g.rotateX(p.rx);
    g.rotateZ(p.rz);
    g.translate(p.x, p.y, p.z);
    return colored(g, p.c);
  });
  return mergeVertices(mergeGeometries(geos));
}

// Penonton digabung per potongan jalan (CHUNK meter per sisi), bukan instancing satu
// lintasan penuh: potongan di luar layar tidak digambar sama sekali (frustum culling).
const CHUNK = 12;

function buildCrowd(group, { zFrom, zTo, rows = 3, spread = 0.1, seed = 7, gapAt = null, phonesRatio = 0.12, animated = false, finish = 100 }) {
  // gapAt: [zMax, zMin, side] celah penonton untuk kamera
  const r = rng(seed);
  const variants = [];
  for (let i = 0; i < 18; i++) {
    const plan = crowdPlan(r, i % 3 === 0, i % 4 === 0, i);
    const lods = [0, 1, 2].map((l) => {
      const geo = crowdVariant(plan, l);
      const og = crowdVariant(plan, l, true);
      og.scale(1.12, 1.035, 1.12);
      og.translate(0, -0.02, 0);
      return { geo, og };
    });
    // kotak badan = gabungan semua tingkat detail berikut garis tepinya
    const box = new THREE.Box3();
    for (const l of lods) for (const g of [l.geo, l.og]) { g.computeBoundingBox(); box.union(g.boundingBox); }
    variants.push({ lods, count: 0, box: { minX: box.min.x, maxX: box.max.x, minZ: box.min.z, maxZ: box.max.z } });
  }
  const glows = [];
  const chunks = new Map();
  // tiang spanduk berdiri di antara penonton
  const obstacles = [1.2, -finish].flatMap((z) => [-1, 1].map((side) => ({ x: side * (H + 0.8), z, r: 0.08 })));
  const people = placeCrowd({ r, boxes: variants.map((v) => v.box), zFrom, zTo, rows, rowX: H + 0.36, spread, gapAt, obstacles });
  for (const p of people) {
    const { side, row, x, z, s } = p;
    const v = variants[p.variant];
    const m = new THREE.Matrix4();
    m.compose(new THREE.Vector3(x, row * 0.06, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, p.yaw, 0)), new THREE.Vector3(p.sx, s, s));
    // seed goyang = urutan orang di variannya (sama dengan gl_InstanceID versi instancing dulu)
    const ci = Math.floor((z - zTo) / CHUNK);
    const key = side + ":" + ci;
    if (!chunks.has(key)) chunks.set(key, { side, z0: zTo + ci * CHUNK, people: [] });
    chunks.get(key).people.push({ v, m, row, seed: v.count++ });
    if (r() < phonesRatio) {
      const g = new THREE.Vector3(0.11, 1.36, -0.2).applyMatrix4(m); // layar HP di depan dada
      glows.push([g.x, g.y, g.z]);
    }
  }
  group.userData.crowdPeople = people;
  const mat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toonGradient });
  const omat = new THREE.MeshBasicMaterial({ color: 0x07070d, side: THREE.BackSide });
  if (animated) {
    mat.userData.bob = true;
    addBob(mat);
    addBob(omat);
  }
  const lodChunks = [];
  for (const c of chunks.values()) {
    // baris terdepan (paling dekat jalan) digambar duluan: baris belakang yang tertutup
    // langsung ditolak uji depth, tidak sempat dihitung cahayanya
    c.people.sort((a, b) => a.row - b.row);
    const levels = [0, 1, 2].map((l) => {
      const bm = new THREE.Mesh(bakePeople(c.people, l, "geo", true), mat);
      const om = new THREE.Mesh(bakePeople(c.people, l, "og", false), omat);
      om.userData.outline = true;
      bm.visible = om.visible = l === 0;
      group.add(bm, om);
      return [bm, om];
    });
    lodChunks.push({ x: c.side * (H + 1.3), z0: c.z0, z1: c.z0 + CHUNK, levels, cur: 0 });
  }
  group.userData.crowdLOD = lodChunks;
  const pts = [];
  for (const [x, y, z] of glows) {
    pts.push({ x, y, z, size: 1.0, color: 0xfff6e0, opacity: 0.95 });
    pts.push({ x, y, z: z - 0.05, size: 0.35, color: 0xbfd8ff, opacity: 1 });
  }
  if (pts.length) group.add(glowPoints(pts));
}

// Gabungkan orang-orang satu potongan jadi satu geometri berindeks.
// Atribut ringkas: normal Int8, warna Uint8, seed Uint8.
function bakePeople(people, lod, which, full) {
  let nv = 0;
  let ni = 0;
  for (const p of people) {
    nv += p.v.lods[lod][which].attributes.position.count;
    ni += p.v.lods[lod][which].index.count;
  }
  const pos = new Float32Array(nv * 3);
  const nor = full ? new Int8Array(nv * 3) : null;
  const col = full ? new Uint8Array(nv * 3) : null;
  const seed = new Uint8Array(nv);
  const index = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  const v3 = new THREE.Vector3();
  const nm = new THREE.Matrix3();
  let ov = 0;
  let oi = 0;
  for (const p of people) {
    const g = p.v.lods[lod][which];
    const P = g.attributes.position;
    nm.getNormalMatrix(p.m);
    for (let i = 0; i < P.count; i++) {
      v3.fromBufferAttribute(P, i).applyMatrix4(p.m);
      pos[(ov + i) * 3] = v3.x;
      pos[(ov + i) * 3 + 1] = v3.y;
      pos[(ov + i) * 3 + 2] = v3.z;
      seed[ov + i] = p.seed;
      if (full) {
        v3.fromBufferAttribute(g.attributes.normal, i).applyMatrix3(nm).normalize();
        nor[(ov + i) * 3] = Math.round(v3.x * 127);
        nor[(ov + i) * 3 + 1] = Math.round(v3.y * 127);
        nor[(ov + i) * 3 + 2] = Math.round(v3.z * 127);
        const C = g.attributes.color;
        col[(ov + i) * 3] = Math.round(C.getX(i) * 255);
        col[(ov + i) * 3 + 1] = Math.round(C.getY(i) * 255);
        col[(ov + i) * 3 + 2] = Math.round(C.getZ(i) * 255);
      }
    }
    const I = g.index.array;
    for (let k = 0; k < I.length; k++) index[oi + k] = I[k] + ov;
    ov += P.count;
    oi += I.length;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  if (full) {
    geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3, true));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3, true));
  }
  geo.setAttribute("crowdSeed", new THREE.BufferAttribute(seed, 1));
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  geo.computeBoundingSphere();
  geo.boundingSphere.radius += 0.15; // ruang untuk goyangan penonton
  return geo;
}

// Pilih tingkat detail penonton per potongan menurut jarak ke kamera (meter).
// Di jarak ini kepala penonton tingginya ±10 piksel (layar 780 px), segmen tambahan tidak terlihat.
// Jarak diukur pada FOV acuan 54°; lensa sempit (slow-mo) memperbesar objek, jadi jaraknya dikoreksi.
export const CROWD_LOD_DIST = [20, 40];
const TAN_REF = Math.tan(THREE.MathUtils.degToRad(27));

// Cangkang garis tepi penonton hanya digambar sampai tingkat detail ini (lod < shellLod).
// Kalau pass tinta menyala, siluet penonton jauh sudah tergambar oleh deteksi tepi, jadi
// cangkangnya (hampir separuh segitiga penonton) bisa dilewati.
export function setCrowdShells(scene, shellLod) {
  const list = scene.userData.group?.userData.crowdLOD;
  if (!list) return;
  scene.userData.shellLod = shellLod;
  for (const c of list) c.levels[c.cur][1].visible = c.cur < shellLod;
}

export function updateCrowdLOD(scene, camera) {
  const list = scene.userData.group?.userData.crowdLOD;
  if (!list) return;
  const shellLod = scene.userData.shellLod ?? 3;
  const cx = camera.position.x;
  const cz = camera.position.z;
  const k = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / TAN_REF;
  for (const c of list) {
    const dx = Math.max(0, Math.abs(cx - c.x) - 1.3);
    const dz = cz > c.z1 ? cz - c.z1 : cz < c.z0 ? c.z0 - cz : 0;
    const d = Math.hypot(dx, dz) * k;
    // histeresis 1 m supaya tidak bolak-balik di batas
    let l = c.cur;
    while (l > 0 && d < CROWD_LOD_DIST[l - 1] - 1) l--;
    while (l < 2 && d > CROWD_LOD_DIST[l] + 1) l++;
    if (l !== c.cur) {
      for (const m of c.levels[c.cur]) m.visible = false;
      c.levels[l][0].visible = true;
      c.levels[l][1].visible = l < shellLod;
      c.cur = l;
    }
  }
}

// ---- lingkungan ----
function buildStreet(group, { night, finish = 100, length = finish + 20, gap = null }) {
  const parts = [];
  const add = (g, c, x, y, z, ry = 0) => { g.rotateY(ry); g.translate(x, y, z); parts.push(colored(g, c)); };
  // aspal + tepi + got
  add(new THREE.BoxGeometry(ROAD_W, 0.1, length + 40), night ? 0x2b2d3a : 0x5a5d66, 0, -0.05, -length / 2 + 10);
  for (const s of [-1, 1]) {
    add(new THREE.BoxGeometry(2.2, 0.16, length + 40), night ? 0x3e3a44 : 0x9d978c, s * (H + 1.1), -0.02, -length / 2 + 10);
    add(new THREE.BoxGeometry(0.3, 0.05, length + 40), 0x14141a, s * (H + 0.12), 0.02, -length / 2 + 10);
  }
  // tambalan aspal
  const r = rng(3);
  for (let i = 0; i < 30; i++) add(new THREE.BoxGeometry(0.4 + r() * 1.2, 0.012, 0.4 + r() * 1.6), night ? 0x24252f : 0x4b4e56, (r() - 0.5) * (ROAD_W - 1), 0.004, -r() * length, r());
  // garis kapur start & finis + garis tengah
  add(new THREE.BoxGeometry(ROAD_W - 0.2, 0.012, 0.12), 0xf4f4ee, 0, 0.012, 0);
  add(new THREE.BoxGeometry(ROAD_W - 0.2, 0.012, 0.16), 0xf4f4ee, 0, 0.012, -finish);
  for (let z = -2; z > -finish; z -= 3) add(new THREE.BoxGeometry(0.06, 0.012, 1.2), 0xd9d9cf, 0, 0.011, z);
  // rumah
  const wallsN = [0x6c5f7a, 0x5a6b78, 0x7a5d55, 0x5d7461, 0x77706a, 0x4f5a73];
  const wallsD = [0xe8d9b5, 0xb8d6d0, 0xf0c9a8, 0xcfe0b4, 0xe6e1d6, 0xc5cfe6];
  const windows = [];
  for (const s of [-1, 1]) {
    let z = 15;
    while (z > -length - 20) {
      const w = 4 + r() * 3.5;
      const h = 2.8 + r() * 2.6;
      const x = s * (H + 3.4 + r() * 0.4);
      const col = (night ? wallsN : wallsD)[Math.floor(r() * 6)];
      if (gap && s === gap[2] && z - w < gap[0] + 4 && z > gap[1] - 4) { z -= w; continue; }
      add(new THREE.BoxGeometry(2.6, h, w - 0.2), col, x, h / 2, z - w / 2);
      add(new THREE.BoxGeometry(3.2, 0.25, w + 0.2), night ? 0x3a2b2b : 0x9b4a35, x + s * 0.2, h + 0.1, z - w / 2, 0);
      // atap seng miring
      const roof = new THREE.BoxGeometry(3.4, 0.08, w + 0.3);
      roof.rotateZ(s * -0.25);
      add(roof, night ? 0x4c4f58 : 0xa8aeb5, x + s * 0.1, h + 0.55, z - w / 2);
      // jendela / pintu menghadap jalan
      const nWin = Math.floor(w / 1.6);
      for (let k = 0; k < nWin; k++) {
        const lit = r() < 0.55;
        windows.push([x - s * 1.31, 1.6 + (h > 4.4 && r() < 0.5 ? 1.5 : 0), z - 0.8 - k * 1.6, lit]);
      }
      if (r() < 0.4) add(new THREE.BoxGeometry(0.2, 1.8, 1.0), 0x3a2a22, x - s * 1.3, 0.9, z - w / 2);
      z -= w;
    }
  }
  // tiang listrik + kabel
  const poles = [];
  for (let z = 6; z > -length; z -= 14) {
    for (const s of [-1, 1]) {
      const x = s * (H + 1.9);
      add(new THREE.CylinderGeometry(0.08, 0.1, 7, 6), night ? 0x5a5a62 : 0x8a8a90, x, 3.5, z + s * 3);
      add(new THREE.BoxGeometry(1.2, 0.08, 0.08), 0x3a3a40, x, 6.6, z + s * 3);
      poles.push([x, z + s * 3]);
    }
  }
  const geo = mergeGeometries(parts);
  const mesh = new THREE.Mesh(geo, new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toonGradient }));
  mesh.receiveShadow = true;
  group.add(mesh);
  // kabel listrik melintang & memanjang (semua jadi satu LineSegments)
  const lineMat = new THREE.LineBasicMaterial({ color: 0x0b0b10 });
  const seg = [];
  const strip = (pts) => { for (let i = 0; i < pts.length - 1; i++) seg.push(pts[i], pts[i + 1]); };
  for (const s of [-1, 1]) {
    const ps = poles.filter((p) => Math.sign(p[0]) === s);
    for (let k = 0; k < 3; k++) {
      const pts = [];
      for (let i = 0; i < ps.length - 1; i++) {
        const a = ps[i], b = ps[i + 1];
        for (let t = 0; t <= 1.0001; t += 0.1) pts.push(new THREE.Vector3(a[0] + (k - 1) * 0.4, 6.6 - Math.sin(t * Math.PI) * 0.6, a[1] + (b[1] - a[1]) * t));
      }
      strip(pts);
    }
  }
  for (let i = 0; i < poles.length - 1; i += 3) {
    const a = poles[i];
    const pts = [];
    for (let t = 0; t <= 1.0001; t += 0.1) pts.push(new THREE.Vector3(-a[0] + 2 * a[0] * t, 6.5 - Math.sin(t * Math.PI) * 0.8, a[1] - 1.5 * t));
    strip(pts);
  }
  group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(seg), lineMat));
  // jendela (digabung jadi satu mesh per warna)
  const litGeos = [];
  const darkGeos = [];
  const winGlows = [];
  for (const [x, y, z, lit] of windows) {
    const g = new THREE.PlaneGeometry(0.9, 0.8);
    g.rotateY(x > 0 ? -Math.PI / 2 : Math.PI / 2);
    g.translate(x, y, z);
    (lit ? litGeos : darkGeos).push(g);
    if (lit && night && r() < 0.35) winGlows.push({ x: x * 0.98, y, z, size: 2.2, color: 0xffb45a, opacity: 0.35 });
  }
  if (litGeos.length) group.add(new THREE.Mesh(mergeGeometries(litGeos), new THREE.MeshBasicMaterial({ color: night ? 0xffcf7a : 0x9fb7c9 })));
  if (darkGeos.length) group.add(new THREE.Mesh(mergeGeometries(darkGeos), new THREE.MeshBasicMaterial({ color: night ? 0x1c2030 : 0x5f7487 })));
  if (winGlows.length) group.add(glowPoints(winGlows));
  return { poles };
}

function addBanner(group, statics, text, z, bg = "#ffe600") {
  const tex = textTex(text, { bg, fg: "#111", font: "118px Anton" });
  const b = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_W + 1.6, (ROAD_W + 1.6) / 5.33), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
  b.position.set(0, 3.7, z);
  group.add(b);
  for (const s of [-1, 1]) {
    const pole = new THREE.CylinderGeometry(0.05, 0.05, 4.4, 6);
    pole.translate(s * (H + 0.8), 2.2, z);
    statics.push(colored(pole, 0x2a2a30));
  }
}

function addMotor(group, statics, x, z, ry, color, headlight) {
  const g = new THREE.Group();
  const m = (geo, c, px, py, pz) => { const mm = new THREE.Mesh(geo, toon(c)); mm.position.set(px, py, pz); g.add(mm); return mm; };
  const wheel = new THREE.CylinderGeometry(0.3, 0.3, 0.12, 10);
  wheel.rotateZ(Math.PI / 2);
  m(wheel, 0x151515, 0, 0.3, -0.62);
  m(wheel.clone(), 0x151515, 0, 0.3, 0.62);
  m(new THREE.BoxGeometry(0.32, 0.38, 1.1), color, 0, 0.62, 0);
  m(new THREE.BoxGeometry(0.3, 0.12, 0.6), 0x151515, 0, 0.86, 0.2);
  m(new THREE.BoxGeometry(0.7, 0.05, 0.05), 0x999999, 0, 1.12, -0.6);
  m(new THREE.BoxGeometry(0.26, 0.26, 0.2), color, 0, 0.98, -0.68);
  g.position.set(x, 0, z);
  g.rotation.y = ry;
  g.updateMatrixWorld(true);
  // badan motor dipanggang ke geometri statis (satu draw call untuk semua benda kecil)
  for (const mm of g.children) statics.push(colored(mm.geometry.clone().applyMatrix4(mm.matrixWorld), mm.material.color.getHex()));
  if (headlight) {
    const l = glow(0xffffff, 2.6, 1);
    l.position.set(0, 0.98, -0.82).applyMatrix4(g.matrixWorld);
    group.add(l);
  }
}

// finish: jarak garis finis dari garis start (m); jalan, penonton, dan spanduk mengikuti panjangnya
export function buildArena({ night = true, crowd = true, gap = null, animatedCrowd = false, lamps = 6, finish = 100 } = {}) {
  const group = new THREE.Group();
  const scene = new THREE.Scene();
  scene.add(group);
  const sky = night ? 0x141029 : 0x8fd0ff;
  scene.background = new THREE.Color(sky);
  scene.fog = new THREE.Fog(night ? 0x1d1638 : 0xcfe9ff, night ? 18 : 40, night ? 70 : 160);

  const statics = [];
  buildStreet(group, { night, gap, finish });
  addBanner(group, statics, `BALAP LARI ${finish} METER · GANG MAWAR`, 1.2);
  addBanner(group, statics, "FINIS", -finish, "#ff3b1f");

  if (night) {
    scene.add(new THREE.HemisphereLight(0x6b7bd6, 0x2a1d3a, 1.25));
    const moon = new THREE.DirectionalLight(0x9fb4ff, 1.3);
    moon.position.set(-6, 10, 8);
    moon.castShadow = true;
    moon.shadow.mapSize.set(2048, 2048);
    Object.assign(moon.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 40 });
    scene.add(moon, moon.target);
    scene.userData.sun = moon;
    // lampu jalan oranye
    // hanya `lamps` pertama yang memancarkan cahaya sungguhan (hemat shader); sisanya sampai finis cukup sprite cahaya
    for (let z = 4, i = 0; z > -finish - 8; z -= 12, i++) {
      const s = (Math.round(z / 12) % 2 === 0) ? 1 : -1;
      if (i < lamps) {
        const p = new THREE.PointLight(0xffa24d, 9, 13, 1.6);
        p.position.set(s * (H + 1.2), 4.6, z);
        scene.add(p);
      }
      const lamp = glow(0xffc070, 2.4, 0.9);
      lamp.position.set(s * (H + 1.2), 4.6, z);
      group.add(lamp);
      const arm = new THREE.BoxGeometry(1.0, 0.06, 0.06);
      arm.translate(s * (H + 1.6), 4.75, z);
      statics.push(colored(arm, 0x3a3a40));
    }
    // sorot lampu motor dari garis start ke arah lintasan
    for (const s of [-1, 1]) {
      const sp = new THREE.SpotLight(0xfff4dc, 40, 45, 0.38, 0.6, 1.3);
      sp.position.set(s * 1.4, 1.0, 5.5);
      sp.target.position.set(s * 0.2, 0, -25);
      scene.add(sp, sp.target);
    }
    addMotor(group, statics, -1.4, 5.5, 0, 0x2f6fd8, true);
    addMotor(group, statics, 1.4, 5.6, 0.05, 0x151515, true);
    const moonSpr = glow(0xdfe6ff, 9, 0.9);
    moonSpr.position.set(-14, 22, 20 - finish);
    group.add(moonSpr);
    // bintang
    const r = rng(11);
    const sv = [];
    for (let i = 0; i < 260; i++) sv.push((r() - 0.5) * 300, 25 + r() * 60, 10 - finish - r() * 40);
    const stars = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(sv, 3)), new THREE.PointsMaterial({ color: 0xffffff, size: 0.35, fog: false }));
    group.add(stars);
  } else {
    scene.add(new THREE.HemisphereLight(0xffffff, 0x9d8f78, 1.9));
    const sun = new THREE.DirectionalLight(0xfff1d6, 2.4);
    sun.position.set(-8, 14, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 50 });
    scene.add(sun, sun.target);
    scene.userData.sun = sun;
  }
  // tiang spanduk, lengan lampu, motor: satu mesh (tidak menerima bayangan, sama seperti dulu)
  if (statics.length) group.add(new THREE.Mesh(mergeGeometries(statics), new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toonGradient })));
  if (crowd) {
    buildCrowd(group, { zFrom: 9, zTo: -finish - 8, rows: 3, spread: 0.06, seed: 5, gapAt: gap, animated: animatedCrowd, finish });
  }
  scene.userData.group = group;
  return scene;
}
