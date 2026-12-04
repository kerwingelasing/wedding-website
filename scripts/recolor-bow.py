# Recolors the satin bow photo (Pixabay 9618074, Pixabay Content License: free for commercial use,
# no credit needed) into the three site looks, keeping its folds and fabric texture. The source PNG
# is not committed; download it from https://pixabay.com/illustrations/bow-red-ribbon-satin-silk-gift-9618074/
# Usage: python -I scripts/recolor-bow.py <bow-9618074_1280.png> src/images
import sys
import numpy as np
from PIL import Image

src, out_dir = sys.argv[1], sys.argv[2]
im = Image.open(src).convert('RGBA')
a = np.asarray(im).astype(np.float32) / 255.0
rgb, alpha = a[..., :3], a[..., 3]

# Light and shadow without the hue: for a red bow the red channel carries the shading,
# and green/blue add the bright highlights.
value = 0.7 * rgb[..., 0] + 0.3 * np.maximum(rgb[..., 1], rgb[..., 2]) * 2.2
mask = alpha > 0.5
lo, hi = np.percentile(value[mask], [2, 99.5])
t = np.clip((value - lo) / (hi - lo), 0, 1) ** 0.85   # slightly lift the mid-tones: soft, pale fabric

def hexrgb(h):
    h = h.lstrip('#'); return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], np.float32) / 255.0

# shadow -> mid -> highlight for each look (matches the site's ribbon colors)
LOOKS = {
    'blush':     ['#B07C72', '#E8BFB3', '#FFF5F1'],
    'champagne': ['#A3814F', '#E3CCA2', '#FFF9EE'],
    'ivory':     ['#9E9888', '#E6E2D5', '#FFFFFF'],
}

# Crop to the bow with a small margin.
ys, xs = np.where(alpha > 0.02)
pad = 12
y0, y1 = max(ys.min() - pad, 0), min(ys.max() + pad, alpha.shape[0])
x0, x1 = max(xs.min() - pad, 0), min(xs.max() + pad, alpha.shape[1])

for name, (s, m, h) in LOOKS.items():
    s, m, h = hexrgb(s), hexrgb(m), hexrgb(h)
    tt = t[..., None]
    col = np.where(tt < 0.5, s + (m - s) * (tt / 0.5), m + (h - m) * ((tt - 0.5) / 0.5))
    out = np.concatenate([col, alpha[..., None]], axis=-1)[y0:y1, x0:x1]
    img = Image.fromarray((out * 255).round().astype(np.uint8), 'RGBA')
    w = 760
    img = img.resize((w, round(img.height * w / img.width)), Image.LANCZOS)
    path = f'{out_dir}/bow-{name}.webp'
    img.save(path, 'WEBP', quality=82, method=6)
    print(name, img.size, path)
