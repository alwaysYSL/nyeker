// Nyeker: prototipe balapan. Satu balapan lawan Bongkeng di Gang Mawar.
import * as THREE from "three";
import { buildArena, updateGlowPoints, updateCrowdLOD, setCrowdShells } from "../src/scene.js";
import { comicify, comicMat, InkRenderer, HATCH } from "../src2/comic.js";
import { createCharacter2, setPose2 } from "../src2/character2.js";
import { bakeCharacter } from "../src2/bake.js";
import { createCharacter3, loadModel } from "../src2/model3d.js";
import * as R from "./race.js";
import { TRACKS, countdownBeats } from "./music.js";
import { animate, posesFor } from "./anim.js";
import { displayPhase } from "./gait.js";
import { createSpeedLines } from "./anime.js";
import { sfx } from "./audio.js";
import { createBench } from "./bench.js";
import { transition, animateResult, finishStamp, createTape } from "./juice.js";
import { bakeStaticLights } from "../src2/bakelight.js";

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const DEBUG = params.has("debug");
const MANUAL = params.has("manual");
const isTouch = matchMedia("(pointer: coarse)").matches;
const LANE = { k: -0.75, b: 0.8 };
const BET = 150;
const FINISH_HOLD = 0.9; // detik "foto finis" sebelum layar hasil
const SLOW = 0.33; // kecepatan waktu saat slow-mo
const SLOW_IN = 0.45; // detik peralihan ke slow-mo (melambat halus, tidak langsung patah)
const COAST = 0.22; // kecepatan luncuran pelari saat foto finis (x kecepatan lari)

const store = {
  load(k, d) {
    try {
      const v = localStorage.getItem("nyeker." + k);
      return v === null ? d : JSON.parse(v);
    } catch {
      return d;
    }
  },
  save(k, v) {
    try {
      localStorage.setItem("nyeker." + k, JSON.stringify(v));
    } catch {
      // mode privat: abaikan
    }
  },
};

const QUALITY = {
  tinggi: { dpr: 2, ink: true, shadow: 2048, label: "TINGGI" },
  // scale: dunia 3D digambar 85% (teks & tombol tetap tajam). Realme RMX2193: 45 -> 57 fps.
  sedang: { dpr: 1.5, scale: 0.85, ink: true, shadow: 1024, label: "SEDANG" },
  rendah: { dpr: 1, ink: false, shadow: 0, label: "RENDAH" },
};
const Q_ORDER = ["tinggi", "sedang", "rendah"];
// cangkang tepi penonton digambar untuk tingkat detail < nilai ini (0..3, bawaan 1)
const SHELL_PARAM = parseInt(params.get("shell"), 10);
const CROWD_SHELL_LOD = Number.isFinite(SHELL_PARAM) ? Math.max(0, Math.min(3, SHELL_PARAM)) : 1;
let quality = params.get("q") || store.load("quality", isTouch ? "sedang" : "tinggi");
if (!QUALITY[quality]) quality = "sedang";
let soundOn = store.load("sound", true);
let musicOn = store.load("music", true);
let vibrateOn = store.load("vibrate", true);
let money = store.load("money", 500);
let best = store.load("best150", null); // rekor 100 m lama tidak dibandingkan dengan 150 m
sfx.setEnabled(soundOn);
sfx.setMusic(musicOn);
if (!MANUAL) sfx.preload(); // unduh & dekode audio sejak awal

// ---------- renderer & dunia ----------
const canvas = $("scene");
// alpha/stencil mati: kanvas selalu tertutup penuh, stencil tidak dipakai (hemat memori & bandwidth)
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, powerPreference: "high-performance" });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

await Promise.all([document.fonts.load("64px Anton"), document.fonts.load("20px Marker")]).catch(() => {});

const D = R.DISTANCE; // panjang lintasan (m)
const scene = buildArena({ night: true, animatedCrowd: true, lamps: 5, gap: [11 - D, -4 - D, 1], finish: D });
comicify(scene);
scene.traverse((o) => { if (o.isMesh && o.material && o.material.side === THREE.BackSide) o.userData.outline = true; });
scene.traverse((o) => { if (o.isHemisphereLight) o.intensity = 2.1; });
HATCH.uExposure.value = 0.5;
HATCH.uShadowTint.value.setRGB(0.72, 0.68, 1.0);
const sun = scene.userData.sun;
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.03;
Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 40 });
const heroKey = new THREE.PointLight(0xffe2b8, 30, 9, 1.2);
const heroRim = new THREE.DirectionalLight(0x6fd8ff, 2.2);
scene.add(heroKey, heroRim, heroRim.target);

// ?model=3d: pelari memakai model 3D (assets/model/*.glb). Kalau gagal dimuat, kembali ke model kode.
const MODEL3D = params.get("model") === "3d";
const models = {};
if (MODEL3D) {
  for (const who of ["kilat", "bongkeng"]) {
    try {
      models[who] = await loadModel(`./assets/model/${who}.glb`);
    } catch (e) {
      console.warn("model 3D gagal dimuat, pakai model kode:", who, e);
    }
  }
}
function makeRunner(outfit, x) {
  let ch;
  if (models[outfit]) ch = createCharacter3(outfit, models[outfit], { expression: "grit" });
  else {
    ch = createCharacter2(outfit, { expression: "grit" });
    bakeCharacter(ch);
  }
  ch.position.set(x, 0, 0.3);
  scene.add(ch);
  return { ch, poses: posesFor(ch) };
}
const K = makeRunner("kilat", LANE.k);
const B = makeRunner("bongkeng", LANE.b);
const starter = createCharacter2("starter", { expression: "shout" });
bakeCharacter(starter);
setPose2(starter, "flag");
starter.position.set(1.75, 0, -1.6);
starter.rotation.y = -0.5;
const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.7), comicMat({ color: 0xffe600 }).clone());
cloth.material.side = THREE.DoubleSide;
cloth.position.set(0.28, 0, 0);
starter.userData.joints.handR.add(cloth);
scene.add(starter);

// Umpan balik di kaki: tiap ketukan meninggalkan letupan kecil di aspal di bawah kaki yang
// diketuk (biru = irama pas, oranye = ngebut, putih = pelan, merah = salah kaki).
// Cahaya di bawah pelari menyala biru saat iramanya di zona pas, oranye saat ngebut.
const cueMat = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, fog: false, blending: THREE.AdditiveBlending });
const puffGeo = new THREE.RingGeometry(0.06, 0.16, 40).rotateX(-Math.PI / 2);
const puffs = [];
for (let i = 0; i < 6; i++) {
  const m = new THREE.Mesh(puffGeo, cueMat(0xffffff, 0));
  m.userData.noInk = true;
  m.renderOrder = 3;
  m.frustumCulled = false;
  m.visible = false;
  scene.add(m);
  puffs.push({ m, t: 0 });
}
let puffI = 0;
const zoneGlow = new THREE.Mesh(new THREE.CircleGeometry(0.6, 48).rotateX(-Math.PI / 2), cueMat(0x33e1ff, 0));
zoneGlow.userData.noInk = true;
zoneGlow.renderOrder = 2;
zoneGlow.frustumCulled = false;
zoneGlow.visible = false;
scene.add(zoneGlow);
const PUFF_COLOR = { pas: 0x33e1ff, ngebut: 0xff8a1f, pelan: 0xffffff, wrong: 0xff2d1f, stumble: 0xff2d1f };
function footPuff(foot, kind) {
  const p = puffs[puffI++ % puffs.length];
  p.m.material.color.setHex(PUFF_COLOR[kind] || 0xffffff);
  p.m.position.set(LANE.k + (foot === "R" ? 0.1 : -0.1), 0.022, K.ch.position.z - 0.22);
  p.t = kind === "pelan" ? 0.55 : 1;
  p.m.visible = true;
}

// Lampu jalan & sorot motor tidak berubah: cahayanya ke dunia dipanggang sekali di sini.
const staticLights = [];
scene.traverse((o) => { if ((o.isPointLight || o.isSpotLight) && o !== heroKey) staticLights.push(o); });
const bakedLights = bakeStaticLights(scene.userData.group, staticLights, heroKey);

// Dunia statis (jalan, rumah, penonton, lampu): matriksnya dihitung sekali saja,
// tidak ditelusuri ulang tiap frame.
const world = scene.userData.group;
world.updateMatrixWorld(true);
world.traverse((o) => {
  o.matrixAutoUpdate = false;
  o.matrixWorldAutoUpdate = false;
});

