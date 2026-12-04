import {themePresets} from '../public/themes.js';

export const defaults = {
  participants: [
    { id: 'a', name: 'Alice', color: '#58d6c6', sourceName: '', sourceUuid: '', budgetMs: 300000 },
    { id: 'b', name: 'Bob', color: '#a993ff', sourceName: '', sourceUuid: '', budgetMs: 300000 }
  ],
  detection: { openDb: -40, closeDb: -45, attackMs: 100, releaseMs: 300, staleMs: 500 },
  strict: false,
  mode: 'mixed',
  percentageScope: 'topic',
  percentageDecimals: 0,
  overflow: 'freeze',
  correctionAffectsShare: false,
  interruption: { incumbentMs: 500, overlapMs: 300, simultaneousMs: 150, takeoverMs: 500, mergeMs: 700, classifyTakeover: true },
  alerts: { enabled: true, sound: false, cooldownMs: 30000, visibleMs: 3000, budgetWarningsSec: [60, 30, 10], budgetLow: true, budgetExpired: true, overlap: true, overlapMs: 3000, interruptions: true, interruptionCount: 3, windowMs: 60000, imbalance: true, imbalancePercent: 75, imbalanceMinSpeechMs: 30000 },
  automation: { record: false, stream: false, manualPriority: true, exportOnRecordStop: false },
  overlay: { layout: 'horizontal', names: true, elapsed: true, remaining: true, percentage: true, bar: true, topic: true, speaking: true, alerts: true, silence: false, overlap: false, interruptions: false, session: false, turns: false, average: false, longest: false, utilization: false, disconnected: true, tenths: false, icons: true, animate: true, font: 'Segoe UI', fontSize: 32, gap: 20, padding: 28, align: 'center', background: '#101827', opacity: 0.9, border: '#34445c', borderWidth: 1, radius: 20 },
  profiles: {}
};
defaults.profiles={
  'Débat mixte':structuredClone(defaults.overlay),
  'Temps et parts':{...defaults.overlay,layout:'compact',remaining:false,topic:false},
  'Compte à rebours':{...defaults.overlay,elapsed:false,percentage:false,bar:false},
  'Barre seule':{...defaults.overlay,layout:'bar',names:false,elapsed:false,remaining:false,topic:false,percentage:false,speaking:false,alerts:false}
};
Object.assign(defaults.overlay,{theme:'classic',salonTitle:'',accentA:themePresets.classic.accentA,accentB:themePresets.classic.accentB,maxWidth:1500,bottomOffset:36});
for(const name of Object.keys(defaults.profiles)) defaults.profiles[name]={...defaults.overlay,...defaults.profiles[name]};
defaults.profiles['Salon ambré']={...defaults.overlay,...themePresets.salon};
const plain = v => v && typeof v === 'object' && !Array.isArray(v);
export function merge(base, patch) {
  const out = structuredClone(base);
  for (const [k,v] of Object.entries(patch ?? {})) {
    if (['__proto__','constructor','prototype'].includes(k)) throw Error('Clé interdite');
    if (!(k in base)) throw Error(`Option inconnue : ${k}`);
    out[k] = plain(base[k]) && plain(v) && k !== 'profiles' ? merge(base[k],v) : structuredClone(v);
  }
  return out;
}
const number = (v,min,max,label) => { if (!Number.isFinite(v) || v<min || v>max) throw Error(`Valeur invalide : ${label}`); };
const oneOf = (v,items,label) => { if (!items.includes(v)) throw Error(`Choix invalide : ${label}`); };
export function validateConfig(value) {
  const c = merge(defaults,value);
  if (!Array.isArray(c.participants) || c.participants.length<1 || c.participants.length>16) throw Error('1 à 16 intervenants requis');
  const ids = new Set(), sources = new Set();
  for (const p of c.participants) {
    if (!/^[a-zA-Z0-9_-]{1,40}$/.test(p.id) || ids.has(p.id)) throw Error('Identifiant intervenant invalide ou dupliqué');
    ids.add(p.id);
    if (typeof p.name!=='string' || !p.name.trim() || p.name.length>80) throw Error('Nom invalide');
    if (!/^#[a-f\d]{6}$/i.test(p.color)) throw Error('Couleur invalide');
    for (const k of ['sourceName','sourceUuid']) if (typeof p[k]!=='string' || p[k].length>256) throw Error('Source invalide');
    const source = p.sourceUuid || p.sourceName;
    if (source && sources.has(source)) throw Error('Une source distincte est nécessaire pour chaque personne');
    if (source) sources.add(source);
    number(p.budgetMs,0,604800000,'budget');
    if (p.detection) p.detection = merge(c.detection,p.detection);
    checkDetection(p.detection ?? c.detection);
  }
  checkDetection(c.detection);
  for (const k of ['strict','correctionAffectsShare']) if (typeof c[k]!=='boolean') throw Error(k);
  oneOf(c.mode,['up','down','mixed'],'mode');
  oneOf(c.overflow,['freeze','overtime','stop-topic'],'dépassement');
  oneOf(c.percentageScope,['topic','session','1m','5m','15m'],'fenêtre');
  oneOf(c.percentageDecimals,[0,1],'décimales');
  for (const [k,v] of Object.entries(c.interruption)) k==='classifyTakeover' ? checkBool(v,k) : number(v,0,60000,k);
  for (const [k,v] of Object.entries(c.alerts)) {
    if (typeof defaults.alerts[k]==='boolean') checkBool(v,k);
    else if(k==='budgetWarningsSec') { if (!Array.isArray(v) || v.length>20) throw Error(k); v.forEach(x=>number(x,0,604800,k)); }
    else number(v,1,k==='imbalancePercent'?100:3600000,k);
  }
  for (const [k,v] of Object.entries(c.automation)) checkBool(v,k);
  c.overlay = validateOverlay(c.overlay);
  if (!plain(c.profiles) || Object.keys(c.profiles).length>20) throw Error('Profils invalides');
  for (const [name,profile] of Object.entries(c.profiles)) {
    if (name.length>60) throw Error('Nom de profil trop long');
    c.profiles[name] = validateOverlay(merge(defaults.overlay,profile));
  }
  return c;
}
function checkBool(v,k) { if(typeof v!=='boolean') throw Error(`Booléen requis : ${k}`); }
function checkDetection(d) {
  number(d.openDb,-100,0,'seuil ouverture'); number(d.closeDb,-120,0,'seuil fermeture');
  if(d.closeDb>=d.openDb) throw Error('Le seuil de fermeture doit être inférieur au seuil d’ouverture');
  number(d.attackMs,0,3000,'activation'); number(d.releaseMs,0,5000,'tolérance'); number(d.staleMs,100,10000,'absence de mesure');
}
export function validateOverlay(o) {
  // Old saved profiles and 0.1.1 clients receive the default appearance fields.
  o=merge(defaults.overlay,o);
  oneOf(o.theme,Object.keys(themePresets),'thème visuel');
  if(typeof o.salonTitle!=='string' || o.salonTitle.length>120) throw Error('Titre de l’overlay invalide (120 caractères maximum)');
  o.salonTitle=o.salonTitle.trim();
  oneOf(o.layout,['horizontal','vertical','compact','cards','bar'],'disposition');
  oneOf(o.align,['start','center','end'],'alignement');
  for(const [k,v] of Object.entries(defaults.overlay)) if(typeof v==='boolean') checkBool(o[k],k);
  for(const k of ['background','border','accentA','accentB']) if(!/^#[a-f\d]{6}$/i.test(o[k])) throw Error('Couleur invalide');
  if(typeof o.font!=='string' || !/^[\w ,'-]{1,80}$/.test(o.font)) throw Error('Police invalide');
  for(const k of ['fontSize','gap','padding','radius']) number(o[k],0,k==='fontSize'?180:200,k);
  number(o.borderWidth,0,20,'bordure'); number(o.opacity,0,1,'opacité');
  number(o.maxWidth,320,3840,'largeur maximale');number(o.bottomOffset,0,1000,'distance du bas');
  return structuredClone(o);
}
