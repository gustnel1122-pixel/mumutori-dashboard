"""Browser adapter for the established C4-가 / 0315 / 1028 Pillow templates.

Only caller-supplied cutout PNGs are opened. This module has no network/storage API.
"""
from pathlib import Path
from io import BytesIO
import json
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageOps
from fontTools.ttLib import TTFont

ASSET=Path(__file__).resolve().parent
HAND=str(ASSET/'hand.ttf'); BODY=str(ASSET/'body.ttf'); BOLD=str(ASSET/'bold.ttf')
BG=(239,233,228); BROWN=(104,35,1)
CREAM='#F5EBDD'; PAPER='#FFFDF7'; INK='#543822'; LINE='#BFA27C'; GRID='#E8DDC9'; BUTTER='#F2DFB2'
TEXT=[]; BOUNDS=[]; SECTIONS=[]; CAP={}
exec(compile((ASSET/'thumbnail_template.py').read_text('utf-8'),'<C4-가>','exec'))
exec(compile((ASSET/'detail_template.py').read_text('utf-8'),'<0315-helpers>','exec'))
_original_text=text
_cmaps={k:TTFont(p).getBestCmap() for k,p in [('hand',HAND),('body',BODY),('bold',BOLD)]}

def text(im,xy,txt,size=29,kind='body',fill=INK,anchor='lt',spacing=8):
    """Preserve the original size when it fits; shrink long edited lines safely."""
    txt=str(txt)
    if not txt:return (xy[0],xy[1],xy[0],xy[1])
    max_width=(min(xy[0],im.width-xy[0])*2-24 if anchor.startswith('m') else im.width-xy[0]-40)
    while size>20 and max(font(kind,size).getlength(line) for line in txt.splitlines())>max_width:size-=1
    try:return _original_text(im,xy,txt,size,kind,fill,anchor,spacing)
    except AssertionError:raise ValueError('그림틀에 비해 긴 문구가 있어요. ‘'+txt[:24].replace('\n',' / ')+'’ 문구를 줄여 주세요.') from None

def save(im,name):
    SECTIONS.append((name,im.copy()))

def _png(path):
    with Image.open(path) as pic:
        if pic.format!='PNG':raise ValueError('누끼 PNG 파일을 넣어 주세요.')
        if max(pic.size)>6000 or pic.width*pic.height>18000000:raise ValueError('사진을 6000px 이하, 1800만 화소 이하로 줄여 주세요.')
        q=pic.convert('RGBA')
    if not q.getchannel('A').getbbox():raise ValueError('사진에 보이는 부분이 없어요.')
    return q

def _bytes(im,kind):
    b=BytesIO()
    if kind=='jpg':im.save(b,format='JPEG',quality=95,subsampling=0)
    else:im.save(b,format='PNG',optimize=True)
    return b.getvalue()

