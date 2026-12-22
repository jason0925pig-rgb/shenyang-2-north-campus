// Browser acceptance: each of the eight survival items driven by real keyboard
// and mouse input, checking its own hit feedback on the real campus scene.
// Node-only regression mode: `node tests/equipment.mjs --unit` (no browser,
// dependencies, network or generated index.html required).
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

if (process.argv.includes('--unit')) {
  class V3 {
    constructor(x=0,y=0,z=0){this.x=x;this.y=y;this.z=z;}
    set(x,y,z){this.x=x;this.y=y;this.z=z;return this;}
    copy(v){this.x=v.x;this.y=v.y;this.z=v.z;return this;}
    clone(){return new V3(this.x,this.y,this.z);}
    add(v){this.x+=v.x;this.y+=v.y;this.z+=v.z;return this;}
    sub(v){this.x-=v.x;this.y-=v.y;this.z-=v.z;return this;}
    negate(){this.x=-this.x;this.y=-this.y;this.z=-this.z;return this;}
    addScaledVector(v,s){this.x+=v.x*s;this.y+=v.y*s;this.z+=v.z*s;return this;}
    multiplyScalar(s){this.x*=s;this.y*=s;this.z*=s;return this;}
    lengthSq(){return this.x*this.x+this.y*this.y+this.z*this.z;}
    length(){return Math.sqrt(this.lengthSq());}
    normalize(){const l=this.length()||1;return this.multiplyScalar(1/l);}
    dot(v){return this.x*v.x+this.y*v.y+this.z*v.z;}
    distanceToSquared(v){const x=this.x-v.x,y=this.y-v.y,z=this.z-v.z;return x*x+y*y+z*z;}
    crossVectors(a,b){const x=a.y*b.z-a.z*b.y,y=a.z*b.x-a.x*b.z,z=a.x*b.y-a.y*b.x;this.x=x;this.y=y;this.z=z;return this;}
    applyMatrix4(m){
      const e=m.elements||m,x=this.x,y=this.y,z=this.z;
      const w=1/(e[3]*x+e[7]*y+e[11]*z+e[15]);
      this.x=(e[0]*x+e[4]*y+e[8]*z+e[12])*w;
      this.y=(e[1]*x+e[5]*y+e[9]*z+e[13])*w;
      this.z=(e[2]*x+e[6]*y+e[10]*z+e[14])*w;
      return this;
    }
  }
  const calls={laserStart:0,laserStop:0,shoots:0,casts:0};
  let rand=17;
  const canvasCtx=()=>({clearRect(){},fillRect(){},fillText(){},strokeRect(){},beginPath(){},moveTo(){},lineTo(){},closePath(){},fill(){},stroke(){},
    createRadialGradient:()=>({addColorStop(){}})});
  const R={
    V:(x=0,y=0,z=0)=>new V3(x,y,z), TAU:Math.PI*2,
    clamp:(v,a=0,b=1)=>Math.min(b,Math.max(a,v)),
    smooth:t=>t*t*(3-2*t),
    damp:(a,b,lambda,dt)=>b+(a-b)*Math.exp(-lambda*dt),
    random:(seed=7)=>{let s=seed>>>0;return()=>((s=(s*1664525+1013904223)>>>0)/4294967296);},
    canvasMap:(w,h,draw)=>{draw(canvasCtx(),w,h);return {w,h};},
    label:(root,w,h,pos,rot,map)=>({material:{opacity:1},position:new V3(),rotation:new V3()}),
    group:parent=>({parent,children:[],position:new V3(),rotation:new V3(),visible:true,add(o){this.children.push(o);}}),
    surfaces:{},
  };
  // A deliberately old Model shim: no R.lerp anywhere in the runtime.
  class FakeModel {
    constructor(parent){this.parent=parent;}
    box(){} rod(){} ring(){} oval(){} tube(){} form(){} add(){} finish(){}
  }
  R.Model=FakeModel;
  const TStub={CylinderGeometry:class{},IcosahedronGeometry:class{}};
  const sandbox={window:{Rime:R},Rime:R,RimeGPU:{THREE:TStub},THREE:TStub,console,Math};
  const load=name=>runInNewContext(readFileSync(new URL('../src/rime/'+name,import.meta.url),'utf8'),sandbox,{filename:name});
  load('tools.js');load('audio.js');load('gear.js');load('ordnance.js');

  assert.equal(typeof R.lerp,'function','tools.js supplies the missing R.lerp for old model imports');
  assert.equal(R.lerp(2,10,.25),4);
  for(const key of ['laser','charge','ball']){
    assert.equal(typeof R[key]?.build,'function',key+' spec exists');
    R[key].build(R.group(null),{}); // also catches stale Model helper names
  }
  for(const fn of ['laserStart','laserStop','chargeThrow','chargeLand','chargeTick','chargeBlast','ballThrow','ballImpact'])
    assert.equal(typeof R.Sound.prototype[fn],'function','audio.'+fn+' exists');
  assert.ok(R.Sound.prototype.pause.toString().includes('laserStop'),'pause stops the cutter loop');

  const mesh=()=>({visible:false,position:new V3(),
    quaternion:{setFromUnitVectors(){}},scale:{x:1,y:1,z:1,set(x,y,z){this.x=x;this.y=y;this.z=z;},setScalar(s){this.x=this.y=this.z=s;}}});
  const ord=Object.create(R.Ordnance.prototype);
  ord.beam=mesh();ord.beamHalo=mesh();ord.flash={position:new V3(),intensity:0,_laser:false};
  ord.sparks=Array.from({length:56},()=>({visible:false,position:new V3(),scale:{setScalar(){}},rotation:0,
    material:{color:{set(){}},opacity:1,rotation:0}}));
  ord.sparkCursor=0;ord.cloud=[];ord.stages=[];ord.decals=[];ord.projectiles=[];
  ord.laserOn=false;ord.laserSpark=0;ord.laserCache=null;
  ord.syncMarks=()=>{};ord.hitCreature=()=>null;
  ord.cast=(origin,dir,max)=>{calls.casts++;return {distance:6,point:origin.clone().addScaledVector(dir,6),normal:R.V(0,0,1),stage:null};};
  ord.aim=()=>({point:R.V(0,1.65,0),dir:R.V(0,0,-1)});
  const game={elapsed:0,kick:0,hit:0,
    player:{x:0,z:0,yaw:0,pitch:0,eye:1.65,slide:0,sprinting:false},
    space:{floor:()=>0},scene:{add(){},remove(){}},
    sound:{laserStart(){calls.laserStart++;},laserStop(){calls.laserStop++;},gear(){},voice(){},fracture(){},land(){},
      drawBow(){},loose(){},swing(){},impact(){},report(){},toolWindup(){},chargeThrow(){},chargeLand(){},chargeTick(){},
      chargeBlast(){},ballThrow(){},ballImpact(){}}};
  game.rockets=ord;ord.game=game;
  const root={visible:true,updateWorldMatrix(){},matrixWorld:{elements:[1,0,0,0,0,1,0,0,0,0,1,0,0,-.13,-.5,1]}};
  const gear=Object.create(R.Gear.prototype);
  Object.assign(gear,{game,items:[{spec:R.laser,root,rounds:0},{spec:R.charge,root:{visible:false},rounds:0}],pose:[],tmp:[]});
  game.gear=gear;
  game.shoot=spec=>{calls.shoots++;ord.fire(spec.tool);};
  gear.reset();
  gear.press();
  assert.equal(ord.laserOn,true,'holding the real trigger starts the beam immediately');
  assert.equal(calls.laserStart,1,'one sustained sound loop starts');
  let framesOn=0;
  for(let i=0;i<60;i++){
    game.elapsed+=1/60;
    gear.update(1/60);ord.update(1/60);
    if(ord.beam.visible&&ord.beamHalo.visible&&ord.beam.scale.y>5){framesOn++;}
  }
  assert.equal(framesOn,60,'beam refreshes continuously on every rendered frame');
  assert.ok(calls.shoots>=6&&calls.shoots<=8,'damage stays on the ~147 ms throttle, not per frame: '+calls.shoots);
  assert.ok(calls.casts>=calls.shoots&&calls.casts<=40,'cutter geometry casts are reused/cached, not scanned every frame: '+calls.casts);
  const beforeX=ord.beam.position.x;
  root.matrixWorld.elements[12]+=.2;
  ord.updateLaser(0);
  assert.ok(Math.abs(ord.beam.position.x-beforeX)>.04,'beam origin follows the held emitter pose');
  assert.ok(ord.sparks.some(s=>s.visible),'contact sparks are emitted from the pooled sprites');

  gear.lift();
  assert.equal(ord.beam.visible,false,'release hides the beam synchronously');
  assert.equal(ord.beamHalo.visible,false);
  assert.equal(ord.laserOn,false);
  assert.equal(ord.flash.intensity,0,'emitter light stops with the trigger');
  assert.equal(calls.laserStop,1,'loop gets one stop call');
  for(let i=0;i<60;i++){game.elapsed+=1/60;gear.update(1/60);ord.update(1/60);}
  assert.equal(ord.beam.visible,false,'held-off beam never flickers back on');
  assert.equal(ord.sparks.filter(s=>s.visible).length,0,'spark afterglow is short and pooled');

  gear.reset();gear.press();assert.equal(ord.laserOn,true);
  gear.release(); // pause/blur path in main.js
  assert.equal(ord.beam.visible,false,'release() on pause/blur hides beam');
  assert.equal(ord.laserOn,false);
  gear.reset();gear.press();assert.equal(ord.laserOn,true);
  gear.select(1); // switching calls release before the swap
  assert.equal(ord.beam.visible,false,'switching tools hides beam immediately');
  assert.equal(ord.laserOn,false);
  console.log('PASS unit: R.lerp fallback/tool builds, continuous laser visuals, throttled damage, immediate stop, pooled sparks');
  process.exit(0);
}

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
const restart = async()=>{
  if(await p.evaluate(()=>game.state==='playing'))await p.keyboard.press('KeyP');
  await until(()=>game.state!=='playing'&&!document.pointerLockElement);
  await p.click('#rf-retry');
  await playing();
  await freezeHorde();
  assert.ok(await p.evaluate(()=>game.health===100&&game.gear.slot===0&&
    game.rockets.stages.every(s=>!s.broken&&!s.progress&&!s.glass.size)&&
    game.rockets.decals.length===0&&game.rockets.projectiles.length===0&&
    game.debris.large.length===0&&game.debris.active===0));
};
const pick = async digit=>{
  await p.keyboard.press('Digit'+digit);
  await p.waitForFunction(n=>game.gear.slot===n-1&&!game.gear.change,digit,{timeout:8000});
  assert.equal(await p.evaluate(()=>game.gear.spec.name),await p.evaluate(n=>game.gear.items[n-1].spec.name,digit));
};
const teleport = async shot=>{
  await p.evaluate(s=>{
    const pl=game.player;
    pl.x=s.stand[0];pl.z=s.stand[2];pl.yaw=s.yaw;pl.pitch=s.pitch;pl.speed=0;pl.keys.clear();
  },shot);
  await p.waitForTimeout(140);
};

