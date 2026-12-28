// Karakter cel-shaded dengan rig sederhana (sendi bisa diputar) dan outline tebal.
import * as THREE from "three";

const gradient = (() => {
  const data = new Uint8Array([70, 70, 70, 255, 160, 160, 160, 255, 255, 255, 255, 255]);
  const t = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
})();
export const toonGradient = gradient;

const matCache = new Map();
export function toon(color) {
  if (!matCache.has(color)) matCache.set(color, new THREE.MeshToonMaterial({ color, gradientMap: gradient }));
  return matCache.get(color);
}
const outlineMat = new THREE.MeshBasicMaterial({ color: 0x0a0a12, side: THREE.BackSide });

function part(geo, color, outline = 0.035) {
  const m = new THREE.Mesh(geo, toon(color));
  m.castShadow = true;
  if (outline > 0) {
    const o = new THREE.Mesh(geo, outlineMat);
    geo.computeBoundingSphere();
    const r = geo.boundingSphere.radius || 0.1;
    o.scale.setScalar(1 + outline / r);
    o.position.copy(geo.boundingSphere.center).multiplyScalar(-(outline / r));
    m.add(o);
  }
  return m;
}

function capsule(r, len, color, outline) {
  const g = new THREE.CapsuleGeometry(r, len, 4, 8);
  g.translate(0, -len / 2 - r * 0.6, 0); // menggantung ke bawah dari sendi
  return part(g, color, outline);
}

// style: "toon" (proporsi remaja anime), "chunky" (kepala besar arcade), "lowpoly"
export const STYLES = {
  toon: { head: 0.19, torsoH: 0.5, upper: 0.3, fore: 0.27, thigh: 0.42, shin: 0.4, limbR: 0.055, outline: 0.022, seg: 10 },
  chunky: { head: 0.3, torsoH: 0.42, upper: 0.22, fore: 0.2, thigh: 0.3, shin: 0.28, limbR: 0.085, outline: 0.03, seg: 10 },
  lowpoly: { head: 0.2, torsoH: 0.5, upper: 0.3, fore: 0.27, thigh: 0.42, shin: 0.4, limbR: 0.06, outline: 0, seg: 5 },
};

export const OUTFITS = {
  kilat: { skin: 0xc68a5a, hair: 0x15110f, shirt: 0xff3b1f, shirt2: 0xffffff, shorts: 0x18181f, band: 0xffe600, number: "07", name: "KILAT", hairStyle: "spike" },
  bongkeng: { skin: 0x9c6a45, hair: 0xe9c24a, shirt: 0x15151c, shirt2: 0x15151c, shorts: 0x2f6fd8, band: null, number: "", name: "", hairStyle: "buzz", tank: true },
  starter: { skin: 0xb37b52, hair: 0x15110f, shirt: 0x3a8f5a, shirt2: 0x3a8f5a, shorts: 0x6b5b4b, band: null, hairStyle: "short", sarung: true },
};