def render_detail(payload):
    global TEXT,BOUNDS,SECTIONS,CAP
    p=json.loads(payload) if isinstance(payload,str) else payload
    f=p['fields']; slots=p['photos']; TEXT=[];BOUNDS=[];SECTIONS=[]
    for key,label,lines in [('caption','관찰일기 한 줄',1),('hero_title','첫 칸 제목',2),('detail_title','확대 칸 제목',2),('photo_title','큰 사진 제목',2),('info_title','상품 정보 제목',2),('notice_title','마지막 칸 제목',2),('detail_note','확대 칸 안내',2),('care','사용 안내',2),('shipping','배송 안내',2),('exchange','교환·반품 안내',3)]:
        if len(str(f.get(key,'')).splitlines())>lines:raise ValueError(label+'을 '+str(lines)+'줄 이내로 적어 주세요.')
    if font('hand',34).getlength('관찰일기 - '+f.get('caption',''))>660:raise ValueError('관찰일기 한 줄을 조금 짧게 적어 주세요.')
    unique={path:_png(path) for path in set(slots.values())};images={key:unique[path] for key,path in slots.items()}
    name=f.get('name',''); caption=f.get('caption',''); CAP={'item':caption}
    thumb=make('item',images['thumbnail'],name,-2.5,-4,-6,4,22)
    q=images['hero']
    im=page(1160);logo(im,(50,28),66)
    text(im,(350,50),'소품 관찰일기 ㆍ '+name,28,'hand')
    text(im,(65,136),f.get('hero_title',''),96,'hand',spacing=2)
    text(im,(73,355),f.get('subtitle',''),34,'hand')
    hero_pic=q
    if q.getchannel('A').getextrema()[0]<250:
        # The approved 1028 panel uses the alpha bounding box without extra padding.
        hero_pic=q.crop(q.getchannel('A').getbbox())
    paper(im,hero_pic,(70,421),(720,625),'관찰일기 - '+caption,-2,'#FAF4E6',False);tape(im,(350,403),180,-5)
    text(im,(430,1106),f.get('hero_footer','작은 표정까지, 천천히 구경해요.'),35,'hand',anchor='mm');save(im,'01_소품관찰일기')

    q=images['detail'];flat=Image.new('RGBA',q.size,PAPER);flat.alpha_composite(q);flat=flat.convert('RGB')
    im=page(1320);chapter(im,1,'가까이 구경하기');text(im,(60,140),f.get('detail_title',''),78,'hand',spacing=4)
    zooms=[]
    for norm,xy,diam in zip(f['zooms'],[(48,310),(548,354),(486,775)],[440,245,320]):
        box=[round(v*(q.width if i%2==0 else q.height)) for i,v in enumerate(norm)]
        box=[max(0,min(q.width-1,box[0])),max(0,min(q.height-1,box[1])),max(1,min(q.width,box[2])),max(1,min(q.height,box[3]))]
        if box[2]<=box[0] or box[3]<=box[1]:raise ValueError('확대 위치를 다시 골라 주세요.')
        circle(im,flat,tuple(box),xy,diam);zooms.append(box)
    for label,xy in zip(f.get('zoom_labels',['','','']),[(67,790),(531,635),(505,1120)]):text(im,xy,label,32,'hand')
    text(im,(70,1216),f.get('detail_note',''),27,'body',spacing=14);save(im,'02_작은디테일')

    q=images['large'];im=page(1450,False);chapter(im,2,'실물 사진으로 만나기')
    text(im,(60,141),f.get('photo_title',''),78,'hand',spacing=4)
    b=q.getchannel('A').point(lambda a:255 if a>16 else 0).getbbox()
    if not b:raise ValueError('사진에 보이는 부분이 없어요.')
    b=(max(0,b[0]-24),max(0,b[1]-24),min(q.width,b[2]+24),min(q.height,b[3]+24))
    paper(im,q.crop(b),(75,337),(710,1005),f.get('photo_caption',''),1,PAPER,False);tape(im,(352,318),170,4)
    text(im,(70,1381),f.get('photo_footer',name+' 1개 구성 ㆍ 다른 촬영 소품은 제외예요.'),26,'body');save(im,'03_우리실물사진')

    facts=[('상품',name),('유형',f.get('type','')),('구성',f.get('composition','')),('판매가',(f"{int(f['price']):,}원" if str(f.get('price','')).isdigit() else '')),('판매원',f.get('seller',''))]
    for key,label in [('size','크기'),('material','소재'),('origin','제조국')]:
        if f.get(key):facts.append((label,f[key]))
    extra=max(0,len(facts)-6)*70; h=970+extra
    im=page(h);chapter(im,3,name+' 이름표');text(im,(60,141),f.get('info_title','데려가기 전에\n한 번만 확인해요'),78,'hand',spacing=3)
    ImageDraw.Draw(im).rounded_rectangle((75,350,785,800+extra),radius=5,fill=PAPER);tape(im,(351,330),150,-5)
    for i,(key,value) in enumerate(facts):
        yy=395+i*70;text(im,(111,yy),key,27,'body',fill='#7C624B');text(im,(300,yy),value,29,'body')
    if f.get('size') and f.get('seller_note'):text(im,(430,855+extra),'판매처 표기',25,'body',anchor='mm')
    save(im,'04_상품정보')

    im=page(1450,False);chapter(im,4,'마지막 안내')
    text(im,(60,140),f.get('notice_title','받기 전에도,\n받은 뒤에도'),78,'hand',spacing=3)
    text(im,(70,306),f.get('care_title','사용할 때'),45,'hand')
    text(im,(70,379),f.get('care','입에 넣거나 용도 외로 사용하지 마세요.\n고리와 연결 부품을 강하게 당기지 마세요.'),29,'body',spacing=17)
    d=ImageDraw.Draw(im)
    for y in [486,766,1038]:
        for x in range(70,790,7):d.line((x,y,x+3,y),fill=LINE)
    text(im,(70,526),f.get('shipping_title','배송 안내 ㆍ 자사몰'),44,'hand')
    text(im,(70,600),f.get('shipping','배송비 3,000원\n20,000원 이상 구매 시 무료배송'),29,'body',spacing=17)
    text(im,(70,706),f.get('shipping_extra','도서산간 추가 비용은 판매처 안내를 확인해 주세요.'),26,'body')
    text(im,(70,808),f.get('exchange_title','교환ㆍ반품'),44,'hand')
    text(im,(70,881),f.get('exchange','교환·반품은 구매한 판매처로 접수해 주세요.\n보내시기 전에 해당 판매처의 절차와\n비용 안내를 먼저 확인해 주세요.'),29,'body',spacing=17)
    text(im,(70,1080),f.get('color_notice','화면과 조명에 따라 색이 다르게 보일 수 있어요.'),26,'body');logo(im,(365,1250),130);save(im,'05_주의배송교환')

    missing=sorted({c for kind,t in TEXT+[('hand','관찰일기 - '+caption)] for c in t if not c.isspace() and ord(c) not in _cmaps[kind]})
    if missing:raise ValueError('이 글꼴에 없는 글자가 있어요: '+''.join(missing))
    full=Image.new('RGB',(860,sum(im.height for _,im in SECTIONS)),CREAM);y=0
    for _,im in SECTIONS:full.paste(im,(0,y));y+=im.height
    files=[('thumbnail.jpg',_bytes(thumb,'jpg')),('detail.png',_bytes(full,'png'))]+[(name+'.png',_bytes(im,'png')) for name,im in SECTIONS]
    meta={'thumbnail':[1000,1000],'detail':list(full.size),'sections':[{'name':n,'px':list(im.size)} for n,im in SECTIONS],'zooms':zooms,'text_bounds':BOUNDS,'font_missing':missing,'photo_sources':list(slots),'original_photo_usage':0}
    return files,json.dumps(meta,ensure_ascii=False)
