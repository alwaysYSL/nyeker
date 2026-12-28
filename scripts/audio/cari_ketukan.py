import subprocess, numpy as np
SR = 44100
def load(path):
    raw = subprocess.run(["./ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.float32).astype(np.float64)
def flux(m, n=1024, hop=64, lo=30, hi=200):
    w = np.hanning(n)
    fr = np.lib.stride_tricks.sliding_window_view(m, n)[::hop] * w
    S = np.abs(np.fft.rfft(fr, axis=1)); f = np.fft.rfftfreq(n, 1 / SR)
    L = np.log1p(S[:, (f >= lo) & (f <= hi)] * 10).sum(1)
    d = np.maximum(np.diff(L, prepend=L[0]), 0)
    return d, hop / SR, n / 2 / SR  # center offset
def fold(path, bpms, t_from, t_to):
    m = load(path)[int(t_from * SR):int(t_to * SR)]
    d, dt, c = flux(m)
    t = np.arange(len(d)) * dt + c + t_from
    out = []
    for bpm in bpms:
        beat = 60 / bpm
        bins = 240
        ph = ((t % beat) / beat * bins).astype(int) % bins
        h = np.bincount(ph, weights=d, minlength=bins)
        h = np.convolve(np.r_[h[-3:], h, h[:3]], np.ones(5) / 5, "same")[3:-3]
        i = int(np.argmax(h)); sharp = h[i] / h.mean()
        out.append((sharp, bpm, i / bins * beat))
    return sorted(out, reverse=True)[:3]
for path, base, a, b in [("dl/new_factory_129bpm.ogg", 129, 74.0, 126.0), ("dl/welcome_mix_110bpm.ogg", 110, 262.0, 318.0)]:
    res = fold(path, np.arange(base - 0.3, base + 0.3001, 0.005), a, b)
    print(path, [(round(s, 2), round(bp, 3), round(p, 4)) for s, bp, p in res])
