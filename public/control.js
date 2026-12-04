import {esc,time,subscribe,stateLabel} from './shared.js';
import {themePresets,themeNames} from './themes.js';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)], token=$('meta[name=control-token]').content;
let state,initialized=false,draftPeople=[],lastSources='',lastRestore='',toastTimer,audioContext,lastSound='',lastCalibrationHTML='';
let overlayDraft=null,overlayRevision=0,lastPreviewPayload='';
const get=(o,key)=>key.split('.').reduce((a,k)=>a?.[k],o);
const set=(o,key,value)=>{ const keys=key.split('.'),last=keys.pop(); keys.reduce((a,k)=>a[k],o)[last]=value; };
async function api(route,data) {
  const res=await fetch('/api/'+route,{method:data===undefined?'GET':'POST',headers:{'X-Control-Token':token,...(data===undefined?{}:{'Content-Type':'application/json'})},body:data===undefined?undefined:JSON.stringify(data)});
  if(!res.ok) { let message='Requête impossible'; try { message=(await res.json()).error; } catch{} throw Error(message); }
  return res.json();
}
function showError(err) { $('#error').textContent=err.message??String(err); $('#error').hidden=false; }
function toast(text) { $('#error').hidden=true; $('#toast').textContent=text; $('#toast').hidden=false; clearTimeout(toastTimer); toastTimer=setTimeout(()=>$('#toast').hidden=true,3500); }
const run=fn=>async ev=>{ try { await fn(ev); } catch(err) { showError(err); } };
const action=async(action,extra={})=>{ await api('action',{action,...extra}); };
const bind=(id,fn)=>$(id).addEventListener('click',run(fn));
async function refreshForms() { const fresh=await api('control'); state=fresh; populate(); render(fresh); }
function inputValue(el) { return el.type==='checkbox'?el.checked:el.hasAttribute('data-number')?Number(el.value):el.value; }
function readOverlayControls() {
  const o={...state.config.overlay}; $$('[data-overlay]').forEach(el=>o[el.dataset.overlay]=inputValue(el)); return o;
}
function sendPreview(force=false) {
  if(!state) return;
  const overlay=overlayDraft??state.config.overlay,payload=JSON.stringify(overlay);
  if(force || payload!==lastPreviewPayload) { $('#preview').contentWindow?.postMessage({type:'talk-time-preview',overlay},location.origin); lastPreviewPayload=payload; }
  $('#overlay-save-state').textContent=overlayDraft?'Aperçu modifié · changements non enregistrés':'Réglages enregistrés · utilisés sur le stream';
}
function previewChange(event) {
  if(!state || !event.target.matches('[data-overlay]')) return;
  if(event.target.dataset.overlay==='theme') {
    const preset=themePresets[event.target.value];
    if(preset) for(const [key,value] of Object.entries(preset)) {
      const field=$(`[data-overlay="${key}"]`);if(field) field.value=value;
    }
  }
  const draft=readOverlayControls();overlayDraft=JSON.stringify(draft)===JSON.stringify(state.config.overlay)?null:draft;
  overlayRevision++;sendPreview();
}
function fillSettings() { $$('[data-setting]').forEach(el=>{ const v=get(state.config,el.dataset.setting); if(el.type==='checkbox') el.checked=v; else el.value=Array.isArray(v)?v.join(', '):v; }); }
async function saveSettings(form,extra={}) {
  const config=structuredClone(state.config);
  form.querySelectorAll('[data-setting]').forEach(el=>{
    let value=inputValue(el); if(el.dataset.setting==='alerts.budgetWarningsSec') value=el.value.split(',').filter(x=>x.trim()).map(Number);
    set(config,el.dataset.setting,value);
  });
  if(form.id==='session-form' && config.mode!==state.config.mode) { config.overlay.elapsed=config.mode!=='down'; config.overlay.remaining=config.mode!=='up'; }
  Object.assign(config,extra); await api('settings',config); await refreshForms(); toast('Réglages enregistrés');
}
const overlayLabels={names:'Noms',elapsed:'Temps consommé',remaining:'Temps restant',percentage:'Part de parole',bar:'Barre de répartition',topic:'Nom du thème',speaking:'Indicateur de parole',alerts:'Alertes visuelles',silence:'Silence global',overlap:'Parole simultanée',interruptions:'Interruptions potentielles',session:'Durée de session',turns:'Nombre de prises de parole',average:'Durée moyenne',longest:'Plus longue prise',utilization:'Utilisation du budget',disconnected:'Indicateur de connexion perdue',tenths:'Dixièmes de seconde',icons:'Icône de parole',animate:'Animations légères'};
const overlayFields={theme:['Ambiance','select',themeNames],salonTitle:['Titre de l’overlay (Salon, vide = masqué)','text'],layout:['Disposition','select',{'horizontal':'Horizontale','vertical':'Verticale','compact':'Compacte','cards':'Deux cartes / N cartes','bar':'Barre seule'}],font:['Police','text'],fontSize:['Taille du texte (px)','number',0,180],maxWidth:['Largeur maximale (px)','number',320,3840],bottomOffset:['Distance du bas (px)','number',0,1000],accentA:['Accent de la première voix (Salon)','color'],accentB:['Accent de la seconde voix (Salon)','color'],gap:['Espacement (px)','number',0,200],padding:['Marge intérieure (px)','number',0,200],align:['Alignement','select',{start:'Début',center:'Centre',end:'Fin'}],background:['Couleur de fond','color'],opacity:['Opacité du fond (0 à 1)','number',0,1,'any'],border:['Couleur du contour','color'],borderWidth:['Épaisseur du contour','number',0,20],radius:['Arrondi (px)','number',0,200]};
const alertLabels={enabled:'Toutes les alertes activées',sound:'Son dans le dock (facultatif)',cooldownMs:'Cooldown par type et personne (ms)',visibleMs:'Durée visible (ms)',budgetWarningsSec:'Avertissements de budget (secondes, séparées par virgules)',budgetLow:'Alerte budget faible',budgetExpired:'Alerte temps écoulé',overlap:'Alerte chevauchement prolongé',overlapMs:'Seuil de chevauchement (ms)',interruptions:'Alerte interruptions potentielles répétées',interruptionCount:'Nombre sur la fenêtre',windowMs:'Fenêtre des alertes (ms)',imbalance:'Alerte de déséquilibre',imbalancePercent:'Seuil de part de parole (%)',imbalanceMinSpeechMs:'Parole cumulée minimale (ms)'};
const interruptLabels={incumbentMs:'Parole préalable minimale (ms)',overlapMs:'Chevauchement minimal (ms)',simultaneousMs:'Démarrage simultané : tolérance (ms)',takeoverMs:'Poursuite pour prise de tour (ms)',mergeMs:'Déduplication des épisodes (ms)',classifyTakeover:'Classifier les prises de tour potentielles'};
function createFields() {
  $('#overlay-toggles').innerHTML=Object.entries(overlayLabels).map(([k,label])=>`<label class="check"><input type="checkbox" data-overlay="${k}">${label}</label>`).join('');
  $('#overlay-fields').innerHTML=Object.entries(overlayFields).map(([k,[label,type,min,max,step]])=>`<label>${label}${type==='select'?`<select data-overlay="${k}">${Object.entries(min).map(([v,n])=>`<option value="${v}">${n}</option>`).join('')}</select>`:`<input data-overlay="${k}" type="${type}" ${type==='number'?`min="${min}" max="${max}" step="${step??1}" data-number`:''}>`}</label>`).join('');
  $('#alert-fields').innerHTML=[...Object.entries(alertLabels).map(([k,label])=>['alerts.'+k,label]),...Object.entries(interruptLabels).map(([k,label])=>['interruption.'+k,label])].map(([key,label])=>{
    const v=get(state.config,key),bool=typeof v==='boolean'; return `<label class="${bool?'check':''}">${bool?'':label}<input data-setting="${key}" type="${bool?'checkbox':Array.isArray(v)?'text':'number'}" ${typeof v==='number'?'data-number min="0"':''}>${bool?label:''}</label>`;
  }).join('');
}
function sourceOptions(p) {
  const list=state.obs.inputs??[]; const selected=list.find(i=>p.sourceUuid&&i.inputUuid?p.sourceUuid===i.inputUuid:p.sourceName===i.inputName);
  return `<option value="">Sélectionner une source</option>`+(!selected&&p.sourceName?`<option value="missing" selected>${esc(p.sourceName)} · indisponible</option>`:'')+list.map((i,n)=>`<option value="${n}" ${i===selected?'selected':''}>${esc(i.inputName)}</option>`).join('');
}
function renderParticipants() {
  $('#participant-fields').innerHTML=draftPeople.map((p,n)=>{
    const d=p.detection??state.config.detection;
    return `<section class="person-fields" data-person="${esc(p.id)}"><div class="person-heading"><b>Intervenant ${n+1} · ${esc(p.id)}</b><div class="row"><button type="button" data-move="${n}" data-direction="-1" aria-label="Monter">↑</button><button type="button" data-move="${n}" data-direction="1" aria-label="Descendre">↓</button><button type="button" data-remove="${n}">Retirer</button></div></div><div class="grid"><label>Nom<input data-person-field="name" value="${esc(p.name)}" maxlength="80" required></label><label>Couleur<input data-person-field="color" type="color" value="${esc(p.color)}"></label><label>Budget (secondes)<input data-person-field="budgetMs" type="number" min="0" max="604800" step="0.1" value="${p.budgetMs/1000}" required></label><label>Source OBS<select data-person-source>${sourceOptions(p)}</select></label>${Object.entries({openDb:'Ouverture (dBFS)',closeDb:'Fermeture (dBFS)',attackMs:'Avant activation (ms)',releaseMs:'Pause tolérée (ms)',staleMs:'Sans mesure (ms)'}).map(([k,label])=>`<label>${label}<input type="number" data-detection="${k}" value="${d[k]}" step="1" required></label>`).join('')}</div></section>`;
  }).join('');
}
function readParticipants() {
  return $$('#participant-fields [data-person]').map((section,n)=>{
    const p={...draftPeople[n],detection:{...(draftPeople[n].detection??state.config.detection)}};
    section.querySelectorAll('[data-person-field]').forEach(el=>p[el.dataset.personField]=el.dataset.personField==='budgetMs'?Number(el.value)*1000:el.value);
    section.querySelectorAll('[data-detection]').forEach(el=>p.detection[el.dataset.detection]=Number(el.value));
    const source=section.querySelector('[data-person-source]').value;
    if(source!=='missing') { const input=source!==''?state.obs.inputs[Number(source)]:null; p.sourceName=input?.inputName??''; p.sourceUuid=input?.inputUuid??''; }
    return p;
  });
}
function populate() {
  draftPeople=structuredClone(state.config.participants); createFields(); fillSettings(); renderParticipants();
  $$('[data-overlay]').forEach(el=>{ const v=(overlayDraft??state.config.overlay)[el.dataset.overlay]; if(el.type==='checkbox') el.checked=v; else el.value=v; });
  $('#obs-url').value=state.obs.url; $('#obs-password').placeholder=state.obs.passwordSet?'Mot de passe déjà configuré (laisser vide pour le conserver)':'Mot de passe du serveur OBS';
  $('#correction-person').innerHTML=state.participants.map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join('');
  $('#topic-budgets').innerHTML=state.config.participants.map(p=>`<label>${esc(p.name)} · secondes<input data-topic-budget="${p.id}" type="number" min="0" max="604800" step="0.1" value="${p.budgetMs/1000}"></label>`).join('');
  const selected=$('#overlay-person').value;
  $('#overlay-person').innerHTML='<option value="">Tous les intervenants</option>'+state.participants.map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join(''); $('#overlay-person').value=selected;
  $('#profiles').innerHTML=Object.keys(state.config.profiles).map(name=>`<option>${esc(name)}</option>`).join(''); updateURL();
  lastSources=JSON.stringify(state.obs.inputs);
  sendPreview(true);
}
function render(s) {
  state=s; if(!initialized) { populate(); initialized=true; }
  $('#topic-title').textContent=s.topic.name;
  $('#session-status').textContent=({ready:'Prêt à démarrer',running:'Mesure en cours',paused:'Session en pause',ended:'Session terminée'})[s.status]+` · ${time(s.sessionMetrics.wallMs)} hors pauses`;
  $('#start').textContent=s.status==='paused'?'Reprendre':'Démarrer'; $('#start').disabled=s.status==='running'||s.status==='ended'||!!s.restore; $('#pause').disabled=s.status!=='running';
  $('#finish').disabled=s.status==='ready'||s.status==='ended'; $('#demo-label').hidden=!s.demo;
  $('#obs-message').textContent=s.obs.message; $('#auto-state').textContent=s.automation.manualHold?'Commandes manuelles prioritaires : automatisation suspendue.':`Enregistrement ${s.automation.record?'actif':'inactif'} · Stream ${s.automation.stream?'actif':'inactif'}`;
  if(s.storageError) showError(s.storageError);
  const cards=s.participants.map(p=>{
    const m=s.meters.find(x=>x.id===p.id),d=s.config.participants.find(x=>x.id===p.id)?.detection??s.config.detection;
    return `<section class="live-card ${p.state} ${p.remainingMs<=0?'expired':''}" style="--person:${p.color}"><div class="person-title"><span>${esc(p.name)}</span><span>${p.share===null?'—':p.share+'%'}</span></div><div class="live-time">${s.mode==='down'?`<span class="remaining">${time(p.remainingMs,{down:true,overflow:s.overflow==='overtime'})}</span>`:time(p.correctedMs)}${s.mode==='mixed'?` <small>/ <span class="remaining">${time(p.remainingMs,{down:true,overflow:s.overflow==='overtime'})}</span></small>`:''}</div><div class="mini"><span>${esc(stateLabel(p.state))}${m?.muted?' · Mute OBS':''}</span><span>${p.remainingMs<=0?'Temps écoulé':Math.round(p.utilization??0)+'% du budget'}</span></div><div class="meter"><span style="width:${Math.max(0,Math.min(100,((m?.db??-120)+80)/80*100))}%"></span><i style="left:${Math.max(0,(d.openDb+80)/80*100)}%"></i></div><div class="mini"><span>${m?.stale?'Source indisponible':(m?.db??-120).toFixed(1)+' dBFS'}</span><span>${p.turns} prises · brut ${time(p.speechMs)}</span></div></section>`;
  }).join('');
  $('#live-cards').innerHTML=cards; $('#sharebar').innerHTML=s.participants.map(p=>`<span style="width:${p.share??0}%;background:${p.color}"></span>`).join('');
  $('#quick-stats').innerHTML=[['Session',s.sessionMetrics.wallMs],['Thème',s.metrics.wallMs],['Silence',s.metrics.silenceMs],['Simultané',s.metrics.overlapMs],['Sans mesure',s.metrics.unknownMs]].map(([label,ms])=>`<span>${label}<b>${time(ms)}</b></span>`).join('');
  $('#live-alerts').hidden=!s.alerts.length; $('#live-alerts').textContent=s.alerts.map(x=>x.message).join(' · ');
  if(s.config.alerts.sound && s.config.alerts.enabled && s.alerts.length && lastSound!==s.alerts.at(-1).id) {
    lastSound=s.alerts.at(-1).id;
    if(audioContext?.state==='running') { const osc=audioContext.createOscillator(),gain=audioContext.createGain(); gain.gain.value=.04; osc.frequency.value=660; osc.connect(gain); gain.connect(audioContext.destination); osc.start(); osc.stop(audioContext.currentTime+.12); }
  }
  $('#stats-table').innerHTML=s.sessionStats.participants.map(p=>`<tr><td>${esc(p.name)}</td><td>${time(p.speechMs)}</td><td>${p.share??'—'}${p.share===null?'':'%'}</td><td>${p.turns}</td><td>${time(p.averageMs,{tenths:true})}</td><td>${time(p.longestMs,{tenths:true})}</td><td>${p.initiated} / ${p.received}</td><td>${time(p.unknownMs)}</td></tr>`).join('');
  $('#identity').textContent=`Durée entièrement analysée : ${time(s.sessionStats.analyzedMs,{tenths:true})} = silence ${time(s.sessionStats.silenceMs,{tenths:true})} + union des voix ${time(s.sessionStats.analyzedUnionMs,{tenths:true})}. Sans mesure complète : ${time(s.sessionStats.unknownMs,{tenths:true})}.`;
  $('#events').innerHTML=[...s.events,...s.interruptions.map(e=>({...e,message:'Interruption potentielle · '+e.category}))].sort((a,b)=>b.start_ms-a.start_ms).slice(0,100).map(e=>`<div class="event"><span>${time(e.start_ms,{tenths:true})}</span><span>${esc(e.message??e.event_type)}${e.participant_id?' · '+esc(s.participants.find(p=>p.id===e.participant_id)?.name??e.participant_id):''}${e.reason?' · '+esc(e.reason):''}</span></div>`).join('');
  $('#topics').innerHTML=s.topics.map(t=>`<div class="archive"><span>${esc(t.name)}</span><span>${t.stats.map(p=>esc(p.name)+' '+time(p.speechMs)).join(' · ')}</span></div>`).join('');
  const restoreKey=JSON.stringify(s.restore);
  if(restoreKey!==lastRestore) { $('#restore').hidden=!s.restore; if(s.restore) $('#restore').innerHTML=`Une session du ${esc(new Date(s.restore.startedUtc).toLocaleString('fr-FR'))} est sauvegardée. <button data-restore="restore">Restaurer en pause</button><button data-restore="discard-restore">Archiver et repartir</button>`; lastRestore=restoreKey; }
  if(JSON.stringify(s.obs.inputs)!==lastSources) {
    draftPeople=readParticipants(); $$('#participant-fields [data-person-source]').forEach((el,i)=>el.innerHTML=sourceOptions(draftPeople[i])); lastSources=JSON.stringify(s.obs.inputs);
  }
  renderCalibration(s); drawTimeline(s); sendPreview();
}
function renderCalibration(s) {
  const html=s.participants.map(p=>{
    const c=s.calibration[p.id],suggestion=!c?.collecting&&!c?.error&&!c?.cancelled?c?.suggestion:null;
    const message=c?.collecting?`Mesure ${c.phase==='noise'?'du bruit':'de la voix'} · encore ${Math.ceil(c.remainingMs/1000)} s · ${c.phase==='noise'?'restez silencieux':'parlez normalement'}`:c?.error?c.error:c?.cancelled?'Mesure annulée. Vous pouvez recommencer.':suggestion?`Proposition : ${suggestion.openDb} / ${suggestion.closeDb} dBFS${c.warning?' · '+c.warning:''}`:c?.noise!==undefined?`Bruit mesuré : ${c.noise.toFixed(1)} dBFS · cliquez sur « 2. Voix » puis parlez 4 secondes.`:c?.voice!==undefined?`Voix mesurée : ${c.voice.toFixed(1)} dBFS · cliquez sur « 1. Bruit » puis restez silencieux 4 secondes.`:'Commencez par « 1. Bruit » : restez silencieux pendant 4 secondes.';
    return `<div class="archive"><div><b>${esc(p.name)}</b><div class="hint" role="status">${esc(message)}</div></div><div class="row"><button data-cal="noise" data-id="${p.id}" ${c?.collecting?'disabled':''}>1. Bruit</button><button data-cal="voice" data-id="${p.id}" ${c?.collecting?'disabled':''}>2. Voix</button>${c?.collecting?`<button data-cal="cancel" data-id="${p.id}">Annuler</button>`:''}${suggestion?`<button data-cal="apply" data-id="${p.id}">3. Appliquer</button>`:''}</div></div>`;
  }).join('');
  if(lastCalibrationHTML!==html) { $('#calibration').innerHTML=html; lastCalibrationHTML=html; }
}
function drawTimeline(s) {
  if(!$('#tab-stats').classList.contains('active')) return;
  const canvas=$('#timeline'),w=canvas.clientWidth*devicePixelRatio,h=(s.participants.length*36+35)*devicePixelRatio;
  if(canvas.width!==w || canvas.height!==h) { canvas.width=w; canvas.height=h; canvas.style.height=(h/devicePixelRatio)+'px'; }
  const c=canvas.getContext('2d'); c.clearRect(0,0,w,h); const scale=devicePixelRatio, left=100*scale,end=Math.max(1000,s.timeMs),start=Math.max(0,end-300000),width=w-left-12*scale;
  c.font=`${11*scale}px Segoe UI`;
  s.participants.forEach((p,i)=>{ const y=(i*36+22)*scale; c.fillStyle='#b9c9de'; c.fillText(p.name.slice(0,13),10*scale,y+10*scale); c.fillStyle='#202e42'; c.fillRect(left,y,width,15*scale); c.fillStyle=p.color; s.timeline.filter(t=>t.participant_id===p.id && t.end_ms>=start).forEach(t=>{ const x=left+(Math.max(start,t.start_ms)-start)/(end-start)*width; c.fillRect(x,y,Math.max(1,(Math.min(end,t.end_ms)-Math.max(start,t.start_ms))/(end-start)*width),15*scale); }); });
  c.fillStyle='#889bb8'; c.fillText(time(start),left,h-7*scale); c.fillText(time(end),w-60*scale,h-7*scale);
}
function updateURL() { const id=$('#overlay-person').value; $('#overlay-url').value=location.origin+'/overlay'+(id?'?participant='+encodeURIComponent(id):''); }
async function download(format,id) {
  const res=await fetch(`/api/export?format=${format}${id?'&id='+encodeURIComponent(id):''}`,{headers:{'X-Control-Token':token}}); if(!res.ok) throw Error('Export impossible');
  const url=URL.createObjectURL(await res.blob()),a=document.createElement('a'); a.href=url; a.download=`talk-time-${id??state.sessionId}.${format}`; a.click(); setTimeout(()=>URL.revokeObjectURL(url),5000);
}
async function history() {
  const records=await api('history'); $('#history').innerHTML=records.length?records.map(r=>`<div class="archive"><div><b>${esc(new Date(r.startedUtc).toLocaleString('fr-FR'))}${r.demo?' · Démonstration':''}</b><div class="hint">${r.summary.participants.map(p=>esc(p.name)+' '+time(p.speechMs)).join(' · ')}</div></div><div class="row"><button data-export="json" data-id="${r.id}">JSON</button><button data-export="csv" data-id="${r.id}">CSV</button></div></div>`).join(''):'<p class="muted">Aucune session archivée. Une session terminée est sauvegardée ici.</p>';
}
$$('nav [data-tab]').forEach(button=>button.onclick=run(async()=>{ $$('nav button').forEach(b=>b.classList.toggle('selected',b===button)); $$('.tab').forEach(t=>t.classList.toggle('active',t.id==='tab-'+button.dataset.tab)); if(button.dataset.tab==='history') await history(); if(button.dataset.tab==='overlay') resizePreview(); if(state) drawTimeline(state); }));
bind('#start',()=>action('start')); bind('#pause',()=>action('pause')); bind('#finish',async()=>{ if(confirm('Terminer et archiver cette session ?')) await action('finish'); });
bind('#reset-session',async()=>{ if(confirm('Archiver la session actuelle et repartir à zéro ?')) { await action('reset-session'); await refreshForms(); } });
bind('#reset-topic',async()=>{ if(confirm('Archiver le thème actuel et préparer un compteur à zéro ? Le cumul de session est conservé.')) await action('reset-topic'); });
bind('#demo',()=>action('demo')); bind('#rearm-auto',()=>action('rearm-auto'));
for(const id of ['session-form','auto-form','alerts-form']) $('#'+id).onsubmit=run(async ev=>{ ev.preventDefault(); await saveSettings(ev.currentTarget); });
$('#sources-form').onsubmit=run(async ev=>{ ev.preventDefault(); await saveSettings(ev.currentTarget,{participants:readParticipants()}); });
$('#topic-form').onsubmit=run(async ev=>{ ev.preventDefault(); const b=$('#topic-budget').value,budgets=Object.fromEntries($$('[data-topic-budget]').map(el=>[el.dataset.topicBudget,Number(b!==''?b:el.value)*1000])); await action('new-topic',{name:$('#topic-name').value,start:$('#topic-start').checked,budgets}); $('#topic-name').value=''; });
$('#correction-form').onsubmit=run(async ev=>{ ev.preventDefault(); await action('correction',{id:$('#correction-person').value,deltaMs:Number($('#correction-seconds').value)*1000,note:$('#correction-note').value}); toast('Correction journalisée'); });
$('#obs-form').onsubmit=run(async ev=>{ ev.preventDefault(); await api('obs',{action:'connect',url:$('#obs-url').value,password:$('#obs-password').value,clearPassword:$('#obs-clear-password').checked,remember:$('#obs-remember').checked}); $('#obs-password').value=''; await refreshForms(); });
bind('#obs-refresh',()=>api('obs',{action:'refresh'})); bind('#obs-disconnect',()=>api('obs',{action:'disconnect'}));
bind('#add-person',()=>{ draftPeople=readParticipants(); if(draftPeople.length>=16) throw Error('16 intervenants maximum'); draftPeople.push({id:'p_'+crypto.randomUUID().slice(0,8),name:'Intervenant '+(draftPeople.length+1),color:'#f5ba72',budgetMs:300000,sourceName:'',sourceUuid:''}); renderParticipants(); });
$('#participant-fields').addEventListener('click',run(async ev=>{
  const remove=ev.target.closest('[data-remove]'),move=ev.target.closest('[data-move]'); if(!remove&&!move) return;
  draftPeople=readParticipants(); if(remove) { if(draftPeople.length<=1) throw Error('Un intervenant minimum'); draftPeople.splice(Number(remove.dataset.remove),1); }
  if(move) { const i=Number(move.dataset.move),j=i+Number(move.dataset.direction); if(j>=0 && j<draftPeople.length) [draftPeople[i],draftPeople[j]]=[draftPeople[j],draftPeople[i]]; } renderParticipants();
}));
$('#calibration').addEventListener('click',run(async ev=>{
  const b=ev.target.closest('[data-cal]'); if(!b) return;
  if(b.dataset.cal==='apply') {
    const config=structuredClone(state.config),p=config.participants.find(p=>p.id===b.dataset.id); p.detection={...(p.detection??config.detection),...state.calibration[b.dataset.id].suggestion}; await api('settings',config); await refreshForms(); toast('Seuils de calibration appliqués');
  } else await api('calibrate',{id:b.dataset.id,phase:b.dataset.cal});
}));
$('#overlay-form').addEventListener('input',previewChange);
$('#overlay-form').addEventListener('change',previewChange);
$('#preview').addEventListener('load',()=>sendPreview(true));
$('#overlay-form').onsubmit=run(async ev=>{
  ev.preventDefault();const o=readOverlayControls(),revision=overlayRevision;
  await api('overlay',o);state.config.overlay={...state.config.overlay,...o};
  if(overlayRevision===revision) overlayDraft=null;
  sendPreview(true);toast('Overlay enregistré et appliqué au stream');
});
$('#overlay-person').onchange=updateURL;
bind('#copy-overlay',async()=>{ await navigator.clipboard.writeText($('#overlay-url').value); toast('URL copiée'); });
bind('#profile-save',async()=>{ if(overlayDraft) throw Error('Enregistrez l’overlay avant de sauvegarder un profil.'); await api('profile',{action:'save',name:$('#profile-name').value}); await refreshForms(); toast('Profil enregistré'); });
bind('#profile-load',async()=>{ await api('profile',{action:'load',name:$('#profiles').value}); overlayDraft=null;overlayRevision++;await refreshForms(); toast('Profil chargé'); });
bind('#profile-delete',async()=>{ const name=$('#profiles').value; if(confirm(`Supprimer le profil « ${name} » ?`)) { await api('profile',{action:'delete',name}); await refreshForms(); } });
bind('#refresh-history',history);
document.addEventListener('click',run(async ev=>{ const b=ev.target.closest('[data-export]'); if(b) await download(b.dataset.export,b.dataset.id); const restore=ev.target.closest('[data-restore]'); if(restore) { await action(restore.dataset.restore); await refreshForms(); } }));
document.addEventListener('click',()=>{ if(state?.config.alerts.sound) { audioContext??=new AudioContext(); audioContext.resume().catch(()=>{}); } });
document.addEventListener('keydown',run(async ev=>{ if(!$('#keyboard').checked || /INPUT|SELECT|TEXTAREA|BUTTON/.test(ev.target.tagName) || ev.ctrlKey || ev.metaKey || ev.altKey || ev.repeat) return; if(ev.code==='Space') { ev.preventDefault(); await action(state.status==='running'?'pause':'start'); } if(ev.code==='KeyT') { $('nav [data-tab=session]').click(); $('#topic-name').focus(); } }));
function resizePreview() { const frame=$('#preview'),wrap=frame.parentElement,scale=wrap.clientWidth/1280; frame.style.transform=`scale(${scale})`; wrap.style.height=300*scale+'px'; }
new ResizeObserver(resizePreview).observe($('.preview-wrap'));
subscribe({control:true,token,onState:render,onConnection:connected=>{ $('#connection').textContent=connected?'Moteur local connecté':'Moteur local déconnecté · affichage figé'; $('#connection').classList.toggle('offline',!connected); }});
