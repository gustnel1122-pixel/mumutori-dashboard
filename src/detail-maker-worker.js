/* Exact Pillow artwork. Uploaded cutouts stay in this worker/device. No remote writes. */
let ready;
const ROOT=new URL('../assets/detail-maker/',self.location.href);
const CDN='https://cdn.jsdelivr.net/pyodide/v0.29.0/full/';
const VERSION=new URL(self.location.href).searchParams.get('v')||'';
const status=text=>self.postMessage({type:'status',text});
async function boot(){
 status('처음 한 번, 그림틀과 글꼴을 불러오고 있어요.');
 importScripts(CDN+'pyodide.js');const py=await loadPyodide({indexURL:CDN});await py.loadPackage(['pillow','fonttools']);
 const dir='/home/pyodide/detail-maker';py.FS.mkdirTree(dir+'/photos');
 await Promise.all(['thumbnail_template.py','detail_template.py','render_detail.py','hand.ttf','body.ttf','bold.ttf','logo.png'].map(async name=>{const url=new URL(name,ROOT);url.searchParams.set('v',VERSION);const r=await fetch(url);if(!r.ok)throw Error('그림틀을 불러오지 못했어요. 연결을 확인해 주세요.');py.FS.writeFile(dir+'/'+name,new Uint8Array(await r.arrayBuffer()));}));
 await py.runPythonAsync(`import sys\nsys.path.insert(0,'${dir}')\nfrom render_detail import render_detail`);return py;
}
self.onmessage=async event=>{
 const {id,fields,photos,uploads=[]}=event.data;
 try{
  const py=await(ready??=boot().catch(error=>{ready=null;throw error;}));
  for(const photo of uploads){if(!/^[a-f0-9]{64}$/.test(photo.id))throw Error('사진을 다시 넣어 주세요.');py.FS.writeFile('/home/pyodide/detail-maker/photos/'+photo.id+'.png',new Uint8Array(photo.bytes));}
  const keep=new Set(Object.values(photos).map(id=>id+'.png'));for(const name of py.FS.readdir('/home/pyodide/detail-maker/photos'))if(name.endsWith('.png')&&!keep.has(name))py.FS.unlink('/home/pyodide/detail-maker/photos/'+name);
  const paths=Object.fromEntries(Object.entries(photos).map(([key,value])=>{if(!/^[a-f0-9]{64}$/.test(value))throw Error('사진을 다시 넣어 주세요.');return [key,'/home/pyodide/detail-maker/photos/'+value+'.png'];}));
  status('미리보기와 내려받을 그림을 함께 만들고 있어요.');
  py.globals.set('_detail_payload',JSON.stringify({fields,photos:paths}));
  const result=await py.runPythonAsync('render_detail(_detail_payload)');const parts=result.toJs();result.destroy();py.globals.delete('_detail_payload');
  const files=parts[0].map(([name,bytes])=>({name,bytes}));
  self.postMessage({type:'result',id,files,meta:JSON.parse(parts[1])},files.map(f=>f.bytes.buffer));
 }catch(error){self.postMessage({type:'error',id,message:String(error.message||error).split('\n').filter(Boolean).slice(-1)[0]});}
};
