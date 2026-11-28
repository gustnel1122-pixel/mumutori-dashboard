"""PP7108 A4 calibration sheet using the 11/22 reference artwork."""
from pathlib import Path
from io import BytesIO
from reportlab.pdfgen import canvas
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

ROOT=Path(__file__).resolve().parent
CX=15.7; CY=24.15; PITCH=22.5; DIAMETER=20
KEY_SLOTS=(1,50,108)

def make_sheet(dx=0, dy=0):
    pdfmetrics.registerFont(TTFont('AlignmentRound',str(ROOT/'fonts/NanumSquareRoundR.ttf')))
    buf=BytesIO();c=canvas.Canvas(buf,pagesize=(210*mm,297*mm),invariant=1,pdfVersion=(1,6))
    c.setViewerPreference('PrintScaling','None')
    c.setTitle('PP7108 위치 맞춤 시험지 · A4 · 실제크기100%')
    c.setAuthor('무무토리')
    c.setSubject(f'108칸 · 첫 중심 15.70/24.15mm · 피치22.5mm · dx+0.7mm 오른쪽 / dy+0.6mm 위 · 추가 가로{dx:+.1f}mm / 세로{dy:+.1f}mm')
    def text(x,y,value,size=7.4):
        c.setFont('AlignmentRound',size);c.drawString(x*mm,(297-y)*mm,value)
    text(8,7,'PP7108 위치 맞춤 시험지 · A4 210×297mm · 실제크기 100%',8.2)
    text(8,min(11,CY+dy-DIAMETER/2-.6),'엡손 · 여백없음 해제 · 새 일반 종이 · 1·50·108번 십자 눈금은 1mm')
    positions=[]
    for slot in range(1,109):
        row,col=divmod(slot-1,9);x=CX+col*PITCH+dx;y=CY+row*PITCH+dy;py=297-y
        positions.append({'slot':slot,'x':x,'y_from_top':y})
        c.setLineWidth(.35 if slot in KEY_SLOTS else .18);c.circle(x*mm,py*mm,DIAMETER/2*mm,stroke=1,fill=0)
        length=5 if slot in KEY_SLOTS else 1.5
        c.setLineWidth(.25 if slot in KEY_SLOTS else .18)
        c.line((x-length)*mm,py*mm,(x+length)*mm,py*mm)
        c.line(x*mm,(py-length)*mm,x*mm,(py+length)*mm)
        if slot in KEY_SLOTS:
            for delta in range(-5,6):
                tick=.9 if delta%5==0 else .5
                c.line((x+delta)*mm,(py-tick)*mm,(x+delta)*mm,(py+tick)*mm)
                c.line((x-tick)*mm,(py+delta)*mm,(x+tick)*mm,(py+delta)*mm)
            text(x-1.8,y+8,str(slot),8)
    # Keep the last row of circles clear of the footer at the lower limit.
    footer_shift=1.8 if dy>1.5 else 0
    text(8,285+footer_shift,'3곳이 같은 방향·거리로 밀림 → 이동 / 끝으로 갈수록 차이가 커짐 → 배율',6.9)
    c.setLineWidth(.25);y=297-(288+footer_shift);c.line(55*mm,y*mm,155*mm,y*mm)
    for i in range(101):
        tick=1 if i%10==0 else .55
        c.line((55+i)*mm,(y-tick)*mm,(55+i)*mm,(y+tick)*mm)
    text(8,292+footer_shift,'100mm 눈금 · 오른쪽/아래 +',6.3)
    for x,label in [(55,'0'),(104,'50'),(151,'100mm')]:text(x,292+footer_shift,label,6.3)
    text(169,292+footer_shift,f'CX{CX+dx:.2f} / CY{CY+dy:.2f}',6.3)
    c.showPage();c.save()
    return buf.getvalue(),positions
