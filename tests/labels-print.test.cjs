const {test}=require('node:test');const assert=require('node:assert/strict');const path=require('node:path');const {spawnSync}=require('node:child_process');const {pathToFileURL}=require('node:url');
test('실제 시험지 PDF는 A4·108개20mm원·정본 중심·100mm자·인쇄배율없음이다',async()=>{
 const root=path.resolve(__dirname,'..'),p=path.join(root,'assets/labels/pp7108-alignment.pdf');
 const code=`import sys,json,pymupdf
from pypdf import PdfReader
r=PdfReader(sys.argv[1]);d=pymupdf.open(sys.argv[1]);p=d[0];circles=[];rulers=[]
for a in p.get_drawings():
 items=a['items'];b=a['rect']
 if len(items)==4 and all(i[0]=='c' for i in items):circles.append([(b.x0+b.x1)/2*25.4/72,(b.y0+b.y1)/2*25.4/72,b.width*25.4/72,b.height*25.4/72])
 if len(items)==1 and items[0][0]=='l' and abs(b.width*25.4/72-100)<.01:rulers.append(b.width*25.4/72)
print(json.dumps({'pages':len(d),'width':p.rect.width*25.4/72,'height':p.rect.height*25.4/72,'circles':circles,'rulers':rulers,'scaling':str(r.trailer['/Root']['/ViewerPreferences']['/PrintScaling']),'header':r.pdf_header}))`;
 const result=spawnSync('python',['-c',code,p],{encoding:'utf8'});assert.equal(result.status,0,result.stderr);const data=JSON.parse(result.stdout);const {SHEET}=await import(pathToFileURL(path.join(root,'src/labels-core.mjs')));assert.equal(data.pages,1);assert.ok(Math.abs(data.width-210)<.001);assert.ok(Math.abs(data.height-297)<.001);assert.equal(data.scaling,'/None');assert.equal(data.header,'%PDF-1.6');assert.equal(data.circles.length,108);assert.equal(data.rulers.length,1);
 for(const [i,c]of data.circles.entries()){assert.ok(Math.abs(c[0]-(SHEET.cx+i%9*SHEET.pitch))<.001,`slot ${i+1} x`);assert.ok(Math.abs(c[1]-(SHEET.cy+Math.floor(i/9)*SHEET.pitch))<.001,`slot ${i+1} y`);assert.ok(Math.abs(c[2]-20)<.001&&Math.abs(c[3]-20)<.001);}
});
