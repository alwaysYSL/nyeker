// Nyeker: prototipe balapan. Satu balapan lawan Bongkeng di Gang Mawar.
import * as THREE from "three";
import { buildArena, updateGlowPoints, updateCrowdLOD } from "../src/scene.js";
import { comicify, comicMat, InkRenderer, HATCH } from "../src2/comic.js";
import { createCharacter2, setPose2 } from "../src2/character2.js";
import { bakeCharacter } from "../src2/bake.js";
import * as R from "./race.js";
import { TRACKS, countdownBeats } from "./music.js";
import { animate, posesFor } from "./anim.js";
import { sfx } from "./audio.js";

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const DEBUG = params.has("debug");
const MANUAL = params.has("manual");
const isTouch = matchMedia("(pointer: coarse)").matches;
const LANE = { k: -0.75, b: 0.8 };
const BET = 150;
// Kompensasi jeda bawaan (detik) kalau belum kalibrasi: layar (±1 frame) + sentuhan HP.
const DISPLAY_LATENCY = 0.02;
const TOUCH_LATENCY = 0.02;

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
  sedang: { dpr: 1.5, ink: true, shadow: 1024, label: "SEDANG" },
  rendah: { dpr: 1, ink: false, shadow: 0, label: "RENDAH" },
};
const Q_ORDER = ["tinggi", "sedang", "rendah"];
let quality = params.get("q") || store.load("quality", isTouch ? "sedang" : "tinggi");
if (!QUALITY[quality]) quality = "sedang";
let soundOn = store.load("sound", true);
let musicOn = store.load("music", true);
let vibrateOn = store.load("vibrate", true);
let tapOffset = store.load("offset", null); // ms, hasil kalibrasi (null = belum)
let money = store.load("money", 500);
let best = store.load("best", null);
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

const scene = buildArena({ night: true, animatedCrowd: true, lamps: 5, gap: [-89, -104, 1] });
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

function makeRunner(outfit, x) {
  const ch = createCharacter2(outfit, { expression: "grit" });
  bakeCharacter(ch);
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

// Aba-aba ritme di kaki kanan Kilat: cincin di aspal mengecil ke ukuran telapak tepat saat
// kaki menapak (= ketukan), lalu meletup sesuai hasil ketukan. Mata tetap di pelari.
const cueMat = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, fog: false, blending: THREE.AdditiveBlending });
const cueRing = (r0, r1) => new THREE.RingGeometry(r0, r1, 64).rotateX(-Math.PI / 2);
const cue = {
  group: new THREE.Group(),
  glow: new THREE.Mesh(new THREE.CircleGeometry(0.2, 48).rotateX(-Math.PI / 2), cueMat(0x33e1ff, 0.18)),
  target: new THREE.Mesh(cueRing(0.16, 0.21), cueMat(0x33e1ff, 0.9)),
  approach: new THREE.Mesh(cueRing(0.185, 0.215), cueMat(0xffffff, 0.95)),
  burst: new THREE.Mesh(cueRing(0.14, 0.24), cueMat(0xffe600, 0)),
  burstT: 0,
};
for (const m of [cue.glow, cue.target, cue.approach, cue.burst]) {
  m.userData.noInk = true;
  m.renderOrder = 3;
  m.frustumCulled = false;
  cue.group.add(m);
}
cue.group.position.y = 0.025;
cue.group.visible = false;
scene.add(cue.group);
const BURST_COLOR = { perfect: 0xffe600, good: 0xffffff, miss: 0xff2d1f, stumble: 0xff2d1f };
function cueBurst(kind) {
  cue.burst.material.color.setHex(BURST_COLOR[kind] || 0xffffff);
  cue.burstT = kind === "perfect" ? 1 : kind === "good" ? 0.75 : 0.5;
}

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

