// Browser acceptance for the destructible campus groups and real-time frame
// pacing while many pieces are active. Drives the real file:// build with
// keyboard/mouse input; only camera placement and the horde are staged.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright-core');
const edge = process.argv.includes('--edge');
const executablePath = process.env.BROWSER_PATH || (edge ?
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' :
  'C:/Program Files/Google/Chrome/Application/chrome.exe');
assert.ok(existsSync(executablePath), 'Set BROWSER_PATH to the browser executable.');
const browser = await chromium.launch({
  executablePath, headless:true,
  args:['--enable-gpu','--ignore-gpu-blocklist','--disable-renderer-backgrounding','--disable-background-timer-throttling']
});
const p = await browser.newPage({viewport:{width:1600,height:900}});
const errors = [];
p.setDefaultTimeout(30000);
p.on('pageerror',e=>errors.push(e.stack));
p.on('console',m=>{ if(m.type()==='error') errors.push(m.text().slice(0,400)); });
p.on('request',r=>{ if(/^https?:/.test(r.url()) && !process.env.GAME_URL) errors.push('External request '+r.url()); });
const until = (fn,timeout=10000)=>p.waitForFunction(fn,undefined,{timeout});
const playing = ()=>until(()=>window.game?.state==='playing'&&document.pointerLockElement?.id==='field',150000);
const freezeHorde = ()=>p.evaluate(()=>{ for(const u of game.horde.pool) game.horde.disable(u); game.horde.update=()=>{}; });

await p.goto(process.env.GAME_URL||new URL('../index.html',import.meta.url).href);
await p.evaluate(()=>{
  Rime.Session=class extends Rime.Session {
    constructor(...args){super(...args);window.game=this;}
  };
});
const warmStart=Date.now();
await p.click('#expedition');
await p.click('#rf-startSkip', { timeout: 90000 });
await playing();
const warmSeconds=+((Date.now()-warmStart)/1000).toFixed(1);

await p.evaluate(()=>{
  const T=RimeGPU.THREE;
  window.__V=(x,y,z)=>new T.Vector3(x,y,z);
  // Find an outside-the-wall vantage point whose bazooka ray hits this stage.
  window.__findShot=(idx,previous=[])=>{
    const g=game,s=g.rockets.stages[idx],c0=s.center;
    const wallish=c=>c.parts.some(p=>!p.glass&&p.solid&&p.size.y>=.55&&p.bounds.max.y>.08&&
      p.bounds.min.y<1.599&&!(p.size.y<=1.05&&Math.min(p.size.x,p.size.z)>=1.7&&Math.max(p.size.x,p.size.z)>=2.8));
    const cells=s.cells.filter(c=>c.state===0&&c.parts.some(p=>p.solid)).sort((a,b)=>
      (Number(wallish(b))-Number(wallish(a)))||(Math.abs(a.p.y-6)-Math.abs(b.p.y-6)));
    for(const c of cells){
      if(previous.some(([x,,z])=>Math.hypot(c.p.x-x,c.p.z-z)<14))continue;
      const ox=c.p.x-c0.x,oz=c.p.z-c0.z,L=Math.hypot(ox,oz);
      if(L<1)continue;
      for(const d of [7,10,13,17,22]){
        for(const dy of [0,.9,-.9,2.2]){
          const sx=c.p.x+ox/L*d,sz=c.p.z+oz/L*d;
          const fl=g.space.floor(sx,sz);
          if(!Number.isFinite(fl)||Math.abs(fl)>1.4)continue;
          if(!g.space.clear(sx,sz,.46,1.8))continue;
          const eye=fl+(window.Rime.tuning?.eye??1.65),tx=c.p.x,ty=c.p.y+dy,tz=c.p.z;
          const dx=tx-sx,dyy=ty-eye,dz=tz-sz,len=Math.hypot(dx,dyy,dz);
          if(len<4||len>32)continue;
          const x=dx/len,y=dyy/len,z=dz/len;
          const hit=g.rockets.cast(__V(sx,eye,sz),__V(x,y,z),70);
          // Require the exact cell we aimed at and a visible line trace from
          // the standing eye. Narrower chunks can otherwise put a shared seam,
          // trim or glass pane in front after the 3 cm eye settling.
          if(hit&&hit.stage===s&&hit.cell===c&&!hit.part?.glass&&
             g.space.trace(sx,eye,sz,x,y,z,80)){
            window.__shotCell=hit.cell;
            return {stand:[sx,fl,sz],eye,dir:[x,y,z],dist:hit.distance,glass:!!hit.part?.glass,
              target:[tx,ty,tz],yaw:Math.atan2(-x,-z),pitch:Math.atan2(y,Math.hypot(x,z)),
              cellWalls:hit.cell.walls.length};
          }
        }
      }
    }
    return null;
  };
  window.__traceAhead=(cell,stage)=>{
    const g=game,d=g.player;
    const dx=-Math.sin(d.yaw),dz=-Math.cos(d.yaw),dy=Math.tan(d.pitch);
    const eye=d.eye+g.space.floor(d.x,d.z);
    const t=g.space.trace(d.x,eye,d.z,dx,dy,dz,80);
    return t?{dist:t.distance,debris:g.debris.colliders.has(t.box),
      own:!!((stage&&stage.barriers.includes(t.box))||
        (cell&&cell.walls&&cell.walls.includes(t.box)))}:null;
  };
});
await freezeHorde();

