// Uji performa di HP sungguhan (?bench=1 atau ?bench=res). Adegan lari diputar terus,
// lalu varian grafis diukur satu per satu. Dengan rounds = 2, putaran kedua dibalik
// urutannya dan hasilnya digabung, supaya panas HP / gangguan sesaat tidak memihak satu varian.
const WARMUP = 2000; // ms: beri waktu shader dikompilasi ulang

export function createBench({ variants, info, duration = 3500, rounds = 1 }) {
  const box = document.body.appendChild(Object.assign(document.createElement("div"), { id: "bench" }));
  const status = box.appendChild(Object.assign(document.createElement("div"), { className: "bench-status" }));
  const table = box.appendChild(document.createElement("table"));
  const queue = [];
  for (let r = 0; r < rounds; r++) queue.push(...(r % 2 ? [...variants].reverse() : variants));
  const data = new Map(variants.map((v) => [v, { frames: [], cpu: 0, size: "" }]));
  let i = -1;
  let t = 0;
  let done = false;

  function next() {
    queue[i]?.off?.();
    i++;
    t = 0;
    if (i >= queue.length) return finish();
    queue[i].on?.();
    status.textContent = `UJI PERFORMA ${i + 1}/${queue.length}: ${queue[i].name} · jangan sentuh layar`;
  }

  function finish() {
    done = true;
    box.classList.add("done");
    status.textContent = "SELESAI. Screenshot layar ini dan kirim.";
    table.appendChild(document.createElement("caption")).textContent = info();
    const row = (cells, tag = "td") => {
      const tr = table.appendChild(document.createElement("tr"));
      for (const c of cells) tr.appendChild(Object.assign(document.createElement(tag), { textContent: c }));
    };
    row(["Uji", "render", "FPS", "frame ms", "lambat", "CPU ms"], "th");
    for (const v of variants) {
      const d = data.get(v);
      const n = d.frames.length;
      const total = d.frames.reduce((a, b) => a + b, 0);
      const sorted = [...d.frames].sort((a, b) => a - b);
      row([
        v.name,
        d.size,
        ((n * 1000) / total).toFixed(1),
        sorted[n >> 1].toFixed(1),
        `${Math.round((d.frames.filter((f) => f > 20).length * 100) / n)}%`, // frame yang terlewat
        (d.cpu / n).toFixed(1),
      ]);
    }
  }

  return {
    get done() {
      return done;
    },
    // dipanggil tiap frame: raw = jarak antar frame (ms), cpuMs = lama JavaScript di frame itu
    sample(raw, cpuMs) {
      if (done) return;
      if (i < 0) return next();
      t += raw;
      if (t < WARMUP) return;
      const d = data.get(queue[i]);
      d.frames.push(raw);
      d.cpu += cpuMs;
      if (t < WARMUP + duration) return;
      const c = document.getElementById("scene");
      d.size = `${c.width}x${c.height}`;
      next();
    },
  };
}