function applyQuality() {
  const Q = QUALITY[quality];
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, Q.dpr));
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
    ink.resize();
  }
  $("q-label").textContent = `KUALITAS: ${Q.label}`;
  $("rotate").classList.toggle("hidden", !(isTouch && window.innerHeight > window.innerWidth));
}
window.addEventListener("resize", applyQuality);

// ---------- state ----------
const G = {
  mode: "menu",
  modeT: 0, // detik sejak mode dimulai (waktu nyata)
  holding: false,
  gasHeld: false,
  falseStarts: 0,
  count: null,
  raceT: 0,
  goReal: 0,
  timeScale: 1,
  slowmo: false,
  firstFinish: null,
  k: null,
  b: null,
  aiRt: 0,
  tauntDone: false,
  shake: 0,
  hype: 0.3,
  lastSimWall: performance.now(),
  stepIdx: { k: 0, b: 0 },
  outcome: null,
  fps: { frames: 0, t: 0, low: 0, checked: false },
  leanT: { k: 0, b: 0 },
  lastBeat: 0,
  cueFade: 1,
  calib: null,
  nextTick: null,
  punch: 0,
  resultAt: 0,
  prevMode: null,
};

function resetRace() {
  G.k = R.createRunner(R.STATS.kilat);
  G.b = R.createAI(R.STATS.bongkeng, { seed: (Math.random() * 1e9) | 0, skill: R.RIVAL_SKILL });
  G.raceT = 0;
  G.timeScale = 1;
  G.slowmo = false;
  G.firstFinish = null;
  G.tauntDone = false;
  G.stepIdx = { k: 0, b: 0 };
  G.leanT = { k: 0, b: 0 };
  G.lastBeat = 0;
  G.cueFade = 1;
  G.outcome = null;
  K.ch.position.set(LANE.k, 0, 0.3);
  B.ch.position.set(LANE.b, 0, 0.3);
  setPose2(starter, "flag");
  document.body.classList.remove("slowmo");
  $("letterbox").classList.add("hidden");
}
resetRace();

// ---------- layar ----------
const SCREENS = ["menu", "howto", "intro", "result", "settings", "calib"];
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
  } else if (mode === "calib") {
    startCalib();
    showScreen("calib");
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
    callout(isTouch ? "TAHAN!" : "TAHAN SPASI!", "", "jempol kanan · lepas saat TIGA");
    hint(isTouch ? "Tahan layar kanan untuk siap-siap" : "Tahan SPASI untuk siap-siap");
    hideShout();
  } else if (mode === "result") showScreen("result");
}

function refreshMenu() {
  $("s-label").textContent = `SUARA: ${soundOn ? "NYALA" : "MATI"}`;
  $("m-label").textContent = `MUSIK: ${musicOn ? "NYALA" : "MATI"}`;
  $("v-label").textContent = navigator.vibrate ? `GETAR: ${vibrateOn ? "NYALA" : "MATI"}` : "GETAR: TIDAK ADA DI HP INI";
  $("c-label").textContent = `KALIBRASI RITME: ${tapOffset === null ? "BELUM" : Math.round(tapOffset) + " MS"}`;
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
  const txt = { perfect: "PAS!", good: "OKE", miss: "MELESET", stumble: "KESANDUNG!", lean: "DORONG!", early: "KECEPETAN!" }[kind] || kind;
  el.textContent = txt;
  el.className = "anton stroke " + (kind === "lean" ? "perfect" : kind === "early" ? "stumble" : kind);
  restartAnim(el, POP, 500);
}

// ---------- jam ketukan ----------
// Satu jam untuk lagu balapan, hitung mundur, simulasi, dan aba-aba ritme. Kalau lagu
// balapan diputar, ketukan 0 = saat awal loop TERDENGAR (bukan saat dijadwalkan). Tanpa suara
// (atau saat pengujian), jam virtual dengan tempo yang sama.
const BEAT_MS = 60000 / R.BPM;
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
  G.nextTick = null;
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
  callout("SIAP...", "", "ikuti dentumannya");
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
  R.launch(G.k, Math.max(0, rt), G.raceT); // fase = ketukan sejak TIGA menurut jam simulasi
  hint(isTouch ? "Ketuk kanan tiap dentuman (kaki kanan menapak) · tahan kiri = GAS" : "SPASI tiap dentuman (kaki kanan menapak) · tahan SHIFT = GAS", 3500);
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

