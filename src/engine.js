import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { Detector } from './detector.js';
import { validateConfig } from './config.js';
import { duration, union, intersect, subtract, overlapSpans, shares } from './intervals.js';

export class Engine {
  constructor(config,clock=()=>performance.now()) {
    this.clock=clock; this.config=validateConfig(config); this.offset=0; this.anchor=clock();
    this.session=null; this.detectors=new Map(); this.cooldowns=new Map(); this.warned=new Set();
    this.newSession();
  }
  time() { return this.session?.status==='ended' && this.session.end_ms!==undefined ? this.session.end_ms : Math.max(0,this.offset+this.clock()-this.anchor); }
  get topic() { return this.session.topics.at(-1); }
  event(event_type,fields={},at=this.time()) {
    const e={id:randomUUID(),event_type,start_ms:at,end_ms:at,topic_id:this.topic?.id ?? '',utc_timestamp:new Date(Date.parse(this.session.startedUtc)+at).toISOString(),...fields};
    this.session.events.push(e); return e;
  }
  newSession() {
    this.anchor=this.clock(); this.offset=0; this.cooldowns.clear(); this.warned.clear();
    this.session={schema_version:1,id:randomUUID(),startedUtc:new Date().toISOString(),status:'ready',origin:'manual',runs:[],topics:[],turns:[],strictSegments:[],coverage:[],corrections:[],events:[],turnSequence:0};
    this.prepareTopic('Thème 1'); this.rebuildDetectors();
  }
  rebuildDetectors() { this.detectors=new Map(this.config.participants.map(p=>[p.id,new Detector(this,p)])); }
  configure(config) {
    if(this.session.status==='running') throw Error('Mettez en pause avant de modifier la détection ou les intervenants.');
    const next=validateConfig(config);
    if(this.session.turns.length || this.session.coverage.length) {
      const old=this.config.participants.map(p=>p.id).sort().join(','), ids=next.participants.map(p=>p.id).sort().join(',');
      if(old!==ids) throw Error('Créez une nouvelle session avant d’ajouter ou de retirer un intervenant.');
    }
    const previous=this.config;
    this.topic.budgets=Object.fromEntries(next.participants.map(p=>[p.id,previous.participants.find(x=>x.id===p.id)?.budgetMs!==p.budgetMs?p.budgetMs:this.topic.budgets[p.id]??p.budgetMs]));
    this.config=next; this.rebuildDetectors();
    this.event('settings_changed');
  }
  prepareTopic(name,budgets) {
    if(typeof name!=='string' || !name.trim() || name.length>120) throw Error('Nom de thème invalide');
    const at=this.time();
    this.session.topics.push({id:randomUUID(),name:name.trim(),start_ms:at,end_ms:null,budgets:budgets ?? Object.fromEntries(this.config.participants.map(p=>[p.id,p.budgetMs]))});
  }
  start(origin='manual') {
    if(this.session.status==='running') return;
    if(this.session.status==='ended') throw Error('La session est terminée. Créez une nouvelle session.');
    const at=this.time(); this.session.status='running'; this.session.origin=origin;
    this.session.runs.push({start_ms:at,end_ms:null,topic_id:this.topic.id});
    const pause=this.session.events.findLast(e=>e.event_type==='pause' && e.open);
    if(pause) { pause.end_ms=at; pause.open=false; }
    this.rebuildDetectors(); this.event('resume',{origin},at);
  }
  pause(origin='manual') {
    if(this.session.status!=='running') return;
    const at=this.time(); for(const d of this.detectors.values()) d.stop();
    this.session.runs.at(-1).end_ms=at; this.session.status='paused'; this.session.origin=origin;
    this.event('pause',{open:true,origin},at);
  }
  finish(origin='manual') {
    this.pause(origin); this.session.end_ms=this.time(); this.session.status='ended'; this.topic.end_ms=this.time();
    const p=this.session.events.findLast(e=>e.event_type==='pause' && e.open);
    if(p) { p.end_ms=this.time(); p.open=false; }
    this.event('session_end',{origin});
  }
  nextTopic(name,{start=true,budgets}={}) {
    if(typeof name!=='string' || !name.trim() || name.length>120) throw Error('Nom de thème invalide');
    if(budgets && this.config.participants.some(p=>!Number.isFinite(budgets[p.id]) || budgets[p.id]<0 || budgets[p.id]>604800000)) throw Error('Un budget valide est requis pour chaque intervenant.');
    const wasRunning=this.session.status==='running';
    this.pause(); this.topic.end_ms=this.time(); this.prepareTopic(name,budgets); this.event('topic_start');
    if(start) this.start(); else if(wasRunning) this.session.status='paused';
  }
  correction(id,deltaMs,note='') {
    if(!this.detectors.has(id) || !Number.isFinite(deltaMs) || Math.abs(deltaMs)>86400000 || typeof note!=='string' || note.length>300) throw Error('Correction invalide');
    const c=this.event('correction',{participant_id:id,delta_ms:deltaMs,note});
    this.session.corrections.push(c);
  }
  sample(id,db,muted=false,at=this.time()) {
    if(this.session.status!=='running' || !Number.isFinite(db) || !Number.isFinite(at)) return;
    const d=this.detectors.get(id);
    if(d && (d.last===null || at>=d.last)) d.sample(at,db,muted);
  }
  disconnected(reason='OBS déconnecté') { for(const d of this.detectors.values()) d.unknown(reason); }
  tick() {
    if(this.session.status!=='running') return;
    const at=this.time(); for(const d of this.detectors.values()) d.expire(at);
    this.checkAlerts(at);
    if(this.config.overflow==='stop-topic') {
      const stats=this.stats('topic');
      if(stats.participants.some(p=>p.remainingMs<=0)) { this.pause('budget'); this.event('topic_auto_stop'); }
    }
  }
  runs(at=this.time()) { return this.session.runs.map(r=>({...r,end_ms:r.end_ms ?? at})); }
  bounds(scope='topic',at=this.time()) {
    let runs=this.runs(at);
    if(scope==='topic') runs=runs.filter(r=>r.topic_id===this.topic.id);
    else if(/^(1|5|15)m$/.test(scope)) runs=intersect(runs,[{start_ms:Math.max(0,at-Number(scope.slice(0,-1))*60000),end_ms:at}]);
    return runs;
  }
  interruptions() {
    const result=[], opts=this.config.interruption;
    const turns=this.session.turns.filter(s=>s.end_ms>s.start_ms).toSorted((a,b)=>a.start_ms-b.start_ms);
    const lastByPair=new Map();
    for(let i=0;i<turns.length;i++) {
      const entrant=turns[i];
      for(let j=i-1;j>=0;j--) {
        const incumbent=turns[j];
        if(incumbent.participant_id===entrant.participant_id || incumbent.topic_id!==entrant.topic_id) continue;
        const delta=entrant.start_ms-incumbent.start_ms;
        const end=Math.min(incumbent.end_ms,entrant.end_ms);
        if(delta<=opts.simultaneousMs || delta<opts.incumbentMs || end-entrant.start_ms<opts.overlapMs) continue;
        const pair=entrant.participant_id+':'+incumbent.participant_id, last=lastByPair.get(pair);
        if(last && last.topic_id===entrant.topic_id && entrant.start_ms-last.end_ms<=opts.mergeMs) { last.end_ms=Math.max(last.end_ms,end); continue; }
        const takeover=opts.classifyTakeover && incumbent.end_ms<entrant.end_ms && entrant.end_ms-incumbent.end_ms>=opts.takeoverMs;
        const ev={id:`interrupt-${incumbent.turn_id}-${entrant.turn_id}`,event_type:'potential_interruption',topic_id:entrant.topic_id,participant_id:entrant.participant_id,related_participant_id:incumbent.participant_id,start_ms:entrant.start_ms,end_ms:end,category:takeover?'potential_takeover':'potential_overlap',confidence:'heuristic'};
        result.push(ev); lastByPair.set(pair,ev);
      }
    }
    return result;
  }
  stats(scope='topic',at=this.time()) {
    const runs=this.bounds(scope,at), wallMs=duration(runs);
    const selected=this.config.strict?this.session.strictSegments:this.session.turns;
    const byId=new Map(), knownById=new Map();
    let known=runs;
    for(const p of this.config.participants) {
      const coverage=intersect(this.session.coverage.filter(c=>c.participant_id===p.id),runs);
      known=intersect(known,coverage); knownById.set(p.id,coverage);
      byId.set(p.id,intersect(selected.filter(s=>s.participant_id===p.id),runs));
    }
    const all=[...byId.values()].flat(), speechUnion=union(all), overlaps=overlapSpans(all);
    const analyzedMs=duration(known), analyzedUnionMs=duration(intersect(speechUnion,known));
    const interruptions=this.interruptions().filter(e=>intersect([e],runs).length);
    const participants=this.config.participants.map(p=>{
      const speechMs=duration(byId.get(p.id));
      const c=this.session.corrections.filter(x=>x.participant_id===p.id && (scope!=='topic' || x.topic_id===this.topic.id) && (!/m$/.test(scope) || x.start_ms>=at-Number(scope.slice(0,-1))*60000));
      const correctionMs=c.reduce((a,x)=>a+x.delta_ms,0), correctedMs=Math.max(0,speechMs+correctionMs);
      const turns=this.session.turns.filter(s=>s.participant_id===p.id).flatMap(s=>intersect([s],runs));
      const turnDurations=turns.map(s=>duration(intersect([s],byId.get(p.id))));
      const budgetMs=(scope==='topic' ? this.topic.budgets[p.id] : this.session.topics.reduce((n,t)=>n+(t.budgets[p.id]??0),0))??p.budgetMs;
      return {id:p.id,name:p.name,color:p.color,speechMs,correctionMs,correctedMs,budgetMs,remainingMs:budgetMs-correctedMs,utilization:budgetMs?correctedMs/budgetMs*100:null,knownMs:duration(knownById.get(p.id)),unknownMs:wallMs-duration(knownById.get(p.id)),analyzedSpeechMs:duration(intersect(byId.get(p.id),known)),turns:turns.length,averageMs:turns.length?speechMs/turns.length:0,longestMs:Math.max(0,...turnDurations),initiated:interruptions.filter(e=>e.participant_id===p.id).length,received:interruptions.filter(e=>e.related_participant_id===p.id).length};
    });
    const percentages=shares(participants.map(p=>this.config.correctionAffectsShare?p.correctedMs:p.speechMs),this.config.percentageDecimals);
    participants.forEach((p,i)=>p.share=percentages[i]);
    return {wallMs,analyzedMs,unknownMs:wallMs-analyzedMs,silenceMs:analyzedMs-analyzedUnionMs,unionMs:duration(speechUnion),analyzedUnionMs,overlapMs:duration(overlaps),analyzedOverlapMs:duration(intersect(overlaps,known)),participants};
  }
  alert(type,participant_id,message,at,onceKey) {
    const cfg=this.config.alerts, key=type+':'+(participant_id??'');
    if(!cfg.enabled || (onceKey && this.warned.has(onceKey)) || at-(this.cooldowns.get(key)??-Infinity)<cfg.cooldownMs) return;
    this.cooldowns.set(key,at); if(onceKey) this.warned.add(onceKey);
    this.event('alert',{category:type,participant_id,message,end_ms:at+cfg.visibleMs},at);
  }
  checkAlerts(at) {
    const cfg=this.config.alerts; if(!cfg.enabled) return;
    const stat=this.stats('topic',at), scope=this.stats(this.config.percentageScope,at);
    for(const p of stat.participants) {
      if(cfg.budgetExpired && p.remainingMs<=0) this.alert('budget_expired',p.id,'Temps écoulé',at,`${this.topic.id}:${p.id}:zero`);
      if(cfg.budgetLow && p.remainingMs>0) {
        const passed=cfg.budgetWarningsSec.filter(s=>p.remainingMs<=s*1000).sort((a,b)=>a-b);
        for(const sec of passed) this.alert('budget_'+sec,p.id,`Moins de ${sec} s de budget`,at,`${this.topic.id}:${p.id}:${sec}`);
      }
    }
    if(cfg.imbalance && scope.participants.reduce((n,p)=>n+p.speechMs,0)>=cfg.imbalanceMinSpeechMs) for(const p of scope.participants) if(p.share>cfg.imbalancePercent) this.alert('imbalance',p.id,'Part de parole élevée (estimation)',at);
    const activeOverlaps=overlapSpans(this.session.turns.filter(s=>s.topic_id===this.topic.id));
    const last=activeOverlaps.at(-1);
    if(cfg.overlap && last && at-last.end_ms<=this.config.detection.staleMs && last.end_ms-last.start_ms>=cfg.overlapMs) this.alert('overlap',null,'Paroles simultanées prolongées',at);
    if(cfg.interruptions) for(const p of this.config.participants) {
      const events=this.interruptions().filter(e=>e.participant_id===p.id && e.start_ms>=at-cfg.windowMs);
      if(events.length>=cfg.interruptionCount) this.alert('interruptions',p.id,'Chevauchements initiés fréquents (estimation)',at);
    }
  }
  publicState() {
    const at=this.time(), topic=this.stats('topic',at), scope=this.stats(this.config.percentageScope,at), session=this.stats('session',at);
    return {schemaVersion:1,sessionId:this.session.id,status:this.session.status,timeMs:at,topic:{id:this.topic.id,name:this.topic.name},mode:this.config.mode,overflow:this.config.overflow,percentageScope:this.config.percentageScope,overlay:this.config.overlay,participants:topic.participants.map(p=>({...p,share:scope.participants.find(x=>x.id===p.id)?.share,state:this.detectors.get(p.id)?.state ?? 'unknown'})),metrics:{...topic,participants:undefined},sessionMetrics:{wallMs:session.wallMs,unknownMs:session.unknownMs},alerts:this.session.events.filter(e=>e.event_type==='alert' && e.end_ms>=at).map(({message,category,participant_id,id})=>({message,category,participant_id,id})),demo:!!this.demo};
  }
  controlState() {
    return { ...this.publicState(), config:this.config, meters:[...this.detectors.values()].map(d=>({id:d.p.id,db:d.db,state:d.state,muted:d.muted})),sessionStats:this.stats('session'),topics:this.session.topics.map(t=>({...t,stats:this.topicStats(t.id)})),events:this.session.events.slice(-150).toReversed(),interruptions:this.interruptions().slice(-100),timeline:this.session.turns.slice(-300) };
  }
  topicStats(id) {
    // Archive summary uses its own immutable budget snapshot.
    const t=this.session.topics.find(t=>t.id===id);
    const selected=this.config.strict?this.session.strictSegments:this.session.turns;
    return this.config.participants.map(p=>({id:p.id,name:p.name,speechMs:duration(selected.filter(s=>s.topic_id===id && s.participant_id===p.id)),budgetMs:t.budgets[p.id]??0}));
  }
  exportData() {
    const at=this.time(), runs=this.runs(at);
    const derived=[];
    for(const topic of this.session.topics) {
      const topicRuns=runs.filter(r=>r.topic_id===topic.id);
      for(const p of this.config.participants) for(const span of subtract(topicRuns,this.session.coverage.filter(x=>x.participant_id===p.id && x.topic_id===topic.id))) derived.push({...span,topic_id:topic.id,participant_id:p.id,event_type:'data_loss'});
      for(const span of overlapSpans((this.config.strict?this.session.strictSegments:this.session.turns).filter(s=>s.topic_id===topic.id))) derived.push({...span,topic_id:topic.id,event_type:'overlap'});
    }
    return {schema_version:1,units:'milliseconds',session_id:this.session.id,started_utc:this.session.startedUtc,exported_utc:new Date().toISOString(),demo:!!this.demo,settings:this.config,summary:this.stats('session',at),topics:this.session.topics.map(t=>({...t,participants:this.topicStats(t.id)})),runs,segments:this.session.turns,strict_segments:this.session.strictSegments,coverage:this.session.coverage,events:[...this.session.events,...this.interruptions(),...derived].map(e=>{ const end=e.open?at:e.end_ms; return {...e,end_ms:end,session_id:this.session.id,duration_ms:Math.max(0,end-e.start_ms),utc_timestamp:e.utc_timestamp??new Date(Date.parse(this.session.startedUtc)+e.start_ms).toISOString()}; })};
  }
  checkpoint() { return {session:structuredClone({...this.session,runs:this.runs()}),savedTime:this.time(),savedUtc:new Date().toISOString(),config:this.config,demo:!!this.demo}; }
  restore(saved) {
    this.config=validateConfig(saved.config); this.session=structuredClone(saved.session);
    const downtime=Math.max(0,Date.now()-Date.parse(saved.savedUtc));
    this.offset=saved.savedTime+downtime; this.anchor=this.clock();
    this.session.status=this.session.status==='ended'?'ended':'paused'; this.demo=!!saved.demo;
    this.rebuildDetectors(); this.event('offline_gap',{start_ms:saved.savedTime,end_ms:this.offset,reason:'application arrêtée ; exclu des compteurs'});
  }
}
