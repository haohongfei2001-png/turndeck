// Single dispatch for the integration runner and the development center.
// Verification always uses the full set. A named local run starts at a named family.
'use strict';
const families=['next-input','next-transitions','web-recovery','durability','continuation','maturity'];
module.exports=(register,only)=>{
  if(only&&!families.includes(only))throw Error('Unknown integration family '+only);
  for(const family of families){
    if(!only||families.indexOf(family)>=families.indexOf(only))require('./'+family+'.cjs')((name,run)=>register(name,run,family));
  }
};
