const build=new URL(import.meta.url).searchParams.get('v'),q=build?'?v='+encodeURIComponent(build):'';
const {mountInsight}=await import('../insight.js'+q);
const {mountAdsTrend}=await import('../ads-trend.js'+q);

let serial=0, cleanup=()=>{};
export default function renderPage(){
  cleanup();
  const generation=String(++serial);
  queueMicrotask(()=>{
    const root=document.querySelector('.iv');
    if(root?.dataset.generation!==generation)return;
    const closeInsight=mountInsight(root),closeTrend=mountAdsTrend(document.querySelector('.trend-root'));
    cleanup=()=>{closeInsight();closeTrend();};
  });
  return '<div class="iv" data-generation="'+generation+'"><header class="ht-head"><h1>손님과 광고</h1></header><p class="ht-none" role="status">불러오는 중이에요.</p></div>'+
    '<section class="trend-root" aria-label="오늘 뜨는 말"></section>';
}