await p.goto(process.env.GAME_URL||new URL('../index.html',import.meta.url).href);
await p.evaluate(()=>{
  Rime.Session=class extends Rime.Session {
    constructor(...args){super(...args);window.game=this;}
  };
});
await p.click('#expedition');
await p.click('#rf-startSkip', { timeout: 90000 });
await playing();
await freezeHorde();

await p.evaluate(()=>{
  const T=RimeGPU.THREE;
  window.__V=(x,y,z)=>new T.Vector3(x,y,z);
  window.__findShot=(idx,maxDist=32,minHit=0)=>{
    const g=game,s=g.rockets.stages[idx],c0=s.center;
    const cells=s.cells.filter(c=>c.state===0).sort((a,b)=>Math.abs(a.p.y-6)-Math.abs(b.p.y-6));
    for(const c of cells){
      const ox=c.p.x-c0.x,oz=c.p.z-c0.z,L=Math.hypot(ox,oz);
      if(L<1)continue;
      for(const d of [6,9,12,16,20]){
        if(d>maxDist)continue;
        for(const dy of [0,.9,-.9,2.2]){
          const sx=c.p.x+ox/L*d,sz=c.p.z+oz/L*d;
          const fl=g.space.floor(sx,sz);
          if(!Number.isFinite(fl)||Math.abs(fl)>1.4||!g.space.clear(sx,sz,.46,1.8))continue;
          const eye=fl+1.62,tx=c.p.x,ty=c.p.y+dy,tz=c.p.z;
          const dx=tx-sx,dyy=ty-eye,dz=tz-sz,len=Math.hypot(dx,dyy,dz);
          if(len<3||len>maxDist)continue;
          const x=dx/len,y=dyy/len,z=dz/len;
          const hit=g.rockets.cast(__V(sx,eye,sz),__V(x,y,z),70);
          if(hit&&hit.stage===s&&hit.cell&&hit.cell.state===0&&!hit.part?.glass&&hit.distance>=minHit){
            window.__shotCell=hit.cell;
            return {stand:[sx,fl,sz],dir:[x,y,z],dist:hit.distance,stage:idx,
              target:[tx,ty,tz],yaw:Math.atan2(-x,-z),pitch:Math.atan2(y,Math.hypot(x,z))};
          }
        }
      }
    }
    return null;
  };
  // Like __findShot, but starts at >=12 m on a solid wall patch with no glass
  // within 1.4 m: head bob while sprinting must not drift the crosshair onto a
  // pane whose shattering would change the ray's post-shot collision point.
  window.__findRunShot=idx=>{
    const g=game,s=g.rockets.stages[idx],c0=s.center;
    const glass=[];
    for(const [,parts] of s.parts)for(const part of parts)if(part.glass&&part.p)glass.push(part.p);
    const cells=s.cells.filter(c=>c.state===0).sort((a,b)=>Math.abs(a.p.y-6)-Math.abs(b.p.y-6));
    for(const c of cells){
      if(glass.some(p=>p.distanceTo(c.p)<3.2))continue;
      const ox=c.p.x-c0.x,oz=c.p.z-c0.z,L=Math.hypot(ox,oz);
      if(L<1)continue;
      for(const d of [12,16,20]){
        for(const dy of [0,.9,-.9,2.2]){
          const sx=c.p.x+ox/L*d,sz=c.p.z+oz/L*d,fl=g.space.floor(sx,sz);
          if(!Number.isFinite(fl)||Math.abs(fl)>1.4||!g.space.clear(sx,sz,.46,1.8))continue;
          const eye=fl+1.62,tx=c.p.x,ty=c.p.y+dy,tz=c.p.z;
          const dx=tx-sx,dyy=ty-eye,dz=tz-sz,len=Math.hypot(dx,dyy,dz);
          if(len<12||len>32)continue;
          const x=dx/len,y=dyy/len,z=dz/len;
          const hit=g.rockets.cast(__V(sx,eye,sz),__V(x,y,z),70);
          if(hit&&hit.stage===s&&hit.cell&&hit.cell.state===0&&!hit.part?.glass&&hit.distance>=12&&
            hit.part&&!hit.part.glass&&!glass.some(p=>p.distanceTo(hit.point)<4)){
            window.__shotCell=hit.cell;
            return {stand:[sx,fl,sz],dir:[x,y,z],dist:hit.distance,stage:idx,
              target:[tx,ty,tz],yaw:Math.atan2(-x,-z),pitch:Math.atan2(y,Math.hypot(x,z))};
          }
        }
      }
    }
    return null;
  };
  window.__findHammerShot=idx=>{
    const g=game,s=g.rockets.stages[idx],c0=s.center;
    for(const c of s.cells){
      if(c.state)continue;
      const ox=c.p.x-c0.x,oz=c.p.z-c0.z,L=Math.hypot(ox,oz);
      if(L<1)continue;
      for(const d of [1.5,1.9,2.3]){
        const sx=c.p.x+ox/L*d,sz=c.p.z+oz/L*d,fl=g.space.floor(sx,sz);
        if(!Number.isFinite(fl)||Math.abs(fl)>1.2||!g.space.clear(sx,sz,.46,1.8))continue;
        const eye=fl+1.62;
        for(const ty of [eye,Math.min(c.bounds.max.y-.2,eye+1.2),Math.max(c.bounds.min.y+.5,eye-.8)]){
          const dx=c.p.x-sx,dy=ty-eye,dz=c.p.z-sz,len=Math.hypot(dx,dy,dz);
          if(len>2.45||len<1)continue;
          const x=dx/len,y=dy/len,z=dz/len;
          const hit=g.rockets.cast(__V(sx,eye,sz),__V(x,y,z),3);
          if(hit&&hit.stage===s&&hit.cell&&hit.cell.state===0&&hit.distance<=2.5){
            window.__shotCell=hit.cell;
            return {stand:[sx,fl,sz],dir:[x,y,z],dist:hit.distance,stage:idx,
              yaw:Math.atan2(-x,-z),pitch:Math.atan2(y,Math.hypot(x,z))};
          }
        }
      }
    }
    return null;
  };
  window.__findGlassShot=(maxDist=17)=>{
    const g=game;
    for(let si=0;si<g.rockets.stages.length;si++){
      const s=g.rockets.stages[si],c0=s.center;
      for(const [,parts] of s.parts)for(const part of parts){
        if(!part.glass||part.cell.state!==0||s.glass.has(part))continue;
        const ox=part.p.x-c0.x,oz=part.p.z-c0.z,L=Math.hypot(ox,oz);
        if(L<1)continue;
        for(const d of [5,8,11,14]){
          if(d>maxDist)continue;
          const sx=part.p.x+ox/L*d,sz=part.p.z+oz/L*d,fl=g.space.floor(sx,sz);
          if(!Number.isFinite(fl)||Math.abs(fl)>1.4||!g.space.clear(sx,sz,.46,1.8))continue;
          const eye=fl+1.62,dx=part.p.x-sx,dy=part.p.y-eye,dz=part.p.z-sz,len=Math.hypot(dx,dy,dz);
          if(len<2.5||len>maxDist)continue;
          const x=dx/len,y=dy/len,z=dz/len;
          const hit=g.rockets.cast(__V(sx,eye,sz),__V(x,y,z),70);
          if(hit&&hit.stage===s&&hit.part&&hit.part.glass&&hit.cell.state===0){
            window.__glassPart=hit.part;window.__glassStage=s;
            return {stand:[sx,fl,sz],dist:hit.distance,stage:si,yaw:Math.atan2(-x,-z),pitch:Math.atan2(y,Math.hypot(x,z))};
          }
        }
      }
    }
    return null;
  };
window.__findNearWallShot=()=>{
    const g=game,T=RimeGPU.THREE;
    for(let si=0;si<g.rockets.stages.length;si++){
      const base=__findShot(si);
      if(!base)continue;
      const fl=base.stand[1],eye=new T.Vector3(base.stand[0],fl+1.62,base.stand[2]);
      const dir=new T.Vector3(...base.dir).normalize();
      const hit=g.rockets.cast(eye,dir,30);
      if(!hit)continue;
      let hx=hit.point.x-base.stand[0],hz=hit.point.z-base.stand[2],hl=Math.hypot(hx,hz);
      if(hl<.5)continue;
      hx/=hl;hz/=hl;
      for(const gap of [.43,.5,.58,.68]){
        const d=Math.max(0,hl-gap),sx=base.stand[0]+hx*d,sz=base.stand[2]+hz*d,f2=g.space.floor(sx,sz);
        if(!Number.isFinite(f2)||Math.abs(f2-fl)>.25||!g.space.clear(sx,sz,.34,1.8))continue;
        const e2=new T.Vector3(sx,f2+1.62,sz),h2=g.rockets.cast(e2,dir,30);
        if(h2)return {...base,stand:[sx,f2,sz],dist:h2.distance,wallGap:gap};
      }
    }
    return null;
  };
  window.__installShotProbe=()=>{
    const g=game,orig=g.shoot;
    window.__origShoot=orig;window.__shotProbe=null;
    g.shoot=function(spec,charge){
      const r=orig.call(this,spec,charge),s=this.lastShot;
      if(!s)return r;
      const T=RimeGPU.THREE,gs=this.gear,root=gs.items[gs.slot].root;
      root.updateMatrixWorld(true);
      const vc=new T.Vector3(...gs.spec.muzzle).applyMatrix4(root.matrixWorld);
      const aspect=this.camera.aspect||16/9,tanV=Math.tan(55*Math.PI/360);
      const ndcV={x:vc.x/(-vc.z)/(tanV*aspect),y:vc.y/(-vc.z)/tanV};
      const cam=new T.PerspectiveCamera(55,aspect,.018,120);
      this.player.camera(cam,this.settings.shake*(1-.82*s.aim),s.viewKick,s.aim);
      cam.position.y+=this.space.floor(this.player.x,this.player.z);cam.updateMatrixWorld(true);
      const e=cam.matrixWorld.elements,right=new T.Vector3(e[0],e[1],e[2]),up=new T.Vector3(e[4],e[5],e[6]),
        back=new T.Vector3(e[8],e[9],e[10]),wp=new T.Vector3(e[12],e[13],e[14]);
      const rel=s.muzzle.clone().sub(wp),depth=-rel.dot(back),tanW=Math.tan(cam.fov*Math.PI/360);
      const ndcW={x:rel.dot(right)/depth/(tanW*aspect),y:rel.dot(up)/depth/tanW};
      const lineEnd=s.point.clone().addScaledVector(s.dir,s.range);
      const center=this.rockets.cast(s.cameraPoint,s.cameraDir,80);
      const toPoint=s.point.clone().sub(s.cameraPoint),pointDist=toPoint.length();
      const block=pointDist>.02&&this.rockets.cast(s.cameraPoint,toPoint.clone().multiplyScalar(1/pointDist),pointDist-.01);
      const pr=this.rockets.projectiles[0];
      window.__shotProbe={
        ready:+gs.ready.toFixed(3),fireAlign:+gs.fireAlign.toFixed(3),aim:+gs.aim.toFixed(3),
        run:+this.player.run.toFixed(3),slide:+this.player.slide.toFixed(3),sprinting:this.player.sprinting,
        clipped:s.clipped,originClear:!block,muzzleEye:+s.muzzle.distanceTo(s.cameraPoint).toFixed(3),
        pointEye:+pointDist.toFixed(3),ndcErr:+Math.hypot(ndcV.x-ndcW.x,ndcV.y-ndcW.y).toFixed(5),
        axisErr:+Math.acos(Math.max(-1,Math.min(1,s.axis.dot(s.dir)))).toFixed(4),
        range:+s.range.toFixed(3),hitDist:s.hit?+s.hit.distance.toFixed(3):null,distance:+s.distance.toFixed(3),
        targetErr:center?+s.target.distanceTo(center.point).toFixed(4):0,
        endErr:center?+lineEnd.distanceTo(center.point).toFixed(4):0,
        hitPoint:s.hit&&s.hit.point?s.hit.point.toArray():null,decals:this.rockets.decals.length,
        tracer:!!(this.tracers&&this.tracers.some(t=>t.mesh.visible)),
        clouds:this.rockets.cloud.filter(c=>c.visible).length,
        projectile:pr?{pos:pr.mesh.position.toArray(),muzzle:pr.muzzle.toArray(),
          eye:[this.player.x,this.player.eye+this.space.floor(this.player.x,this.player.z),this.player.z]}:null,
        spec:gs.spec.name
      };
      return r;
    };
  };
  window.__uninstallShotProbe=()=>{if(window.__origShoot){game.shoot=window.__origShoot;window.__origShoot=null;}};
});
const log=(item,data)=>console.log('ITEM',JSON.stringify({item,...data}));

