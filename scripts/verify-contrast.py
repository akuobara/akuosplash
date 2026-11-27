# -*- coding: utf-8 -*-
"""Verifica el contraste real de las tablas muestreando pixeles del PDF renderizado."""
import subprocess, os, glob
from PIL import Image
from collections import Counter

PDF = "/home/z/my-project/download/Certificacion_Webpay_Plus_Evidencia.pdf"
OUT = "/tmp/render2"
os.makedirs(OUT, exist_ok=True)
for f in glob.glob(f"{OUT}/*"):
    os.remove(f)
# render pages 3 (summary+tech) and 4 (first detail table) at 100 DPI
subprocess.run(["pdftoppm", "-r", "100", "-png", "-f", "3", "-l", "5", PDF, f"{OUT}/page"], check=True)

DPI = 100
def pt_to_px(pt): return int(pt * DPI / 72)

def classify(c):
    r, g, b = c
    if r > 250 and g > 250 and b > 250: return "white"
    if r < 130 and g < 120 and b < 90: return "DARK_BROWN(HEADER_FILL~#5a5136)"
    if 220 <= r <= 245 and 220 <= g <= 245 and 210 <= b <= 240: return "LIGHT_BEIGE(CARD_BG~#ececea)"
    if r < 60 and g < 60 and b < 60: return "dark_text"
    return f"other({r},{g},{b})"

# detail_table label column: x from 72pt to 202pt (col 0 = 130pt wide)
for pg in [3, 4, 5]:
    files = glob.glob(f"{OUT}/page*{pg:02d}*.png") or glob.glob(f"{OUT}/page*{pg}*.png")
    if not files:
        print(f"page {pg}: NO FILE"); continue
    im = Image.open(files[0]).convert("RGB")
    w, h = im.size
    print(f"\n=== page {pg}  ({w}x{h} px) ===")
    # sample label column region x=72pt..202pt, full height
    x0, x1 = pt_to_px(72), pt_to_px(202)
    buckets = Counter()
    sample_colors = Counter()
    step = 3
    for y in range(0, h, step):
        for x in range(x0, x1, step):
            c = im.getpixel((x, y))
            buckets[classify(c)] += 1
            sample_colors[c] += 1
    print("  label-column pixel buckets (x=72..202pt):")
    for k, v in buckets.most_common():
        print(f"    {k:40s} {v}")
    print("  top 5 exact colors in label column:")
    for c, v in sample_colors.most_common(5):
        print(f"    rgb{c}  #{c[0]:02x}{c[1]:02x}{c[2]:02x}  n={v}")
