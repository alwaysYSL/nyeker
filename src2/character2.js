// Karakter versi 2: bentuk anatomis (otot, sendi halus), wajah ekspresif, baju bertekstur,
// tangan mengepal, kaki telanjang dengan jari. Tetap memakai rig sendi supaya bisa dipose.
import * as THREE from "three";
import { comicMat, INK } from "./comic.js";

const outlineMat = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });

// Cangkang outline: geser vertex sepanjang normal.
function hull(geo, t) {
  const g = geo.clone();
  const pos = g.attributes.position;
  const nor = g.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(i, pos.getX(i) + nor.getX(i) * t, pos.getY(i) + nor.getY(i) * t, pos.getZ(i) + nor.getZ(i) * t);
  }
  return g;
}

function mesh(geo, color, { t = 0.009, map = null } = {}) {
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, comicMat({ color, map }));
  m.castShadow = true;
  if (t > 0) {
    const o = new THREE.Mesh(hull(geo, t), outlineMat);
    o.userData.outline = true;
    m.add(o);
  }
  return m;
}

// Profil lathe ditulis dari atas (y=0) ke bawah (y negatif): [radius, y]
function lathe(profile, color, opts = {}, seg = 14, phiStart = Math.PI / 2) {
  const pts = profile.slice().reverse().map(([r, y]) => new THREE.Vector2(r, y));
  return mesh(new THREE.LatheGeometry(pts, seg, phiStart), color, opts);
}

function ball(r, color, opts) {
  return mesh(new THREE.SphereGeometry(r, 14, 10), color, opts);
}

export function canvasTex(w, h, draw) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// Tekstur jersey: u=0.25 depan, u=0.75 belakang (phiStart = PI/2).
export function jerseyTex(o) {
  return canvasTex(1024, 512, (x, w, h) => {
    x.fillStyle = o.shirtHex;
    x.fillRect(0, 0, w, h);
    if (o.stripes) {
      x.fillStyle = "#ffffff";
      for (let i = 0; i < 16; i++) x.fillRect(i * 64 + 20, 0, 18, h);
    }
    // kerah & ujung lengan
    x.fillStyle = o.trimHex;
    x.fillRect(0, 0, w, 26);
    x.fillRect(0, h - 22, w, 22);
    // nomor & nama punggung
    if (o.number) {
      const cx = w * 0.75;
      x.fillStyle = o.shirtHex;
      x.fillRect(cx - 120, 70, 240, 330);
      x.textAlign = "center";
      x.lineWidth = 14;
      x.strokeStyle = "#1d1220";
      x.fillStyle = "#ffffff";
      x.font = "70px Anton";
      x.strokeText(o.name, cx, 150);
      x.fillText(o.name, cx, 150);
      x.font = "230px Anton";
      x.strokeText(o.number, cx, 380);
      x.fillText(o.number, cx, 380);
      // nomor kecil + logo palsu di dada
      const fx = w * 0.25;
      x.fillStyle = o.shirtHex;
      x.fillRect(fx + 30, 90, 110, 110);
      x.font = "80px Anton";
      x.lineWidth = 8;
      x.strokeText(o.number, fx + 85, 180);
      x.fillText(o.number, fx + 85, 180);
      x.beginPath();
      x.fillStyle = "#ffe600";
      x.moveTo(fx - 110, 100); x.lineTo(fx - 40, 100); x.lineTo(fx - 50, 170); x.lineTo(fx - 75, 195); x.lineTo(fx - 100, 170); x.closePath();
      x.fill();
      x.lineWidth = 6;
      x.stroke();
    }
    // garis lipatan kain (tinta)
    x.strokeStyle = "rgba(29,18,32,.85)";
    x.lineCap = "round";
    const fold = (x0, y0, x1, y1, cx, cy, lw) => { x.lineWidth = lw; x.beginPath(); x.moveTo(x0, y0); x.quadraticCurveTo(cx, cy, x1, y1); x.stroke(); };
    for (const base of [0, 512]) {
      fold(base + 150, 470, base + 230, 330, base + 170, 390, 7);
      fold(base + 360, 480, base + 300, 360, base + 350, 410, 6);
      fold(base + 60, 120, base + 110, 230, base + 60, 180, 5);
      fold(base + 470, 130, base + 420, 240, base + 470, 190, 5);
    }
  });
}

