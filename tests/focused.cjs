// Single dispatch for the integration runner and the development center.
// Verification always uses the full set. A named local run starts at a named family.
'use strict';
const families=['next-input','next-transitions','web-recovery','durability','continuation','maturity','host','history-scroll','history-middle'];
module.exports=(register,only)=>{
  if(only&&!families.includes(only))throw Error('Unknown integration family '+only);
  for(const family of families){
    if(!only||families.indexOf(family)>=families.indexOf(only))require('./'+family+'.cjs')((name,run)=>register(name,run,family));
  }
};

module.exports.browser=['retry-owner','focus-send','quote-recovery','history-target','viewport','destination','continuous','verbatim','quote-integrity','shared','temporary','transfer','delivery','parallel','native-return','reading','orient','question-surface','find-reading','editing','complex','shell','interaction','preference','local','quotes','materials','attachment-guard','boundaries','lifetime','history','waiting','sending','ack','pairing','layout','draft-edge','card-edge','stream-edge','navigation','appearance','theme-motion','resize-motion','deep-list','continuity','focus-rail','composition','precision','dictation','desktop-input'];
