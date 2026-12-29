// Siklus langkah lari: fungsi murni (tanpa grafik) supaya bisa diuji.
// u: fase satu kaki, 0 = tengah menapak, 0.5 = setengah siklus kemudian.
// paha positif = ke depan, lutut negatif = menekuk, pergelangan positif = ujung kaki naik.
//
// Gaya lari dicampur dari tiga tabel lewat satu objek gaya { amp, power, jog, stride }:
//   jog 0..1   = PELAN: badan tegak, lutut rendah, tumit tidak sampai pantat
//   power 0..1 = NGEBUT ala anime: menukik, langkah lebar, tumit sampai pantat, lutut tinggi
//   stride     = jarak per langkah di dunia (m) = kecepatan / irama. Kalau diisi, kaki tumpu
//                dikunci ke aspal: sapuannya saat menapak sama dengan jarak yang ditempuh badan.
const LEG = [
  // u     paha   lutut  pergelangan
  [0.0, 0.12, -0.42, 0.18], // menapak tepat di bawah badan
  [0.1, -0.45, -0.12, -0.6], // dorong: kaki lurus ke belakang, ujung kaki menjejak
  [0.22, -0.6, -1.35, -0.55], // lepas tanah, tumit mulai terangkat
  [0.37, -0.05, -2.2, -0.2], // tendang tumit ke pantat
  [0.52, 0.85, -2.0, 0.05], // paha diayun ke depan
  [0.66, 1.35, -1.3, 0.2], // lutut tinggi
  [0.79, 1.05, -0.45, 0.2], // kaki menjulur
  [0.9, 0.55, -0.32, 0.12], // turun menjemput tanah
];

// Gaya "habis-habisan" ala anime (mekanika sisi depan sprinter, dilebihkan), dengan acuan
// lari puncak kecepatan Umamusume:
// - dorong: kaki belakang lurus sampai ujung jari dan tetap terjulur selama hampir separuh
//   fase melayang, segaris dengan badan yang menukik (garis aksi dari telapak sampai kepala)
// - lalu tumit dilipat cepat ke pantat dan paha diayun ke depan dalam keadaan terlipat
// - lutut setinggi pinggul, betis menggantung tegak di bawah lutut, ujung kaki terangkat
// - kaki tidak dijulurkan jauh ke depan: betis turun menjemput aspal tepat di bawah badan
const ANIME = [
  [0.0, 0.2, -0.42, 0.28], // menapak di bawah badan, lutut cukup kaku (pinggul tinggi)
  [0.1, -0.66, -0.08, -0.58], // dorong: kaki lurus ke belakang, ujung kaki menjejak
  [0.2, -0.92, -0.3, -0.45], // baru lepas: masih terjulur, segaris badan
  [0.29, -0.7, -1.1, -0.36], // tetap terjulur di udara, lalu tumit mulai dilipat
  [0.4, 0.1, -2.45, -0.12], // tumit di pantat, paha di bawah pinggul
  [0.52, 0.95, -2.3, 0.08], // paha maju dalam keadaan terlipat
  [0.64, 1.62, -1.72, 0.32], // lutut tinggi, betis tegak, ujung kaki naik
  [0.76, 1.3, -1.12, 0.32], // betis mulai terbuka
  [0.88, 0.66, -0.52, 0.22], // kaki ditarik turun-mundur menjemput aspal
];

// Pelan: lari santai. Lutut tidak terangkat tinggi, tumit hanya sampai setengah betis,
// kaki mendarat dengan lutut sedikit lurus.
const JOG = [
  [0.0, 0.1, -0.3, 0.14],
  [0.1, -0.36, -0.16, -0.45],
  [0.22, -0.46, -0.95, -0.42],
  [0.37, -0.08, -1.55, -0.18],
  [0.52, 0.5, -1.45, 0.02],
  [0.66, 0.82, -0.95, 0.15],
  [0.79, 0.66, -0.36, 0.16],
  [0.9, 0.36, -0.22, 0.1],
];

// Catmull-Rom melingkar pada tabel kunci yang jaraknya tidak sama.
function sample(LEG, u, col) {
  const n = LEG.length;
  u -= Math.floor(u);
  let i = n - 1;
  while (LEG[i][0] > u) i--;
  const at = (k) => LEG[(k + n) % n][col];
  const t0 = (k) => LEG[(k + n) % n][0] + Math.floor(k / n);
  const h = t0(i + 1) - t0(i);
  const x = (u - t0(i)) / h;
  const m1 = ((at(i + 1) - at(i - 1)) / (t0(i + 1) - t0(i - 1))) * h;
  const m2 = ((at(i + 2) - at(i)) / (t0(i + 2) - t0(i))) * h;
  const x2 = x * x;
  const x3 = x2 * x;
  return (2 * x3 - 3 * x2 + 1) * at(i) + (x3 - 2 * x2 + x) * m1 + (-2 * x3 + 3 * x2) * at(i + 1) + (x3 - x2) * m2;
}