const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 160);
let ink = null;

// ?res=0.5..1: ganti skala resolusi dunia 3D bawaan, untuk dicoba di HP
let RES = params.has("res") ? Math.min(1, Math.max(0.5, Number(params.get("res")) || 1)) : null;
const resScale = () => RES ?? QUALITY[quality].scale ?? 1;

function applyQuality() {
  const Q = QUALITY[quality];
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, Q.dpr) * resScale());
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  sun.castShadow = Q.shadow > 0;
  if (Q.shadow && sun.shadow.mapSize.x !== Q.shadow) {
    sun.shadow.mapSize.set(Q.shadow, Q.shadow);
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
  }
  if (Q.ink) {
    ink = ink || new InkRenderer(renderer);
    ink.mat.uniforms.thick.value = 1.6 * resScale(); // tebal garis tinta di layar tetap sama
    ink.resize();
  }
  // pass tinta menggambar siluet penonton jauh, jadi cangkang tepinya cukup untuk yang dekat
  setCrowdShells(scene, Q.ink ? CROWD_SHELL_LOD : 3);
  $("q-label").textContent = `KUALITAS: ${Q.label}`;
  $("rotate").classList.toggle("hidden", !(isTouch && window.innerHeight > window.innerWidth));
}
window.addEventListener("resize", applyQuality);

// ---------- state ----------
const G = {
  mode: "menu",
  modeT: 0, // detik sejak mode dimulai (waktu nyata)
  holding: false,
  falseStarts: 0,
  count: null,
  raceT: 0,
  goReal: 0,
  timeScale: 1,
  slowT: 0, // detik sejak slow-mo mulai
  slowmo: false,
  firstFinish: null,
  finishT: null, // detik sejak foto finis dimulai
  coast: 0, // sisa luncuran pelari di foto finis (hanya tampilan)
  ending: false, // hasil sudah dihitung, menunggu layar tertutup sapuan
  k: null,
  b: null,
  aiRt: 0,
  tauntDone: false,
  shake: 0,
  hype: 0.3,
  lastSimWall: performance.now(),
  outcome: null,
  fps: { frames: 0, t: 0, low: 0, checked: false },
  leanT: { k: 0, b: 0 },
  lastZone: null,
  thumbsT: 0,
  glowO: 0,
  ngebut: 0,
  ngSlow: 0, // ngebut yang lebih lambat menyusul: kamera merunduk & mendekat setelah sudut melebar
  roll: 0, // kemiringan kamera (rad)
  orbit: null, // awal putaran kamera ke samping saat slow-mo
  resultAt: 0,
  prevMode: null,
};

const tape = createTape(scene, -D);
// pindah layar lewat sapuan; uji otomatis (?manual=1) langsung tanpa animasi
const go2 = (swap) => (MANUAL ? swap() : transition($("wipe"), swap));

const speedLines = createSpeedLines();
// pengguna yang meminta gerak dikurangi: tanpa garis kecepatan, kamera tidak miring,
// dan slow-mo langsung ke kamera samping tanpa putaran
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

function resetRace() {
  G.k = R.createRunner(R.STATS.kilat);
  G.b = R.createAI(R.STATS.bongkeng, { seed: (Math.random() * 1e9) | 0, skill: R.RIVAL_SKILL });
  G.raceT = 0;
  G.timeScale = 1;
  G.slowT = 0;
  G.slowmo = false;
  G.firstFinish = null;
  G.finishT = null;
  G.coast = 0;
  tape.reset();
  G.ending = false;
  $("finis-stamp").classList.add("hidden");
  $("cine-label").textContent = "● SLOW-MO";
  G.tauntDone = false;
  G.leanT = { k: 0, b: 0 };
  G.lastZone = null;
  G.glowO = 0;
  G.ngebut = 0;
  G.ngSlow = 0;
  G.roll = 0;
  G.orbit = null;
  G.outcome = null;
  K.ch.position.set(LANE.k, 0, 0.3);
  B.ch.position.set(LANE.b, 0, 0.3);
  setPose2(starter, "flag");
  document.body.classList.remove("slowmo");
  $("letterbox").classList.add("hidden");
}
resetRace();

// ---------- layar ----------
const SCREENS = ["menu", "howto", "intro", "result", "settings"];
function showScreen(name) {
  for (const s of SCREENS) $(s).classList.toggle("hidden", s !== name);
  $("hud").classList.toggle("hidden", !["set", "count", "race"].includes(G.mode));
}

function setMode(mode) {
  G.prevMode = G.mode;
  G.mode = mode;
  G.modeT = 0;
  cutCamera = true;
  if (mode === "menu") {
    resetRace();
    refreshMenu();
    showScreen("menu");
  } else if (mode === "howto") showScreen("howto");
  else if (mode === "settings") {
    refreshMenu();
    showScreen("settings");
  }
  else if (mode === "intro") {
    resetRace();
    buildStatsCompare();
    showScreen("intro");
  } else if (mode === "set") {
    G.holding = false;
    G.count = null;
    if (G.prevMode !== "falsestart") startRaceTrack();
    showScreen(null);
    callout(isTouch ? "TAHAN!" : "TAHAN SPASI!", "", "lepas saat TIGA, lalu ketuk kiri-kanan");
    hint(isTouch ? "Tahan jempol di layar untuk siap-siap" : "Tahan SPASI untuk siap-siap");
    hideShout();
  } else if (mode === "result") showScreen("result");
}

function refreshMenu() {
  $("s-label").textContent = `SUARA: ${soundOn ? "NYALA" : "MATI"}`;
  $("m-label").textContent = `MUSIK: ${musicOn ? "NYALA" : "MATI"}`;
  $("v-label").textContent = navigator.vibrate ? `GETAR: ${vibrateOn ? "NYALA" : "MATI"}` : "GETAR: TIDAK ADA DI HP INI";
  $("q-label").textContent = `KUALITAS: ${QUALITY[quality].label}`;
  $("money").textContent = `DUIT JALANAN: ${money < 0 ? "-" : ""}${Math.abs(money)}RB${money < 0 ? " (UTANG)" : ""}`;
  $("best").textContent = `REKOR: ${best ? best.toFixed(2).replace(".", ",") + " DTK" : "-"}`;
}

function buildStatsCompare() {
  const a = R.STATS.kilat;
  const b = R.STATS.bongkeng;
  const rows = [["ledakan", "LEDAKAN"], ["kecepatan", "KECEPATAN"], ["stamina", "STAMINA"], ["reaksi", "REAKSI"], ["teknik", "TEKNIK"], ["mental", "MENTAL"]];
  // kamera depan: Bongkeng tampil di kiri layar, Kilat di kanan
  $("stats-cmp").innerHTML = rows.map(([k, l]) => `
    <span class="n">${b[k]}</span><div class="bar" style="transform:skewX(-20deg) scaleX(-1)"><i style="width:${b[k]}%;background:#2f6fd8"></i></div>
    <span class="lbl">${l}</span>
    <div class="bar"><i style="width:${a[k]}%;background:#ff2d1f"></i></div><span class="n">${a[k]}</span>`).join("");
}

// Animasi diulang lewat Web Animations API: tidak perlu membaca offsetWidth (memaksa layout).
const POP = [
  { opacity: 0, transform: "rotate(-10deg) scale(.6)" },
  { opacity: 1, transform: "rotate(-10deg) scale(1.15)", offset: 0.2 },
  { opacity: 1, transform: "rotate(-10deg) scale(1)", offset: 0.7 },
  { opacity: 0, transform: "rotate(-10deg) scale(1) translateY(-10px)" },
];
const CALLPOP = [{ transform: "rotate(-8deg) scale(1.6)", opacity: 0 }, { transform: "rotate(-8deg) scale(1)", opacity: 1 }];
const HIT = [{ transform: "scale(1.35)", background: "#ffe600", borderColor: "#ffe600" }, { transform: "scale(1)" }];
function restartAnim(el, frames, ms) {
  if (el._anim) el._anim.cancel();
  el._anim = el.animate ? el.animate(frames, { duration: ms, easing: "ease-out" }) : null;
}

