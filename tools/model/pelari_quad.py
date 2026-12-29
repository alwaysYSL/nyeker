# Generator model 3D pelari versi quad (Kilat, Bongkeng) -> assets/model/<nama>.glb
#
# Alur kerja meniru seniman 3D: (1) "pahatan" anatomi sebagai SDF (pahat.py), (2) jala quad yang
# disusun manual dengan edge loop melingkar di tiap sendi (retopologi), ditembakkan ke permukaan
# pahatan lalu dirapikan (relax + proyeksi, seperti shrinkwrap), (3) pakaian diekstrak dari loop
# tubuh, dilonggarkan, dan diberi bibir kelim, (4) rambut/aksesori sebagai loft terpisah,
# (5) bobot kulit mengikuti loop, normal dari pahatan, UV, rig, ekspor glTF lewat Blender.
#
# Rig, nama tulang, pose ikat, material, dan UV sama dengan tools/model/pelari.py, jadi
# src2/model3d.js memuatnya tanpa perubahan.
#
#   python tools/model/pelari_quad.py kilat assets/model/kilat.glb [--blend kilat.blend]
import argparse
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pahat import (FORE, LOFT_Y, LOFT_ZC, SHIN, SOLE, THIGH, UPPER, joints, medan_pakaian, medan_tubuh, tembak)  # noqa: E402
from jala import Jala  # noqa: E402

OUTFIT = {
    "kilat": dict(build=1.0, otot=1.0, sleeves=True, hair="spiky", band=True, wrist=True, chain=False, tebal_rambut=0.009,
                  colors=dict(kulit=0xb9784c, jersey=0xe8331f, lengan=0xe8331f, list=0x1d1220, celana=0x1e1e28,
                              rambut=0x17110e, ikat=0xffe600, rantai=0xf2c94c)),
    "bongkeng": dict(build=1.12, otot=1.08, sleeves=False, hair="buzz", band=False, wrist=False, chain=True, tebal_rambut=0.005,
                     colors=dict(kulit=0x8f5c3a, jersey=0x17171d, lengan=0x17171d, list=0x17171d, celana=0x2b6ad6,
                                 rambut=0xe8c04a, ikat=0xffe600, rantai=0xf2c94c)),
}
MATERIALS = ["kulit", "wajah", "jersey", "lengan", "list", "celana", "rambut", "ikat", "rantai"]
BONES = ["pelvis", "spine", "chest", "neck", "head", "shoulderL", "elbowL", "handL", "hipL", "kneeL", "ankleL",
         "shoulderR", "elbowR", "handR", "hipR", "kneeR", "ankleR"]
FACE_W, FACE_H, FACE_Y = 0.2, 0.2, 0.0

NT, NA, NL, NF = 32, 20, 20, 24  # jumlah vertex melingkar: badan, lengan, kaki, telapak
ROWS = [0.875, 0.91, 0.945, 0.98, 1.01, 1.045, 1.08, 1.115, 1.15, 1.185, 1.22, 1.253, 1.285,
        1.305, 1.325, 1.345, 1.365, 1.385, 1.405, 1.425, 1.447, 1.468, 1.49]
RA, RB = 12, 19  # baris ketiak dan puncak bahu: lubang lengan di antaranya (7 baris)
C28 = [c for c in range(NT) if c not in (7, 9, 23, 25)]  # kolom yang lanjut ke leher dan kepala
NECK = [(1.512, 0.1), (1.535, 0.2), (1.558, 0.3), (1.578, 0.35)]  # (y, miring ke depan)
HEAD_TH = [44, 52, 60, 65, 69, 73, 77, 81, 88, 99, 110, 121, 132, 143]  # baris kepala: sudut kutub dari bawah (derajat)
ARM_S = [(0.0925, 0.0325), (0.115, 0.02), (0.1375, 0.0075)] + [(s, 0) for s in (
    0.16, 0.185, 0.21, 0.235, 0.258, 0.275, 0.29, 0.305, 0.322, 0.348, 0.378, 0.408, 0.438, 0.468, 0.495, 0.52, 0.541,
    0.56, 0.575, 0.594, 0.612, 0.628)]
LEG_S = [(0.095, 0.045), (0.125, 0.03), (0.155, 0.015)] + [(s, 0) for s in (
    0.185, 0.215, 0.25, 0.285, 0.32, 0.355, 0.385, 0.408, 0.43, 0.452, 0.475, 0.505, 0.54, 0.575, 0.61, 0.645, 0.68,
    0.715, 0.75, 0.78, 0.805)]
L_ARM = UPPER + FORE + 0.01
L_LEG = THIGH + SHIN


def unit(v):
    v = np.asarray(v, float)
    return v / np.linalg.norm(v, axis=-1, keepdims=True)