// 1. Wood-handled sledgehammer: melee swing chips a wall cell at arm's length.
await restart();
{
  const shot=await p.evaluate(()=>__findHammerShot(0));
  assert.ok(shot,'hammer has a reachable wall');
  await teleport(shot);
  await p.mouse.down();await p.mouse.up();
  await until(()=>game.rockets.stages[0].progress>=1,5000);
  await until(()=>game.rockets.stages[0].broken>0,6000);
  const r=await p.evaluate(()=>{const g=game,s=g.rockets.stages[0];return {progress:s.progress,broken:s.broken,cells:s.cells.length,released:g.debris.released,attack:g.gear.attack,kick:g.kick};});
  assert.ok(r.progress>=1&&r.broken>=1&&r.broken<r.cells&&r.released>0);
  log('木柄重锤',{target:shot.stage,dist:+shot.dist.toFixed(2),...r});
}

// 2. Recurve bow: draw to full, loose at a spawned walker, one clean hit.
await restart();
{
  await pick(2);
  await p.evaluate(()=>{
    const g=game,pl=g.player,h=g.horde;
    for(const u of h.pool)h.disable(u);
    pl.x=0;pl.z=-77;pl.yaw=0;pl.pitch=-.14;
    h.spawn(0,-80.6,0);
  });
  await p.waitForTimeout(200);
  const hp0=await p.evaluate(()=>game.horde.pool.filter(u=>u.active&&u.hp>0).map(u=>u.hp));
  await p.mouse.down();
  await until(()=>game.gear.charge===1,4000);
  await p.mouse.up();
  await until(()=>game.kills===1,5000);
  const r=await p.evaluate(()=>({charge:game.gear.charge,kills:game.kills,reload:+game.gear.reload.toFixed(2),tension:game.gear.tension}));
  assert.equal(r.charge,0);assert.equal(r.kills,1);assert.equal(hp0.length,1);
  log('反曲弓',{beforeHp:hp0[0],...r});
}