export function shortsTex(o) {
  return canvasTex(512, 256, (x, w, h) => {
    x.fillStyle = o.shortsHex;
    x.fillRect(0, 0, w, h);
    x.fillStyle = o.shortsStripe;
    x.fillRect(0, 0, 24, h);
    x.fillRect(w / 2 - 12, 0, 24, h);
    x.fillStyle = "rgba(0,0,0,.25)";
    x.fillRect(0, 0, w, 20);
    x.strokeStyle = "rgba(29,18,32,.8)";
    x.lineWidth = 5;
    x.beginPath(); x.moveTo(120, 240); x.quadraticCurveTo(150, 160, 130, 90); x.stroke();
    x.beginPath(); x.moveTo(380, 240); x.quadraticCurveTo(350, 170, 370, 110); x.stroke();
  });
}

export const OUTFITS2 = {
  kilat: {
    skin: 0xb9784c, hair: 0x17110e, shirt: 0xe8331f, shirtHex: "#e8331f", trimHex: "#1d1220", stripes: true,
    number: "07", name: "KILAT", shorts: 0x1e1e28, shortsHex: "#1e1e28", shortsStripe: "#ffe600",
    band: 0xffe600, wrist: 0xffe600, hairStyle: "spiky", build: 1.0, sleeves: true,
  },
  bongkeng: {
    skin: 0x8f5c3a, hair: 0xe8c04a, shirt: 0x17171d, shirtHex: "#17171d", trimHex: "#17171d", stripes: false,
    number: "", name: "", shorts: 0x2b6ad6, shortsHex: "#2b6ad6", shortsStripe: "#ffffff",
    band: null, wrist: null, chain: 0xf2c94c, hairStyle: "buzz", build: 1.12, sleeves: false, mustache: true,
  },
  starter: {
    skin: 0xa8714a, hair: 0x17110e, shirt: 0x3a8f5a, shirtHex: "#3a8f5a", trimHex: "#24603b", stripes: false,
    number: "", name: "", shorts: 0x6b5b4b, shortsHex: "#6b5b4b", shortsStripe: "#6b5b4b",
    band: null, wrist: null, hairStyle: "buzz", build: 1.0, sleeves: true, sarung: 0x8a2d55, mustache: true,
  },
};

