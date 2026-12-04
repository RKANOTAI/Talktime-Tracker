import fs from 'node:fs/promises';
import path from 'node:path';
export class Store {
  constructor(dir) { this.dir=dir; this.queue=Promise.resolve(); this.error=null; }
  async init() { await fs.mkdir(this.dir,{recursive:true,mode:0o700}); await fs.mkdir(path.join(this.dir,'history'),{recursive:true}); }
  async read(name,fallback=null) {
    try { return JSON.parse(await fs.readFile(path.join(this.dir,name),'utf8')); }
    catch(e) { if(e.code==='ENOENT') return fallback; throw Error(`Fichier local illisible : ${name}. Conservez-le avant réparation.`); }
  }
  write(name,value) {
    const task=this.queue.catch(()=>{}).then(async()=>{
      const target=path.join(this.dir,name), temp=target+'.tmp';
      await fs.writeFile(temp,JSON.stringify(value),{mode:0o600});
      const handle=await fs.open(temp,'r+'); try { await handle.sync(); } finally { await handle.close(); }
      await fs.rename(temp,target); this.error=null;
    });
    this.queue=task.catch(e=>{ this.error='Échec de sauvegarde locale : '+e.code; });
    return task;
  }
  archive(data) { return this.write(`history/${data.session_id}.json`,data); }
  async history() {
    const names=(await fs.readdir(path.join(this.dir,'history'))).filter(x=>/^[\da-f-]+\.json$/.test(x));
    const records=await Promise.all(names.map(n=>this.read('history/'+n)));
    return records.map(r=>({id:r.session_id,startedUtc:r.started_utc,exportedUtc:r.exported_utc,demo:r.demo,summary:r.summary})).sort((a,b)=>b.startedUtc.localeCompare(a.startedUtc));
  }
}
