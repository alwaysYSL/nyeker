import * as THREE from "three";
import { buildArena, updateGlowPoints } from "../src/scene.js";
import { comicify, comicMat, InkRenderer, HATCH } from "./comic.js";
import { createCharacter2, setPose2 } from "./character2.js";

await Promise.all([document.fonts.load("64px Anton"), document.fonts.load("20px Marker")]);

const shot = new URLSearchParams(location.search).get("s") || "sheet";
const canvas = document.getElementById("c");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
renderer.setPixelRatio(2);
renderer.setSize(innerWidth, innerHeight, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
const aspect = innerWidth / innerHeight;
const ui = document.getElementById("ui");

function persp(fov, pos, look) {
  const c = new THREE.PerspectiveCamera(fov, aspect, 0.1, 160);
  c.position.set(...pos);
  c.lookAt(...look);
  return c;
}

function runner(scene, outfit, pose, x, z, ry = 0, expression) {
  const ch = createCharacter2(outfit, { expression });
  setPose2(ch, pose);
  ch.position.set(x, 0, z);
  ch.rotation.y = ry;
  scene.add(ch);
  return ch;
}

function markOutlines(scene) {
  scene.traverse((o) => {
    if (o.isMesh && o.material && o.material.side === THREE.BackSide) o.userData.outline = true;
  });
}

// Lampu sorot karakter untuk adegan malam: pelari harus paling terang di layar.
function nightHeroLights(scene, x, z, from = [-2, 2.2, 3]) {
  scene.traverse((o) => { if (o.isHemisphereLight) o.intensity = 2.1; });
  const key = new THREE.PointLight(0xffe2b8, 30, 9, 1.2);
  key.position.set(x + from[0], from[1], z + from[2]);
  const rim = new THREE.DirectionalLight(0x6fd8ff, 2.2);
  rim.position.set(x + 4, 3, z - 6);
  rim.target.position.set(x, 1, z);
  scene.add(key, rim, rim.target);
  HATCH.uExposure.value = 0.5;
  HATCH.uShadowTint.value.setRGB(0.72, 0.68, 1.0);
}

function sunFollow(scene, x, z, dx = -6, dz = 8) {
  const s = scene.userData.sun;
  if (!s) return;
  s.position.set(x + dx, 10, z + dz);
  s.target.position.set(x, 0, z);
}

// pecahan debu / percikan tajam ala komik (SVG)
function shards(cx, cy, n, r0, r1, color = "#fff", seed = 1) {
  let s = seed;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  let out = "";
  for (let i = 0; i < n; i++) {
    const a = Math.PI * (1.05 + rnd() * 0.9);
    const d0 = r0 + rnd() * 20;
    const d1 = d0 + r1 * (0.5 + rnd());
    const w = 3 + rnd() * 6;
    const x0 = cx + Math.cos(a) * d0, y0 = cy + Math.sin(a) * d0;
    const x1 = cx + Math.cos(a) * d1, y1 = cy + Math.sin(a) * d1;
    const nx = -Math.sin(a) * w, ny = Math.cos(a) * w;
    out += `<polygon points="${x0 - nx},${y0 - ny} ${x0 + nx},${y0 + ny} ${x1},${y1}" fill="${color}" stroke="#1d1220" stroke-width="2.5" stroke-linejoin="round"/>`;
  }
  return out;
}

function speed(cx, cy, n, inner, color) {
  let s = 7;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  let out = "";
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2;
    const r0 = inner + rnd() * 140;
    const r1 = r0 + 90 + rnd() * 300;
    out += `<line x1="${cx + Math.cos(a) * r0}" y1="${cy + Math.sin(a) * r0}" x2="${cx + Math.cos(a) * r1}" y2="${cy + Math.sin(a) * r1}" stroke="${color}" stroke-width="${1 + rnd() * 2.5}" stroke-linecap="round"/>`;
  }
  return out;
}

