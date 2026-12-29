// Garis kecepatan ala manga di atas kanvas 3D: digambar sekali, hanya dianimasikan lewat
// transform, dan disembunyikan penuh saat tidak dipakai supaya tidak membebani GPU HP.

// Garis konsentris: tengahnya kosong supaya pelari tetap jelas.
function drawLines(canvas) {
  const x = canvas.getContext("2d");
  const { width: w, height: h } = canvas;
  let s = 3;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  x.fillStyle = "#fff";
  const R = Math.hypot(w, h) / 2;
  const count = 90;
  for (let i = 0; i < count; i++) {
    const a = ((i + r() * 0.8) / count) * Math.PI * 2;
    const len = 0.62 + r() * 0.25;
    const half = 0.004 + r() * 0.012;
    const px = (t, da) => [w / 2 + Math.cos(a + da) * t * (w / 2) * 1.42, h / 2 + Math.sin(a + da) * t * (h / 2) * 1.42];
    x.beginPath();
    x.moveTo(...px(len, 0));
    x.lineTo(...px(R, -half));
    x.lineTo(...px(R, half));
    x.fill();
  }
}

export function createSpeedLines(root = document.body) {
  const lines = root.appendChild(document.createElement("canvas"));
  lines.id = "speedlines";
  lines.width = 480;
  lines.height = 270;
  drawLines(lines);
  let level = 0;
  // 0..1: kekuatan garis kecepatan
  return (v) => {
    const q = Math.round(Math.max(0, Math.min(1, v)) * 20) / 20;
    if (q === level) return;
    level = q;
    lines.style.opacity = q * 0.75;
    lines.classList.toggle("on", q > 0);
  };
}