// Sudut kaki dari tabel saja (tanpa penguncian kaki tumpu).
export function legAngles(u, amp = 1, power = 0, jog = 0) {
  // amp kecil (jogging): ayunan mengecil mendekati posisi berdiri
  const get = (col, rest) => {
    let v = sample(LEG, u, col);
    if (jog > 0) v += (sample(JOG, u, col) - v) * jog;
    if (power > 0) v += (sample(ANIME, u, col) - v) * power;
    return rest + (v - rest) * amp;
  };
  return { hip: get(1, 0.1), knee: get(2, -0.25), ankle: get(3, 0) };
}

// Ukuran rangka (src2/character2.js): soket pinggul 7 cm di bawah pelvis, paha, betis,
// lalu titik bawah telapak [maju, turun] diukur dari pergelangan.
export const HIP_DROP = 0.07;
const THIGH = 0.43;
const SHIN = 0.42;
const SOLE = [[0.165, 0.067], [0.06, 0.07], [-0.055, 0.07]];

// Tinggi titik terendah kaki, relatif terhadap pelvis (negatif = di bawah).
export function footHeight(hip, knee, ankle) {
  const shin = hip + knee;
  const foot = shin + ankle;
  let low = Infinity;
  for (const [f, d] of SOLE) low = Math.min(low, f * Math.sin(foot) - d * Math.cos(foot));
  return -HIP_DROP - THIGH * Math.cos(hip) - SHIN * Math.cos(shin) + low;
}

// Jarak pergelangan ke aspal kalau telapak menyentuh aspal dengan sudut telapak `foot`
// (0 = datar, negatif = jinjit / ujung kaki di bawah).
export function soleDrop(foot) {
  let low = Infinity;
  for (const [f, d] of SOLE) low = Math.min(low, f * Math.sin(foot) - d * Math.cos(foot));
  return -low;
}

// Posisi pergelangan relatif soket pinggul: x maju, y turun.
export function ankleOffset(hip, knee) {
  return { x: THIGH * Math.sin(hip) + SHIN * Math.sin(hip + knee), y: THIGH * Math.cos(hip) + SHIN * Math.cos(hip + knee) };
}

// IK dua tulang di bidang samping: sudut paha & lutut supaya pergelangan tepat di (x, y).
// Lutut selalu menekuk ke arah yang benar (negatif).
// Kalau titik terlalu jauh, posisi maju-mundur dipertahankan (kaki tetap terkunci) dan
// pergelangan naik mendekati pinggul; pelvisHeight lalu menurunkan pinggul supaya tetap menapak.
// Kaki tidak pernah lurus penuh (lutut tidak patah ke posisi lurus).
const REACH = (THIGH + SHIN) * 0.975;
export function solveLeg(x, y) {
  x = Math.max(-REACH * 0.95, Math.min(REACH * 0.95, x));
  let d = Math.hypot(x, y);
  if (d > REACH) {
    y = Math.sqrt(REACH * REACH - x * x);
    d = REACH;
  }
  const cosA = (THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d);
  const cosK = (THIGH * THIGH + SHIN * SHIN - d * d) / (2 * THIGH * SHIN);
  const a = Math.acos(Math.max(-1, Math.min(1, cosA)));
  const k = Math.acos(Math.max(-1, Math.min(1, cosK)));
  return { hip: Math.atan2(x, y) + a, knee: -(Math.PI - k) };
}

export const STANCE = 0.1; // kaki menapak dari -STANCE sampai +STANCE (fase satu kaki)
// Ngebut: tapakan lebih singkat (lebih lama melayang). Sapuan kaki tumpu = stride x 4 x tapakan,
// jadi tapakan singkat juga berarti kaki tidak terseret jauh ke belakang lalu pinggul anjlok.
export const stanceOf = (style = {}) => STANCE * (1 - 0.3 * (style.power || 0));
const BLEND = 0.18; // koreksi kunci kaki memudar selama ini (fase) setelah lepas / sebelum menapak
const FLIGHT_LIFT = 0.075; // tinggi lompatan di antara dua tapakan (m) pada kecepatan penuh

const smooth01 = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

// Sudut kaki dengan kaki tumpu terkunci ke aspal (kalau style.stride diisi).
// Selama menapak, pergelangan bergerak ke belakang sejauh stride x 4 x STANCE (lama menapak
// dalam satuan langkah), simetris di sekitar titik tengah sapuan tabel. Di luar tapakan koreksinya
// memudar halus, jadi saat melayang kaki kembali ke bentuk tabel tanpa patah.
export function legPose(u, style = {}) {
  const { amp = 1, power = 0, jog = 0, stride = null } = style;
  const base = legAngles(u, amp, power, jog);
  if (stride == null) return base;
  const S = stanceOf(style);
  let w = u - Math.floor(u);
  if (w >= 0.5) w -= 1; // -0.5..0.5, 0 = tengah tapakan
  const aw = Math.abs(w);
  if (aw >= S + BLEND) return base;
  const a = legAngles(-S, amp, power, jog);
  const b = legAngles(S, amp, power, jog);
  const xa = ankleOffset(a.hip, a.knee).x;
  const xb = ankleOffset(b.hip, b.knee).x;
  const mid = (xa + xb) / 2;
  const half = (stride * 4 * S) / 2;
  let c;
  if (aw <= S) {
    const p = ankleOffset(base.hip, base.knee);
    c = mid - (w / S) * half - p.x;
  } else {
    const edge = w < 0 ? mid + half - xa : mid - half - xb;
    c = edge * (1 - smooth01((aw - S) / BLEND));
  }
  if (Math.abs(c) < 1e-6) return base;
  const p = ankleOffset(base.hip, base.knee);
  const s = solveLeg(p.x + c, p.y);
  const foot = base.hip + base.knee + base.ankle; // arah telapak tetap seperti tabel
  return { hip: s.hip, knee: s.knee, ankle: foot - s.hip - s.knee };
}

