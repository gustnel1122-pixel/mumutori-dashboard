def font(kind, size):
    return ImageFont.truetype({'hand': HAND, 'body': BODY, 'bold': BOLD}[kind], size)

def text(im, xy, txt, size=29, kind='body', fill=INK, anchor='lt', spacing=8):
    d = ImageDraw.Draw(im)
    ff = font(kind, size)
    if '\n' in txt:
        boxes = []
        for i, line in enumerate(txt.splitlines()):
            pos = (xy[0], xy[1] + round(i * (size * 1.08 + spacing)))
            d.text(pos, line, font=ff, fill=fill, anchor=anchor)
            boxes.append(d.textbbox(pos, line, font=ff, anchor=anchor))
        b = (min((q[0] for q in boxes)), min((q[1] for q in boxes)), max((q[2] for q in boxes)), max((q[3] for q in boxes)))
    else:
        d.text(xy, txt, font=ff, fill=fill, anchor=anchor)
        b = d.textbbox(xy, txt, font=ff, anchor=anchor)
    TEXT.append((kind, txt))
    BOUNDS.append({'text': txt, 'bounds': b, 'canvas': im.size})
    assert b[0] >= 0 and b[1] >= 0 and (b[2] <= im.width) and (b[3] <= im.height), (txt, b, im.size)
    return b

def page(h, grid=True):
    im = Image.new('RGB', (860, h), CREAM if grid else PAPER)
    if grid:
        d = ImageDraw.Draw(im)
        for x in range(0, 860, 36):
            d.line((x, 0, x, h), fill=GRID)
        for y in range(0, h, 36):
            d.line((0, y, 860, y), fill=GRID)
    return im

def chapter(im, n, label):
    d = ImageDraw.Draw(im)
    d.ellipse((60, 65, 100, 105), fill=BUTTER, outline='#866143', width=1)
    text(im, (80, 85), str(n), 25, 'body', anchor='mm')
    text(im, (114, 76), label, 30, 'hand')

def tape(im, xy, w=180, ang=-5):
    p = Image.new('RGBA', (w, 38), (225, 191, 140, 180))
    d = ImageDraw.Draw(p)
    for x in range(0, w, 30):
        d.rectangle((x, 0, x + 14, 38), fill=(212, 171, 118, 150))
    p = p.rotate(ang, Image.Resampling.BICUBIC, expand=True)
    im.paste(p, xy, p)

def logo(im, xy, w):
    p = Image.open(ASSET / 'logo.png').convert('RGBA')
    p = ImageOps.contain(p, (w, round(w * 711 / 600)), Image.Resampling.LANCZOS)
    im.paste(p, xy, p)

def paper(im, pic, xy, wh, caption=None, angle=0, bg=PAPER, alpha=False):
    w, h = wh
    card = Image.new('RGBA', (w, h), PAPER)
    d = ImageDraw.Draw(card)
    inner = (w - 32, h - (80 if caption else 32))
    field = Image.new('RGBA', inner, bg)
    p = pic.copy().convert('RGBA')
    if alpha:
        p = p.crop(p.getchannel('A').getbbox())
    p = ImageOps.contain(p, inner, Image.Resampling.LANCZOS)
    field.alpha_composite(p, ((inner[0] - p.width) // 2, (inner[1] - p.height) // 2))
    card.alpha_composite(field, (16, 16))
    if caption:
        text(card, (w // 2, h - 36), caption, 37, 'hand', anchor='mm')
    rot = card.rotate(angle, Image.Resampling.BICUBIC, expand=True)
    x = xy[0] + (w - rot.width) // 2
    y = xy[1] + (h - rot.height) // 2
    sh = Image.new('RGBA', im.size)
    mask = Image.new('L', im.size)
    mask.paste(rot.getchannel('A'), (x + 5, y + 8))
    mask = mask.filter(ImageFilter.GaussianBlur(2))
    sh.paste((105, 74, 45, 40), (0, 0), mask)
    base = im.convert('RGBA')
    base.alpha_composite(sh)
    base.alpha_composite(rot, (x, y))
    im.paste(base.convert('RGB'))

def circle(im, pic, box, xy, diam):
    crop = pic.crop(box).convert('RGB')
    crop = ImageOps.fit(crop, (diam - 24, diam - 24), Image.Resampling.LANCZOS)
    d = ImageDraw.Draw(im)
    x, y = xy
    d.ellipse((x + 3, y + 5, x + diam + 3, y + diam + 5), fill='#DDD0BB')
    d.ellipse((x, y, x + diam, y + diam), fill=PAPER)
    m = Image.new('L', crop.size)
    ImageDraw.Draw(m).ellipse((0, 0, crop.width - 1, crop.height - 1), fill=255)
    im.paste(crop, (x + 12, y + 12), m)

def save(im, name):
    im.save(SEC / (name + '.png'), optimize=True)
    im.save(SEC / (name + '.jpg'), quality=94, subsampling=0)
    SECTIONS.append((name, im.copy()))
