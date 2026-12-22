// Check the real equipment timers without booting a WebGL renderer.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url);
let THREE;
{const warn=console.warn;console.warn=()=>{};try{THREE=require('../src/vendor/three.min.js');}finally{console.warn=warn;}}

const window = {};
for(const script of ['motion','gear','firearms','audio']){
  const url = new URL('../src/rime/'+script+'.js',import.meta.url);
  runInNewContext(readFileSync(url,'utf8'),{window,THREE:{}});
}
const {Gear,pistol,smg,Sound,launcher}=window.Rime;
function setup(hz) {
  const gear=Object.create(Gear.prototype), hits=[];
  gear.game={player:{},shoot:s=>hits.push(s),sound:{report(){},gear(){}}};
  gear.items=[pistol,smg].map(spec=>({spec,root:{}}));
  gear.reset();
  function tick(seconds){
    for(let i=0;i<Math.round(seconds*hz);i++)gear.update(1/hz);
  }
  return {gear,hits,tick};
}

for (const hz of [20,60,144,240]) {
  test('one shot per press and sustained fire at '+hz+' Hz',()=>{
    const {gear,hits,tick}=setup(hz);
    gear.press();tick(.6);gear.lift();
    assert.equal(hits.length,1);
    // Both events can arrive before a single frame runs.
    gear.press();gear.lift();tick(.1);
    assert.equal(gear.rounds,10);
    gear.action('KeyQ');tick(.45);
    gear.press();tick(1);gear.lift();
    assert.equal(hits.filter(s=>s===smg).length,11);
    assert.equal(gear.rounds,19);
    gear.action('KeyQ');tick(.45);
    assert.equal(gear.rounds,10);
  });
}

test('releasing during automatic reload prevents a new burst',()=>{
  const {gear,hits,tick}=setup(60);
  gear.action('KeyQ');tick(.5);
  gear.press();tick(3);
  assert.ok(gear.empty && gear.reload>0);
  gear.release();tick(3);
  assert.equal(hits.length,smg.capacity);
  assert.equal(gear.rounds,smg.capacity);
});

test('switching while refilling preserves both magazines, reset clears pending actions',()=>{
  const {gear,hits,tick}=setup(60);
  gear.press();gear.lift();tick(.5);
  gear.action('KeyR');tick(.4);
  assert.ok(gear.reload>0);
  gear.action('KeyQ');tick(2);
  assert.equal(gear.rounds,smg.capacity);
  gear.action('KeyQ');tick(.5);
  assert.equal(gear.rounds,pistol.capacity-1);
  gear.press();gear.reset();tick(3);
  assert.equal(hits.length,1);
  assert.equal(gear.rounds,pistol.capacity);
});

test('aim interrupts inspection, yields to a slide and clears on switch and blur',()=>{
  const {gear,tick}=setup(120);
  gear.action('KeyV');tick(.5);
  assert.ok(gear.inspecting);
  gear.aimAt(true);tick(.34);
  assert.ok(!gear.inspecting&&gear.aim>.98&&gear.mobility<1);
  gear.game.player.slide=1;tick(.3);
  assert.ok(gear.aim<.01);
  gear.game.player.slide=0;tick(.4);
  assert.ok(gear.aim>.99);
  gear.action('KeyQ');tick(.5);
  assert.ok(!gear.aimHeld&&!gear.aim);
  gear.aimAt(true);tick(.34);gear.release();tick(.5);
  assert.ok(!gear.aimHeld&&!gear.aim&&gear.mobility===1);
});

test('V inspects, R reloads, and the retired F reload key stays inert',()=>{
  const {gear,hits,tick}=setup(120);
  gear.press();gear.lift();tick(.5);
  assert.equal(hits.length,1);
  assert.equal(gear.rounds,pistol.capacity-1);
  gear.action('KeyF');tick(.4);
  assert.equal(gear.reload,0);
  assert.equal(gear.rounds,pistol.capacity-1);
  assert.ok(!gear.inspecting);
  gear.action('KeyV');tick(.4);
  assert.ok(gear.inspecting&&gear.reload===0);
  gear.action('KeyR');tick(.3);
  assert.ok(gear.reload>0&&!gear.inspecting);
  tick(3);
  assert.ok(!gear.reload&&gear.rounds===pistol.capacity);
});

