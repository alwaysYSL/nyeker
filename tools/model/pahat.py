# "Pahatan" tubuh pelari: bentuk anatomi sebagai signed distance field (SDF) per tulang.
# Medan ini TIDAK dijadikan mesh dengan marching cubes. Ia dipakai sebagai patung acuan:
# jala quad di pelari_quad.py ditembakkan/diproyeksikan ke permukaannya (alur retopologi).
# Koordinat: Three.js (y ke atas, depan = -z, kanan karakter = +x).
import math

import numpy as np
from scipy.interpolate import PchipInterpolator

THIGH, SHIN, UPPER, FORE = 0.43, 0.42, 0.29, 0.26
HIP_Y = THIGH + SHIN + 0.08
ARM_OUT, LEG_OUT = 0.5, 0.1  # pose ikat (rad), sama dengan BIND di src2/model3d.js
SOLE = 0.07  # telapak 7 cm di bawah pergelangan (game/gait.js)


def joints(B):
    """nama -> (induk, posisi lokal, rotasi ikat z) dan matriks dunia (R, t) pose ikat."""
    J = {"pelvis": (None, (0, HIP_Y, 0), 0), "spine": ("pelvis", (0, 0.04, 0), 0), "chest": ("spine", (0, 0.2, 0), 0),
         "neck": ("chest", (0, 0.4, 0), 0), "head": ("neck", (0, 0.09, 0), 0)}
    for side, s in (("L", -1), ("R", 1)):
        J["shoulder" + side] = ("chest", (s * 0.215 * B, 0.22, 0), s * ARM_OUT)
        J["elbow" + side] = ("shoulder" + side, (0, -UPPER, 0), 0)
        J["hand" + side] = ("elbow" + side, (0, -FORE - 0.01, 0), 0)
        J["hip" + side] = ("pelvis", (s * 0.09 * B, -0.07, 0), s * LEG_OUT)
        J["knee" + side] = ("hip" + side, (0, -THIGH, 0), 0)
        J["ankle" + side] = ("knee" + side, (0, -SHIN, 0), 0)
    W = {}
    for n, (p, pos, rz) in J.items():
        c, s_ = math.cos(rz), math.sin(rz)
        R = np.array([[c, -s_, 0], [s_, c, 0], [0, 0, 1]])
        if p is None:
            W[n] = (R, np.array(pos, float))
        else:
            PR, Pt = W[p]
            W[n] = (PR @ R, Pt + PR @ np.array(pos, float))
    return J, W


def sd_round_cone(P, a, b, r1, r2):
    ba = b - a
    l2 = ba @ ba
    rr = r1 - r2
    a2 = l2 - rr * rr
    il2 = 1.0 / l2
    pa = P - a
    y = pa @ ba
    z = y - l2
    xv = pa * l2 - np.outer(y, ba)
    x2 = np.einsum("ij,ij->i", xv, xv)
    y2 = y * y * l2
    z2 = z * z * l2
    k = np.sign(rr) * rr * rr * x2
    d3 = (np.sqrt(np.maximum(x2 * a2 * il2, 0)) + y * rr) * il2 - r1
    d1 = np.sqrt(x2 + z2) * il2 - r2
    d2 = np.sqrt(x2 + y2) * il2 - r1
    return np.where(np.sign(z) * a2 * z2 > k, d1, np.where(np.sign(y) * a2 * y2 < k, d2, d3))


def sd_ellipsoid(Q, r):
    r = np.asarray(r, float)
    k0 = np.linalg.norm(Q / r, axis=1)
    k1 = np.linalg.norm(Q / (r * r), axis=1)
    return k0 * (k0 - 1.0) / np.maximum(k1, 1e-9)


def smin(a, b, k):
    if k <= 0:
        return np.minimum(a, b)
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


def rot_x(t):
    c, s = math.cos(t), math.sin(t)
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])


def rot_z(t):
    c, s = math.cos(t), math.sin(t)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])