const pause = async()=>{
  if(await p.evaluate(()=>game.state==='playing'))await p.keyboard.press('KeyP');
  await until(()=>game.state!=='playing'&&!document.pointerLockElement);
};
const restart = async()=>{
  await pause();
  await p.click('#rf-retry');
  await playing();
  await freezeHorde();
  assert.ok(await p.evaluate(()=>
    game.health===100&&game.kills===0&&game.horde.wave===1&&
    game.gear.slot===0&&game.rockets.projectiles.length===0&&
    game.rockets.stages.every(s=>!s.broken&&!s.progress&&!s.collapse&&s.glass.size===0&&
      s.barriers.every(b=>b.enabled)&&s.cells.every(c=>c.state===0))&&
    game.debris.large.length===0&&game.debris.active===0&&game.debris.released===0&&game.debris.contacts===0&&
    game.debris.sleeping.length===0&&game.debris.byBody.size===0&&
    game.debris.caps.active===96&&game.debris.caps.maxBodies===128&&game.debris.world?.maxBodies===128&&
    game.player.x===0&&game.player.z===-77),'restart restores every group, debris and the player');
};
const selectLauncher = async()=>{
  await p.keyboard.down('Tab');
  await p.keyboard.press('Digit5');
  await p.keyboard.up('Tab');
  await until(()=>game.gear.slot===4&&!game.gear.change);
};
const stageNames = await p.evaluate(()=>game.rockets.stages.map(s=>s.set.name));
assert.deepEqual(stageNames,['main','west','west-annex','east','east-annex','grandstand','canteen','dorm','gallery-a','dorm-2','gallery-b','dorm-3','east-hall','east-court','classrooms']);

