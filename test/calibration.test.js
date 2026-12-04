import test from 'node:test';
import assert from 'node:assert/strict';
import {OBSBridge} from '../src/obs.js';
import {Automation} from '../src/automation.js';
import {harness} from './helpers.js';

function fixture() {
  const h=harness(),bridge=new OBSBridge(h.e,new Automation(h.e));
  h.e.config.participants[0].sourceName='Micro';
  bridge.status.connected=true;bridge.mutes.set('Micro',false);
  const feed=db=>bridge.onMeters({inputs:[{inputName:'Micro',inputLevelsMul:[[10**(db/20),0,0]]}]});
  return {h,bridge,feed};
}
test('calibration après session terminée : fin à 4 secondes malgré le chrono de session figé',()=>{
  const {h,bridge,feed}=fixture();h.e.finish();const sessionTime=h.e.time();
  bridge.calibrate('a','voice');
  for(let n=0;n<80;n++){h.set(n*50);feed(-20);}
  h.set(4000);const state=bridge.calibrationState().a;
  assert.equal(h.e.time(),sessionTime);assert.equal(state.collecting,false);assert.equal(state.voice,-20);
  assert.equal(h.e.session.turns.length,0);
});
test('vu-mètre après nouvelle session : les anciennes mesures expirent sur une horloge indépendante',()=>{
  const {h,bridge,feed}=fixture();h.set(10000);feed(-20);h.e.newSession();h.set(10600);
  assert.equal(bridge.liveMeters()[0].stale,true);
});
test('les deux phases terminent après fin de session et produisent une proposition',()=>{
  const {h,bridge,feed}=fixture();h.e.finish();
  for(const [phase,start,db] of [['voice',0,-20],['noise',5000,-70]]) {
    h.set(start);bridge.calibrate('a',phase);
    for(let n=0;n<80;n++){h.set(start+n*50);feed(db);}
    h.set(start+4000);assert.equal(bridge.calibrationState().a.collecting,false);
  }
  assert.deepEqual(bridge.calibrationState().a.suggestion,{openDb:-45,closeDb:-50});
  assert.equal(h.e.session.status,'ended');assert.equal(h.e.session.turns.length,0);
});
test('sans aucune mesure : la calibration terminée libère les commandes après 4 secondes',()=>{
  const {h,bridge}=fixture();h.e.finish();bridge.calibrate('a','voice');
  h.set(4000);const state=bridge.calibrationState().a;
  assert.equal(state.collecting,false);assert.equal(state.remainingMs,0);assert.match(state.error,/Pas assez de mesures/);
  assert.doesNotThrow(()=>bridge.calibrate('a','noise'));
});
test('compte à rebours indépendant du chrono de session et de sa remise à zéro',()=>{
  const {h,bridge}=fixture();h.set(10000);bridge.calibrate('a','noise');
  assert.equal(bridge.calibrationState().a.remainingMs,4000);h.set(11500);h.e.newSession();
  assert.equal(bridge.calibrationState().a.remainingMs,2500);h.set(14000);
  assert.equal(bridge.calibrationState().a.collecting,false);
});
test('annulation possible après déconnexion : aucune confirmation de mesure partielle',()=>{
  const {h,bridge,feed}=fixture();bridge.calibrate('a','voice');
  for(let n=0;n<30;n++){h.set(n*50);feed(-20);}
  bridge.status.connected=false;bridge.calibrate('a','cancel');h.set(10000);
  const state=bridge.calibrationState().a;
  assert.equal(state.collecting,false);assert.equal(state.cancelled,true);assert.equal(state.voice,undefined);assert.equal(state.suggestion,undefined);
});
test('recalibrer invalide la proposition précédente et une phase insuffisante ne la réutilise pas',()=>{
  const {h,bridge,feed}=fixture();
  for(const [phase,start,db] of [['noise',0,-70],['voice',5000,-20]]) {
    h.set(start);bridge.calibrate('a',phase);for(let n=0;n<80;n++){h.set(start+n*50);feed(db);}
    h.set(start+4000);bridge.calibrationState();
  }
  assert.ok(bridge.calibrationState().a.suggestion);h.set(10000);bridge.calibrate('a','voice');
  assert.equal(bridge.calibrationState().a.suggestion,undefined);assert.equal(bridge.calibrationState().a.voice,undefined);
  h.set(14000);const state=bridge.calibrationState().a;assert.ok(state.error);assert.equal(state.suggestion,undefined);
});
