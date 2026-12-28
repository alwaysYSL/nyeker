// Arena balap lari: jalan gang malam hari, dinding penonton, rumah, tiang listrik, lampu HP.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/BufferGeometryUtils.js";
import { toonGradient, toon } from "./character.js";
import { addBob } from "../src2/comic.js";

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

function crowdVariant(r, armsUp, phone) {
  const shirt = SHIRTS[Math.floor(r() * SHIRTS.length)];
  const skin = SKINS[Math.floor(r() * SKINS.length)];
  const pants = r() < 0.5 ? 0x22222a : 0x3d4a66;
  const parts = [];
  const add = (g, c, x, y, z, rx = 0, rz = 0) => {
    g.rotateX(rx); g.rotateZ(rz); g.translate(x, y, z);
    parts.push(colored(g, c));
  };
  for (const s of [-1, 1]) add(new THREE.CylinderGeometry(0.07, 0.065, 0.8, 6), pants, s * 0.09, 0.4, 0);
  add(new THREE.CylinderGeometry(0.2, 0.17, 0.62, 7), shirt, 0, 1.1, 0);
  add(new THREE.SphereGeometry(0.15, 8, 6), skin, 0, 1.58, 0);
  const hat = r();
  if (hat < 0.25) add(new THREE.CylinderGeometry(0.15, 0.16, 0.09, 8), r() < 0.5 ? 0x1c1c24 : 0xd8312f, 0, 1.7, 0);
  else if (hat < 0.4) add(new THREE.SphereGeometry(0.17, 8, 6, 0, Math.PI * 2, 0, 1.4), r() < 0.5 ? 0x2a2a30 : 0x6b3a2a, 0, 1.6, 0); // hoodie
  else add(new THREE.SphereGeometry(0.155, 8, 5, 0, Math.PI * 2, 0, 1.3), 0x15110f, 0, 1.62, 0.01);
  if (r() < 0.45) add(new THREE.BoxGeometry(0.16, 0.06, 0.02), 0x5aa6e8, 0, 1.54, -0.14); // masker
  for (const s of [-1, 1]) {
    const up = armsUp && (s === 1 || r() < 0.5);
    if (up) add(new THREE.CylinderGeometry(0.05, 0.05, 0.55, 5), skin, s * 0.26, 1.62, -0.05, 0, s * -0.35);
    else add(new THREE.CylinderGeometry(0.05, 0.05, 0.55, 5), shirt, s * 0.24, 1.05, -0.06, 0.3, s * 0.12);
  }
  if (phone) add(new THREE.BoxGeometry(0.08, 0.15, 0.02), 0x111111, 0.18, 1.32, -0.3, 0.5, 0);
  return mergeGeometries(parts);
}

function buildCrowd(group, { zFrom, zTo, rows = 3, density = 2.4, seed = 7, gapAt = null, phonesRatio = 0.12, animated = false }) {
  // gapAt: [zMax, zMin, side] celah penonton untuk kamera
  const r = rng(seed);
  const variants = [];
  for (let i = 0; i < 18; i++) variants.push({ geo: crowdVariant(r, i % 3 === 0, i % 4 === 0), list: [] });
  const glows = [];
  for (const side of [-1, 1]) {
    for (let row = 0; row < rows; row++) {
      const n = Math.floor((zFrom - zTo) * density * (1 - row * 0.15));
      for (let i = 0; i < n; i++) {
        const z = zTo + r() * (zFrom - zTo);
        if (gapAt && side === gapAt[2] && z < gapAt[0] && z > gapAt[1]) continue;
        const x = side * (H + 0.35 + row * 0.55 + r() * 0.35 - (row === 0 ? (r() < 0.2 ? 0.3 : 0) : 0));
        const v = variants[Math.floor(r() * variants.length)];
        const m = new THREE.Matrix4();
        const s = 0.9 + r() * 0.18 + row * 0.03;
        m.compose(new THREE.Vector3(x, row * 0.06, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, side * Math.PI / 2 + (r() - 0.5) * 0.9, 0)), new THREE.Vector3(s, s, s));
        v.list.push(m);
        if (r() < phonesRatio) glows.push([x - side * 0.25, 1.35 * s + row * 0.06, z - 0.1]);
      }
    }
  }
  const mat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toonGradient });
  const omat = new THREE.MeshBasicMaterial({ color: 0x07070d, side: THREE.BackSide });
  if (animated) {
    mat.userData.bob = true;
    addBob(mat);
    addBob(omat);
  }
  for (const v of variants) {
    if (!v.list.length) continue;
    const im = new THREE.InstancedMesh(v.geo, mat, v.list.length);
    const og = v.geo.clone();
    og.scale(1.12, 1.035, 1.12);
    og.translate(0, -0.02, 0);
    const io = new THREE.InstancedMesh(og, omat, v.list.length);
    v.list.forEach((m, i) => { im.setMatrixAt(i, m); io.setMatrixAt(i, m); });
    group.add(im, io);
  }
  const pts = [];
  for (const [x, y, z] of glows) {
    pts.push({ x, y, z, size: 1.0, color: 0xfff6e0, opacity: 0.95 });
    pts.push({ x, y, z: z - 0.05, size: 0.35, color: 0xbfd8ff, opacity: 1 });
  }
  if (pts.length) group.add(glowPoints(pts));
}

