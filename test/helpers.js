import { Engine } from '../src/engine.js';
import { defaults, merge } from '../src/config.js';
export function harness(patch={}) {
  let now=0; const e=new Engine(merge(defaults,patch),()=>now);
  return {e,get now(){return now;},set(t){now=t;},sample(t,levels){now=t; Object.entries(levels).forEach(([id,level])=>e.sample(id,level));},
    span(start,end,levels,step=50){for(let t=start;t<end;t+=step){now=t;Object.entries(levels).forEach(([id,level])=>e.sample(id,level));}now=end;},
    settle(t){for(let n=t;n<=t+350;n+=50){now=n;for(const p of e.config.participants)e.sample(p.id,-80);} }
  };
}
