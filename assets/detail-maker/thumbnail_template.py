def fit(im, w, h):
    im = im.copy()
    im.thumbnail((w, h), Image.Resampling.LANCZOS)
    return im

def cover(im, w, h):
    r = max(w / im.width, h / im.height)
    im = im.resize((round(im.width * r), round(im.height * r)), Image.Resampling.LANCZOS)
    x = (im.width - w) // 2
    y = (im.height - h) // 2
    return im.crop((x, y, x + w, y + h))

def make(pid, photo, name, ang, dx, dy, tang, tdx):
    c = Image.new('RGBA', (1000, 1000), BG + (255,))
    CW, CH = (750, 840)
    card = Image.new('RGBA', (CW, CH), (255, 255, 255, 255))
    cd = ImageDraw.Draw(card)
    cd.rectangle((30, 30, CW - 30, 680), fill=(250, 244, 230, 255))
    if photo.mode == 'RGBA' and photo.getchannel('A').getextrema()[0] < 250:
        p = photo.crop(photo.getchannel('A').getbbox())
        p = fit(p, 620, 600)
        card.alpha_composite(p, ((CW - p.width) // 2, 40 + (630 - p.height) // 2))
    else:
        card.paste(cover(photo.convert('RGB'), CW - 60, 650), (30, 30))
    txt = f'관찰일기 - {CAP[pid]}'
    fs = 56
    while fs > 34 and ImageFont.truetype(HAND, fs).getlength(txt) > CW - 90:
        fs -= 2
    cd.text((CW // 2, 758), txt, font=ImageFont.truetype(HAND, fs), fill=BROWN + (255,), anchor='mm')
    rc = card.rotate(ang, Image.Resampling.BICUBIC, expand=True)
    x = (1000 - rc.width) // 2 + dx
    y = (1000 - rc.height) // 2 + 8 + dy
    for blur, alpha, oy in ((22, 70, 14), (5, 45, 3)):
        m = Image.new('L', c.size, 0)
        m.paste(rc.getchannel('A'), (x, y + oy))
        m = m.filter(ImageFilter.GaussianBlur(blur))
        sh = Image.new('RGBA', c.size, (0, 0, 0, 0))
        sh.paste((80, 55, 35, alpha), (0, 0), m)
        c.alpha_composite(sh)
    c.alpha_composite(rc, (x, y))
    tape = Image.new('RGBA', (220, 60), (232, 201, 140, 205))
    td = ImageDraw.Draw(tape)
    for k in range(0, 220, 14):
        td.line((k, 0, k, 3), fill=(239, 233, 228, 0))
        td.line((k + 7, 57, k + 7, 60), fill=(239, 233, 228, 0))
    tape = tape.rotate(tang, Image.Resampling.BICUBIC, expand=True)
    c.alpha_composite(tape, ((1000 - tape.width) // 2 + dx + tdx, y - 18))
    return c.convert('RGB')
