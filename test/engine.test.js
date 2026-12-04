import test from 'node:test';
import assert from 'node:assert/strict';
import {harness} from './helpers.js';
import {shares} from '../src/intervals.js';
import {meterDb} from '../src/detector.js';
import {defaults,validateConfig,merge} from '../src/config.js';
import {time} from '../public/shared.js';
import {toCSV} from '../src/export.js';
import {Automation} from '../src/automation.js';

test('A 10 s puis B 30 s : parts et budgets exacts',()=>{
  const h=harness();h.e.start();h.span(0,10000,{a:-20,b:-80});h.span(10000,40000,{a:-80,b:-20});h.settle(40000);
  const s=h.e.stats();assert.deepEqual(s.participants.map(p=>p.speechMs),[10000,30000]);assert.deepEqual(s.participants.map(p=>p.share),[25,75]);assert.deepEqual(s.participants.map(p=>p.remainingMs),[290000,270000]);
});
test('20 s de silence : aucun compteur de parole',()=>{
  const h=harness();h.e.start();h.span(0,20000,{a:-80,b:-80});h.sample(20000,{a:-80,b:-80});const s=h.e.stats();assert.equal(s.silenceMs,20000);assert.deepEqual(s.participants.map(p=>p.share),[null,null]);
});
test('5 s simultanées : +5 s chacun et identité de contrôle',()=>{
  const h=harness();h.e.start();h.span(0,5000,{a:-20,b:-20});h.settle(5000);const s=h.e.stats();assert.deepEqual(s.participants.map(p=>p.speechMs),[5000,5000]);assert.equal(s.overlapMs,5000);assert.equal(s.analyzedMs,s.silenceMs+s.participants.reduce((n,p)=>n+p.analyzedSpeechMs,0)-s.analyzedOverlapMs);
});
test('317 s dépassent le budget sans plafonner le temps audio',()=>{
  const h=harness();h.e.start();h.span(0,317000,{a:-20,b:-80});h.settle(317000);const p=h.e.stats().participants[0];assert.equal(p.speechMs,317000);assert.equal(p.remainingMs,-17000);assert.equal(time(p.remainingMs,{down:true}),'00:00');assert.equal(time(p.remainingMs,{down:true,overflow:true}),'+00:17');
});
test('arrondis floor/ceil, dixièmes, heures, et total cohérent',()=>{
  assert.equal(time(999),'00:00');assert.equal(time(1,{down:true}),'00:01');assert.equal(time(1001,{down:true,tenths:true}),'00:01.1');assert.equal(time(3600000),'01:00:00');
  assert.deepEqual(shares([1,1,1]),[34,33,33]);assert.deepEqual(shares([1,1,1],1),[33.4,33.3,33.3]);assert.equal(shares([1,2,7]).reduce((a,b)=>a+b),100);
});
test('pic <100 ms ignoré',()=>{
  const h=harness();h.e.start();h.sample(0,{a:-80,b:-80});h.sample(50,{a:-20,b:-80});h.sample(100,{a:-80,b:-80});h.sample(500,{a:-80,b:-80});assert.equal(h.e.stats().participants[0].speechMs,0);
});
test('tolérance 200 ms incluse, activité stricte exclut la pause',()=>{
  for(const strict of [false,true]) {const h=harness({strict});h.e.start();h.span(0,1000,{a:-20,b:-80});h.span(1000,1200,{a:-80,b:-80});h.span(1200,2000,{a:-20,b:-80});h.settle(2000);assert.equal(h.e.stats().participants[0].speechMs,strict?1800:2000);assert.equal(h.e.stats().participants[0].turns,1);}
});
test('fin candidate réconciliée à son début après confirmation',()=>{
  const h=harness();h.e.start();h.span(0,1000,{a:-20,b:-80});h.sample(1000,{a:-80,b:-80});h.sample(1100,{a:-80,b:-80});assert.equal(h.e.stats().participants[0].speechMs,1100);h.sample(1300,{a:-80,b:-80});assert.equal(h.e.stats().participants[0].speechMs,1000);
});
test('interruption prolongée unique, catégorie prise de tour',()=>{
  const h=harness();h.e.start();h.span(0,2000,{a:-20,b:-80});h.span(2000,4000,{a:-20,b:-20});h.span(4000,5000,{a:-80,b:-20});h.settle(5000);const ev=h.e.interruptions();assert.equal(ev.length,1);assert.equal(ev[0].participant_id,'b');assert.equal(ev[0].related_participant_id,'a');assert.equal(ev[0].category,'potential_takeover');assert.equal(h.e.interruptions().length,1);
});
test('démarrages à 100 ms : chevauchement sans initiateur',()=>{
  const h=harness();h.e.start();h.span(0,100,{a:-20,b:-80});h.span(100,3000,{a:-20,b:-20});h.settle(3000);assert.equal(h.e.interruptions().length,0);assert.equal(h.e.stats().overlapMs,2900);
});
test('pause/reprise : aucun segment ne traverse la pause',()=>{
  const h=harness();h.e.start();h.span(0,1000,{a:-20,b:-80});h.sample(1000,{a:-20,b:-80});h.e.pause();h.sample(5000,{a:-20,b:-20});h.e.start();h.span(5000,6000,{a:-20,b:-80});h.settle(6000);assert.equal(h.e.stats().participants[0].speechMs,2000);assert.equal(h.e.stats().wallMs,2350);assert.equal(h.e.session.turns.length,2);assert.equal(h.e.session.events.find(e=>e.event_type==='pause').end_ms,5000);
});
test('déconnexion de 10 s : pas de temps inventé ni de faux silence',()=>{
  const h=harness();h.e.start();h.span(0,1000,{a:-20,b:-80});h.sample(1000,{a:-20,b:-80});h.e.disconnected();h.set(11000);h.e.tick();h.sample(11000,{a:-20,b:-80});h.span(11000,12000,{a:-20,b:-80});h.settle(12000);const s=h.e.stats();assert.equal(s.participants[0].speechMs,2000);assert.equal(s.unknownMs,10000);assert.equal(s.silenceMs,350);assert.ok(h.e.exportData().events.some(e=>e.event_type==='data_loss'&&e.duration_ms===10000));
});
test('mesures périmées : borne au dernier échantillon, aucun rattrapage',()=>{
  const h=harness();h.e.start();h.span(0,1000,{a:-20,b:-80});h.set(1800);h.e.tick();assert.equal(h.e.detectors.get('a').state,'unknown');assert.equal(h.e.stats().participants[0].speechMs,950);assert.equal(h.e.stats().unknownMs,850);h.sample(2000,{a:-20,b:-80});h.sample(2100,{a:-20,b:-80});assert.equal(h.e.stats().participants[0].speechMs,1050);
});
test('mute : source connue sans parole, perte de source : état inconnu',()=>{
  const h=harness();h.e.start();for(let t=0;t<=1000;t+=50){h.set(t);h.e.sample('a',-20,true);h.e.sample('b',-80);}assert.equal(h.e.stats().participants[0].speechMs,0);assert.equal(h.e.stats().silenceMs,1000);h.e.detectors.get('a').unknown('source supprimée');assert.equal(h.e.detectors.get('a').state,'unknown');
});
test('nouveau thème : compteur zéro, cumul et budgets archivés conservés',()=>{
  const h=harness();h.e.start();h.span(0,1000,{a:-20,b:-80});h.settle(1000);h.e.nextTopic('Sujet 2',{start:false,budgets:{a:60000,b:120000}});assert.equal(h.e.stats().participants[0].speechMs,0);assert.equal(h.e.stats('session').participants[0].speechMs,1000);assert.equal(h.e.stats().participants[0].remainingMs,60000);assert.equal(h.e.session.topics[0].budgets.a,300000);
});
test('fenêtre glissante ancrée dans le temps réel, silence inclus',()=>{
  const h=harness();h.e.start();h.span(0,10000,{a:-20,b:-80});h.span(10000,70000,{a:-80,b:-80});h.sample(70000,{a:-80,b:-80});assert.equal(h.e.stats('1m').participants[0].speechMs,0);assert.equal(h.e.stats('5m').participants[0].speechMs,10000);
});
test('N personnes : union des intervalles, pas soustraction par paires',()=>{
  const participants=[...defaults.participants,{id:'c',name:'Charlie',sourceName:'',sourceUuid:'',color:'#f5ba72',budgetMs:300000}];const h=harness({participants});h.e.start();h.span(0,5000,{a:-20,b:-20,c:-20});h.settle(5000);const s=h.e.stats();assert.equal(s.analyzedUnionMs,5000);assert.equal(s.overlapMs,5000);assert.equal(s.analyzedMs,s.silenceMs+s.analyzedUnionMs);assert.deepEqual(s.participants.map(p=>p.share),[34,33,33]);
});
test('mesures irrégulières et session longue : pas de dérive fixe',()=>{
  const h=harness();h.e.start();let t=0,n=0;while(t<7200000){h.sample(t,{a:-20,b:-80});t=Math.min(7200000,t+[17,51,83,109,137][n++%5]);}h.sample(t,{a:-80,b:-80});h.settle(t);assert.equal(h.e.stats().participants[0].speechMs,7200000);assert.equal(h.e.stats().analyzedMs,h.e.stats().silenceMs+h.e.stats().analyzedUnionMs);
});
test('corrections distinctes, audio brut intact et parts facultatives',()=>{
  const h=harness();h.e.start();h.span(0,1000,{a:-20,b:-80});h.settle(1000);h.e.correction('a',5000,'test');const p=h.e.stats().participants[0];assert.equal(p.speechMs,1000);assert.equal(p.correctedMs,6000);assert.equal(p.remainingMs,294000);assert.equal(h.e.session.turns[0].end_ms,1000);assert.equal(h.e.exportData().events.filter(e=>e.event_type==='correction').length,1);
});
test('alertes : seuil budget une fois et cooldown chevauchement',()=>{
  const h=harness({participants:defaults.participants.map(p=>({...p,budgetMs:1000})),alerts:{cooldownMs:30000,overlapMs:3000,imbalance:false}});h.e.start();for(let t=0;t<=5000;t+=50){h.sample(t,{a:-20,b:-20});h.e.tick();}const alerts=h.e.session.events.filter(e=>e.event_type==='alert');assert.equal(alerts.filter(e=>e.category==='budget_expired'&&e.participant_id==='a').length,1);assert.equal(alerts.filter(e=>e.category==='overlap').length,1);
});
test('zéro budget : arrêt optionnel du thème, sans couper les sources',()=>{
  const h=harness({overflow:'stop-topic',participants:defaults.participants.map(p=>({...p,budgetMs:1000}))});h.e.start();h.span(0,2000,{a:-20,b:-80});h.e.tick();assert.equal(h.e.session.status,'paused');assert.ok(h.e.session.events.some(e=>e.event_type==='topic_auto_stop'));
});
test('automatisation enregistrement + stream : début au premier, fin au dernier',()=>{
  const h=harness({automation:{record:true,stream:true}}),auto=new Automation(h.e);auto.update('record',true);const id=h.e.session.id;auto.update('stream',true);auto.update('record',false);assert.equal(h.e.session.status,'running');auto.update('stream',false);assert.equal(h.e.session.status,'ended');assert.equal(h.e.session.id,id);
});
test('priorité manuelle suspend les événements automatiques',()=>{
  const h=harness({automation:{record:true}}),auto=new Automation(h.e);auto.manual();auto.update('record',true);assert.equal(h.e.session.status,'ready');auto.rearm();assert.equal(h.e.session.status,'running');
});
test('restauration en pause sans extrapolation des segments',()=>{
  const h=harness();h.e.start();h.span(0,1000,{a:-20,b:-80});const saved=h.e.checkpoint(),restored=harness();restored.e.restore(saved);assert.equal(restored.e.session.status,'paused');assert.equal(restored.e.stats('session').participants[0].speechMs,950);assert.ok(restored.e.session.events.some(e=>e.event_type==='offline_gap'));
});
test('magnitude multicanal documentée, pas de PCM/VAD',()=>{
  assert.equal(meterDb({inputLevelsMul:[[.01,.5,.5],[.1,.8,.8]]}),-20);assert.equal(meterDb({inputLevelsMul:[[0,1,1]]}),-120);assert.equal(meterDb({inputLevelsMul:[]}),null);assert.equal(meterDb({inputLevelsMul:[[NaN,1,1]]}),null);
});
test('configuration : hystérésis, sources distinctes et valeurs validées',()=>{
  assert.throws(()=>validateConfig(merge(defaults,{detection:{closeDb:-30}})));assert.throws(()=>validateConfig(merge(defaults,{participants:defaults.participants.map(p=>({...p,sourceName:'même source'}))})));assert.throws(()=>validateConfig({...defaults,unknown:true}));
});
test('exports CSV : schéma, catégories et protection tableur',()=>{
  const h=harness();h.e.correction('a',1000,'=HYPERLINK("test")');const csv=toCSV(h.e.exportData());assert.ok(csv.includes('duration_ms'));assert.ok(csv.includes('correction'));assert.ok(csv.includes("'=HYPERLINK"));assert.ok(!csv.includes('password'));
});
test('modifier des alertes ne remplace pas un budget propre au thème',()=>{
  const h=harness();h.e.nextTopic('Budget court',{start:false,budgets:{a:60000,b:120000}});const cfg=structuredClone(h.e.config);cfg.alerts.enabled=false;h.e.configure(cfg);assert.equal(h.e.stats().participants[0].budgetMs,60000);assert.equal(h.e.stats().participants[1].budgetMs,120000);
});
test('correction en pause avant démarrage et session terminée figée',()=>{
  const h=harness();h.e.correction('a',1000);assert.equal(h.e.stats().participants[0].correctedMs,1000);h.e.start();h.span(0,1000,{a:-80,b:-80});h.e.finish();const at=h.e.time();h.set(10000);assert.equal(h.e.time(),at);
});
test('une source absente ne transforme pas le temps observé en silence global',()=>{
  const h=harness();h.e.start();h.span(0,5000,{a:-20});h.settle(5000);const s=h.e.stats();assert.equal(s.participants[0].speechMs,5000);assert.equal(s.unknownMs,5000);assert.equal(s.analyzedMs,s.silenceMs+s.analyzedUnionMs);assert.equal(s.silenceMs,350);
});
test('alertes désactivées et budgets nuls restent des données finies',()=>{
  const h=harness({alerts:{enabled:false},participants:defaults.participants.map(p=>({...p,budgetMs:0}))});h.e.start();h.span(0,5000,{a:-20,b:-20});h.e.tick();assert.equal(h.e.session.events.filter(e=>e.event_type==='alert').length,0);assert.equal(h.e.stats().participants[0].utilization,null);assert.ok(!JSON.stringify(h.e.publicState()).includes('NaN'));
});
test('une nouvelle prise automatique crée une session après la précédente',()=>{
  const h=harness({automation:{record:true}});let archives=0;const auto=new Automation(h.e,()=>{},()=>archives++);auto.update('record',true);const id=h.e.session.id;auto.update('record',false);assert.equal(archives,1);auto.update('record',true);assert.notEqual(h.e.session.id,id);assert.equal(h.e.session.status,'running');
});
test('thème invalide ne met pas en pause et ne clôt pas le thème actif',()=>{
  const h=harness();h.e.start();const id=h.e.topic.id;assert.throws(()=>h.e.nextTopic(''));assert.equal(h.e.session.status,'running');assert.equal(h.e.topic.id,id);assert.equal(h.e.topic.end_ms,null);
});
