// Uji performa di HP sungguhan (?bench=1). Adegan lari diputar terus, lalu satu per satu
// fitur grafis dimatikan / resolusi diturunkan. Selisih FPS menunjukkan bagian mana yang
// membebani HP itu.
const WARMUP = 2000; // ms: beri waktu shader dikompilasi ulang

export function createBench({ variants, info, duration = 3500 }) {
  const box = document.body.appendChild(Object.assign(document.createElement("div"), { id: "bench" }));
  const status = box.appendChild(Object.assign(document.createElement("div"), { className: "bench-status" }));
  const table = box.appendChild(document.createElement("table"));
  const results = [];
  let i = -1;
  let t = 0;
  let frames = [];
  let cpu = 0;
  let done = false;

  function next() {
    if (i >= 0) variants[i].off?.();
    i++;
    t = 0;
    frames = [];
    cpu = 0;
    if (i >= variants.length) return finish();
    variants[i].on?.();
    status.textContent = `UJI PERFORMA ${i + 1}/${variants.length}: ${variants[i].name} · jangan sentuh layar`;
  }

  function finish() {
    done = true;
    box.classList.add("done");
    status.textContent = "SELESAI. Screenshot layar ini dan kirim.";
    const head = document.createElement("caption");
    head.textContent = info();
    table.appendChild(head);
    const row = (cells, tag = "td") => {
      const tr = table.appendChild(document.createElement("tr"));
      for (const c of cells) tr.appendChild(Object.assign(document.createElement(tag), { textContent: c }));
    };
    row(["Uji", "FPS", "frame ms", "CPU ms"], "th");
    for (const r of results) row([r.name, r.fps, r.ms, r.cpu]);
  }

  return {
    get done() {
      return done;
    },
    results,
    // dipanggil tiap frame: raw = jarak antar frame (ms), cpuMs = lama JavaScript di frame itu
    sample(raw, cpuMs) {
      if (done) return;
      if (i < 0) return next();
      t += raw;
      if (t < WARMUP) return;
      frames.push(raw);
      cpu += cpuMs;
      if (t < WARMUP + duration) return;
      const total = frames.reduce((a, b) => a + b, 0);
      const sorted = [...frames].sort((a, b) => a - b);
      results.push({
        name: variants[i].name,
        fps: ((frames.length * 1000) / total).toFixed(1),
        ms: sorted[sorted.length >> 1].toFixed(1),
        cpu: (cpu / frames.length).toFixed(1),
      });
      next();
    },
  };
}
