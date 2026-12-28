import * as THREE from "three";
import { buildArena, glow, ROAD_W, updateGlowPoints } from "./scene.js";
import { createCharacter, setPose, toon } from "./character.js";
import { comicify, InkRenderer, HATCH } from "../src2/comic.js";
import { createCharacter2, setPose2 } from "../src2/character2.js";

const params = new URLSearchParams(location.search);
const shot = params.get("s") || "start";
// ?style=comic : karakter & dunia gaya arsiran komik (alternatif 2), UI tetap alternatif 1
const COMIC = params.get("style") === "comic";
const EXPRESSION = { sprint: "grit", sprint2: "grit", ready: "grit", lean: "shout", victory: "shout", flag: "shout", cheer: "shout", stand: "calm" };
const canvas = document.getElementById("c");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(2);
renderer.setSize(innerWidth, innerHeight, false);
renderer.shadowMap.enabled = true;
renderer.outputColorSpace = THREE.SRGBColorSpace;
const $ = (id) => document.getElementById(id);
const aspect = innerWidth / innerHeight;

function persp(fov, pos, look) {
  const c = new THREE.PerspectiveCamera(fov, aspect, 0.1, 400);
  c.position.set(...pos);
  c.lookAt(...look);
  return c;
}

function groundAt(cam, px, py) {
  cam.updateMatrixWorld();
  const ndc = new THREE.Vector3((px / innerWidth) * 2 - 1, -(py / innerHeight) * 2 + 1, 0.5).unproject(cam);
  const ray = cam.isOrthographicCamera ? new THREE.Vector3().copy(cam.getWorldDirection(new THREE.Vector3())) : ndc.clone().sub(cam.position).normalize();
  const origin = cam.isOrthographicCamera ? ndc : cam.position.clone();
  const t = -origin.y / ray.y;
  return origin.clone().addScaledVector(ray, t);
}

function placeRunner(scene, style, outfit, pose, x, z, ry = 0) {
  let ch;
  if (COMIC) {
    ch = createCharacter2(outfit, { expression: EXPRESSION[pose] || "calm" });
    setPose2(ch, pose);
  } else {
    ch = createCharacter(style, outfit);
    setPose(ch, pose);
  }
  ch.position.set(x, 0, z);
  ch.rotation.y = ry;
  scene.add(ch);
  return ch;
}

function heroScene() {
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x553344, 1.4));
  const key = new THREE.DirectionalLight(0xfff0e0, 2.4);
  key.position.set(-3, 5, -4);
  const rim = new THREE.DirectionalLight(0x33e1ff, 2.2);
  rim.position.set(4, 3, 4);
  scene.add(key, rim);
  return scene;
}

function shadowFollow(scene, x, z) {
  const s = scene.userData.sun;
  if (!s) return;
  s.position.set(x - 6, 10, z + 8);
  s.target.position.set(x, 0, z);
}

// garis kecepatan radial (overlay)
function speedLines(cx, cy, n = 70, inner = 140, color = "rgba(255,255,255,.55)") {
  const w = innerWidth, h = innerHeight;
  let s = "";
  let seed = 3;
  const r = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2;
    const r0 = inner + r() * 120;
    const r1 = r0 + 120 + r() * 380;
    const wdt = 1 + r() * 3;
    s += `<line x1="${cx + Math.cos(a) * r0}" y1="${cy + Math.sin(a) * r0}" x2="${cx + Math.cos(a) * r1}" y2="${cy + Math.sin(a) * r1}" stroke="${color}" stroke-width="${wdt}" stroke-linecap="round"/>`;
  }
  return `<svg class="abs" style="inset:0" width="${w}" height="${h}">${s}</svg>`;
}