class Loft:
    """Badan sebagai satu permukaan: penampang superelips (lebar rx, tebal rz, pusat z zc, pangkat n)
    yang berubah halus sepanjang y dunia (PCHIP). Ujung atas/bawah dipotong datar."""

    def __init__(self, ys, rx, rz, zc, n=2.0):
        self.y0, self.y1, self.n = ys[0], ys[-1], n
        self.fx, self.fz, self.fc = PchipInterpolator(ys, rx), PchipInterpolator(ys, rz), PchipInterpolator(ys, zc)

    def __call__(self, P):
        y = np.clip(P[:, 1], self.y0, self.y1)
        a, b, c, n = self.fx(y), self.fz(y), self.fc(y), self.n
        u, w = np.abs(P[:, 0]) / a, np.abs(P[:, 2] - c) / b
        k0 = np.maximum((u ** n + w ** n) ** (1 / n), 1e-6)
        g = k0 ** (1 - n) * np.hypot(u ** (n - 1) / a, w ** (n - 1) / b)
        dxz = np.maximum((k0 - 1) / np.maximum(g, 1e-6), -np.minimum(a, b))
        dy = np.maximum(self.y0 - P[:, 1], P[:, 1] - self.y1)
        return np.minimum(np.maximum(dxz, dy), 0) + np.hypot(np.maximum(dxz, 0), np.maximum(dy, 0))


class Prim:
    """Satu bentuk di ruang lokal sebuah tulang. kind: cone | ell | loft.
    k: kelembutan lebur dengan bentuk sebelumnya; sub: dikurangkan (cekungan);
    clip: daftar (n, c, kc) di ruang lokal tulang, bentuk dipotong halus di sisi n.q > c."""

    def __init__(self, bone, kind, *args, k=0.02, clip=(), rot=None, grow=0.0, sub=False):
        self.bone, self.kind, self.args, self.k = bone, kind, args, k
        self.clip, self.rot, self.grow, self.sub = clip, rot, grow, sub

    def eval(self, W, P):
        R, t = W[self.bone]
        if self.kind == "cone":
            a, r1, b, r2 = self.args
            d = sd_round_cone(P, t + R @ np.array(a, float), t + R @ np.array(b, float), r1, r2)
        elif self.kind == "loft":
            d = self.args[0](P)
        else:
            Rl = R @ self.rot if self.rot is not None else R
            d = sd_ellipsoid((P - (t + R @ np.array(self.args[0], float))) @ Rl, self.args[1])
        d = d - self.grow
        for n, c, kc in self.clip:
            d = smax(d, ((P - t) @ R) @ np.array(n, float) - c, kc)
        return d

    def grown(self, g, **kw):
        p = Prim(self.bone, self.kind, *self.args, k=self.k, clip=self.clip, rot=self.rot, grow=self.grow + g, sub=self.sub)
        for a, v in kw.items():
            setattr(p, a, v)
        return p


class Medan:
    """Kumpulan kelompok Prim. Tiap kelompok dilebur di dalam (k per Prim), lalu antar-kelompok (k per kelompok)."""

    def __init__(self, W, grup, k_gabung):
        self.W, self.grup, self.k = W, grup, k_gabung

    def satu(self, g, P):
        F = np.full(len(P), 1.0)
        for p in self.grup[g]:
            d = p.eval(self.W, P)
            F = smax(F, -d, p.k) if p.sub else smin(F, d, p.k)
        return F

    def __call__(self, P, names=None):
        out = None
        for g in names or self.grup:
            d = self.satu(g, P)
            out = d if out is None else smin(out, d, self.k.get(g, 0.02))
        return out

    def grad(self, P, names=None, h=4e-4):
        G = np.zeros_like(P)
        for i in range(3):
            e = np.zeros(3)
            e[i] = h
            G[:, i] = (self(P + e, names) - self(P - e, names)) / (2 * h)
        return G

    def normal(self, P, names=None):
        G = self.grad(P, names)
        return G / np.maximum(np.linalg.norm(G, axis=1, keepdims=True), 1e-9)

    def proyeksi(self, P, names=None, it=3):
        P = P.copy()
        for _ in range(it):
            d = self(P, names)
            G = self.grad(P, names)
            P -= (d / np.maximum((G * G).sum(1), 0.25))[:, None] * G
        return P


def tembak(f, O, D, tmax, n=48, it=16):
    """Sinar dari O (di dalam bentuk) ke arah D: jarak t pertama saat keluar dari permukaan f = 0."""
    O, D = np.atleast_2d(O), np.atleast_2d(D)
    N = len(O)
    dt = tmax / n
    lo, hi, found = np.zeros(N), np.full(N, tmax), np.zeros(N, bool)
    prev = f(O)
    for i in range(1, n + 1):
        cur = f(O + D * (i * dt))
        hit = (~found) & (prev < 0) & (cur >= 0)
        lo[hit], hi[hit] = (i - 1) * dt, i * dt
        found |= hit
        prev = cur
    if not found.all():
        raise RuntimeError(f"sinar tidak keluar dari bentuk: {np.nonzero(~found)[0][:8]} dari {N}")
    for _ in range(it):
        mid = 0.5 * (lo + hi)
        inside = f(O + D * mid[:, None]) < 0
        lo, hi = np.where(inside, mid, lo), np.where(inside, hi, mid)
    return O + D * (0.5 * (lo + hi))[:, None]


