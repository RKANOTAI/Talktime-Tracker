// Repeatable live demo, routed through the exact same detector as OBS.
export class Demo {
  constructor(engine) { this.e=engine; this.timer=null; }
  start() {
    if(this.e.session.status!=='ready' || this.e.session.runs.length || this.e.session.corrections.length) throw Error('Créez une nouvelle session vide avant la démonstration.');
    this.stop(); this.e.demo=true; this.e.start('demo'); const start=this.e.time();
    this.timer=setInterval(()=>{
      const t=(this.e.time()-start)%24000;
      this.e.config.participants.forEach((p,i)=>{ const active=i===0?t<8000 || t>=16000&&t<21000:i===1?t>=8000&&t<21000:t>=18000&&t<21000; this.e.sample(p.id,active?-24:-80,false); });
    },50); this.timer.unref?.();
  }
  stop() { clearInterval(this.timer); this.timer=null; }
}
