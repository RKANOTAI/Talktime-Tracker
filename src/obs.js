import OBSWebSocket from 'obs-websocket-js/json';
import { meterDb } from './detector.js';
export const SUBSCRIPTIONS = 1 | 2 | 8 | 64 | (1 << 16); // General, Config, Inputs, Outputs, meters
export class OBSBridge {
  constructor(engine,automation,onSettings=()=>{},clock=engine.clock) {
    this.e=engine; this.auto=automation; this.onSettings=onSettings;
    // Calibration and meter freshness must survive ended sessions and session resets.
    this.clock=clock;
    this.client=new OBSWebSocket(); this.inputs=[]; this.mutes=new Map(); this.meters=new Map();
    this.status={connected:false,message:'Non connecté',attempt:0}; this.stopped=true; this.generation=0; this.timer=null; this.refreshPromise=null;
    this.calibrations=new Map(); this.collectionChanging=false;
    this.client.on('ConnectionError',()=>{});
    this.client.on('ConnectionClosed',()=>{ this.status.connected=false; this.e.disconnected(); this.mutes.clear(); this.meters.clear(); if(!this.stopped) this.schedule(); });
    this.client.on('InputVolumeMeters',ev=>this.onMeters(ev));
    this.client.on('InputMuteStateChanged',ev=>{
      const key=ev.inputUuid || ev.inputName; this.mutes.set(key,ev.inputMuted); this.mutes.set(ev.inputName,ev.inputMuted);
      for(const p of this.e.config.participants) if(this.matches(p,ev) && ev.inputMuted) this.e.sample(p.id,-120,true);
    });
    this.client.on('InputNameChanged',ev=>{
      this.e.config.participants.forEach(p=>{ if(p.sourceUuid===ev.inputUuid || p.sourceName===ev.oldInputName) { p.sourceName=ev.inputName; if(ev.inputUuid) p.sourceUuid=ev.inputUuid; } });
      this.onSettings(); this.refreshSafely();
    });
    this.client.on('InputRemoved',ev=>{ this.e.config.participants.forEach(p=>{ if(this.matches(p,ev)) this.e.detectors.get(p.id)?.unknown('source supprimée'); }); this.refreshSafely(); });
    this.client.on('InputCreated',()=>this.refreshSafely());
    this.client.on('CurrentSceneCollectionChanging',()=>{ this.collectionChanging=true; this.e.disconnected('collection de scènes en cours de changement'); this.inputs=[]; this.mutes.clear(); });
    this.client.on('CurrentSceneCollectionChanged',()=>{ this.collectionChanging=false; this.refreshSafely(); });
    this.client.on('RecordStateChanged',ev=>this.auto.update('record',ev.outputActive));
    this.client.on('StreamStateChanged',ev=>this.auto.update('stream',ev.outputActive));
  }
  matches(p,input) { return p.sourceUuid && input.inputUuid ? p.sourceUuid===input.inputUuid : !!p.sourceName && p.sourceName===input.inputName; }
  async connect(settings) {
    await this.disconnect(); this.settings=settings; this.stopped=false; this.status.attempt=0;
    await this.attempt(this.generation);
  }
  async attempt(generation) {
    if(this.stopped || generation!==this.generation) return;
    this.status.message='Connexion à OBS…';
    try {
      await this.client.connect(this.settings.url,this.settings.password || undefined,{rpcVersion:1,eventSubscriptions:SUBSCRIPTIONS});
      if(this.stopped || generation!==this.generation) return;
      this.status={connected:true,message:'OBS connecté · mesures attendues toutes les 50 ms',attempt:0};
      await this.refresh();
      const [record,stream]=await Promise.all([this.client.call('GetRecordStatus'),this.client.call('GetStreamStatus')]);
      // Reconcile together, so reconnect cannot transiently stop an automated session.
      this.auto.record=record.outputActive; this.auto.stream=stream.outputActive; this.auto.reconcile();
    } catch(e) {
      if(generation!==this.generation || this.stopped) return;
      this.status.connected=false;
      this.status.message=e.code===4009 ? 'Mot de passe OBS incorrect.' : 'OBS inaccessible. Vérifiez le serveur WebSocket, le port et le mot de passe.';
      this.e.disconnected(); await this.client.disconnect().catch(()=>{}); this.schedule();
    }
  }
  schedule() {
    if(this.timer || this.stopped) return;
    const delay=Math.min(30000,500*2**Math.min(this.status.attempt++,6));
    const generation=this.generation;
    this.timer=setTimeout(()=>{ this.timer=null; this.attempt(generation); },delay); this.timer.unref?.();
  }
  async disconnect() {
    this.stopped=true; this.generation++; clearTimeout(this.timer); this.timer=null;
    await this.client.disconnect().catch(()=>{}); this.status.connected=false; this.status.message='Non connecté'; this.inputs=[]; this.mutes.clear(); this.meters.clear(); this.e.disconnected();
  }
  refreshSafely() { this.refresh().catch(()=>{ this.status.message='Impossible d’actualiser les sources OBS.'; }); }
  async refresh() {
    if(!this.status.connected || this.collectionChanging) return;
    if(this.refreshPromise) return this.refreshPromise;
    this.refreshPromise=(async()=>{
      const {inputs}=await this.client.call('GetInputList');
      const audio=[];
      for(const input of inputs) {
        if(this.collectionChanging) return;
        try {
          const query=input.inputUuid?{inputUuid:input.inputUuid}:{inputName:input.inputName};
          const {inputMuted}=await this.client.call('GetInputMute',query);
          this.mutes.set(input.inputUuid || input.inputName,inputMuted); this.mutes.set(input.inputName,inputMuted); audio.push(input);
        } catch { /* Non-audio input, or removed during refresh. */ }
      }
      this.inputs=audio;
      for(const p of this.e.config.participants) {
        const found=audio.find(i=>this.matches(p,i));
        if(found && found.inputUuid) p.sourceUuid=found.inputUuid;
        if(!found) this.e.detectors.get(p.id)?.unknown('source non disponible');
      }
      this.onSettings();
    })();
    try { await this.refreshPromise; } finally { this.refreshPromise=null; }
  }
  onMeters(ev) {
    if(this.collectionChanging || this.e.demo) return;
    const now=this.e.time(), measuredAt=this.clock();
    for(const p of this.e.config.participants) {
      const input=ev.inputs?.find(i=>this.matches(p,i));
      if(!input) continue;
      const db=meterDb(input), muted=this.mutes.get(input.inputUuid || input.inputName) ?? this.mutes.get(input.inputName);
      if(db===null || muted===undefined) continue; // Missing mute status must not silently count audio.
      this.meters.set(p.id,{id:p.id,db,muted,at:measuredAt}); this.e.sample(p.id,db,muted,now);
      const cal=this.calibrations.get(p.id);
      if(cal?.collecting && !muted && measuredAt<cal.deadline) cal.samples.push(db);
    }
  }
  calibrate(id,phase) {
    if(!this.e.detectors.has(id) || !['noise','voice','cancel'].includes(phase)) throw Error('Calibration invalide');
    if(phase==='cancel') {
      const current=this.calibrations.get(id);
      if(current?.collecting) { current.collecting=false; current.samples=[]; current.cancelled=true; current.error=null; }
      return;
    }
    if(this.e.session.status==='running') throw Error('Mettez en pause pendant la calibration.');
    if(!this.status.connected) throw Error('Connectez OBS pour calibrer une vraie source.');
    const old=this.calibrations.get(id)??{};
    this.calibrations.set(id,{...old,[phase]:undefined,suggestion:undefined,warning:null,error:null,cancelled:false,phase,collecting:true,samples:[],deadline:this.clock()+4000});
  }
  calibrationState() {
    const result={};
    const now=this.clock();
    for(const [id,c] of this.calibrations) {
      if(c.collecting && now>=c.deadline) {
        c.collecting=false;
        if(c.samples.length<20) c.error='Pas assez de mesures. Vérifiez la source et son mute.';
        else {
          c.samples.sort((a,b)=>a-b); c[c.phase]=c.samples[Math.floor(c.samples.length*(c.phase==='noise'?0.95:0.2))]; c.error=null;
          if(Number.isFinite(c.noise) && Number.isFinite(c.voice)) {
            c.suggestion={openDb:Math.round(Math.min(-1,Math.max(-99,(c.noise+c.voice)/2))),closeDb:Math.round(Math.min(-1,Math.max(-99,(c.noise+c.voice)/2)))-5};
            c.warning=c.voice-c.noise<6?'Bruit et voix trop proches : isolez mieux la source avant de compter.':null;
          }
        }
        c.samples=[];
      }
      const {samples,deadline,...safe}=c;
      result[id]={...safe,remainingMs:c.collecting?Math.max(0,deadline-now):0,sampleCount:samples.length};
    }
    return result;
  }
  liveMeters() {
    const now=this.clock();
    return this.e.config.participants.map(p=>{ const m=this.meters.get(p.id), stale=!m || now-m.at>(p.detection??this.e.config.detection).staleMs; return {id:p.id,db:stale?-120:m.db,muted:m?.muted??false,stale,state:this.e.detectors.get(p.id)?.state}; });
  }
}
