// Uses the already-loaded, authorised book in memory. No network, writes, or row display.
export function validRange(core,start,end,now=new Date()){
 const real=d=>core.validDate(d)&&Number.isFinite(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
 if(!real(start)||!real(end)||start.slice(0,7)!==end.slice(0,7)||start>end)return false;
 return end<core.kstDate(now);
}
export function bookSpendingForRange(core,book,start,end,now=new Date()){
 if(!book||!validRange(core,start,end,now))return null;
 let amountKrw=0,refundKrw=0,ownerMealKrw=0,hasAdEntry=false;
 const startTm=Date.parse(start+'T12:00:00+09:00'),endTm=Date.parse(end+'T12:00:00+09:00');
 for(let t=startTm;t<=endTm;t+=86400000){
  const s=core.summarize(book,'today',new Date(t));
  amountKrw+=s.spend;refundKrw+=s.refund;ownerMealKrw+=s.ownerMeal;
  hasAdEntry ||= s.byCategory.some(r=>r.category==='광고비'&&r.amount>0);
 }
 return {start,end,amountKrw,refundKrw,ownerMealKrw,hasAdEntry};
}
export function mountSpendingRange(root,{core,getBook,isAllowed}){
 const now=new Date(), today=core.kstDate(now);
 const yesterday=core.kstDate(new Date(now.getTime()-86400000));
 const frm=root.querySelector('form'),begin=frm.elements.start,end=frm.elements.end,output=root.querySelector('output');
 const number=new Intl.NumberFormat('ko-KR');
 const monthStart=yesterday.slice(0,7)+'-01';
 begin.value=monthStart;end.value=yesterday;begin.max=end.max=yesterday;
 const note=root.querySelector('.fin-range-basis');let request=null;
 function reset(){request=null;output.textContent='';note.textContent='';}
 function draw(){
  if(!isAllowed()){reset();return;}
  if(!request)return;
  const r=bookSpendingForRange(core,getBook(),request.start,request.end);
  if(!r){output.textContent='기간을 확인해 주세요.';note.textContent='같은 달에서 오늘 이전까지 선택해 주세요.';return;}
  output.textContent=number.format(r.amountKrw)+'원';
  note.textContent=r.start+'~'+r.end+' (한국시간). 기존 공용 장부 지출 기준 · 사장님 인출·카드대금·계좌 이동·별도 검토 수입부가세 제외 · 받은 환불 차감. '
   +(r.hasAdEntry?'광고비로 분류한 장부 결제 포함. ':'광고비 포함 여부는 미확인. ')
   +(r.ownerMealKrw?'장부상 본인 식비 포함(세무 신고 비용과 다름).':'세무 신고 비용과는 달라요.');
 }
 frm.addEventListener('submit',e=>{e.preventDefault();if(!isAllowed())return;request={start:begin.value,end:end.value};draw();});
 frm.addEventListener('input',reset);
 return {draw,reset};
}
