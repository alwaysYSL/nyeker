// Efek "rasa hidup": sapuan miring saat pindah layar, animasi layar hasil, dan pita finis.
// Semua animasi DOM hanya memakai transform & opacity (dikerjakan compositor, ringan di HP).
import * as THREE from "three";

const anim = (el, frames, opts) => el.animate?.(frames, { fill: "backwards", easing: "cubic-bezier(.2,.8,.2,1)", ...opts });

// Dua bilah miring menutup layar lalu menyapu keluar. Layar baru sudah terpasang di bawahnya,
// jadi alur game tidak tertunda.
export function wipe(el) {
  const [a, b] = el.children;
  anim(a, [{ transform: "translateX(0) skewX(-18deg)" }, { transform: "translateX(125%) skewX(-18deg)" }], { duration: 340, easing: "cubic-bezier(.6,0,.3,1)", fill: "none" });
  anim(b, [{ transform: "translateX(0) skewX(-18deg)" }, { transform: "translateX(260%) skewX(-18deg)" }], { duration: 340, delay: 70, easing: "cubic-bezier(.6,0,.3,1)" });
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

// Pita finis di garis 100 m: dua bilah yang lepas ke depan saat diterjang.
export function createTape(scene, z = -100, halfWidth = 2.9) {
  const mat = new THREE.MeshBasicMaterial({ color: 0xffe600, side: THREE.DoubleSide });
  const halves = [1, -1].map((s) => {
    const geo = new THREE.PlaneGeometry(halfWidth, 0.09).translate((s * halfWidth) / 2, 0, 0);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(-s * halfWidth, 1.18, z);
    m.userData.noInk = true;
    scene.add(m);
    return { m, s };
  });
  return {
    // t = 0 utuh, 1 = putus penuh
    set(t) {
      const e = 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;
      for (const { m, s } of halves) m.rotation.set(0, s * e * 1.7, -s * e * 0.35);
    },
  };
}