let calloutTimer = null;
function callout(text, cls = "", sub = "", hold = 0) {
  const el = $("callout");
  el.textContent = text;
  el.className = "anton stroke " + cls;
  restartAnim(el, CALLPOP, 350);
  $("subcall").textContent = sub;
  clearTimeout(calloutTimer);
  if (hold) calloutTimer = setTimeout(() => { el.textContent = ""; $("subcall").textContent = ""; }, hold);
}

let hintTimer = null;
function hint(text, ms = 0) {
  const el = $("hint");
  el.textContent = text;
  el.classList.toggle("hidden", !text);
  clearTimeout(hintTimer);
  if (ms) hintTimer = setTimeout(() => el.classList.add("hidden"), ms);
}

let shoutTimer = null;
function shout(text, ms = 1600, pos = null) {
  const el = $("crowd-shout");
  el.textContent = text;
  el.classList.remove("hidden");
  if (pos) Object.assign(el.style, pos);
  clearTimeout(shoutTimer);
  shoutTimer = setTimeout(hideShout, ms);
}
function hideShout() {
  $("crowd-shout").classList.add("hidden");
}

let toastTimer = null;
function toast(text) {
  const el = $("toast");
  el.textContent = text;
  el.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add("hidden"), 2200);
}

function judgePopup(kind) {
  const el = $("judge");
  const txt = { pas: "PAS!", ngebut: "NGEBUT!", wrong: "SALAH KAKI!", stumble: "KESANDUNG!", lean: "DORONG!", early: "KECEPETAN!" }[kind] || kind;
  el.textContent = txt;
  el.className = "anton stroke " + ({ pas: "perfect", lean: "perfect", ngebut: "ngebut", early: "stumble", wrong: "stumble" }[kind] || kind);
  restartAnim(el, POP, 500);
}

// ---------- jam ketukan ----------
// Satu jam untuk lagu balapan, hitung mundur, simulasi, dan aba-aba ritme. Kalau lagu
// balapan diputar, ketukan 0 = saat awal loop TERDENGAR (bukan saat dijadwalkan). Tanpa suara
// (atau saat pengujian), jam virtual dengan tempo yang sama.
const BEAT_MS = 60000 / TRACKS.balapan.bpm;
const beatClock = { t0: 0 };
const wallNow = () => (MANUAL ? clock * 1000 : performance.now());
const beatAt = (ms) => (ms - beatClock.t0) / BEAT_MS;
const msAtBeat = (b) => beatClock.t0 + b * BEAT_MS;
function syncClock() {
  const m = sfx.music;
  if (m && m.current === "balapan") beatClock.t0 = m.perfAtBeat(0);
}
function startRaceTrack() {
  const m = sfx.music;
  if (m && m.play("balapan", { delay: 0.12, fadeIn: 0.6 })) syncClock();
  else beatClock.t0 = wallNow() + 120;
}

// ---------- hitung mundur & start ----------
function startCount() {
  syncClock();
  const C = countdownBeats(beatAt(wallNow()));
  G.count = { ...C, said: 0, nodes: [] };
  // bunyi aba-aba dijadwalkan persis di ketukannya
  const m = sfx.music;
  if (m && m.current === "balapan") {
    G.count.nodes.push(sfx.at("hitung", m.ctxAtBeat(C.satu), { gain: 0.8 }), sfx.at("hitung", m.ctxAtBeat(C.dua), { gain: 0.8 }), sfx.at("mulai", m.ctxAtBeat(C.go), { gain: 0.7 }));
  }
  hint("");
  callout("SIAP...", "", "");
}

function updateCount() {
  const C = G.count;
  if (!C) return;
  const b = beatAt(wallNow());
  if (C.said < 1 && b >= C.satu) { C.said = 1; callout("SATU...", "", ""); }
  if (C.said < 2 && b >= C.dua) { C.said = 2; callout("DUA...", "", ""); }
  if (C.fake !== null && C.said < 3 && b >= C.fake) { C.said = 3; shout("TIGAAA!! (bohong)", 700, { right: "10%", top: "28%" }); }
  if (b >= C.go) go(C.go);
}

function go(goBeat) {
  G.mode = "race";
  G.modeT = 0;
  // TIGA tepat di ketukan goBeat; waktu simulasi dihitung dari saat itu (bukan dari frame ini)
  beatClock.t0 = msAtBeat(goBeat);
  G.goReal = beatClock.t0;
  G.raceT = Math.max(0, (wallNow() - G.goReal) / 1000);
  G.aiRt = R.aiReaction(G.b);
  callout("TIGA!", "go", "", 700);
  sfx.roar();
  G.shake = 0.35;
  setPose2(starter, "cheer");
  cloth.visible = true;
  showScreen(null);
  if (!G.holding) launchPlayer(0.5); // (jarang) tidak sedang menahan: anggap telat
}

function launchPlayer(rt) {
  if (G.k.started) return;
  R.launch(G.k, Math.max(0, rt));
  G.thumbsT = wallNow();
  hint(isTouch ? "Ketuk KIRI-KANAN bergantian · jaga irama di zona PAS · lebih cepat = NGEBUT" : "F / J bergantian · jaga irama di zona PAS · lebih cepat = NGEBUT", 3500);
}

function falseStart() {
  G.falseStarts++;
  for (const n of G.count?.nodes || []) n?.stop();
  G.count = null;
  sfx.falseStart();
  shout("HUUUUU!! CURI START!", 1400, { right: "12%", top: "30%" });
  G.mode = "falsestart";
  G.modeT = 0;
  if (G.falseStarts >= 2) {
    callout("DISKUALIFIKASI!", "bad", "curi start 2 kali");
  } else {
    callout("CURI START!", "bad", `peringatan ${G.falseStarts}/2`);
  }
}


// ---------- input ----------
function rightDown(eventTime) {
  sfx.unlock();
  if (G.mode === "set") {
    G.holding = true;
    G.mode = "count";
    G.modeT = 0;
    startCount();
  } else if (G.mode === "race" && !G.k.started) G.holding = true;
}

function rightUp() {
  const wasHolding = G.holding;
  G.holding = false;
  if (G.mode === "count" && wasHolding) falseStart();
  else if (G.mode === "race" && wasHolding && !G.k.started) launchPlayer((wallNow() - G.goReal) / 1000);
}

// Waktu sentuhan sebenarnya: event.timeStamp dicatat browser saat jari menyentuh layar,
// jadi irama tetap terukur rapi walau JavaScript sedang sibuk menggambar frame.
function eventTime(e) {
  const now = performance.now();
  const t = e && e.timeStamp;
  return t > now - 500 && t <= now + 1 ? t : now;
}

// Satu ketukan jempol = satu langkah kaki itu.
function playerFoot(foot, evTime = performance.now()) {
  const k = G.k;
  if (G.mode !== "race" || !k.started || k.time !== null || G.firstFinish !== null) return;
  const t = G.raceT + ((evTime - G.lastSimWall) / 1000) * G.timeScale;
  const res = R.footTap(k, foot, t);
  if (!res) return;
  footPuff(foot, res.judge);
  sfx.step(res.judge === "wrong" ? 0.5 : 0.9);
  if (res.judge === "wrong" || res.judge === "stumble") {
    judgePopup(res.judge);
    sfx.judge("stumble");
    if (vibrateOn) navigator.vibrate?.(40);
    G.lastZone = null;
  } else if (res.judge !== G.lastZone) {
    // teks hanya saat zona berganti, bukan tiap ketukan
    if (res.judge !== "pelan" && k.pos > 3) {
      judgePopup(res.judge);
      if (res.judge === "ngebut") sfx.gas();
    }
    G.lastZone = res.judge;
  }
}

function doLean() {
  if (G.mode !== "race" || G.firstFinish !== null) return;
  const res = R.lean(G.k);
  if (!res) return;
  judgePopup(res === "early" ? "early" : "lean");
  sfx.judge(res === "perfect" ? "perfect" : "good");
  G.leanT.k = 0.01;
}

