const q=new URLSearchParams(location.search);
const readRange=q.get('expense-summary')==='1'||q.get('expense-structure')==='1'||q.get('expense-details')==='1';
const review=!readRange&&(q.get('review')==='1'||(location.hash==='#fin-needs'&&!q.has('entry'))||q.get('push')==='1'||q.has('notice'));
if(review) await import('./fin-review-list.mjs?v=cash-purpose-20261223');
else await import('./fin-panel.js?v=cash-purpose-20261223');
