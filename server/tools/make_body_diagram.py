"""Generate anesthesia-game/assets/diagrams/body-circulation.svg (original artwork).

A front-view human figure with the circulatory system: arteries in red, veins in
purple, heart, lungs, liver and kidneys, inside a warm glow. Outlines and vessels
are smooth curves through key points, so the vessels always stay inside the body.
    python server/tools/make_body_diagram.py
"""
import os

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'anesthesia-game', 'assets', 'diagrams', 'body-circulation.svg')
CX = 200


def smooth(points, closed=False):
    """Catmull-Rom spline through the points, as an SVG path."""
    pts = list(points)
    if closed:
        pts = [pts[-1]] + pts + [pts[0], pts[1]]
    else:
        pts = [pts[0]] + pts + [pts[-1]]
    d = f'M{pts[1][0]:.1f} {pts[1][1]:.1f}'
    for i in range(1, len(pts) - 2):
        p0, p1, p2, p3 = pts[i - 1], pts[i], pts[i + 1], pts[i + 2]
        c1 = (p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6)
        c2 = (p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6)
        d += f'C{c1[0]:.1f} {c1[1]:.1f} {c2[0]:.1f} {c2[1]:.1f} {p2[0]:.1f} {p2[1]:.1f}'
    return d + ('Z' if closed else '')


def mirror(points):
    return [(2 * CX - x, y) for x, y in points]


# Left half of the outline (viewer's left), from the neck down to the crotch.
LEFT = [(187, 114), (186, 146), (160, 156), (128, 164), (114, 184), (108, 250), (100, 334), (90, 410),
        (82, 470), (76, 500), (72, 528), (80, 542), (92, 530), (98, 502), (104, 472), (114, 410),
        (124, 336), (136, 262), (148, 222), (150, 300), (154, 382), (140, 446), (142, 530), (150, 620),
        (156, 700), (164, 768), (150, 790), (154, 804), (188, 804), (192, 788), (186, 768), (188, 700),
        (188, 620), (194, 524), (200, 482)]
OUTLINE = LEFT + list(reversed(mirror(LEFT)))[1:-1]


def limb(points, side):
    return points if side == 'L' else mirror(points)


def vessels():
    art, vein = [], []
    # Aorta: arch over the heart, then down slightly to the patient's left of the midline.
    art.append([(212, 236), (214, 214), (204, 202), (194, 210), (204, 240), (204, 330), (204, 440)])
    vein.append([(196, 252), (194, 330), (194, 440)])                 # inferior vena cava
    vein.append([(198, 236), (196, 206), (194, 180)])                 # superior vena cava
    for side in 'LR':
        sign = -1 if side == 'L' else 1
        # legs
        art.append(limb([(204 if side == 'L' else 196, 440), (174, 492), (170, 560), (170, 622), (172, 700), (176, 770), (172, 792)], side) if side == 'L'
                   else mirror([(196, 440), (174, 492), (170, 560), (170, 622), (172, 700), (176, 770), (172, 792)]))
        vein.append(limb([(194, 440), (180, 492), (178, 560), (178, 622), (180, 700), (182, 772), (180, 794)], side) if side == 'L'
                    else mirror([(206, 440), (180, 492), (178, 560), (178, 622), (180, 700), (182, 772), (180, 794)]))
        # neck and head
        art.append(limb([(196, 206), (192, 168), (190, 126), (188, 100), (182, 74), (186, 50)], side))
        vein.append(limb([(194, 186), (184, 160), (182, 124), (178, 96), (170, 76)], side))
        # arms
        art.append(limb([(196, 210), (164, 186), (132, 196), (122, 252), (114, 334), (102, 410), (92, 470), (86, 500)], side))
        vein.append(limb([(194, 198), (162, 176), (128, 184), (114, 248), (106, 332), (96, 408), (86, 468), (80, 496)], side))
        # small branches
        art.append(limb([(102, 410), (110, 440), (100, 470)], side))
        art.append(limb([(86, 500), (82, 520)], side))
        art.append(limb([(90, 498), (92, 526)], side))
        art.append(limb([(170, 560), (164, 600), (160, 640)], side))
        art.append(limb([(172, 700), (166, 740)], side))
        vein.append(limb([(178, 560), (184, 600), (186, 640)], side))
        vein.append(limb([(180, 700), (186, 740)], side))
        vein.append(limb([(80, 496), (76, 522)], side))
        art.append(limb([(188, 100), (176, 92), (168, 104)], side))
    # organ branches
    art.append([(204, 330), (186, 334), (168, 338)])                  # to the liver
    art.append([(204, 378), (186, 382), (174, 384)])                  # renal
    art.append([(204, 378), (218, 382), (228, 384)])
    vein.append([(194, 384), (178, 388)])
    vein.append([(194, 384), (222, 390)])
    return art, vein


