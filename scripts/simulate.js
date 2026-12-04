import {harness} from '../test/helpers.js';
const h=harness();h.e.start();h.span(0,10000,{a:-20,b:-80});h.span(10000,40000,{a:-80,b:-20});h.settle(40000);
console.log(JSON.stringify({scenario:'Alice 10 s, Bob 30 s, silence de confirmation 350 ms',...h.e.stats()},null,2));