if(process.argv.includes('--collapse')){
  // Remove the main stage's ground anchors in one frame so this test exercises
  // the full supported level rather than waiting for hundreds of manual hits.
  const setup=await p.evaluate(()=>{
    const g=game,s=g.rockets.stages[0],T=RimeGPU.THREE;
    g.player.x=0;g.player.z=-61;g.player.yaw=Math.PI;g.player.pitch=.22;
    const base=[...s.anchors].filter(c=>!c.state);
    for(const c of base){
      c.state=2;s.broken++;
      for(const b of c.walls)g.space.set(b,false);
    }
    s.move(base,new T.Matrix4().makeTranslation(0,-500,0));
    s.flush();
    const supported=s.connected().size, target=s.cells.find(c=>!c.state);
    s.impact(target.p,Rime.V(0,0,1),target,1.8);
    return {cells:s.cells.length,anchors:base.length,supported,collapse:s.collapse,pending:s.pending.length};
  });
  assert.ok(setup.anchors>0&&setup.pending>0);
  assert.equal(setup.supported,0);
  assert.equal(setup.collapse,true);
  await until(()=>game.intro.routeMode==='reroute' && game.debris.simpleActive>0,20000);
  await until(()=>game.rockets.stages[0].pending.length===0&&game.debris.simpleActive===0&&game.debris.active===0,90000);
  const final=await p.evaluate(()=>{
    const g=game,s=g.rockets.stages[0],d=g.debris;
    return {broken:s.broken,pending:s.frontier.remaining,gpu:d.peak,simple:d.simplePeak,
      landed:d.stats.simplifiedLanded,others:g.rockets.stages.slice(1).map(stage=>stage.broken)};
  });
  assert.equal(final.broken,setup.cells);
  assert.equal(final.pending,0);
  assert.ok(final.gpu>0&&final.gpu<=96&&final.simple>0&&final.simple<=512&&final.landed>0);
  assert.ok(final.others.every(count=>count===0));
  await restart();
  assert.ok(await p.evaluate(()=>!game.debris.simpleActive&&game.intro.events.length===0&&game.rockets.stages[0].frontier.total===0));
  assert.deepEqual(errors,[]);
  console.log('PASS full main-building collapse, helicopter reroute and reset',JSON.stringify({setup,final}));
  await browser.close();
  process.exit(0);
}

const stageResults=[];
for(let i=0;i<stageNames.length&&!process.argv.includes('--stress-only');i++){
  if(i>0)await restart(); else { await pause(); await p.click('#rf-retry'); await playing(); await freezeHorde(); }
  const shot=await p.evaluate(idx=>__findShot(idx),i);
  assert.ok(shot,`${stageNames[i]}: found a bazooka line of fire`);
  await selectLauncher();
  await p.evaluate(s=>{
    const pl=game.player;
    pl.x=s.stand[0];pl.z=s.stand[2];pl.yaw=s.yaw;pl.pitch=s.pitch;pl.speed=0;pl.keys.clear();
  },shot);
  await p.waitForTimeout(140);
  const pre=await p.evaluate(idx=>{
    const g=game,c=window.__shotCell,aim=g.rockets.aim(),hit=g.rockets.cast(aim.point,aim.dir,70);
    const trace=__traceAhead(c,g.rockets.stages[idx]);
    return {trace:trace&&{dist:trace.dist,debris:trace.debris},traceOwn:!!trace?.own,
      aimStage:hit&&hit.stage===g.rockets.stages[idx],aimCell:hit&&hit.cell===c,
      cells:g.rockets.stages[idx].cells.length};
  },i);
  assert.equal(pre.aimStage,true,`${stageNames[i]}: cast still resolves to the stage after teleport`);
  assert.equal(pre.aimCell,true,`${stageNames[i]}: cast still hits the chosen cell after teleport`);
  await p.mouse.down();await p.mouse.up();
  await p.waitForFunction(idx=>game.rockets.stages[idx].broken>0,i,{timeout:15000});
  const settleStart=Date.now();
  await p.waitForFunction(()=>game.debris.active===0,undefined,{timeout:26000});
  const settleMs=Date.now()-settleStart;
  const mid=await p.evaluate(idx=>{
    const g=game,s=g.rockets.stages[idx],c=window.__shotCell;
    return {progress:+s.progress.toFixed(1),broken:s.broken,cells:s.cells.length,collapse:s.collapse,
      released:g.debris.released,peak:g.debris.peak,contacts:g.debris.contacts,active:g.debris.active,
      large:g.debris.large.length,asleep:g.debris.large.filter(e=>e.asleep).length,
      cap:g.debris.caps.active,maxBodies:g.debris.world?.maxBodies??0,maxWrecks:g.debris.caps.maxWrecks,
      slices:s.windowSlices.length,retired:g.debris.retired,
      cellState:c.state,cellWalls:c.walls.length,cellWallsEnabled:c.walls.filter(b=>b.enabled).length,
      traceAfter:__traceAhead(),
      others:g.rockets.stages.map((x,j)=>j===idx?null:{broken:x.broken,progress:x.progress}).filter(Boolean)};
  },i);
  const row={stage:stageNames[i],distance:+shot.dist.toFixed(1),glassPart:shot.glass,cells:pre.cells,
    traceBefore:pre.trace===null?null:+pre.trace.dist.toFixed(2),
    traceAfter:mid.traceAfter===null?null:+mid.traceAfter.dist.toFixed(2),
    traceRubble:!!mid.traceAfter?.debris,traceOwn:pre.traceOwn,
    progress:mid.progress,broken:mid.broken,released:mid.released,peak:mid.peak,
    contacts:mid.contacts,asleep:mid.asleep,large:mid.large,slices:mid.slices,retired:mid.retired,
    settleMs,wallsDisabled:`${mid.cellWallsEnabled}/${mid.cellWalls}`};
  console.log('STAGE',JSON.stringify(row));
  assert.ok(mid.progress>=1&&mid.broken>0&&mid.broken<mid.cells,'local gap, not the whole group');
  assert.ok(mid.released>0&&mid.peak>0,'pieces entered rigid body world');
  assert.ok(mid.peak<=mid.cap,'active rigid bodies stay within the configured cap');
  assert.equal(mid.maxBodies,128,'three-avbd world uses the budgeted GPU slot count');
  assert.ok(mid.large<=mid.maxWrecks,'tracked wrecks stay within the sleep-recycle table');
  assert.ok(mid.slices<=4,'only a few window-bearing wall slices stay clustered');
  assert.ok(mid.contacts>0,'rigid body world reported ground/piece contacts');
  assert.ok(mid.asleep>=1&&mid.active===0,'active bodies settled to sleep');
  assert.equal(mid.cellState,2);
  assert.equal(mid.cellWallsEnabled,0,'broken cell release its walking collision');
  const opened=mid.traceAfter===null||mid.traceAfter.dist>pre.trace.dist+.05;
  const rubble=!!mid.traceAfter&&mid.traceAfter.debris;
  // When the pre-shot walking trace hits the target stage's own broad footprint
  // barrier, breaking the cell must open the gap or leave rubble in it. A
  // gallery-column shot from the rear radial side can start behind a
  // neighbouring dorm-arm barrier; there the explicit cell-wall release check
  // above (cellWallsEnabled===0) covers passability instead.
  if(pre.traceOwn)assert.ok(pre.trace!==null&&(opened||rubble),
    'trace through the broken section reaches further, or stops on fallen rubble that now blocks it');
  assert.ok(mid.others.every(o=>!o.broken&&!o.progress),'other groups stay intact');
  stageResults.push(row);
}
await restart();
console.log('SCENERY_RESULT',JSON.stringify({warmSeconds,stages:stageResults}));