# ---------------------------------------------------------------- anatomi
K_GABUNG = {"torso": 0.0, "kepala": 0.025, "lenganL": 0.04, "lenganR": 0.04, "kakiL": 0.028, "kakiR": 0.028,
            "telapakL": 0.018, "telapakR": 0.018}
LOFT_Y = [0.84, 0.90, 0.96, 1.02, 1.08, 1.14, 1.20, 1.26, 1.32, 1.38, 1.43, 1.47, 1.50]
LOFT_RX = [0.128, 0.150, 0.146, 0.134, 0.128, 0.132, 0.143, 0.156, 0.167, 0.170, 0.150, 0.105, 0.062]
LOFT_RZ = [0.096, 0.106, 0.102, 0.094, 0.090, 0.093, 0.099, 0.106, 0.112, 0.112, 0.098, 0.076, 0.056]
LOFT_ZC = [0.002, 0.000, -0.004, -0.008, -0.008, -0.004, 0.002, 0.008, 0.012, 0.014, 0.014, 0.014, 0.012]


def tubuh(O):
    """Kelompok -> daftar Prim untuk tubuh telanjang (tanpa jari; jari dibuat sebagai loft di jala)."""
    B, M = O["build"], O.get("otot", 1.0)
    G = {}
    T = G["torso"] = []
    T += [Prim("pelvis", "loft", Loft(LOFT_Y, [r * B for r in LOFT_RX], [r * B for r in LOFT_RZ], [z * B for z in LOFT_ZC], 2.25), k=0)]
    T += [Prim("pelvis", "ell", (0, -0.04, 0.0), (0.15 * B, 0.115, 0.108 * B), k=0.03)]
    for s in (-1, 1):
        T += [Prim("pelvis", "ell", (s * 0.068 * B, -0.07, 0.046), (0.078 * B, 0.09, 0.072 * B), k=0.03),  # bokong
              Prim("chest", "ell", (s * 0.08 * B, 0.165, -0.064 * B), (0.088 * B, 0.058, 0.04 * B * M), k=0.045),  # dada
              Prim("chest", "ell", (s * 0.118 * B, 0.075, 0.022), (0.046 * B * M, 0.11, 0.065 * B), k=0.05),  # lat
              Prim("chest", "ell", (s * 0.085 * B, 0.17, 0.082 * B), (0.062 * B, 0.075, 0.032 * B), k=0.04),  # belikat
              Prim("chest", "cone", (s * 0.04, 0.325, 0.022), 0.05 * B, (s * 0.175 * B, 0.215, 0.012), 0.04 * B, k=0.045)]  # trapezius
    T += [Prim("chest", "cone", (-0.185 * B, 0.205, 0.006), 0.052 * B, (0.185 * B, 0.205, 0.006), 0.052 * B, k=0.04)]  # garis bahu
    T += [Prim("chest", "cone", (0, 0.2, 0.15 * B), 0.016, (0, -0.2, 0.118 * B), 0.014, k=0.03, sub=True)]  # alur tulang belakang
    H = G["kepala"] = []
    H += [Prim("neck", "cone", (0, -0.13, 0.02), 0.06 * B, (0, 0.09, 0.008), 0.052 * B, k=0.03),
          Prim("head", "ell", (0, 0.05, 0.016), (0.097, 0.108, 0.108), k=0.025),  # tengkorak
          Prim("head", "ell", (0, -0.012, -0.022), (0.078, 0.08, 0.08), k=0.035),  # wajah
          Prim("head", "ell", (0, -0.074, -0.05), (0.03, 0.028, 0.03), k=0.035)]  # dagu
    for s in (-1, 1):
        H += [Prim("head", "ell", (s * 0.048, -0.045, -0.005), (0.028, 0.036, 0.04), k=0.03),  # sudut rahang
              Prim("head", "ell", (s * 0.042, -0.03, -0.066), (0.03, 0.03, 0.026), k=0.03),  # pipi
              Prim("neck", "cone", (s * 0.05, 0.075, 0.03), 0.014, (s * 0.018, -0.09, -0.03), 0.013, k=0.02)]  # otot leher
    # hidung: batang tipis dari antara mata, membesar ke ujung yang membulat; menonjol sedikit di profil samping
    H += [Prim("head", "cone", (0, 0.022, -0.095), 0.009, (0, -0.008, -0.113), 0.013, k=0.02)]
    for side, s in (("L", -1), ("R", 1)):
        sh, el, ha = "shoulder" + side, "elbow" + side, "hand" + side
        A = G["lengan" + side] = []
        A += [Prim(sh, "ell", (s * 0.004, -0.03, 0.0), (0.063 * B * M, 0.085, 0.061 * B), k=0.04),  # deltoid
              Prim(sh, "cone", (s * 0.012, -0.05, 0), 0.05 * B, (s * 0.008, -0.155, 0), 0.036 * B, k=0.03),
              Prim(sh, "cone", (0, -0.03, 0), 0.045 * B, (0, -0.28, 0), 0.035 * B, k=0.03),
              Prim(sh, "ell", (-s * 0.004, -0.17, -0.02), (0.039 * B, 0.09, 0.04 * B * M), k=0.03),  # biseps
              Prim(sh, "ell", (s * 0.004, -0.13, 0.023), (0.04 * B, 0.1, 0.04 * B * M), k=0.03),  # triseps
              Prim(el, "ell", (0, 0.0, 0.004), (0.036 * B, 0.04, 0.036 * B), k=0.03),
              Prim(el, "ell", (0, 0.006, 0.027), (0.016, 0.022, 0.014), k=0.015),  # ujung siku
              Prim(el, "cone", (0, 0, 0), 0.035 * B, (0, -0.25, 0), 0.0225 * B, k=0.03),
              Prim(el, "ell", (s * 0.011, -0.075, -0.008), (0.033 * B * M, 0.085, 0.035 * B), k=0.03),  # brakioradialis
              Prim(el, "ell", (-s * 0.011, -0.085, 0.006), (0.031 * B * M, 0.09, 0.035 * B), k=0.03),  # fleksor
              Prim(el, "ell", (0, -0.258, 0), (0.021 * B, 0.03, 0.028 * B), k=0.02),  # pergelangan pipih
              Prim(ha, "ell", (s * 0.004, -0.046, 0.0), (0.0225, 0.05, 0.04), k=0.02),  # punggung tangan
              Prim(ha, "ell", (-s * 0.012, -0.034, -0.024), (0.017, 0.03, 0.02), k=0.015)]  # pangkal ibu jari
        hp, kn, an = "hip" + side, "knee" + side, "ankle" + side
        Lg = G["kaki" + side] = []
        Lg += [Prim(hp, "cone", (0, 0.0, 0), 0.086 * B, (0, -0.41, 0), 0.049 * B, k=0.03),
               Prim(hp, "ell", (s * 0.004, -0.185, -0.027), (0.068 * B, 0.165, 0.064 * B * M), k=0.04),  # paha depan
               Prim(hp, "ell", (s * 0.022, -0.2, -0.004), (0.054 * B * M, 0.155, 0.06 * B), k=0.04),  # paha luar
               Prim(hp, "ell", (-s * 0.022, -0.1, 0.002), (0.056 * B, 0.115, 0.068 * B), k=0.04),  # paha dalam
               Prim(hp, "ell", (0, -0.2, 0.027), (0.062 * B, 0.155, 0.06 * B * M), k=0.04),  # paha belakang
               Prim(hp, "ell", (-s * 0.02, -0.355, -0.016), (0.03 * B, 0.055, 0.032 * B), k=0.03),  # vastus medialis
               Prim(kn, "ell", (0, 0.0, 0.0), (0.047 * B, 0.052, 0.047 * B), k=0.03),
               Prim(kn, "ell", (0, 0.002, -0.036), (0.027, 0.032, 0.02), k=0.022),  # tempurung lutut
               Prim(kn, "cone", (0, 0, 0.002), 0.046 * B, (0, -0.39, 0.004), 0.029 * B, k=0.03),
               Prim(kn, "ell", (-s * 0.015, -0.125, 0.03), (0.04 * B, 0.105, 0.046 * B * M), k=0.035),  # betis dalam
               Prim(kn, "ell", (s * 0.014, -0.108, 0.028), (0.036 * B, 0.092, 0.043 * B * M), k=0.035),  # betis luar
               Prim(kn, "ell", (s * 0.012, -0.13, -0.012), (0.03 * B, 0.115, 0.03 * B), k=0.03),  # otot tulang kering
               Prim(kn, "cone", (0, -0.23, 0.02), 0.027 * B, (0, -0.4, 0.02), 0.017, k=0.03),  # tendon Achilles
               Prim(an, "ell", (0, 0.0, 0.004), (0.03, 0.04, 0.034), k=0.02),
               Prim(an, "ell", (-s * 0.027, 0.006, 0.0), (0.013, 0.018, 0.015), k=0.012),  # mata kaki dalam
               Prim(an, "ell", (s * 0.026, -0.006, 0.006), (0.013, 0.018, 0.015), k=0.012)]  # mata kaki luar
        sole = [((0, -1, 0), SOLE, 0.006)]
        G["telapak" + side] = [
            Prim(an, "ell", (0, -0.038, 0.03), (0.032, 0.04, 0.04), k=0.02, clip=sole),  # tumit
            Prim(an, "ell", (0, -0.036, -0.04), (0.038, 0.038, 0.085), k=0.02, clip=sole),  # punggung kaki
            Prim(an, "cone", (0, -0.012, -0.012), 0.03, (-s * 0.006, -0.05, -0.115), 0.018, k=0.02, clip=sole),
            Prim(an, "ell", (s * 0.018, -0.056, -0.055), (0.024, 0.02, 0.075), k=0.02, clip=sole),  # tepi luar
            Prim(an, "ell", (-s * 0.003, -0.054, -0.108), (0.046, 0.022, 0.036), k=0.02, clip=sole)]  # bantalan depan
    return G