def main():
    art, vein = vessels()
    sw_main, sw_small = 3.4, 2.0
    def strokes(lines, color, width):
        out = []
        for line in lines:
            w = width if len(line) > 4 else sw_small
            out.append(f'<path d="{smooth(line)}" stroke="{color}" stroke-width="{w}"/>')
        return '\n    '.join(out)

    body = smooth(OUTLINE, closed=True)
    lung_l = smooth([(194, 206), (176, 204), (158, 222), (152, 268), (156, 316), (172, 330), (190, 322), (194, 280)], closed=True)
    lung_r = smooth(mirror([(194, 206), (176, 204), (158, 222), (152, 268), (156, 316), (172, 330), (190, 322), (194, 280)]), closed=True)
    liver = smooth([(152, 330), (176, 318), (212, 318), (238, 326), (232, 336), (206, 350), (174, 362), (156, 360), (150, 346)], closed=True)
    kid_l = smooth([(170, 368), (162, 376), (160, 392), (166, 404), (174, 402), (172, 390), (176, 380)], closed=True)
    kid_r = smooth(mirror([(170, 368), (162, 376), (160, 392), (166, 404), (174, 402), (172, 390), (176, 380)]), closed=True)
    heart = smooth([(206, 226), (220, 222), (232, 232), (234, 250), (224, 268), (208, 282), (198, 276), (190, 258), (192, 238)], closed=True)

    svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 830" role="img" aria-label="人体循环系统示意图">
  <title>人体循环系统示意图</title>
  <!-- 由 server/tools/make_body_diagram.py 生成：原创矢量插图，红色为动脉，紫色为静脉。 -->
  <defs>
    <radialGradient id="aura" cx="50%" cy="40%" r="62%">
      <stop offset="0" stop-color="#ffb347" stop-opacity=".6"/>
      <stop offset=".55" stop-color="#ffd27a" stop-opacity=".3"/>
      <stop offset="1" stop-color="#fff3d6" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="skin" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff0d8"/><stop offset="1" stop-color="#ffdcae"/>
    </linearGradient>
    <radialGradient id="heart" cx="38%" cy="32%" r="75%">
      <stop offset="0" stop-color="#ff8f8f"/><stop offset=".6" stop-color="#e2343f"/><stop offset="1" stop-color="#9e121d"/>
    </radialGradient>
    <linearGradient id="liver" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#cf6a50"/><stop offset="1" stop-color="#8c3323"/>
    </linearGradient>
    <filter id="blur" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="9"/></filter>
    <filter id="glow" x="-10%" y="-10%" width="120%" height="120%">
      <feGaussianBlur stdDeviation="1.4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>
  <ellipse cx="200" cy="415" rx="196" ry="410" fill="url(#aura)"/>
  <path d="{body}" fill="#ffbd66" opacity=".6" filter="url(#blur)"/>
  <ellipse cx="200" cy="70" rx="36" ry="45" fill="#ffbd66" opacity=".6" filter="url(#blur)"/>
  <path d="{body}" fill="url(#skin)" stroke="#f2b46e" stroke-width="2"/>
  <ellipse cx="200" cy="70" rx="35" ry="44" fill="url(#skin)" stroke="#f2b46e" stroke-width="2"/>
  <g fill="#ffc3cc" fill-opacity=".6" stroke="#ef8b9b" stroke-width="1.2">
    <path d="{lung_l}"/><path d="{lung_r}"/>
  </g>
  <path d="{liver}" fill="url(#liver)" stroke="#6b2417" stroke-width="1.2" opacity=".9"/>
  <g fill="#c24e48" stroke="#78241f" stroke-width="1" opacity=".85"><path d="{kid_l}"/><path d="{kid_r}"/></g>
  <g fill="none" stroke-linecap="round" stroke-linejoin="round" filter="url(#glow)">
    {strokes(vein, '#7a56d8', sw_main)}
    {strokes(art, '#e3283a', sw_main)}
  </g>
  <path d="{heart}" fill="url(#heart)" stroke="#8a0f18" stroke-width="1.4"/>
  <path d="M200 240c4-7 12-9 18-6" fill="none" stroke="#ffd6d6" stroke-width="2" stroke-linecap="round" opacity=".7"/>
</svg>
'''
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, 'w', encoding='utf-8', newline='\n') as f:
        f.write(svg)
    print('已生成', OUT)


if __name__ == '__main__':
    main()