// Continuous multi-point destruction across twelve of the fifteen groups for frame pacing.
await pause(); await p.click('#rf-retry'); await playing(); await freezeHorde();
await selectLauncher();
const env=await p.evaluate(async()=>{
  const r=game.renderer,ad=await navigator.gpu.requestAdapter();
  const info=ad&&ad.info;
  return {backend:r.backend&&r.backend.isWebGPUBackend?'WebGPU':r.backend&&r.backend.isWebGLBackend?'WebGL2':'unknown',
    adapter:info?{vendor:info.vendor,architecture:info.architecture,device:info.device,description:info.description}:null,
    limits:RimeGPU.limits,viewport:[innerWidth,innerHeight],canvas:[r.domElement.width,r.domElement.height],
    dpr:devicePixelRatio,hardwareConcurrency:navigator.hardwareConcurrency,ua:navigator.userAgent};
});
assert.equal(env.backend,'WebGPU');

// Resolve synthetic test viewpoints before the timing window. Exhaustive
// ray searches in the browser are fixture setup, not gameplay frame work.
const shotOrder=[0,6,7,9,11,8,10,3,5,1,4,14];
const shots=await p.evaluate(order=>{
  const prior=new Map();
  return order.map(index=>{
    const used=prior.get(index)||[];
    const shot=__findShot(index,used);
    if(shot){used.push(shot.target);prior.set(index,used);}
    return shot;
  });
},shotOrder);
assert.ok(shots.filter(Boolean).length>=8,'enough precomputed shot positions');
await p.waitForTimeout(300);

