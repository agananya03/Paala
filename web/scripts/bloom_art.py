"""Generates Bloom's artwork: python scripts/bloom_art.py public/bloom (from web/). Deterministic: same files every run."""
import math, random, sys
from pathlib import Path

OUT = Path(sys.argv[1])
INK, MUST, LIME, ICE, CORAL = "#f4f2ec", "#ffcf3d", "#c8f25f", "#9be7ff", "#ff5d73"
W, H = 1600, 1000

def doc(body, defs="", bg=True):
    base = (f'<rect width="{W}" height="{H}" fill="url(#bg)"/>' if bg else "")
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" preserveAspectRatio="xMidYMid slice">
<style>
.tw{{animation:tw 4s ease-in-out infinite}}.tw2{{animation:tw 6s ease-in-out infinite reverse}}
.pulse{{animation:pu 2.6s ease-in-out infinite}}.drift{{animation:dr 9s ease-in-out infinite}}
@keyframes tw{{50%{{opacity:.25}}}}@keyframes pu{{50%{{opacity:.35}}}}@keyframes dr{{50%{{transform:translateY(-14px)}}}}
@media (prefers-reduced-motion:reduce){{*{{animation:none!important}}}}
</style>
<defs>
<radialGradient id="bg" cx="50%" cy="110%" r="95%"><stop offset="0" stop-color="#1c1424"/><stop offset=".55" stop-color="#090b16"/><stop offset="1" stop-color="#04050b"/></radialGradient>
<filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="7" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
<filter id="soft"><feGaussianBlur stdDeviation="28"/></filter>
{defs}
</defs>
{base}
{body}
</svg>'''

def stars(rng, n, ymax, cls=True):
    out = []
    for i in range(n):
        x, y = rng.uniform(0, W), rng.uniform(0, ymax)
        r = rng.choice([0.8, 1, 1.2, 1.6, 2.2])
        o = rng.uniform(.35, .95)
        c = ' class="tw"' if cls and i % 3 == 0 else (' class="tw2"' if cls and i % 5 == 0 else "")
        out.append(f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{r}" fill="#fff" opacity="{o:.2f}"{c}/>')
    return "\n".join(out)

def corners(x, y, w, h, c=MUST, l=34, o=.8):
    p = []
    for cx, cy, dx, dy in ((x, y, 1, 1), (x + w, y, -1, 1), (x, y + h, 1, -1), (x + w, y + h, -1, -1)):
        p.append(f'<path d="M{cx} {cy + dy*l}V{cy}H{cx + dx*l}" fill="none" stroke="{c}" stroke-width="2" opacity="{o}"/>')
    return "\n".join(p)

def flower(x, y, s, c=MUST, o=1):
    """A four-petal mustard flower (Brassica petals sit in a cross)."""
    petals = "".join(
        f'<ellipse cx="0" cy="{-s*0.62:.1f}" rx="{s*0.36:.1f}" ry="{s*0.6:.1f}" transform="rotate({a})"/>' for a in (0, 90, 180, 270))
    return f'<g transform="translate({x:.0f} {y:.0f}) rotate(45)" fill="{c}" opacity="{o:.2f}">{petals}<circle r="{s*0.22:.1f}" fill="#fff4c2"/></g>'

def rows(vx, vy, ybot, n, spread, color, op):
    out = []
    for i in range(n + 1):
        x = -spread + (W + 2*spread) * i / n
        out.append(f'<line x1="{vx}" y1="{vy}" x2="{x:.0f}" y2="{ybot}" stroke="{color}" stroke-opacity="{op}" stroke-width="1.2"/>')
    k = 0
    y = vy + 6
    while y < ybot:
        out.append(f'<line x1="0" y1="{y:.0f}" x2="{W}" y2="{y:.0f}" stroke="{color}" stroke-opacity="{op*0.55:.2f}" stroke-width="1"/>')
        k += 1
        y = vy + 6 * (1.32 ** k)
    return "\n".join(out)

def write(name, svg):
    (OUT / name).write_text(svg, encoding="utf-8")
    print(name, len(svg) // 1024, "KB")

# 1. Dusk: the field at 5 PM, rows to the horizon, first stars, mustard in bloom.
rng = random.Random(7)
hz = 610
body = [stars(rng, 90, hz - 60),
        f'<ellipse cx="800" cy="{hz+40}" rx="900" ry="150" fill="#ff8c42" opacity=".28" filter="url(#soft)"/>',
        f'<ellipse cx="800" cy="{hz+10}" rx="520" ry="70" fill="{MUST}" opacity=".22" filter="url(#soft)"/>',
        f'<path d="M0 {hz} C220 {hz-26} 380 {hz-8} 560 {hz-18} S900 {hz-40} 1100 {hz-14} S1450 {hz-30} 1600 {hz-10} V{H} H0Z" fill="#05060d"/>',
        f'<clipPath id="ground"><rect y="{hz}" width="{W}" height="{H-hz}"/></clipPath>',
        f'<g clip-path="url(#ground)">{rows(800, hz-14, H, 40, 1400, MUST, .2)}</g>']
for k in range(150):
    t = rng.random() ** 1.7
    y = hz + 10 + t * (H - hz - 10)
    x = 800 + (rng.random() - .5) * (300 + t * 2600)
    body.append(flower(x, y, 2 + t * 13, MUST, .35 + .6 * t))
body.append(f'<line x1="0" y1="{hz+120}" x2="{W}" y2="{hz+120}" stroke="{ICE}" stroke-width="1.5" stroke-dasharray="10 12" opacity=".55" class="pulse"/>')
write("dusk.svg", doc("\n".join(body)))

# 2. Mustard: one raceme lit like a specimen.
rng = random.Random(11)
body = [stars(rng, 40, H, False), f'<circle cx="800" cy="430" r="330" fill="{MUST}" opacity=".10" filter="url(#soft)"/>',
        f'<path d="M800 1000 C790 820 815 640 800 300" stroke="{LIME}" stroke-width="5" fill="none" opacity=".85"/>']
for i, (dy, side) in enumerate([(820, -1), (740, 1), (660, -1), (585, 1), (520, -1), (460, 1)]):
    x2, y2 = 800 + side * (150 - i * 14), dy - 90
    body.append(f'<path d="M800 {dy} Q{800+side*70} {dy-30} {x2} {y2}" stroke="{LIME}" stroke-width="3" fill="none" opacity=".7"/>')
    body.append(f'<g filter="url(#glow)">{flower(x2, y2, 30 - i*1.5)}</g>')
for (x, y, s) in [(800, 280, 34), (770, 330, 26), (835, 345, 24), (790, 385, 22), (745, 250, 18), (858, 260, 18), (805, 215, 14)]:
    body.append(f'<g filter="url(#glow)">{flower(x, y, s)}</g>')
for k in range(40):
    a, d = rng.uniform(0, 6.28), rng.uniform(80, 420)
    body.append(f'<circle class="{"drift" if k%2 else "tw"}" cx="{800+math.cos(a)*d:.0f}" cy="{400+math.sin(a)*d*0.8:.0f}" r="{rng.uniform(1.5,3.5):.1f}" fill="{MUST}" opacity="{rng.uniform(.3,.8):.2f}"/>')
body.append(corners(470, 140, 660, 760))
write("mustard.svg", doc("\n".join(body)))

# 3. Frost: an ice crystal forming over a flower bud.
rng = random.Random(3)
cx, cy, R = 800, 470, 300
arms = []
for a in range(0, 360, 60):
    arm = [f'<line x1="0" y1="0" x2="0" y2="{-R}"/>']
    for f in (.35, .55, .75):
        L = R * (0.32 - f * 0.18)
        arm.append(f'<path d="M{-L:.0f} {-R*f-L*0.7:.0f} L0 {-R*f:.0f} L{L:.0f} {-R*f-L*0.7:.0f}"/>')
    arms.append(f'<g transform="rotate({a})">{"".join(arm)}</g>')
body = [stars(rng, 50, H, True), f'<circle cx="{cx}" cy="{cy}" r="{R+40}" fill="{ICE}" opacity=".10" filter="url(#soft)"/>',
        f'<g transform="translate({cx} {cy})" stroke="{ICE}" stroke-width="5" stroke-linecap="round" fill="none" filter="url(#glow)">{"".join(arms)}<polygon points="{" ".join(f"{math.cos(math.radians(t))*60:.0f},{math.sin(math.radians(t))*60:.0f}" for t in range(30,390,60))}" /></g>',
        f'<g filter="url(#glow)">{flower(cx, cy, 26, MUST)}</g>']
for k in range(70):
    a, d = rng.uniform(0, 6.28), rng.uniform(R * .9, R * 1.9)
    body.append(f'<circle class="tw2" cx="{cx+math.cos(a)*d:.0f}" cy="{cy+math.sin(a)*d*.7:.0f}" r="{rng.uniform(1,3):.1f}" fill="{ICE}" opacity="{rng.uniform(.3,.8):.2f}"/>')
body.append(f'<circle cx="{cx}" cy="{cy}" r="390" fill="none" stroke="#ffffff1c" stroke-width="8"/>')
body.append(f'<circle cx="{cx}" cy="{cy}" r="390" fill="none" stroke="{ICE}" stroke-width="8" stroke-linecap="round" stroke-dasharray="1700 2451" transform="rotate(-90 {cx} {cy})" opacity=".85"/>')
for t in range(0, 360, 15):
    r1, r2 = (402, 420) if t % 45 == 0 else (404, 412)
    a = math.radians(t)
    body.append(f'<line x1="{cx+math.cos(a)*r1:.0f}" y1="{cy+math.sin(a)*r1:.0f}" x2="{cx+math.cos(a)*r2:.0f}" y2="{cy+math.sin(a)*r2:.0f}" stroke="{ICE}" stroke-opacity=".5" stroke-width="2"/>')
body.append(corners(340, 40, 920, 860, ICE))
write("frost.svg", doc("\n".join(body)))

# 4. Land: contour map; cold air drains into the low field.
rng = random.Random(5)
body = []
for i in range(14):
    r = 90 + i * 70
    pts = []
    for t in range(0, 361, 10):
        a = math.radians(t)
        rr = r * (1 + .12 * math.sin(3 * a + i * .7) + .07 * math.cos(5 * a + i))
        pts.append(f"{1000 + math.cos(a)*rr*1.3:.0f},{560 + math.sin(a)*rr*.8:.0f}")
    body.append(f'<polygon points="{" ".join(pts)}" fill="none" stroke="{ICE}" stroke-opacity="{.32 - i*.016:.2f}" stroke-width="1.4"/>')
body.insert(0, f'<ellipse cx="1000" cy="560" rx="260" ry="150" fill="{ICE}" opacity=".26" filter="url(#soft)"/>')
for gx in range(-2, 10):
    for gy in range(-1, 6):
        x, y = 200 + gx * 150 + gy * 40, 180 + gy * 140
        if rng.random() < .55:
            body.append(f'<polygon points="{x},{y} {x+140},{y+10} {x+150},{y+130} {x+8},{y+124}" fill="{MUST}" fill-opacity="{rng.uniform(.02,.09):.2f}" stroke="{MUST}" stroke-opacity=".28" stroke-width="1"/>')
for k in range(9):
    a = math.radians(k * 40 + 10)
    x0, y0 = 1000 + math.cos(a) * 620, 560 + math.sin(a) * 380
    x1, y1 = 1000 + math.cos(a) * 230, 560 + math.sin(a) * 140
    body.append(f'<path d="M{x0:.0f} {y0:.0f} L{x1:.0f} {y1:.0f}" stroke="{ICE}" stroke-width="2" stroke-dasharray="4 14" opacity=".55" class="pulse"/>')
body.append(f'<g transform="translate(1000 470)" filter="url(#glow)"><path d="M0 0 C-34 -40 -34 -84 0 -94 C34 -84 34 -40 0 0Z" fill="{MUST}"/><circle cy="-62" r="13" fill="#04050b"/></g>')
body.append(f'<circle cx="1000" cy="560" r="16" fill="none" stroke="{MUST}" stroke-width="3" class="pulse"/>')
write("land.svg", doc("\n".join(body)))

# 5. Farmer: the phone that rings at dusk, a Hindi voice line.
rng = random.Random(9)
body = [stars(rng, 50, H, True), f'<circle cx="800" cy="500" r="300" fill="{MUST}" opacity=".10" filter="url(#soft)"/>']
for i, r in enumerate((260, 340, 420)):
    body.append(f'<circle cx="800" cy="500" r="{r}" fill="none" stroke="{MUST}" stroke-width="2" opacity="{.5 - i*.14:.2f}" class="pulse"/>')
body.append('<rect x="660" y="230" width="280" height="540" rx="44" fill="#0a0d17" stroke="#ffffff30" stroke-width="3"/>')
body.append(f'<rect x="690" y="300" width="220" height="90" rx="18" fill="{MUST}" fill-opacity=".14" stroke="{MUST}" stroke-opacity=".7" stroke-width="2"/>')
body.append(f'<circle cx="725" cy="345" r="16" fill="{MUST}" filter="url(#glow)"/>')
body.append('<rect x="755" y="330" width="120" height="10" rx="5" fill="#ffffffb0"/><rect x="755" y="352" width="80" height="8" rx="4" fill="#ffffff60"/>')
for i in range(22):
    h = 14 + 70 * abs(math.sin(i * .9) * math.cos(i * .37))
    body.append(f'<rect x="{693 + i*10}" y="{520 - h/2:.0f}" width="6" height="{h:.0f}" rx="3" fill="{MUST}" opacity=".9"/>')
body.append(f'<circle cx="800" cy="680" r="34" fill="{LIME}" filter="url(#glow)"/><path d="M786 668 L816 680 L786 692Z" fill="#04050b"/>')
write("farmer.svg", doc("\n".join(body)))

# 6. Mist: a night of numbers. Air at 2 m vs the crop, crossing zero before dawn.
rng = random.Random(13)
body = [stars(rng, 30, 400, False)]
x0, x1, y0, y1 = 160, 1440, 180, 860
for i in range(7):
    y = y0 + (y1 - y0) * i / 6
    body.append(f'<line x1="{x0}" y1="{y:.0f}" x2="{x1}" y2="{y:.0f}" stroke="#ffffff14"/>')
for i in range(13):
    x = x0 + (x1 - x0) * i / 12
    body.append(f'<line x1="{x:.0f}" y1="{y0}" x2="{x:.0f}" y2="{y1}" stroke="#ffffff0d"/>')
zero = y0 + (y1 - y0) * 0.66
body.append(f'<rect x="{x0}" y="{zero:.0f}" width="{x1-x0}" height="{y1-zero:.0f}" fill="{ICE}" opacity=".07"/>')
body.append(f'<line x1="{x0}" y1="{zero:.0f}" x2="{x1}" y2="{zero:.0f}" stroke="{CORAL}" stroke-width="2" stroke-dasharray="10 10"/>')
def curve(drop, color, width, glow):
    pts = []
    for i in range(61):
        t = i / 60
        v = 0.12 + drop * (1 - math.exp(-3.2 * t)) - 0.25 * max(0, t - 0.86) * 4
        pts.append(f"{x0 + (x1-x0)*t:.0f},{y0 + (y1-y0)*v:.0f}")
    g = ' filter="url(#glow)"' if glow else ""
    return f'<polyline points="{" ".join(pts)}" fill="none" stroke="{color}" stroke-width="{width}" stroke-linecap="round" stroke-linejoin="round"{g}/>'
body.append(curve(0.55, ICE, 4, False))
body.append(curve(0.75, MUST, 6, True))
tx = x0 + (x1 - x0) * 0.398  # where the crop curve crosses 0 °C
body.append(f'<circle cx="{tx:.0f}" cy="{zero:.0f}" r="12" fill="{CORAL}" filter="url(#glow)" class="pulse"/>')
body.append(f'<line x1="{tx:.0f}" y1="{y0}" x2="{tx:.0f}" y2="{y1}" stroke="{CORAL}" stroke-opacity=".5" stroke-width="1.5"/>')
body.append(corners(110, 130, 1380, 780, MUST, 40, .6))
write("mist.svg", doc("\n".join(body)))
