// Generic operator template; no account values or decisions reside in static code.
const build = new URL(import.meta.url).searchParams.get('v');
const query = build ? '?v='+encodeURIComponent(build) : '';
const {SOURCES,METRICS,summaries} = await import('./home-ad-reports-core.mjs'+query);
const labels={day:'일간',week:'주간 (월~일)',month:'월간 (달력월)'};
const nf=new Intl.NumberFormat('ko-KR',{maximumFractionDigits:4});
export const textForNumber=n=>nf.format(n);
export const currencyLabel=(v,c)=>c==='USD'?'US$'+textForNumber(v):c==='KRW'?textForNumber(v)+'원':textForNumber(v)+' (통화 미확인)';
export const purchaseProof={meta_omni_purchase:'Meta 광고 귀속 omni_purchase · 실제 주문·정산과 별개',
 naver_purchase_complete:'네이버 구매완료 · 실제 주문·취소·정산과 별개'};
const dateFmt=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export const kstStamp=v=>dateFmt.format(Date.parse(v));
export const policy='인스타·네이버 광고 중지 유지 · 조회와 분석만. 생성·편집·증액·예약·재가동 금지.';
export const hints=Object.freeze([
 ['요약 · 미작성','사실 1개 → 판단 1개 → 다음 무지출 확인 1개. 숫자 자동 수집만으로는 판단을 기입하지 않아요.'],
 ['비교 · 미확인','동일 채널·범위·통화·구매 정의·마감 기준의 직전 동기간만 비교. 포함일 수가 다르면 차이부터 적어요.'],
 ['실제 구매 · 별도 확인','플랫폼 구매 귀속과 실제 주문·취소 반영 순매출을 대조해요. 전체/대체 전환, 링크 클릭·저장·공유는 매출이 아니에요.'],
 ['다음 행동 · 미작성','담당·확인 기한·근거 링크와 빠진 값. 광고는 계속 중지; 돈 안 드는 검증 한 가지만 지정해요.'],
]);
const safeLine=s=>String(s??'').replace(/[\r\n\t]+/g,' ').replace(/([|<>])/g,'\\$1');
const metric=(entry,k,cur)=>{
 if(!entry)return '미확인';
 return k==='spend'||k==='purchaseRevenue'?currencyLabel(entry.sum,cur):textForNumber(entry.sum);
};
export function makeReportDraft(range,rows=[]){
 const isDay=range.kind==='day', label=labels[range.kind];
 const formatRatio=(o,key,p)=>!o?'미확인':(key==='ctr'||key==='roas'?textForNumber(o.value)+'%':currencyLabel(o.value,p.currency))+(isDay?'':(' ('+o.count+'일 공통)'));
 const out=['# 무무토리 광고 '+label+' 보고서',
   '- 기간(KST): '+(isDay?range.anchor:range.start+' ~ '+range.end),
   '- 집행상태: '+policy,
   '- 요약(확인 사실 → 판단 → 다음 확인): 미작성',
   '- 비교 기준: 동일 채널·범위·통화·구매 정의의 직전 동기간. 확정 범위·포함일 수 일치 여부 먼저 확인.',
   '- 표기: 0=원본이 확인해 준 0 / 미확인=미제공·추적 미검수 / 미수집=원본·연결 실패 / 미작성=작성자 판단 없음.',''];
 for(const src of Object.keys(SOURCES)){
   if(src==='meta')out.push('## 인스타 자연 릴스 · @mumutori_shop (유료와 별개)',
     '- 후보 URL / 게시 후 24h·48h / 목적(매장·상품·브랜드) / 관측시각: 미확인',
     '- 도달 / 비팔로워 비율 / 저장 / 공유 / 평균 시청초·길이 / 조회 원본: 미확인',
     '- 저장+공유÷도달·평균 시청초÷길이 / 동일 비교군·중앙값 / 유료 혼입 여부: 미확인',
     '- 근거와 판단(검토·보류·제외) / 다음 무지출 행동: 미작성. 자연 반응은 구매나 집행 승인이 아님.','');
   const c=SOURCES[src],s=summaries(rows,src,range), exp=isDay?range.days.length:range.closedEligible.length;
   out.push('## '+c.label,
     '- 출처/범위: '+c.proof+' · '+c.currency,
     '- 마감 반영: '+s.closedDays+'/'+exp+'일, 부분 마감 '+s.partialClosedDays+'일, 잠정치 '+s.intradayDays+'일, 실패 '+s.blockedDays+'일',
     '- 미수집 또는 미제공 날짜: '+(s.missingDays.join(', ')||'표시할 날짜 없음')+' / 수치 없는 응답: '+(s.emptyDays.join(', ')||'없음'),
     '- 수집시각·상태(KST): '+(s.rows.map(x=>safeLine(x.day+' '+kstStamp(x.asOf)+' / '+(x.status==='blocked'?'실패':x.period!=='closed'?'중간':x.status==='partial'?'부분 마감':'마감'))).join('; ')||'미수집'));
   if(!s.blocks.length)out.push('- 수치: 미확인');
   for(const b of s.blocks){
     const state=Object.entries(METRICS).map(([k,v])=>v+' '+metric(b.metrics[k],k,b.currency)+(!isDay&&b.metrics[k]?' ('+b.metrics[k].count+'/'+exp+'일)':''));
     out.push('- 집계 범위 / 통화: '+safeLine(b.scope)+' / '+safeLine(b.currency||'미확인'),
       '- '+state.join(' · '),
       '- 클릭률 '+formatRatio(b.ctr,'ctr',b)+' · 클릭당 비용 '+formatRatio(b.cpc,'cpc',b)+' · 구매당 비용 '+formatRatio(b.cpa,'cpa',b)+' · 구매 ROAS '+formatRatio(b.roas,'roas',b),
       '- 구매 정의: '+(purchaseProof[b.conversionScope]||'미확인·미검수'));
   }
   out.push('- 전체/대체 전환: 미확인 (자동 집계 대상 아님, 확인 시 구매와 분리)',
     '- 실제 주문 / 취소 반영 순매출 / 확인 출처: 미확인',
     '- 직전 동기간 대비 / 변화의 근거 / 판단: 미작성','');
 }
 out.push('## 정리',
   '- 빠진 자료·실패 이유 / 마지막 정상 수집 / 다음 검증일: 미작성',
   '- 다음 무지출 행동 / 담당 / 기한 / 근거 링크: 미작성',
   '- 주·월 산식: 마감값만 합산. 클릭률·CPC·CPA·ROAS는 같은 항목을 함께 확인한 날의 분자·분모 합으로 다시 계산. 서로 다른 채널·통화·기여 정의는 합치지 않음.',
   '- 광고 중지 유지. 재개는 별도 명시 승인 필요.','');
 return out.join('\n');
}