await p.evaluate(()=>{
  const g=game,P=window.__perf={iv:[],peak:0,largePeak:0,last:undefined,stop:false};
  function tick(ts){
    if(P.last!==undefined)P.iv.push(ts-P.last);
    P.last=ts;
    P.peak=Math.max(P.peak,g.debris.active);
    P.largePeak=Math.max(P.largePeak,g.debris.large.length);
    if(!P.stop)requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
});

let shotsFired=0;
for(const shot of shots){
  if(!shot)continue;
  await p.evaluate(s=>{
    const pl=game.player;
    pl.x=s.stand[0];pl.z=s.stand[2];pl.yaw=s.yaw;pl.pitch=s.pitch;pl.speed=0;pl.keys.clear();
  },shot);
  await p.waitForTimeout(140);
  await p.mouse.down();await p.mouse.up();
  shotsFired++;
  // First wait for the buffered trigger to actually consume the loaded round,
  // then for the launcher to finish reloading and the rocket to land.
  await p.waitForFunction(()=>game.gear.rounds===0||game.gear.reload>0,undefined,{timeout:4000});
  await p.waitForFunction(()=>game.gear.rounds===1&&!game.gear.reload&&game.rockets.projectiles.length===0,undefined,{timeout:9000});
}
await p.waitForFunction(()=>game.rockets.stages.every(s=>!s.pending.length)&&game.debris.active===0,undefined,{timeout:40000});
await p.waitForTimeout(1200);
const perf=await p.evaluate(()=>{
  const g=game,P=window.__perf;P.stop=true;
  const a=P.iv.slice().sort((x,y)=>x-y),n=a.length,sum=a.reduce((x,y)=>x+y,0);
  const stages=g.rockets.stages.map(s=>({name:s.set.name,progress:+s.progress.toFixed(1),broken:s.broken,cells:s.cells.length,collapse:s.collapse,slices:s.windowSlices.length}));
  return {samples:n,duration:+(sum/1000).toFixed(1),fps:+(n*1000/sum).toFixed(1),
    median:+a[n>>1].toFixed(1),p95:+a[Math.floor(n*.95)].toFixed(1),max:+a[n-1].toFixed(1),
    over50:a.filter(x=>x>50).length,over100:a.filter(x=>x>100).length,
    peakActive:P.peak,peakLarge:P.largePeak,resting:g.debris.large.filter(e=>e.asleep).length,
    large:g.debris.large.length,active:g.debris.active,released:g.debris.released,contacts:g.debris.contacts,
    caps:g.debris.caps,retired:g.debris.retired,maxBodies:g.debris.world?.maxBodies??0,sleeping:g.debris.sleeping.length,
    broken:stages.reduce((s,x)=>s+x.broken,0),collapsed:stages.filter(s=>s.collapse).map(s=>s.name),stages,
    programs:g.renderer.info.memory.programs,textures:g.renderer.info.memory.textures};
});
const report={browser:browser.version(),browserName:edge?'Edge':'Chrome',executablePath,warmSeconds,shotsFired,...env,...perf};
console.log('PERF_RESULT',JSON.stringify(report));
assert.ok(shotsFired>=8,'fired real bazooka shots at multiple points');
assert.ok(perf.broken>0&&perf.stages.filter(s=>s.broken>0).length>=4,'multiple groups damaged in one run');
assert.ok(perf.samples>200&&perf.peakActive>0&&perf.resting>=1);
assert.ok(perf.peakActive<=perf.caps.active,'active rigid body peak respects the cap');
assert.equal(perf.maxBodies,perf.caps.maxBodies,'GPU world was created with the budgeted slot cap');
assert.ok(perf.large<=perf.caps.maxWrecks,'visual wreck table is recycled within MAX_WRECKS');
assert.ok(perf.stages.every(s=>s.slices<=4),'at most four window slices per group');
await pause();
await p.click('#rf-pause .home');
await p.waitForSelector('#modes');
assert.deepEqual(errors,[]);
console.log('PASS fifteen scenery groups, settle/restart, continuous destruction timing, back to menu');
await browser.close();