// ---------- kalibrasi ritme ----------
// Pemain mengetuk mengikuti dentuman lagu balapan. Selisih (median) antara ketukan dan
// ketukan musik = jeda HP ini (speaker/Bluetooth + layar sentuh + reaksi), dipakai saat balapan.
const CALIB_N = 12;
const CALIB_SKIP = 2;
function startCalib() {
  G.calib = { n: 0, taps: [], result: null };
  $("calib-count").textContent = `0 / ${CALIB_N}`;
  $("calib-res").textContent = "";
  $("calib-save").classList.add("hidden");
  sfx.unlock();
  sfx.forceMusic(true);
  startRaceTrack();
}
function stopCalib(save) {
  if (!G.calib) return;
  if (save && G.calib.result !== null) {
    tapOffset = G.calib.result;
    store.save("offset", tapOffset);
  }
  G.calib = null;
  sfx.forceMusic(false);
}
function calibTap(t) {
  const C = G.calib;
  const m = sfx.music;
  if (!C || C.result !== null || !m || m.current !== "balapan") return;
  const b = Math.round(beatAt(t));
  const d = t - msAtBeat(b);
  C.n++;
  restartAnim($("calib-pulse"), HIT, 250);
  if (C.n <= CALIB_SKIP) {
    $("calib-res").textContent = "pemanasan...";
    return;
  }
  C.taps.push(d);
  $("calib-count").textContent = `${C.taps.length} / ${CALIB_N}`;
  $("calib-res").textContent = `${d >= 0 ? "+" : ""}${Math.round(d)} ms`;
  if (C.taps.length < CALIB_N) return;
  const sorted = [...C.taps].sort((a, z) => a - z);
  const med = sorted[Math.floor(sorted.length / 2)];
  const mad = [...C.taps].map((x) => Math.abs(x - med)).sort((a, z) => a - z)[Math.floor(C.taps.length / 2)];
  if (mad > 70) {
    $("calib-res").textContent = "Ketukan belum rata. Coba ULANGI, ikuti dentumannya.";
    return;
  }
  C.result = Math.max(-80, Math.min(300, med));
  $("calib-res").textContent = `Jeda HP ini: ${Math.round(C.result)} ms`;
  $("calib-save").classList.remove("hidden");
}
$("calib").addEventListener("pointerdown", (e) => {
  if (e.target.closest("button")) return;
  e.preventDefault();
  calibTap(eventTime(e));
});

// ---------- input ----------
function rightDown(eventTime) {
  sfx.unlock();
  if (G.mode === "set") {
    G.holding = true;
    G.mode = "count";
    G.modeT = 0;
    startCount();
  } else if (G.mode === "race") {
    if (G.k.started) playerTap(eventTime);
    else G.holding = true;
  }
}

function rightUp() {
  const wasHolding = G.holding;
  G.holding = false;
  if (G.mode === "count" && wasHolding) falseStart();
  else if (G.mode === "race" && wasHolding && !G.k.started) launchPlayer((wallNow() - G.goReal) / 1000);
}

// Jeda yang dikurangkan dari waktu ketukan (detik): hasil kalibrasi kalau ada.
function tapLatency(touchEvent) {
  if (tapOffset !== null) return tapOffset / 1000;
  return DISPLAY_LATENCY + (touchEvent ? TOUCH_LATENCY : 0);
}

