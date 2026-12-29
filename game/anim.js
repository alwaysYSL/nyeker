// Animasi lari prosedural untuk karakter versi 2.
// phase: satuan ketukan dari simulasi (1 ketukan = 1 siklus langkah kiri+kanan).
import { setPose2 } from "../src2/character2.js";
import { legPose, footHeight, pelvisHeight, armSwing } from "./gait.js";
import { JOINTS, PRE, newPose, introPose, idlePose, readyPose } from "./pose.js";

const UPPER = ["spine", "chest", "neck", "shoulderL", "shoulderR", "elbowL", "elbowR"];
const LEAN_W = 20; // kekakuan pegas dorong dada (rad/detik)

// Simpan rotasi satu pose sebagai angka, supaya bisa dicampur (blend) tanpa alokasi.
export function capturePose(ch, name) {
  setPose2(ch, name);
  const J = ch.userData.joints;
  const out = { rootY: J.pelvis.position.y - ch.userData.hipY, pelvis: J.pelvis.rotation.toArray().slice(0, 3) };
  for (const k of JOINTS) out[k] = J[k].rotation.toArray().slice(0, 3);
  out.rootY = grounded(out, ch.userData.hipY); // pose diam juga menapak, tidak tenggelam
  return out;
}

// Tinggi pelvis (relatif hipY) supaya kaki yang paling rendah tepat menyentuh aspal.
function grounded(P, hipY) {
  const p = P.pelvis[0];
  const low = Math.min(footHeight(P.hipL[0] + p, P.kneeL[0], P.ankleL[0]), footHeight(P.hipR[0] + p, P.kneeR[0], P.ankleR[0]));
  return -hipY - low;
}

const scratch = newPose();