const touch = $("touch");
const pointers = new Map();
touch.addEventListener("pointerdown", (e) => {
  e.preventDefault();
  sfx.unlock();
  const side = e.clientX < window.innerWidth * 0.5 ? "L" : "R";
  pointers.set(e.pointerId, { side, y0: e.clientY, t0: performance.now(), swiped: false });
  try { touch.setPointerCapture(e.pointerId); } catch { /* tidak wajib */ }
  if (G.mode === "race" && G.k.started) playerFoot(side, eventTime(e));
  else rightDown();
});
touch.addEventListener("pointermove", (e) => {
  const p = pointers.get(e.pointerId);
  if (!p || p.swiped) return;
  if (p.y0 - e.clientY > 40 && performance.now() - p.t0 < 450) {
    p.swiped = true;
    doLean();
  }
});
function pointerEnd(e) {
  if (!pointers.has(e.pointerId)) return;
  pointers.delete(e.pointerId);
  rightUp();
}
touch.addEventListener("pointerup", pointerEnd);
touch.addEventListener("pointercancel", pointerEnd);

const KEY_L = new Set(["KeyF", "KeyA", "ArrowLeft"]);
const KEY_R = new Set(["KeyJ", "KeyL", "ArrowRight"]);
window.addEventListener("keydown", (e) => {
  if (e.repeat) return;
  const foot = KEY_L.has(e.code) ? "L" : KEY_R.has(e.code) ? "R" : null;
  if (foot || e.code === "Space") {
    e.preventDefault();
    if (G.mode === "race" && G.k.started) {
      if (foot) playerFoot(foot, eventTime(e));
    } else rightDown();
  } else if (e.code === "KeyW" || e.code === "ArrowUp") doLean();
  else if (e.code === "Enter" || e.code === "Escape") {
    if (G.mode === "menu") act("race");
    else if (G.mode === "intro") act("toline");
    else if (G.mode === "result") act(e.code === "Escape" ? "menu" : "race");
    else if (G.mode === "howto" || G.mode === "settings") act("menu");
  }
});
window.addEventListener("keyup", (e) => {
  if (KEY_L.has(e.code) || KEY_R.has(e.code) || e.code === "Space") rightUp();
});

function act(name) {
  sfx.unlock();
  sfx.click();
  if (name === "race") {
    if (isTouch && document.documentElement.requestFullscreen && !document.fullscreenElement) {
      document.documentElement.requestFullscreen().then(() => screen.orientation?.lock?.("landscape")).catch(() => {});
    }
    go2(() => {
      G.falseStarts = 0;
      setMode("intro");
    });
  } else if (name === "toline") go2(() => setMode("set"));
  else if (name === "howto" || name === "settings" || name === "menu") go2(() => setMode(name));
  else if (name === "music") {
    musicOn = !musicOn;
    sfx.setMusic(musicOn);
    store.save("music", musicOn);
    refreshMenu();
  } else if (name === "vibrate") {
    vibrateOn = !vibrateOn;
    store.save("vibrate", vibrateOn);
    if (vibrateOn) navigator.vibrate?.(30);
    refreshMenu();
  }
  else if (name === "quality") {
    quality = Q_ORDER[(Q_ORDER.indexOf(quality) + 1) % Q_ORDER.length];
    store.save("quality", quality);
    applyQuality();
  } else if (name === "sound") {
    soundOn = !soundOn;
    sfx.setEnabled(soundOn);
    store.save("sound", soundOn);
    refreshMenu();
  }
}
document.querySelectorAll("[data-act]").forEach((b) => b.addEventListener("click", () => act(b.dataset.act)));

// ---------- hasil ----------
function finishRace(dq = false) {
  if (G.ending) return; // dipanggil tiap frame selama layar belum tertutup: hitung sekali
  G.ending = true;
  const k = G.k;
  const b = G.b;
  // Hasil langsung keluar begitu pelari pertama menyentuh garis.
  // Bongkeng belum finis: sisa larinya disimulasikan sampai garis (simulasi murni, instan).
  // Kilat belum finis: selisihnya ditampilkan sebagai jarak yang tersisa (meter).
  let kt = k.time;
  let bt = b.time;
  let bAtEnd = null; // keadaan Bongkeng di garis; baru dipakai setelah layar tertutup
  if (!dq && kt !== null && bt === null) {
    const seen = { ...b }; // yang sedang tampil di layar tidak boleh ikut maju
    let t = G.raceT;
    for (let i = 0; i < 20 * 120 && b.time === null; i++) {
      t += SUB;
      R.stepAI(b, SUB, t);
    }
    bt = b.time;
    bAtEnd = { ...b };
    Object.assign(b, seen);
  }
  const kEst = !dq && kt === null;
  const left = Math.max(0, R.DISTANCE - k.pos - R.chestOffset(k));
  const win = !dq && k.time !== null && (bt === null || k.time < bt);
  G.outcome = dq ? "dq" : win ? "win" : "lose";
  money += win ? BET : -BET;
  store.save("money", money);
  if (!dq && k.time && (!best || k.time < best)) {
    best = k.time;
    store.save("best150", best);
  }
  const f = (x) => x.toFixed(2).replace(".", ",");
  const rows = dq
    ? [["STATUS", "CURI START 2X"], ["DUIT JALANAN", `-${BET}RB`, true]]
    : [
      ["WAKTU", kEst ? "BELUM FINIS" : `${f(kt)} DTK`],
      ["BONGKENG", `${f(bt)} DTK`],
      ["SELISIH", kEst ? `${f(left)} M` : `${f(Math.abs(kt - bt))} DTK`],
      ["REAKSI START", `${Math.round(k.reaction * 1000)} MS`],
      ["LANGKAH PAS", `${Math.round(((k.counts.pas + k.counts.ngebut) / Math.max(1, k.counts.steps)) * 100)}% · SALAH KAKI ${k.counts.wrong}`],
      ["DUIT JALANAN", `${win ? "+" : "-"}${BET}RB`, true],
    ];
  $("res-rows").innerHTML = rows.map(([a, v, hl], i) => `<div class="slab${hl ? " hl" : ""}" style="margin-left:${i * 8}px"><span><span class="k">${a}</span><span class="v">${v}</span></span></div>`).join("");
  $("res-title").textContent = dq ? "DISKUALIFIKASI!" : win ? "MENANG!" : "KALAH!";
  $("res-title").style.fontSize = dq ? "clamp(40px, 13vh, 64px)" : "";
  $("result").classList.toggle("lose", !win);
  const msg = $("res-msg");
  msg.classList.remove("hidden");
  msg.innerHTML = dq
    ? `<b>PAK RW</b>"Curi start mulu. Pulang sana, udah malem!"`
    : win
      ? `<b>PESAN · BANG JARO (BANDAR)</b>"Lumayan juga lu. Besok malem gua ada tawaran. Duitnya gede, asal lu mau ngalah..."`
      : `<b>BONGKENG</b>"Balik latihan dulu sana, bocah. Gang Kenari bukan buat anak kemarin sore."`;
  if (win) sfx.win();
  else sfx.lose();
  go2(() => {
    if (bAtEnd) Object.assign(b, bAtEnd);
    G.resultAt = wallNow();
    G.coast = 0; // kamera hasil menghitung dari posisi simulasi
    $("finis-stamp").classList.add("hidden");
    setMode("result");
    animateResult({ rows: $("res-rows"), title: $("res-title"), msg: $("res-msg"), buttons: document.querySelector(".res-btns") });
  });
}

// ---------- kamera ----------
let cutCamera = true;
const camPos = new THREE.Vector3();
const camLook = new THREE.Vector3();
const tPos = new THREE.Vector3();
const tLook = new THREE.Vector3();
let tFov = 50;
let baseFov = 50;
let tRoll = 0;

// Bingkai kamera samping slow-mo: tengah di antara kedua pelari (yang tertinggal jauh boleh
// keluar layar), garis finis tetap terlihat.
function sideFrame() {
  const lead = Math.max(G.k.pos, G.b.pos);
  const trail = Math.min(G.k.pos, G.b.pos);
  const z = -Math.min(D - 0.5, Math.max((lead + trail) / 2 + 0.3, lead - 3.2));
  return { lead, z, fov: 30 + Math.max(0, Math.min(14, (lead - trail - 3.5) * 4)) };
}
const SIDE = { x: 6.6, y: 0.85, dz: 0.3, lookX: -0.1, lookY: 1.05 };
const SIDE_ANG = Math.atan2(SIDE.x - SIDE.lookX, SIDE.dz);
const SIDE_RAD = Math.hypot(SIDE.x - SIDE.lookX, SIDE.dz);
const ORBIT_M = 3.4; // putaran selesai setelah pelari terdepan maju sejauh ini (sebelum jendela dorong dada)