// 3. Pistol: glass shatters on hit; solid wall receives a decal without
//    accumulating collapse points.
await restart();
{
  await pick(3);
  const glass=await p.evaluate(()=>__findGlassShot());
  assert.ok(glass,'pistol has a glass target');
  await teleport(glass);
  await p.mouse.down();await p.mouse.up();
  await p.waitForFunction(i=>game.rockets.stages[i].glass.size>0,glass.stage,{timeout:4000});
  const g1=await p.evaluate(i=>({glass:game.rockets.stages[i].glass.size,progress:game.rockets.stages[i].progress,decals:game.rockets.decals.length}),glass.stage);
  assert.ok(g1.glass>=1&&g1.progress===0);
  await restart();await pick(3);
  const wall=await p.evaluate(()=>__findShot(0));
  assert.ok(wall);
  await teleport(wall);
  await p.mouse.down();await p.mouse.up();
  await until(()=>game.rockets.decals.length>=1,4000);
  const r=await p.evaluate(()=>{const d=game.rockets.decals[0],m=d.mesh.material;
    return {rounds:game.gear.rounds,decals:game.rockets.decals.length,progress:game.rockets.stages[0].progress,broken:game.rockets.stages[0].broken,
      decalPos:d.mesh.position.toArray().map(v=>+v.toFixed(2)),visible:d.mesh.visible,colors:!!m.vertexColors,
      colorVerts:d.mesh.geometry.attributes.color?.count||0,depthTest:m.depthTest,depthWrite:m.depthWrite,
      toneMapped:m.toneMapped,pool:game.rockets.markPool.length,capacity:game.rockets.markCapacity};});
  assert.equal(r.rounds,11);assert.ok(r.decals>=1);assert.equal(r.progress,0);assert.equal(r.broken,0);
  assert.ok(r.visible&&r.colors&&r.colorVerts>20&&r.depthTest&&!r.depthWrite&&!r.toneMapped,'first-round mark has an immediately visible two-tone surface decal');
  assert.ok(r.pool<=192&&r.capacity===192,'decal pool stays capped at 192');
  log('手枪',{glass:{stage:glass.stage,dist:+glass.dist.toFixed(2),shattered:g1.glass},decal:r});
}

