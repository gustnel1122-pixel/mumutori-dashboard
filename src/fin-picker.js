import { CATEGORY_HELP } from './fin-classify.js';
const esc = s => String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
// Native modal provides focus trapping, Escape and a safe focus return.
export function chooseCategory({categories,value='',vendor='',onSelect,categoryOnly=false,contextLabel=''}) {
  document.querySelector('.fin-category-sheet')?.remove();
  const from=document.activeElement, d=document.createElement('dialog');
  d.className='fin-category-sheet fin-scope'; d.setAttribute('aria-labelledby','fin-category-title');
  d.innerHTML=`<header><div><h2 id="fin-category-title">${categoryOnly?'이 거래의 분류만 저장':'분류 고르기'}</h2><p>${categoryOnly?'이 거래의 분류만 바뀝니다. 금액·날짜·부가세·기존 확인 상태는 그대로예요.':'무엇에 쓴 돈인지 골라 주세요.'}</p></div><button type="button" data-close aria-label="닫기">✕</button></header>
    ${categoryOnly ? `<p class="q-msg">${esc(contextLabel)}</p>` : ''}
    ${categoryOnly?'<label class="q-check"><input type="checkbox" data-confirm-purpose> 결제 내용을 확인했고 이 거래의 용도를 알아요</label>':''}
    <div class="fin-category-options">${categories.map(c=>`<button type="button" data-category="${esc(c)}" aria-pressed="${c===value}"${categoryOnly?' disabled':''}><span>${esc(c)}</span><small>${esc(CATEGORY_HELP[c]||'들어온 돈의 성격을 골라 주세요.')}</small></button>`).join('')}</div>
    ${vendor&&!categoryOnly?'<label class="q-check"><input type="checkbox" class="fin-always"> 앞으로 이 거래처는 항상</label>':''}<p class="q-msg" role="alert"></p>`;
  const purpose=d.querySelector('[data-confirm-purpose]');
  purpose?.addEventListener('change',()=>d.querySelectorAll('[data-category]').forEach(b=>b.disabled=!purpose.checked));
  d.addEventListener('close',()=>{d.remove();if(from?.isConnected)from.focus();});
  d.addEventListener('click',async ev=>{
    const b=ev.target.closest('button');
    if(b?.hasAttribute('data-close')||ev.target===d){d.close();return;}
    if(!b?.dataset.category || (categoryOnly&&!purpose?.checked))return;
    const buttons=[...d.querySelectorAll('button')];buttons.forEach(x=>x.disabled=true);
    if(purpose)purpose.disabled=true;
    try{await onSelect(b.dataset.category,!!d.querySelector('.fin-always')?.checked,purpose?.checked===true);d.close();}
    catch(err){d.querySelector('[role=alert]').textContent=err.message;buttons.forEach(x=>x.disabled=categoryOnly&&!x.hasAttribute('data-close'));}
  });
  document.body.append(d);d.showModal();d.querySelector(`[aria-pressed="true"]`)?.focus();
  return d;
}

// Purpose-specific modal: no automatic merchant rules and no other editable fields.
export function confirmCardPayment({row,action,onSave}) {
  const undo=action==='undo', d=document.createElement('dialog'), from=document.activeElement;
  d.className='fin-category-sheet fin-scope';d.setAttribute('aria-labelledby','settlement-title');
  const title=undo?'카드대금 분류 되돌리기':'카드대금 납부 확인';
  const when=[row.date,row.time,row.method,row.vendor].filter(Boolean).join(' · ');
  d.innerHTML=`<header><div><h2 id="settlement-title">${title}</h2><p>${undo?'이전 분류로 복원하고 그 기준으로 합계를 다시 계산해요.':'이미 기록된 카드 구매와 중복되지 않도록 사업 지출과 부가세 계산에서 제외해요.'}</p></div></header>
    <p>${esc(when)} · <strong>${esc(Number(row.amount).toLocaleString('ko-KR'))}원</strong></p>
    <p>실제 통장 출금과 카드 구매 내역은 그대로 남아요.</p>
    <div class="fin-category-options"><button type="button" data-no>취소</button><button type="button" data-yes>${undo?'이전 분류로 복원':'카드대금이 맞아요 · 저장'}</button></div><p role="alert"></p>`;
  d.addEventListener('close',()=>{d.remove();if(from?.isConnected)from.focus();});
  const no=d.querySelector('[data-no]'),yes=d.querySelector('[data-yes]');
  no.onclick=()=>d.close();yes.onclick=async()=>{yes.disabled=no.disabled=true;
    try{await onSave();d.close();}catch(e){d.querySelector('[role=alert]').textContent=e.message;no.disabled=false;}
  };
  document.body.append(d);d.showModal();no.focus();
}
