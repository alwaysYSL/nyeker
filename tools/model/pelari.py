# Generator model 3D pelari (Kilat, Bongkeng) -> assets/model/<nama>.glb
#
# Bentuk tubuh disusun dari signed distance field (SDF): kapsul berujung beda ukuran dan elips per
# tulang, digabung halus (smooth union), lalu diubah jadi mesh dengan marching cubes dan
# disederhanakan di Blender. Baju, celana, rambut, dan ikat kepala adalah SDF yang sedikit lebih
# besar dari tubuh, jadi tepinya membentuk undakan kain yang jelas.
#
# Rig sama persis dengan src2/character2.js (posisi sendi, panjang tulang, titik telapak di
# game/gait.js), jadi animasi, IK kaki, dan pose yang sudah ada langsung bisa dipakai.
# Model dibentuk dalam pose ikat (bind pose) dengan lengan terbuka dan kaki sedikit melebar
# (BIND_ROT); di game rig diputar ke pose yang sama sebelum diikat (src2/model3d.js).
#
# Bobot kulit: tiap vertex ikut tulang yang bentuknya paling dekat, dan dicampur halus dengan
# tulang induk/anak di sekitar sendi. Jadi sendi menekuk tanpa bola penutup.
#
# Koordinat: sama dengan Three.js (y ke atas, depan = -z, kiri = -x). Blender: (x, -z, y).
#
# Jalankan dengan Python yang punya bpy (pip install bpy), numpy, scikit-image:
#   python tools/model/pelari.py kilat assets/model/kilat.glb [--blend file.blend]
import argparse
import math
import sys

import numpy as np
from scipy.interpolate import PchipInterpolator
from skimage.measure import marching_cubes

# ---------------------------------------------------------------- desain per karakter
OUTFIT = {
    "kilat": dict(build=1.0, sleeves=True, hair="spiky", band=True, wrist=True, chain=False,
                  colors=dict(kulit=0xb9784c, jersey=0xe8331f, lengan=0xe8331f, list=0x1d1220, celana=0x1e1e28,
                              rambut=0x17110e, ikat=0xffe600, rantai=0xf2c94c)),
    "bongkeng": dict(build=1.12, sleeves=False, hair="buzz", band=False, wrist=False, chain=True,
                     colors=dict(kulit=0x8f5c3a, jersey=0x17171d, lengan=0x17171d, list=0x17171d, celana=0x2b6ad6,
                                 rambut=0xe8c04a, ikat=0xffe600, rantai=0xf2c94c)),
}
MATERIALS = ["kulit", "wajah", "jersey", "lengan", "list", "celana", "rambut", "ikat", "rantai"]

# ---------------------------------------------------------------- rig (src2/character2.js)
THIGH, SHIN, UPPER, FORE = 0.43, 0.42, 0.29, 0.26
HIP_Y = THIGH + SHIN + 0.08
ARM_OUT, LEG_OUT = 0.5, 0.1  # pose ikat: lengan dan kaki menjauhi badan (rad)
# wajah: proyeksi datar dari depan, u = 0.5 + x / FACE_W, v = 0.5 + (y - FACE_Y) / FACE_H (lokal kepala)
FACE_W, FACE_H, FACE_Y = 0.2, 0.2, 0.0


def joints(B):
    # nama: (induk, posisi lokal, rotasi ikat z)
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
    for n, (p, pos, rz) in J.items():  # urutan dict: induk selalu lebih dulu
        c, s_ = math.cos(rz), math.sin(rz)
        R = np.array([[c, -s_, 0], [s_, c, 0], [0, 0, 1]])
        if p is None:
            W[n] = (R, np.array(pos, float))
        else:
            PR, Pt = W[p]
            W[n] = (PR @ R, Pt + PR @ np.array(pos, float))
    return J, W


# ---------------------------------------------------------------- primitif SDF (numpy)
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


def sd_torus(Q, R, r):
    q = np.stack([np.hypot(Q[:, 0], Q[:, 2]) - R, Q[:, 1]], 1)
    return np.linalg.norm(q, axis=1) - r