// Waktu sentuhan sebenarnya: event.timeStamp dicatat browser saat jari menyentuh layar,
// jadi ketukan tetap dinilai tepat walau JavaScript sedang sibuk menggambar frame.
function eventTime(e) {
  const now = performance.now();
  const t = e && e.timeStamp;
  return t > now - 500 && t <= now + 1 ? t : now;
}

function playerTap(eventTime = performance.now(), latency = tapLatency(false)) {
  const k = G.k;
  if (!k.started || k.time !== null) return;
  // nilai ketukan pada fase saat sentuhan terjadi, bukan saat frame berikutnya
  const extra = ((eventTime - G.lastSimWall) / 1000 - latency) * G.timeScale;
  const c = R.cadence(k);
  k.phase += c * extra;
  const res = R.tap(k);
  k.phase -= c * extra;
  if (!res) return;
  judgePopup(res.judge);
  sfx.judge(res.judge);
  cueBurst(res.judge);
  if (res.judge === "miss" || res.judge === "stumble") G.cueFade = 1;
}

function setGas(on) {
  if (on && !G.gasHeld && G.mode === "race" && G.k.started) sfx.gas();
  G.gasHeld = on;
}

function doLean() {
  if (G.mode !== "race") return;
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
  const side = e.clientX < window.innerWidth * 0.4 ? "L" : "R";
  pointers.set(e.pointerId, { side, y0: e.clientY, t0: performance.now(), swiped: false });
  try { touch.setPointerCapture(e.pointerId); } catch { /* tidak wajib */ }
  if (side === "L") setGas(true);
  else {
    if (G.mode === "race" && G.k.started) {
      sfx.unlock();
      playerTap(eventTime(e), tapLatency(e.pointerType === "touch"));
    } else rightDown();
  }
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
  const p = pointers.get(e.pointerId);
  if (!p) return;
  pointers.delete(e.pointerId);
  if (p.side === "L") setGas([...pointers.values()].some((q) => q.side === "L"));
  else rightUp();
}
touch.addEventListener("pointerup", pointerEnd);
touch.addEventListener("pointercancel", pointerEnd);

window.addEventListener("keydown", (e) => {
  if (e.repeat) return;
  if (e.code === "Space" || e.code === "KeyJ" || e.code === "KeyK") {
    e.preventDefault();
    if (G.mode === "calib") calibTap(eventTime(e));
    else if (G.mode === "race" && G.k.started) playerTap(eventTime(e));
    else rightDown();
  } else if (e.code === "ShiftLeft" || e.code === "ShiftRight" || e.code === "KeyF") setGas(true);
  else if (e.code === "KeyW" || e.code === "ArrowUp") doLean();
  else if (e.code === "Enter" || e.code === "Escape") {
    if (G.mode === "menu") act("race");
    else if (G.mode === "intro") act("toline");
    else if (G.mode === "result") act(e.code === "Escape" ? "menu" : "race");
    else if (G.mode === "howto" || G.mode === "settings") act("menu");
    else if (G.mode === "calib") act("settings");
  }
});
window.addEventListener("keyup", (e) => {
  if (e.code === "Space" || e.code === "KeyJ" || e.code === "KeyK") rightUp();
  else if (e.code === "ShiftLeft" || e.code === "ShiftRight" || e.code === "KeyF") setGas(false);
});

