import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { Engine } from './engine.js';
import { defaults, merge, validateConfig, validateOverlay } from './config.js';
import { Store } from './store.js';
import { OBSBridge } from './obs.js';
import { Automation } from './automation.js';
import { Demo } from './demo.js';
import { toCSV } from './export.js';

const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export async function createApp({port=Number(process.env.PORT ?? 17890),dataDir=process.env.DATA_DIR ?? path.join(root,'data'),connectOBS=true}={}) {
  if(!Number.isInteger(port) || port<0 || port>65535) throw Error('Port invalide');
  const store=new Store(dataDir); await store.init();
  const config=validateConfig(await store.read('settings.json',defaults));
  const e=new Engine(config); let pending=await store.read('current.json');
  const secret=await store.read('obs-secret.json',{url:'ws://127.0.0.1:4455',password:'',autoConnect:false});
  const archive=async()=>{ await store.archive(e.exportData()); };
  const automaticExport=async()=>{
    const data=e.exportData(),dir=path.join(dataDir,'exports'); await fs.mkdir(dir,{recursive:true});
    const name=path.join(dir,`${data.session_id}-${Date.now()}`);
    await fs.writeFile(name+'.json',JSON.stringify(data,null,2),{mode:0o600}); await fs.writeFile(name+'.csv',toCSV(data),{mode:0o600});
  };
  const auto=new Automation(e,()=>automaticExport().catch(()=>{store.error='Échec de l’export automatique.';}),()=>archive().catch(()=>{}));
  const obs=new OBSBridge(e,auto,()=>store.write('settings.json',e.config).catch(()=>{}));
  const demo=new Demo(e), token=randomBytes(32).toString('hex');
  let actualPort=port, saving=0, closing=false;
  const origins=()=>new Set([`http://127.0.0.1:${actualPort}`,`http://localhost:${actualPort}`]);
  const hostOK=req=>origins().has('http://'+req.headers.host);
  const originOK=req=>!req.headers.origin || origins().has(req.headers.origin);
  const authorized=req=>{ const v=req.headers['x-control-token']; return typeof v==='string' && v.length===token.length && timingSafeEqual(Buffer.from(v),Buffer.from(token)); };
  const control=()=>({ ...e.controlState(), obs:{...obs.status,url:secret.url,passwordSet:!!secret.password,inputs:obs.inputs},meters:e.demo?e.controlState().meters:obs.liveMeters(),calibration:obs.calibrationState(),automation:auto.state(),restore:pending?{sessionId:pending.session.id,startedUtc:pending.session.startedUtc,status:pending.session.status,demo:pending.demo}:null,storageError:store.error });
  const json=(res,status,data)=>{ res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'}); res.end(JSON.stringify(data)); };
  async function body(req) {
    if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']??'')) throw Error('JSON requis');
    let b=''; for await(const chunk of req) { b+=chunk; if(Buffer.byteLength(b)>131072) throw Error('Requête trop volumineuse'); }
    const data=JSON.parse(b); if(!data || Array.isArray(data) || typeof data!=='object') throw Error('Objet JSON requis'); return data;
  }
  async function checkpoint(force=false) {
    if(pending || saving&&!force) return;
    saving++; try { await store.write('current.json',e.checkpoint()); } finally { saving--; }
  }
  async function command(data) {
    if(pending && !['restore','discard-restore'].includes(data.action)) throw Error('Restaurez ou archivez la session précédente avant de continuer.');
    if(['start','pause','finish','new-topic','reset-topic','reset-session','demo'].includes(data.action)) auto.manual();
    switch(data.action) {
      case 'start': e.start(); break;
      case 'pause': e.pause(); break;
      case 'finish': demo.stop(); e.finish(); await archive(); break;
      case 'new-topic': {
        if(e.session.status==='ended') throw Error('Créez une nouvelle session.');
        const budgets=data.budgets;
        if(budgets && (typeof budgets!=='object' || Object.values(budgets).some(v=>!Number.isFinite(v)||v<0||v>604800000))) throw Error('Budgets invalides');
        e.nextTopic(data.name,{start:data.start!==false,budgets}); break;
      }
      case 'reset-topic': e.nextTopic(e.topic.name,{start:false}); e.event('topic_reset_archived'); break;
      case 'reset-session': demo.stop(); e.pause(); await archive(); e.newSession(); e.demo=false; break;
      case 'correction': e.correction(data.id,data.deltaMs,data.note); break;
      case 'demo':
        if(e.session.status!=='ready' || e.session.runs.length || e.session.corrections.length) throw Error('Créez une nouvelle session vide avant la démonstration.');
        await obs.disconnect(); demo.start(); break;
      case 'rearm-auto': auto.rearm(); break;
      case 'restore': if(pending) { e.restore(pending); pending=null; demo.stop(); auto.held=true; } break;
      case 'discard-restore': {
        if(pending) { const old=new Engine(pending.config); old.restore(pending); await store.archive(old.exportData()); pending=null; }
        break;
      }
      default: throw Error('Commande inconnue');
    }
    await checkpoint(true); return {ok:true};
  }
  const server=http.createServer(async(req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff'); res.setHeader('Referrer-Policy','no-referrer'); res.setHeader('Cache-Control','no-store');
    res.setHeader('Content-Security-Policy',"default-src 'self'; connect-src 'self' ws://127.0.0.1:* ws://localhost:*; script-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'self'; object-src 'none'; base-uri 'none'; form-action 'self'");
    try {
      if(!hostOK(req) || !originOK(req)) return json(res,403,{error:'Origine ou hôte refusé'});
      const url=new URL(req.url,'http://127.0.0.1'), route=url.pathname;
      if(route==='/health') return json(res,200,{ok:true,version:'0.2.0'});
      if(route==='/api/state' && req.method==='GET') return json(res,200,e.publicState());
      if(route.startsWith('/api/')) {
        if(!authorized(req)) return json(res,403,{error:'Accès opérateur requis'});
        if(route==='/api/control' && req.method==='GET') return json(res,200,control());
        if(route==='/api/history' && req.method==='GET') return json(res,200,await store.history());
        if(route==='/api/export' && req.method==='GET') {
          const id=url.searchParams.get('id'); if(id && !/^[\da-f-]{36}$/.test(id)) throw Error('Archive invalide');
          const data=id?await store.read('history/'+id+'.json'):e.exportData(); if(!data) return json(res,404,{error:'Archive introuvable'});
          const csv=url.searchParams.get('format')==='csv';
          res.writeHead(200,{'Content-Type':csv?'text/csv; charset=utf-8':'application/json; charset=utf-8','Content-Disposition':`attachment; filename="talk-time-${data.session_id}.${csv?'csv':'json'}"`});
          return res.end(csv?toCSV(data):JSON.stringify(data,null,2));
        }
        if(req.method!=='POST') return json(res,405,{error:'Méthode refusée'});
        const data=await body(req);
        if(route==='/api/action') return json(res,200,await command(data));
        if(route==='/api/settings') { e.configure(data); await store.write('settings.json',e.config); auto.reconcile(); await checkpoint(true); return json(res,200,{ok:true}); }
        if(route==='/api/overlay') {
          e.config.overlay=validateOverlay(merge(e.config.overlay,data)); await store.write('settings.json',e.config); return json(res,200,{ok:true});
        }
        if(route==='/api/profile') {
          if(typeof data.name!=='string' || !data.name.trim() || data.name.length>60 || ['__proto__','constructor','prototype'].includes(data.name)) throw Error('Nom de profil invalide');
          if(data.action==='save') { if(Object.keys(e.config.profiles).length>=20 && !e.config.profiles[data.name]) throw Error('20 profils maximum'); e.config.profiles[data.name]=structuredClone(e.config.overlay); }
          else if(data.action==='load' && Object.hasOwn(e.config.profiles,data.name)) e.config.overlay=validateOverlay(e.config.profiles[data.name]);
          else if(data.action==='delete') delete e.config.profiles[data.name]; else throw Error('Profil introuvable');
          await store.write('settings.json',e.config); return json(res,200,{ok:true});
        }
        if(route==='/api/obs') {
          if(pending) throw Error('Traitez d’abord la session à restaurer.');
          if(data.action==='disconnect') { await obs.disconnect(); return json(res,200,{ok:true}); }
          if(data.action==='refresh') { await obs.refresh(); return json(res,200,{ok:true}); }
          if(data.action!=='connect') throw Error('Action OBS invalide');
          const address=new URL(data.url);
          if(!['ws:','wss:'].includes(address.protocol) || !['127.0.0.1','localhost','[::1]'].includes(address.hostname) || address.username || address.password || address.search || address.hash || address.pathname!=='/') throw Error('Adresse OBS locale requise (ex. ws://127.0.0.1:4455)');
          if(typeof data.password!=='string' || data.password.length>1024) throw Error('Mot de passe invalide');
          if(e.demo) throw Error('Créez une nouvelle session avant de passer de la démonstration aux sources OBS.');
          secret.url=address.href; if(data.password || data.clearPassword) secret.password=data.password;
          secret.autoConnect=data.remember===true;
          await store.write('obs-secret.json',data.remember?secret:{url:secret.url,password:'',autoConnect:false});
          await obs.connect(secret); return json(res,200,{ok:true});
        }
        if(route==='/api/calibrate') { obs.calibrate(data.id,data.phase); return json(res,200,{ok:true}); }
        return json(res,404,{error:'Route introuvable'});
      }
      if(req.method!=='GET') return json(res,405,{error:'Méthode refusée'});
      if(route==='/favicon.ico') { res.writeHead(204); return res.end(); }
      const files={'/control':'control.html','/':'control.html','/overlay':'overlay.html','/control.js':'control.js','/overlay.js':'overlay.js','/shared.js':'shared.js','/themes.js':'themes.js','/style.css':'style.css','/overlay.css':'overlay.css'};
      const name=files[route]; if(!name) return json(res,404,{error:'Page introuvable'});
      let content=await fs.readFile(path.join(root,'public',name),'utf8');
      if(name==='control.html') content=content.replace('__CONTROL_TOKEN__',token);
      res.setHeader('Content-Type',name.endsWith('.html')?'text/html; charset=utf-8':name.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8'); res.end(content);
    } catch(err) { json(res,400,{error:err instanceof SyntaxError?'JSON invalide':err.message}); }
  });
  const wss=new WebSocketServer({noServer:true,maxPayload:1024,handleProtocols:protocols=>protocols.has('control')?'control':false});
  server.on('upgrade',(req,socket,head)=>{
    const url=new URL(req.url,'http://127.0.0.1'); const controlRoute=url.pathname==='/ws/control';
    const protocols=(req.headers['sec-websocket-protocol']??'').split(',').map(s=>s.trim());
    if(!hostOK(req) || !originOK(req) || !['/ws/state','/ws/control'].includes(url.pathname) || (controlRoute && !protocols.includes(token))) { socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); socket.destroy(); return; }
    wss.handleUpgrade(req,socket,head,ws=>{ ws.isControl=controlRoute; ws.isAlive=true; ws.on('pong',()=>ws.isAlive=true); ws.on('error',()=>{}); ws.on('message',()=>ws.close(1008,'Lecture seule')); ws.send(JSON.stringify(controlRoute?control():e.publicState())); });
  });
  await new Promise((resolve,reject)=>{ server.once('error',reject); server.listen(port,'127.0.0.1',()=>{ server.off('error',reject); actualPort=server.address().port; resolve(); }); });
  const broadcast=setInterval(()=>{
    try {
      const wasRunning=e.session.status==='running'; e.tick();
      if(wasRunning && e.session.status==='paused' && e.session.origin==='budget') auto.held=true;
      const publicData=JSON.stringify(e.publicState()); let controlData;
      for(const ws of wss.clients) {
        if(ws.readyState!==WebSocket.OPEN) continue;
        if(ws.bufferedAmount>1048576) { ws.terminate(); continue; }
        if(ws.isControl) { controlData??=JSON.stringify(control()); ws.send(controlData); } else ws.send(publicData);
      }
    } catch { store.error='Erreur de calcul : sauvegardez et vérifiez les données.'; }
  },200);
  const persistence=setInterval(()=>{ checkpoint().catch(()=>{}); },2000);
  const heartbeat=setInterval(()=>{ for(const ws of wss.clients) { if(!ws.isAlive) ws.terminate(); else { ws.isAlive=false; ws.ping(); } } },15000);
  if(secret.autoConnect && connectOBS && !pending) obs.connect(secret).catch(()=>{});
  return {server,e,obs,store,token,port:actualPort,async close(){ if(closing) return; closing=true; clearInterval(broadcast); clearInterval(persistence); clearInterval(heartbeat); demo.stop(); await obs.disconnect(); e.pause('shutdown'); await checkpoint(true); await store.queue; for(const ws of wss.clients) ws.terminate(); await new Promise(r=>wss.close(r)); await new Promise(r=>server.close(r)); }};
}
if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  try {
    const app=await createApp();
    console.log(`OBS Talk Time Tracker · http://127.0.0.1:${app.port}/control`);
    console.log('Serveur local. Ctrl+C pour sauvegarder et arrêter.');
    const shutdown=async()=>{ await app.close(); process.exit(0); };
    process.once('SIGINT',shutdown); process.once('SIGTERM',shutdown);
  } catch(e) { console.error(e.code==='EADDRINUSE'?'Le port est déjà utilisé. Fermez l’autre instance ou changez PORT.':'Démarrage impossible : '+e.message); process.exitCode=1; }
}
