# -*- coding: utf-8 -*-
"""Genera el logo de akuosplash en PNG 130x59 para Transbank Webpay.
Fuente: public/akuosplash/logo.png (1408x768 RGBA) = icono (banda superior) + wordmark (banda inferior).
El logo completo en vertical queda con wordmark ilegible a 49x59, asi que se entregan:
  1) ICONO (emblema cuadrado) -> 57x59 centrado en 130x59  (primario, llena el alto)
  2) WORDMARK (texto horizontal) -> 130x15 centrado en 130x59 (alternativa, llena el ancho)
Ambos PNG RGBA transparentes, optimizados.
"""
from PIL import Image
import os

SRC = "/home/z/my-project/public/akuosplash/logo.png"
DL = "/home/z/my-project/download"
TW, TH = 130, 59

full = Image.open(SRC).convert("RGBA")
W, H = full.size
alpha = full.split()[-1]
pxa = alpha.load()

# detectar bandas horizontales de contenido
rows = [sum(1 for x in range(W) if pxa[x, y] > 10) for y in range(H)]
bands, start = [], None
for y, c in enumerate(rows):
    if c > 20 and start is None:
        start = y
    elif c <= 20 and start is not None:
        bands.append((start, y - 1)); start = None
if start is not None:
    bands.append((start, H - 1))
print(f"bandas detectadas: {bands}")

# bbox exacto de cada banda
def band_bbox(y0, y1):
    crop = full.crop((0, y0, W, y1 + 1))
    bb = crop.split()[-1].getbbox()
    if not bb:
        return None
    return (bb[0] + 0, y0 + bb[1], bb[2] + 0, y0 + bb[3])  # (x0,y0,x1,y1) en coords full

def fit_into(content, name):
    cw, ch = content.size
    scale = min(TW / cw, TH / ch)
    nw, nh = max(1, round(cw * scale)), max(1, round(ch * scale))
    resized = content.resize((nw, nh), Image.LANCZOS)
    canvas = Image.new("RGBA", (TW, TH), (0, 0, 0, 0))
    canvas.paste(resized, ((TW - nw) // 2, (TH - nh) // 2), resized)
    out = os.path.join(DL, name)
    canvas.save(out, "PNG", optimize=True)
    # verificar
    o = Image.open(out)
    h = o.split()[-1].histogram()
    content_px = sum(h[1:])
    print(f"  -> {name}: {o.size} {o.mode}  contenido {content_px}/{TW*TH}={content_px/(TW*TH)*100:.1f}%  bbox={o.getbbox()}  {os.path.getsize(out)}B")
    return out

results = []
# 1) ICONO (banda 0, la superior = emblema cuadrado)
if len(bands) >= 1:
    bb = band_bbox(*bands[0])
    icon = full.crop(bb)
    print(f"icono: bbox={bb} size={icon.size} aspect={icon.size[0]/icon.size[1]:.3f}")
    results.append(fit_into(icon, "akuosplash-logo-130x59.png"))

# 2) WORDMARK (banda 1, la inferior = texto horizontal ancho)
if len(bands) >= 2:
    bb = band_bbox(*bands[1])
    wm = full.crop(bb)
    print(f"wordmark: bbox={bb} size={wm.size} aspect={wm.size[0]/wm.size[1]:.3f}")
    results.append(fit_into(wm, "akuosplash-logo-130x59-wordmark.png"))

print("\narchivos:", *results, sep="\n  ")