def sd_loft(P, ys, rx, rz, zc):
    """Badan sebagai satu permukaan: penampang elips (lebar rx, tebal rz, pusat z zc) yang berubah
    halus sepanjang y dunia (interpolasi PCHIP), ujung atas/bawah dipotong datar."""
    y = np.clip(P[:, 1], ys[0], ys[-1])
    ax = PchipInterpolator(ys, rx)(y)
    az = PchipInterpolator(ys, rz)(y)
    cz = PchipInterpolator(ys, zc)(y)
    q = np.stack([P[:, 0] / ax, (P[:, 2] - cz) / az], 1)
    k0 = np.linalg.norm(q, axis=1)
    k1 = np.linalg.norm(np.stack([P[:, 0] / (ax * ax), (P[:, 2] - cz) / (az * az)], 1), axis=1)
    dxz = k0 * (k0 - 1.0) / np.maximum(k1, 1e-9)
    dy = np.maximum(ys[0] - P[:, 1], P[:, 1] - ys[-1])
    return np.minimum(np.maximum(dxz, dy), 0) + np.hypot(np.maximum(dxz, 0), np.maximum(dy, 0))


def smin(a, b, k):
    if k <= 0:
        return np.minimum(a, b)
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def rot_x(t):
    c, s = math.cos(t), math.sin(t)
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])


class Prim:
    """Satu bentuk di ruang lokal sebuah tulang. kind: cone | ell | torus. clip: daftar (n, c) lokal,
    bentuk dipotong di sisi n.q > c."""

    def __init__(self, bone, kind, *args, k=0.02, clip=(), rot=None, grow=0.0, holes=()):
        self.bone, self.kind, self.args, self.k, self.clip, self.rot, self.grow = bone, kind, args, k, clip, rot, grow
        self.holes = holes  # elips (bone, pusat, radius) yang dilubangi dari bentuk ini

    def eval(self, W, P):
        R, t = W[self.bone]
        if self.kind == "cone":
            a, r1, b, r2 = self.args
            d = sd_round_cone(P, t + R @ np.array(a, float), t + R @ np.array(b, float), r1, r2)
        elif self.kind == "loft":  # profil di koordinat dunia (tulang badan tidak berotasi di pose ikat)
            d = sd_loft(P, *self.args)
        else:
            c = np.array(self.args[0], float)
            Rl = R @ self.rot if self.rot is not None else R
            Q = (P - (t + R @ c)) @ Rl
            d = sd_ellipsoid(Q, self.args[1]) if self.kind == "ell" else sd_torus(Q, *self.args[1])
        d = d - self.grow
        if self.clip:
            Q = (P - t) @ R
            for n, c in self.clip:
                d = np.maximum(d, Q @ np.array(n, float) - c)
        for hb, hc, hr in self.holes:
            HR, Ht = W[hb]
            d = np.maximum(d, -sd_ellipsoid((P - (Ht + HR @ np.array(hc, float))) @ HR, hr))
        return d

    def bbox(self, W, pad):
        R, t = W[self.bone]
        if self.kind == "cone":
            a, r1, b, r2 = self.args
            pts = np.array([t + R @ np.array(a, float), t + R @ np.array(b, float)])
            e = max(r1, r2)
        elif self.kind == "loft":
            ys, rx, rz, zc = self.args
            e = self.grow + pad
            lo_ = np.array([-max(rx), ys[0], min(zc) - max(rz)])
            hi_ = np.array([max(rx), ys[-1], max(zc) + max(rz)])
            return lo_ - e, hi_ + e
        else:
            pts = np.array([t + R @ np.array(self.args[0], float)])
            e = max(self.args[1]) if self.kind == "ell" else sum(self.args[1])
        e += self.grow + pad
        return pts.min(0) - e, pts.max(0) + e


