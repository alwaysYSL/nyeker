// Efek "rasa hidup": sapuan miring saat pindah layar, animasi layar hasil, dan pita finis.
// Semua animasi DOM hanya memakai transform & opacity (dikerjakan compositor, ringan di HP).
import * as THREE from "three";

const anim = (el, frames, opts) => el.animate?.(frames, { fill: "backwards", easing: "cubic-bezier(.2,.8,.2,1)", ...opts });

// Pindah layar: bilah miring menyapu MASUK sampai menutup penuh, layar diganti di baliknya,
// lalu menyapu KELUAR ke arah yang sama. Ganti layar terjadi saat tertutup, jadi tidak ada
// lompatan gambar, dan frame berat saat ganti adegan tersembunyi.
const IN = { duration: 300, easing: "cubic-bezier(.55,0,.35,1)", fill: "forwards" };
const OUT = { duration: 360, easing: "cubic-bezier(.45,0,.25,1)", fill: "forwards" };
const LAG = 55; // jeda antar lapisan (kuning, merah, hitam)
const at = (x) => ({ transform: `translate3d(${x}%,0,0) skewX(-18deg)` });
let busy = false;

export function transition(el, swap) {
  if (busy) return;
  if (!el.animate) return swap();
  busy = true;
  el.classList.add("on"); // menahan sentuhan selama transisi
  const layers = [...el.children];
  const run = (from, to, opts, order) => layers.map((l, i) => l.animate([at(from), at(to)], { ...opts, delay: order(i) * LAG }));
  const enter = run(-125, 0, IN, (i) => i);
  Promise.all(enter.map((a) => a.finished)).then(() => {
    swap();
    // tunggu layar baru benar-benar tergambar sebelum membukanya
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const leave = run(0, 125, OUT, (i) => layers.length - 1 - i);
      Promise.all(leave.map((a) => a.finished)).then(() => {
        [...enter, ...leave].forEach((a) => a.cancel());
        el.classList.remove("on");
        busy = false;
      });
    }));
  });
}

// Baris hasil muncul satu per satu, lalu stempel MENANG/KALAH, pesan, dan tombol.
export function animateResult({ rows, title, msg, buttons }) {
  [...rows.children].forEach((row, i) => {
    anim(row, [{ opacity: 0, transform: "translateX(80px) skewX(-14deg)" }, { opacity: 1, transform: "translateX(0) skewX(-14deg)" }], { duration: 260, delay: 250 + i * 90 });
  });
  const after = 250 + rows.children.length * 90;
  anim(title, [
    { opacity: 0, transform: "rotate(-8deg) scale(2.6)" },
    { opacity: 1, transform: "rotate(-8deg) scale(.92)", offset: 0.7 },
    { opacity: 1, transform: "rotate(-8deg) scale(1)" },
  ], { duration: 330, delay: after });
  anim(msg, [{ opacity: 0, transform: "translateY(30px) rotate(2deg)" }, { opacity: 1, transform: "translateY(0) rotate(2deg)" }], { duration: 260, delay: after + 220 });
  anim(buttons, [{ opacity: 0, transform: "translateY(30px)" }, { opacity: 1, transform: "translateY(0)" }], { duration: 220, delay: after + 120 });
  // jempol yang masih mengetuk dari balapan tidak boleh langsung menekan tombol
  buttons.style.pointerEvents = "none";
  setTimeout(() => (buttons.style.pointerEvents = ""), 800);
}

export function finishStamp(flash, stamp) {
  anim(flash, [{ opacity: 0.95 }, { opacity: 0 }], { duration: 320, fill: "none" });
  anim(stamp, [
    { opacity: 0, transform: "rotate(-7deg) scale(3)" },
    { opacity: 1, transform: "rotate(-7deg) scale(.95)", offset: 0.6 },
    { opacity: 1, transform: "rotate(-7deg) scale(1)" },
  ], { duration: 280 });
}

// Pita finis di garis finis: kain tipis (simulasi titik + jarak tetap). Diterjang di satu
// titik, kedua ujung terdorong ke depan, berkibar, lalu jatuh sambil tetap terikat di tiang.
const SEG = 26; // ruas per bilah
const HEIGHT = 1.18;
const WIDTH = 0.085;
const STEP = 1 / 120;

