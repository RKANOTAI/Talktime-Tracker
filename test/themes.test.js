import test from 'node:test';
import assert from 'node:assert/strict';
import {defaults,validateConfig,validateOverlay,merge} from '../src/config.js';
import {themePresets} from '../public/themes.js';
import {harness} from './helpers.js';

test('réglages et profils 0.1.1 reçoivent le thème classique sans perdre leur personnalisation',()=>{
  const legacy=structuredClone(defaults);
  for(const key of ['theme','accentA','accentB','maxWidth','bottomOffset']) delete legacy.overlay[key];
  legacy.overlay.background='#123456';legacy.profiles={Ancien:structuredClone(legacy.overlay)};
  const migrated=validateConfig(legacy);
  assert.equal(migrated.overlay.theme,'classic');assert.equal(migrated.overlay.background,'#123456');
  assert.equal(migrated.profiles.Ancien.theme,'classic');assert.equal(migrated.profiles.Ancien.maxWidth,1500);
});
test('thème Salon : paramètres de présentation validés et bornés',()=>{
  const salon=validateOverlay({...defaults.overlay,...themePresets.salon});
  assert.equal(salon.theme,'salon');assert.equal(salon.maxWidth,1824);assert.equal(salon.bottomOffset,26);
  for(const patch of [{theme:'inconnu'},{maxWidth:100000},{bottomOffset:-1},{accentA:'url(evil)'},{accentB:'#123'}]) assert.throws(()=>validateOverlay({...salon,...patch}));
});
test('changer d’ambiance en cours de session ne modifie aucun temps ou intervalle',()=>{
  const h=harness();h.e.start();h.span(0,10000,{a:-20,b:-80});h.settle(10000);
  const before=structuredClone(h.e.session),speech=h.e.stats().participants.map(p=>p.speechMs);
  h.e.config.overlay=validateOverlay(merge(h.e.config.overlay,themePresets.salon));
  const state=h.e.publicState();assert.equal(state.overlay.theme,'salon');
  assert.deepEqual(h.e.session,before);assert.deepEqual(state.participants.map(p=>p.speechMs),speech);
});
test('titre Salon facultatif : vide par défaut, texte personnalisé et longueur validée',()=>{
  const legacy={...defaults.overlay};delete legacy.salonTitle;
  assert.equal(validateOverlay(legacy).salonTitle,'');
  assert.equal(validateOverlay({...legacy,salonTitle:'  Mon émission  '}).salonTitle,'Mon émission');
  assert.equal(validateOverlay({...legacy,salonTitle:''}).salonTitle,'');
  for(const salonTitle of [null,42,'x'.repeat(121)]) assert.throws(()=>validateOverlay({...legacy,salonTitle}));
});