// 4. SMG: automatic burst leaves several decals and breaks glass, no collapse points.
await restart();
{
  await pick(4);
  const wall=await p.evaluate(()=>__findShot(0));
  assert.ok(wall);
  await teleport(wall);
  await p.mouse.down();
  await until(()=>game.gear.rounds<=26,3000);
  await p.waitForTimeout(360);
  await p.mouse.up();
  await until(()=>game.rockets.decals.length>=3,4000);
  const r1=await p.evaluate(()=>({rounds:game.gear.rounds,decals:game.rockets.decals.length,progress:game.rockets.stages[0].progress,trigger:game.gear.trigger}));
  assert.ok(r1.rounds<=25&&r1.decals>=3&&r1.progress===0&&!r1.trigger);
  const glass=await p.evaluate(()=>__findGlassShot());
  assert.ok(glass,'smg has a glass target');
  await teleport(glass);
  await p.mouse.down();
  await p.waitForFunction(i=>game.rockets.stages[i].glass.size>0,glass.stage,{timeout:4000}).catch(()=>{});
  await p.mouse.up();
  await p.waitForFunction(i=>game.rockets.stages[i].glass.size>0,glass.stage,{timeout:4000});
  const r2=await p.evaluate(i=>({glass:game.rockets.stages[i].glass.size,progress:game.rockets.stages[i].progress}),glass.stage);
  assert.ok(r2.glass>=1&&r2.progress===0);
  log('冲锋枪',{burst:r1,glass:{stage:glass.stage,shattered:r2.glass}});
}