// Awal slow-mo: catat posisi kamera kejar sekarang (relatif titik putar), lalu kamera memutar
// halus dari belakang ke samping kanan jalur, bukan langsung pindah.
function startOrbit() {
  if (calm) {
    cutCamera = true; // gerak dikurangi: langsung pindah, tanpa putaran
    G.orbit = null;
    return;
  }
  const f = sideFrame();
  G.orbit = {
    lead: f.lead,
    ang: Math.atan2(camPos.x - SIDE.lookX, camPos.z - f.z),
    rad: Math.hypot(camPos.x - SIDE.lookX, camPos.z - f.z),
    y: camPos.y,
    look: [camLook.x, camLook.y, camLook.z - f.z],
    fov: baseFov,
    roll: G.roll,
  };
}

function cameraTarget(time) {
  const k = G.k;
  const kz = -k.pos;
  tRoll = 0;
  switch (G.mode) {
    case "menu":
    case "howto":
    case "settings":
      tPos.set(-0.25 + Math.sin(time * 0.2) * 0.15, 1.3 + Math.sin(time * 0.13) * 0.05, -2.7);
      tLook.set(0.15, 1.1, 0.3);
      tFov = 40;
      break;
    case "intro":
      tPos.set(0.05, 1.42, -3.4 + Math.sin(time * 0.3) * 0.08);
      tLook.set(0.02, 1.25, 0.3);
      tFov = 40;
      break;
    case "set":
    case "count":
    case "falsestart":
      tPos.set(-0.1, 1.35, 4.1 - Math.min(G.modeT, 4) * 0.12);
      tLook.set(0.2, 1.1, -14);
      tFov = 50;
      break;
    case "race":
      if (G.finishT !== null) {
        // foto finis: dari depan garis, tepat di tengah dua jalur (supaya tidak ada yang tampak
        // lebih dekat) dan agak tinggi, jadi yang dadanya menyentuh pita duluan terlihat jelas
        const mx = (LANE.k + LANE.b) / 2;
        tPos.set(mx, 2.1, -D - 5);
        tLook.set(mx, 0.95, 0.4 - D);
        tFov = 40;
      } else if (G.slowmo) {
        // kamera samping menggeser mengikuti pelari, berhenti di garis finis. Masuknya lewat
        // putaran halus dari kamera kejar (belakang) ke samping kanan jalur.
        const f = sideFrame();
        const O = G.orbit;
        const p = O ? smoothstep(0, 1, (f.lead - O.lead) / ORBIT_M) : 1;
        if (p >= 1) {
          tPos.set(SIDE.x, SIDE.y, f.z + SIDE.dz);
          tLook.set(SIDE.lookX, SIDE.lookY, f.z);
          tFov = f.fov;
        } else {
          const ang = O.ang + (SIDE_ANG - O.ang) * p;
          const rad = O.rad + (SIDE_RAD - O.rad) * p;
          tPos.set(SIDE.lookX + Math.sin(ang) * rad, O.y + (SIDE.y - O.y) * p, f.z + Math.cos(ang) * rad);
          tLook.set(O.look[0] + (SIDE.lookX - O.look[0]) * p, O.look[1] + (SIDE.lookY - O.look[1]) * p, f.z + O.look[2] * (1 - p));
          tFov = O.fov + (f.fov - O.fov) * p;
          tRoll = O.roll * (1 - p);
        }
      } else {
        // kamera kejar dari belakang. Ngebut: sudut melebar dulu (pelari seperti melesat menjauh),
        // lalu kamera menyusul: merunduk dekat aspal, mendekat, mendongak ke pelari, dan miring
        // pelan bolak-balik ala anime.
        const sn = k.v / k.p.vmax;
        // penuh sejak ngebut sedang (sama dengan gaya lari anime di animateRunner)
        const e = Math.min(1, G.ngSlow * 1.6);
        tPos.set(LANE.k - 0.6 - 0.1 * e, 0.95 + sn * 0.05 - 0.5 * e, kz + 2.25 - 0.55 * e);
        tLook.set(LANE.k + 0.3, 1.1 + 0.28 * e, kz - 6);
        tFov = 54 + Math.min(1, sn) * 9 + Math.min(1, G.ngebut * 1.6) * 12;
        if (!calm) tRoll = e * (0.065 + 0.03 * Math.sin(time * 0.8));
      }
      break;
    case "result":
      // Kilat di sisi kiri layar (kamera menghadap +Z, jadi +X = kiri layar)
      tPos.set(LANE.k - 0.9, 1.3, kz - 3.6);
      tLook.set(LANE.k - 1.5, 1.05, kz);
      tFov = 34;
      break;
  }
}

function updateCamera(dt, time) {
  cameraTarget(time);
  if (cutCamera) {
    camPos.copy(tPos);
    camLook.copy(tLook);
    baseFov = tFov;
    G.roll = tRoll;
    cutCamera = false;
  } else {
    // kamera balapan mengikuti jalurnya dengan rapat (jalurnya sendiri sudah halus)
    const a = G.mode === "race" ? 1 - Math.exp(-dt * (G.slowmo ? 8 : 10)) : 1 - Math.exp(-dt * 3);
    camPos.lerp(tPos, a);
    camLook.lerp(tLook, a);
    if (G.mode === "race") {
      // sumbu lari dikunci supaya pelari tidak tertinggal kamera
      camPos.z = tPos.z;
      camLook.z = tLook.z;
    }
    baseFov += (tFov - baseFov) * a;
    G.roll += (tRoll - G.roll) * a;
  }
  camera.fov = baseFov;
  camera.position.copy(camPos);
  if (G.shake > 0) {
    camera.position.x += (Math.random() - 0.5) * G.shake * 0.25;
    camera.position.y += (Math.random() - 0.5) * G.shake * 0.25;
    G.shake = Math.max(0, G.shake - dt * 1.2);
  }
  camera.lookAt(camLook);
  if (G.roll) camera.rotateZ(G.roll);
  camera.updateProjectionMatrix();
}

// ---------- HUD ----------
// DOM hanya disentuh kalau nilainya berubah; bilah & penanda digeser dengan transform
// (tidak memicu layout ulang).
const stamEls = [];
for (let i = 0; i < 10; i++) {
  const s = document.createElement("i");
  $("stamina").appendChild(s);
  stamEls.push(s);
}
const H = {
  dist: $("dist").firstChild, prog: $("prog-fill"), mkK: $("mk-k"), mkB: $("mk-b"), speed: $("speed-v"), delta: $("delta"),
  progIn: $("prog-fill").firstChild, hype: $("hype-fill"), progress: $("progress"),
  irama: $("irama"), iramaMk: $("irama-mk"), zPelan: $("z-pelan"), zPas: $("z-pas"), thumbs: $("thumbs"),
  last: new Map(), progW: 0,
};
function put(key, v, apply) {
  if (H.last.get(key) === v) return;
  H.last.set(key, v);
  apply(v);
}
function measureHud() {
  H.progW = H.progress.clientWidth;
  H.last.clear();
}
window.addEventListener("resize", () => requestAnimationFrame(measureHud));