def body_parts(O):
    """Mengembalikan dict kelompok -> daftar Prim. Kelompok tubuh dipakai juga untuk bobot."""
    B = O["build"]
    G = {"torso": [], "kepala": []}
    T, H = G["torso"], G["kepala"]
    # badan: satu permukaan loft dari pinggul sampai pangkal leher (perut, rusuk, dada menyambung
    # tanpa lekukan), dipotong per tulang supaya bobot kulit tetap mengikuti panggul/spine/dada.
    # Lalu panggul, bokong, dada, trapezius, dan garis bahu dilebur di atasnya.
    ys = [0.84, 0.90, 0.98, 1.06, 1.15, 1.24, 1.32, 1.39, 1.44, 1.48]
    rx = [0.125, 0.146, 0.142, 0.137, 0.147, 0.166, 0.178, 0.174, 0.130, 0.07]
    rz = [0.096, 0.108, 0.104, 0.101, 0.104, 0.111, 0.115, 0.108, 0.085, 0.055]
    zc = [0.0, 0.0, -0.004, -0.004, 0.002, 0.009, 0.012, 0.014, 0.014, 0.012]
    loft = (ys, [r * B for r in rx], [r * B for r in rz], [z * B for z in zc])
    cuts = {"pelvis": (None, 0.99), "spine": (0.99, 1.17), "chest": (1.17, None)}
    for bone, (y0, y1) in cuts.items():
        clip = []
        if y1 is not None:
            clip.append(((0, 1, 0), y1 - _world_y(bone)))
        if y0 is not None:
            clip.append(((0, -1, 0), -(y0 - _world_y(bone))))
        T += [Prim(bone, "loft", *loft, k=0, clip=clip)]
    T += [Prim("pelvis", "ell", (0, -0.035, 0), (0.146 * B, 0.115, 0.112 * B), k=0.03)]
    for s in (-1, 1):
        T += [Prim("pelvis", "ell", (s * 0.066 * B, -0.075, 0.042), (0.076 * B, 0.088, 0.07 * B), k=0.03)]
    for s in (-1, 1):
        T += [Prim("chest", "ell", (s * 0.078 * B, 0.18, -0.058 * B), (0.09 * B, 0.05, 0.04 * B), k=0.04),
              Prim("chest", "cone", (s * 0.04, 0.3, 0.02), 0.055 * B, (s * 0.175 * B, 0.225, 0.01), 0.05 * B, k=0.04)]
    T += [Prim("chest", "cone", (-0.19 * B, 0.212, 0.008), 0.058 * B, (0.19 * B, 0.212, 0.008), 0.058 * B, k=0.04)]
    # kepala: tengkorak, rahang runcing ala anime, dagu, hidung kecil, telinga, leher
    H += [Prim("neck", "cone", (0, -0.12, 0.012), 0.056 * B, (0, 0.1, 0.005), 0.048 * B, k=0.03),
          Prim("head", "ell", (0, 0.045, 0.01), (0.099, 0.112, 0.108), k=0.025),
          Prim("head", "ell", (0, -0.018, -0.012), (0.083, 0.075, 0.09), k=0.035),
          Prim("head", "ell", (0, -0.07, -0.052), (0.036, 0.03, 0.036), k=0.03),
          Prim("head", "ell", (0, -0.024, -0.103), (0.011, 0.018, 0.015), k=0.012, rot=rot_x(-0.35))]
    for s in (-1, 1):
        H += [Prim("head", "ell", (s * 0.097, 0.018, 0.014), (0.014, 0.031, 0.022), k=0.008)]
    for side, s in (("L", -1), ("R", 1)):
        A = []
        sh, el, ha = "shoulder" + side, "elbow" + side, "hand" + side
        # deltoid: tudung bahu yang menyambung dari garis bahu badan ke lengan atas
        A += [Prim(sh, "ell", (s * 0.002, -0.02, 0.0), (0.066 * B, 0.08, 0.062 * B), k=0.04),
              Prim(sh, "cone", (0, -0.03, 0), 0.05 * B, (0, -0.27, 0), 0.038 * B, k=0.03),
              Prim(sh, "ell", (0, -0.14, -0.018), (0.044 * B, 0.085, 0.045 * B), k=0.03),
              Prim(sh, "ell", (0, -0.13, 0.02), (0.043 * B, 0.09, 0.043 * B), k=0.03),
              Prim(el, "cone", (0, 0.0, 0.003), 0.039 * B, (0, -0.075, -0.004), 0.043 * B, k=0.03),
              Prim(el, "cone", (0, -0.075, -0.004), 0.043 * B, (0, -0.25, 0), 0.027 * B, k=0.03),
              # kepalan: telapak, gulungan jari di depan, ibu jari di sisi dalam
              Prim(ha, "ell", (0, -0.045, -0.004), (0.04, 0.05, 0.035), k=0.02),
              Prim(ha, "ell", (0, -0.072, -0.022), (0.041, 0.028, 0.03), k=0.015),
              Prim(ha, "cone", (-s * 0.022, -0.028, -0.03), 0.014, (-s * 0.026, -0.068, -0.044), 0.012, k=0.008)]
        G["lengan" + side] = A
        Lg = []
        hp, kn, an = "hip" + side, "knee" + side, "ankle" + side
        sole = [((0, -1, 0), 0.07)]  # telapak rata di 7 cm bawah pergelangan (SOLE di gait.js)
        Lg += [Prim(hp, "cone", (0, 0.0, 0), 0.088 * B, (0, -0.4, 0), 0.055 * B, k=0.03),
               Prim(hp, "ell", (s * 0.006, -0.17, -0.024), (0.074 * B, 0.15, 0.068 * B), k=0.04),
               Prim(hp, "ell", (0, -0.2, 0.024), (0.066 * B, 0.14, 0.064 * B), k=0.04),
               Prim(kn, "ell", (0, -0.005, -0.03), (0.037, 0.04, 0.03), k=0.02),
               Prim(kn, "cone", (0, 0, 0.004), 0.053 * B, (0, -0.38, 0), 0.033 * B, k=0.03),
               Prim(kn, "ell", (0, -0.12, 0.028), (0.054 * B, 0.11, 0.054 * B), k=0.035),
               Prim(an, "ell", (0, 0.0, 0.004), (0.034, 0.04, 0.036), k=0.02),
               Prim(an, "ell", (0, -0.042, -0.058), (0.045, 0.034, 0.112), k=0.025, clip=sole),
               Prim(an, "ell", (0, -0.042, 0.028), (0.036, 0.034, 0.038), k=0.02, clip=sole)]
        for k_ in range(5):
            r = 0.017 if k_ == 0 else 0.0125 - k_ * 0.0007
            Lg += [Prim(an, "ell", (s * (-0.03 + k_ * 0.0155), -0.054, -0.158 + abs(k_ - 0.6) * 0.006), (r, r * 0.9, r * 1.2), k=0.008, clip=sole)]
        G["kaki" + side] = Lg
    return G