// 5. Bazooka: normal rocket with smoke trail, wall burst, debris and flash light.
await restart();
{
  await pick(5);
  const shot=await p.evaluate(()=>__findShot(0,32,6));
  assert.ok(shot);
  await teleport(shot);
  await p.evaluate(()=>{window.__flight=null;__installShotProbe();});
  await p.mouse.down();await p.mouse.up();
  await p.waitForFunction(()=>{
    const pr=game.rockets.projectiles[0];
    if(pr&&game.rockets.cloud.some(s=>s.visible)){
      window.__flight={projectiles:game.rockets.projectiles.length,trailPuffs:game.rockets.cloud.filter(s=>s.visible).length,kind:pr.kind};
      return true;
    }
    return false;
  },undefined,{timeout:4000,polling:10});
  const flight=await p.evaluate(()=>window.__flight);
  const launch=await p.evaluate(()=>window.__shotProbe);
  await p.evaluate(()=>__uninstallShotProbe());
  await until(()=>game.rockets.stages[0].broken>0,12000);
  await until(()=>game.rockets.projectiles.length===0,4000);
  await p.waitForTimeout(120);
  const r=await p.evaluate(()=>{const g=game,s=g.rockets.stages[0];const vis=g.rockets.cloud.filter(s=>s.visible).length;return {progress:+s.progress.toFixed(1),broken:s.broken,released:g.debris.released,flash:+g.rockets.flash.intensity.toFixed(1),puffs:vis};});
  assert.equal(flight.kind,'rocket');assert.ok(flight.trailPuffs>=1);
  const eyeDist=launch.projectile?Math.hypot(...launch.projectile.pos.map((v,i)=>v-launch.projectile.eye[i])):0;
  const muzzleDist=launch.projectile?Math.hypot(...launch.projectile.pos.map((v,i)=>v-launch.projectile.muzzle[i])):99;
  assert.ok(launch.muzzleEye>.35&&eyeDist>.35,'rocket spawns at the model muzzle, not at the eye');
  assert.ok(muzzleDist<.01,'rocket launch point matches the shared muzzle solution');
  assert.ok(launch.ndcErr<.02&&launch.axisErr<.06,'launcher muzzle projects cleanly through viewmodel and world cameras');
  assert.ok(launch.clouds>=1,'first launch frame already has muzzle smoke/fire');
  assert.ok(r.progress>=1&&r.broken>=1&&r.released>0&&r.flash>0, 'bazooka impact feedback '+JSON.stringify(r));
  log('巴祖卡',{dist:+shot.dist.toFixed(1),flight,launch:{muzzleEye:launch.muzzleEye,ndcErr:launch.ndcErr,axisErr:launch.axisErr,clouds:launch.clouds},...r});
}

