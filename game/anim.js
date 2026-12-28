// Animasi lari prosedural untuk karakter versi 2.
// phase: satuan ketukan dari simulasi (1 ketukan = 1 siklus langkah kiri+kanan).
import { setPose2 } from "../src2/character2.js";

const JOINTS = ["spine", "chest", "neck", "hipL", "hipR", "kneeL", "kneeR", "ankleL", "ankleR", "shoulderL", "shoulderR", "elbowL", "elbowR"];

// Simpan rotasi satu pose sebagai angka, supaya bisa dicampur (blend) tanpa alokasi.
export function capturePose(ch, name) {
  setPose2(ch, name);
  const J = ch.userData.joints;
  const out = { rootY: J.pelvis.position.y - ch.userData.hipY, pelvis: J.pelvis.rotation.toArray().slice(0, 3) };
  for (const k of JOINTS) out[k] = J[k].rotation.toArray().slice(0, 3);
  return out;
}

const tmp = {};
function runPose(ch, phase, speedN, amp) {
  const f = phase * Math.PI * 2;
  const s = Math.sin(f);
  const c = Math.cos(f);
  const A = amp * (0.55 + 0.45 * speedN);
  // kaki: paha berayun berlawanan, lutut menekuk paling dalam saat kaki diayun ke depan
  tmp.hipL = [0.3 + 1.05 * s * A, 0, 0.04];
  tmp.hipR = [0.3 - 1.05 * s * A, 0, -0.04];
  const kL = 0.5 + 0.5 * Math.sin(f + 1.25);
  const kR = 0.5 + 0.5 * Math.sin(f + Math.PI + 1.25);
  tmp.kneeL = [-(0.25 + 1.55 * kL * A), 0, 0];
  tmp.kneeR = [-(0.25 + 1.55 * kR * A), 0, 0];
  tmp.ankleL = [0.35 * Math.sin(f + 2.2) * A, 0, 0];
  tmp.ankleR = [0.35 * Math.sin(f + Math.PI + 2.2) * A, 0, 0];
  // lengan berlawanan dengan kaki
  tmp.shoulderL = [-1.15 * s * A, 0.1, 0.16];
  tmp.shoulderR = [1.15 * s * A, -0.1, -0.16];
  tmp.elbowL = [1.35 + 0.25 * s * A, 0, 0];
  tmp.elbowR = [1.35 - 0.25 * s * A, 0, 0];
  // badan condong ke depan sesuai kecepatan, sedikit memutar mengikuti langkah
  const leanF = 0.12 + 0.24 * speedN;
  tmp.spine = [-leanF, 0.12 * s * A, 0];
  tmp.chest = [-0.08 * speedN, 0.2 * s * A, -0.03 * c];
  tmp.neck = [leanF * 0.85, -0.18 * s * A, 0];
  tmp.pelvis = [0, -0.16 * s * A, 0.03 * c * A];
  // naik-turun: dua kali per siklus (tiap kaki menapak), melayang di antara langkah
  tmp.rootY = (Math.abs(Math.sin(f)) * 0.07 - 0.02) * A;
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

// Satu frame animasi.
// state: "ready" | "run" | "lean" | "cool" | "win" | "lose"
// wobble 0..1: irama tidak rata / kesandung (badan goyang, lengan berantakan)
// tired 0..1: stamina hampir habis (membungkuk, ngos-ngosan)
export function animate(ch, { state, phase = 0, speedN = 0, blend = 1, time = 0, wobble = 0, tired = 0 }, poses) {
  const J = ch.userData.joints;
  if (state === "ready") {
    apply(ch, poses.ready, null, 1);
    J.pelvis.position.y += Math.sin(time * 3) * 0.008; // napas
  } else if (state === "run" || state === "cool") {
    const amp = state === "cool" ? Math.max(0.25, speedN) : 1;
    apply(ch, runPose(ch, phase, speedN, amp), blend < 1 ? poses.ready : null, blend);
    if (state === "run") strain(J, time, wobble, tired);
  } else if (state === "lean") {
    const P = runPose(ch, phase, speedN, 0.8);
    const L = poses.lean;
    // badan atas dari pose condong, kaki tetap berlari
    for (const k of ["spine", "chest", "neck", "shoulderL", "shoulderR", "elbowL", "elbowR"]) P[k] = L[k];
    apply(ch, P, null, 1);
    strain(J, time, wobble * 0.5, tired);
  } else if (state === "win") {
    apply(ch, poses.victory, null, 1);
    J.pelvis.position.y += Math.abs(Math.sin(time * 6)) * 0.06; // lompat-lompat kecil
  } else if (state === "lose") {
    apply(ch, poses.tired, null, 1);
    J.spine.rotation.x += Math.sin(time * 4) * 0.03; // ngos-ngosan
  }
  // ekor ikat kepala berkibar, makin cepat makin heboh
  if (J.tails) {
    for (const t of J.tails) {
      const w = Math.sin(time * (10 + speedN * 14) + t.a * 9);
      t.t1.rotation.set(-0.35 - speedN * 0.9 + w * 0.15, t.a, 0);
      t.t2.rotation.set(0.5 - speedN * 0.4 + w * 0.35, t.a * 1.5, 0.3 * w);
    }
  }
}

function strain(J, time, wobble, tired) {
  if (wobble > 0.01) {
    J.spine.rotation.z += Math.sin(time * 11) * 0.14 * wobble;
    J.chest.rotation.y += Math.sin(time * 7.3) * 0.2 * wobble;
    J.shoulderL.rotation.z += (0.25 + Math.sin(time * 9.1) * 0.35) * wobble;
    J.shoulderR.rotation.z -= (0.25 + Math.sin(time * 8.2) * 0.35) * wobble;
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
    ready: capturePose(ch, "ready"),
    lean: capturePose(ch, "lean"),
    victory: capturePose(ch, "victory"),
    tired: capturePose(ch, "tired"),
  };
  setPose2(ch, "ready");
  return poses;
}