function updateHud() {
  const k = G.k;
  const b = G.b;
  if (!H.progW) measureHud();
  // pk, pb: persen lintasan; angka jarak tetap dalam meter
  const pk = (Math.min(D, k.pos) / D) * 100;
  const pb = (Math.min(D, b.pos) / D) * 100;
  put("dist", Math.min(D, Math.floor(k.pos)), (v) => (H.dist.nodeValue = String(v)));
  put("prog", Math.round(pk * 10) / 10, (v) => {
    H.prog.style.transform = `translateX(${v - 100}%)`;
    H.progIn.style.transform = `translateX(${100 - v}%)`;
  });
  put("mkK", Math.round(pk * H.progW) / 100, (v) => (H.mkK.style.transform = `translateX(${v}px)`));
  put("mkB", Math.round(pb * H.progW) / 100, (v) => (H.mkB.style.transform = `translateX(${v}px)`));
  put("speed", (k.v * 3.6).toFixed(1).replace(".", ","), (v) => (H.speed.textContent = v));
  const gap = b.pos - k.pos;
  let dtxt = "";
  if (k.started && Math.abs(gap) > 0.05) {
    const secs = Math.abs(gap) / Math.max(k.v, 1);
    dtxt = `${gap > 0 ? "TERTINGGAL" : "UNGGUL"} ${secs.toFixed(2).replace(".", ",")} DTK`;
  }
  put("delta", dtxt, (v) => (H.delta.textContent = v));
  put("ahead", gap < 0, (v) => H.delta.classList.toggle("ahead", v));
  const segs = Math.ceil(k.stamina * 10);
  const low = k.stamina < 0.25;
  put("stam", segs * 2 + (low ? 1 : 0), () => stamEls.forEach((s, i) => { s.className = i < segs ? (low ? "low" : "on") : ""; }));
  put("hype", Math.round(G.hype * 100), (v) => (H.hype.style.transform = `scaleX(${v / 100})`));
  // meter irama di bawah kaki: 0% = 0,5x zona nyaman, 100% = 1,6x
  const toPct = (rn) => Math.max(0, Math.min(100, ((rn - 0.5) / 1.1) * 100));
  const w = R.zoneWidth(k);
  put("zone", w.toFixed(3), () => {
    H.zPelan.style.width = `${toPct(1 - w)}%`;
    H.zPas.style.width = `${toPct(1 + w) - toPct(1 - w)}%`;
  });
  const racing = k.started && k.time === null && !G.slowmo;
  put("iramaOn", racing, (v) => H.irama.classList.toggle("on", v));
  if (racing) put("mk", Math.round(toPct(k.rate / k.p.comfort) * 2) / 2, (v) => (H.iramaMk.style.transform = `translateX(${v * 2.6}px)`));
  put("taunt", k.taunt > 0, (v) => H.irama.classList.toggle("taunt", v));
  // petunjuk jempol kiri/kanan: saat siap start dan 3 detik pertama lari
  const showThumbs = G.mode === "set" || G.mode === "count" || (G.mode === "race" && (!k.started || wallNow() - G.thumbsT < 3000));
  put("thumbs", showThumbs, (v) => H.thumbs.classList.toggle("hidden", !v));
}

// ---------- loop ----------
const SUB = 1 / 120;
const HUD_MODES = new Set(["set", "count", "race", "falsestart"]);
const CALM_MODES = new Set(["menu", "howto", "settings"]);
const MENU_MODES = new Set(["menu", "howto", "intro", "settings"]);

// Lagu menu/balapan, penonton yang melompat mengikuti ketukan lagu, umpan balik di kaki.
function updateRhythm(dt) {
  const k = G.k;
  const now = wallNow();
  const m = sfx.music;
  if (m) {
    // layar hasil: lagu balapan berhenti, sorakan, lalu lagu menu masuk pelan
    const want = G.mode === "result" ? (now - G.resultAt > 2200 ? "menu" : null) : MENU_MODES.has(G.mode) ? "menu" : undefined;
    if (want === null && m.current) m.stop(0.6);
    else if (want && m.current !== want) m.play(want, { fadeIn: G.mode === "result" ? 2 : 0.8 });
  }
  let beatNow = beatAt(now);
  if (m && m.current && m.current !== "balapan") beatNow = (now - m.perfAtBeat(0)) / (60000 / TRACKS[m.current].bpm);
  HATCH.uBeat.value = beatNow;

  const racing = G.mode === "race" && k.started && k.time === null;
  const z = racing ? R.zoneOf(k) : null;
  const ng = racing && k.stamina > 0.02 ? R.ngebutAmount(k) : 0;
  G.ngebut += (ng - G.ngebut) * Math.min(1, dt * 4);
  G.ngSlow += (G.ngebut - G.ngSlow) * Math.min(1, dt * 1.6);
  const glowTarget = !racing || G.slowmo ? 0 : z === "pas" ? 0.3 : z === "ngebut" ? 0.42 : 0;
  G.glowO += (glowTarget - G.glowO) * Math.min(1, dt * 8);
  zoneGlow.visible = G.glowO > 0.01;
  if (zoneGlow.visible) {
    zoneGlow.material.color.setHex(z === "ngebut" ? 0xff8a1f : 0x33e1ff);
    zoneGlow.material.opacity = G.glowO * (0.85 + 0.15 * Math.sin(now * 0.02));
    zoneGlow.position.set(LANE.k, 0.02, K.ch.position.z - 0.15);
  }
  for (const p of puffs) {
    if (p.t <= 0) continue;
    p.t = Math.max(0, p.t - dt * 2.6);
    const sc = 1 + (1 - p.t) * 1.5;
    p.m.scale.set(sc, 1, sc);
    p.m.material.opacity = p.t * 0.9;
    p.m.visible = p.t > 0;
  }
}
function simulate(dtSim) {
  const k = G.k;
  const b = G.b;
  let remaining = dtSim;
  while (remaining > 1e-6) {
    const h = Math.min(SUB, remaining);
    remaining -= h;
    G.raceT += h;
    if (!b.started && G.raceT >= G.aiRt) R.launch(b, G.aiRt);
    for (const ev of R.step(k, h, G.raceT)) if (ev.type === "finish") onFinish("k");
    const bs = b.steps;
    for (const ev of R.stepAI(b, h, G.raceT)) if (ev.type === "finish") onFinish("b");
    if (b.steps > bs) sfx.step(0.35); // langkah Bongkeng, lebih pelan
    if (G.firstFinish !== null) break;
  }
  // otomatis start kalau pemain terlalu lama menahan setelah TIGA
  if (!k.started && G.raceT > 1.5) launchPlayer(1.5);
}

function onFinish(who) {
  if (who === "k") {
    sfx.roar();
    G.shake = 0.25;
  }
  if (G.firstFinish === null) G.firstFinish = who;
}

// ---------- uji performa (?bench=1) ----------
let bench = null;
function startBench() {
  const meshes = (pick) => {
    const mats = new Set();
    scene.traverse((o) => { if (o.isMesh && o.geometry.attributes.crowdSeed && pick(o)) mats.add(o.material); });
    return mats;
  };
  const showMats = (mats, v) => mats.forEach((m) => (m.visible = v));
  const crowd = meshes(() => true);
  const shells = meshes((o) => o.userData.outline);
  const lamps = [];
  scene.traverse((o) => { if (o.isPointLight || o.isSpotLight) lamps.push(o); });
  const Q = () => QUALITY[quality];
  const setQ = (name) => { quality = name; applyQuality(); };
  const res = (scale) => { renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, Q().dpr) * resScale() * scale); renderer.setSize(window.innerWidth, window.innerHeight, false); ink?.resize(); };
  const lights = (v) => lamps.forEach((l) => (l.visible = v));
  const shadow = (v) => (sun.castShadow = v);
  const inkOn = (v) => { QUALITY.sedang.ink = v; setCrowdShells(scene, v ? CROWD_SHELL_LOD : 3); };
  // semua varian dibandingkan terhadap SEDANG, kecuali TINGGI dan RENDAH
  const variants = [
    { name: "tinggi", on: () => setQ("tinggi"), off: () => setQ("sedang") },
    { name: "sedang (dasar)", on: () => setQ("sedang") },
    { name: "rendah", on: () => setQ("rendah"), off: () => setQ("sedang") },
    { name: "resolusi 75%", on: () => res(0.75), off: () => res(1) },
    { name: "resolusi 50%", on: () => res(0.5), off: () => res(1) },
    { name: "tanpa garis tinta", on: () => inkOn(false), off: () => inkOn(true) },
    { name: "tanpa bayangan", on: () => shadow(false), off: () => shadow(true) },
    { name: "lampu cara lama", on: () => bakedLights.setBaked(false), off: () => bakedLights.setBaked(true) },
    { name: "tanpa lampu karakter", on: () => lights(false), off: () => lights(true) },
    { name: "tanpa arsiran", on: () => (HATCH.uHatchOn.value = 0), off: () => (HATCH.uHatchOn.value = 1) },
    { name: "tanpa tepi penonton", on: () => showMats(shells, false), off: () => showMats(shells, true) },
    { name: "tanpa penonton", on: () => showMats(crowd, false), off: () => showMats(crowd, true) },
    { name: "semua dimatikan, 50%", on: () => { inkOn(false); shadow(false); lights(false); HATCH.uHatchOn.value = 0; showMats(crowd, false); res(0.5); } },
  ];
  const gl = renderer.getContext();
  const dbg = gl.getExtension("WEBGL_debug_renderer_info");
  const gpu = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : "?";
  // ?bench=res: tiga skala resolusi x tiga kualitas, dua putaran
  const matrix = params.get("bench") === "res";
  const resVariants = [];
  for (const q of ["rendah", "sedang", "tinggi"]) {
    for (const r of [1, 0.85, 0.75]) {
      resVariants.push({ name: `${q} ${r * 100}%`, on: () => { RES = r; setQ(q); } });
    }
  }
  bench = createBench({
    variants: matrix ? resVariants : variants,
    rounds: matrix ? 2 : 1,
    duration: Number(params.get("benchms")) || 3500,
    info: () => `${gpu} · layar ${window.innerWidth}x${window.innerHeight} dpr ${+window.devicePixelRatio.toFixed(2)} · uji v3`,
  });
  // adegan lari tetap: kedua pelari di meter 24, kaki terus bergerak
  setMode("race");
  showScreen(null);
  Object.assign(G.k, { started: true, reaction: 0.2, pos: 24, v: 9, rate: G.k.p.comfort });
  Object.assign(G.b, { started: true, reaction: 0.2, pos: 25, v: 9 });
  G.raceT = 5;
  G.thumbsT = -1e9;
}

