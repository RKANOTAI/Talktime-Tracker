import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {once} from 'node:events';
import http from 'node:http';
import {createHash} from 'node:crypto';
import {WebSocketServer,WebSocket} from 'ws';
import {createApp} from '../src/server.js';
import {OBSBridge,SUBSCRIPTIONS} from '../src/obs.js';
import {Automation} from '../src/automation.js';
import {harness} from './helpers.js';

const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function fixture(t) {
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'talk-test-'));const app=await createApp({port:0,dataDir:dir,connectOBS:false});
  t.after(async()=>{ await app.close(); await fs.rm(dir,{recursive:true,force:true}); });
  const base=`http://127.0.0.1:${app.port}`;
  const post=(route,data,headers={})=>fetch(base+'/api/'+route,{method:'POST',headers:{'Content-Type':'application/json','X-Control-Token':app.token,...headers},body:JSON.stringify(data)});
  return {app,base,post,dir};
}
test('HTTP : contrôle protégé, origines et Host vérifiés, overlay sans secret',async t=>{
  const {app,base,post}=await fixture(t);
  assert.equal((await fetch(base+'/api/control')).status,403);
  assert.equal((await post('action',{action:'start'},{Origin:'https://example.org'})).status,403);
  const hostileStatus=await new Promise((resolve,reject)=>{const req=http.get(base+'/api/state',{headers:{Host:'evil.example'}},res=>{res.resume();resolve(res.statusCode);});req.on('error',reject);});
  assert.equal(hostileStatus,403);
  const state=await(await fetch(base+'/api/state')).text();assert.ok(!state.includes('sourceName'));assert.ok(!state.includes('password'));assert.ok(!state.includes(app.token));
  assert.equal((await post('settings',{...app.e.config,unknown:true})).status,400);
  const control=await(await fetch(base+'/control')).text();assert.ok(control.includes('control-token'));assert.equal((await fetch(base+'/obs-secret.json')).status,404);
});
test('deux overlays et rechargement : un seul moteur, état identique',async t=>{
  const {app,base,post}=await fixture(t);await post('action',{action:'start'});
  const sockets=[new WebSocket(base.replace('http:','ws:')+'/ws/state'),new WebSocket(base.replace('http:','ws:')+'/ws/state')];
  t.after(()=>sockets.forEach(s=>s.terminate()));
  const first=await Promise.all(sockets.map(s=>once(s,'message')));const states=first.map(([s])=>JSON.parse(s));assert.equal(states[0].sessionId,states[1].sessionId);
  await fetch(base+'/overlay');await fetch(base+'/overlay?participant=a');assert.equal(app.e.session.id,states[0].sessionId);assert.equal(app.e.session.runs.length,1);
  const writes=once(sockets[0],'close');sockets[0].send(JSON.stringify({action:'reset-session'}));await writes;assert.equal(app.e.session.id,states[0].sessionId);
});
test('WS : origine hostile et contrôle sans jeton refusés',async t=>{
  const {base}=await fixture(t);
  for(const [route,options] of [['control',{}],['state',{origin:'https://attacker.example'}]]) {
    const ws=new WebSocket(base.replace('http:','ws:')+'/ws/'+route,options);const [err]=await once(ws,'error');assert.match(err.message,/403/);ws.terminate();
  }
});
test('API : thème, correction, export, archive et restauration explicite',async t=>{
  const {app,base,post,dir}=await fixture(t);
  assert.equal((await post('action',{action:'start'})).status,200);assert.equal((await post('settings',app.e.config)).status,400);
  await post('action',{action:'pause'});await post('action',{action:'correction',id:'a',deltaMs:5000,note:'test'});
  const data=await(await fetch(base+'/api/export',{headers:{'X-Control-Token':app.token}})).json();assert.equal(data.summary.participants[0].correctionMs,5000);
  await post('action',{action:'finish'});const history=await(await fetch(base+'/api/history',{headers:{'X-Control-Token':app.token}})).json();assert.equal(history.length,1);
  await app.close();
  const restored=await createApp({port:0,dataDir:dir,connectOBS:false});t.after(()=>restored.close());
  const restoredBase=`http://127.0.0.1:${restored.port}`,headers={'Content-Type':'application/json','X-Control-Token':restored.token};
  const state=await(await fetch(restoredBase+'/api/control',{headers})).json();assert.ok(state.restore);
  assert.equal((await fetch(restoredBase+'/api/action',{method:'POST',headers,body:JSON.stringify({action:'start'})})).status,400);
  await fetch(restoredBase+'/api/action',{method:'POST',headers,body:JSON.stringify({action:'restore'})});assert.equal(restored.e.session.id,data.session_id);assert.equal(restored.e.session.status,'ended');await restored.close();
});
test('profils validés, mot de passe jamais renvoyé ni exporté',async t=>{
  const {app,base,post}=await fixture(t);
  assert.equal((await post('profile',{action:'save',name:'test'})).status,200);assert.equal((await post('profile',{action:'save',name:'__proto__'})).status,400);
  assert.equal((await post('obs',{action:'connect',url:'ws://example.org:4455',password:'private-test'})).status,400);
  await post('overlay',{font:'x; color:red'}).then(r=>assert.equal(r.status,400));
  await post('overlay',{layout:'compact',percentage:false});assert.equal(app.e.publicState().overlay.layout,'compact');
  const contents=await(await fetch(base+'/api/export',{headers:{'X-Control-Token':app.token}})).text();assert.ok(!contents.includes('private-test'));
});
test('OBS v5 simulé : authentification, abonnement, mute, renommage, suppression, retour',async t=>{
  const wss=new WebSocketServer({port:0,host:'127.0.0.1'});await once(wss,'listening');
  const h=harness();h.e.config.participants[0].sourceName='Micro';h.e.config.participants[1].sourceName='Voix distante';h.e.start();
  const auto=new Automation(h.e),bridge=new OBSBridge(h.e,auto);let peer,identify,removed=false;
  wss.on('connection',ws=>{
    peer=ws;ws.send(JSON.stringify({op:0,d:{obsWebSocketVersion:'5.0.0',rpcVersion:1,authentication:{salt:'salt',challenge:'challenge'}}}));
    ws.on('message',buffer=>{const m=JSON.parse(buffer);if(m.op===1){identify=m.d;ws.send(JSON.stringify({op:2,d:{negotiatedRpcVersion:1}}));}
      if(m.op===6){const {requestId,requestType,requestData}=m.d;let responseData={};
        if(requestType==='GetInputList')responseData={inputs:removed?[{inputName:'Voix distante',inputUuid:'u2'}]:[{inputName:'Micro',inputUuid:'u1'},{inputName:'Voix distante',inputUuid:'u2'}]};
        if(requestType==='GetInputMute')responseData={inputMuted:false};if(['GetRecordStatus','GetStreamStatus'].includes(requestType))responseData={outputActive:false};
        ws.send(JSON.stringify({op:7,d:{requestId,requestType,requestStatus:{result:true,code:100},responseData}}));
      }
    });
  });
  t.after(async()=>{await bridge.disconnect();for(const ws of wss.clients)ws.terminate();await new Promise(r=>wss.close(r));});
  await bridge.connect({url:`ws://127.0.0.1:${wss.address().port}`,password:'secret'});
  assert.equal(bridge.status.connected,true);assert.equal(identify.eventSubscriptions,SUBSCRIPTIONS);assert.ok(identify.eventSubscriptions & (1<<16));
  const secretHash=createHash('sha256').update('secret'+'salt').digest('base64');assert.equal(identify.authentication,createHash('sha256').update(secretHash+'challenge').digest('base64'));
  const event=(type,data)=>peer.send(JSON.stringify({op:5,d:{eventType:type,eventIntent:8,eventData:data}}));
  const levels=()=>event('InputVolumeMeters',{inputs:[{inputName:'Micro',inputUuid:'u1',inputLevelsMul:[[.1,.2,.3]]},{inputName:'Voix distante',inputUuid:'u2',inputLevelsMul:[[.0001,.001,.001]]}]});
  for(let n=0;n<5;n++){h.set(n*50);levels();await wait(5);}assert.equal(h.e.detectors.get('a').state,'active');
  event('InputMuteStateChanged',{inputName:'Micro',inputUuid:'u1',inputMuted:true});await wait(10);assert.equal(h.e.detectors.get('a').state,'muted');
  event('InputNameChanged',{oldInputName:'Micro',inputName:'Micro renommé',inputUuid:'u1'});await wait(20);assert.equal(h.e.config.participants[0].sourceName,'Micro renommé');
  removed=true;event('InputRemoved',{inputName:'Micro renommé',inputUuid:'u1'});await wait(20);assert.equal(h.e.detectors.get('a').state,'unknown');
  peer.close();await wait(20);assert.equal(bridge.status.connected,false);assert.equal(h.e.detectors.get('b').state,'unknown');
  await wait(750);assert.equal(bridge.status.connected,true);
});
test('calibration guidée : mesures bruit/voix, suggestion, absence de données',()=>{
  const h=harness(),bridge=new OBSBridge(h.e,new Automation(h.e));bridge.status.connected=true;h.e.config.participants[0].sourceName='Micro';bridge.mutes.set('Micro',false);
  function phase(name,start,db){h.set(start);bridge.calibrate('a',name);for(let n=0;n<40;n++){h.set(start+n*100);bridge.onMeters({inputs:[{inputName:'Micro',inputLevelsMul:[[10**(db/20),0,0]]}]});}h.set(start+4100);return bridge.calibrationState().a;}
  assert.equal(phase('noise',0,-70).noise,-70);const cal=phase('voice',5000,-20);assert.deepEqual(cal.suggestion,{openDb:-45,closeDb:-50});assert.equal(cal.warning,null);
  h.set(10000);bridge.calibrate('a','voice');h.set(15000);assert.match(bridge.calibrationState().a.error,/Pas assez/);
});
test('démonstration isolée : refus de mélanger mesures synthétiques et OBS',async t=>{
  const {app,post}=await fixture(t);assert.equal((await post('action',{action:'demo'})).status,200);assert.equal(app.e.demo,true);
  const connect=await post('obs',{action:'connect',url:'ws://127.0.0.1:4455',password:''});assert.equal(connect.status,400);assert.match((await connect.json()).error,/nouvelle session/);assert.equal(app.e.demo,true);
  await post('action',{action:'pause'});assert.equal((await post('action',{action:'demo'})).status,400);
  await post('action',{action:'reset-session'});assert.equal(app.e.demo,false);assert.equal(app.e.session.status,'ready');
});
test('thème Salon : sauvegarde et profils conservent les réglages visuels sans modifier les données audio',async t=>{
  const {app,post,base}=await fixture(t);const sessionId=app.e.session.id;
  assert.equal((await post('overlay',{theme:'salon',maxWidth:1824,bottomOffset:26,accentA:'#efa66d',accentB:'#d9c58f'})).status,200);
  await post('profile',{action:'save',name:'Mon salon'});await post('overlay',{theme:'classic'});await post('profile',{action:'load',name:'Mon salon'});
  const state=await(await fetch(base+'/api/state')).json();assert.equal(state.overlay.theme,'salon');assert.equal(state.overlay.bottomOffset,26);
  assert.equal(app.e.session.id,sessionId);assert.equal(app.e.session.turns.length,0);
  assert.equal((await post('overlay',{theme:'inconnu'})).status,400);
  assert.equal((await fetch(base+'/themes.js')).status,200);
});
