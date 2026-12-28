import subprocess, numpy as np, wave
SR = 22050
FF = "./ffmpeg"
def write_wav(path, x, sr=SR):
    x = np.clip(x, -1, 1); d = (x * 32767).astype("<i2")
    with wave.open(path, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr); w.writeframes(d.tobytes())
def load(path, sr=SR):
    raw = subprocess.run([FF, "-v", "error", "-i", path, "-ac", "1", "-ar", str(sr), "-f", "f32le", "-"], capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.float32).astype(np.float64)
def norm(x, peak=0.7):
    return x / (np.abs(x).max() + 1e-9) * peak
def fade(x, fin=0.002, fout=0.01):
    n = len(x); a = min(int(fin * SR), n // 4); b = min(int(fout * SR), n // 3)
    e = np.ones(n); e[:a] = np.linspace(0, 1, a); e[n - b:] = np.linspace(1, 0, b); return x * e
rng = np.random.default_rng(7)
def bandnoise(n, lo, hi):
    X = np.fft.rfft(rng.standard_normal(n)); f = np.fft.rfftfreq(n, 1 / SR); X[(f < lo) | (f > hi)] = 0; return np.fft.irfft(X, n)
t = np.arange(int(0.12 * SR)) / SR
# ketukan pemandu: rimshot pendek (nada 1,9 kHz + noise 2-6 kHz), meluruh 25 ms
tik = 0.6 * np.sin(2 * np.pi * 1900 * t) * np.exp(-t / 0.018) + 0.5 * bandnoise(len(t), 2000, 6000) * np.exp(-t / 0.008)
write_wav("out/tik.wav", fade(norm(tik, 0.6), 0.001, 0.03))
# langkah kaki telanjang: tepukan kulit + debam rendah
t2 = np.arange(int(0.14 * SR)) / SR
slap = 0.8 * bandnoise(len(t2), 800, 3500) * np.exp(-t2 / 0.012) + 0.6 * np.sin(2 * np.pi * (70 + 60 * np.exp(-t2 / 0.02)) * t2) * np.exp(-t2 / 0.05)
write_wav("out/langkah.wav", fade(norm(slap, 0.55), 0.001, 0.04))
# bunyi antarmuka Kenney (CC0): konversi ke WAV mono, buang hening di awal
K = "kui/Audio/"
for src, dst, pk in [("confirmation_001", "pas", 0.45), ("select_002", "oke", 0.35), ("error_004", "meleset", 0.4), ("drop_002", "kesandung", 0.55), ("click_003", "klik", 0.4), ("tick_002", "hitung", 0.5), ("maximize_004", "mulai", 0.5), ("bong_001", "kalah", 0.5)]:
    x = load(K + src + ".ogg")
    i = np.argmax(np.abs(x) > 0.02 * np.abs(x).max())  # hening di depan dibuang supaya tidak telat
    write_wav(f"out/{dst}.wav", fade(norm(x[max(0, i - 20):], pk), 0.001, 0.01))
# riuh penonton (CC-BY 4.0, Gregor Quendel): loop 20 dtk tanpa sambungan (crossfade 2 dtk)
G = "crowd/Gregor Quendel - Free Crowd Cheering Sounds - MP3/Gregor Quendel - Crowd Cheering Sounds - "
SR2 = 32000
amb = load(G + "10 - Ambience.mp3", SR2)[int(3 * SR2):int(25 * SR2)]
X = 2 * SR2; body = amb[X:].copy(); w = np.linspace(0, 1, X)
body[-X:] = body[-X:] * np.cos(w * np.pi / 2) + amb[:X] * np.sin(w * np.pi / 2)
write_wav("out/riuh.wav", norm(body, 0.5), SR2)
subprocess.run([FF, "-v", "error", "-y", "-i", "out/riuh.wav", "-c:a", "libmp3lame", "-b:a", "64k", "out/riuh.mp3"], check=True)
print("ok")