test('the launcher waits for another click after loading the next shot',()=>{
  const {gear,hits,tick}=setup(60);
  const launcher=window.Rime.launcher;
  gear.items.push({spec:launcher,root:{}});
  gear.reset();gear.select(2);tick(.5);
  gear.aimAt(true);tick(.43);
  gear.press();tick(.7);
  assert.ok(gear.empty&&gear.reload&&gear.aim<.01);
  tick(3);
  assert.equal(hits.length,1);
  assert.ok(gear.rounds===1&&gear.aim>.98);
  gear.lift();gear.press();tick(.1);
  assert.equal(hits.length,2);
  assert.equal(hits[1],launcher);
});

test('3 and 4 have distinct bounded recoil, quick recovery and calmer ADS',()=>{
  const hip=setup(120), ads=setup(120);
  const sidearm=hip.gear.gunProfile(pistol), automatic=hip.gear.gunProfile(smg);
  assert.ok(sidearm&&automatic);
  assert.ok(sidearm.depth<automatic.depth);
  assert.ok(sidearm.scale>=.92&&sidearm.scale<=1.08&&automatic.scale>=.92&&automatic.scale<=1.08);
  assert.equal(hip.gear.gunProfile(launcher),null);
  assert.equal(hip.gear.gunProfile({tool:'laser'}),null);
  hip.gear.press();hip.gear.update(1/120);hip.gear.lift();
  const sidearmPeak=hip.gear.recoil;
  assert.ok(sidearmPeak>.8&&sidearmPeak<=sidearm.cap+1e-9);
  ads.gear.aimAt(true);ads.tick(.35);
  ads.gear.press();ads.gear.update(1/120);ads.gear.lift();
  assert.ok(ads.gear.recoilAmount(pistol)>0);
  assert.ok(ads.gear.recoilAmount(pistol)<sidearmPeak*.65);
  hip.tick(.05);ads.tick(.05);
  assert.ok(ads.gear.recoil<hip.gear.recoil*.55);
  hip.tick(.45);ads.tick(.45);
  assert.ok(hip.gear.recoil<.02&&ads.gear.recoil<.02);
  assert.ok(automatic.decay>sidearm.decay);
  const spray=setup(120);spray.gear.action('KeyQ');spray.tick(.5);
  spray.gear.press();
  let sprayPeak=0;
  for(let i=0;i<240;i++){spray.gear.update(1/120);sprayPeak=Math.max(sprayPeak,spray.gear.recoil);}
  assert.ok(sprayPeak<=automatic.cap+1e-9);
  assert.ok(sprayPeak<sidearmPeak);
  assert.ok(sprayPeak>automatic.impulse);
  spray.gear.lift();spray.tick(.5);
  assert.ok(spray.gear.recoil<.01);
});

test('synthesized gunshots pair a short burst with a mechanical tail at moderate level',()=>{
  const sound=Object.create(Sound.prototype), calls=[];
  sound.voice=(...args)=>calls.push(args);
  sound.report(false);
  const semi=calls.slice();
  calls.length=0;
  sound.report(true);
  const automatic=calls.slice();
  assert.equal(semi.length,6);
  assert.equal(automatic.length,6);
  const bursts=list=>list.filter(v=>v[5]===0), tails=list=>list.filter(v=>v[5]>0);
  const longest=list=>Math.max(...bursts(list).map(v=>v[3]));
  assert.ok(longest(semi)<=.1&&longest(automatic)<=.08);
  assert.ok(longest(automatic)<longest(semi));
  assert.ok(tails(semi).length>=3&&tails(automatic).length>=3);
  assert.ok(Math.min(...tails(semi).map(v=>v[5]))>=.045);
  assert.ok(Math.max(...semi.map(v=>v[4]))<=.75);
  assert.ok(Math.max(...automatic.map(v=>v[4]))<Math.max(...semi.map(v=>v[4])));
});

function movingSetup(hz){
  const ctx=setup(hz);
  Object.assign(ctx.gear.game.player,{gait:0,bob:0,run:0,dip:0,lean:0,lookX:0,lookY:0,sprinting:false,slide:0});
  return ctx;
}

