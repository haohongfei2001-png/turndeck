// Isolated Playwright profiles only. Never activate or reposition another app.
'use strict';
const {execFileSync,spawn}=require('node:child_process');
const osascript='/usr/bin/osascript';
const desktop=`
ObjC.import('AppKit')
ObjC.import('CoreGraphics')
function inspect(){
  const screens=$.NSScreen.screens, top=screens.objectAtIndex(0).frame.size.height
  const areas=[]
  for(let i=0;i<screens.count;i++){
    const screen=screens.objectAtIndex(i), r=screen.visibleFrame
    areas.push({left:r.origin.x,top:top-r.origin.y-r.size.height,width:r.size.width,height:r.size.height})
  }
  return areas
}
// Read elapsed time only. Never capture keys, pointer coordinates or content.
function idle(){return $.CGEventSourceSecondsSinceLastEventType(1,4294967295)}
function uptime(){return $.NSProcessInfo.processInfo.systemUptime}
`;
function macDesktop(){
  return JSON.parse(execFileSync(osascript,['-l','JavaScript','-e',desktop+
    'JSON.stringify({screens:inspect(),idle:idle(),started:uptime()})'],{encoding:'utf8',timeout:3000}));
}
function deferred(reason){
  return Object.assign(Error(reason+' Visible test deferred.'),{code:'TD_DISPLAY'});
}
function inside(area,rect){
  return rect.width>0&&rect.height>0&&rect.left>=area.left&&rect.top>=area.top&&
    rect.left+rect.width<=area.left+area.width&&rect.top+rect.height<=area.top+area.height;
}
function placement(screens,viewport){
  // The first NSScreen is the primary display, even when another app has focus.
  const width=viewport.width+16,height=viewport.height+96;
  const area=screens.slice(1).find(r=>r.width>=width&&r.height>=height);
  if(!area)throw deferred('No suitable secondary display.');
  return {area,args:['--window-position='+area.left+','+area.top,'--window-size='+width+','+height]};
}
let interrupted;
function preflight(viewport,read=macDesktop,argv=process.argv.slice(2),env=process.env){
  if(interrupted)throw interrupted;
  if(!argv.includes('--visible')||env.TD_SCREEN==='primary')
    throw deferred('Use --visible on a secondary display only.');
  const {screens,idle,started}=read(),plan=placement(screens,viewport);
  if(!Number.isFinite(idle)||idle<5)throw deferred('Desktop in use.');
  return {...plan,screens,started};
}
// One background observer per visible run. Stop on takeover, never reactivate.
function watchDesktop(screens,stop,started){
  const child=spawn(osascript,['-l','JavaScript','-e',desktop+`
ObjC.bindFunction('getppid',['int',[]])
const original=JSON.stringify(${JSON.stringify(screens)})
while($.getppid()===${process.pid} && idle()>=uptime()-${started} && JSON.stringify(inspect())===original) delay(0.4)
`],{stdio:'ignore'});
  let active=true;
  child.once('error',()=>{if(active)stop()});
  child.once('exit',()=>{if(active)stop()});
  return ()=>{active=false;child.kill()};
}
async function launch(chromium,profile,options,mac=process.platform==='darwin'?{preflight,watchDesktop}:null){
  if(!mac||options.headless!==false)return chromium.launchPersistentContext(profile,options);
  const {area,args,screens,started}=mac.preflight(options.viewport);
  const ctx=await chromium.launchPersistentContext(profile,{...options,args:[...(options.args||[]),...args]});
  try{
    const cdp=await ctx.newCDPSession(ctx.pages()[0]);
    const {bounds}=await cdp.send('Browser.getWindowForTarget');
    await cdp.detach();
    if(!inside(area,bounds))throw deferred('Test window outside selected display.');
    const stop=mac.watchDesktop(screens,()=>{
      const error=deferred('Desktop input, display change or observer unavailable.');
      interrupted=error;
      console.error(error.message);
      process.exitCode=1;
      void ctx.close({reason:error.message}).catch(()=>{});
    },started);
    ctx.once('close',stop);
    return ctx;
  }catch(error){
    await ctx.close();
    throw error;
  }
}
module.exports={launch,placement,macDesktop,preflight,watchDesktop};