function startFinish() {
  G.finishT = 0;
  cutCamera = true;
  G.shake = 0.3;
  if (G.firstFinish === "b") sfx.roar();
  callout("");
  hideShout();
  hint("");
  $("cine-label").textContent = "● FOTO FINIS";
  document.body.classList.add("slowmo");
  $("letterbox").classList.remove("hidden");
  $("finis-stamp").classList.remove("hidden");
  finishStamp($("flash"), $("finis-stamp"));
}

function update(dt, time, render = true) {
  G.modeT += dt;
  HATCH.uTime.value = time;
  const k = G.k;
  const b = G.b;

  if (G.mode === "count") updateCount();
  if (G.mode === "falsestart" && G.modeT > 1.5) {
    if (G.falseStarts >= 2) finishRace(true);
    else setMode("set");
  }

  if (bench) {
    G.k.phase = G.b.phase = time * 2.5;
  }
  if (G.mode === "race" && !bench && G.finishT !== null) {
    // foto finis: waktu balapan berhenti, pelari hanya meluncur pelan menerjang pita
    G.finishT += dt;
    G.coast += dt * COAST;
    k.phase += dt * 0.5;
    b.phase += dt * 0.5;
    // pita putus saat dada sampai, di jalur pelari yang menang
    if (G.finishT >= 0.14) tape.break(G.firstFinish === "k" ? LANE.k : LANE.b);
    tape.update(dt);
    if (G.finishT >= FINISH_HOLD) finishRace(false);
  } else if (G.mode === "race" && !bench) {
    if (!G.slowmo && Math.max(k.pos, b.pos) >= D - 7 && (k.time === null || b.time === null)) {
      G.slowmo = true;
      G.slowT = 0;
      k.rhythmPaused = b.rhythmPaused = true;
      sfx.music?.slowmo();
      startOrbit();
      document.body.classList.add("slowmo");
      $("letterbox").classList.remove("hidden");
      hideShout();
      hint("");
      if (k.time === null && !k.leanState) callout("DORONG DADA!", "lean", isTouch ? "usap ke atas!" : "tekan W / ↑", 1800);
    }
    if (!G.tauntDone && k.pos > 0.42 * D) {
      G.tauntDone = true;
      k.taunt = 2.2;
      shout("LAMBAT LU, KILAT!!", 2000, { right: "12%", top: "26%" });
    }
    // Simulasi dikunci ke jam (bukan dijumlah dari dt), jadi cap waktu sentuhan selalu cocok
    // dengan waktu simulasi walau frame tersendat. Slow-mo: irama terakhir dipertahankan.
    if (!G.slowmo) {
      simulate(Math.min(1, Math.max(0, (wallNow() - G.goReal) / 1000 - G.raceT)));
      G.lastSimWall = G.goReal + G.raceT * 1000;
    } else {
      // melambat dengan kurva halus (ease in-out) dari kecepatan penuh ke SLOW
      G.slowT += dt;
      G.timeScale = 1 - (1 - SLOW) * smoothstep(0, SLOW_IN, G.slowT);
      simulate(dt * G.timeScale);
      G.lastSimWall = wallNow();
    }
    if (G.firstFinish !== null) startFinish();
    // FPS: turunkan kualitas otomatis sekali kalau terlalu berat
    const F = G.fps;
    if (!F.checked && G.raceT > 0.5) {
      F.frames++;
      F.t += dt;
      if (F.t > 3) {
        F.checked = true;
        if (F.frames / F.t < 24 && quality !== "rendah") {
          quality = Q_ORDER[Q_ORDER.indexOf(quality) + 1];
          store.save("quality", quality);
          applyQuality();
          toast(`HP terasa berat: kualitas diturunkan ke ${QUALITY[quality].label}`);
        }
      }
    }
  }

  // hype penonton
  let hype = 0.3;
  if (G.mode === "count" || G.mode === "set") hype = 0.45;
  if (G.mode === "falsestart") hype = 0.9;
  if (G.mode === "race") hype = Math.min(1, 0.55 + (R.zoneOf(k) === "pelan" ? 0 : 0.2) + G.ngebut * 0.15 + (G.slowmo ? 0.35 : 0));
  if (G.mode === "result") hype = G.outcome === "win" ? 1 : 0.5;
  if (G.finishT !== null && G.mode === "race") hype = 1;
  G.hype += (hype - G.hype) * Math.min(1, dt * 3);
  HATCH.uCrowdHype.value = G.hype;
  sfx.crowdLevel(CALM_MODES.has(G.mode) ? 0.2 : G.hype);
  updateRhythm(dt);

  // garis kecepatan: hanya saat ngebut dan slow-mo (mati di kualitas rendah)
  const lines = G.mode === "race" && G.finishT === null && quality !== "rendah" && !calm;
  speedLines(lines ? (G.slowmo ? 0.7 : G.ngebut > 0.08 ? 0.35 + G.ngebut * 0.65 : 0) : 0);

  // posisi & animasi pelari
  K.ch.position.z = 0.3 - k.pos - G.coast * k.v;
  B.ch.position.z = 0.3 - b.pos - G.coast * b.v;
  animateRunner(K, k, "k", dt, time);
  animateRunner(B, b, "b", dt, time);

  // cahaya mengikuti pelari
  const mid = -(k.pos + b.pos) / 2;
  if (G.finishT !== null && G.mode === "race") heroKey.position.set(0, 2.4, -D - 2.4);
  else if (G.slowmo) heroKey.position.set(3.5, 2.2, mid + 0.5);
  else if (G.mode === "intro" || G.mode === "result") heroKey.position.set(0.2, 2.0, mid - 2.5);
  else heroKey.position.set(-2, 2.2, mid + 2.5);
  heroRim.position.set(4, 3, mid - 6);
  heroRim.target.position.set(0, 1, mid);
  sun.position.set(-6, 10, mid + 8);
  sun.target.position.set(0, 0, mid);

  updateCamera(dt, time);
  if (HUD_MODES.has(G.mode)) updateHud();
  if (render) draw();
}