function numberTexture(num, name, bg, fg) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const x = c.getContext("2d");
  x.fillStyle = bg;
  x.fillRect(0, 0, 256, 256);
  x.fillStyle = fg;
  x.textAlign = "center";
  x.font = "64px Anton";
  x.fillText(name, 128, 82);
  x.font = "150px Anton";
  x.fillText(num, 128, 228);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createCharacter(styleName = "toon", outfitName = "kilat") {
  const S = STYLES[styleName];
  const O = OUTFITS[outfitName];
  const ol = S.outline;
  const root = new THREE.Group();
  const J = {};

  const hipY = S.thigh + S.shin + 0.12;
  const pelvis = new THREE.Group();
  pelvis.position.y = hipY;
  root.add(pelvis);
  J.pelvis = pelvis;

  // celana pendek
  const shorts = part(new THREE.CylinderGeometry(0.17, 0.19, 0.2, S.seg), O.shorts, ol);
  shorts.position.y = -0.02;
  pelvis.add(shorts);

  // badan
  const spine = new THREE.Group();
  spine.position.y = 0.06;
  pelvis.add(spine);
  J.spine = spine;
  const torsoGeo = new THREE.CylinderGeometry(0.2, 0.16, S.torsoH, S.seg);
  torsoGeo.translate(0, S.torsoH / 2, 0);
  const torso = part(torsoGeo, O.shirt, ol);
  if (styleName === "chunky") torso.scale.set(1.15, 1, 1.05);
  spine.add(torso);
  if (!O.tank && O.shirt2 !== O.shirt) {
    // strip jersey
    for (const x of [-0.07, 0.07]) {
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.04, S.torsoH * 0.96, 0.36), toon(O.shirt2));
      st.position.set(x, S.torsoH / 2, 0);
      spine.add(st);
    }
  }
  if (O.number) {
    const tex = numberTexture(O.number, O.name, "#ff3b1f", "#ffffff");
    const back = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.26), new THREE.MeshBasicMaterial({ map: tex }));
    back.position.set(0, S.torsoH * 0.55, 0.185);
    spine.add(back);
  }
  if (O.sarung) {
    const sar = part(new THREE.CylinderGeometry(0.2, 0.26, 0.55, S.seg), 0x7a2a4a, ol);
    sar.position.y = -0.3;
    pelvis.add(sar);
  }

  // kepala
  const neck = new THREE.Group();
  neck.position.y = S.torsoH + 0.02;
  spine.add(neck);
  J.neck = neck;
  const headGeo = styleName === "lowpoly" ? new THREE.IcosahedronGeometry(S.head, 0) : new THREE.SphereGeometry(S.head, 14, 10);
  headGeo.translate(0, S.head * 0.95, 0);
  const head = part(headGeo, O.skin, ol);
  head.scale.set(0.92, 1.05, 0.95);
  neck.add(head);
  // rambut
  const hairCol = O.hair;
  if (O.hairStyle === "spike") {
    const cap = part(new THREE.SphereGeometry(S.head * 1.04, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), hairCol, ol);
    cap.position.y = S.head * 1.0;
    cap.rotation.x = -0.25;
    neck.add(cap);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 1.4 - Math.PI * 0.2;
      const sp = part(new THREE.ConeGeometry(S.head * 0.28, S.head * 0.75, 4), hairCol, ol * 0.6);
      sp.position.set(Math.sin(a) * S.head * 0.55, S.head * 1.75, Math.cos(a) * S.head * 0.55 + S.head * 0.2);
      sp.rotation.set(0.9 + Math.cos(a) * 0.3, 0, -Math.sin(a) * 0.6);
      neck.add(sp);
    }
  } else {
    const cap = part(new THREE.SphereGeometry(S.head * (O.hairStyle === "buzz" ? 1.01 : 1.05), 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), hairCol, ol);
    cap.position.y = S.head * 0.98;
    neck.add(cap);
  }
  if (O.band) {
    const band = part(new THREE.TorusGeometry(S.head * 0.93, S.head * 0.12, 6, 16), O.band, ol * 0.5);
    band.rotation.x = Math.PI / 2 - 0.15;
    band.position.y = S.head * 1.42;
    neck.add(band);
    // ekor ikat kepala berkibar
    for (const [dx, rz] of [[-0.03, 0.5], [0.04, 0.25]]) {
      const tail = part(new THREE.BoxGeometry(0.05, 0.02, 0.24), O.band, ol * 0.5);
      tail.position.set(dx, S.head * 1.38, S.head + 0.1);
      tail.rotation.set(-0.4, rz, 0);
      neck.add(tail);
    }
  }
  // mata & alis (garis tegas)
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0a0a12 });
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(S.head * 0.22, S.head * 0.12, 0.02), eyeMat);
    eye.position.set(s * S.head * 0.34, S.head * 0.98, -S.head * 0.96);
    eye.rotation.z = s * 0.15;
    neck.add(eye);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(S.head * 0.32, S.head * 0.07, 0.02), eyeMat);
    brow.position.set(s * S.head * 0.34, S.head * 1.2, -S.head * 0.93);
    brow.rotation.z = s * -0.35;
    neck.add(brow);
  }

  const mouth = new THREE.Mesh(new THREE.BoxGeometry(S.head * 0.3, S.head * 0.05, 0.02), eyeMat);
  mouth.position.set(0, S.head * 0.6, -S.head * 0.9);
  neck.add(mouth);

  // lengan
  for (const side of ["L", "R"]) {
    const s = side === "L" ? -1 : 1;
    const shoulder = new THREE.Group();
    shoulder.position.set(s * 0.25 * (styleName === "chunky" ? 1.15 : 1), S.torsoH - 0.05, 0);
    spine.add(shoulder);
    const upper = capsule(S.limbR, S.upper, O.skin, ol);
    shoulder.add(upper);
    if (!O.tank) {
      const sleeve = part(new THREE.CylinderGeometry(S.limbR * 1.5, S.limbR * 1.4, S.upper * 0.45, S.seg), O.shirt, ol);
      sleeve.position.y = -S.upper * 0.2;
      shoulder.add(sleeve);
    }
    const elbow = new THREE.Group();
    elbow.position.y = -S.upper - S.limbR;
    shoulder.add(elbow);
    elbow.add(capsule(S.limbR * 0.9, S.fore, O.skin, ol));
    const hand = part(new THREE.SphereGeometry(S.limbR * 1.35, 8, 6), O.skin, ol);
    hand.position.y = -S.fore - S.limbR * 2;
    elbow.add(hand);
    J["shoulder" + side] = shoulder;
    J["elbow" + side] = elbow;
    J["hand" + side] = hand;
  }

  // kaki (nyeker)
  for (const side of ["L", "R"]) {
    const s = side === "L" ? -1 : 1;
    const hip = new THREE.Group();
    hip.position.set(s * 0.1, -0.05, 0);
    pelvis.add(hip);
    const thigh = capsule(S.limbR * 1.35, S.thigh, O.skin, ol);
    hip.add(thigh);
    const leg = part(new THREE.CylinderGeometry(S.limbR * 1.9, S.limbR * 1.7, S.thigh * 0.4, S.seg), O.shorts, ol);
    leg.position.y = -S.thigh * 0.15;
    hip.add(leg);
    const knee = new THREE.Group();
    knee.position.y = -S.thigh - S.limbR;
    hip.add(knee);
    knee.add(capsule(S.limbR * 1.1, S.shin, O.skin, ol));
    const ankle = new THREE.Group();
    ankle.position.y = -S.shin - S.limbR * 1.6;
    knee.add(ankle);
    const foot = part(new THREE.BoxGeometry(S.limbR * 2, S.limbR * 1.2, S.limbR * 4.2), O.skin, ol * 0.7);
    foot.position.set(0, -S.limbR * 0.4, -S.limbR * 1.2);
    ankle.add(foot);
    J["hip" + side] = hip;
    J["knee" + side] = knee;
    J["ankle" + side] = ankle;
  }

  root.userData.joints = J;
  root.userData.hipY = hipY;
  return root;
}