export function createTape(scene, z = -100, halfWidth = 2.9) {
  const mat = new THREE.MeshBasicMaterial({ color: 0xffe600, side: THREE.DoubleSide });
  const halves = [0, 1].map(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array((SEG + 1) * 6), 3).setUsage(THREE.DynamicDrawUsage));
    const index = [];
    for (let i = 0; i < SEG; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    geo.setIndex(index);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.userData.noInk = true;
    scene.add(mesh);
    // titik 0 = terikat di tiang, titik SEG = ujung di tengah
    return { mesh, p: [], prev: [], rest: 0 };
  });

  let broken = false;
  let time = 0;
  let acc = 0;
  const sag = (x) => HEIGHT - 0.07 * (1 - (x / halfWidth) ** 2);

  // cutX = posisi x tempat dada menyentuh pita
  function layout(cutX) {
    halves.forEach((h, s) => {
      const pole = s ? halfWidth : -halfWidth;
      h.p = [];
      for (let i = 0; i <= SEG; i++) {
        const x = pole + ((cutX - pole) * i) / SEG;
        h.p.push(new THREE.Vector3(x, sag(x), z));
      }
      h.prev = h.p.map((v) => v.clone());
      h.rest = h.p[0].distanceTo(h.p[1]);
    });
  }

  function draw() {
    for (const h of halves) {
      const pos = h.mesh.geometry.attributes.position;
      for (let i = 0; i <= SEG; i++) {
        const v = h.p[i];
        // bilah kain memuntir saat lepas, paling liar di ujung yang bebas
        const tw = broken ? Math.sin(time * 13 - i * 0.45) * 1.25 * (i / SEG) * Math.min(1, time * 4) : 0;
        const dy = (Math.cos(tw) * WIDTH) / 2;
        const dz = (Math.sin(tw) * WIDTH) / 2;
        pos.setXYZ(i * 2, v.x, v.y + dy, v.z + dz);
        pos.setXYZ(i * 2 + 1, v.x, v.y - dy, v.z - dz);
      }
      pos.needsUpdate = true;
    }
  }

  const d = new THREE.Vector3();
  function simulate() {
    time += STEP;
    for (const h of halves) {
      for (let i = 1; i <= SEG; i++) {
        const v = h.p[i];
        const q = h.prev[i];
        const flutter = Math.sin(time * 17 - i * 0.55) * 5 * (i / SEG);
        const nx = v.x + (v.x - q.x) * 0.985;
        const ny = v.y + (v.y - q.y) * 0.985 - 4.5 * STEP * STEP;
        const nz = v.z + (v.z - q.z) * 0.985 + flutter * STEP * STEP;
        q.copy(v);
        v.set(nx, Math.max(0.03, ny), nz); // berhenti di aspal
      }
      for (let k = 0; k < 8; k++) {
        for (let i = 0; i < SEG; i++) {
          const a = h.p[i];
          const b = h.p[i + 1];
          d.subVectors(b, a);
          const len = d.length() || 1e-6;
          d.multiplyScalar((len - h.rest) / len);
          if (i === 0) b.sub(d);
          else {
            d.multiplyScalar(0.5);
            a.add(d);
            b.sub(d);
          }
        }
      }
    }
  }

  const tape = {
    reset() {
      broken = false;
      time = acc = 0;
      layout(0);
      draw();
    },
    break(x) {
      if (broken) return;
      broken = true;
      layout(x);
      // dorongan dada: makin dekat titik putus, makin kencang terlempar ke depan (-z)
      for (const h of halves) {
        for (let i = 1; i <= SEG; i++) {
          const w = (i / SEG) ** 2;
          h.prev[i].z += 6.5 * w * STEP;
          h.prev[i].y -= (1.2 * w + Math.sin(i) * 0.15) * STEP;
          h.prev[i].x -= Math.sign(h.p[0].x) * 1.4 * w * STEP; // ujung tersentak menjauh
        }
      }
    },
    update(dt) {
      if (!broken) return;
      acc = Math.min(acc + dt, 0.1);
      while (acc >= STEP) {
        simulate();
        acc -= STEP;
      }
      draw();
    },
  };
  tape.reset();
  return tape;
}