function animateRunner(R_, r, key, rawDt, time) {
  const sn = r.v / r.p.vmax;
  // Slow-mo dan foto finis: ketukan tidak dipakai lagi, kaki berayun sendiri dengan kecepatan
  // yang sama dengan luncuran badan di layar. Semua penghalusan gerak ikut diperlambat, jadi
  // dorong dada dan pergantian gaya lari juga tampil pelan, tidak meloncat di dunia yang lambat.
  const finishing = G.mode === "race" && G.finishT !== null;
  const free = r.started && G.mode === "race" && (r.rhythmPaused || finishing);
  const scale = finishing ? COAST : G.mode === "race" ? G.timeScale : 1;
  const dt = rawDt * (finishing ? SLOW : scale);
  // sebelum lari: perkenalan -> pemanasan di garis start -> posisi siap (makin dalam di DUA)
  let state = "ready";
  let depth = 1;
  if (G.mode === "result") state = (key === "k") === (G.outcome === "win") ? "win" : "lose";
  else if (r.started) {
    if (r.leanState && r.time === null) state = "lean";
    else if (r.leanState && r.time !== null && r.pos - r.leanAt < 2.5) state = "lean";
    else state = r.time === null ? "run" : "cool";
  } else if (G.mode === "set" || G.mode === "falsestart") state = "idle";
  else if (G.mode === "count") depth = [0.15, 0.45, 1, 1][G.count ? G.count.said : 0];
  else if (G.mode !== "race") state = "intro";
  const blend = r.started ? Math.min(1, (G.raceT - (r.reaction || 0)) / 0.25) : 1;
  // kaki mengikuti ketukan dan tetap berayun di antaranya (lihat gait.js)
  if (!r.started || R_.anim === undefined || (!free && r.phase < R_.anim - 1)) R_.anim = r.phase;
  const tapping = r.time === null && r.lastTapT != null; // setelah finis fase sudah maju sendiri
  if (free && R_.stride) {
    // satu siklus = dua langkah: kaki tumpu tetap terkunci ke aspal selama badan meluncur
    R_.anim += ((r.v * scale) / (2 * R_.stride)) * rawDt;
  } else {
    R_.anim = displayPhase(R_.anim, { phase: r.phase, rate: tapping ? r.rate : r.v / 2.2, since: tapping ? G.raceT - r.lastTapT : 0 }, rawDt);
  }
  // Gaya lari mengikuti irama, semuanya dihaluskan supaya pergantian fase tidak patah:
  //  - ngebut: gaya anime penuh (menukik, langkah lebar). Di 30 m terakhir semua pelari sedikit
  //    lebih habis-habisan, tapi gaya anime penuh tetap hanya untuk yang benar-benar ngebut.
  //  - pelan: badan tegak dan rileks, makin dalam di bawah zona makin santai.
  const running = r.started && r.time === null;
  const ng = running && r.stamina > 0.02 ? R.ngebutAmount(r) : 0;
  R_.ng = (R_.ng || 0) + (ng - (R_.ng || 0)) * Math.min(1, dt * 4);
  const spurt = running ? Math.max(0, Math.min(1, (r.pos - (D - 32)) / 10)) * 0.35 : 0;
  const want = Math.max(spurt, Math.min(1, R_.ng * 1.6));
  R_.power = (R_.power || 0) + (want - (R_.power || 0)) * Math.min(1, dt * 6);
  const rn = r.rate / r.p.comfort;
  const edge = 1 - R.zoneWidth(r); // batas bawah zona PAS
  const jogT = running && r.steps >= 6 ? smoothstep(edge + 0.03, edge - 0.12, rn) : 0;
  R_.jog = (R_.jog || 0) + (jogT - (R_.jog || 0)) * Math.min(1, dt * 4);
  // jarak per langkah = kecepatan / irama: kaki tumpu dikunci ke aspal (tidak meluncur)
  const steps = tapping ? r.rate : r.v / 2.2;
  const strideT = Math.max(0.25, Math.min(2.6, r.v / Math.max(0.5, steps)));
  // saat kaki berayun sendiri (slow-mo, foto finis) panjang langkah ditahan, supaya kaki tumpu tidak meluncur
  if (R_.stride === undefined || !r.started) R_.stride = strideT;
  else if (!free) R_.stride += (strideT - R_.stride) * Math.min(1, dt * 6);
  const wobT = running ? 1 - R.form(r) + (r.stumble > 0 ? 0.25 : 0) : 0;
  R_.wobble = (R_.wobble || 0) + (wobT - (R_.wobble || 0)) * Math.min(1, dt * 12);
  const tired = running ? Math.max(0, 1 - r.stamina / 0.25) : 0;
  animate(R_.ch, { state, depth, persona: key === "b" ? "bongkeng" : "kilat", mirror: key === "b", phase: R_.anim, speedN: Math.min(1.15, sn), blend, wobble: R_.wobble, tired, power: R_.power, jog: R_.jog, stride: r.started ? R_.stride : null, dt, time: time + (key === "b" ? 0.7 : 0) }, R_.poses);
}

function smoothstep(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function draw() {
  updateGlowPoints(camera, renderer.getDrawingBufferSize(tmpV2).y);
  updateCrowdLOD(scene, camera);
  if (QUALITY[quality].ink && ink) ink.render(scene, camera);
  else renderer.render(scene, camera);
}
const tmpV2 = new THREE.Vector2();

let last = performance.now();
let clock = 0;
// ?fps=1: tampilkan FPS rata-rata dan frame terlambat (> 20 ms) tiap setengah detik
const fpsEl = params.has("fps") ? document.body.appendChild(Object.assign(document.createElement("div"), { id: "fps" })) : null;
const fpsStat = { n: 0, t: 0, slow: 0, worst: 0 };
// Layar 120 Hz: browser memanggil frame 120x/detik. Menggambar semuanya membuat GPU
// kewalahan dan frame tidak rata, jadi frame yang datang < 10,5 ms setelah frame terakhir
// dilewati (120 Hz -> 60 fps rata). Layar 60/90 Hz tetap digambar setiap frame.
const MIN_FRAME_MS = 10.5;
function frame(now) {
  requestAnimationFrame(frame);
  const raw = now - last;
  if (raw < MIN_FRAME_MS) return;
  const dt = Math.min(0.05, raw / 1000);
  last = now;
  clock += dt;
  const t0 = performance.now();
  update(dt, clock);
  bench?.sample(raw, performance.now() - t0);
  if (fpsEl) {
    fpsStat.n++;
    fpsStat.t += raw;
    if (raw > 20) fpsStat.slow++;
    fpsStat.worst = Math.max(fpsStat.worst, raw);
    if (fpsStat.t > 500) {
      fpsEl.textContent = `${Math.round((fpsStat.n * 1000) / fpsStat.t)} FPS · terlambat ${fpsStat.slow} · terlama ${Math.round(fpsStat.worst)} ms · ${QUALITY[quality].label} · res ${Math.round(resScale() * 100)}%`;
      Object.assign(fpsStat, { n: 0, t: 0, slow: 0, worst: 0 });
    }
  }
}

applyQuality();
refreshMenu();
setMode(params.get("mode") === "race" ? "intro" : "menu");
if (params.has("bench")) {
  // tombol dulu: layar penuh (seperti saat main) hanya boleh diminta dari sentuhan
  const btn = document.body.appendChild(Object.assign(document.createElement("button"), { id: "bench-start", textContent: params.get("bench") === "res" ? "MULAI UJI (±2 menit)" : "MULAI UJI (±1 menit)" }));
  btn.addEventListener("click", async () => {
    btn.remove();
    sfx.unlock();
    try {
      await document.documentElement.requestFullscreen?.();
      await screen.orientation?.lock?.("landscape");
    } catch {
      // desktop / browser tanpa layar penuh
    }
    setTimeout(() => { applyQuality(); startBench(); }, 800);
  });
}
// ?manual=1 (untuk pengujian otomatis): tidak ada loop otomatis, waktu dimajukan lewat __nyeker.step()
if (!params.has("manual")) requestAnimationFrame(frame);
else draw();

// ---------- hook pengujian otomatis (?debug=1) ----------
if (DEBUG) {
  const auto = {};
  window.__nyeker = {
    G,
    THREE,
    scene,
    renderer,
    camera,
    get ink() { return ink; },
    get music() { return sfx.music; },
    beatClock,
    msAtBeat,
    beatAt,
    draw,
    act,
    rightDown,
    rightUp,
    doLean,
    foot: (f, ms) => playerFoot(f, ms ?? G.lastSimWall),
    // majukan waktu game tanpa menggambar (untuk pengujian), lalu gambar sekali
    step(seconds, fps = 60, opts = {}) {
      for (let i = 0; i < seconds * fps; i++) {
        clock += 1 / fps;
        // autoTap: jempol simulasi kiri-kanan rata di tengah zona (opts.rate = irama relatif)
        if (opts.autoTap && G.mode === "race" && G.k.started && G.k.time === null && !G.slowmo) {
          const k = G.k;
          if (!auto.next || auto.race !== G.k) Object.assign(auto, { race: G.k, next: G.raceT, foot: "L" });
          while (auto.next <= G.raceT + 1 / fps) {
            auto.foot = auto.foot === "L" ? "R" : "L";
            playerFoot(auto.foot, G.lastSimWall + (auto.next - G.raceT) * 1000);
            auto.next += 1 / (k.p.comfort * (opts.rate || 1));
          }
        }
        update(1 / fps, clock, false);
      }
      if (opts.draw !== false) draw();
    },
  };
}