def medan_tubuh(O, W):
    return Medan(W, tubuh(O), K_GABUNG)


def medan_pakaian(O, W, G):
    """Medan kain: tubuh yang digemukkan + bentuk jatuh kain (lebih longgar di pinggang, pipa celana)."""
    B = O["build"]
    M = {}
    torso = [p for p in G["torso"] if not p.sub]
    # jersey: tidak ikut mengecil di pinggang (kain menggantung dari dada/lat), sedikit mekar di ujung bawah
    ease = [0.044, 0.042, 0.04, 0.04, 0.038, 0.032, 0.023, 0.016, 0.013, 0.012, 0.012, 0.012, 0.012]
    if not O["sleeves"]:
        ease = [e * 0.85 for e in ease]
    g = 0.012 if O["sleeves"] else 0.008
    loft = Loft(LOFT_Y, [(r + e) * B for r, e in zip(LOFT_RX, ease)], [(r + e * 0.8) * B for r, e in zip(LOFT_RZ, ease)],
                [z * B for z in LOFT_ZC], 2.3)
    J = [Prim("pelvis", "loft", loft, k=0)] + [p.grown(g) for p in torso if p.bone == "chest"]
    grup = {"badan": J}
    k = {"badan": 0.0}
    if O["sleeves"]:
        for side, s in (("L", -1), ("R", 1)):
            sh = "shoulder" + side
            grup["lengan" + side] = [p.grown(0.013) for p in G["lengan" + side] if p.bone == sh] + [
                Prim(sh, "cone", (0, -0.04, 0), 0.062 * B, (0, -0.2, 0), 0.066 * B, k=0.03)]
            k["lengan" + side] = 0.035
    M["jersey"] = Medan(W, grup, k)
    # celana pendek lari: pinggul digemukkan, pipa longgar yang sedikit mekar; selangkangan turun
    C = [p.grown(0.014) for p in torso if p.bone == "pelvis"]
    kiri = [Prim("hipL", "cone", (0, 0.02, 0.0), 0.09 * B, (0, -0.26, 0.004), 0.106 * B, k=0.03)]
    kanan = [Prim("hipR", "cone", (0, 0.02, 0.0), 0.09 * B, (0, -0.26, 0.004), 0.106 * B, k=0.03)]
    M["celana"] = Medan(W, {"pinggul": C, "pipaL": kiri, "pipaR": kanan}, {"pinggul": 0, "pipaL": 0.03, "pipaR": 0.012})
    # rambut: tengkorak digemukkan
    M["rambut"] = Medan(W, {"k": [Prim("head", "ell", (0, 0.05, 0.012), (0.098, 0.109, 0.108), k=0, grow=O.get("tebal_rambut", 0.006))]}, {})
    return M


class Geser(Medan):
    """Medan F yang digemukkan g meter (kain tipis yang menempel di tubuh)."""

    def __init__(self, F, g):
        self.F, self.g = F, g

    def __call__(self, P, names=None):
        return self.F(P, names) - self.g


class Gabung(Medan):
    """Gabungan medan kain A dengan tubuh F (bagian `names`) yang digemukkan g: kain tidak pernah tenggelam di bawah kulit."""

    def __init__(self, A, F, g, names=None):
        self.A, self.F, self.g, self.names = A, F, g, names

    def __call__(self, P, names=None):
        return np.minimum(self.A(P), self.F(P, self.names) - self.g)