const SHOTS = {
  // Lembar karakter: detail model & ekspresi
  sheet() {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf6e4bf);
    scene.add(new THREE.HemisphereLight(0xfff4e0, 0x9a7a66, 1.15));
    const key = new THREE.DirectionalLight(0xfff0d8, 2.6);
    key.position.set(3, 6, -6);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 30 });
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x8fdcff, 1.2);
    rim.position.set(-4, 3, 5);
    scene.add(rim);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(9, 40), comicMat({ color: 0xf1dbb0 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);
    HATCH.uExposure.value = 1.0;
    // kamera melihat ke +Z, jadi x negatif = kanan layar
    runner(scene, "kilat", "stand", 2.3, 0, 0.15, "calm");
    runner(scene, "kilat", "sprint", 0.8, 0.2, -0.95, "grit");
    runner(scene, "kilat", "stand", -0.65, 0, Math.PI - 0.2, "calm");
    runner(scene, "bongkeng", "smug", -2.1, 0.1, -0.35, "calm");
    const cam = persp(26, [0, 1.05, -6.6], [0, 0.92, 0]);
    ui.innerHTML = `
      <div class="abs" style="left:14px;top:10px"><div class="sfx" style="font-size:30px;color:#fff">ALTERNATIF 2</div>
        <div class="cap" style="display:inline-block;margin-top:4px"><b>GAYA ARSIRAN KOMIK</b> · karakter versi 2</div></div>
      <div class="abs note" style="left:24px;top:340px">depan</div>
      <div class="abs note" style="left:300px;top:20px">pose lari</div>
      <div class="abs note" style="left:500px;top:350px">belakang</div>
      <div class="abs note" style="left:700px;top:20px;transform:rotate(3deg)">BONGKENG · rival</div>
      <div class="abs note" style="left:172px;top:168px;font-size:12px">ikat kepala<br>berkibar</div>
      <div class="abs note" style="left:250px;top:356px;font-size:12px">NYEKER! jari kaki</div>
      <div class="abs note" style="left:440px;top:60px;font-size:12px;transform:rotate(2deg)">jersey KW "KILAT 07"<br>+ garis lipatan kain</div>
      <div class="abs note" style="left:120px;top:250px;font-size:12px">tangan<br>mengepal</div>
      <div class="abs note" style="left:722px;top:96px;font-size:12px;transform:rotate(4deg)">pirang cat +<br>kalung emas KW</div>`;
    return { scene, cam, ink: { thick: 1.5, fadeFar: 60 } };
  },

  // Close-up wajah: ekspresi
  face() {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xffd23a);
    scene.add(new THREE.HemisphereLight(0xfff4e0, 0x9a7a66, 1.2));
    const key = new THREE.DirectionalLight(0xfff0d8, 2.6);
    key.position.set(2, 3, -5);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x8fdcff, 1.6);
    rim.position.set(-3, 2, 4);
    scene.add(rim);
    HATCH.uExposure.value = 1.0;
    const set = [["kilat", "grit", 0.9, 0.15], ["kilat", "shout", 0, -0.2], ["bongkeng", "calm", -0.9, 0.35]];
    for (const [o, ex, x, ry] of set) {
      const ch = runner(scene, o, ex === "calm" ? "smug" : "stand", x, 0, ry, ex);
      ch.userData.joints.neck.rotation.set(ex === "shout" ? 0.15 : 0, 0, 0);
    }
    const cam = persp(15, [0, 1.62, -4.2], [0, 1.56, 0]);
    ui.innerHTML = `
      <div class="abs" style="inset:0;background-image:radial-gradient(rgba(232,51,31,.25) 1.4px,transparent 1.7px);background-size:8px 8px;pointer-events:none"></div>
      <div class="abs cap" style="left:14px;top:12px"><b>EKSPRESI</b> · wajah dibuat datar ala komik, mudah dibaca dari jauh</div>
      <div class="abs note" style="left:110px;bottom:20px">KILAT · fokus</div>
      <div class="abs note" style="left:360px;bottom:20px">KILAT · teriak</div>
      <div class="abs note" style="left:610px;bottom:20px">BONGKENG · meremehkan</div>`;
    return { scene, cam, ink: { thick: 1.6, fadeFar: 60 } };
  },

  // Tengah lari, malam
  race() {
    const scene = buildArena({ night: true });
    comicify(scene);
    markOutlines(scene);
    const z = -48;
    nightHeroLights(scene, 0, z, [-2, 2.2, 2.5]);
    runner(scene, "kilat", "sprint", -0.6, z, 0, "grit");
    runner(scene, "bongkeng", "sprint", 0.75, z - 0.85, 0.05, "shout");
    sunFollow(scene, 0, z);
    const cam = persp(60, [-1.8, 0.8, z + 2.7], [-0.2, 1.15, z - 6]);
    const W = innerWidth, H = innerHeight;
    ui.innerHTML = `
      <svg class="abs" style="inset:0" width="${W}" height="${H}">${speed(W * 0.52, H * 0.42, 70, 160, "rgba(255,255,255,.5)")}
        ${shards(W * 0.47, H * 0.93, 9, 10, 46, "#fff", 3)}${shards(W * 0.68, H * 0.82, 6, 8, 30, "#ffd23a", 9)}</svg>
      <div class="abs sfx" style="left:150px;top:150px;font-size:58px;transform:rotate(-12deg);color:#ff8a1f">WUSSS!</div>
      <div class="abs bubble shout" style="left:26px;top:62px">GAS KILAAAT!!</div>
      <div class="abs bubble" style="right:60px;top:70px;--tail:60%">Ayo Bongkeng,<br>jangan kalah!</div>
      <div class="abs bubble" style="right:180px;top:20px;font-size:12px;--tail:20%">duit gua dipertaruhin!!</div>
      <div class="abs cap" style="left:14px;top:12px"><b>52 M</b> · tertinggal 0,08 dtk</div>
      <div class="abs" style="left:16px;bottom:16px;display:flex;gap:4px;align-items:flex-end">
        <div class="sfx" style="font-size:30px;color:#fff;margin-right:10px">GAS!</div>
        ${[1, 1, 1, 1, 1, 0.5, 0, 0].map((f) => `<div style="width:16px;height:${16 + f * 10}px;border:3px solid #1d1220;background:${f ? "#ffd23a" : "rgba(255,255,255,.3)"};transform:skewX(-14deg)"></div>`).join("")}
      </div>
      <div class="abs" style="right:28px;bottom:20px;width:112px;height:112px;border-radius:50%;border:4px solid #1d1220;background:radial-gradient(circle,#e8331f 0 34%,#fff 35% 40%,#3fd6ff 41% 62%,rgba(255,255,255,.3) 63%);box-shadow:4px 4px 0 #1d1220;display:flex;align-items:center;justify-content:center">
        <span class="sfx" style="font-size:16px;color:#fff;text-shadow:2px 2px 0 #1d1220">KETUK</span></div>
      <div class="abs sfx" style="right:150px;bottom:110px;font-size:36px;transform:rotate(-8deg)">PAS!</div>`;
    return { scene, cam, ink: { thick: 1.4, fadeFar: 26 } };
  },

  // Finis: panel komik slow-mo
  finish() {
    const scene = buildArena({ night: true, gap: [-94, -107, 1] });
    comicify(scene);
    markOutlines(scene);
    nightHeroLights(scene, 0, -100, [3.5, 2.2, 0.5]);
    runner(scene, "kilat", "lean", 0.55, -100.05, 0, "shout");
    runner(scene, "bongkeng", "sprint", -0.7, -99.0, 0, "grit");
    sunFollow(scene, 0, -100, 6, 4);
    const cam = persp(30, [6.6, 0.85, -98.7], [-0.1, 1.05, -99.0]);
    const W = innerWidth, H = innerHeight;
    ui.innerHTML = `
      <div class="abs" style="inset:0;border:10px solid #fbf1dc;outline:3px solid #1d1220;outline-offset:-10px"></div>
      <svg class="abs" style="inset:0" width="${W}" height="${H}">${speed(W * 0.6, H * 0.45, 40, 200, "rgba(255,210,58,.55)")}${shards(W * 0.62, H * 0.86, 8, 6, 40, "#fff", 5)}</svg>
      <div class="abs cap" style="left:22px;top:20px;max-width:250px">Malam itu, seluruh Gang Mawar menahan napas...</div>
      <div class="abs sfx" style="left:40px;top:120px;font-size:70px;transform:rotate(-10deg)">DORONG<br>DADA!!</div>
      <div class="abs bubble shout" style="right:40px;top:30px">TIPIS BANGET!!</div>
      <div class="abs cap" style="right:22px;bottom:22px"><b>11,42 DTK</b> · selisih 0,03</div>
      <div class="abs" style="left:60px;bottom:24px;display:flex;align-items:center;gap:8px">
        <svg width="40" height="54"><path d="M20 3 L37 24 H27 V51 H13 V24 H3 Z" fill="#ffd23a" stroke="#1d1220" stroke-width="4" stroke-linejoin="round"/></svg>
        <span class="cap"><b>USAP KE ATAS!</b></span></div>`;
    return { scene, cam, ink: { thick: 1.4, fadeFar: 30 } };
  },

  // Siang hari: kejar layangan (paling dekat dengan referensi Dustborn)
  day() {
    const scene = buildArena({ night: false, crowd: false });
    comicify(scene);
    markOutlines(scene);
    scene.background = new THREE.Color(0x7cc8ff);
    scene.fog = new THREE.Fog(0xffe0b0, 30, 110);
    HATCH.uExposure.value = 1.0;
    HATCH.uShadowTint.value.setRGB(0.82, 0.62, 0.9);
    scene.traverse((o) => { if (o.isDirectionalLight) { o.color.set(0xffd9a0); o.intensity = 2.8; } if (o.isHemisphereLight) { o.color.set(0xfff0d8); o.groundColor.set(0xb0785a); o.intensity = 1.3; } });
    const z = -10;
    runner(scene, "kilat", "sprint", -0.3, z, 0.25, "shout");
    const kid1 = runner(scene, "bongkeng", "sprint", 1.1, z - 2.6, -0.1, "shout");
    kid1.scale.setScalar(0.72);
    sunFollow(scene, 0, z, 7, 3);
    const kite = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), comicMat({ color: 0xe8331f }));
    kite.material = kite.material.clone();
    kite.material.side = THREE.DoubleSide;
    kite.position.set(0.6, 5.6, z - 9);
    kite.rotation.set(0.3, 0.4, Math.PI / 4 + 0.3);
    scene.add(kite);
    const string = new THREE.Line(new THREE.BufferGeometry().setFromPoints([...Array(12)].map((_, i) => new THREE.Vector3(0.6 + Math.sin(i * 0.8) * 0.25 - i * 0.05, 5.2 - i * 0.35, z - 9 + i * 0.4))), new THREE.LineBasicMaterial({ color: 0x1d1220 }));
    scene.add(string);
    if (scene.userData.sun) { scene.userData.sun.shadow.bias = -0.0006; scene.userData.sun.shadow.normalBias = 0.03; }
    const cam = persp(52, [-1.6, 1.0, z + 3.6], [0.1, 1.6, z - 6]);
    const W = innerWidth, H = innerHeight;
    ui.innerHTML = `
      <svg class="abs" style="inset:0" width="${W}" height="${H}">${shards(W * 0.44, H * 0.96, 8, 8, 44, "#fff", 11)}</svg>
      <div class="abs cap" style="left:14px;top:12px"><b>SELASA SIANG</b> · kejar layangan putus (+LEDAKAN)</div>
      <div class="abs bubble shout" style="left:470px;top:60px">LAYANGAN PUTUSSS!!</div>
      <div class="abs sfx" style="left:110px;top:150px;font-size:54px;transform:rotate(-10deg);color:#ff8a1f">SWUSH!</div>
      <div class="abs bubble" style="right:40px;bottom:60px;--tail:15%;font-size:13px">Woy itu layangan gua!</div>
      <div class="abs" style="left:14px;bottom:14px;display:flex;gap:6px">
        ${[["TENAGA", 64, "#ffd23a"], ["PERUT", 40, "#ff8a1f"], ["SEMANGAT", 82, "#3fd6ff"]].map(([k, v, c]) => `<div class="cap" style="padding:3px 8px;background:#fff"><span style="font-size:10px">${k}</span><div style="width:70px;height:8px;border:2px solid #1d1220;margin-top:2px"><div style="width:${v}%;height:100%;background:${c}"></div></div></div>`).join("")}
      </div>`;
    return { scene, cam, ink: { thick: 1.6, fadeFar: 60 } };
  },
};

const { scene, cam, ink } = SHOTS[shot]();
if (cam.isPerspectiveCamera) updateGlowPoints(cam, renderer.getDrawingBufferSize(new THREE.Vector2()).y);
const inkR = new InkRenderer(renderer);
Object.assign(inkR.mat.uniforms.thick, { value: ink.thick });
Object.assign(inkR.mat.uniforms.fadeFar, { value: ink.fadeFar });
inkR.render(scene, cam);
requestAnimationFrame(() => {
  inkR.render(scene, cam);
  document.title = "ready";
});