// 5b. Shared firing geometry: ADS, sprinting first shot and near-wall clipping.
await restart();
{
  await pick(3);
  const wall=await p.evaluate(()=>__findShot(0));
  assert.ok(wall);
  await teleport(wall);
  await p.evaluate(()=>__installShotProbe());
  await p.mouse.down({button:'right'});
  await until(()=>game.gear.aim>.95,3000);
  await p.mouse.down();await p.mouse.up();
  await until(()=>window.__shotProbe&&game.gear.rounds===11,1500);
  const ads=await p.evaluate(()=>window.__shotProbe);
  await p.mouse.up({button:'right'});
  await p.evaluate(()=>__uninstallShotProbe());
  assert.ok(ads.aim>.95&&ads.ndcErr<.02&&ads.axisErr<.08,'ADS uses aligned muzzle and shared viewmodel/world FOV');
  assert.ok(ads.targetErr<.02&&ads.endErr<.02&&ads.tracer,'ADS hit point and tracer match crosshair collision');
  log('ADS发射',{aim:ads.aim,ndcErr:ads.ndcErr,axisErr:ads.axisErr,endErr:ads.endErr,tracer:ads.tracer});

  await restart();await pick(3);
  const runWall=await p.evaluate(()=>__findRunShot(0));
  assert.ok(runWall);
  await teleport(runWall);
  await p.keyboard.down('ShiftLeft');await p.keyboard.down('KeyW');
  await p.waitForTimeout(180);
  await p.evaluate(()=>__installShotProbe());
  const t0=Date.now();
  await p.mouse.down();await p.mouse.up();
  await until(()=>window.__shotProbe&&game.gear.rounds===11,1200);
  const runMs=Date.now()-t0;
  const run=await p.evaluate(()=>window.__shotProbe);
  await p.keyboard.up('KeyW');await p.keyboard.up('ShiftLeft');
  await p.evaluate(()=>__uninstallShotProbe());
  assert.ok(runMs<450,'running first shot waited too long for a weapon transition');
  assert.ok(run.sprinting&&run.run>.35,'browser run test must actually be sprinting');
  assert.ok(run.ready>=.84&&run.fireAlign>.9,'running trigger reaches fire-ready pose before collision');
  assert.ok(!run.clipped&&run.ndcErr<.02&&run.axisErr<.08,'running shot uses aligned model muzzle');
  assert.ok(run.targetErr<.02&&run.endErr<.02&&run.tracer,'running shot shares crosshair and collision ray');
  log('跑动首发',{runMs,ready:run.ready,run:run.run,axisErr:run.axisErr,ndcErr:run.ndcErr,tracer:run.tracer});

  await restart();await pick(3);
  const near=await p.evaluate(()=>__findNearWallShot());
  assert.ok(near,'near-wall stand exists');
  await teleport(near);
  await p.evaluate(()=>__installShotProbe());
  await p.mouse.down();await p.mouse.up();
  await until(()=>window.__shotProbe&&game.gear.rounds===11,1500);
  const wallShot=await p.evaluate(()=>window.__shotProbe);
  await p.evaluate(()=>__uninstallShotProbe());
  assert.ok(wallShot.clipped,'near wall must clamp a protruding viewmodel muzzle');
  assert.ok(wallShot.originClear&&wallShot.pointEye>.05,'clipped origin stays on the camera side of the wall');
  assert.ok(wallShot.hitDist!==null&&wallShot.hitDist<.6,'near-wall shot hits the wall immediately ahead');
  assert.ok(wallShot.targetErr<.02&&wallShot.endErr<.02&&wallShot.decals>=1,'near-wall hit stays at crosshair and never bypasses cover');
  log('近墙发射',{wallGap:near.wallGap,clipped:wallShot.clipped,originClear:wallShot.originClear,
    hitDist:wallShot.hitDist,pointEye:wallShot.pointEye,decals:wallShot.decals});
}

// 6. Laser cutter: held beam stays on and cuts continuously, then switches off.
await restart();
{
  await pick(6);
  const shot=await p.evaluate(()=>__findShot(0,19));
  assert.ok(shot,'laser has a target within 21 m');
  await teleport(shot);
  await p.mouse.down();
  await until(()=>game.rockets.beam.visible&&game.rockets.stages[0].progress>=1,4000);
  const loopOn=await p.evaluate(()=>!!game.sound.laserLoop&&game.rockets.laserOn);
  const a=await p.evaluate(()=>({progress:game.rockets.stages[0].progress,beam:game.rockets.beam.visible,halo:game.rockets.beamHalo.visible}));
  await p.waitForTimeout(650);
  const b=await p.evaluate(()=>({progress:game.rockets.stages[0].progress,beam:game.rockets.beam.visible,broken:game.rockets.stages[0].broken,
    sparks:game.rockets.sparks.filter(s=>s.visible).length,halo:game.rockets.beamHalo.visible}));
  await p.mouse.up();
  await until(()=>!game.rockets.beam.visible&&!game.rockets.beamHalo.visible&&!game.rockets.laserOn&&!game.sound.laserLoop,2500);
  const off=await p.evaluate(()=>({loop:!!game.sound.laserLoop,flash:+game.rockets.flash.intensity.toFixed(2)}));
  assert.ok(a.beam&&a.halo&&b.beam&&b.halo&&b.sparks>=1,'continuous beam, warm sheath and pooled contact sparks stay visible while held');
  assert.ok(b.progress>a.progress,'continuous cutting keeps raising progress while held');
  assert.ok(b.broken>=1);assert.ok(loopOn,'laser loop and emitter run while held');
  assert.ok(off.loop===false&&off.flash<.5,'loop and light stop with the trigger');
  // Switching tools while physically held must stop the beam and loop at once.
  await p.mouse.down();
  await until(()=>game.rockets.beam.visible&&game.rockets.laserOn,2000);
  await p.keyboard.press('Digit7');
  await until(()=>!game.rockets.beam.visible&&!game.rockets.beamHalo.visible&&!game.rockets.laserOn&&!game.sound.laserLoop,2500);
  await p.mouse.up();
  log('激光切割器',{dist:+shot.dist.toFixed(1),start:a,held:b,off,switchStops:true});
}