export function createCharacter2(outfitName = "kilat", { expression = "grit" } = {}) {
  const O = OUTFITS2[outfitName];
  const B = O.build;
  const root = new THREE.Group();
  const J = {};
  const g = () => new THREE.Group();
  const jersey = jerseyTex(O);
  const shortsMap = shortsTex(O);

  const THIGH = 0.43, SHIN = 0.42, UPPER = 0.29, FORE = 0.26, TORSO = 0.5;
  const hipY = THIGH + SHIN + 0.08;

  const pelvis = g();
  pelvis.position.y = hipY;
  root.add(pelvis);
  J.pelvis = pelvis;
  // pinggul / celana
  const hips = lathe([[0.15 * B, 0.06], [0.165 * B, 0.0], [0.17 * B, -0.08], [0.16 * B, -0.12], [0.05, -0.14]], O.shorts, { map: shortsMap });
  hips.scale.z = 0.78;
  pelvis.add(hips);
  if (O.sarung) {
    const sarungTex = canvasTex(256, 256, (x, w, h) => {
      x.fillStyle = "#8a2d55"; x.fillRect(0, 0, w, h);
      x.strokeStyle = "#f2c94c"; x.lineWidth = 6;
      for (let i = 0; i < w; i += 32) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, h); x.stroke(); }
      for (let j = 0; j < h; j += 32) { x.beginPath(); x.moveTo(0, j); x.lineTo(w, j); x.stroke(); }
    });
    const sar = lathe([[0.18, 0.04], [0.22, -0.2], [0.26, -0.5], [0.27, -0.62]], 0xffffff, { map: sarungTex, t: 0.009 });
    sar.scale.z = 0.85;
    pelvis.add(sar);
  }

  // badan
  const spine = g();
  spine.position.y = 0.04;
  pelvis.add(spine);
  J.spine = spine;
  const chest = g();
  chest.position.y = 0.2;
  spine.add(chest);
  J.chest = chest;
  const torsoProfile = O.sleeves
    ? [[0.075, TORSO - 0.2 + 0.05], [0.17 * B, TORSO - 0.2 - 0.02], [0.2 * B, TORSO - 0.2 - 0.1], [0.19 * B, 0.12], [0.165 * B, -0.05], [0.172 * B, -0.2], [0.178 * B, -0.27]]
    : [[0.07, TORSO - 0.2 + 0.03], [0.12 * B, TORSO - 0.2 - 0.03], [0.19 * B, TORSO - 0.2 - 0.1], [0.19 * B, 0.12], [0.165 * B, -0.05], [0.17 * B, -0.2], [0.175 * B, -0.27]];
  const shirt = lathe(torsoProfile, 0xffffff, { map: jersey, t: 0.011 }, 18);
  shirt.scale.z = 0.7;
  chest.add(shirt);
  if (!O.sleeves) {
    // otot dada & bahu terlihat (kaos singlet)
    for (const s of [-1, 1]) {
      const sh = ball(0.075 * B, O.skin);
      sh.scale.set(1.1, 0.8, 0.9);
      sh.position.set(s * 0.19 * B, TORSO - 0.24, 0);
      chest.add(sh);
    }
  }
  if (O.chain) {
    const ch = mesh(new THREE.TorusGeometry(0.09, 0.012, 6, 20), O.chain, { t: 0.004 });
    ch.rotation.x = Math.PI / 2 + 0.5;
    ch.position.set(0, TORSO - 0.26, -0.05);
    chest.add(ch);
  }
  // leher
  const neckMesh = lathe([[0.05, 0.1], [0.055, 0.0], [0.065, -0.05]], O.skin, { t: 0.006 });
  neckMesh.position.y = TORSO - 0.17;
  chest.add(neckMesh);

  // kepala
  const neck = g();
  neck.position.y = TORSO - 0.1;
  chest.add(neck);
  J.neck = neck;
  const HR = 0.112;
  const head = g();
  head.position.y = 0.09;
  neck.add(head);
  const skull = ball(HR, O.skin);
  skull.scale.set(0.9, 1.02, 0.98);
  skull.position.y = HR * 0.35;
  head.add(skull);
  const jaw = ball(HR * 0.78, O.skin);
  jaw.scale.set(0.95, 0.75, 0.9);
  jaw.position.set(0, -HR * 0.25, -HR * 0.12);
  head.add(jaw);
  const nose = mesh(new THREE.ConeGeometry(HR * 0.16, HR * 0.34, 5), O.skin, { t: 0.004 });
  nose.rotation.x = -Math.PI / 2 - 0.4;
  nose.position.set(0, HR * 0.12, -HR * 0.97);
  head.add(nose);
  for (const s of [-1, 1]) {
    const ear = ball(HR * 0.22, O.skin, { t: 0.004 });
    ear.scale.set(0.45, 1, 0.7);
    ear.position.set(s * HR * 0.9, HR * 0.2, HR * 0.05);
    head.add(ear);
  }
  // wajah: mata, alis, mulut (bentuk datar hitam-putih ala komik)
  const black = new THREE.MeshBasicMaterial({ color: INK });
  const white = new THREE.MeshBasicMaterial({ color: 0xfdf8ee });
  const faceZ = -HR * 0.9;
  for (const s of [-1, 1]) {
    const sclera = new THREE.Mesh(new THREE.CircleGeometry(HR * 0.2, 10), white);
    sclera.scale.set(1.25, expression === "grit" ? 0.62 : 0.85, 1);
    sclera.position.set(s * HR * 0.38, HR * 0.38, faceZ - 0.012);
    sclera.rotation.y = Math.PI + s * 0.35;
    head.add(sclera);
    const iris = new THREE.Mesh(new THREE.CircleGeometry(HR * 0.1, 10), black);
    iris.position.set(s * HR * 0.36, HR * 0.37, faceZ - 0.017);
    iris.rotation.y = Math.PI + s * 0.35;
    head.add(iris);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(HR * 0.55, HR * 0.07, 0.01), black);
    lid.position.set(s * HR * 0.38, HR * 0.5, faceZ - 0.01);
    lid.rotation.set(0, s * 0.35, s * -0.18);
    head.add(lid);
    const brow = mesh(new THREE.BoxGeometry(HR * 0.55, HR * 0.13, HR * 0.12), O.hairStyle === "buzz" ? 0x2a1a10 : O.hair, { t: 0 });
    brow.position.set(s * HR * 0.38, HR * 0.68, faceZ + 0.005);
    brow.rotation.set(0, s * 0.35, s * (expression === "grit" ? -0.38 : -0.12));
    head.add(brow);
  }
  if (expression === "grit" || expression === "shout") {
    const m = new THREE.Mesh(new THREE.CircleGeometry(HR * 0.28, 12), black);
    m.scale.set(1.2, expression === "shout" ? 0.9 : 0.45, 1);
    m.position.set(0, -HR * 0.32, -HR * 0.86);
    m.rotation.y = Math.PI;
    m.userData.baseY = m.scale.y;
    head.add(m);
    J.mouth = m; // anim.js membuka mulut (skala tinggi) saat ngebut / ngos-ngosan
    const teeth = new THREE.Mesh(new THREE.PlaneGeometry(HR * 0.5, HR * 0.1), white);
    teeth.position.set(0, -HR * 0.27, -HR * 0.875);
    teeth.rotation.y = Math.PI;
    head.add(teeth);
  } else {
    const m = new THREE.Mesh(new THREE.BoxGeometry(HR * 0.4, HR * 0.05, 0.01), black);
    m.position.set(0, -HR * 0.33, -HR * 0.86);
    m.rotation.z = 0.08;
    head.add(m);
  }
  if (O.mustache) {
    const mus = mesh(new THREE.BoxGeometry(HR * 0.62, HR * 0.08, HR * 0.08), 0x2a1a10, { t: 0 });
    mus.position.set(0, -HR * 0.13, -HR * 0.9);
    head.add(mus);
  }
  // rambut
  if (O.hairStyle === "spiky") {
    const cap = mesh(new THREE.SphereGeometry(HR * 1.06, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52), O.hair, { t: 0.007 });
    cap.position.set(0, HR * 0.42, HR * 0.06);
    cap.rotation.x = 0.38;
    head.add(cap);
    const r = (i) => Math.sin(i * 12.9898) * 0.5 + 0.5;
    for (let i = 0; i < 14; i++) {
      const a = -0.9 + (i / 13) * 1.8; // dari kiri ke kanan
      const row = i % 3;
      const sp = mesh(new THREE.ConeGeometry(HR * (0.26 - row * 0.04), HR * (0.85 + r(i) * 0.35), 5), O.hair, { t: 0.006 });
      sp.position.set(Math.sin(a) * HR * 0.75, HR * (1.05 + row * 0.12), HR * (-0.25 + row * 0.35) + Math.cos(a) * HR * 0.2);
      sp.rotation.set(1.2 + row * 0.25 + r(i + 3) * 0.2, 0, -Math.sin(a) * 0.8);
      head.add(sp);
    }
    // poni depan
    for (const [x, rz] of [[-0.4, 0.5], [0.05, -0.1], [0.42, -0.6]]) {
      const f = mesh(new THREE.ConeGeometry(HR * 0.18, HR * 0.4, 4), O.hair, { t: 0.005 });
      f.position.set(x * HR, HR * 1.12, -HR * 0.82);
      f.rotation.set(-1.9, 0, rz);
      head.add(f);
    }
  } else {
    const cap = mesh(new THREE.SphereGeometry(HR * 1.02, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.46), O.hair, { t: 0.005 });
    cap.position.y = HR * 0.38;
    cap.rotation.x = -0.15;
    head.add(cap);
  }
  if (O.band) {
    const band = mesh(new THREE.CylinderGeometry(HR * 1.0, HR * 1.0, HR * 0.24, 16, 1, true), O.band, { t: 0.005 });
    band.position.y = HR * 0.82;
    band.rotation.x = -0.2;
    head.add(band);
    // ekor ikat kepala berkibar (dua segmen)
    J.tails = [];
    for (const [dx, a] of [[-0.03, 0.25], [0.03, -0.15]]) {
      const t1 = g();
      t1.position.set(dx, HR * 0.86, HR * 0.95);
      t1.rotation.set(-0.35, a, 0);
      head.add(t1);
      const s1 = mesh(new THREE.BoxGeometry(0.05, 0.012, 0.16), O.band, { t: 0.004 });
      s1.position.z = 0.08;
      t1.add(s1);
      const t2 = g();
      t2.position.z = 0.16;
      t2.rotation.set(0.5, a * 1.5, 0.3);
      t1.add(t2);
      const s2 = mesh(new THREE.BoxGeometry(0.045, 0.012, 0.14), O.band, { t: 0.004 });
      s2.position.z = 0.07;
      t2.add(s2);
      J.tails.push({ t1, t2, a });
    }
    J.bandTail = head;
  }
  J.head = head;

  // lengan
  for (const side of ["L", "R"]) {
    const s = side === "L" ? -1 : 1;
    const shoulder = g();
    shoulder.position.set(s * 0.215 * B, TORSO - 0.28, 0);
    chest.add(shoulder);
    shoulder.add(ball(0.058 * B, O.sleeves ? O.shirt : O.skin, { t: 0 }));
    const upper = lathe([[0.056 * B, 0], [0.06 * B, -0.07], [0.05 * B, -0.18], [0.042 * B, -UPPER]], O.skin);
    shoulder.add(upper);
    if (O.sleeves) {
      const sl = lathe([[0.072 * B, 0.03], [0.075 * B, -0.06], [0.07 * B, -0.13]], O.shirt, { t: 0.008 });
      shoulder.add(sl);
      const cuff = lathe([[0.071 * B, -0.12], [0.071 * B, -0.135]], 0x1d1220, { t: 0 });
      shoulder.add(cuff);
    }
    const elbow = g();
    elbow.position.y = -UPPER;
    shoulder.add(elbow);
    elbow.add(ball(0.043 * B, O.skin, { t: 0 })); // tanpa cangkang: tidak ada cincin tinta di sendi
    elbow.add(lathe([[0.043 * B, 0], [0.047 * B, -0.06], [0.036 * B, -0.18], [0.03 * B, -FORE]], O.skin));
    if (side === "L" && O.wrist) {
      const wb = lathe([[0.04, -FORE + 0.06], [0.04, -FORE + 0.01]], O.wrist, { t: 0.005 });
      elbow.add(wb);
    }
    // tangan mengepal
    const hand = g();
    hand.position.y = -FORE - 0.01;
    elbow.add(hand);
    const fist = mesh(new THREE.SphereGeometry(0.047, 10, 8).scale(0.9, 1.15, 0.85), O.skin, { t: 0.006 });
    fist.position.set(0, -0.047, -0.008);
    hand.add(fist);
    const thumb = mesh(new THREE.CapsuleGeometry(0.014, 0.035, 3, 6), O.skin, { t: 0.004 });
    thumb.position.set(-s * 0.03, -0.06, -0.035);
    thumb.rotation.z = s * 0.9;
    hand.add(thumb);
    J["shoulder" + side] = shoulder;
    J["elbow" + side] = elbow;
    J["hand" + side] = hand;
  }

  // kaki telanjang
  for (const side of ["L", "R"]) {
    const s = side === "L" ? -1 : 1;
    const hip = g();
    hip.position.set(s * 0.09 * B, -0.07, 0);
    pelvis.add(hip);
    hip.add(lathe([[0.085 * B, 0.02], [0.092 * B, -0.07], [0.085 * B, -0.2], [0.066 * B, -0.34], [0.055 * B, -THIGH]], O.skin));
    // pipa celana pendek lebar
    hip.add(lathe([[0.1 * B, 0.03], [0.108 * B, -0.1], [0.118 * B, -0.2]], O.shorts, { map: shortsMap, t: 0.009 }));
    const knee = g();
    knee.position.y = -THIGH;
    hip.add(knee);
    knee.add(ball(0.055 * B, O.skin, { t: 0 }));
    knee.add(lathe([[0.054 * B, 0], [0.064 * B, -0.09], [0.058 * B, -0.17], [0.04 * B, -0.32], [0.034 * B, -SHIN]], O.skin));
    const ankle = g();
    ankle.position.y = -SHIN;
    knee.add(ankle);
    ankle.add(ball(0.036, O.skin, { t: 0 }));
    const foot = g();
    ankle.add(foot);
    const sole = mesh(new THREE.BoxGeometry(0.085, 0.05, 0.2), O.skin, { t: 0.006 });
    sole.position.set(0, -0.045, -0.06);
    foot.add(sole);
    const heel = ball(0.035, O.skin, { t: 0.005 });
    heel.position.set(0, -0.045, 0.03);
    foot.add(heel);
    for (let k = 0; k < 5; k++) {
      const toe = ball(k === 0 ? 0.017 : 0.012, O.skin, { t: 0.003 });
      toe.position.set(s * (-0.03 + k * 0.015), -0.055, -0.165 + Math.abs(k - 0.5) * 0.004);
      foot.add(toe);
    }
    J["hip" + side] = hip;
    J["knee" + side] = knee;
    J["ankle" + side] = ankle;
  }

  root.userData.joints = J;
  root.userData.hipY = hipY;
  return root;
}

