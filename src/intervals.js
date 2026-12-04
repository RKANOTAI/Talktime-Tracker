export const duration = spans => spans.reduce((s,x)=>s+Math.max(0,x.end_ms-x.start_ms),0);
export function union(spans) {
  const result=[];
  for(const x of spans.filter(x=>x.end_ms>x.start_ms).toSorted((a,b)=>a.start_ms-b.start_ms)) {
    const last=result.at(-1);
    if(last && x.start_ms<=last.end_ms) last.end_ms=Math.max(last.end_ms,x.end_ms);
    else result.push({start_ms:x.start_ms,end_ms:x.end_ms});
  }
  return result;
}
export function intersect(a,b) {
  a=union(a); b=union(b); const out=[]; let i=0,j=0;
  while(i<a.length && j<b.length) {
    const start_ms=Math.max(a[i].start_ms,b[j].start_ms), end_ms=Math.min(a[i].end_ms,b[j].end_ms);
    if(end_ms>start_ms) out.push({start_ms,end_ms});
    if(a[i].end_ms<b[j].end_ms) i++; else j++;
  }
  return out;
}
export function subtract(a,b) {
  a=union(a); b=union(b); const out=[]; let j=0;
  for(const x of a) {
    let cursor=x.start_ms;
    while(j<b.length && b[j].end_ms<=cursor) j++;
    for(let k=j;k<b.length && b[k].start_ms<x.end_ms;k++) {
      if(b[k].start_ms>cursor) out.push({start_ms:cursor,end_ms:Math.min(b[k].start_ms,x.end_ms)});
      cursor=Math.max(cursor,b[k].end_ms);
    }
    if(cursor<x.end_ms) out.push({start_ms:cursor,end_ms:x.end_ms});
  }
  return out;
}
export function overlapSpans(spans) {
  const points=[];
  for(const s of spans) if(s.end_ms>s.start_ms) { points.push([s.start_ms,1]); points.push([s.end_ms,-1]); }
  points.sort((a,b)=>a[0]-b[0]); let n=0,last=0; const out=[];
  for(const [t,delta] of points) { if(n>=2 && t>last) out.push({start_ms:last,end_ms:t}); n+=delta; last=t; }
  return union(out);
}
export function shares(values,decimals=0) {
  const total=values.reduce((a,b)=>a+Math.max(0,b),0);
  if(!total) return values.map(()=>null);
  const scale=10**decimals, max=100*scale;
  const exact=values.map(v=>Math.max(0,v)/total*max), rounded=exact.map(Math.floor);
  const order=exact.map((v,i)=>[v-rounded[i],i]).sort((a,b)=>b[0]-a[0] || a[1]-b[1]);
  for(let n=max-rounded.reduce((a,b)=>a+b,0),i=0;i<n;i++) rounded[order[i][1]]++;
  return rounded.map(v=>v/scale);
}
export function appendSpan(list,span) {
  if(span.end_ms<=span.start_ms) return;
  const prev=list.at(-1);
  if(prev && prev.end_ms===span.start_ms && prev.participant_id===span.participant_id && prev.topic_id===span.topic_id) prev.end_ms=span.end_ms;
  else list.push(span);
}