// 7. Delayed charge: thrown, rests on the facade, then bursts after its fuse.
await restart();
{
  await pick(7);
  const shot=await p.evaluate(()=>__findShot(0,14,4));
  assert.ok(shot);
  await teleport(shot);
  const t0=Date.now();
  await p.mouse.down();await p.mouse.up();
  await until(()=>game.rockets.projectiles.length===1,3000);
  const fuse=await p.evaluate(()=>{const pr=game.rockets.projectiles[0];return {kind:pr.kind,age:+pr.age.toFixed(2),parts:pr.mesh.children.length};});
  await p.waitForFunction(()=>{const pr=game.rockets.projectiles[0];return pr&&pr.rest&&pr.age>Math.max(.35,game.rockets.fuseBeeps[Math.min(3,pr.beep)])&&pr.age<1.15;},undefined,{timeout:3500,polling:8});
  await p.waitForFunction(()=>{window.__pulseLit=false;return true;});
  await p.waitForFunction(()=>{const pr=game.rockets.projectiles[0];if(pr&&pr.pulse&&pr.pulse.material!==game.rockets.ledMats.dim){window.__pulseLit=true;return true;}return false;},undefined,{timeout:800,polling:8});
  const tick=await p.evaluate(()=>{const pr=game.rockets.projectiles[0];return pr?{rest:pr.rest,age:+pr.age.toFixed(2),beeps:pr.beep,
    lit:pr.leds.filter(l=>l.material!==game.rockets.ledMats.dim).length,pulse:!!window.__pulseLit,
    parts:pr.mesh.children.length}:null;});
  await until(()=>game.rockets.stages[0].progress>=1,6000);
  const fuseMs=Date.now()-t0;
  await until(()=>game.rockets.stages[0].broken>0,6000);
  await until(()=>game.rockets.projectiles.length===0,3000);
  const r=await p.evaluate(()=>{const g=game,s=g.rockets.stages[0];return {progress:+s.progress.toFixed(1),broken:s.broken,released:g.debris.released,projectiles:g.rockets.projectiles.length,
    dust:g.rockets.cloud.filter(c=>c.visible&&c.userData&&!c.userData.flame).length,sparks:g.rockets.sparks.filter(c=>c.visible).length};});
  assert.equal(fuse.kind,'charge');assert.ok(fuse.parts>=30,'thrown charge is a detailed matching prop, not a plain cube');
  assert.ok(tick&&tick.rest&&tick.beeps>=2&&tick.lit>=1&&tick.pulse&&tick.parts>=30,'timer dial/needle/pulse tick while the charge sits in view');
  assert.ok(r.progress>=1&&r.broken>=1&&r.released>0&&r.projectiles===0&&r.dust>=3&&r.sparks>=3);
  log('延时爆破器',{dist:+shot.dist.toFixed(1),fuseMs,tick,...r});
}

// 8. Demolition ball: heavy lob with a visible arc that bursts on impact.
await restart();
{
  await pick(8);
  const shot=await p.evaluate(()=>__findShot(0,16,5));
  assert.ok(shot);
  await teleport(shot);
  await p.mouse.down();await p.mouse.up();
  await until(()=>game.rockets.projectiles.length===1,3000);
  const arc=await p.evaluate(()=>{const pr=game.rockets.projectiles[0];return {kind:pr.kind,vy:+pr.v.y.toFixed(2),parts:pr.mesh.children.length};});
  await until(()=>game.rockets.stages[0].progress>=1,5000);
  await until(()=>game.rockets.stages[0].broken>0,6000);
  await until(()=>game.rockets.projectiles.length===0,3000);
  const r=await p.evaluate(()=>{const g=game,s=g.rockets.stages[0];return {progress:+s.progress.toFixed(1),broken:s.broken,released:g.debris.released,projectiles:g.rockets.projectiles.length};});
  assert.equal(arc.kind,'ball');assert.ok(arc.vy>0,'upward lob shows the weight arc of the ball');assert.ok(arc.parts>=3);
  assert.ok(r.progress>=1&&r.broken>=1&&r.released>0&&r.projectiles===0);
  log('可抛掷破拆球',{dist:+shot.dist.toFixed(1),arc,...r});
}

// Wheel over all eight items, selecting by number, no accidental discharge.
await restart();
{
  await p.keyboard.down('Tab');
  await until(()=>!document.getElementById('rf-wheel').hidden);
  for(const n of [3,2,8,5,1,7,4,6]){
    await p.keyboard.press('Digit'+n);
    await p.waitForFunction(k=>game.wheelSlot===k-1,n,{timeout:4000});
  }
  await p.keyboard.up('Tab');
  await until(()=>game.gear.slot===5&&!game.gear.change);
  assert.ok(await p.evaluate(()=>document.getElementById('rf-wheel').hidden&&!game.gear.trigger&&game.gear.attack<0&&game.rockets.projectiles.length===0));
  log('Tab轮盘',{selected:await p.evaluate(()=>game.gear.spec.name),slot:await p.evaluate(()=>game.gear.slot)});
}

await p.keyboard.press('KeyP');
await until(()=>game.state!=='playing');
await p.click('#rf-pause .home');
await p.waitForSelector('#modes');
assert.deepEqual(errors,[]);
console.log('PASS all eight items and wheel, back to menu, no page errors');
await browser.close();