function radar(vals, size = 150) {
  const labels = ["LEDAKAN", "KECEPATAN", "STAMINA", "REAKSI", "TEKNIK", "MENTAL"];
  const c = size / 2;
  const pt = (i, k) => {
    const a = -Math.PI / 2 + (i / 6) * Math.PI * 2;
    return [c + Math.cos(a) * c * 0.72 * k, c + Math.sin(a) * c * 0.72 * k];
  };
  const poly = (k) => [0, 1, 2, 3, 4, 5].map((i) => pt(i, k).join(",")).join(" ");
  const val = vals.map((v, i) => pt(i, v / 100).join(",")).join(" ");
  let lbl = "";
  labels.forEach((l, i) => {
    const [x, y] = pt(i, 1.32);
    lbl += `<text x="${x}" y="${y}" fill="#fff" font-family="Anton" font-size="10" text-anchor="middle" dominant-baseline="middle">${l} ${vals[i]}</text>`;
  });
  return `<svg width="${size}" height="${size}" style="overflow:visible">
    <polygon points="${poly(1)}" fill="rgba(0,0,0,.55)" stroke="#fff" stroke-width="2"/>
    <polygon points="${poly(0.66)}" fill="none" stroke="rgba(255,255,255,.3)"/>
    <polygon points="${poly(0.33)}" fill="none" stroke="rgba(255,255,255,.3)"/>
    <polygon points="${val}" fill="rgba(255,45,31,.75)" stroke="#ffe600" stroke-width="3" stroke-linejoin="round"/>${lbl}</svg>`;
}