def cloth_parts(O, G):
    """Pakaian & aksesori: kelompok -> (daftar Prim, smooth k antar-prim)."""
    B = O["build"]
    C = {}
    torso_shell = [p for p in G["torso"]]
    if O["sleeves"]:
        # jersey berlengan: badan diperbesar 1,2 cm, kerah di 1,51 m, ujung bawah menutupi pinggang celana
        C["jersey"] = [Prim(p.bone, p.kind, *p.args, k=p.k, rot=p.rot, grow=0.012,
                            clip=[((0, 1, 0), 1.51 - _world_y(p.bone)), ((0, -1, 0), -(0.91 - _world_y(p.bone)))]) for p in torso_shell]
        for side in "LR":
            sh = "shoulder" + side
            arm = [p for p in G["lengan" + side] if p.bone == sh]
            C["lengan"] = C.get("lengan", []) + [Prim(p.bone, p.kind, *p.args, k=p.k, rot=p.rot, grow=0.013, clip=[((0, -1, 0), 0.13)]) for p in arm]
            C["list"] = C.get("list", []) + [Prim(sh, "cone", (0, -0.112, 0), 0.062 * B, (0, -0.135, 0), 0.058 * B, k=0)]
        # untuk menentukan material: jersey badan saja; geometri: jersey + lengan baju dilebur halus,
        # jadi jahitan bahu tidak membentuk undakan
        C["_jersey_badan"] = list(C["jersey"])
        C["jersey"] = C["jersey"] + [Prim(p.bone, p.kind, *p.args, k=0.035, rot=p.rot, grow=p.grow, clip=p.clip) for p in C["lengan"]]
        C["list"] += [Prim("chest", "torus", (0, 0.32, 0.012), (0.066 * B, 0.012), k=0, rot=rot_x(-0.25))]
    else:
        # singlet: lubang lengan dan leher dipotong (bahu terlihat)
        # lubang lengan besar (bahu & ketiak terbuka, tali singlet tetap ada) dan leher bundar
        holes = [("chest", (s * 0.215 * B, 0.2, 0), (0.088 * B, 0.15, 0.14)) for s in (-1, 1)]
        holes += [("chest", (0, 0.34, -0.03), (0.07 * B, 0.075, 0.12))]
        C["jersey"] = [Prim(p.bone, p.kind, *p.args, k=p.k, rot=p.rot, grow=0.009, holes=holes,
                            clip=[((0, 1, 0), 1.49 - _world_y(p.bone)), ((0, -1, 0), -(0.91 - _world_y(p.bone)))]) for p in torso_shell]
    # celana pendek: pinggul dan bokong tubuh diperbesar, pipa kaki longgar yang sedikit mekar
    sh_ = [Prim(p.bone, p.kind, *p.args, k=p.k, rot=p.rot, grow=0.016, clip=[((0, 1, 0), 0.07)])
           for p in G["torso"] if p.bone == "pelvis"]
    for side in "LR":
        hp = "hip" + side
        thigh = [p for p in G["kaki" + side] if p.bone == hp]
        sh_ += [Prim(p.bone, p.kind, *p.args, k=p.k, rot=p.rot, grow=0.022, clip=[((0, -1, 0), 0.215)]) for p in thigh]
        sh_ += [Prim(hp, "cone", (0, 0.0, 0.0), 0.1 * B, (0, -0.215, 0.004), 0.098 * B, k=0.03, clip=[((0, -1, 0), 0.215)])]
    C["celana"] = sh_
    if O["hair"] == "spiky":
        # rambut jabrik ala anime: topi rambut pas di kepala (berakhir di atas ikat kepala),
        # lalu 9 jambul besar yang tersapu ke belakang-atas dan 3 poni di dahi
        c = np.array([0, 0.05, 0.016])
        hair = [Prim("head", "ell", tuple(c), (0.104, 0.116, 0.114), k=0.015,
                     clip=[((0, -0.97, 0.24), -0.114), ((0, -1, 0.3), 0.06)])]
        # (azimut dari belakang, elevasi, panjang, arah tambahan ke atas)
        tufts = [(0, 1.15, 0.13, 0.5), (-0.75, 0.95, 0.12, 0.45), (0.75, 0.95, 0.12, 0.45),
                 (-0.35, 0.55, 0.13, 0.3), (0.35, 0.55, 0.13, 0.3), (0, 0.3, 0.12, 0.15),
                 (-1.45, 0.6, 0.1, 0.35), (1.45, 0.6, 0.1, 0.35), (0, 0.85, 0.12, 0.4)]
        for az, el, L, up in tufts:
            u = np.array([math.sin(az) * math.cos(el), math.sin(el), math.cos(az) * math.cos(el)])
            base = c + u * np.array([0.08, 0.09, 0.09])
            d = u * 0.4 + np.array([math.sin(az) * 0.25, up, 0.85])
            d /= np.linalg.norm(d)
            hair += [Prim("head", "cone", tuple(base), 0.042, tuple(base + d * L), 0.004, k=0.014)]
        for x, dx, L in ((-0.05, -0.35, 0.06), (0.0, 0.05, 0.07), (0.048, 0.4, 0.06)):
            base = np.array([x, 0.125, -0.07])
            d = np.array([dx, -0.55, -0.65])
            d /= np.linalg.norm(d)
            hair += [Prim("head", "cone", tuple(base), 0.03, tuple(base + d * L), 0.004, k=0.012)]
        C["rambut"] = hair
    else:
        C["rambut"] = [Prim("head", "ell", (0, 0.047, 0.012), (0.106, 0.118, 0.115), k=0.02, clip=[((0, -1, -0.6), -0.04)])]
    if O["band"]:
        # ikat kepala tipis (±8 mm dari kulit kepala), melingkar di dahi tepat di atas alis
        C["ikat"] = [Prim("head", "ell", (0, 0.05, 0.016), (0.11, 0.123, 0.12), k=0,
                          clip=[((0, 0.97, -0.24), 0.1 + 0.012), ((0, -0.97, 0.24), -(0.1 - 0.012))]),
                     Prim("head", "ell", (0, 0.108, 0.128), (0.024, 0.017, 0.014), k=0.01)]
    if O["wrist"]:
        C["ikat"] = C.get("ikat", []) + [Prim("elbowL", "cone", (0, -0.2, 0), 0.036, (0, -0.24, 0), 0.034, k=0)]
    if O["chain"]:
        C["rantai"] = [Prim("chest", "torus", (0, 0.245, -0.05), (0.098 * B, 0.011), k=0, rot=rot_x(0.5))]
    return C