// x positif: lengan/paha ke depan; lutut/siku menekuk dengan nilai negatif/positif sesuai arah.
// spine/chest negatif = condong ke depan.
const POSES2 = {
  stand: { hipL: [0.05, 0, 0.04], hipR: [-0.03, 0, -0.04], shoulderL: [0.1, 0, -0.12], shoulderR: [-0.05, 0, 0.14], elbowL: [0.25, 0, 0], elbowR: [0.15, 0, 0], neck: [0, -0.2, 0] },
  sprint: {
    rootY: 0.06, pelvisRot: [0, -0.18, 0.04], spine: [-0.28, 0.1, 0], chest: [-0.12, 0.22, -0.04], neck: [0.32, -0.25, 0.04],
    hipL: [1.35, 0, 0.04], kneeL: [-1.6, 0, 0], ankleL: [0.55, 0, 0],
    hipR: [-0.62, 0, -0.03], kneeR: [-0.75, 0, 0], ankleR: [-0.7, 0, 0],
    shoulderL: [-1.05, 0.1, 0.18], elbowL: [1.3, 0, 0], shoulderR: [1.45, -0.2, -0.2], elbowR: [1.65, 0, 0],
  },
  lean: {
    rootY: 0.0, pelvisRot: [0, 0, 0], spine: [-0.55, 0, 0], chest: [-0.35, 0.05, 0], neck: [0.55, 0, 0],
    hipL: [1.05, 0, 0.05], kneeL: [-0.85, 0, 0], ankleL: [0.2, 0, 0], hipR: [-0.95, 0, -0.05], kneeR: [-0.35, 0, 0], ankleR: [-0.8, 0, 0],
    shoulderL: [-0.75, 0, -0.3], elbowL: [0.4, 0, 0], shoulderR: [-0.85, 0, 0.3], elbowR: [0.35, 0, 0],
  },
  victory: {
    spine: [0.1, 0, 0], chest: [0.08, -0.1, 0], neck: [0.3, 0.1, 0], hipL: [0.1, 0, 0.12], hipR: [-0.08, 0, -0.1], kneeL: [-0.2, 0, 0],
    shoulderL: [0.2, 0, -2.55], elbowL: [0.9, 0, -0.2], shoulderR: [0.25, 0, 2.6], elbowR: [0.9, 0, 0.2],
  },
  ready: {
    rootY: -0.09, spine: [-0.5, 0.05, 0], chest: [-0.15, 0, 0], neck: [0.55, 0, 0],
    hipL: [0.75, 0, 0], kneeL: [-1.05, 0, 0], ankleL: [0.3, 0, 0], hipR: [-0.3, 0, 0], kneeR: [-0.55, 0, 0], ankleR: [-0.25, 0, 0],
    shoulderL: [-0.3, 0, -0.16], elbowL: [1.0, 0, 0], shoulderR: [1.0, 0, 0.16], elbowR: [1.3, 0, 0],
  },
  smug: {
    spine: [0.06, 0, 0], neck: [0.12, 0.35, 0], hipL: [0.08, 0, 0.1], hipR: [-0.05, 0, -0.06], kneeL: [-0.15, 0, 0],
    shoulderL: [0.0, 0, -0.55], elbowL: [2.2, 0.4, 0], shoulderR: [0.0, 0, 0.55], elbowR: [2.2, -0.4, 0],
  },
};