// ---------- lari ----------
const tmp = newPose();
const style = { amp: 1, power: 0, jog: 0, stride: null };
// jog 0..1: lari pelan (tegak, rileks); power 0..1: ngebut ala anime (menukik, habis-habisan)
// stride: jarak per langkah di dunia (m); kaki tumpu dikunci ke aspal sesuai jarak itu
function runPose(ch, phase, speedN, amp, power = 0, jog = 0, stride = null) {
  const A = amp * (0.55 + 0.45 * Math.min(1, speedN));
  style.amp = A;
  style.power = power;
  style.jog = jog;
  style.stride = stride;
  // Condong badan dari pinggul, lurus sampai kepala: pelari kencang condong sebagai satu garis,
  // bukan membungkuk di pinggang. Akselerasi (awal lari) condong paling dalam.
  // Ngebut (gaya anime, acuan lari puncak Umamusume) condong ±47°: garis lurus dari telapak
  // yang mendorong sampai kepala, badan hampir rebah saat melayang.
  const drive = 1 - Math.min(1, speedN);
  const T = (0.2 + 0.55 * drive ** 1.5 + 0.62 * power - 0.1 * jog) * Math.min(1, amp);
  // menukik tiap langkah: ngebut makin rebah di tengah fase melayang (seperti terbang ke depan),
  // sedikit tegak lagi saat menapak menahan beban. Kepala melawan supaya pandangan tetap stabil.
  const dive = 0.075 * power * Math.min(1, amp) * Math.cos((phase - 0.25) * Math.PI * 4);
  const pitch = -0.5 * T - 0.5 * dive;
  // sudut kaki dari gait.js terhadap arah tegak; pinggul yang condong dikompensasi
  const L = legPose(phase + 0.5, style);
  const R = legPose(phase, style);
  for (const k of JOINTS) tmp[k].fill(0); // dorong dada mencampur di tempat; mulai bersih tiap frame
  tmp.hipL[0] = L.hip - pitch; tmp.hipL[2] = 0.03;
  tmp.hipR[0] = R.hip - pitch; tmp.hipR[2] = -0.03;
  tmp.kneeL[0] = L.knee;
  tmp.kneeR[0] = R.knee;
  tmp.ankleL[0] = L.ankle;
  tmp.ankleR[0] = R.ankle;
  // +1 saat lutut kiri paling tinggi: tangan kanan ikut maju (berlawanan dengan kaki)
  const s = Math.cos((phase - 0.16) * Math.PI * 2);
  // siku tertinggal sedikit dari bahu (lengan bawah terseret lalu melecut), lebih terasa saat ngebut
  const se = Math.cos((phase - 0.16 - 0.035 - 0.025 * power) * Math.PI * 2);
  const L2 = armSwing(-s, { amp: A, power, jog, lean: T + dive, ve: -se });
  const R2 = armSwing(s, { amp: A, power, jog, lean: T + dive, ve: se });
  // z: bahu kiri negatif dan kanan positif = menjauhi badan
  tmp.shoulderL[0] = L2.shoulder; tmp.shoulderL[2] = -L2.out;
  tmp.shoulderR[0] = R2.shoulder; tmp.shoulderR[2] = R2.out;
  tmp.elbowL[0] = L2.elbow;
  tmp.elbowR[0] = R2.elbow;
  // puntiran badan secukupnya: terlalu besar membuat tangan menyilang di depan dada
  const twist = (0.14 + 0.09 * power - 0.05 * jog) * s * A;
  // ayunan badan tiap langkah: menunduk sedikit saat menahan beban setelah menapak, tegak
  // lagi saat melayang. Dada dan kepala tertinggal satu-dua frame (overlap), jadi tidak kaku.
  const bob = (lag) => Math.cos((phase - 0.06 - lag) * Math.PI * 4);
  // ngebut: ayunan ini diganti sebagian oleh "menukik" di atas
  const B = (0.02 + 0.01 * power - 0.01 * jog) * A;
  tmp.spine[0] = -0.36 * T - 0.35 * dive - B * bob(0); tmp.spine[1] = 0.4 * twist; tmp.spine[2] = 0;
  tmp.chest[0] = -0.14 * T - 0.15 * dive - 0.6 * B * bob(0.03); tmp.chest[1] = twist; tmp.chest[2] = -0.02 * s * A;
  // kepala segaris badan, dagu sedikit ditarik tapi mata menatap ke depan; kepala menstabilkan
  // diri (berlawanan dengan ayunan badan) seperti pelari sungguhan
  // ngebut: wajah tetap menatap jalan di depan (dagu maju), bukan menatap aspal
  tmp.neck[0] = (0.6 - 0.05 * power) * T + 0.04 + 0.75 * dive + 1.3 * B * bob(0.06); tmp.neck[1] = -1.4 * twist; tmp.neck[2] = 0;
  tmp.pelvis[0] = pitch;
  tmp.pelvis[1] = -0.17 * s * A;
  tmp.pelvis[2] = 0.045 * Math.sin(phase * Math.PI * 2) * A;
  tmp.rootY = pelvisHeight(phase, style) - ch.userData.hipY;
  return tmp;
}

function apply(ch, P, base, w) {
  const J = ch.userData.joints;
  for (const k of JOINTS) {
    const a = P[k];
    const b = base ? base[k] : null;
    if (!b) J[k].rotation.set(a[0], a[1], a[2]);
    else J[k].rotation.set(b[0] + (a[0] - b[0]) * w, b[1] + (a[1] - b[1]) * w, b[2] + (a[2] - b[2]) * w);
  }
  const pb = base ? base.pelvis : null;
  if (pb) J.pelvis.rotation.set(pb[0] + (P.pelvis[0] - pb[0]) * w, pb[1] + (P.pelvis[1] - pb[1]) * w, pb[2] + (P.pelvis[2] - pb[2]) * w);
  else J.pelvis.rotation.set(P.pelvis[0], P.pelvis[1], P.pelvis[2]);
  const ry = base ? base.rootY + (P.rootY - base.rootY) * w : P.rootY;
  J.pelvis.position.y = ch.userData.hipY + ry;
}