_WY = {}


def _world_y(bone):
    return _WY[bone]


# ---------------------------------------------------------------- medan & mesh
def build_field(groups, W, lo, hi, h, combine):
    nx, ny, nz = [int(math.ceil((hi[i] - lo[i]) / h)) + 1 for i in range(3)]
    xs, ys, zs = [lo[i] + np.arange(n) * h for i, n in enumerate((nx, ny, nz))]
    fields = {}
    for g, prims in groups.items():
        F = np.full((nx, ny, nz), 1.0, np.float32)
        for p in prims:
            a, b = p.bbox(W, 0.05)
            i0 = [max(0, int((a[i] - lo[i]) / h)) for i in range(3)]
            i1 = [min(n, int((b[i] - lo[i]) / h) + 2) for i, n in enumerate((nx, ny, nz))]
            if any(i1[i] <= i0[i] for i in range(3)):
                continue
            X, Y, Z = np.meshgrid(xs[i0[0]:i1[0]], ys[i0[1]:i1[1]], zs[i0[2]:i1[2]], indexing="ij")
            P = np.stack([X.ravel(), Y.ravel(), Z.ravel()], 1)
            d = p.eval(W, P).reshape(X.shape).astype(np.float32)
            sl = (slice(i0[0], i1[0]), slice(i0[1], i1[1]), slice(i0[2], i1[2]))
            F[sl] = smin(F[sl], d, p.k)
        fields[g] = F
    return fields, combine(fields)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("who")
    ap.add_argument("out")
    ap.add_argument("--blend")
    ap.add_argument("--voxel", type=float, default=0.004)
    ap.add_argument("--tris", type=int, default=14000)
    a = ap.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:])
    O = OUTFIT[a.who]
    Jdef, W = joints(O["build"])
    for n, (R, t) in W.items():
        _WY[n] = t[1]
    G = body_parts(O)
    C = cloth_parts(O, G)

    def combine_body(F):
        body = smin(F["torso"], F["kepala"], 0.02)
        for s in "LR":
            body = smin(body, F["lengan" + s], 0.04)  # bahu menyatu ke badan, tanpa lekukan
        body = smin(body, F["kaki" + "L"], 0.02)
        return smin(body, F["kaki" + "R"], 0.02)

    B = O["build"]
    lo = np.array([-0.62 * B, -0.1, -0.3])
    hi = np.array([0.62 * B, 1.95, 0.32])
    print("medan tubuh ...", flush=True)
    bodyF, body = build_field(G, W, lo, hi, a.voxel, combine_body)
    print("medan pakaian ...", flush=True)
    clothF, _ = build_field(C, W, lo, hi, a.voxel, lambda F: None)
    layers = {"kulit": body}
    layers.update(clothF)
    order = ["kulit"] + [m for m in MATERIALS if m in clothF]
    total = np.minimum.reduce([layers[m] for m in order])
    verts, faces, _, _ = marching_cubes(total, 0.0, spacing=(a.voxel,) * 3)
    verts += lo
    print("marching cubes:", len(verts), "vertex", len(faces), "segitiga", flush=True)

    def sample(F, P):
        # interpolasi trilinear medan di titik P (dunia)
        g = (P - lo) / a.voxel
        i = np.clip(np.floor(g).astype(int), 0, np.array(F.shape) - 2)
        f = g - i
        out = 0
        for dx in (0, 1):
            for dy in (0, 1):
                for dz in (0, 1):
                    w = (f[:, 0] if dx else 1 - f[:, 0]) * (f[:, 1] if dy else 1 - f[:, 1]) * (f[:, 2] if dz else 1 - f[:, 2])
                    out = out + w * F[i[:, 0] + dx, i[:, 1] + dy, i[:, 2] + dz]
        return out

    def classify(P):
        D = np.stack([sample(clothF.get("_" + m + "_badan", layers[m]), P) for m in order], 1)
        return np.array(order)[np.argmin(D, 1)]

    # ---------------------------------------------------------- Blender
    import bpy
    import bmesh

    bpy.ops.wm.read_factory_settings(use_empty=True)
    me = bpy.data.meshes.new(a.who)
    bl = np.stack([verts[:, 0], -verts[:, 2], verts[:, 1]], 1)
    me.from_pydata(bl.tolist(), [], faces.tolist())
    ob = bpy.data.objects.new(a.who.capitalize(), me)
    bpy.context.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    cols = O["colors"]
    for m in MATERIALS:
        mat = bpy.data.materials.new(m)
        c = cols.get(m, 0xffffff) if m != "wajah" else cols["kulit"]
        mat.diffuse_color = (((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255, 1)
        me.materials.append(mat)
    # material per segitiga (resolusi penuh), lalu tepi antar-material dilindungi saat disederhanakan
    tri_c = verts[faces].mean(1)
    lab = classify(tri_c)
    idx = np.array([MATERIALS.index(m) for m in lab])
    me.polygons.foreach_set("material_index", idx)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    edge_v = np.zeros(len(verts))
    fm = idx
    vf = {}
    for f_i, (p, q, r) in enumerate(faces):
        for v in (p, q, r):
            vf.setdefault(v, set()).add(fm[f_i])
    for v, s in vf.items():
        if len(s) > 1:
            edge_v[v] = 1
    vg = ob.vertex_groups.new(name="lindungi")
    for v in np.nonzero(edge_v)[0]:
        vg.add([int(v)], 1.0, "REPLACE")
    # kepala & wajah: dilindungi sebagian supaya permukaannya halus dari dekat (VS, slow-mo)
    for v in np.nonzero((edge_v == 0) & (verts[:, 1] > 1.52))[0]:
        vg.add([int(v)], 0.55, "REPLACE")
    dec = ob.modifiers.new("sederhana", "DECIMATE")
    dec.decimate_type = "COLLAPSE"
    dec.ratio = a.tris / len(faces)
    dec.vertex_group = "lindungi"
    dec.invert_vertex_group = True
    dec.vertex_group_factor = 0.75
    dec.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier="sederhana")
    ob.vertex_groups.remove(ob.vertex_groups["lindungi"])
    bpy.ops.object.shade_smooth()
    me = ob.data
    nV = len(me.vertices)
    co = np.zeros(nV * 3)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    P = np.stack([co[:, 0], co[:, 2], -co[:, 1]], 1)  # kembali ke koordinat Three.js
    print("setelah disederhanakan:", nV, "vertex", len(me.polygons), "segitiga", flush=True)
    # normal halus dari gradien medan (bukan dari segitiga hasil penyederhanaan): bayangan toon
    # tidak bersegi walau segitiganya besar
    gx, gy, gz = np.gradient(total, a.voxel)
    N = np.stack([sample(gx, P), sample(gy, P), sample(gz, P)], 1)
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
    del gx, gy, gz
    me.normals_split_custom_set_from_vertices([(float(n[0]), float(-n[2]), float(n[1])) for n in N])

    # ---------------------------------------------------------- bobot kulit
    bones = list(Jdef.keys())
    parent = {n: Jdef[n][0] for n in bones}
    adj = {n: {n} for n in bones}
    for n, p in parent.items():
        if p:
            adj[n].add(p)
            adj[p].add(n)
    D = np.full((nV, len(bones)), 9.0)
    for g, prims in G.items():
        for p in prims:
            bi = bones.index(p.bone)
            D[:, bi] = np.minimum(D[:, bi], p.eval(W, P))
    # tangan & kepala tidak pernah diputar sendiri: digabung ke induknya supaya bobot lebih bersih
    prim_bone = np.argmin(D, 1)
    SIG = 0.016
    Wt = np.zeros_like(D)
    for v in range(nV):
        b0 = bones[prim_bone[v]]
        cand = [bones.index(n) for n in adj[b0]]
        dd = D[v, cand]
        w = np.exp(-(dd - dd.min()) / SIG)
        Wt[v, cand] = w
    # bahu: bobot dada <-> lengan atas diratakan di permukaan mesh (difusi antar-vertex tetangga) dalam
    # radius ±13 cm dari sendi bahu. Peralihannya jadi lebar dan halus, jadi saat lengan mengayun
    # pangkal lengan menarik kulit/kain di sekitarnya, bukan berputar seperti bola sendi yang menempel.
    Wt /= Wt.sum(1, keepdims=True)
    E = np.zeros(len(me.edges) * 2, int)
    me.edges.foreach_get("vertices", E)
    E = E.reshape(-1, 2)
    deg = np.bincount(E.ravel(), minlength=nV).astype(float)[:, None]
    m = np.zeros(nV)
    for side in "LR":
        dist = np.linalg.norm(P - W["shoulder" + side][1], axis=1)
        m = np.maximum(m, np.clip((0.13 - dist) / 0.06, 0, 1))
    m = m[:, None]
    for _ in range(30):
        S = np.zeros_like(Wt)
        np.add.at(S, E[:, 0], Wt[E[:, 1]])
        np.add.at(S, E[:, 1], Wt[E[:, 0]])
        Wt = Wt + 0.5 * m * (S / np.maximum(deg, 1) - Wt)
    # aksesori dikunci ke satu tulang
    poly_mat = np.zeros(len(me.polygons), int)
    me.polygons.foreach_get("material_index", poly_mat)
    lock = {"rambut": "head", "ikat": None, "rantai": "chest"}
    vmat = {}
    for poly in me.polygons:
        for v in poly.vertices:
            vmat.setdefault(v, set()).add(MATERIALS[poly.material_index])
    for v, ms in vmat.items():
        for m in ms:
            if m in lock:
                b = lock[m]
                if b is None:  # ikat kepala / gelang: tulang terdekat (kepala atau siku kiri)
                    b = "head" if P[v, 1] > 1.5 else "elbowL"
                Wt[v] = 0
                Wt[v, bones.index(b)] = 1
    # 4 bobot terbesar, dinormalkan
    top = np.argsort(-Wt, 1)[:, :4]
    for b in bones:
        ob.vertex_groups.new(name=b)
    for v in range(nV):
        ws = Wt[v, top[v]]
        ws = ws / ws.sum()
        for bi, w in zip(top[v], ws):
            if w > 0.004:
                ob.vertex_groups[bones[bi]].add([v], float(w), "REPLACE")

    # ---------------------------------------------------------- UV
    uvl = me.uv_layers.new(name="UVMap")
    y_jersey = np.array([0.90, 0.97, 1.12, 1.29, 1.37, 1.45, 1.52])
    v_jersey = np.linspace(0, 1, 7)
    Rh, th = W["head"]
    for poly in me.polygons:
        m = MATERIALS[poly.material_index]
        vs = list(poly.vertices)
        Pv = P[vs]
        if m in ("jersey", "celana"):
            ang = np.arctan2(Pv[:, 0], Pv[:, 2])
            u = ((ang - math.pi / 2) / (2 * math.pi)) % 1.0
            if u.max() - u.min() > 0.5:
                u = np.where(u < 0.5, u + 1, u)
            v = np.interp(Pv[:, 1], y_jersey, v_jersey) if m == "jersey" else (Pv[:, 1] - 0.6) / 0.4
        elif m == "kulit" or m == "wajah":
            q = (Pv - th) @ Rh
            u = 0.5 + q[:, 0] / FACE_W
            v = 0.5 + (q[:, 1] - FACE_Y) / FACE_H
        else:
            u = v = np.zeros(len(vs))
        for li, (uu, vv) in zip(poly.loop_indices, zip(u, v)):
            uvl.data[li].uv = (float(uu), float(vv))
    # wajah = bagian depan kepala (tekstur mata, alis, mulut); sisanya kulit polos
    for poly in me.polygons:
        if MATERIALS[poly.material_index] != "kulit":
            continue
        c = P[list(poly.vertices)].mean(0)
        q = (c - th) @ Rh
        n = np.array(poly.normal)
        nz = -n[1]  # normal Blender -> Three.js: z = -y
        if q[1] > -0.11 and q[1] < 0.095 and abs(q[0]) < 0.092 and q[2] < -0.02 and nz < -0.2:
            poly.material_index = MATERIALS.index("wajah")

    # ---------------------------------------------------------- rig & ekspor
    arm = bpy.data.armatures.new("rig")
    rig = bpy.data.objects.new("Rig", arm)
    bpy.context.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    to_bl = lambda p: (float(p[0]), float(-p[2]), float(p[1]))
    for n in bones:
        R, t = W[n]
        eb = arm.edit_bones.new(n)
        eb.head = to_bl(t)
        eb.tail = to_bl(t + R @ np.array([0, -0.08 if ("hip" in n or "knee" in n or "ankle" in n or "shoulder" in n or "elbow" in n or "hand" in n) else 0.08, 0]))
        if parent[n]:
            eb.parent = arm.edit_bones[parent[n]]
    bpy.ops.object.mode_set(mode="OBJECT")
    ob.parent = rig
    mod = ob.modifiers.new("rig", "ARMATURE")
    mod.object = rig
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    rig.select_set(True)
    bpy.ops.export_scene.gltf(filepath=a.out, export_format="GLB", export_yup=True, export_skins=True,
                              export_texcoords=True, export_normals=True, export_materials="EXPORT",
                              export_influence_nb=4, use_selection=True, export_animations=False)
    if a.blend:
        bpy.ops.wm.save_as_mainfile(filepath=a.blend)
    counts = {m: int((poly_mat == i).sum()) for i, m in enumerate(MATERIALS)}
    print("selesai", a.out, "segitiga per material:", counts)


if __name__ == "__main__":
    main()
