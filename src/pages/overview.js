// 첫 화면: 회사 — 부서 일곱 곳의 오늘, 사장님 결재함, 이번 달 돈, 올라온 제안, 품절. 이전 화면은 home-ad-reports.js · overview-legacy.js와 Git 기록에 있다.
const {mountCompany}=await import(`../company-home.js?v=${document.body.dataset.build}`);
let serial=0, cleanup=()=>{};
export default function overview(){
  cleanup();
  const generation=String(++serial);
  queueMicrotask(()=>{
    const host=document.getElementById('company-home');
    if(host?.dataset.generation===generation)cleanup=mountCompany(host);
  });
  return `<section id="company-home" aria-label="운영 홈" data-generation="${generation}"><p class="ht-none" role="status">불러오는 중이에요.</p></section>`;
}
