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
