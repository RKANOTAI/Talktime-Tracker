import { appendSpan } from './intervals.js';
// Every end is based on a received measurement, never on a display timer.
export class Detector {
  constructor(engine,participant) { this.e=engine; this.p=participant; this.reset(); }
  reset() { this.state='unknown'; this.last=null; this.db=-120; this.muted=false; this.candidate=null; this.low=null; this.turn=null; this.strictSegment=null; }
  close(at) {
    if(this.turn) this.turn.end_ms=Math.min(at,this.turn.end_ms);
    if(this.strictSegment) this.strictSegment.end_ms=Math.min(at,this.strictSegment.end_ms);
    this.turn=null; this.strictSegment=null; this.candidate=null; this.low=null;
  }
  unknown(reason='mesures indisponibles') {
    if(this.state!=='unknown') this.e.event('source_unknown',{participant_id:this.p.id,reason},this.last ?? this.e.time());
    this.close(this.last ?? this.e.time()); this.last=null; this.state='unknown';
  }
  expire(at) { if(this.last!==null && at-this.last>this.options.staleMs) this.unknown('délai sans mesure dépassé'); }
  get options() { return this.p.detection ?? this.e.config.detection; }
  sample(at,db,muted=false) {
    const d=this.options;
    this.expire(at);
    this.db=db; this.muted=muted;
    if(this.last!==null) appendSpan(this.e.session.coverage,{participant_id:this.p.id,topic_id:this.e.topic.id,start_ms:this.last,end_ms:at});
    this.last=at;
    if(muted) { this.close(this.low ?? at); this.state='muted'; return; }
    if(this.state==='unknown' || this.state==='muted') this.state='silent';
    if(!this.turn) {
      if(db>=d.openDb) {
        this.candidate ??= at;
        this.state='candidate';
        if(at-this.candidate>=d.attackMs) {
          const base={participant_id:this.p.id,topic_id:this.e.topic.id,start_ms:this.candidate,end_ms:at,turn_id:++this.e.session.turnSequence};
          this.turn={...base}; this.strictSegment={...base};
          this.e.session.turns.push(this.turn); this.e.session.strictSegments.push(this.strictSegment);
          this.candidate=null; this.state='active';
        }
      } else { this.candidate=null; this.state='silent'; }
      return;
    }
    this.turn.end_ms=at;
    if(db<d.closeDb) {
      if(this.low===null) {
        this.low=at;
        if(this.strictSegment) this.strictSegment.end_ms=at;
        this.strictSegment=null;
      }
      this.state='ending';
      if(at-this.low>=d.releaseMs) { this.close(this.low); this.state='silent'; }
    } else {
      if(this.low!==null) {
        this.strictSegment={participant_id:this.p.id,topic_id:this.e.topic.id,start_ms:at,end_ms:at,turn_id:this.turn.turn_id};
        this.e.session.strictSegments.push(this.strictSegment);
      }
      if(this.strictSegment) this.strictSegment.end_ms=at;
      this.low=null; this.state='active';
    }
  }
  stop() { this.close(this.low ?? this.last ?? this.e.time()); this.last=null; this.state='unknown'; }
}
export function meterDb(input) {
  const channels=input?.inputLevelsMul;
  if(!Array.isArray(channels) || !channels.length) return null;
  const values=channels.map(c=>c?.[0]); // magnitude, after source fader/mute; max across channels
  if(values.some(v=>!Number.isFinite(v) || v<0)) return null;
  return Math.max(-120,20*Math.log10(Math.max(1e-6,...values)));
}
