// Only the isolated Playwright profiles use this launcher. No desktop automation.
'use strict';
const {execFileSync}=require('node:child_process');

function macScreens(){
  // NSScreen orders the menu-bar display first. Convert Cocoa points to
  // Chromium's top-left coordinates, including displays left of or above it.
  return JSON.parse(execFileSync('/usr/bin/osascript',['-l','JavaScript','-e',`
ObjC.import('AppKit')
const screens=$.NSScreen.screens
const top=screens.objectAtIndex(0).frame.size.height
const areas=[]
for(let i=0;i<screens.count;i++){
  const screen=screens.objectAtIndex(i), r=screen.visibleFrame
  areas.push({left:r.origin.x,top:top-r.origin.y-r.size.height,width:r.size.width,height:r.size.height})
}
JSON.stringify(areas)
`],{encoding:'utf8',timeout:3000}));
}

function deferred(reason){
  return Object.assign(Error(reason+' Visible test deferred.'),{code:'TD_DISPLAY'});
}

function inside(area,rect){
  return rect.width>0&&rect.height>0&&rect.left>=area.left&&rect.top>=area.top&&
    rect.left+rect.width<=area.left+area.width&&rect.top+rect.height<=area.top+area.height;
}

function placement(screens,viewport,primary=false){
  // Leave room for browser chrome. Do not shrink a benchmark to make it fit.
  const width=viewport.width+16,height=viewport.height+96;
  const area=(primary?screens.slice(0,1):screens.slice(1)).find(r=>r.width>=width&&r.height>=height);
  if(!area)throw deferred('No suitable '+(primary?'primary':'secondary')+' display.');
  return {area,args:['--window-position='+area.left+','+area.top,'--window-size='+width+','+height]};
}

async function launch(chromium,profile,options,platform=process.platform,readScreens=macScreens,primary=process.env.TD_SCREEN==='primary'){
  if(platform!=='darwin'||options.headless!==false)
    return chromium.launchPersistentContext(profile,options);
  const {area,args}=placement(readScreens(),options.viewport,primary);
  const ctx=await chromium.launchPersistentContext(profile,{...options,args:[...(options.args||[]),...args]});
  try{
    // Browser and OS may ignore positioning flags. Check before any navigation.
    const cdp=await ctx.newCDPSession(ctx.pages()[0]);
    const {bounds}=await cdp.send('Browser.getWindowForTarget');
    await cdp.detach();
    if(!inside(area,bounds))throw deferred('Test window outside selected display.');
    return ctx;
  }catch(error){
    await ctx.close();
    throw error;
  }
}
module.exports={launch,placement,macScreens};