// Tinggi pelvis yang membuat kaki terendah tepat menyentuh aspal (phase = fase seluruh tubuh).
function touching(phase, style) {
  const L = legPose(phase + 0.5, style);
  const R = legPose(phase, style);
  return -Math.min(footHeight(L.hip, L.knee, L.ankle), footHeight(R.hip, R.knee, R.ankle));
}

// Tinggi pelvis dari aspal. Saat menapak mengikuti kaki tumpu; saat melayang berupa lengkungan
// dari lepas-tanah ke pendaratan berikutnya (bukan mengikuti kaki yang sedang di udara).
export function pelvisHeight(phase, style = {}) {
  const { amp = 1, power = 0, jog = 0 } = style;
  const S = stanceOf(style);
  const m = (((phase % 0.5) + 0.5) % 0.5); // posisi dalam satu langkah
  if (m <= S || m >= 0.5 - S) return touching(phase, style);
  const t = (m - S) / (0.5 - 2 * S);
  const a = touching(phase - m + S, style);
  const b = touching(phase - m + 0.5 - S, style);
  const lift = FLIGHT_LIFT * (1 + 0.3 * power - 0.5 * jog) * amp;
  const arc = a + (b - a) * t + Math.sin(Math.PI * t) * lift;
  return Math.max(arc, touching(phase, style)); // jangan sampai kaki menembus aspal
}

const LEAD = 0.65; // batas kaki berayun tanpa ketukan baru (siklus; 0,5 = tepat satu langkah)

// Fase tampilan. Simulasi memajukan fase setengah siklus tiap ketukan; di antara ketukan kaki
// tetap berayun mengikuti irama terakhir, jadi tidak patah-patah. Kalau irama rata, kaki
// menapak tepat saat jempol menyentuh layar. Ketukan terlambat: kaki melewati tapakan sedikit
// lalu menunggu. Fase tidak pernah mundur.
export function displayPhase(prev, { phase, rate, since }, dt) {
  const speed = rate / 2;
  const target = phase + Math.min(LEAD, Math.max(0, since) * speed);
  let next = prev;
  if (target > prev) {
    const fed = Math.min(target, prev + speed * dt); // ikut irama
    next = fed + (target - fed) * (1 - Math.exp(-dt * 14)); // kejar sisanya dengan halus
  }
  return Math.max(next, phase - 1.2);
}

// Lengan. v: -1 = paling belakang, 1 = paling depan. lean: kemiringan badan ke depan (rad).
// Sudut bahu dihitung terhadap arah tegak (bukan terhadap badan), jadi badan yang menukik
// tidak menggeser ayunan: tangan depan tetap setinggi dagu, tidak pernah lewat ke belakang kepala.
// jog: lari pelan, ayunan pendek dan siku lebih menekuk (rileks).
// power (ngebut): ayunan besar ala anime. Kepalan depan naik sampai dagu di depan wajah,
// tangan belakang terlempar jauh lewat pinggul; lengan "tertahan" sebentar di ujung ayunan
// lalu melecut melewati tengah (kurva v dibentuk, tetap mulus di tengah).
// Ngebut ala Umamusume: lengan belakang hampir lurus dan terlempar sampai setinggi punggung
// (makin menukik badannya, makin tinggi, tapi terhadap badan tetap ±60°: batas bahu manusia).
// ve: nilai v untuk siku, sedikit tertinggal dari bahu (lengan bawah ikut terseret lalu melecut).
export function armSwing(v, { amp = 1, power = 0, lean = 0, jog = 0, ve = v } = {}) {
  const front = 0.7 + 0.4 * power - 0.25 * jog;
  const back = -1.0 - 0.42 * power + 0.4 * jog - 0.9 * power * Math.max(0, lean - 0.3); // tangan belakang lewat pinggul, bukan berhenti di samping
  const k = 0.6 * power;
  v = (v * (1 + k)) / (1 + k * Math.abs(v));
  const world = (front + back) / 2 + ((front - back) / 2) * v;
  const b = Math.max(0, -ve);
  return {
    shoulder: world * amp + lean,
    // ke depan siku menutup, ke belakang membuka; siku tetap menekuk (tidak jadi sayap lurus)
    elbow: 1.45 + 0.2 * jog + ((0.3 - 0.15 * jog) * ve - 0.2 * power * Math.max(0, ve) - 0.62 * power * b * Math.sqrt(b)) * amp,
    out: 0.17 + 0.1 * power - 0.03 * jog, // renggang dari badan: siku terlihat dari belakang
  };
}
