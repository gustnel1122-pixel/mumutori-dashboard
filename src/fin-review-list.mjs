// Deliberately owns no collector, inbox reader, watcher, notification sender or auto-save.
// Only a fresh authenticated finance read and an explicitly confirmed, ETag-guarded row action.
import {importDialog} from './fin-import-dialog.mjs?v=import-parts-20261222';
import {onAuth} from './fbauth.js?v=access20261028';
import {openFinStore} from './fin-hub.js?v=cash-purpose-20261223';
import {createFinSession} from './fin-session.js?v=access20261028';
const F=window.FinCore;
const esc=s=>String(s??'').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'})[c]);
const won=n=>(Number(n)||0).toLocaleString('ko-KR')+'원';
const isId=s=>/^[A-Za-z0-9_-]{1,100}$/.test(s||'');
const labels={'import-existing':'저장한 통관 비용 명세',expense:'미분류 지출',income:'입금 용도 확인',other:'기타 확인',tax:'AI가 별도로 남긴 세무 확인',assigned:'분류 입력됨 · 기존 확인 상태'};
let host=null,book=null,store=null,epoch=0,lastMsg='',sign='loading',selected=null;
const dateOrder=(a,b)=>(String(b.date)+String(b.time||'')).localeCompare(String(a.date)+String(a.time||''));
const open=callbacks=>{const s=openFinStore(callbacks);return {
  load:()=>s.load(),watch:()=>{},close:()=>s.close(),
  setImportCharges:(...args)=>s.setImportCharges(...args),canReviewPurpose:e=>s.canReviewPurpose(e),setReviewedPurpose:(e,c,ok)=>s.setReviewedPurpose(e,c,ok)
};};
const session=createFinSession({open,processInbox:false,onBook:b=>{book=b;draw();},onState:s=>{sign=s;draw();}});
function closeDialog(){if(selected){selected.close();selected=null;}}
function details(key,rows){
  if(!rows.length)return '';
  return '<details data-group="'+key+'" '+(key==='expense'?'open':'')+'><summary>'+labels[key]+' '+rows.length+'건</summary>'+
    rows.map(e=>{
      const desc=[e.date,e.time,e.method,e.vendor,e.category].filter(Boolean).join(' · ');
      const split=F.importChargeParts(e),mode=F.importChargeAction(e,book);
      const why=split?'관세 '+won(split.duty)+' + 창고료 '+won(split.warehouse)+' = 비용 '+won(split.cost)+' · 수입부가세 '+won(split.importVat)+' 별도(공제 미확정)':key==='other'?(e.check?'기존 확인 메모 있음':(e.ai?.status==='pending'?'AI 분류 대기':e.ai?.status==='review'?'AI 추가 확인':'수단 확인')):key==='tax'?'증빙·세액 별도 확인':key==='assigned'?'금액이나 원래 확인 상태를 바꾸지 않았어요.':'';
      return '<div class="q-line"><div><b>'+esc(desc)+'</b>'+(why?'<small>'+esc(why)+'</small>':'')+'</div><strong class="amt">'+esc(won(e.amount))+'</strong>'+
        ((key==='expense'||key==='income')&&isId(e.id)&&store?.canReviewPurpose(e)?'<button type="button" class="q-link" aria-haspopup="dialog" data-review-row="'+esc(e.id)+'">이 거래 분류 고르기</button>':'')+(mode&&(key==='expense'||key==='import-existing')?'<button type="button" class="q-link" data-split-id="'+esc(e.id)+'" data-op="'+mode+'">'+(mode==='edit'?'통관 명세 수정':'통관 비용 나누기')+'</button>':'')+(mode==='edit'&&key==='import-existing'?'<button type="button" class="q-link" data-split-id="'+esc(e.id)+'" data-op="undo">통관 명세 되돌리기</button>':'')+'</div>';
    }).join('')+'</details>';
}
function draw(){
 if(!host)return;
 if(!book||!session.allowed){closeDialog();host.innerHTML='<h2>장부 확인 목록</h2><p role="status">'+(sign==='loading'?'승인된 장부를 읽는 중이에요.':'승인된 운영 계정으로 로그인해야 장부를 볼 수 있어요.')+'</p>';return;}
 const held=F.pendingTransferIds(book);
 const vatReviewRows=Object.values(book.entries||{}).filter(e=>e?.status!=='void'&&!held.has(e.id)&&F.isBusinessExpense(e)&&e.vatTreatment==='review');
 const importRows=Object.values(book.entries||{}).filter(e=>e.status!=='void'&&!held.has(e.id)&&F.importChargeParts(e));
 const cashOnly=Object.values(book.entries||{}).filter(e=>e?.kind==='in'&&e.status!=='void'&&!held.has(e.id)&&F.CASH_IN_PURPOSES.includes(e.category));
 const cashLine=F.CASH_IN_PURPOSES.map(c=>{const rows=cashOnly.filter(e=>e.category===c);return c+' '+rows.length+'건 · '+won(rows.reduce((n,e)=>n+e.amount,0));}).join(' / ');
 const keep=new Map([...host.querySelectorAll('[data-group]')].map(d=>[d.dataset.group,d.open]));
 const b=F.reviewCounts(book),r={expense:[],income:[],other:[],tax:[],assigned:[]};
 Object.values(book.entries||{}).sort(dateOrder).forEach(e=>{const g=F.reviewGroup(e);if(g)r[g].push(e);});
 host.innerHTML='<div class="panelhead"><h2>장부 확인 목록</h2><span class="section-en">확인 전용 · 자동수집 안 함</span></div><div class="panelbody"><h3>원장 확인 '+b.action+'건</h3>'+
 '<p data-review-breakdown>미분류 지출 '+b.expense+'건 · 입금 용도 확인 '+b.income+'건 · 기타 확인 '+b.other+'건</p><p>입금은 용도를 확인하기 전 매출로 정하지 않아요. 이미 분류된 줄과 카드대금은 다시 분류하지 않아요.</p>'+
 (cashOnly.length?'<p data-cash-confirmed>매출과 별도로 확인한 전체 입금: '+esc(cashLine)+'</p>':'')+
 (importRows.length?'<p data-import-vat>수입부가세 증빙 검토 '+importRows.length+'건 · '+won(importRows.reduce((n,e)=>n+F.importChargeParts(e).importVat,0))+' (비용과 별도, 공제 확정 아님)</p>':'')+
 '<p data-review-separate>원장 밖 검토: 은행 알림 '+b.bank+'건 · 다른 자료 '+b.extra+'건. 이 화면에서는 수집하거나 장부에 추가하지 않아요.</p>'+
 '<details data-group="vat-all"><summary>지출에 명시된 부가세 검토 '+vatReviewRows.length+'건 (목적 분류와 별도)</summary><p>공제 확정이 아닙니다. 같은 거래가 용도 목록에도 있을 수 있어 합산하지 않아요.</p>'+vatReviewRows.sort(dateOrder).map(e=>'<div class="q-line"><div>'+esc([e.date,e.method,e.category||'분류 전'].filter(Boolean).join(' · '))+'</div><strong>'+esc(won(e.amount))+'</strong></div>').join('')+'</details><p role="status" aria-live="polite">'+esc(lastMsg)+'</p>'+details('import-existing',importRows.sort(dateOrder))+Object.keys(r).map(k=>details(k,r[k])).join('')+
 '<p>분류 입력됨·세무 확인은 위 원장 확인 합계와 별도예요. 아래 버튼은 화면만 다시 읽습니다.</p><button type="button" data-review-refresh>목록 새로 읽기</button></div>';
 host.querySelectorAll('[data-group]').forEach(d=>{if(keep.has(d.dataset.group))d.open=keep.get(d.dataset.group);});
}
function choose(e){
 if(selected||!store?.canReviewPurpose(e)||!session.allowed)return;
 const fresh=JSON.parse(JSON.stringify(e)),mine=epoch,s=store;
 const options=e.kind==='in'?[...F.IN_CATEGORIES,...(F.cashInRow(e)?F.CASH_IN_PURPOSES:[])]:F.OUT_CATEGORIES;
 const d=document.createElement('dialog');selected=d;d.className='fin-category-sheet fin-scope';d.setAttribute('aria-labelledby','review-purpose-title');
 d.innerHTML='<header><div><h2 id="review-purpose-title">이 거래의 목적 분류</h2><p>'+esc([e.date,e.time,e.method,e.vendor,won(e.amount)].filter(Boolean).join(' · '))+'</p></div></header>'+
 '<label>분류 <select data-review-category><option value="">분류를 고르세요</option>'+options.map(c=>'<option value="'+esc(c)+'">'+esc(c)+'</option>').join('')+'</select></label>'+
 (e.kind==='in'?'<p>정산입금(미대사)은 통장에 정산금이 들어왔지만 판매처 주문과 아직 맞추지 않은 돈이에요. 은행 캐시백과 마찬가지로 매출·매출세액에 더하지 않아요. 두 분류 모두 기존 출처와 금액은 그대로예요.</p>':'<p>이 거래만 목적 확인 완료로 저장해요. 부가세 공제액은 입력하지 않으며, 일반 사업비는 세액 확인 전까지 검토 상태예요.</p>')+
 '<label class="q-check"><input type="checkbox" data-reviewed>증빙과 맞춰 이 거래의 용도를 확인했어요</label>'+
 '<div class="fin-category-options"><button type="button" data-no>취소</button><button type="button" data-yes disabled>이 한 건 분류 저장</button></div><p role="alert"></p>';
 const yes=d.querySelector('[data-yes]'),no=d.querySelector('[data-no]'),cat=d.querySelector('select'),seen=d.querySelector('[data-reviewed]');
 d.onchange=()=>{yes.disabled=!seen.checked||!options.includes(cat.value);};
 no.onclick=()=>d.close();d.addEventListener('close',()=>{d.remove();if(selected===d)selected=null;});
 yes.onclick=async()=>{if(yes.disabled||!seen.checked||!options.includes(cat.value)||s!==store||mine!==epoch||!session.allowed)return;
   yes.disabled=no.disabled=cat.disabled=seen.disabled=true;
   try{const n=await s.setReviewedPurpose(fresh,cat.value,true);if(mine!==epoch||store!==s)return;
     lastMsg='저장 확인: '+n.date+' · '+won(n.amount)+' · '+n.category;d.close();draw();
   }catch(err){d.querySelector('[role=alert]').textContent=err.message;no.disabled=false;}
 };
 document.body.append(d);d.showModal();no.focus();
}
function scan(){
 const el=document.getElementById('fin-hub-panel');if(!el||el===host)return;
 host=el;host.classList.add('fin-scope','fin-panel');host.onclick=async ev=>{
  const b=ev.target.closest('button');if(!b||!session.allowed||!store)return;
  if(b.hasAttribute('data-review-refresh')){try{await store.load();}catch{lastMsg='새로 읽지 못했어요. 다시 확인해 주세요.';draw();}return;}
  if(isId(b.dataset.splitId)){
    const e=book?.entries?.[b.dataset.splitId],mode=b.dataset.op,action=F.importChargeAction(e,book);
    if(selected||!action||!(mode===action||mode==='undo'&&action==='edit'))return;
    const shown=JSON.parse(JSON.stringify(e)),s=store,mine=epoch;
    selected=importDialog({row:shown,mode,canSave:()=>s===store&&mine===epoch&&session.allowed,
      save:(op,parts)=>s.setImportCharges(shown,op,parts,true),
      closed:()=>{selected=null;},onDone:(n,op)=>{lastMsg='저장 확인: '+n.date+' · 원본 출금 '+won(n.amount)+(op==='undo'?' · 이전 분류 복원':' · 통관 명세 반영');draw();}
    });return;
  }
  if(isId(b.dataset.reviewRow)){const e=book?.entries?.[b.dataset.reviewRow];if(e)choose(e);}
 };draw();
}
onAuth(u=>{epoch++;closeDialog();lastMsg='';store=session.setUser(u,!!window.__MMT_TEST_FIN__);draw();});
new MutationObserver(scan).observe(document.getElementById('root'),{childList:true,subtree:true});scan();
