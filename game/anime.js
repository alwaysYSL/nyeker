// Efek ala anime di atas kanvas 3D: garis kecepatan, potongan layar mata (cut-in), teks bunyi,
// dan bingkai benturan. Semuanya DOM yang hanya dianimasikan lewat transform/opacity, gambarnya
// dibuat sekali, dan disembunyikan penuh saat tidak dipakai supaya tidak membebani GPU HP.

// Garis konsentris ala manga: tengahnya kosong supaya pelari tetap jelas.
function drawLines(canvas, { color = "#fff", count = 90, inner = 0.62, seed = 3 } = {}) {
  const x = canvas.getContext("2d");
  const { width: w, height: h } = canvas;
  let s = seed;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  x.clearRect(0, 0, w, h);
  x.fillStyle = color;
  const R = Math.hypot(w, h) / 2;
  for (let i = 0; i < count; i++) {
    const a = ((i + r() * 0.8) / count) * Math.PI * 2;
    const len = inner + r() * 0.25;
    const half = 0.004 + r() * 0.012;
    const px = (t, da) => [w / 2 + Math.cos(a + da) * t * (w / 2) * 1.42, h / 2 + Math.sin(a + da) * t * (h / 2) * 1.42];
    x.beginPath();
    x.moveTo(...px(len, 0));
    x.lineTo(...px(R, -half));
    x.lineTo(...px(R, half));
    x.fill();
  }
}

// Sepasang mata tajam di dalam bilah: digambar dengan SVG.
const FACES = {
  kilat: { skin: "#b9784c", shade: "#8d5434", hair: "#17110e", band: "#ffe600", iris: "#ff8a1f", bg: "#e8331f" },
  bongkeng: { skin: "#8f5c3a", shade: "#6b4128", hair: "#e8c04a", band: null, iris: "#33e1ff", bg: "#2456b8" },
};
function eyesSvg(f) {
  const eye = `<path d="M-62 4 Q-20 -26 52 -14 L40 14 Q-4 28 -48 18 Z" fill="#fdf8ee" stroke="#1d1220" stroke-width="5"/>
    <circle cx="2" cy="1" r="15" fill="${f.iris}" stroke="#1d1220" stroke-width="4"/><circle cx="2" cy="1" r="6" fill="#1d1220"/>
    <circle cx="8" cy="-6" r="4" fill="#fff"/>
    <path d="M-68 2 Q-22 -34 60 -18" fill="none" stroke="#1d1220" stroke-width="10" stroke-linecap="round"/>
    <path d="M-72 -46 L62 -26 L56 -12 L-70 -30 Z" fill="#1d1220"/>`;
  // poni bergerigi selebar bilah
  let hair = "M-300 -20 H780 V24";
  for (let x = 780; x > -300; x -= 46) hair += ` L${x - 28} 17 L${x - 46} ${x % 3 ? 30 : 38}`;
  return `<svg viewBox="-200 8 880 104" preserveAspectRatio="xMidYMid slice">
    <rect x="-300" width="1080" height="130" fill="${f.skin}"/>
    <path d="M225 130 L240 58 L252 92 Z" fill="${f.shade}"/>
    <g transform="translate(150 68) scale(1.12) rotate(9)">${eye}</g>
    <g transform="translate(330 68) scale(-1.12 1.12) rotate(9)">${eye}</g>
    ${f.band ? `<path d="M-300 -20 H780 V26 H-300 Z" fill="${f.band}" stroke="#1d1220" stroke-width="4"/>` : ""}
    <path d="${hair} Z" fill="${f.hair}"/>
  </svg>`;
}

const el = (tag, id, parent, html = "") => {
  const e = document.createElement(tag);
  e.id = id;
  e.innerHTML = html;
  parent.appendChild(e);
  return e;
};
const play = (e, frames, ms, opts) => {
  e.getAnimations?.().forEach((a) => a.cancel());
  return e.animate?.(frames, { duration: ms, ...opts });
};

export function createAnimeFx(root = document.body) {
  const lines = el("canvas", "speedlines", root);
  lines.width = 480;
  lines.height = 270;
  drawLines(lines);
  const impact = el("canvas", "impact", root);
  impact.width = 480;
  impact.height = 270;
  drawLines(impact, { color: "#0b0b10", count: 130, inner: 0.4, seed: 11 });
  const cuts = {};
  for (const [key, f] of Object.entries(FACES)) {
    const c = el("div", "cutin-" + key, root, eyesSvg(f));
    c.className = "cutin";
    c.style.borderColor = f.bg;
    cuts[key] = c;
  }
  const sfxText = el("div", "onoma", root);
  sfxText.className = "anton stroke";

  let level = 0;
  let enabled = true;
  return {
    set enabled(v) {
      enabled = v;
      if (!v) this.reset();
    },
    // 0..1: kekuatan garis kecepatan
    speed(v) {
      const q = enabled ? Math.round(Math.max(0, Math.min(1, v)) * 20) / 20 : 0;
      if (q === level) return;
      level = q;
      lines.style.opacity = q * 0.75;
      lines.classList.toggle("on", q > 0);
    },
    // dir 1 = masuk dari kanan, -1 = dari kiri. top dalam persen tinggi layar.
    cutin(who, { top = 14, dir = 1, ms = 850 } = {}) {
      if (!enabled) return;
      const c = cuts[who];
      c.style.top = top + "%";
      const at = (x) => `translate3d(${x * dir}%,0,0) skewY(-3deg)`;
      play(c, [
        { transform: at(105), visibility: "visible" },
        { transform: at(0), offset: 0.14 },
        { transform: at(-3), offset: 0.82 },
        { transform: at(-105), visibility: "visible" },
      ], ms, { easing: "linear" });
    },
    // teks bunyi ala komik
    onoma(text, { left = "12%", top = "46%", color = "#ffe600", ms = 700 } = {}) {
      if (!enabled) return;
      sfxText.textContent = text;
      Object.assign(sfxText.style, { left, top, color });
      play(sfxText, [
        { opacity: 0, transform: "rotate(-14deg) scale(2.4)" },
        { opacity: 1, transform: "rotate(-14deg) scale(1)", offset: 0.18 },
        { opacity: 1, transform: "rotate(-10deg) scale(1.08)", offset: 0.75 },
        { opacity: 0, transform: "rotate(-10deg) scale(1.2)" },
      ], ms);
    },
    // bingkai benturan: kilat putih lalu garis hitam memusat, berkedip
    impact(ms = 420) {
      if (!enabled) return;
      play(impact, [
        { opacity: 1, background: "#fff", visibility: "visible" },
        { opacity: 1, background: "rgba(255,255,255,0)", offset: 0.25 },
        { opacity: 0.25, offset: 0.45 },
        { opacity: 0.9, offset: 0.6 },
        { opacity: 0, visibility: "visible" },
      ], ms, { easing: "steps(1, end)" });
    },
    reset() {
      this.speed(0);
      for (const e of [impact, sfxText, ...Object.values(cuts)]) e.getAnimations?.().forEach((a) => a.cancel());
    },
  };
}
