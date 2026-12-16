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
  return `<div class="home-heading"><div><div class="eyebrow">무무토리 운영실</div><h1>광고 보고서<span class="title-dot">.</span></h1></div><a class="inline-link home-ad-link" href="ads.html">광고 메뉴 ↗</a></div>
  <section id="home-ad-reports" aria-label="운영 홈 광고 보고서" data-generation="${generation}"><p class="note" role="status">보고서를 불러오는 중이에요.</p></section>`;
}