// ---- lingkungan ----
function buildStreet(group, { night, length = 120, gap = null }) {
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
  add(new THREE.BoxGeometry(ROAD_W - 0.2, 0.012, 0.16), 0xf4f4ee, 0, 0.012, -100);
  for (let z = -2; z > -100; z -= 3) add(new THREE.BoxGeometry(0.06, 0.012, 1.2), 0xd9d9cf, 0, 0.011, z);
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
  // kabel listrik melintang & memanjang
  const lineMat = new THREE.LineBasicMaterial({ color: 0x0b0b10 });
  for (const s of [-1, 1]) {
    const ps = poles.filter((p) => Math.sign(p[0]) === s);
    for (let k = 0; k < 3; k++) {
      const pts = [];
      for (let i = 0; i < ps.length - 1; i++) {
        const a = ps[i], b = ps[i + 1];
        for (let t = 0; t <= 1.0001; t += 0.1) pts.push(new THREE.Vector3(a[0] + (k - 1) * 0.4, 6.6 - Math.sin(t * Math.PI) * 0.6, a[1] + (b[1] - a[1]) * t));
      }
      group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lineMat));
    }
  }
  for (let i = 0; i < poles.length - 1; i += 3) {
    const a = poles[i];
    const pts = [];
    for (let t = 0; t <= 1.0001; t += 0.1) pts.push(new THREE.Vector3(-a[0] + 2 * a[0] * t, 6.5 - Math.sin(t * Math.PI) * 0.8, a[1] - 1.5 * t));
    group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lineMat));
  }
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

function addBanner(group, text, z, bg = "#ffe600") {
  const tex = textTex(text, { bg, fg: "#111", font: "118px Anton" });
  const b = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_W + 1.6, (ROAD_W + 1.6) / 5.33), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
  b.position.set(0, 3.7, z);
  group.add(b);
  for (const s of [-1, 1]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 4.4, 6), toon(0x2a2a30));
    pole.position.set(s * (H + 0.8), 2.2, z);
    group.add(pole);
  }
}

function addMotor(group, x, z, ry, color, headlight) {
  const g = new THREE.Group();
  const m = (geo, c, px, py, pz) => { const mm = new THREE.Mesh(geo, toon(c)); mm.position.set(px, py, pz); g.add(mm); return mm; };
  const wheel = new THREE.CylinderGeometry(0.3, 0.3, 0.12, 10);
  wheel.rotateZ(Math.PI / 2);
  m(wheel, 0x151515, 0, 0.3, -0.62);
  m(wheel, 0x151515, 0, 0.3, 0.62);
  m(new THREE.BoxGeometry(0.32, 0.38, 1.1), color, 0, 0.62, 0);
  m(new THREE.BoxGeometry(0.3, 0.12, 0.6), 0x151515, 0, 0.86, 0.2);
  m(new THREE.BoxGeometry(0.7, 0.05, 0.05), 0x999999, 0, 1.12, -0.6);
  m(new THREE.BoxGeometry(0.26, 0.26, 0.2), color, 0, 0.98, -0.68);
  if (headlight) {
    const l = glow(0xffffff, 2.6, 1);
    l.position.set(0, 0.98, -0.82);
    g.add(l);
  }
  g.position.set(x, 0, z);
  g.rotation.y = ry;
  group.add(g);
  return g;
}

export function buildArena({ night = true, crowd = true, gap = null, animatedCrowd = false, lamps = 6 } = {}) {
  const group = new THREE.Group();
  const scene = new THREE.Scene();
  scene.add(group);
  const sky = night ? 0x141029 : 0x8fd0ff;
  scene.background = new THREE.Color(sky);
  scene.fog = new THREE.Fog(night ? 0x1d1638 : 0xcfe9ff, night ? 18 : 40, night ? 70 : 160);

  buildStreet(group, { night, gap });
  addBanner(group, "BALAP LARI 100 METER · GANG MAWAR", 1.2);
  addBanner(group, "FINIS", -100, "#ff3b1f");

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
    for (let z = 4, i = 0; z > -60 && i < lamps; z -= 12, i++) {
      const s = (Math.round(z / 12) % 2 === 0) ? 1 : -1;
      const p = new THREE.PointLight(0xffa24d, 9, 13, 1.6);
      p.position.set(s * (H + 1.2), 4.6, z);
      scene.add(p);
      const lamp = glow(0xffc070, 2.4, 0.9);
      lamp.position.copy(p.position);
      group.add(lamp);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.06, 0.06), toon(0x3a3a40));
      arm.position.set(s * (H + 1.6), 4.75, z);
      group.add(arm);
    }
    // sorot lampu motor dari garis start ke arah lintasan
    for (const s of [-1, 1]) {
      const sp = new THREE.SpotLight(0xfff4dc, 40, 45, 0.38, 0.6, 1.3);
      sp.position.set(s * 1.4, 1.0, 5.5);
      sp.target.position.set(s * 0.2, 0, -25);
      scene.add(sp, sp.target);
    }
    addMotor(group, -1.4, 5.5, 0, 0x2f6fd8, true);
    addMotor(group, 1.4, 5.6, 0.05, 0x151515, true);
    const moonSpr = glow(0xdfe6ff, 9, 0.9);
    moonSpr.position.set(-14, 22, -80);
    group.add(moonSpr);
    // bintang
    const r = rng(11);
    const sv = [];
    for (let i = 0; i < 260; i++) sv.push((r() - 0.5) * 300, 25 + r() * 60, -90 - r() * 40);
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
  if (crowd) {
    buildCrowd(group, { zFrom: 9, zTo: -108, rows: 3, density: 2.3, seed: 5, gapAt: gap, animated: animatedCrowd });
  }
  scene.userData.group = group;
  return scene;
}