// Campuran berbobot beberapa pose diam (bobotnya dihaluskan di animate), hasil ke `out`.
function mix(out, ch, U, t, depth, persona, mirror) {
  for (const k of JOINTS) out[k].fill(0);
  out.pelvis.fill(0);
  out.rootY = 0;
  let sum = 0;
  for (const name of PRE) {
    const w = U.preW[name];
    if (w < 0.001) continue;
    if (name === "intro") introPose(scratch, t, persona, mirror);
    else if (name === "idle") idlePose(scratch, t, mirror);
    else readyPose(scratch, t, depth, mirror);
    scratch.rootY -= ch.userData.hipY; // stance() menulis tinggi dari aspal
    sum += w;
    for (const k of JOINTS) for (let i = 0; i < 3; i++) out[k][i] += scratch[k][i] * w;
    for (let i = 0; i < 3; i++) out.pelvis[i] += scratch.pelvis[i] * w;
    out.rootY += scratch.rootY * w;
  }
  if (sum > 0 && sum !== 1) {
    for (const k of JOINTS) for (let i = 0; i < 3; i++) out[k][i] /= sum;
    for (let i = 0; i < 3; i++) out.pelvis[i] /= sum;
    out.rootY /= sum;
  }
  return out;
}

// Satu frame animasi.
// state: "intro" | "idle" | "ready" | "run" | "lean" | "cool" | "win" | "lose"
//   intro: perkenalan lawan; idle: pemanasan di garis start; ready: posisi siap (depth 0..1)
// wobble 0..1: irama tidak rata / kesandung (badan goyang, lengan berantakan)
// tired 0..1: stamina hampir habis (membungkuk, ngos-ngosan)
// jog, power, stride: lihat runPose. dt: lama frame (untuk transisi yang halus)
// persona: "kilat" | "bongkeng" (gaya perkenalan); mirror: kaki depan kanan saat siap
export function animate(ch, { state, phase = 0, speedN = 0, blend = 1, time = 0, wobble = 0, tired = 0, power = 0, jog = 0, stride = null, dt = 1 / 60, depth = 1, persona = "kilat", mirror = false }, poses) {
  const J = ch.userData.joints;
  const U = ch.userData;
  if (!U.preW) {
    U.preW = { intro: 0, idle: 0, ready: 1 };
    U.pre = newPose();
  }
  // dorong dada masuk dan keluar dalam ±0,2 detik. Pegas teredam kritis: mulai dari kecepatan
  // nol, jadi badan tidak tersentak di frame pertama (penting saat slow-mo) dan tidak memantul.
  if (state === "run" || state === "lean" || state === "cool") {
    const target = state === "lean" ? 1 : 0;
    let x = U.leanW || 0, v = U.leanV || 0;
    for (let left = Math.min(dt, 0.1); left > 1e-6; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120);
      v += (LEAN_W * LEAN_W * (target - x) - 2 * LEAN_W * v) * h;
      x += v * h;
    }
    U.leanW = Math.max(0, Math.min(1, x));
    U.leanV = v;
  } else {
    U.leanW = U.leanV = 0;
  }
  if (PRE.includes(state)) {
    // pergantian pose diam (perkenalan -> pemanasan -> siap) dicampur dalam ±0,3 detik
    const k = Math.min(1, dt * (state === "ready" ? 7 : 5));
    for (const name of PRE) U.preW[name] += ((name === state ? 1 : 0) - U.preW[name]) * k;
    U.depth = U.depth === undefined ? depth : U.depth + (depth - U.depth) * Math.min(1, dt * 4);
    apply(ch, mix(U.pre, ch, U, time, U.depth, persona, mirror), null, 1);
  } else if (state === "run" || state === "cool" || state === "lean") {
    const lw = U.leanW;
    const base = state === "cool" ? Math.max(0.25, speedN) : 1;
    const P = runPose(ch, phase, speedN, base + (0.8 - base) * lw, power, jog, stride);
    if (lw > 0.001) {
      // badan atas dari pose condong, kaki tetap berlari
      const L = poses.lean;
      for (const k of UPPER) for (let i = 0; i < 3; i++) P[k][i] += (L[k][i] - P[k][i]) * lw;
      // pose condong dirancang dengan pinggul tegak; condong pinggul lari dikurangi dari
      // punggung supaya total condongnya tetap sama
      P.spine[0] -= (P.pelvis[0] - L.pelvis[0]) * lw;
    }
    // awal lari: dicampur dari pose siap terakhir
    apply(ch, P, state === "run" && blend < 1 ? U.pre : null, blend);
    if (state !== "cool") strain(J, time, wobble * (1 - 0.5 * lw), tired);
    U.preW.intro = U.preW.idle = 0;
    U.preW.ready = 1;
  } else if (state === "win") {
    apply(ch, poses.victory, null, 1);
    J.pelvis.position.y += Math.abs(Math.sin(time * 6)) * 0.06; // lompat-lompat kecil
  } else if (state === "lose") {
    apply(ch, poses.tired, null, 1);
    J.spine.rotation.x += Math.sin(time * 4) * 0.03; // ngos-ngosan
  }
  // wajah: mulut terbuka berteriak saat ngebut, megap-megap saat kehabisan napas
  if (J.mouth) {
    const open = state === "run" || state === "lean" ? Math.max(power, tired * 0.7) : 0;
    U.mouthOpen = (U.mouthOpen || 0) + (open - (U.mouthOpen || 0)) * Math.min(1, dt * 10);
    J.mouth.scale.y = J.mouth.userData.baseY * (1 + 1.1 * U.mouthOpen);
  }
  // ekor ikat kepala: menjuntai saat diam, tertiup lurus ke belakang saat lari kencang.
  // Kemiringan kepala di dunia dikompensasi, jadi badan yang menukik tidak membuatnya berdiri.
  if (J.tails) {
    const head = J.pelvis.rotation.x + J.spine.rotation.x + J.chest.rotation.x + J.neck.rotation.x; // negatif = kepala menunduk
    const wind = Math.min(1, speedN);
    for (const t of J.tails) {
      const w = Math.sin(time * (10 + speedN * 14) + t.a * 9);
      t.t1.rotation.set(1.15 - wind * 1.3 - head + w * (0.08 + 0.12 * wind), t.a, 0);
      t.t2.rotation.set(0.45 - wind * 0.4 + w * (0.15 + 0.25 * wind), t.a * 1.5, 0.3 * w);
    }
  }
}

function strain(J, time, wobble, tired) {
  if (wobble > 0.01) {
    J.spine.rotation.z += Math.sin(time * 11) * 0.14 * wobble;
    J.chest.rotation.y += Math.sin(time * 7.3) * 0.2 * wobble;
    // lengan mengepak ke luar (tidak pernah masuk ke badan)
    J.shoulderL.rotation.z -= (0.35 + Math.sin(time * 9.1) * 0.3) * wobble;
    J.shoulderR.rotation.z += (0.35 + Math.sin(time * 8.2) * 0.3) * wobble;
    J.neck.rotation.z += Math.sin(time * 6.1) * 0.15 * wobble;
  }
  if (tired > 0.01) {
    J.spine.rotation.x -= 0.2 * tired;
    J.neck.rotation.x += 0.1 * tired + Math.sin(time * 9) * 0.05 * tired; // ngos-ngosan
    J.elbowL.rotation.x -= 0.3 * tired;
    J.elbowR.rotation.x -= 0.3 * tired;
  }
}

export function posesFor(ch) {
  const poses = {
    lean: capturePose(ch, "lean"),
    victory: capturePose(ch, "victory"),
    tired: capturePose(ch, "tired"),
  };
  setPose2(ch, "ready");
  return poses;
}