test('sprint, slide and landing recover quickly; buffered semi-auto survives release while moving',()=>{
  const {gear,hits,tick}=movingSetup(120);
  gear.game.player.sprinting=true;gear.game.player.run=1;
  tick(.2);
  assert.ok(gear.ready<.05);
  gear.press();gear.lift();tick(.06);
  assert.equal(hits.length,1);
  assert.ok(gear.ready>=.84&&gear.fireAlign>.9&&gear.recoil>.5);
  tick(.25);
  assert.ok(gear.ready<.05);

  gear.game.player.sprinting=false;gear.game.player.slide=1;gear.game.player.dip=1;
  tick(.2);
  assert.ok(gear.ready<.05);
  gear.press();gear.lift();tick(.06);
  assert.equal(hits.length,2);
  assert.ok(gear.ready>=.84&&gear.fireAlign>.9);

  gear.action('KeyQ');tick(.45);
  gear.game.player.slide=0;gear.game.player.dip=0;gear.game.player.sprinting=true;
  tick(.1);
  assert.ok(gear.ready<.1);
  gear.press();tick(.25);
  const burst=hits.length;
  assert.ok(burst>=3&&hits[burst-1]===smg);
  gear.lift();tick(.25);
  assert.equal(hits.length,burst);
  assert.ok(gear.ready<.1);

  gear.game.player.sprinting=false;gear.game.player.run=.45;
  tick(.08);
  assert.ok(gear.ready>=.84);
  gear.press();gear.update(1/120);gear.lift();
  assert.equal(hits.length,burst+1);
  assert.equal(hits[hits.length-1],smg);
});

test('pistol, smg and launcher expose their real bore muzzle and flash metadata',()=>{
  assert.deepEqual(Array.from(pistol.muzzle),[0,.061,-.248]);
  assert.deepEqual(Array.from(smg.muzzle),[0,.056,-.491]);
  assert.deepEqual(Array.from(launcher.muzzle),[0,.106,-.652]);
  for(const spec of [pistol,smg,launcher])assert.deepEqual(Array.from(spec.muzzleDir),[0,0,-1]);
  assert.ok(launcher.reach>=80);
});

function geometryRime(){
  const R={V:(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z),TAU:Math.PI*2,
    clamp:(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),
    damp:(a,b,l,dt)=>a+(b-a)*-Math.expm1(-l*dt),
    smooth:v=>{v=Math.max(0,Math.min(1,v));return v*v*(3-2*v);},
    tuning:{fov:68}};
  const win={Rime:R};
  const ctx={window:win,RimeGPU:{THREE},THREE,console,Math};
  for(const name of ['firearms','gear']){
    runInNewContext(readFileSync(new URL('../src/rime/'+name+'.js',import.meta.url),'utf8'),ctx);
  }
  return R;
}

function geometryGear(R,spec,wallZ){
  const gear=Object.create(R.Gear.prototype),root=new THREE.Group();
  Object.assign(gear,{
    camera:new THREE.PerspectiveCamera(55,16/9,.018,3.2),
    worldView:new THREE.PerspectiveCamera(55,16/9,.018,120),
    pose:[],tmp:[],support:R.V(),bowGrip:R.V(),slot:0,aim:0,aimHeld:false,flash:1,
    recoil:0,reload:0,weight:0,inspect:0,change:0,fireAlign:1,ready:1,buffer:0,trigger:false,
    items:[{spec,root,animate:()=>new THREE.Vector3()}],
    arms:{right:{root:new THREE.Group()},left:{root:new THREE.Group()},fit(){}}
  });
  gear.recoilAmount=()=>0;
  const cast=(o,d,limit)=>{
    if(Math.abs(d.z)<1e-6)return null;
    const t=(wallZ-o.z)/d.z;
    if(t<=0||t>=limit)return null;
    return {distance:t,point:o.clone().addScaledVector(d,t),normal:R.V(0,0,1),wall:true};
  };
  const player={x:0,z:0,eye:1.65,yaw:0,pitch:0,gait:0,bob:0,run:0,dip:0,lean:0,lookX:0,lookY:0,
    camera(cam,amount,kick,aim){
      cam.position.set(this.x,this.eye-Math.cos(this.gait*2)*.021*this.bob*amount,this.z);
      cam.rotation.set(this.pitch+kick*amount+Math.sin(this.gait*2)*.002*this.bob*amount,this.yaw,
        (-.034*this.lean+.046*this.dip)*amount+Math.sin(this.gait)*.006*this.bob*amount,'YXZ');
      cam.fov=68-23*aim+amount*(5.2*this.run+6.3*this.dip);
      cam.updateProjectionMatrix();
    }};
  gear.game={elapsed:0,kick:0,settings:{shake:1},player,space:{floor:()=>0},
    camera:new THREE.PerspectiveCamera(68,16/9,.065,100),rockets:{cast}};
  return gear;
}

