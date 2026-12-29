# Jala (mesh) quad yang disusun manual: cincin, jembatan antar-cincin, tutup kisi, loft sepanjang jalur.
import numpy as np


class Jala:
    def __init__(self):
        self.P = []     # posisi
        self.info = []  # per vertex: dict(bagian, relax, medan, ...)
        self.F = []     # per sisi: dict(v=(a, b, c, d), mat, dalam | arah)

    def v(self, p, **info):
        self.P.append(np.array(p, float))
        self.info.append(info)
        return len(self.P) - 1

    def vs(self, pts, **info):
        return [self.v(p, **info) for p in pts]

    def f(self, *v, mat="kulit", **hint):
        if len(set(v)) >= 3:
            self.F.append(dict(v=tuple(v), mat=mat, **hint))

    def jembatan(self, A, B, **kw):
        """Quad di antara dua cincin tertutup yang sama panjang."""
        n = len(A)
        for i in range(n):
            self.f(A[i], A[(i + 1) % n], B[(i + 1) % n], B[i], **kw)

    def pita(self, A, B, **kw):
        """Quad di antara dua baris terbuka yang sama panjang."""
        for i in range(len(A) - 1):
            self.f(A[i], A[i + 1], B[i + 1], B[i], **kw)

    def tutup(self, loop, w, h, mulai=0, **kw):
        """Tutup cincin 2(w+h) vertex dengan kisi w x h quad (tanpa kutub). Sudut pertama di loop[mulai].
        Posisi vertex dalam = interpolasi Coons dari tepi. Mengembalikan indeks vertex dalam."""
        n = len(loop)
        assert n == 2 * (w + h), (n, w, h)
        L = [loop[(mulai + i) % n] for i in range(n)]
        g = [[None] * (w + 1) for _ in range(h + 1)]
        for i in range(w + 1):
            g[0][i] = L[i]
            g[h][i] = L[2 * w + h - i]
        for j in range(h + 1):
            g[j][w] = L[w + j]
            g[j][0] = L[(2 * w + 2 * h - j) % n]
        P = self.P
        baru = []
        for j in range(1, h):
            for i in range(1, w):
                u, t = i / w, j / h
                p = ((1 - t) * P[g[0][i]] + t * P[g[h][i]] + (1 - u) * P[g[j][0]] + u * P[g[j][w]]
                     - ((1 - u) * (1 - t) * P[g[0][0]] + u * (1 - t) * P[g[0][w]] + (1 - u) * t * P[g[h][0]] + u * t * P[g[h][w]]))
                g[j][i] = self.v(p, **{k: v for k, v in kw.items() if k not in ("mat", "dalam", "arah")})
                baru.append(g[j][i])
        fk = {k: v for k, v in kw.items() if k in ("mat", "dalam", "arah")}
        for j in range(h):
            for i in range(w):
                self.f(g[j][i], g[j][i + 1], g[j + 1][i + 1], g[j + 1][i], **fk)
        return baru

    def loft(self, pts, rw, rt, atas, n=8, bentuk=None, tutup_ujung=True, tertutup=False, skala_miter=True, **kw):
        """Tabung sepanjang jalur pts. rw/rt: setengah lebar/tebal per titik. atas: arah acuan sumbu tebal.
        bentuk: daftar n pasangan (cx, cy) penampang satuan. Mengembalikan daftar cincin (indeks vertex)."""
        pts = np.array(pts, float)
        m = len(pts)
        if bentuk is None:
            bentuk = [(np.cos(2 * np.pi * i / n), np.sin(2 * np.pi * i / n)) for i in range(n)]
        vk = {k: v for k, v in kw.items() if k not in ("mat",)}
        fk = {k: v for k, v in kw.items() if k in ("mat",)}
        rings = []
        up = np.array(atas, float)
        for i in range(m):
            a, b = pts[(i - 1) % m] if (tertutup or i > 0) else pts[i], pts[(i + 1) % m] if (tertutup or i < m - 1) else pts[i]
            t = (b - a) / np.linalg.norm(b - a)
            up = up - (up @ t) * t
            up /= np.linalg.norm(up)
            side = np.cross(t, up)
            rings.append([self.v(pts[i] + side * rw[i] * cx + up * rt[i] * cy, **vk) for cx, cy in bentuk])
        for i in range(m - 1 + (1 if tertutup else 0)):
            self.jembatan(rings[i], rings[(i + 1) % m], dalam=0.5 * (pts[i] + pts[(i + 1) % m]), **fk)
        if tutup_ujung and not tertutup:
            c = self.v(pts[-1] + (pts[-1] - pts[-2]) / np.linalg.norm(pts[-1] - pts[-2]) * min(rw[-1], rt[-1]) * 0.6, **vk)
            R = rings[-1]
            if n % 2 == 0:
                for i in range(0, n, 2):
                    self.f(R[i], R[(i + 1) % n], R[(i + 2) % n], c, dalam=pts[-1], **fk)
            else:
                for i in range(n):
                    self.f(R[i], R[(i + 1) % n], c, dalam=pts[-1], **fk)
        return rings

    def tetangga(self):
        nb = [set() for _ in self.P]
        for f in self.F:
            v = f["v"]
            for i in range(len(v)):
                a, b = v[i], v[(i + 1) % len(v)]
                nb[a].add(b)
                nb[b].add(a)
        return nb

    def gumpal(self, c, A, r, nu=8, nv=5, ubah=None, **kw):
        """Gumpalan elips kecil (telinga, simpul): cincin lintang + dua kutub. A: basis 3x3 (kolom), r: jari-jari.
        ubah(q) mengubah titik satuan sebelum diskalakan."""
        vk = {k: v for k, v in kw.items() if k != "mat"}
        fk = {k: v for k, v in kw.items() if k == "mat"}
        c, A, r = np.array(c, float), np.array(A, float), np.array(r, float)

        def titik(q):
            q = np.array(q, float)
            if ubah is not None:
                q = ubah(q)
            return self.v(c + A @ (q * r), **vk)

        top, bot = titik((0, 1, 0)), titik((0, -1, 0))
        rings = []
        for j in range(1, nv):
            th = np.pi * j / nv
            rings.append([titik((np.sin(th) * np.cos(2 * np.pi * i / nu), np.cos(th), np.sin(th) * np.sin(2 * np.pi * i / nu))) for i in range(nu)])
        for i in range(nu):
            self.f(top, rings[0][i], rings[0][(i + 1) % nu], dalam=c, **fk)
            self.f(bot, rings[-1][(i + 1) % nu], rings[-1][i], dalam=c, **fk)
        for a, b in zip(rings, rings[1:]):
            self.jembatan(a, b, dalam=c, **fk)