// Pose cermin (kiri-kanan ditukar) untuk variasi langkah.
function mirror(P) {
  const out = {};
  for (const [k, v] of Object.entries(P)) {
    const key = k.endsWith("L") ? k.slice(0, -1) + "R" : k.endsWith("R") ? k.slice(0, -1) + "L" : k;
    out[key] = Array.isArray(v) ? [v[0], -v[1], -v[2]] : v;
  }
  return out;
}
POSES2.sprint2 = mirror(POSES2.sprint);
POSES2.tired = {
  rootY: -0.05, spine: [-0.75, 0, 0], chest: [-0.2, 0, 0], neck: [0.35, 0, 0],
  hipL: [0.45, 0, 0.12], kneeL: [-0.55, 0, 0], hipR: [0.35, 0, -0.12], kneeR: [-0.45, 0, 0],
  shoulderL: [0.55, 0, -0.14], elbowL: [0.25, 0, 0], shoulderR: [0.5, 0, 0.14], elbowR: [0.25, 0, 0],
};
POSES2.flag = { spine: [0.05, 0, 0], neck: [0.1, -0.3, 0], shoulderR: [0.1, 0, 2.6], elbowR: [0.3, 0, 0.3], shoulderL: [0.3, 0, -0.25], elbowL: [1.2, 0, 0] };
POSES2.cheer = { spine: [0.08, 0, 0], neck: [0.3, 0, 0], shoulderL: [0.2, 0, -2.4], shoulderR: [0.2, 0, 2.4], elbowL: [0.6, 0, -0.3], elbowR: [0.6, 0, 0.3], hipL: [0.1, 0, 0.1] };

export function setPose2(ch, name) {
  const P = POSES2[name] || POSES2.stand;
  const J = ch.userData.joints;
  for (const k of ["spine", "chest", "neck", "hipL", "hipR", "kneeL", "kneeR", "ankleL", "ankleR", "shoulderL", "shoulderR", "elbowL", "elbowR"]) J[k].rotation.set(0, 0, 0);
  J.pelvis.rotation.set(...(P.pelvisRot || [0, 0, 0]));
  J.pelvis.position.y = ch.userData.hipY + (P.rootY || 0);
  for (const [k, v] of Object.entries(P)) if (J[k] && Array.isArray(v)) J[k].rotation.set(v[0], v[1], v[2]);
}