test('shared firing solution projects the real muzzle across both cameras and clips at walls',()=>{
  const R=geometryRime(),aspect=16/9,tanV=Math.tan(55*Math.PI/360);
  const modes=[
    ['hip',-5,0,{}],
    ['ads',-5,1,{}],
    ['sprint-slide',-5,0,{run:1,dip:1,slide:1,sprinting:true}],
    ['jump',-5,0,{run:.6,dip:.2,sprinting:false}],
    ['near-wall',-.42,0,{}]
  ];
  for(const [name,spec] of [['pistol',R.pistol],['smg',R.smg],['launcher',R.launcher]]){
    for(const [mode,wallZ,aim,patch] of modes){
      const gear=geometryGear(R,spec,wallZ);
      Object.assign(gear.game.player,patch);
      gear.aim=aim;
      gear.poseView();gear.items[0].root.updateMatrixWorld(true);
      const local=new THREE.Vector3(...spec.muzzle);
      const vc=local.clone().applyMatrix4(gear.items[0].root.matrixWorld);
      const viewNdc={x:vc.x/(-vc.z)/(tanV*aspect),y:vc.y/(-vc.z)/tanV};
      const axis=new THREE.Vector3(...spec.muzzleDir).applyQuaternion(gear.items[0].root.quaternion).normalize();
      if(aim===0){
        const want=new THREE.Vector3(0,0,-18).sub(vc).normalize();
        assert.ok(axis.angleTo(want)<.003,name+' '+mode+' barrel remains canted');
      }else{
        assert.ok(axis.angleTo(new THREE.Vector3(0,0,-1))<1e-4,name+' ADS bore misaligned');
      }
      const sol=gear.firingSolution(spec,{targetKick:0,viewKick:0});
      assert.ok(sol.muzzle.distanceTo(sol.cameraPoint)>.35,name+' muzzle collapsed to eye');
      const wc=gear.syncWorldView(0,aim),e=wc.matrixWorld.elements;
      const wp=new THREE.Vector3(e[12],e[13],e[14]),right=new THREE.Vector3(e[0],e[1],e[2]),
        up=new THREE.Vector3(e[4],e[5],e[6]),back=new THREE.Vector3(e[8],e[9],e[10]);
      const rel=sol.muzzle.clone().sub(wp),depth=-rel.dot(back),tanW=Math.tan(wc.fov*Math.PI/360);
      assert.ok(Math.abs(rel.dot(right)/depth/(tanW*aspect)-viewNdc.x)<1e-4,name+' '+mode+' viewmodel/world FOV X mismatch');
      assert.ok(Math.abs(rel.dot(up)/depth/tanW-viewNdc.y)<1e-4,name+' '+mode+' viewmodel/world FOV Y mismatch');
      if(mode==='near-wall'){
        assert.ok(sol.clipped,name+' near wall did not clip');
        assert.ok(sol.point.z>wallZ,name+' shot origin crossed the wall');
        assert.ok(sol.hit&&sol.hit.distance<.35&&Math.abs(sol.hit.distance-sol.range)<1e-4,name+' near-wall hit mismatch');
        const prel=sol.point.clone().sub(wp),pd=-prel.dot(back);
        assert.ok(Math.abs(prel.dot(right)/pd/(tanW*aspect)-viewNdc.x)<1e-4,name+' clipped origin lost muzzle screen ray');
      }else{
        assert.ok(!sol.clipped&&sol.point.distanceTo(sol.muzzle)<1e-6,name+' '+mode+' clipped in open space');
        const camPos=new THREE.Vector3(e[12],e[13],e[14]),fwd=new THREE.Vector3(-e[8],-e[9],-e[10]);
        const center=gear.game.rockets.cast(camPos,fwd,80);
        assert.ok(center&&sol.target.distanceTo(center.point)<1e-5,name+' '+mode+' target drifted off crosshair');
        assert.ok(sol.hit&&sol.hit.point.distanceTo(center.point)<1e-4,name+' '+mode+' collision ray differs from crosshair');
        const end=sol.point.clone().addScaledVector(sol.dir,sol.range);
        assert.ok(end.distanceTo(sol.target)<1e-4,name+' '+mode+' emission geometry mismatch');
      }
    }
  }
});
