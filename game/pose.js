// Pose diam sebelum lomba (perkenalan, pemanasan, siap), dihitung tanpa Three.js
// supaya bisa dites: kaki disusun dengan IK dari titik telapak di aspal.
import { solveLeg, soleDrop, HIP_DROP } from "./gait.js";

export const JOINTS = ["spine", "chest", "neck", "hipL", "hipR", "kneeL", "kneeR", "ankleL", "ankleR", "shoulderL", "shoulderR", "elbowL", "elbowR"];
export const PRE = ["intro", "idle", "ready"];

export const newPose = () => {
  const P = { rootY: 0, pelvis: [0, 0, 0] };
  for (const k of JOINTS) P[k] = [0, 0, 0];
  return P;
};

// ---------- pose diam yang disusun dari posisi telapak ----------
// Kaki dihitung dengan IK dari titik telapak di aspal, jadi kedua telapak benar-benar menapak
// (tidak melayang / tenggelam) walau pinggul turun atau badan condong.
//   y: tinggi pelvis dari aspal; pitch: condong pinggul (negatif = ke depan)
//   foot: { x: maju dari pelvis (m), f: sudut telapak (0 datar, negatif jinjit), w: lebar ke samping (rad) }
//   arm: [bahu terhadap arah tegak, siku, renggang]
function stance(out, { y, pitch = 0, yaw = 0, roll = 0, L, R, spine = [0, 0, 0], chest = [0, 0, 0], neck = [0, 0, 0], armL, armR, lean = 0 }) {
  out.rootY = y;
  out.pelvis[0] = pitch;
  out.pelvis[1] = yaw;
  out.pelvis[2] = roll;
  const sockY = y - HIP_DROP * Math.cos(pitch);
  const sockX = HIP_DROP * Math.sin(pitch); // soket pinggul ikut bergeser saat pinggul condong
  for (const [side, F] of [["L", L], ["R", R]]) {
    const f = F.f || 0;
    const leg = solveLeg(F.x - sockX, sockY - soleDrop(f));
    out["hip" + side][0] = leg.hip - pitch;
    out["hip" + side][1] = 0;
    out["hip" + side][2] = (side === "L" ? -1 : 1) * (F.w ?? 0.04); // positif = kaki melebar ke luar
    out["knee" + side][0] = leg.knee;
    out["ankle" + side][0] = f - leg.hip - leg.knee;
  }
  for (let i = 0; i < 3; i++) {
    out.spine[i] = spine[i];
    out.chest[i] = chest[i];
    out.neck[i] = neck[i];
  }
  // lengan terhadap arah tegak: dikoreksi oleh condong badan supaya tidak ikut menukik
  const tilt = lean || -(pitch + spine[0] + chest[0]);
  out.shoulderL[0] = armL[0] + tilt;
  out.shoulderL[1] = 0;
  out.shoulderL[2] = -armL[2];
  out.elbowL[0] = armL[1];
  out.shoulderR[0] = armR[0] + tilt;
  out.shoulderR[1] = 0;
  out.shoulderR[2] = armR[2];
  out.elbowR[0] = armR[1];
  return out;
}

// Perkenalan (VS): menghadap kamera. Kilat: kuda-kuda siap, kepalan di depan dada, mantul
// di ujung kaki. Bongkeng: tangan bersilang, dagu terangkat, berat badan bergoyang santai.
export function introPose(out, t, persona, mirror) {
  if (persona === "bongkeng") {
    const sway = Math.sin(t * 1.3);
    stance(out, {
      y: 0.962 - 0.008 * Math.abs(sway), yaw: 0.06 * sway, roll: 0.035 * sway,
      L: { x: 0.08, w: 0.14 }, R: { x: -0.06, w: 0.12 },
      spine: [0.06, 0, -0.02 * sway], chest: [0.06, -0.05, 0], neck: [0.12 + 0.02 * Math.sin(t * 0.7), 0.32, 0.04 * sway],
      armL: [0.42, 2.0, 0.3], armR: [0.42, 2.0, 0.3],
    });
    // lengan bersilang di depan dada: lengan atas diputar ke dalam, siku menekuk
    out.shoulderL[1] = -1.15;
    out.shoulderR[1] = 1.15;
    return out;
  }
  const b = Math.abs(Math.sin(t * 4.2)); // mantul kecil di ujung kaki
  const k = mirror ? -1 : 1;
  stance(out, {
    y: 0.935 + 0.02 * b,
    L: { x: k * 0.12, f: -0.12 * b, w: 0.09 }, R: { x: -k * 0.1, f: -0.18 * b, w: 0.09 },
    spine: [-0.12, 0, 0], chest: [-0.04, -0.08 * k, 0], neck: [0.08, -0.22, 0],
    armL: [0.55 + 0.05 * b, 1.75, 0.3], armR: [0.5 + 0.05 * b, 1.8, 0.3],
  });
  return out;
}

// Di garis start sebelum ditahan: rutinitas pemanasan. Mantul di ujung kaki bergantian,
// lengan lemas dikibas, kepala menatap jalan.
export function idlePose(out, t, mirror) {
  const k = mirror ? -1 : 1;
  const hop = Math.sin(t * 5.2);
  const shake = Math.sin(t * 17);
  stance(out, {
    y: 0.945 + 0.02 * Math.abs(hop), yaw: 0.05 * hop, roll: 0.02 * hop,
    L: { x: 0.05 * k, f: -0.3 * Math.max(0, hop), w: 0.07 }, R: { x: -0.05 * k, f: -0.3 * Math.max(0, -hop), w: 0.07 },
    spine: [-0.06, 0, 0], chest: [-0.03, 0.06 * hop, 0], neck: [0.12, 0, 0],
    armL: [0.05 + 0.08 * shake, 0.35 + 0.15 * shake, 0.22], armR: [0.05 - 0.08 * shake, 0.35 - 0.15 * shake, 0.22],
  });
  return out;
}

// Posisi "siap" berdiri (SATU, DUA): kaki depan di garis, kaki belakang jinjit, lutut menekuk,
// badan condong lurus dari pinggul sampai kepala (tidak membungkuk), lengan berlawanan dengan
// kaki depan di depan. depth 0..1: makin dalam saat DUA. Napas dan getar tegang kecil.
export function readyPose(out, t, depth, mirror) {
  const breath = Math.sin(t * 2.6);
  const tense = Math.sin(t * 23) * 0.004 * depth;
  const lean = 0.62 + 0.18 * depth; // condong total badan (rad)
  const front = { x: 0.3, f: 0, w: 0.05 };
  const back = { x: -0.46 - 0.04 * depth, f: -0.75, w: 0.05 };
  const fwdArm = [0.35 + 0.15 * depth, 1.55, 0.14]; // lengan depan menekuk siku ±90°
  const backArm = [-0.75 - 0.1 * depth, 0.55, 0.16];
  stance(out, {
    y: 0.855 - 0.06 * depth + 0.004 * breath + tense,
    pitch: -0.5 * lean,
    L: mirror ? back : front, R: mirror ? front : back,
    spine: [-0.38 * lean - 0.01 * breath, 0, 0], chest: [-0.12 * lean, 0, 0],
    neck: [0.62 * lean, 0, 0], // menatap aspal ±3 m di depan
    armL: mirror ? fwdArm : backArm, armR: mirror ? backArm : fwdArm,
  });
  return out;
}
