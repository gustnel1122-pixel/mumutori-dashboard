const build=new URL(import.meta.url).searchParams.get('v'),q=build?'?v='+encodeURIComponent(build):'';
const {mountAdsHub}=await import('../ads-private.js'+q);
const {mountAdsTrend}=await import('../ads-trend.js'+q);
const {mountAdGuide}=await import('../ad-board-guide.mjs'+q);

let serial=0, cleanup=()=>{};
export default function renderPage({head}){
  cleanup();
  const generation=String(++serial);
  queueMicrotask(()=>{
    const root=document.querySelector('.ads-root');
    if(root?.dataset.generation!==generation)return;
    mountAdGuide(document.querySelector('.ads-guide-root'));
    const closeHub=mountAdsHub(root);
    const closeTrend=mountAdsTrend(document.querySelector('.trend-root'));
    cleanup=()=>{closeHub();closeTrend();};
  });
  return head('광고 보드','채널별 참고 자료예요. 오늘 판단과 할 일은 운영홈에서 봐요.')+
    '<div class="ads-guide-root"></div>'+
    '<section class="ads-board-data" aria-label="채널별 광고 참고 숫자"><h2>채널별 참고 숫자</h2><div class="ads-root" data-generation="'+generation+'"><p class="ad-board-empty" role="status">자료를 불러오는 중이에요.</p></div></section>'+
    '<section class="trend-root" aria-label="트렌드에서 광고까지"></section>';
}
