// 첫 화면: 지금 할 일 · 이번 달 매출과 쓴 돈 · 품절 · 어제 광고. 이전 화면은 home-ad-reports.js · overview-legacy.js와 Git 기록에 있다.
const {mountHomeToday}=await import(`../home-today.js?v=${document.body.dataset.build}`);
let serial=0, cleanup=()=>{};
export default function overview(){
  cleanup();
  const generation=String(++serial);
  queueMicrotask(()=>{
    const host=document.getElementById('home-today');
    if(host?.dataset.generation===generation)cleanup=mountHomeToday(host);
  });
  return `<section id="home-today" aria-label="운영 홈" data-generation="${generation}"><p class="ht-none" role="status">불러오는 중이에요.</p></section>`;
}