const SHOTS = {
  // 1. Menu utama
  title() {
    $("bg").style.background = "#ff2d1f";
    $("bg").innerHTML = `
      <div class="abs halftone" style="inset:0"></div>
      <div class="abs" style="left:-80px;top:-40px;width:560px;height:520px;background:#0b0b10;clip-path:polygon(0 0,100% 0,62% 100%,0 100%)"></div>
      <div class="abs" style="left:430px;top:-30px;width:60px;height:520px;background:#ffe600;transform:rotate(16deg)"></div>
      <div class="abs halftone-w" style="left:-80px;top:-40px;width:560px;height:520px;clip-path:polygon(0 0,100% 0,62% 100%,0 100%);opacity:.5"></div>`;
    const scene = heroScene();
    placeRunner(scene, "toon", "kilat", "sprint", 0, 0, 0.55);
    const r = placeRunner(scene, "toon", "bongkeng", "sprint2", 1.1, 2.2, 0.35);
    r.traverse((o) => { if (o.material && o.material.isMeshToonMaterial) o.material = toon(0x3a0d0d); });
    const cam = persp(24, [-1.6, 1.0, -5.4], [0.25, 1.0, 0.4]);
    cam.setViewOffset(innerWidth, innerHeight, -innerWidth * 0.24, 0, innerWidth, innerHeight);
    $("ui").innerHTML = `
      <div class="abs" style="left:34px;top:34px;transform:rotate(-7deg)">
        <div class="anton stroke" style="font-size:118px;line-height:.9;color:#ffe600;text-shadow:7px 7px 0 #ff2d1f, 11px 11px 0 #0b0b10">NYEKER</div>
        <div class="marker" style="font-size:26px;margin:6px 0 0 8px;color:#fff;text-shadow:3px 3px 0 #ff2d1f">balap lari 100 meter</div>
      </div>
      <div class="abs tag" style="right:24px;top:18px">NAMA SEMENTARA</div>
      <div class="abs" style="left:52px;top:206px;display:flex;flex-direction:column;gap:3px">
        ${["LANJUT CERITA", "BALAP CEPAT", "2 PEMAIN · 1 HP", "LEMARI BAJU", "PENGATURAN"].map((t, i) => `
          <div style="display:flex;align-items:center;gap:8px;margin-left:${i * 14}px">
            ${i === 0 ? '<div style="width:0;height:0;border-left:16px solid #ffe600;border-top:10px solid transparent;border-bottom:10px solid transparent"></div>' : '<div style="width:16px"></div>'}
            <div class="slab anton" style="padding:2px 16px;font-size:${i === 0 ? 20 : 14}px;background:${i === 0 ? "#fff" : "#0b0b10"};color:${i === 0 ? "#ff2d1f" : "#fff"};border-color:${i === 0 ? "#0b0b10" : "#fff"}"><span style="display:inline-block">${t}</span></div>
          </div>`).join("")}
      </div>
      <div class="abs anton" style="right:26px;bottom:18px;font-size:14px;color:#0b0b10;background:#ffe600;padding:3px 12px;transform:skewX(-14deg);border:2px solid #0b0b10">BABAK 1 · GANG MAWAR · 23:47</div>`;
    return { scene, cam };
  },

  // 2. Detik-detik start
  start() {
    const scene = buildArena({ night: true });
    placeRunner(scene, "toon", "kilat", "ready", -0.75, 0.25);
    placeRunner(scene, "toon", "bongkeng", "ready", 0.8, 0.3);
    const st = placeRunner(scene, "toon", "starter", "flag", 1.75, -1.6, -0.5);
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.7), new THREE.MeshToonMaterial({ color: 0xffe600, side: THREE.DoubleSide }));
    cloth.position.set(0.28, 0, 0);
    st.userData.joints.handR.add(cloth);
    shadowFollow(scene, 0, 0);
    const cam = persp(50, [-0.1, 1.4, 4.1], [0.25, 1.1, -14]);
    $("ui").innerHTML = `
      <div class="abs" style="left:0;right:0;top:0;height:110px;background:linear-gradient(rgba(0,0,0,.65),transparent)"></div>
      <div class="abs anton" style="left:16px;top:10px;font-size:13px;letter-spacing:1px">SELASA · 23:47 · <span style="color:#ffe600">GANG MAWAR</span></div>
      <div class="abs" style="left:50%;top:30px;transform:translateX(-50%);display:flex;align-items:center">
        <div class="slab" style="background:#ff2d1f;padding:4px 30px 4px 18px;text-align:right">
          <div><div class="anton shadow" style="font-size:26px;line-height:1">SI KILAT</div><div style="font-size:10px;font-weight:800">LV 3 · Anak Gang Mawar</div></div></div>
        <div class="burst anton" style="width:84px;height:84px;margin:0 -16px;background:#ffe600;color:#0b0b10;display:flex;align-items:center;justify-content:center;font-size:32px;z-index:2">VS</div>
        <div class="slab" style="padding:4px 18px 4px 30px">
          <div><div class="anton shadow" style="font-size:26px;line-height:1">BONGKENG</div><div style="font-size:10px;font-weight:800;color:#ffe600">LV 5 · Raja Gang Kenari</div></div></div>
      </div>
      <div class="abs" style="left:50%;top:104px;transform:translateX(-50%)"><span class="tag" style="font-size:13px">TARUHAN: 150RB DUIT JALANAN</span></div>
      <div class="abs anton stroke" style="left:30px;top:150px;transform:rotate(-8deg);font-size:80px;color:#fff;text-shadow:6px 6px 0 #ff2d1f;white-space:nowrap">SIAP...</div>
      <div class="abs marker" style="left:50px;top:246px;transform:rotate(-6deg);font-size:24px;color:#ffe600;text-shadow:2px 2px 0 #000">"satu... dua..."</div>
      <div class="abs" style="left:16px;bottom:16px;display:flex;flex-direction:column;gap:6px">
        <div class="slab" style="padding:3px 12px;border-color:#ff2d1f"><span style="font-size:11px;font-weight:800">Penonton Kenari menyoraki! <b style="color:#ff2d1f">MENTAL</b> diuji</span></div>
        <div style="font-size:11px;font-weight:700;opacity:.85">Curi start 2x = diskualifikasi</div>
      </div>
      <div class="abs" style="right:28px;bottom:20px;width:118px;height:118px">
        <svg width="118" height="118" class="abs"><circle cx="59" cy="59" r="54" fill="none" stroke="rgba(255,255,255,.25)" stroke-width="8"/>
          <circle cx="59" cy="59" r="54" fill="none" stroke="#ffe600" stroke-width="8" stroke-dasharray="70 400" stroke-dashoffset="-210" transform="rotate(-90 59 59)"/></svg>
        <div class="abs anton" style="inset:16px;border-radius:50%;background:#ff2d1f;border:4px solid #fff;display:flex;flex-direction:column;align-items:center;justify-content:center;font-size:20px;box-shadow:0 0 24px #ff2d1f;text-align:center">TAHAN<span style="font-size:8px;font-family:'Noto Sans';font-weight:800;line-height:1.1">lepas saat<br>"TIGA"</span></div>
      </div>`;
    return { scene, cam };
  },

  // 3. Tengah lari
  race() {
    const scene = buildArena({ night: true });
    const z = -48;
    placeRunner(scene, "toon", "kilat", "sprint", -0.65, z);
    placeRunner(scene, "toon", "bongkeng", "sprint2", 0.75, z - 0.9);
    shadowFollow(scene, 0, z);
    const cam = persp(64, [-1.75, 0.75, z + 2.6], [-0.15, 1.15, z - 6]);
    $("ui").innerHTML = `
      ${speedLines(innerWidth * 0.52, innerHeight * 0.42, 80, 150)}
      <div class="abs" style="inset:0;background:radial-gradient(ellipse at 52% 45%, transparent 45%, rgba(10,0,30,.6) 100%)"></div>
      <div class="abs" style="left:110px;right:110px;top:14px">
        <div style="position:relative;height:18px;background:#0b0b10;border:2px solid #fff;transform:skewX(-20deg)">
          <div style="position:absolute;left:0;top:0;bottom:0;width:48%;background:repeating-linear-gradient(90deg,#ff2d1f 0 10px,#ff5a3a 10px 20px)"></div></div>
        <div class="abs anton" style="left:0;top:20px;font-size:11px">START</div><div class="abs anton" style="right:0;top:20px;font-size:11px;color:#ffe600">FINIS 100M</div>
        <div class="abs anton" style="left:45%;top:-8px;width:30px;height:30px;border-radius:50%;background:#ff2d1f;border:3px solid #fff;font-size:12px;display:flex;align-items:center;justify-content:center">K</div>
        <div class="abs anton" style="left:48.5%;top:-8px;width:30px;height:30px;border-radius:50%;background:#2f6fd8;border:3px solid #0b0b10;font-size:12px;display:flex;align-items:center;justify-content:center">B</div>
      </div>
      <div class="abs anton stroke" style="left:18px;top:48px;font-size:54px;line-height:1;color:#fff;text-shadow:4px 4px 0 #ff2d1f">52<span style="font-size:24px">M</span></div>
      <div class="abs anton" style="left:20px;top:108px;font-size:13px;color:#ffe600">TERTINGGAL 0,08 DTK</div>
      <div class="abs anton" style="right:18px;top:48px;text-align:right"><div class="stroke" style="font-size:40px;line-height:1">32,8</div><div style="font-size:12px">KM/JAM</div></div>
      <div class="abs" style="right:18px;top:118px;width:120px"><div class="anton" style="font-size:11px;text-align:right">SORAK PENONTON</div><div class="bar"><i style="width:82%;background:#33e1ff"></i></div></div>
      <div class="abs" style="left:18px;bottom:18px;display:flex;align-items:flex-end;gap:12px">
        <div class="burst anton" style="width:92px;height:92px;background:#ff2d1f;display:flex;align-items:center;justify-content:center;font-size:24px;text-shadow:3px 3px 0 #000;filter:drop-shadow(0 0 10px #ff2d1f)">GAS!</div>
        <div style="width:150px;margin-bottom:10px">
          <div class="anton" style="font-size:12px;margin-bottom:2px">STAMINA</div>
          <div style="display:flex;gap:3px">${[1, 1, 1, 1, 1, 0.5, 0, 0].map((f) => `<div style="flex:1;height:14px;transform:skewX(-20deg);border:2px solid #0b0b10;background:${f === 1 ? "#ffe600" : f > 0 ? "linear-gradient(90deg,#ffe600 50%,rgba(255,255,255,.2) 50%)" : "rgba(255,255,255,.2)"}"></div>`).join("")}</div>
        </div>
      </div>
      <div class="abs" style="right:34px;bottom:22px;width:132px;height:132px">
        <svg width="132" height="132" class="abs">
          <circle cx="66" cy="66" r="60" fill="rgba(0,0,0,.35)" stroke="#fff" stroke-width="3"/>
          <circle cx="66" cy="66" r="48" fill="none" stroke="#33e1ff" stroke-width="10" opacity=".9"/>
          <circle cx="66" cy="66" r="52" fill="none" stroke="#fff" stroke-width="2" stroke-dasharray="4 6"/>
          <circle cx="66" cy="66" r="30" fill="#ff2d1f" stroke="#fff" stroke-width="3"/></svg>
        <div class="abs anton" style="inset:0;display:flex;align-items:center;justify-content:center;font-size:13px">KETUK</div>
        <div class="abs anton" style="left:30px;top:-22px;font-size:13px;color:#33e1ff;white-space:nowrap">RITME x14</div>
      </div>
      <div class="abs anton stroke" style="right:182px;bottom:34px;transform:rotate(-10deg);font-size:46px;color:#ffe600;text-shadow:4px 4px 0 #ff2d1f">PERFECT!</div>`;
    return { scene, cam };
  },

  // 4. Dorong dada di garis finis
  finish() {
    const scene = buildArena({ night: true, gap: [-94, -107, 1] });
    placeRunner(scene, "toon", "kilat", "lean", 0.55, -100.05, 0);
    placeRunner(scene, "toon", "bongkeng", "sprint", -0.7, -99.0, 0);
    shadowFollow(scene, 0, -100);
    for (let i = 0; i < 6; i++) {
      const f = glow(0xffffff, 3.5, 0.9);
      f.position.set(-2.6, 1.6 + (i % 2) * 0.4, -97 - i * 1.4);
      scene.add(f);
    }
    const cam = persp(30, [6.6, 0.8, -98.6], [-0.1, 1.05, -98.9]);
    $("ui").innerHTML = `
      <div class="abs" style="inset:0;background:radial-gradient(ellipse at 55% 50%, transparent 40%, rgba(255,45,31,.35) 100%)"></div>
      ${speedLines(innerWidth * 0.62, innerHeight * 0.48, 40, 190, "rgba(255,230,0,.5)")}
      <div class="abs" style="left:0;right:0;top:0;height:42px;background:#0b0b10"></div>
      <div class="abs" style="left:0;right:0;bottom:0;height:42px;background:#0b0b10"></div>
      <div class="abs anton" style="left:16px;top:10px;font-size:16px;color:#ff2d1f">● SLOW-MO</div>
      <div class="abs anton" style="right:16px;top:8px;font-size:22px">11.42<span style="font-size:12px"> DTK</span></div>
      <div class="abs anton stroke" style="left:28px;top:66px;transform:rotate(-9deg);font-size:76px;line-height:.9;color:#fff;text-shadow:6px 6px 0 #ff2d1f">DORONG<br>DADA!</div>
      <div class="abs" style="left:66px;top:236px;display:flex;align-items:center;gap:10px">
        <svg width="54" height="70"><path d="M27 4 L48 30 H35 V66 H19 V30 H6 Z" fill="#ffe600" stroke="#0b0b10" stroke-width="4" stroke-linejoin="round"/></svg>
        <div class="slab" style="padding:4px 14px"><span class="anton" style="font-size:16px">USAP KE ATAS <span style="color:#ffe600">SEKARANG!</span></span></div>
      </div>
      <div class="abs anton" style="right:20px;bottom:54px;font-size:13px;text-align:right">SELISIH<div class="stroke" style="font-size:30px;color:#ffe600">+0,03</div></div>`;
    return { scene, cam };
  },

  // 5. Hasil menang
  result() {
    $("bg").style.background = "#ffe600";
    $("bg").innerHTML = `
      <div class="abs halftone" style="inset:0"></div>
      <div class="abs" style="left:-40px;top:-40px;width:520px;height:520px;background:#ff2d1f;clip-path:polygon(0 0,78% 0,46% 100%,0 100%)"></div>
      <div class="abs halftone" style="left:-40px;top:-40px;width:520px;height:520px;clip-path:polygon(0 0,78% 0,46% 100%,0 100%)"></div>
      <div class="abs" style="left:300px;top:-40px;width:26px;height:520px;background:#0b0b10;transform:rotate(19deg)"></div>`;
    const scene = heroScene();
    placeRunner(scene, "toon", "kilat", "victory", 0, 0, 0.35);
    const cam = persp(30, [0.5, 1.1, -5.6], [0, 1.05, 0]);
    cam.setViewOffset(innerWidth, innerHeight, innerWidth * 0.3, 0, innerWidth, innerHeight);
    const rows = [["WAKTU", "11,42 DTK"], ["SELISIH", "0,03 DTK"], ["DUIT JALANAN", "+300RB"], ["REPUTASI", "+120"], ["STATS", "LEDAKAN +2 · MENTAL +1"]];
    $("ui").innerHTML = `
      <div class="abs anton stroke" style="left:14px;bottom:14px;transform:rotate(-8deg);font-size:84px;line-height:.9;color:#fff;text-shadow:7px 7px 0 #0b0b10">MENANG!</div>
      <div class="abs" style="right:26px;top:18px;width:360px;display:flex;flex-direction:column;gap:5px">
        ${rows.map(([k, v], i) => `<div class="slab" style="display:flex;justify-content:space-between;padding:4px 16px;margin-left:${i * 10}px;${i === 2 ? "background:#ff2d1f" : ""}"><span style="display:flex;justify-content:space-between;width:100%"><span class="anton" style="font-size:15px;color:${i === 2 ? "#fff" : "#ffe600"}">${k}</span><span class="anton" style="font-size:17px">${v}</span></span></div>`).join("")}
      </div>
      <div class="abs burst anton" style="right:262px;top:226px;width:116px;height:116px;background:#0b0b10;color:#ffe600;display:flex;flex-direction:column;align-items:center;justify-content:center;font-size:11px;text-align:center;transform:rotate(-12deg)">JULUKAN<br>BARU<span style="font-size:20px;color:#fff">SI KILAT</span></div>
      <div class="abs" style="right:26px;top:232px;width:230px;background:#fff;color:#0b0b10;border:3px solid #0b0b10;box-shadow:5px 5px 0 #0b0b10;padding:8px 10px;transform:rotate(2deg)">
        <div style="font-size:10px;font-weight:900;color:#ff2d1f">PESAN · BANG JARO (BANDAR)</div>
        <div style="font-size:12px;font-weight:700;line-height:1.3;margin-top:2px">"Lumayan juga lu. Besok malem gua ada tawaran. Duitnya gede, asal lu mau ngalah..."</div></div>
      <div class="abs slab anton" style="right:30px;bottom:18px;padding:4px 22px;background:#fff;color:#ff2d1f;border-color:#0b0b10;font-size:18px"><span style="display:inline-block">LANJUT ▶</span></div>`;
    return { scene, cam };
  },

  // 6. Siang hari: jadwal, stats, aktivitas
  day() {
    const scene = buildArena({ night: false, crowd: false });
    const cam = persp(40, [-1.2, 1.9, 1.5], [0.4, 1.0, -8]);
    const p = groundAt(cam, 380, 330);
    placeRunner(scene, "toon", "kilat", "stand", p.x, p.z, Math.PI - 0.45);
    const kid = placeRunner(scene, "toon", "starter", "cheer", p.x + 1.3, p.z - 3.5, Math.PI + 0.2);
    kid.scale.setScalar(0.72);
    placeRunner(scene, "toon", "bongkeng", "stand", p.x - 1.5, p.z - 9, 0.4).scale.setScalar(0.95);
    shadowFollow(scene, p.x, p.z);
    // layangan putus di langit
    const kite = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshBasicMaterial({ color: 0xff2d1f, side: THREE.DoubleSide }));
    kite.position.set(p.x + 0.8, 6.5, p.z - 9);
    kite.rotation.set(0, 0.3, Math.PI / 4);
    scene.add(kite);
    const tail = new THREE.Line(new THREE.BufferGeometry().setFromPoints([0, 1, 2, 3, 4, 5].map((i) => new THREE.Vector3(p.x + 0.8 + Math.sin(i) * 0.15, 6.1 - i * 0.35, p.z - 9))), new THREE.LineBasicMaterial({ color: 0x0b0b10 }));
    scene.add(tail);
    const acts = [
      ["KEJAR LAYANGAN PUTUS", "+LEDAKAN · 2 JAM", true],
      ["KULI PANGGUL DI PASAR", "+STAMINA · +RP 40RB", false],
      ["FUTSAL SAMA ANAK RT", "+TEKNIK · +SEMANGAT", false],
      ["NONGKRONG DI WARKOP", "INFO RIVAL · QUEST", false],
      ["TIDUR SIANG", "PULIHKAN TENAGA", false],
    ];
    const cond = [["TENAGA", 64, "#ffe600"], ["PERUT", 40, "#ff9a1f"], ["CEDERA", 12, "#ff2d1f"], ["SEMANGAT", 82, "#33e1ff"]];
    $("ui").innerHTML = `
      <div class="abs" style="left:0;top:0;bottom:0;width:250px;background:linear-gradient(90deg,rgba(11,11,16,.88),rgba(11,11,16,.55) 80%,transparent)"></div>
      <div class="abs" style="left:14px;top:10px;display:flex;align-items:flex-end;gap:8px;transform:rotate(-5deg)">
        <div class="anton stroke" style="font-size:64px;line-height:.9;color:#fff;text-shadow:4px 4px 0 #ff2d1f">14</div>
        <div><div class="anton" style="font-size:20px;line-height:1;color:#ffe600">SELASA</div><div class="slab anton" style="padding:0 8px;font-size:13px;background:#ff2d1f"><span style="display:inline-block">SIANG · CERAH</span></div></div>
      </div>
      <div class="abs" style="left:46px;top:108px">${radar([72, 58, 46, 64, 50, 38], 140)}</div>
      <div class="abs" style="left:14px;bottom:14px;width:200px;display:flex;flex-direction:column;gap:4px">
        ${cond.map(([k, v, c]) => `<div style="display:flex;align-items:center;gap:8px"><span class="anton" style="width:66px;font-size:11px">${k}</span><div class="bar" style="flex:1"><i style="width:${v}%;background:${c}"></i></div></div>`).join("")}
      </div>
      <div class="abs" style="right:16px;top:14px;display:flex;flex-direction:column;align-items:flex-end;gap:6px">
        <div class="anton stroke" style="font-size:28px;color:#fff;text-shadow:3px 3px 0 #ff2d1f;transform:rotate(-3deg)">MAU NGAPAIN?</div>
        ${acts.map(([t, d, sel], i) => `<div class="slab" style="width:300px;padding:3px 14px;margin-right:${i * 9}px;background:${sel ? "#fff" : "rgba(11,11,16,.92)"};border-color:${sel ? "#0b0b10" : "#fff"}"><span style="display:block"><span class="anton" style="font-size:16px;color:${sel ? "#ff2d1f" : "#fff"}">${t}</span><span style="display:block;font-size:10px;font-weight:800;color:${sel ? "#0b0b10" : "#ffe600"}">${d}</span></span></div>`).join("")}
      </div>
      <div class="abs" style="right:16px;bottom:14px;background:#0b0b10;border:2px solid #ffe600;padding:5px 12px;transform:skewX(-12deg)">
        <div style="transform:skewX(12deg)"><div class="anton" style="font-size:12px;color:#ffe600">MALAM INI 23:00</div><div style="font-size:11px;font-weight:800">Balap vs BONGKENG · Gang Kenari</div></div></div>`;
    return { scene, cam };
  },

  // 7. Pilihan gaya karakter
  styles() {
    $("bg").style.background = "#0b0b10";
    const cards = [
      ["A", "TOON TEGAS", "Cel-shading + outline tebal, proporsi remaja. Paling cocok dengan UI ala Persona.", "#ff2d1f", "REKOMENDASI"],
      ["B", "CHUNKY ARCADE", "Kepala besar, badan bulat. Lucu, ringan di HP, cocok untuk humor.", "#33e1ff", ""],
      ["C", "LOW POLY POLOS", "Bidang datar tanpa outline, seperti Ngetem. Paling ringan, kurang menonjol.", "#ffe600", ""],
    ];
    $("bg").innerHTML = `<div class="abs halftone-w" style="inset:0;opacity:.35"></div>` + cards.map(([l, t, d, c, tag], i) => `
      <div class="abs" style="left:${14 + i * 277}px;top:14px;width:262px;bottom:14px;background:${c};clip-path:polygon(6% 0,100% 0,94% 100%,0 100%)"></div>
      <div class="abs halftone" style="left:${14 + i * 277}px;top:14px;width:262px;bottom:14px;clip-path:polygon(6% 0,100% 0,94% 100%,0 100%)"></div>`).join("");
    $("fg").innerHTML = cards.map(([l, t, d, c, tag], i) => `
      <div class="abs" style="left:${30 + i * 277}px;top:22px">
        <div class="anton stroke" style="font-size:46px;line-height:1;color:#fff;text-shadow:3px 3px 0 #0b0b10">${l}</div>
        <div class="anton" style="font-size:16px;color:#0b0b10;margin-top:-4px;width:80px;line-height:1.05">${t}</div>
        ${tag ? `<div class="tag" style="background:#0b0b10;color:#ffe600;border-color:#fff;margin-top:4px">${tag}</div>` : ""}
      </div>
      <div class="abs" style="left:${108 + i * 277}px;top:24px;width:150px;background:#0b0b10;border:2px solid #fff;padding:5px 8px;font-size:10px;font-weight:700;line-height:1.3">${d}</div>`).join("");
    const scene = heroScene();
    const W = 6.2;
    const cam = new THREE.OrthographicCamera(-W / 2, W / 2, W / 2 / aspect, -W / 2 / aspect, 0.1, 50);
    cam.position.set(-3.0, 2.0, -7);
    cam.lookAt(0, 1.0, 0);
    cam.updateMatrixWorld();
    // letakkan tiap karakter di tengah kartunya (diproyeksikan dari posisi layar)
    ["toon", "chunky", "lowpoly"].forEach((st, i) => {
      const cx = 14 + i * 277 + 131;
      const a = groundAt(cam, cx - 38, 366);
      placeRunner(scene, st, "kilat", "sprint", a.x, a.z, 0.55);
      const b = groundAt(cam, cx + 62, 360);
      placeRunner(scene, st, "bongkeng", "stand", b.x, b.z, 0.35).scale.setScalar(0.92);
    });
    return { scene, cam };
  },
};

// Lampu sorot pelari untuk adegan malam versi komik: pelari harus paling terang.
function comicNight(scene, x, z, from) {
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

const COMIC_SETUP = {
  title: { ink: [1.6, 60] },
  result: { ink: [1.6, 60] },
  start: { night: [0, 0.3, [-1.5, 2.4, 2.8]], ink: [1.4, 26] },
  race: { night: [0, -48, [-2, 2.2, 2.5]], ink: [1.4, 26] },
  finish: { night: [0, -100, [3.5, 2.2, 0.5]], ink: [1.4, 30] },
  day: { day: true, ink: [1.6, 60] },
};

// tekstur nomor punggung & spanduk memakai font Anton, jadi muat font dulu
await Promise.all([document.fonts.load("64px Anton"), document.fonts.load("20px Marker")]);
const { scene, cam } = SHOTS[shot]();
if (cam.isPerspectiveCamera) updateGlowPoints(cam, renderer.getDrawingBufferSize(new THREE.Vector2()).y);
let draw = () => renderer.render(scene, cam);
if (COMIC) {
  const cfg = COMIC_SETUP[shot] || { ink: [1.5, 50] };
  comicify(scene);
  scene.traverse((o) => { if (o.isMesh && o.material && o.material.side === THREE.BackSide) o.userData.outline = true; });
  HATCH.uExposure.value = 1.0;
  if (cfg.night) comicNight(scene, ...cfg.night);
  if (cfg.day) {
    scene.background = new THREE.Color(0x7cc8ff);
    scene.fog = new THREE.Fog(0xffe0b0, 30, 110);
    HATCH.uShadowTint.value.setRGB(0.82, 0.62, 0.9);
    scene.traverse((o) => {
      if (o.isDirectionalLight) { o.color.set(0xffd9a0); o.intensity = 2.8; o.shadow.bias = -0.0006; o.shadow.normalBias = 0.03; }
      if (o.isHemisphereLight) { o.color.set(0xfff0d8); o.groundColor.set(0xb0785a); o.intensity = 1.3; }
    });
  }
  const ink = new InkRenderer(renderer);
  ink.mat.uniforms.thick.value = cfg.ink[0];
  ink.mat.uniforms.fadeFar.value = cfg.ink[1];
  draw = () => ink.render(scene, cam);
}
draw();
requestAnimationFrame(() => {
  draw();
  document.title = "ready";
});
