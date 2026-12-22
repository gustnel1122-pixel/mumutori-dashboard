const won=n=>Number(n||0).toLocaleString('ko-KR')+'원';
const groupName={duty:'관세',warehouse:'창고료',importVat:'수입부가세 (증빙 검토)'};
export function importDialog({row,mode,canSave,save,onDone,closed}){
 const F=window.FinCore,current=F.importChargeParts(row),undo=mode==='undo',form=document.createElement('dialog');
 const label=undo?'통관 명세 되돌리기':current?'통관 명세 수정':'통관 비용 나누기';
 form.className='fin-category-sheet fin-scope';form.setAttribute('aria-labelledby','import-title');
 form.innerHTML='<header><div><h2 id="import-title"></h2><p data-bank></p></div></header><div data-fields></div><p data-match></p>'+
 '<p>원래 출금·잔액·증빙은 그대로예요. 관세와 창고료만 매입 부대비로, 수입부가세는 별도 검토 금액으로 봅니다. 공제 확정이나 신고가 아니에요.</p>'+
 '<label class="q-check"><input type="checkbox" data-confirm>이 출금과 명세를 대조했어요</label><div class="fin-category-options"><button type="button" data-cancel>취소</button><button type="button" data-save disabled></button></div><p role="alert"></p>';
 form.querySelector('h2').textContent=label;form.querySelector('[data-bank]').textContent=[row.date,row.time,row.method,row.vendor,'원본 출금 '+won(row.amount)].filter(Boolean).join(' · ');
 const fields=form.querySelector('[data-fields]'),controls={};
 if(undo){fields.textContent='관세 '+won(current.duty)+' · 창고료 '+won(current.warehouse)+' · 수입부가세 '+won(current.importVat)+' 명세만 되돌리고 원래 분류를 복구합니다.';}
 else for(const [k,name] of Object.entries(groupName)){
  const lab=document.createElement('label'),inp=document.createElement('input');lab.textContent=name+' (원) ';inp.inputMode='numeric';inp.pattern='[0-9]+';inp.setAttribute('data-part',k);inp.autocomplete='off';inp.value=current?String(current[k]):'';lab.append(inp);fields.append(lab,document.createElement('br'));controls[k]=inp;
 }
 const confirm=form.querySelector('[data-confirm]'),yes=form.querySelector('[data-save]'),no=form.querySelector('[data-cancel]');
 yes.textContent=undo?'이 출금 명세 되돌리기':'이 출금 명세 저장';
 const parts=()=>Object.fromEntries(Object.entries(controls).map(([k,v])=>[k,/^(0|[1-9]\d{0,14})$/.test(v.value)?Number(v.value):NaN]));
 function refresh(){
   const p=parts(),total=p.duty+p.warehouse+p.importVat,ok=undo||(Number.isSafeInteger(total)&&p.duty+p.warehouse>0&&p.importVat>0&&total===row.amount);
   if(!undo)form.querySelector('[data-match]').textContent=Number.isSafeInteger(total)?'비용 '+won(p.duty+p.warehouse)+' · 수입부가세 별도 '+won(p.importVat)+' · '+(ok?'원본 합계 일치':'원본 합계와 다름'):'세 금액을 원 단위로 입력하세요.';
   yes.disabled=!canSave()||!ok||!confirm.checked;
 }
 form.oninput=refresh;form.onchange=refresh;no.onclick=()=>form.close();form.onclose=()=>{form.remove();closed?.();};
 yes.onclick=async()=>{if(!canSave()||yes.disabled||!confirm.checked)return;yes.disabled=no.disabled=confirm.disabled=true;Object.values(controls).forEach(x=>x.disabled=true);
   try{const n=await save(mode,undo?null:parts());if(!canSave())return;form.close();onDone(n,mode);}
   catch(e){form.querySelector('[role=alert]').textContent=e.message;no.disabled=false;}
 };
 document.body.append(form);form.showModal();no.focus();return form;
}
