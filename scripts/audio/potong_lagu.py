import subprocess, json, re, numpy as np
FF = "./ffmpeg"
def loud(src, ss, t, extra=""):
    p = subprocess.run([FF, "-hide_banner", "-ss", str(ss), "-t", str(t), "-i", src, "-af", (extra + "," if extra else "") + "loudnorm=print_format=json", "-f", "null", "-"], capture_output=True, text=True).stderr
    j = json.loads(re.findall(r"\{[^{}]*\}", p, re.S)[-1]); return float(j["input_i"]), float(j["input_tp"])
def enc(src, ss, t, out, target, ch=2, br="128k", af=""):
    i, tp = loud(src, ss, t, af)
    gain = min(target - i, -1.0 - tp)  # jangan sampai puncak lewat -1 dBTP
    filt = (af + "," if af else "") + f"volume={gain:.2f}dB"
    subprocess.run([FF, "-v", "error", "-y", "-ss", str(ss), "-t", str(t), "-i", src, "-af", filt, "-ac", str(ch), "-ar", "44100", "-c:a", "libmp3lame", "-b:a", br, out], check=True)
    print(out, f"in {i:.1f} LUFS tp {tp:.1f} -> gain {gain:+.1f} dB")
PRE, POST = 0.05, 0.5
beat129 = 60 / 129; beat100 = 0.6
# loop balapan: 8 birama 129 BPM mulai 74.417 s
enc("dl/new_factory_129bpm.ogg", 74.417 - PRE, 32 * beat129 + PRE + POST, "out/balapan-129.mp3", -15)
# loop menu: 16 birama 100 BPM mulai 58.060 s
enc("dl/night_club_chill_100bpm.ogg", 58.060 - PRE, 64 * beat100 + PRE + POST, "out/menu-100.mp3", -17, br="112k")
G = "crowd/Gregor Quendel - Free Crowd Cheering Sounds - MP3/Gregor Quendel - Crowd Cheering Sounds - "
# sorakan: potongan pendek dengan fade
enc(G + "04 - Strong cheering - II - Short.mp3", 0.0, 4.5, "out/sorak-pendek.mp3", -17, ch=1, br="80k", af="afade=t=in:d=0.04,afade=t=out:st=3.2:d=1.3")
enc(G + "03 - Strong cheering - I.mp3", 0.0, 7.0, "out/sorak-menang.mp3", -16, ch=1, br="80k", af="afade=t=in:d=0.04,afade=t=out:st=4.5:d=2.5")