// Pose: sudut dalam radian. x positif = ayun ke depan untuk lengan/paha (depan = -Z).
const POSES = {
  stand: {},
  ready: { pelvisY: -0.12, spine: [-0.55, 0, 0], neck: [0.45, 0, 0], hipL: [0.7, 0, 0], kneeL: [-1.0, 0, 0], hipR: [-0.35, 0, 0], kneeR: [-0.5, 0, 0],
    shoulderL: [-0.9, 0, 0.1], elbowL: [0.9, 0, 0], shoulderR: [0.6, 0, -0.1], elbowR: [1.2, 0, 0] },
  sprint: { pelvisY: 0.02, spine: [-0.35, 0.1, 0], neck: [0.3, -0.1, 0], hipL: [1.25, 0, 0], kneeL: [-1.4, 0, 0], ankleL: [0.4, 0, 0], hipR: [-0.55, 0, 0], kneeR: [-1.3, 0, 0], ankleR: [-0.6, 0, 0],
    shoulderL: [-1.0, 0, 0.12], elbowL: [1.1, 0, 0], shoulderR: [1.3, 0, -0.12], elbowR: [1.5, 0, 0] },
  sprint2: { pelvisY: 0.06, spine: [-0.3, -0.1, 0], neck: [0.25, 0.1, 0], hipR: [1.2, 0, 0], kneeR: [-1.5, 0, 0], ankleR: [0.4, 0, 0], hipL: [-0.6, 0, 0], kneeL: [-0.6, 0, 0], ankleL: [-0.5, 0, 0],
    shoulderR: [-1.0, 0, -0.12], elbowR: [1.1, 0, 0], shoulderL: [1.3, 0, 0.12], elbowL: [1.5, 0, 0] },
  lean: { pelvisY: -0.05, spine: [-0.95, 0, 0], neck: [0.7, 0, 0], hipL: [1.0, 0, 0], kneeL: [-0.9, 0, 0], hipR: [-0.9, 0, 0], kneeR: [-0.4, 0, 0], ankleR: [-0.6, 0, 0],
    shoulderL: [-1.5, 0, 0.4], elbowL: [0.3, 0, 0], shoulderR: [-1.6, 0, -0.4], elbowR: [0.3, 0, 0] },
  victory: { spine: [0.12, 0, 0], neck: [0.15, 0, 0], hipL: [0.15, 0, 0.12], hipR: [-0.1, 0, -0.12], kneeL: [-0.2, 0, 0],
    shoulderL: [0, 0, -2.6], elbowL: [0, 0, -0.4], shoulderR: [0.3, 0, 2.9], elbowR: [0.2, 0, 0.3] },
  flag: { spine: [0.05, 0, 0], shoulderR: [0, 0, 2.7], elbowR: [0, 0, 0.3], shoulderL: [0.2, 0, -0.2], elbowL: [0.4, 0, 0] },
  cheer: { shoulderL: [0, 0, -2.5], shoulderR: [0, 0, 2.5], elbowL: [0, 0, -0.3], elbowR: [0, 0, 0.3], neck: [0.2, 0, 0] },
};

export function setPose(char, poseName) {
  const P = POSES[poseName];
  const J = char.userData.joints;
  for (const [k, j] of Object.entries(J)) if (j.isGroup && !k.startsWith("hand")) j.rotation.set(0, 0, 0);
  J.pelvis.position.y = char.userData.hipY + (P.pelvisY || 0);
  for (const [k, v] of Object.entries(P)) {
    if (k === "pelvisY") continue;
    if (J[k]) J[k].rotation.set(v[0], v[1], v[2]);
  }
}
