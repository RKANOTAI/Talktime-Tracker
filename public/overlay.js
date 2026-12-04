import {esc,time,subscribe,stateLabel} from './shared.js';
import {themePresets} from './themes.js';
const root=document.querySelector('#overlay'),connection=document.querySelector('#connection'),params=new URLSearchParams(location.search);
let last,previewOverlay=null;
// Drafts are accepted only in the dock's same-origin preview iframe.
window.addEventListener('message',event=>{
  if(params.get('preview')!=='1' || window.parent===window || event.source!==window.parent || event.origin!==location.origin || event.data?.type!=='talk-time-preview') return;
  const value=event.data.overlay;
  if(value!==null && (typeof value!=='object' || Array.isArray(value))) return;
  previewOverlay=value; if(last) render(last);
});
function reconcile(parent,next) {
  if(parent.childNodes.length!==next.childNodes.length) { parent.replaceChildren(...next.childNodes); return; }
  for(let i=0;i<next.childNodes.length;i++) {
    const old=parent.childNodes[i],fresh=next.childNodes[i];
    if(old.nodeType!==fresh.nodeType || old.nodeName!==fresh.nodeName) { old.replaceWith(fresh.cloneNode(true)); continue; }
    if(old.nodeType===Node.TEXT_NODE) { if(old.textContent!==fresh.textContent) old.textContent=fresh.textContent; continue; }
    if(old.nodeType!==Node.ELEMENT_NODE) continue;
    for(const attr of [...old.attributes]) if(!fresh.hasAttribute(attr.name)) old.removeAttribute(attr.name);
    for(const attr of [...fresh.attributes]) if(old.getAttribute(attr.name)!==attr.value) old.setAttribute(attr.name,attr.value);
    reconcile(old,fresh);
  }
}
function render(s) {
  last=s; const o={...s.overlay,...previewOverlay};
  const requestedTheme=params.get('theme');
  if(Object.hasOwn(themePresets,requestedTheme) && requestedTheme!==o.theme) Object.assign(o,themePresets[requestedTheme]);
  const layouts=['horizontal','vertical','compact','cards','bar']; if(layouts.includes(params.get('layout'))) o.layout=params.get('layout');
  const person=params.get('participant'),people=person?s.participants.filter(p=>p.id===person):s.participants;
  const salon=o.theme==='salon';
  const color=p=>salon?(s.participants.findIndex(x=>x.id===p.id)===0?o.accentA:s.participants.findIndex(x=>x.id===p.id)===1?o.accentB:p.color):p.color;
  root.className=o.layout+' theme-'+o.theme+(person?' single':'')+(o.animate?' animate':'');
  document.body.style.setProperty('--bottomOffset',o.bottomOffset+'px');
  const rgba=o.background.match(/\w\w/g).map(x=>parseInt(x,16));
  const vars={'size':o.fontSize+'px','font':o.font,'gap':o.gap+'px','padding':o.padding+'px','maxWidth':o.maxWidth+'px','align':{start:'flex-start',center:'center',end:'flex-end'}[o.align],background:`rgba(${rgba.join(',')},${o.opacity})`,border:o.border,borderWidth:o.borderWidth+'px',radius:o.radius+'px'};
  for(const [k,v] of Object.entries(vars)) root.style.setProperty('--'+k,v);
  const fmt=(ms,down=false)=>time(ms,{down,tenths:o.tenths,overflow:down&&s.overflow==='overtime'});
  const speakingLabel=p=>salon?(s.status==='paused'?'En pause':s.status==='ended'?'Échange terminé':({active:'En parole',ending:'En parole',silent:'À l’écoute',candidate:'Début de parole',muted:'Micro coupé',unknown:'Sans mesure'}[p.state]??stateLabel(p.state))):stateLabel(p.state);
  const cards=people.map(p=>`<section class="person ${o.speaking&&['active','ending'].includes(p.state)?'speaking':''} ${p.remainingMs<=0?'expired':''}" style="--person:${esc(color(p))}">
    <div class="identity">${o.names?`<div class="name">${o.speaking&&o.icons?'<i class="dot"></i>':''}<span>${esc(p.name)}</span></div>`:''}${o.speaking?`<div class="status">${esc(speakingLabel(p))}${p.remainingMs<=0&&o.remaining?' · Temps écoulé':''}</div>`:p.remainingMs<=0&&o.remaining?'<div class="status">Temps écoulé</div>':''}</div>
    <div class="numbers">${o.elapsed?`<span class="readout"><span class="caption">Parole</span><span class="elapsed">${fmt(p.correctedMs)}</span></span>`:''}${o.elapsed&&o.remaining?'<span class="separator">/</span>':''}${o.remaining?`<span class="readout budget"><span class="caption">Temps restant</span><span class="remaining">${fmt(p.remainingMs,true)}</span></span>`:''}${o.percentage?`<span class="readout part"><span class="caption">Part de parole</span><span class="share">${p.share===null?'—':p.share+'%'}</span></span>`:''}</div>
    ${o.utilization?`<span class="share">${p.utilization===null?'—':Math.round(p.utilization)+'% du budget'}</span>`:''}
    ${o.interruptions?`<span class="status">${p.initiated} interruption(s) potentielle(s)</span>`:''}
    ${o.turns||o.average||o.longest?`<span class="status">${o.turns?p.turns+' prises de parole · ':''}${o.average?'Moy. '+fmt(p.averageMs)+' · ':''}${o.longest?'Max. '+fmt(p.longestMs):''}</span>`:''}</section>`).join('');
  const extras=[o.silence?'Silence '+fmt(s.metrics.silenceMs):'',o.overlap?'Simultané '+fmt(s.metrics.overlapMs):'',o.session?'Session '+fmt(s.sessionMetrics.wallMs):''].filter(Boolean);
  const title=(o.salonTitle??'').trim();
  const chapter=salon?`<div class="salon-heading ${title?'':'no-title'}">${title?`<span class="salon-title">${o.icons?'<i class="salon-leaf" aria-hidden="true"></i>':''}<span class="salon-copy">${esc(title)}</span></span>`:''}${o.topic?`<span class="salon-topic">${esc(s.topic.name)}</span><span class="salon-state">${s.demo?'DÉMO · ':''}${({running:'ÉCHANGE EN COURS',paused:'EN PAUSE',ended:'TERMINÉ',ready:'PRÊT'})[s.status]??''}</span>`:''}</div>`:`<div class="eyebrow"><span>${esc(s.topic.name)}</span><span>${s.demo?'DÉMONSTRATION · ':''}${s.status==='paused'?'EN PAUSE':s.status==='ended'?'TERMINÉ':''}</span></div>`;
  const html=`<div class="panel">${o.topic||(salon&&title)?chapter:''}<div class="people">${cards}</div>${o.bar?`<div class="progress" role="img" aria-label="Répartition de parole">${s.participants.map(p=>`<span style="width:${p.share??0}%;background:${color(p)}"></span>`).join('')}</div>`:''}${extras.length?`<div class="extras">${extras.map(esc).join(' · ')}</div>`:''}${o.alerts&&s.alerts.length?`<div class="alerts">${s.alerts.map(a=>esc(a.message)).join(' · ')}</div>`:''}</div>`;
  const template=document.createElement('template'); template.innerHTML=html; reconcile(root,template.content);
}
subscribe({onState:render,onConnection:connected=>{ connection.hidden=connected || last?.overlay.disconnected===false; }});
