// Shared copy and policy for the two read-only advertising screens.
export const REEL_CANDIDATE=Object.freeze({
 title:'군호구마 강탈사건',
 url:'https://www.instagram.com/mumutori_shop/reel/Dg9x_8mzf1C/',
});
export const TERMS=Object.freeze([
 ['링크 클릭','광고의 링크나 버튼을 눌러 자세히 보려 한 횟수예요. 프로필이나 상품으로 갈 수 있지만, 페이지가 열린 횟수도 구매도 아니에요.'],
 ['구매 집계 확인 안 됨','광고 보고서에 구매 건수가 없거나 확인이 끝나지 않았어요. 구매 0건이라는 뜻은 아니에요. 0건은 원본에서 0을 확인한 경우만 써요.'],
 ['광고비 대비 매출','광고비 1만 원에 광고로 잡힌 매출 2만 원이면 200%예요. 원가·수수료·취소를 빼기 전이라 이익은 아니에요.'],
]);
export const EXPLAIN=Object.freeze({
 views:'노출은 화면에 뜬 횟수예요. 한 사람이 여러 번 봐도 각각 셀 수 있어요.',
 paid:'광고로 잡힌 구매·매출은 광고 서비스의 기록이에요. 매장이나 쇼핑몰 전체 주문·실제 정산과는 달라요.',
});
function el(tag,cls,t){
 const n=document.createElement(tag);if(cls)n.className=cls;if(t!=null)n.textContent=t;return n;
}
export function mountAdGuide(host,{compact=false}={}){
 const panel=el('section',compact?'ad-guide ad-guide--compact':'ad-guide');
 const title=el('h2','ad-guide-title',compact?'이 숫자는 이렇게 읽어요':'광고 보드, 여기부터 보세요');
 const lead=el('p','ad-guide-lead',compact?'클릭이 늘었다고 구매가 늘었다고 볼 수 없어요.':'쓴 돈을 보고, 어떤 구매가 집계됐는지 확인한 다음, 오늘 할 일을 봐요.');
 const terms=el('dl','ad-guide-terms');
 for(const [name,description] of TERMS.slice(0,compact?2:3)){
  const item=el('div','ad-guide-term');
  const d=el('dd');
  for(const row of description.split(/(?<=[.!?])\s+(?=[가-힣A-Za-z0-9])/u))d.append(el('span','journal-text-line',row));
  item.append(el('dt','',name),d);terms.append(item);
 }
 panel.append(title,lead,terms);
 if(!compact){
  const more=el('details','ad-guide-more'),a=el('a','ad-guide-link','오늘 광고 보고와 할 일 보기 →');
  more.append(el('summary','','노출과 실제 주문은 어떻게 달라요?'),el('p','',EXPLAIN.views),el('p','',EXPLAIN.paid));
  a.href='index.html';
  const foot=el('div','ad-guide-foot');
  foot.append(el('p','','이 보드는 채널별 참고 자료예요. 집계가 비었거나 예전 기록이면 오늘 집행 상태를 알 수 없어요.'));
  a.classList.add('ad-guide-link--primary');lead.after(a);panel.append(more,foot);
 }
 host.replaceChildren(panel);
}