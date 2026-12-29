// Animasi lari prosedural untuk karakter versi 2.
// phase: satuan ketukan dari simulasi (1 ketukan = 1 siklus langkah kiri+kanan).
import { setPose2 } from "../src2/character2.js";
import { legAngles, footHeight, pelvisHeight, armSwing } from "./gait.js";

const JOINTS = ["spine", "chest", "neck", "hipL", "hipR", "kneeL", "kneeR", "ankleL", "ankleR", "shoulderL", "shoulderR", "elbowL", "elbowR"];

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
  const low = Math.min(footHeight(P.hipL[0], P.kneeL[0], P.ankleL[0]), footHeight(P.hipR[0], P.kneeR[0], P.ankleR[0]));
  return -hipY - low;
}

const tmp = {};
function runPose(ch, phase, speedN, amp, power = 0) {
  const A = amp * (0.55 + 0.45 * Math.min(1, speedN));
  // fase bulat = kaki kanan menapak, .5 = kaki kiri (sama dengan ketukan di simulasi)
  const L = legAngles(phase + 0.5, A, power);
  const R = legAngles(phase, A, power);
  tmp.hipL = [L.hip, 0, 0.03];
  tmp.hipR = [R.hip, 0, -0.03];
  tmp.kneeL = [L.knee, 0, 0];
  tmp.kneeR = [R.knee, 0, 0];
  tmp.ankleL = [L.ankle, 0, 0];
  tmp.ankleR = [R.ankle, 0, 0];
  // +1 saat lutut kiri paling tinggi: tangan kanan ikut maju (berlawanan dengan kaki)
  const s = Math.cos((phase - 0.16) * Math.PI * 2);
  // akselerasi: badan condong dalam; makin dekat kecepatan puncak makin tegak
  const drive = 1 - Math.min(1, speedN);
  const lean = (0.2 + 0.4 * drive * drive + 0.5 * power) * Math.min(1, amp); // ngebut: menukik ala anime
  const chestLean = 0.08 + 0.1 * power;
  const L2 = armSwing(-s, { amp: A, power, lean: lean + chestLean });
  const R2 = armSwing(s, { amp: A, power, lean: lean + chestLean });
  // z: bahu kiri negatif dan kanan positif = menjauhi badan
  tmp.shoulderL = [L2.shoulder, 0, -L2.out];
  tmp.shoulderR = [R2.shoulder, 0, R2.out];
  tmp.elbowL = [L2.elbow, 0, 0];
  tmp.elbowR = [R2.elbow, 0, 0];
  // puntiran badan secukupnya: terlalu besar membuat tangan menyilang di depan dada
  const twist = (0.14 + 0.05 * power) * s * A;
  tmp.spine = [-lean, 0.4 * twist, 0];
  tmp.chest = [-chestLean, twist, -0.02 * s * A];
  // kepala tetap tenang menghadap depan
  tmp.neck = [lean * 0.85 + 0.05 + 0.1 * power, -1.4 * twist, 0]; // mata tetap ke depan
  tmp.pelvis = [0, -0.17 * s * A, 0.045 * Math.sin(phase * Math.PI * 2) * A];
  tmp.rootY = pelvisHeight(phase, A, power) - ch.userData.hipY;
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
export function animate(ch, { state, phase = 0, speedN = 0, blend = 1, time = 0, wobble = 0, tired = 0, power = 0 }, poses) {
  const J = ch.userData.joints;
  if (state === "ready") {
    apply(ch, poses.ready, null, 1);
    J.pelvis.position.y += Math.sin(time * 3) * 0.008; // napas
  } else if (state === "run" || state === "cool") {
    const amp = state === "cool" ? Math.max(0.25, speedN) : 1;
    apply(ch, runPose(ch, phase, speedN, amp, power), blend < 1 ? poses.ready : null, blend);
    if (state === "run") strain(J, time, wobble, tired);
  } else if (state === "lean") {
    const P = runPose(ch, phase, speedN, 0.8, power); // kaki tidak berubah gaya saat dorong dada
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
    ready: capturePose(ch, "ready"),
    lean: capturePose(ch, "lean"),
    victory: capturePose(ch, "victory"),
    tired: capturePose(ch, "tired"),
  };
  setPose2(ch, "ready");
  return poses;
}
