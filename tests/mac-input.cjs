// Keep the Option-key cases runnable on non-Mac Chromium builders.
'use strict';
module.exports=async p=>{
  if(process.platform==='darwin')return;
  const session=await p.context().newCDPSession(p);
  await session.send('Emulation.setNavigatorOverrides',{platform:'MacIntel'});
};