def bangun_tubuh(O, W, F):
    """Jala tubuh telanjang dengan loop per sendi. Mengembalikan (Jala, struktur indeks)."""
    B = O["build"]
    J = Jala()
    S = {}
    zc = lambda y: float(np.interp(y, LOFT_Y, LOFT_ZC)) * B
    cast = lambda names, o, d, tmax=0.4: tembak(lambda P: F(P, names), o, d, tmax)

    # ---------------- batang tubuh: baris mendatar, 32 kolom (kolom 0 depan, 8 kanan, 16 belakang)
    grid = {}
    for r, y in enumerate(ROWS):
        if r < RA + 1:
            cols = list(range(NT))
        elif r < RB:
            cols = [c for c in range(NT) if not (6 < c < 10 or 22 < c < 26)]
        else:
            cols = C28
        ang = np.array([2 * math.pi * c / NT for c in cols])
        if r > RB:  # menuju leher: sudut kolom diratakan
            t = (r - RB) / (len(ROWS) - 1 - RB)
            ang = (1 - t) * ang + t * 2 * math.pi * np.arange(28) / 28
        o = np.tile([0, y, zc(y)], (len(cols), 1))
        d = np.stack([np.sin(ang), 0 * ang, -np.cos(ang)], 1)
        names = ("torso", "kakiL", "kakiR") if y < 1.0 else ("torso", "kepala")
        pts = cast(names, o, d)
        relax = 1.0 if r >= RA - 1 else (0.6 if r < 2 else 0.3)
        for c, p in zip(cols, pts):
            grid[r, c] = J.v(p, bagian="torso", row=r, col=c, relax=relax)
    for r in range(len(ROWS) - 1):
        cols = sorted(set(c for (rr, c) in grid if rr == r) & set(c for (rr, c) in grid if rr == r + 1))
        for i, c in enumerate(cols):
            c2 = cols[(i + 1) % len(cols)]
            if RA <= r < RB and (c in (6, 22)):  # lubang lengan
                continue
            J.f(grid[r, c], grid[r, c2], grid[r + 1, c2], grid[r + 1, c])
    # puncak lubang lengan: kolom 8/24 di baris RB menyambung ke kolom 6/10 dan 22/26 (sudah lewat C28)
    S["grid"] = grid

    # ---------------- leher (bidang miring mengikuti garis rahang) dan kepala (baris bola, wajah lebih rapat)
    prev = [grid[len(ROWS) - 1, c] for c in C28]
    phi = 2 * math.pi * np.arange(28) / 28
    for y, tilt in NECK:
        d = unit(np.stack([np.sin(phi), -tilt * np.cos(phi), -np.cos(phi)], 1))
        ring = J.vs(cast(("torso", "kepala"), np.tile([0, y, 0.015], (28, 1)), d), bagian="leher", relax=1.0)
        J.jembatan(prev, ring)
        prev = ring
    Rh, th = W["head"]
    hc = th + np.array([0, 0.035, 0.0])
    phiw = phi - 0.3 * np.sin(phi) - 0.2 * np.sin(2 * phi)  # kolom lebih rapat di wajah, terutama hidung
    S["kepala"] = []
    for th_deg in HEAD_TH:
        t = math.radians(th_deg)
        d = np.stack([math.sin(t) * np.sin(phiw), -math.cos(t) + 0 * phi, -math.sin(t) * np.cos(phiw)], 1)
        ring = J.vs(cast(("torso", "kepala"), np.tile(hc, (28, 1)), d), bagian="kepala", relax=1.0)
        for i in ring:  # hidung: vertex hampir tidak digeser saat dirapikan, supaya batang dan ujungnya tetap tegas
            q = (J.P[i] - th) @ Rh
            if abs(q[0]) < 0.024 and -0.032 < q[1] < 0.03 and q[2] < -0.08:
                J.info[i]["relax"] = 0.08
        J.jembatan(prev, ring)
        S["kepala"].append(ring)
        prev = ring
    J.tutup(prev, 8, 6, mulai=-4, bagian="kepala", relax=1.0)

    for side, s in (("L", -1), ("R", 1)):
        col = lambda c: c if s > 0 else (NT - c) % NT
        # ---------------- lengan: cincin tegak lurus tulang; tiga cincin pertama miring mengikuti deltoid
        R, tj = W["shoulder" + side]
        ax, e1, e2 = R @ np.array([0, -1.0, 0]), R @ np.array([s, 0.0, 0]), np.array([0, 0, -1.0])
        psi = 2 * math.pi * np.arange(NA) / NA
        dirs = np.outer(np.cos(psi), e1) + np.outer(np.sin(psi), e2)
        hole = ([grid[RB, col(8)]] + [grid[r, col(6)] for r in range(RB, RA - 1, -1)] + [grid[RA, col(c)] for c in (7, 8, 9)]
                + [grid[r, col(10)] for r in range(RA, RB + 1)])
        assert len(hole) == NA
        rings = []
        for i, (sm, tilt) in enumerate(ARM_S):
            sv = sm - tilt * np.cos(psi)
            pts = cast(("lengan" + side,), tj + np.outer(sv, ax), dirs, 0.2)
            hand = sm > L_ARM - 0.03
            rings.append(J.vs(pts, bagian=("tangan" if hand else "lengan") + side, s=sm, relax=0.7 if i < 3 else (0.25 if hand else 0.0)))
        P0, P1 = np.array([J.P[i] for i in hole]), np.array([J.P[i] for i in rings[0]])
        prev = hole
        for t in (1 / 3, 2 / 3):
            ring = J.vs((1 - t) * P0 + t * P1, bagian="lengan" + side, s=0.0, relax=1.0)
            J.jembatan(prev, ring)
            prev = ring
        for ring in rings:
            J.jembatan(prev, ring)
            prev = ring
        S["lengan" + side] = rings
        bangun_tangan(J, W, side, s, prev)
    bangun_kaki(J, W, F, S, cast)
    return J, S


BENTUK8 = [(-0.78, 0.78), (0, 1), (0.78, 0.78), (1, 0), (0.78, -0.78), (0, -1), (-0.78, -0.78), (-1, 0)]


