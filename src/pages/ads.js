const build=new URL(import.meta.url).searchParams.get('v'),q=build?'?v='+encodeURIComponent(build):'';
const {mountAdsDaily}=await import('../ads-daily.js'+q);
const {mountAdsTrend}=await import('../ads-trend.js'+q);

let serial=0, cleanup=()=>{};
export default function renderPage(){
  cleanup();
  const generation=String(++serial);
  queueMicrotask(()=>{
    const root=document.querySelector('.ad-daily');
    if(root?.dataset.generation!==generation)return;
    const closeDaily=mountAdsDaily(root),closeTrend=mountAdsTrend(document.querySelector('.trend-root'));
    cleanup=()=>{closeDaily();closeTrend();};
  });
  return '<header class="ht-head"><h1>광고</h1></header>'+
    '<section class="ht-card ad-daily" aria-label="최근 2주 광고" data-generation="'+generation+'"><p class="ht-none" role="status">불러오는 중이에요.</p></section>'+
    '<section class="trend-root" aria-label="오늘 뜨는 말"></section>';
}
