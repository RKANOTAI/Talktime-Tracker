export class Automation {
  constructor(engine,onRecordStop=()=>{},onFinish=()=>{}) { this.e=engine; this.onRecordStop=onRecordStop; this.onFinish=onFinish; this.record=false; this.stream=false; this.held=false; this.owned=false; }
  manual() { if(this.e.config.automation.manualPriority) this.held=true; }
  rearm() { this.held=false; this.reconcile(); }
  update(kind,active) {
    const stopped=kind==='record' && this.record && !active;
    this[kind]=active; this.reconcile();
    if(stopped && this.e.config.automation.exportOnRecordStop) this.onRecordStop();
  }
  reconcile() {
    if(this.held) return;
    const c=this.e.config.automation, active=(c.record&&this.record)||(c.stream&&this.stream);
    if(active && this.e.session.status==='ended' && this.e.session.origin==='automatic') this.e.newSession();
    if(active && this.e.session.status!=='running' && this.e.session.status!=='ended') { this.e.start('automatic'); this.owned=true; }
    if(!active && this.owned) { this.e.finish('automatic'); this.owned=false; this.onFinish(); }
  }
  state() { return {record:this.record,stream:this.stream,manualHold:this.held,owned:this.owned}; }
}