def bangun_tangan(J, W, side, s, last):
    """Kepalan: cincin buku jari (20 vertex) terbagi jadi 4 jari berpenampang 8 yang menekuk ke telapak,
    ditambah ibu jari yang melintang di depan jari telunjuk dan tengah."""
    R, t = W["hand" + side]
    w = lambda q: t + R @ np.array([q[0] * s, q[1], q[2]], float)
    info = dict(bagian="jari" + side, medan=False, relax=0.0)
    ez = [-0.036, -0.018, 0.0, 0.018, 0.035]
    xd, xp, xm, yk = 0.019, 0.001, 0.010, -0.084
    K = [None] * NA
    for j in range(9):  # baris punggung (T) k = 4..-4 dan baris telapak (B) k = 6..14
        z = ez[j // 2] if j % 2 == 0 else 0.5 * (ez[j // 2] + ez[j // 2 + 1])
        z += 0.002 if j == 0 else (-0.002 if j == 8 else 0)
        tepi = j % 2 == 0
        K[(4 - j) % NA] = J.v(w((xd - (0.003 if tepi else 0), yk + (0.003 if tepi else 0), z)), **info)
        K[6 + j] = J.v(w((xp + (0.003 if tepi else 0), yk + (0.003 if tepi else 0), z)), **info)
    K[5] = J.v(w((xm, yk + 0.004, ez[0] - 0.001)), **info)
    K[15] = J.v(w((xm, yk + 0.004, ez[4] + 0.001)), **info)
    J.jembatan(last, K)
    web = [K[5]] + [J.v(w((xm, yk + 0.006, ez[f])), **info) for f in (1, 2, 3)] + [K[15]]
    tdir = lambda a: R @ np.array([-s * math.sin(a), -math.cos(a), 0.0])
    ndir = lambda a: R @ np.array([s * math.cos(a), -math.sin(a), 0.0])
    zdir = np.array([0, 0, 1.0])
    for f in range(4):
        base = [K[(4 - 2 * f) % NA], K[(3 - 2 * f) % NA], K[(2 - 2 * f) % NA], web[f + 1], K[8 + 2 * f], K[7 + 2 * f], K[6 + 2 * f], web[f]]
        fl = (0.95, 1.0, 0.95, 0.82)[f]
        rw, rt = 0.5 * (ez[f + 1] - ez[f]) * 0.97, 0.0088 * (0.92 if f == 3 else 1)
        c = w((xm, yk, 0.5 * (ez[f] + ez[f + 1])))
        q1 = c + tdir(0) * 0.006
        q2 = q1 + tdir(math.radians(90)) * 0.03 * fl
        q3 = q2 + tdir(math.radians(180)) * 0.02 * fl
        q4 = q3 + tdir(math.radians(260)) * 0.014 * fl
        prev, pc = base, c
        for q, a, sn, sw in ((q1, 45, 1.3, 1), (q2, 135, 1.3, 1), (q3, 220, 1.25, 1), (q4, 260, 0.8, 0.85)):
            n = ndir(math.radians(a))
            ring = [J.v(q + zdir * rw * sw * cx + n * rt * sn * cy, **info) for cx, cy in BENTUK8]
            J.jembatan(prev, ring, dalam=0.5 * (pc + q))
            prev, pc = ring, q
        for i in J.tutup(prev, 2, 2, dalam=q4, **info):
            J.P[i] = J.P[i] + tdir(math.radians(260)) * 0.004
    # ibu jari
    path = [w(p) for p in ((-0.006, -0.014, -0.030), (-0.021, -0.04, -0.037), (-0.034, -0.064, -0.026), (-0.039, -0.078, -0.008))]
    J.loft(path, [0.012, 0.0115, 0.0105, 0.0085], [0.012, 0.0115, 0.0105, 0.0085], R @ np.array([s, 0, 0.0]), n=8, **info)


# jari kaki (kaki kanan, lokal pergelangan; x negatif = sisi dalam): tepi x, tinggi, pangkal z, panjang
TOE_E = [-0.042, -0.020, -0.0045, 0.010, 0.0235, 0.036]
TOE_H = [0.021, 0.0155, 0.0145, 0.0135, 0.0125]
TOE_Z = [-0.134, -0.136, -0.132, -0.126, -0.118]
TOE_L = [0.042, 0.035, 0.031, 0.027, 0.023]
FOOT_Z = [0.05, 0.03, 0.0125, -0.005, -0.0225, -0.04, -0.06, -0.08, -0.1, -0.117]  # cincin telapak; lubang betis di 1..5


def bangun_kaki(J, W, F, S, cast):
    grid = S["grid"]
    # selangkangan: 3 vertex di bidang tengah, dari depan-bawah ke belakang-bawah
    o = np.array([0, ROWS[0], 0.0])
    gam = np.radians([45, 90, 135])
    cf, cm, cb = J.vs(cast(("torso", "kakiL", "kakiR"), np.tile(o, (3, 1)), np.stack([0 * gam, -np.sin(gam), -np.cos(gam)], 1)),
                      bagian="torso", row=-1, relax=1.0)
    for side, s in (("L", -1), ("R", 1)):
        col = lambda c: c if s > 0 else (NT - c) % NT
        R, tj = W["hip" + side]
        ax, lat, fr = R @ np.array([0, -1.0, 0]), R @ np.array([s, 0.0, 0]), np.array([0, 0, -1.0])
        al = np.radians(-54 + 18 * np.arange(NL))
        dirs = np.outer(np.cos(al), fr) + np.outer(np.sin(al), lat)
        loop = [grid[0, col(c)] for c in range(17)] + [cb, cm, cf]
        rings = []
        for i, (sm, tilt) in enumerate(LEG_S):
            sv = sm - tilt * np.sin(al)
            pts = cast(("kaki" + side,), tj + np.outer(sv, ax), dirs, 0.25)
            rings.append(J.vs(pts, bagian="kaki" + side, s=sm, relax=0.7 if i < 3 else 0.0))
        P0, P1 = np.array([J.P[i] for i in loop]), np.array([J.P[i] for i in rings[0]])
        mid = J.vs(0.5 * (P0 + P1), bagian="kaki" + side, s=0.0, relax=1.0)
        J.jembatan(loop, mid)
        prev = mid
        for ring in rings:
            J.jembatan(prev, ring)
            prev = ring
        S["kaki" + side] = rings

        # ---------------- telapak: tabung sepanjang kaki (24 melingkar), lubang di atas untuk betis
        Ra, ta = W["ankle" + side]
        w = lambda q: ta + Ra @ np.array([q[0] * s, q[1], q[2]], float)
        up, la = Ra @ np.array([0, 1.0, 0]), Ra @ np.array([s, 0.0, 0])
        ti = dict(bagian="jarikaki" + side, medan=False, relax=0.0)
        # cincin pangkal jari (analitik): baris atas 11 vertex (m = -5..5), samping (6, 18), baris bawah (7..17)
        base = [None] * NF
        yb = -SOLE + 0.0015
        for j in range(11):
            k = j // 2
            if j % 2 == 0:  # tepi antar-jari
                hh = 0.5 * (TOE_H[max(k - 1, 0)] + TOE_H[min(k, 4)])
                x, z, yt, ybot = TOE_E[k], 0.5 * (TOE_Z[max(k - 1, 0)] + TOE_Z[min(k, 4)]), yb + hh * 0.86, yb + hh * 0.14
                x += 0.0025 if j == 0 else (-0.0025 if j == 10 else 0)
            else:
                x, z, yt, ybot = 0.5 * (TOE_E[k] + TOE_E[k + 1]), TOE_Z[k], yb + TOE_H[k], yb
            base[(j - 5) % NF] = J.v(w((x, yt, z)), **ti)
            base[17 - j] = J.v(w((x, ybot, z)), **ti)
        base[18] = J.v(w((TOE_E[0] - 0.001, yb + TOE_H[0] * 0.5, TOE_Z[0])), **ti)
        base[6] = J.v(w((TOE_E[5] + 0.001, yb + TOE_H[4] * 0.5, TOE_Z[4])), **ti)
        webs = [base[18]] + [J.v(w((TOE_E[k], yb + 0.5 * 0.5 * (TOE_H[k - 1] + TOE_H[k]), 0.5 * (TOE_Z[k - 1] + TOE_Z[k]) + 0.004)), **ti)
                             for k in (1, 2, 3, 4)] + [base[6]]
        Pb = np.array([J.P[i] for i in base])
        cb_ = Pb.mean(0)
        ang_toe = np.unwrap(np.arctan2((Pb - cb_) @ la, (Pb - cb_) @ up))
        ang_uni = 2 * math.pi * np.arange(NF) / NF
        ang_toe += round((ang_uni - ang_toe).mean() / (2 * math.pi)) * 2 * math.pi
        zrel = (Pb - cb_) @ (Ra @ np.array([0, 0, 1.0]))  # garis pangkal jari yang miring
        frings = []
        for q, z in enumerate(FOOT_Z):
            tq = max(0.0, (q - 4) / (len(FOOT_Z) - 4)) ** 1.5
            ang = (1 - tq) * ang_uni + tq * ang_toe
            cy = -0.036 - 0.02 * tq
            o_ = np.array([w((-0.004 * tq, cy, z)) + Ra @ np.array([0, 0, 1.0]) * zr * tq for zr in zrel])
            pts = cast(("telapak" + side,), o_, np.outer(np.cos(ang), up) + np.outer(np.sin(ang), la), 0.12)
            frings.append(J.vs(pts, bagian="telapak" + side, relax=0.5))
        J.tutup(frings[0], 6, 6, mulai=-3, bagian="telapak" + side, relax=1.0)
        for q in range(len(FOOT_Z) - 1):
            for m in range(NF):
                if 1 <= q < 5 and (m >= NF - 3 or m < 3):  # lubang: kolom -3..3, cincin 1..5
                    continue
                J.f(frings[q][m], frings[q][(m + 1) % NF], frings[q + 1][(m + 1) % NF], frings[q + 1][m])
        J.jembatan(frings[-1], base)
        # betis masuk ke lubang telapak: k = 0..6 tepi depan, 6..10 sisi luar, 10..16 tepi belakang, 16..20 sisi dalam
        hole = ([frings[5][m % NF] for m in range(-3, 4)] + [frings[q][3] for q in (4, 3, 2)]
                + [frings[1][m % NF] for m in range(3, -4, -1)] + [frings[q][-3] for q in (2, 3, 4)])
        assert len(hole) == NL
        P0, P1 = np.array([J.P[i] for i in prev]), np.array([J.P[i] for i in hole])
        mid = J.vs(0.5 * (P0 + P1), bagian="kaki" + side, s=L_LEG, relax=1.0)
        J.jembatan(prev, mid)
        J.jembatan(mid, hole)
        # jari kaki: dua cincin + tutup 2x2
        fw = Ra @ np.array([0, 0, -1.0])
        for k in range(5):
            b = [base[(2 * k - 5 + i) % NF] for i in (0, 1, 2)] + [webs[k + 1]] + [base[17 - (2 * k + 2 - i)] for i in (0, 1, 2)] + [webs[k]]
            hw, hh = 0.5 * (TOE_E[k + 1] - TOE_E[k]), 0.5 * TOE_H[k]
            c0 = w((0.5 * (TOE_E[k] + TOE_E[k + 1]), yb + hh, TOE_Z[k]))
            prev_t, pc = b, c0
            for fz, sw, sh, dy in ((0.45, 1.0, 0.92, -0.0005), (0.86, 0.98, 0.95, 0.0)):
                c = c0 + fw * TOE_L[k] * fz + up * dy
                ring = [J.v(c + la * hw * sw * cx + up * hh * sh * cy, **ti) for cx, cy in BENTUK8]
                J.jembatan(prev_t, ring, dalam=0.5 * (pc + c))
                prev_t, pc = ring, c
            for i in J.tutup(prev_t, 2, 2, dalam=pc, **ti):
                J.P[i] = J.P[i] + fw * hh * 0.75


def rapikan(J, F, it=30, lam=0.5, pilih=None, names=None):
    """Relax + proyeksi (seperti kuas smooth lalu shrinkwrap): vertex digeser di sepanjang permukaan ke
    rata-rata tetangganya sebesar info['relax'], lalu ditempelkan lagi ke pahatan."""
    P = np.array(J.P)
    relax = np.array([i.get("relax", 0.0) for i in J.info])
    med = np.array([i.get("medan", True) for i in J.info])
    if pilih is not None:
        med &= pilih
    nb = J.tetangga()
    tepi = [i.get("tepi", False) for i in J.info]
    nb = [[j for j in n if tepi[j]] if tepi[i] else n for i, n in enumerate(nb)]  # tepi kain hanya bergeser di sepanjang tepi
    cnt = np.array([max(len(n), 1) for n in nb])
    src = np.repeat(np.arange(len(nb)), [len(n) for n in nb])
    dst = np.array([j for n in nb for j in n], int)
    P[med] = F.proyeksi(P[med], names, it=4)
    for _ in range(it):
        avg = np.zeros_like(P)
        np.add.at(avg, src, P[dst])
        d = (avg / cnt[:, None] - P)[med]
        n = F.normal(P[med], names)
        d -= (d * n).sum(1)[:, None] * n
        P[med] += lam * relax[med, None] * d
        P[med] = F.proyeksi(P[med], names, it=1)
    P[med] = F.proyeksi(P[med], names, it=2)
    J.P = [p for p in P]


def arah_sisi(J, F):
    """Urutan vertex tiap sisi dibalik bila normalnya tidak menghadap keluar."""
    P = np.array(J.P)
    C = np.array([P[list(f["v"])].mean(0) for f in J.F])
    N = np.zeros_like(C)
    for i, f in enumerate(J.F):
        v = P[list(f["v"])]
        for a in range(len(v)):
            N[i] += np.cross(v[a], v[(a + 1) % len(v)])
    ref = np.zeros_like(C)
    perlu = np.array([("dalam" not in f and "arah" not in f) for f in J.F])
    ref[perlu] = F.grad(C[perlu])
    for i, f in enumerate(J.F):
        if "dalam" in f:
            ref[i] = C[i] - f["dalam"]
        elif "arah" in f:
            ref[i] = f["arah"]
    for i in np.nonzero((N * ref).sum(1) < 0)[0]:
        J.F[i]["v"] = tuple(reversed(J.F[i]["v"]))


def tempel_kurva(J, F, verts, g, it=8, maks=0.055):
    """Geser vertex di sepanjang permukaan F sampai tepat di kurva g(p) = 0 (tepi kain mengikuti loop)."""
    verts = list(verts)
    P = np.array([J.P[i] for i in verts])
    h = 1e-3
    ok = np.abs(g(P)) < maks
    for _ in range(it):
        val = g(P)
        gg = np.stack([(g(P + e) - g(P - e)) / (2 * h) for e in np.eye(3) * h], 1)
        n = F.normal(P)
        gt = gg - (gg * n).sum(1)[:, None] * n
        step = (val / np.maximum((gt * gt).sum(1), 0.2))[:, None] * gt
        P[ok] -= step[ok]
        P = F.proyeksi(P, it=1)
    for i, p in zip(verts, P):
        J.P[i] = p


def pakaian(J, Fk, pilih, mat_fn, nama, bibir_fn=lambda p: True, relax=0.5, it=12, Ftubuh=None, kurva=None, rapat_fn=None):
    """Kain dari loop tubuh: sisi tubuh yang semua vertexnya terpilih disalin, ditempelkan ke medan kain Fk,
    lalu tepinya diberi bibir kelim yang masuk ke arah kulit. Kulit yang tertutup dihapus."""
    src = [i for i, f in enumerate(J.F) if "lapis" not in f and all(pilih[v] for v in f["v"])]
    ecount = {}
    for i in src:
        v = J.F[i]["v"]
        for a in range(len(v)):
            e = tuple(sorted((v[a], v[(a + 1) % len(v)])))
            ecount.setdefault(e, []).append(i)
    used = sorted(set(v for i in src for v in J.F[i]["v"]))
    batas = sorted(set(v for e, fs in ecount.items() if len(fs) == 1 for v in e))
    bset = set(batas)
    if kurva is not None:  # tepi kain digeser ke garis potong yang diinginkan, tetangganya dirapikan
        tempel_kurva(J, Ftubuh, batas, kurva)
        dekat = np.zeros(len(J.P), bool)
        for e in ecount:
            if (e[0] in bset) != (e[1] in bset):
                dekat[e[0] if e[1] in bset else e[1]] = True
        rapikan(J, Ftubuh, it=6, pilih=dekat)
    n0 = len(J.P)
    new = {}
    for v in used:
        info = dict(J.info[v])
        info.update(asal=v, kain=nama, relax=relax, medan=True, tepi=v in bset)
        new[v] = J.v(J.P[v], **info)
    for i in src:
        f = J.F[i]
        J.f(*[new[v] for v in f["v"]], mat=mat_fn(f["v"]), lapis=nama)
    mask = np.zeros(len(J.P), bool)
    mask[n0:] = True
    rapikan(J, Fk, it=it, pilih=mask)
    nb = {v: set() for v in used}
    for a, b in ecount:
        nb[a].add(b)
        nb[b].add(a)
    dalam = {v: next((u for u in sorted(nb[v]) if u not in bset), v) for v in batas}
    if rapat_fn is not None:  # tepi rapat: kain menipis sampai menempel di kulit (kerah ketat, garis rambut cepak)
        ring1 = sorted(set(u for v in batas for u in nb[v] if u not in bset))
        for vs, kuat in ((batas, 1.0), (ring1, 0.5)):
            idx = [new[v] for v in vs]
            Pk = np.array([J.P[i] for i in idx])
            w = kuat * np.asarray(rapat_fn(Pk), float)
            Pt = Ftubuh.proyeksi(Pk, it=4)
            Pt = Pt + Ftubuh.normal(Pt) * 0.0018
            for i, p, pt, wi in zip(idx, Pk, Pt, w):
                J.P[i] = p + wi * (pt - p)
                if wi > 0.25:
                    J.info[i]["medan"] = False
        bibir_fn = lambda p, f=bibir_fn: f(p) and float(rapat_fn(p[None])[0]) < 0.3
    Pb = np.array([J.P[dalam[v]] for v in batas])
    Nb = Ftubuh.normal(Pb)
    bibir = {}
    for v, p, n in zip(batas, Pb, Nb):
        info = dict(J.info[dalam[v]])
        info.update(asal=dalam[v], kain=nama, relax=0.0, medan=False, bibir=True)
        bibir[v] = J.v(p + n * 0.0015, **info)
    for (a, b), fs in ecount.items():
        if len(fs) != 1 or not bibir_fn(0.5 * (J.P[a] + J.P[b])):
            continue
        arah = (J.P[new[a]] + J.P[new[b]]) - (J.P[new[dalam[a]]] + J.P[new[dalam[b]]])
        J.f(new[a], new[b], bibir[b], bibir[a], mat=mat_fn(J.F[fs[0]]["v"]), lapis=nama, arah=arah)
    for i in src:
        if not any(v in bset for v in J.F[i]["v"]):
            J.F[i]["hapus"] = True
    return dict(new=new, batas=batas)


def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def bobot(J, W):
    """Bobot kulit: gradasi halus melintasi loop tiap sendi (seperti dilukis per loop), lalu diratakan di
    permukaan di sekitar bahu dan pangkal paha. Kain mewarisi bobot vertex tubuh asalnya."""
    P = np.array(J.P)
    n = len(P)
    Wt = np.zeros((n, len(BONES)))
    bi = BONES.index
    bag = [i.get("bagian", "") for i in J.info]
    asal = np.array([i.get("asal", -1) for i in J.info])
    kaku = [i.get("tulang") for i in J.info]
    tubuh = np.array([a < 0 and k is None for a, k in zip(asal, kaku)])
    y = P[:, 1]
    a, b, c = ss(0.94, 1.04, y), ss(1.11, 1.23, y), ss(1.47, 1.56, y)
    rxz = np.hypot(P[:, 0], P[:, 2] - 0.015)
    d = np.zeros(n)
    for i in range(n):
        if bag[i] == "leher":
            d[i] = ss(1.565, 1.625, y[i])
        elif bag[i] == "kepala":
            d[i] = max(ss(1.565, 1.625, y[i]), ss(0.058, 0.078, rxz[i]))
    inti = np.array([g in ("torso", "leher", "kepala") for g in bag]) & tubuh
    for nm, w in (("pelvis", 1 - a), ("spine", a * (1 - b)), ("chest", b * (1 - c)), ("neck", c * (1 - d)), ("head", d)):
        Wt[inti, bi(nm)] = w[inti]
    for side, s in (("L", -1), ("R", 1)):
        # lengan
        R, tj = W["shoulder" + side]
        ax = R @ np.array([0, -1.0, 0])
        sg = (P - tj) @ ax
        rho = np.linalg.norm((P - tj) - np.outer(sg, ax), axis=1)
        arm = np.array([g in ("lengan" + side, "tangan" + side, "jari" + side) for g in bag]) & tubuh
        wa = np.where(arm, ss(-0.035, 0.065, sg), 0)
        tor = inti & (s * P[:, 0] > 0.05)
        wa = np.where(tor, ss(-0.035, 0.065, sg) * (1 - ss(0.06, 0.1, rho)), wa)
        e, h = ss(UPPER - 0.04, UPPER + 0.04, sg), ss(L_ARM - 0.025, L_ARM + 0.015, sg)
        sel = arm | tor
        Wt[sel] *= (1 - wa[sel])[:, None]
        Wt[arm, bi("chest")] += (1 - wa[arm])
        for nm, w in (("shoulder", 1 - e), ("elbow", e * (1 - h)), ("hand", h)):
            Wt[sel, bi(nm + side)] += (wa * w)[sel]
        # kaki
        R, tj = W["hip" + side]
        ax = R @ np.array([0, -1.0, 0])
        sg = (P - tj) @ ax
        leg = np.array([g in ("kaki" + side,) for g in bag]) & tubuh
        foot = np.array([g in ("telapak" + side, "jarikaki" + side) for g in bag]) & tubuh
        wl = np.where(leg | foot, ss(-0.03, 0.09, sg), 0)
        tor = inti & (y < 1.0)
        wl = np.where(tor, ss(-0.03, 0.09, sg) * ss(-0.03, 0.03, s * P[:, 0]), wl)
        k, an = ss(THIGH - 0.045, THIGH + 0.045, sg), np.where(foot, 1.0, ss(L_LEG - 0.05, L_LEG + 0.005, sg))
        sel = leg | foot | tor
        Wt[sel] *= (1 - wl[sel])[:, None]
        Wt[leg | foot, bi("pelvis")] += (1 - wl[leg | foot])
        for nm, w in (("hip", 1 - k), ("knee", k * (1 - an)), ("ankle", an)):
            Wt[sel, bi(nm + side)] += (wl * w)[sel]
    Wt[tubuh] /= Wt[tubuh].sum(1, keepdims=True)
    # perataan di permukaan (difusi antar-tetangga) di sekitar bahu dan pangkal paha
    m = np.full(n, 0.15)
    for jn, rad in (("shoulderL", 0.17), ("shoulderR", 0.17), ("hipL", 0.2), ("hipR", 0.2)):
        m = np.maximum(m, np.clip((rad - np.linalg.norm(P - W[jn][1], axis=1)) / 0.06, 0, 1))
    m = np.where(tubuh & np.array([not g.startswith(("jari", "telapak")) for g in bag]), m, 0)[:, None]
    nb = J.tetangga()
    src = np.repeat(np.arange(n), [len(x) for x in nb])
    dst = np.array([j for x in nb for j in x], int)
    keep = tubuh[src] & tubuh[dst]
    src, dst = src[keep], dst[keep]
    cnt = np.maximum(np.bincount(src, minlength=n), 1)[:, None]
    for _ in range(12):
        S = np.zeros_like(Wt)
        np.add.at(S, src, Wt[dst])
        Wt = Wt + 0.5 * m * (S / cnt - Wt)
    for i in range(n):  # aksesori kaku dan kain (urutan indeks: asal selalu lebih kecil)
        if kaku[i] is not None:
            Wt[i] = 0
            Wt[i, bi(kaku[i])] = 1
        elif asal[i] >= 0:
            Wt[i] = Wt[asal[i]]
    return Wt


def ekspor(J, O, W, Jdef, Wt, N, out, blend=None):
    import bpy

    faces = [f for f in J.F if not f.get("hapus")]
    used = sorted(set(v for f in faces for v in f["v"]))
    idx = {v: i for i, v in enumerate(used)}
    P = np.array(J.P)[used]
    Wt, N = Wt[used], N[used]
    bag = [J.info[v].get("bagian", "") for v in used]
    kain = [J.info[v].get("kain") for v in used]
    Rh, th = W["head"]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    me = bpy.data.meshes.new(O["nama"])
    me.from_pydata([(p[0], -p[2], p[1]) for p in P], [], [[idx[v] for v in f["v"]] for f in faces])
    ob = bpy.data.objects.new(O["nama"].capitalize(), me)
    bpy.context.collection.objects.link(ob)
    cols = O["colors"]
    for m in MATERIALS:
        mat = bpy.data.materials.new(m)
        c = cols.get(m, 0xffffff) if m != "wajah" else cols["kulit"]
        mat.diffuse_color = (((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255, 1)
        mat.use_nodes = True
        mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = mat.diffuse_color
        mat.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.8
        me.materials.append(mat)
    # wajah = bagian depan kepala (tempat decal mata, alis, mulut); sisanya kulit polos
    mats = []
    for f, poly in zip(faces, me.polygons):
        m = f["mat"]
        vi = [idx[v] for v in f["v"]]
        if m == "kulit" and all(bag[i] == "kepala" and kain[i] is None for i in vi):
            q = (P[vi].mean(0) - th) @ Rh
            nz = -poly.normal[1]
            if -0.11 < q[1] < 0.095 and abs(q[0]) < 0.092 and q[2] < -0.02 and nz < -0.2:
                m = "wajah"
        mats.append(m)
        poly.material_index = MATERIALS.index(m)
        poly.use_smooth = True
    me.update()
    vn = np.zeros(len(P) * 3)
    me.vertices.foreach_get("normal", vn)
    vn = vn.reshape(-1, 3)
    vn = np.stack([vn[:, 0], vn[:, 2], -vn[:, 1]], 1)
    N = np.where(np.isnan(N), vn, N)
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
    me.normals_split_custom_set_from_vertices([(float(n[0]), float(-n[2]), float(n[1])) for n in N])
    # bobot: 4 terbesar, dinormalkan
    top = np.argsort(-Wt, 1)[:, :4]
    for b in BONES:
        ob.vertex_groups.new(name=b)
    for v in range(len(P)):
        ws = Wt[v, top[v]]
        ws = np.where(ws > 0.01, ws, 0)
        ws = ws / ws.sum()
        for b, w in zip(top[v], ws):
            if w > 0:
                ob.vertex_groups[BONES[b]].add([v], float(w), "REPLACE")
    # UV: sama dengan pelari.py (silinder untuk jersey/celana, datar dari depan untuk kulit kepala)
    uvl = me.uv_layers.new(name="UVMap")
    y_j, v_j = np.array([0.90, 0.97, 1.12, 1.29, 1.37, 1.45, 1.52]), np.linspace(0, 1, 7)
    for poly, m in zip(me.polygons, mats):
        Pv = P[list(poly.vertices)]
        if m in ("jersey", "celana"):
            u = ((np.arctan2(Pv[:, 0], Pv[:, 2]) - math.pi / 2) / (2 * math.pi)) % 1.0
            if u.max() - u.min() > 0.5:  # sisi yang melintasi jahitan: jahitan dipindah ke tepi loop terdekat
                u = np.where(u > 0.5, 0.0, u)
            v = np.interp(Pv[:, 1], y_j, v_j) if m == "jersey" else (Pv[:, 1] - 0.6) / 0.4
        elif m in ("kulit", "wajah"):
            q = (Pv - th) @ Rh
            u, v = 0.5 + q[:, 0] / FACE_W, 0.5 + (q[:, 1] - FACE_Y) / FACE_H
        else:
            u = v = np.zeros(len(Pv))
        for li, uu, vv in zip(poly.loop_indices, u, v):
            uvl.data[li].uv = (float(uu), float(vv))
    # rig
    arm = bpy.data.armatures.new("rig")
    rig = bpy.data.objects.new("Rig", arm)
    bpy.context.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    to_bl = lambda p: (float(p[0]), float(-p[2]), float(p[1]))
    for n in BONES:
        R, t = W[n]
        eb = arm.edit_bones.new(n)
        eb.head = to_bl(t)
        turun = any(k in n for k in ("hip", "knee", "ankle", "shoulder", "elbow", "hand"))
        eb.tail = to_bl(t + R @ np.array([0, -0.08 if turun else 0.08, 0]))
        if Jdef[n][0]:
            eb.parent = arm.edit_bones[Jdef[n][0]]
    bpy.ops.object.mode_set(mode="OBJECT")
    ob.parent = rig
    ob.modifiers.new("rig", "ARMATURE").object = rig
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    rig.select_set(True)
    if blend:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(blend))
    bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_yup=True, export_skins=True, export_texcoords=True,
                              export_normals=True, export_materials="EXPORT", export_influence_nb=4, use_selection=True,
                              export_animations=False)
    tri = {m: 0 for m in MATERIALS}
    for poly, m in zip(me.polygons, mats):
        tri[m] += len(poly.vertices) - 2
    print("selesai", out, "| vertex", len(P), "| segitiga", sum(tri.values()), {m: c for m, c in tri.items() if c})


def aksesori(J, O, W, F, M):
    """Telinga, jambul rambut, ikat kepala, rantai: bentuk terpisah yang kaku mengikuti satu tulang."""
    from pahat import rot_x
    Rh, th = W["head"]
    hw = lambda q: th + Rh @ np.array(q, float)
    kep = dict(medan=False, relax=0.0, tulang="head", bagian="aksesori")
    for s in (-1, 1):  # telinga: cakram tipis, miring ke belakang, mengecil ke cuping
        a = s * 0.45
        A = np.array([[math.cos(a), 0, math.sin(a)], [0, 1, 0], [-math.sin(a), 0, math.cos(a)]]) @ rot_x(-0.18)
        J.gumpal(hw((s * 0.094, 0.016, 0.02)), Rh @ A, (0.011, 0.031, 0.02), nu=8, nv=5,
                 ubah=lambda q: q * np.array([1, 1, 1 + 0.25 * q[1]]) + np.array([0, 0, 0.12 * q[1]]), **kep)
    U = lambda P: np.minimum(F(P, ("torso", "kepala")), M["rambut"](P))
    c = np.array([0, 0.05, 0.012])
    rad = np.array([0.098, 0.109, 0.108]) + O["tebal_rambut"]
    if O["hair"] == "spiky":
        # (azimut dari depan, elevasi, arah ujung lokal, panjang, lebar); azimut selain 0/180 dicerminkan
        T = [(0, 62, (0, -0.75, -0.65), 0.075, 0.03), (26, 58, (0.25, -0.8, -0.55), 0.07, 0.03), (52, 50, (0.55, -0.8, -0.3), 0.065, 0.028),
             (0, 78, (0, 0.9, -0.35), 0.09, 0.04), (30, 70, (0.35, 0.85, -0.2), 0.085, 0.038),
             (180, 82, (0, 1, 0.3), 0.1, 0.042), (60, 62, (0.7, 0.7, 0.0), 0.085, 0.038),
             (95, 35, (0.9, 0.3, 0.45), 0.075, 0.034), (80, 12, (0.75, -0.25, 0.6), 0.06, 0.03),
             (150, 55, (0.4, 0.6, 0.75), 0.1, 0.042), (180, 50, (0, 0.55, 0.9), 0.11, 0.045),
             (140, 15, (0.5, 0.0, 0.9), 0.085, 0.038), (160, -12, (0.3, -0.45, 0.85), 0.07, 0.034)]
        daun = [(1, 0), (0.5, 0.9), (-0.5, 0.9), (-1, 0), (-0.5, -0.5), (0.5, -0.5)]
        for az, el, d, L, w in T:
            for s in ((1,) if az in (0, 180) else (1, -1)):
                a, e = math.radians(az), math.radians(el)
                n = np.array([s * math.sin(a) * math.cos(e), math.sin(e), -math.cos(a) * math.cos(e)])
                root = c + n * rad * 0.93
                n = unit(n / rad)
                d_ = unit(np.array([s * d[0], d[1], d[2]]))
                ctrl, tip = root + (n * 0.45 + d_ * 0.25) * L, root + (n * 0.25 + d_ * 0.85) * L
                ts = np.array([0, 0.25, 0.5, 0.75, 0.94])
                path = [hw((1 - t) ** 2 * root + 2 * t * (1 - t) * ctrl + t * t * tip) for t in ts]
                rw = w * (1 - ts ** 1.6) * np.array([0.9, 1, 0.92, 0.8, 0.9])
                J.loft(path, rw, rw * 0.6, Rh @ n, n=6, bentuk=daun, mat="rambut", **kep)
    if O["band"]:
        nb = unit(np.array([0, 1.0, -0.114]))  # dahi di atas alis, belakang tepat di pangkal ekor ikat kepala
        o = c + nb * (0.0908 - c @ nb)  # pusat cincin di bidang ikat kepala
        e1 = unit(np.cross(nb, [0, 0, 1.0]))
        e2 = np.cross(nb, e1)
        ang = 2 * math.pi * np.arange(32) / 32
        dirs = np.array([Rh @ (math.cos(t) * e1 + math.sin(t) * e2) for t in ang])
        pts = tembak(U, np.tile(hw(o), (32, 1)), dirs, 0.2) + dirs * 0.0035
        J.loft(pts, [0.0035] * 32, [0.0125] * 32, Rh @ nb, n=4, bentuk=[(1, 1), (-1, 1), (-1, -1), (1, -1)], tertutup=True, mat="ikat", **kep)
        J.gumpal(hw((0, 0.103, 0.138)), Rh, (0.032, 0.02, 0.015), nu=8, nv=4, mat="ikat", **kep)
    if O["chain"]:
        U2 = lambda P: np.minimum(F(P, ("torso", "kepala")), M["jersey"](P))
        ang = 2 * math.pi * np.arange(32) / 32
        ys = 1.5 - 0.13 * np.maximum(np.cos(ang), 0) ** 1.5
        dirs = np.stack([np.sin(ang), 0 * ang, -np.cos(ang)], 1)
        pts = tembak(U2, np.stack([0 * ang, ys, 0 * ang + 0.015], 1), dirs, 0.3) + dirs * 0.006
        J.loft(pts, [0.008] * 32, [0.008] * 32, (0, 1, 0), n=6, tertutup=True, mat="rantai", medan=False, relax=0.0, tulang="chest", bagian="aksesori")


def main():
    from pahat import Geser, sd_ellipsoid

    ap = argparse.ArgumentParser()
    ap.add_argument("who")
    ap.add_argument("out")
    ap.add_argument("--blend")
    a = ap.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:])
    O = dict(OUTFIT[a.who], nama=a.who)
    B = O["build"]
    Jdef, W = joints(B)
    F = medan_tubuh(O, W)
    M = medan_pakaian(O, W, F.grup)
    from pahat import Gabung
    M["rambut"] = Gabung(M["rambut"], F, 0.6 * O["tebal_rambut"], ("torso", "kepala"))
    J, S = bangun_tubuh(O, W, F)
    rapikan(J, F)
    nT = len(J.P)
    bag = np.array([i.get("bagian", "") for i in J.info])
    row = np.array([i.get("row", -99) for i in J.info])
    sv = np.array([i.get("s", 9.0) for i in J.info])
    eps = 1e-6
    lokal = lambda bone: (np.array(J.P[:nT]) - W[bone][1]) @ W[bone][0]
    torso = bag == "torso"
    kaki = np.char.startswith(bag, "kaki")
    lengan = np.char.startswith(bag, "lengan")

    # celana pendek: dari pinggang (tertutup jersey) sampai loop kelim di tengah paha
    pilih = (torso & (row <= 2)) | (kaki & (sv <= 0.215 + eps))
    pakaian(J, M["celana"], pilih, lambda v: "celana", "celana", bibir_fn=lambda p: p[1] < 0.9, Ftubuh=F)
    # jersey
    if O["sleeves"]:
        c, n = W["chest"][1] + np.array([0, 0.325, 0.012]), np.array([0, math.cos(0.25), -math.sin(0.25)])
        tempel_kurva(J, F, np.nonzero(torso & (row == len(ROWS) - 1))[0], lambda P: (P - c) @ n, maks=0.05)
        pilih = (torso & (row >= 1)) | (lengan & (sv <= 0.16 + eps))

        def mat_jersey(v):
            if any(lengan[i] for i in v):
                return "list" if all(lengan[i] and sv[i] >= 0.1375 - eps for i in v) else "lengan"
            return "list" if all(row[i] >= len(ROWS) - 2 for i in v) else "jersey"

        pakaian(J, M["jersey"], pilih, mat_jersey, "jersey", Ftubuh=F)
    else:
        Rc, tc = W["chest"]

        def potong(q):  # lubang lengan + lubang leher (leher diteruskan lurus ke atas agar tengkuk bersih)
            ql = q - np.array([0, 0.34, -0.03])
            ql[:, 0] /= 1 + 4 * np.maximum(ql[:, 1], 0)  # melebar ke atas mengikuti trapezius
            ql[:, 1] = np.minimum(ql[:, 1], 0)
            return np.minimum.reduce([sd_ellipsoid(q - np.array([s * 0.232 * B, 0.2, 0]), (0.088 * B, 0.15, 0.14)) for s in (-1, 1)]
                                     + [sd_ellipsoid(ql, (0.1 * B, 0.075, 0.2))])

        g = potong(lokal("chest"))
        kurva = lambda P: potong((P - tc) @ Rc)

        pakaian(J, M["jersey"], torso & (row >= 1) & (g > 0), lambda v: "jersey", "jersey", Ftubuh=F, kurva=kurva,
                rapat_fn=lambda P: ss(0.2, 0.29, ((P - tc) @ Rc)[:, 1]))  # kerah dan tali bahu menempel di kulit
    # rambut: tempurung kepala di atas garis rambut
    q = lokal("head")
    kh = 0.088 if O["hair"] == "spiky" else 0.098
    Rh, th = W["head"]

    def garis(P):  # garis rambut: dahi, lewat atas telinga, turun ke tengkuk
        q = (P - th) @ Rh
        # dahi mendatar, turun di depan telinga (cambang), lalu mendatar lagi di tengkuk
        return -(q[:, 1] - (kh - 0.14 * ss(-0.045, 0.02, q[:, 2])))

    pakaian(J, M["rambut"], (bag == "kepala") & (garis(np.array(J.P[:nT])) < 0), lambda v: "rambut", "rambut", Ftubuh=F, kurva=garis, relax=0.2,
            rapat_fn=(lambda P: np.ones(len(P))) if O["hair"] == "buzz" else None)
    if O["wrist"]:
        pakaian(J, Geser(F, 0.004), (bag == "lenganL") & (sv >= 0.495 - eps) & (sv <= 0.52 + eps), lambda v: "ikat", "gelang",
                Ftubuh=F, relax=0.0)
    aksesori(J, O, W, F, M)
    arah_sisi(J, F)
    Wt = bobot(J, W)
    # normal dari pahatan (gradien medan), bukan dari sisi jala: bayangan toon halus dan bersih
    P = np.array(J.P)
    N = np.full_like(P, np.nan)
    med = np.array([i.get("medan", True) for i in J.info])
    kn = np.array([i.get("kain") or "" for i in J.info])
    N[med & (kn == "")] = F.normal(P[med & (kn == "")])
    for nama, Fk in (("celana", M["celana"]), ("jersey", M["jersey"]), ("rambut", M["rambut"]), ("gelang", F)):
        sel = med & (kn == nama)
        if sel.any():
            N[sel] = Fk.normal(P[sel])
    # normal wajah dicampur ke bentuk elips sederhana: bayangan toon di wajah jadi satu bidang bersih
    Rh, th = W["head"]
    q = (P - th) @ Rh
    wf = 0.85 * ss(-0.02, -0.06, q[:, 2]) * ss(-0.1, -0.075, q[:, 1]) * ((np.array([i.get("bagian") for i in J.info]) == "kepala") & (kn == ""))
    e = unit((q - np.array([0, -0.005, 0.0])) / np.array([0.09, 0.12, 0.1]) ** 2) @ Rh.T
    sel = wf > 0
    N[sel] = unit((1 - wf[sel, None]) * N[sel] + wf[sel, None] * e[sel])
    ekspor(J, O, W, Jdef, Wt, N, a.out, a.blend)


if __name__ == "__main__":
    main()
