// Main content only. Old overview remains in overview-legacy.js and Git history.
const {mountHomeAdReports}=await import(`../home-ad-reports.js?v=${document.body.dataset.build}`);
let serial=0, cleanup=()=>{};
export default function overview(){
  cleanup();
  const generation=String(++serial);
  queueMicrotask(()=>{
    const host=document.getElementById('home-ad-reports');
    if(host?.dataset.generation===generation)cleanup=mountHomeAdReports(host);
  });
  return `<section id="home-ad-reports" aria-label="운영 홈 광고 보고서" data-generation="${generation}"><p class="note" role="status">보고서를 불러오는 중이에요.</p></section>`;
}