function act(name) {
  sfx.unlock();
  sfx.click();
  if (name === "race") {
    if (isTouch && document.documentElement.requestFullscreen && !document.fullscreenElement) {
      document.documentElement.requestFullscreen().then(() => screen.orientation?.lock?.("landscape")).catch(() => {});
    }
    G.falseStarts = 0;
    setMode("intro");
  } else if (name === "toline") setMode("set");
  else if (name === "howto") setMode("howto");
  else if (name === "settings") {
    stopCalib(false);
    setMode("settings");
  } else if (name === "music") {
    musicOn = !musicOn;
    sfx.setMusic(musicOn);
    store.save("music", musicOn);
    refreshMenu();
  } else if (name === "vibrate") {
    vibrateOn = !vibrateOn;
    store.save("vibrate", vibrateOn);
    if (vibrateOn) navigator.vibrate?.(30);
    refreshMenu();
  } else if (name === "calib") setMode("calib");
  else if (name === "calib-retry") startCalib();
  else if (name === "calib-save") {
    stopCalib(true);
    setMode("settings");
  }
  else if (name === "menu") setMode("menu");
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
  const k = G.k;
  const b = G.b;
  // Hasil langsung keluar begitu pelari pertama menyentuh garis.
  // Bongkeng belum finis: sisa larinya disimulasikan sampai garis (simulasi murni, instan).
  // Kilat belum finis: waktunya diperkirakan dari sisa jarak dan kecepatan saat itu.
  let kt = k.time;
  let bt = b.time;
  if (!dq && kt !== null && bt === null) {
    let t = G.raceT;
    for (let i = 0; i < 20 * 120 && b.time === null; i++) {
      t += SUB;
      R.stepAI(b, SUB, t);
    }
    bt = b.time;
  }
  const kEst = !dq && kt === null;
  if (kEst) kt = G.raceT + Math.max(0, R.DISTANCE - k.pos - R.chestOffset(k)) / Math.max(k.v, 1);
  const win = !dq && k.time !== null && (bt === null || k.time < bt);
  G.outcome = dq ? "dq" : win ? "win" : "lose";
  money += win ? BET : -BET;
  store.save("money", money);
  if (!dq && k.time && (!best || k.time < best)) {
    best = k.time;
    store.save("best", best);
  }
  const f = (x) => x.toFixed(2).replace(".", ",");
  const total = k.counts.perfect + k.counts.good + k.counts.miss;
  const rows = dq
    ? [["STATUS", "CURI START 2X"], ["DUIT JALANAN", `-${BET}RB`, true]]
    : [
      ["WAKTU", kEst ? "BELUM FINIS" : `${f(kt)} DTK`],
      ["BONGKENG", `${f(bt)} DTK`],
      ["SELISIH", `${f(Math.abs(kt - bt))} DTK`],
      ["REAKSI START", `${Math.round(k.reaction * 1000)} MS`],
      ["RITME PAS", `${k.counts.perfect}/${total} · COMBO ${k.bestCombo}`],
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
  G.resultAt = wallNow();
  setMode("result");
}

// ---------- kamera ----------
let cutCamera = true;
const camPos = new THREE.Vector3();
const camLook = new THREE.Vector3();
const tPos = new THREE.Vector3();
const tLook = new THREE.Vector3();
let tFov = 50;
let baseFov = 50;

function cameraTarget(time) {
  const k = G.k;
  const kz = -k.pos;
  switch (G.mode) {
    case "menu":
    case "howto":
    case "settings":
    case "calib":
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
      if (G.slowmo) {
        // kamera samping menggeser mengikuti pelari, berhenti di garis finis
        const lead = Math.max(k.pos, G.b.pos);
        const z = -Math.min(100.6, lead + 0.4);
        tPos.set(6.6, 0.85, z + 0.3);
        tLook.set(-0.1, 1.05, z);
        tFov = 30;
      } else {
        const sn = k.v / k.p.vmax;
        tPos.set(LANE.k - 0.6, 0.95 + sn * 0.05, kz + 2.25);
        tLook.set(LANE.k + 0.3, 1.1, kz - 6);
        tFov = 54 + sn * 9;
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
    cutCamera = false;
  } else {
    const a = G.mode === "race" && !G.slowmo ? 1 - Math.exp(-dt * 10) : 1 - Math.exp(-dt * 3);
    camPos.lerp(tPos, a);
    camLook.lerp(tLook, a);
    if (G.mode === "race" && !G.slowmo) {
      // sumbu lari dikunci supaya pelari tidak tertinggal kamera
      camPos.z = tPos.z;
      camLook.z = tLook.z;
    }
    baseFov += (tFov - baseFov) * a;
  }
  camera.fov = baseFov - G.punch; // hentakan kecil di setiap ketukan
  camera.position.copy(camPos);
  if (G.shake > 0) {
    camera.position.x += (Math.random() - 0.5) * G.shake * 0.25;
    camera.position.y += (Math.random() - 0.5) * G.shake * 0.25;
    G.shake = Math.max(0, G.shake - dt * 1.2);
  }
  camera.lookAt(camLook);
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
  progIn: $("prog-fill").firstChild, gas: $("gas-btn"), hype: $("hype-fill"), ring: $("ring-approach"), target: $("ring-target"), combo: $("combo"), progress: $("progress"),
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
  const pk = Math.min(100, k.pos);
  const pb = Math.min(100, b.pos);
  put("dist", Math.min(100, Math.floor(k.pos)), (v) => (H.dist.nodeValue = String(v)));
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
  put("gasOn", G.gasHeld && k.stamina > 0.02 && k.started, (v) => H.gas.classList.toggle("on", v));
  put("gasEmpty", k.stamina <= 0.02, (v) => H.gas.classList.toggle("empty", v));
  put("hype", Math.round(G.hype * 100), (v) => (H.hype.style.transform = `scaleX(${v / 100})`));
  if (k.started && k.time === null && !G.slowmo) {
    const frac = k.phase - Math.floor(k.phase);
    H.ring.style.transform = `scale(${((1 + (1 - frac) * 1.5) / 2.5).toFixed(4)})`;
    put("ringO", (Math.min(1, 0.35 + frac) * G.cueFade).toFixed(2), (v) => (H.ring.style.opacity = v));
  } else put("ringO", "0", (v) => (H.ring.style.opacity = v));
  put("taunt", k.taunt > 0, (v) => H.target.classList.toggle("taunt", v));
  put("cueFade", (0.3 + 0.7 * G.cueFade).toFixed(2), (v) => (H.target.style.opacity = v));
  put("combo", k.combo >= 3 ? `RITME x${k.combo}` : "", (v) => (H.combo.textContent = v));
}

// ---------- loop ----------
const SUB = 1 / 120;
const HUD_MODES = new Set(["set", "count", "race", "falsestart"]);
const CALM_MODES = new Set(["menu", "howto", "settings", "calib"]);
const MENU_MODES = new Set(["menu", "howto", "intro", "settings"]);

// Lagu menu, ketukan pemandu, getar, aba-aba di kaki, penonton & kamera yang ikut ketukan.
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
  const racing = G.mode === "race" && k.started && k.time === null && !G.slowmo;
  // ketukan pemandu ("tik") di setiap ketukan, dijadwalkan ±150 ms sebelum berbunyi.
  // Saat irama sudah rapi (combo), tik ikut memudar bersama cincin.
  const guide = racing || G.mode === "count" || G.mode === "set" || G.mode === "calib";
  if (m && m.current === "balapan" && guide) {
    const gain = G.mode === "calib" ? 0.6 : G.mode === "set" ? 0.3 : 0.5 * (racing ? 0.35 + 0.65 * G.cueFade : 1);
    const nowB = beatAt(now);
    if (G.nextTick === null || G.nextTick < Math.ceil(nowB)) G.nextTick = Math.ceil(nowB);
    const ahead = beatAt(now + 150);
    while (G.nextTick <= ahead) {
      sfx.tick(m.ctxAtBeat(G.nextTick), gain);
      G.nextTick++;
    }
  } else G.nextTick = null;
  // ketukan lagu yang sedang diputar, untuk penonton yang melompat mengikuti irama
  let beatNow = beatAt(now);
  if (m && m.current && m.current !== "balapan") beatNow = (now - m.perfAtBeat(0)) / (60000 / TRACKS[m.current].bpm);
  HATCH.uBeat.value = beatNow;
  G.punch = racing ? 0.9 * Math.pow(1 - (k.phase - Math.floor(k.phase)), 10) : 0;
  if (racing) {
    // getar ±12 ms sebelum ketukan supaya terasa tepat (motor getar butuh waktu)
    const nb = Math.floor(k.phase + R.cadence(k) * 0.012);
    if (nb > G.lastBeat) {
      G.lastBeat = nb;
      if (vibrateOn && navigator.vibrate) navigator.vibrate(14);
    }
    const target = k.combo >= 4 ? Math.max(0.12, 1 - (k.combo - 3) * 0.22) : 1;
    G.cueFade = target > G.cueFade ? target : G.cueFade + (target - G.cueFade) * Math.min(1, dt * 3);
  }
  cue.burstT = Math.max(0, cue.burstT - dt * 3.5);
  cue.group.visible = racing || cue.burstT > 0.01;
  if (cue.group.visible) {
    cue.group.position.x = LANE.k + 0.09;
    cue.group.position.z = K.ch.position.z - 0.32; // titik kaki mendarat, sedikit di depan pinggul
    const frac = k.phase - Math.floor(k.phase);
    const sc = 1 + (1 - frac) * 1.5;
    cue.approach.scale.set(sc, 1, sc);
    cue.approach.material.opacity = racing ? Math.min(1, 0.35 + frac) * G.cueFade : 0;
    cue.target.material.opacity = racing ? 0.3 + 0.6 * G.cueFade : 0;
    cue.glow.material.opacity = racing ? (0.08 + 0.3 * Math.pow(frac, 6)) * (0.4 + 0.6 * G.cueFade) + cue.burstT * 0.4 : cue.burstT * 0.4;
    const bs = 1 + (1 - cue.burstT) * 1.6;
    cue.burst.scale.set(bs, 1, bs);
    cue.burst.material.opacity = cue.burstT * 0.95;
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
    k.gas = G.gasHeld;
    for (const ev of R.step(k, h, G.raceT)) {
      if (ev.type === "auto-miss" && k.pos > 1) judgePopup("miss");
      if (ev.type === "finish") onFinish("k");
    }
    for (const ev of R.stepAI(b, h, G.raceT)) if (ev.type === "finish") onFinish("b");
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

  if (G.mode === "race") {
    if (!G.slowmo && Math.max(k.pos, b.pos) >= 93 && (k.time === null || b.time === null)) {
      G.slowmo = true;
      G.timeScale = 0.33;
      k.rhythmPaused = b.rhythmPaused = true;
      sfx.music?.slowmo();
      cutCamera = true;
      document.body.classList.add("slowmo");
      $("letterbox").classList.remove("hidden");
      if (k.time === null && !k.leanState) callout("DORONG DADA!", "", isTouch ? "usap ke atas!" : "tekan W / ↑", 1800);
    }
    if (!G.tauntDone && k.pos > 42) {
      G.tauntDone = true;
      k.taunt = 2.2;
      shout("LAMBAT LU, KILAT!!", 2000, { right: "12%", top: "26%" });
    }
    // Simulasi dikunci ke jam ketukan (bukan dijumlah dari dt), jadi langkah Kilat tidak
    // pernah bergeser dari musik walau frame tersendat. Slow-mo: ritme sudah tidak dinilai.
    if (!G.slowmo) {
      simulate(Math.min(1, Math.max(0, (wallNow() - G.goReal) / 1000 - G.raceT)));
      G.lastSimWall = G.goReal + G.raceT * 1000;
    } else {
      simulate(dt * G.timeScale);
      G.lastSimWall = wallNow();
    }
    if (G.firstFinish !== null) finishRace(false);
    // langkah kaki
    footstep("k", k, 1);
    footstep("b", b, 0.55);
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
  if (G.mode === "race") hype = Math.min(1, 0.55 + Math.min(0.3, k.combo * 0.025) + (G.slowmo ? 0.35 : 0));
  if (G.mode === "result") hype = G.outcome === "win" ? 1 : 0.5;
  G.hype += (hype - G.hype) * Math.min(1, dt * 3);
  HATCH.uCrowdHype.value = G.hype;
  sfx.crowdLevel(CALM_MODES.has(G.mode) ? (G.mode === "calib" ? 0 : 0.2) : G.hype);
  updateRhythm(dt);

  // posisi & animasi pelari
  K.ch.position.z = 0.3 - k.pos;
  B.ch.position.z = 0.3 - b.pos;
  animateRunner(K, k, "k", dt, time);
  animateRunner(B, b, "b", dt, time);

  // cahaya mengikuti pelari
  const mid = -(k.pos + b.pos) / 2;
  if (G.slowmo) heroKey.position.set(3.5, 2.2, mid + 0.5);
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

function footstep(key, r, loud) {
  const si = Math.floor(r.phase * 2);
  if (r.started && si > G.stepIdx[key] && r.v > 1) sfx.step(loud * Math.min(1, r.v / 6));
  G.stepIdx[key] = si;
}

function animateRunner(R_, r, key, dt, time) {
  const sn = r.v / r.p.vmax;
  let state = "ready";
  if (G.mode === "result") state = (key === "k") === (G.outcome === "win") ? "win" : "lose";
  else if (r.started) {
    if (r.leanState && r.time === null) state = "lean";
    else if (r.leanState && r.time !== null && r.pos - r.leanAt < 2.5) state = "lean";
    else state = r.time === null ? "run" : "cool";
  }
  const blend = r.started ? Math.min(1, (G.raceT - (r.reaction || 0)) / 0.25) : 1;
  animate(R_.ch, { state, phase: r.phase, speedN: Math.min(1, sn), blend, time: time + (key === "b" ? 0.7 : 0) }, R_.poses);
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
  update(dt, clock);
  if (fpsEl) {
    fpsStat.n++;
    fpsStat.t += raw;
    if (raw > 20) fpsStat.slow++;
    fpsStat.worst = Math.max(fpsStat.worst, raw);
    if (fpsStat.t > 500) {
      fpsEl.textContent = `${Math.round((fpsStat.n * 1000) / fpsStat.t)} FPS · terlambat ${fpsStat.slow} · terlama ${Math.round(fpsStat.worst)} ms · ${QUALITY[quality].label}`;
      Object.assign(fpsStat, { n: 0, t: 0, slow: 0, worst: 0 });
    }
  }
}

applyQuality();
refreshMenu();
setMode(params.get("mode") === "race" ? "intro" : "menu");
// ?manual=1 (untuk pengujian otomatis): tidak ada loop otomatis, waktu dimajukan lewat __nyeker.step()
if (!params.has("manual")) requestAnimationFrame(frame);
else draw();

// ---------- hook pengujian otomatis (?debug=1) ----------
if (DEBUG) {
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
    setGas,
    doLean,
    tap: () => playerTap(G.lastSimWall),
    // ketukan dengan cap waktu tertentu (seperti event.timeStamp dari browser)
    tapAt: (ms) => playerTap(ms),
    // majukan waktu game tanpa menggambar (untuk pengujian), lalu gambar sekali
    step(seconds, fps = 60, opts = {}) {
      for (let i = 0; i < seconds * fps; i++) {
        clock += 1 / fps;
        if (opts.autoTap && G.mode === "race" && G.k.started && G.k.time === null) {
          const k = G.k;
          const n = Math.round(k.phase);
          if (n > k.judged && Math.abs(k.phase - n) * 1 < 0.06) R.tap(k);
        }
        update(1 / fps, clock, false);
      }
      if (opts.draw !== false) draw();
    },
  };
}
