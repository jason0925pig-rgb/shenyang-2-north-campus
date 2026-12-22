// Browser regression: weapon rays hit the rendered tree surfaces, bullet holes
// hug those surfaces, survive dense fire within a bounded pool, follow tree
// transforms, hide with detached building cells, and clear on restart.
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
await p.click('#expedition');
await p.click('#rf-startSkip', { timeout: 90000 });
await playing();
await freezeHorde();
await p.evaluate(()=>{
  window.__tt={};
  window.__V=(x,y,z)=>new RimeGPU.THREE.Vector3(x,y,z);
});

// 1. Campus exposes only real tree surfaces: instanced trunk/pole batches and
// the hand-built bark/snow meshes. Leaf cards and stage batches stay out.
const index = await p.evaluate(()=>{
  const g=game,o=g.rockets,tr=g.campus.trunks;
  return {
    batches:tr.batches.length,meshes:tr.meshes.length,barriers:tr.barriers.length,
    treeBarriers:o.treeBarriers.size,grid:o.grid.size,indexBatches:o.batches.length,indexMeshCount:o.trunkMeshCount,
    kinds:[...new Set(tr.batches.map(m=>m.userData.rimeTrunk))].sort(),
    surfaces:[...new Set(tr.meshes.map(m=>m.userData.rimeTreeSurface))].sort(),
    radiusAttrs:tr.meshes.every(m=>m.userData.rimeRadius&&
      m.userData.rimeRadius.length===m.geometry.attributes.position.count),
    capacity:o.markCapacity,
  };
});
assert.ok(index.batches>0&&index.meshes>=4,'expected instanced trunks and entrance-tree meshes');
assert.deepEqual(index.kinds,['pole','trunk']);
assert.ok(index.surfaces.includes('bark'),'entrance-tree bark meshes must be indexed');
assert.ok(index.surfaces.every(s=>s==='bark'||s==='snow'));
assert.ok(index.radiusAttrs,'bark/snow geometry must carry per-vertex limb radii');
assert.ok(index.treeBarriers>0&&index.treeBarriers===index.barriers,'all tree walk barriers are identified');
assert.ok(index.grid>0&&index.indexBatches===index.batches&&index.indexMeshCount===index.meshes);
assert.ok(index.capacity>=160);
console.log('PASS surface index',JSON.stringify(index));

// 2. Oblique shot at a small-tree main trunk: hit the rendered tapered
// cylinder, not its square walk proxy or the ground behind it.
const small = await p.evaluate(()=>{
  const T=RimeGPU.THREE,V=window.__V,o=game.rockets;
  for(const entry of o.batches){
    if(entry.kind!=='trunk')continue;
    const mesh=entry.mesh,arr=mesh.instanceMatrix.array;
    for(let i=0;i<mesh.count;i++){
      const e=i*16,cx=arr[e+12],cy=arr[e+13],cz=arr[e+14];
      const ax=arr[e+4],ay=arr[e+5],az=arr[e+6],len=Math.hypot(ax,ay,az);
      if(len<2.2||Math.abs(ay)/len<.98)continue;
      const rx=Math.hypot(arr[e],arr[e+1],arr[e+2]),rz=Math.hypot(arr[e+8],arr[e+9],arr[e+10]);
      if(Math.abs(rx-rz)>.02)continue;
      const r=(rx+rz)/2;if(r<.12||r>.35)continue;
      const bx=cx-ax*.5,by=cy-ay*.5,bz=cz-az*.5;
      const frac=.34,px=cx+ax*(frac-.5),py=cy+ay*(frac-.5),pz=cz+az*(frac-.5);
      const rr=r*(1-.45*frac);
      for(let k=0;k<8;k++){
        const angle=k*Math.PI/4+.31,nx=Math.cos(angle),nz=Math.sin(angle),tx=-nz,tz=nx,D=5.5;
        const ox=px+nx*D+tx*rr*.55,oy=py+1.4,oz=pz+nz*D+tz*rr*.55;
        const gx=px+nx*rr*.15+tx*rr*.62,gy=py,gz=pz+nz*rr*.15+tz*rr*.62;
        const dx=gx-ox,dy=gy-oy,dz=gz-oz,L=Math.hypot(dx,dy,dz),dir=V(dx/L,dy/L,dz/L);
        const th=o.castTrunks(V(ox,oy,oz),dir,L+2);
        if(!th||th.surface!=='trunk'||th.anchor?.type!=='instance'||th.anchor.mesh!==mesh||th.anchor.index!==i)continue;
        const hit=o.cast(V(ox,oy,oz),dir,70);
        if(!hit||hit.surface!=='trunk'||hit.anchor?.mesh!==mesh||hit.anchor?.index!==i||hit.stage)continue;
        const vx=hit.point.x-bx,vy=hit.point.y-by,vz=hit.point.z-bz;
        const along=(vx*ax+vy*ay+vz*az)/(len*len);
        const radial=Math.hypot(vx-ax*along,vy-ay*along,vz-az*along);
        const expected=r*(1-.45*Math.max(0,Math.min(1,along)));
        if(radial>expected*1.03||radial<expected*.84)continue;
        const dot=-(hit.normal.x*dir.x+hit.normal.y*dir.y+hit.normal.z*dir.z);
        const incidence=Math.acos(Math.max(-1,Math.min(1,dot)))*180/Math.PI;
        if(incidence<15||incidence>82)continue;
        const floor=dir.y<0?-oy/dir.y:Infinity;
        if(!(hit.distance<floor-.5))continue;
        window.__tt.small={mesh,index:i,origin:[ox,oy,oz],dir:[dir.x,dir.y,dir.z]};
        return {origin:[ox,oy,oz],distance:hit.distance,floor,radial,expected,incidence,
          normal:[hit.normal.x,hit.normal.y,hit.normal.z],point:[hit.point.x,hit.point.y,hit.point.z],
          radius:hit.radius,surface:hit.surface,stage:!!hit.stage};
      }
    }
  }
  return null;
});
assert.ok(small,'no oblique small-tree trunk shot found');
assert.equal(small.surface,'trunk');
assert.ok(!small.stage,'tree hit must not be a building hit');
assert.ok(small.radial<small.expected*1.03&&small.radial>small.expected*.84,
  'decal point lies on the rendered tapered trunk, not its 1.69r walk proxy');
assert.ok(small.radial<small.expected*1.69*.86,'cannot be the square walk barrier face');
assert.ok(small.incidence>=15&&small.incidence<=82,'shot is oblique');
assert.ok(small.distance<small.floor-.5,'hit is the trunk, not the ground behind');
assert.ok(small.radius>.1);
console.log('PASS oblique small trunk',JSON.stringify(small));

// 3. Fire, verify the decal transform, and test front/back occlusion + a miss.
const fired = await p.evaluate(()=>{
  const T=RimeGPU.THREE,V=window.__V,o=game.rockets,rec=window.__tt.small;
  const origin=V(...rec.origin),dir=V(...rec.dir).normalize();
  const hit=o.cast(origin,dir,70);
  o.firearm(hit,dir.clone());
  const mark=o.decals.at(-1),mesh=mark.mesh;
  const z=window.__V(0,0,1).applyQuaternion(mesh.quaternion);
  const expectedPos=hit.point.clone().addScaledVector(hit.normal,o.markOffset);
  // Opposite side of the same trunk should be hit on that side.
  const axisPoint=V(rec.origin[0],0,rec.origin[2]);
  const side={x:rec.origin[0]-hit.point.x,z:rec.origin[2]-hit.point.z};
  const sideLen=Math.hypot(side.x,side.z),ux=side.x/sideLen,uz=side.z/sideLen;
  const farOrigin=hit.point.clone().addScaledVector(window.__V(ux,0,uz),5.5);
  farOrigin.y+=1.2;
  const farDir=hit.point.clone().sub(farOrigin).normalize();
  const farHit=o.cast(farOrigin,farDir,70);
  const farOnSame=!!farHit&&farHit.anchor?.mesh===rec.mesh&&farHit.anchor?.index===rec.index;
  const sameSide=farHit?(farHit.point.x-hit.point.x)*side.x+(farHit.point.z-hit.point.z)*side.z>0:false;
  // A ray passing two trunk radii to the side must not hit this instance.
  const tx=-uz,tz=ux;
  const missOrigin=origin.clone().addScaledVector(window.__V(tx,0,tz),hit.radius*2.4);
  const missHit=o.cast(missOrigin,dir,70);
  const missSame=!!missHit&&missHit.anchor?.mesh===rec.mesh&&missHit.anchor?.index===rec.index;
  return {
    count:o.decals.length,pool:o.markPool.length,visible:mesh.visible,
    posErr:mesh.position.distanceTo(expectedPos),normalDot:z.dot(hit.normal),
    scale:mesh.scale.x,radius:hit.radius,
    depthTest:mesh.material.depthTest,depthWrite:mesh.material.depthWrite,renderOrder:mesh.renderOrder,
    anchorType:mark.anchor?.type,sameMesh:mark.anchor?.mesh===rec.mesh,sameIndex:mark.anchor?.index===rec.index,
    farOnSame,farIncoming:farHit?farHit.normal.dot(farDir)<0:false,sameSide,
    missSame,missHit:!!missHit,missDistance:missHit?.distance??null,
    markOffset:o.markOffset,
  };
});
assert.equal(fired.count,1);
assert.equal(fired.pool,1);
assert.ok(fired.visible);
assert.ok(fired.posErr<1e-5,'decal sits one small offset along the surface normal');
assert.ok(fired.normalDot>.999999,'decal faces the true outward surface normal');
assert.equal(fired.anchorType,'instance');
assert.ok(fired.sameMesh&&fired.sameIndex);
assert.equal(fired.depthTest,true);
assert.equal(fired.depthWrite,false);
assert.ok(fired.renderOrder > 0);
assert.ok(fired.scale<=Math.min(1,Math.max(.005,fired.radius*.42)/.049)+1e-6,'thick trunk uses normal hole size');
assert.ok(fired.scale<1.001);
assert.ok(fired.farOnSame&&fired.farIncoming&&fired.sameSide,'opposite side is occluded by the trunk and hit on its own side');
assert.ok(!fired.missSame,'ray beside the silhouette does not hit the trunk');
console.log('PASS decal transform and occlusion',JSON.stringify(fired));

// With the camera and scene frozen, a rendered first hit must alter pixels
// on the tree. This catches valid decals drawn before their opaque surface.
const markCrop=await p.evaluate(async()=>{
  cancelAnimationFrame(game.frameId);
  const mark=game.rockets.decals[0].mesh, hit=window.__tt.small;
  game.camera.position.set(...hit.origin);
  game.camera.lookAt(mark.position);
  game.campus.draw(game.elapsed);
  await game.renderer.backend.device.queue.onSubmittedWorkDone();
  return {x:Math.round(innerWidth/2)-18,y:Math.round(innerHeight/2)-18,width:36,height:36};
});
const withMark=await p.screenshot({clip:markCrop});
await p.evaluate(async()=>{
  game.rockets.decals[0].mesh.visible=false;
  game.campus.draw(game.elapsed);
  await game.renderer.backend.device.queue.onSubmittedWorkDone();
});
const withoutMark=await p.screenshot({clip:markCrop});
assert.notDeepEqual(withMark,withoutMark,'the first decal is visible in the rendered frame');
await p.evaluate(()=>{
  game.rockets.decals[0].mesh.visible=true;
  game.last=performance.now();
  game.frameId=requestAnimationFrame(game.frame);
});
console.log('PASS first tree mark changes framebuffer pixels');

// 4. Moving/hiding/scaling the tree instance must move or hide its decal.
const follow = await p.evaluate(()=>{
  const T=RimeGPU.THREE,o=game.rockets,rec=window.__tt.small,mesh=rec.mesh,i=rec.index;
  const mark=o.decals.findLast(d=>d.anchor?.mesh===mesh&&d.anchor?.index===i);
  const before=mark.mesh.position.clone();
  const orig=new T.Matrix4();mesh.getMatrixAt(i,orig);
  const moved=orig.clone();moved.elements[12]+=2;moved.elements[14]+=1.5;
  mesh.setMatrixAt(i,moved);mesh.instanceMatrix.needsUpdate=true;
  o.update(.016);
  const after=mark.mesh.position.clone();
  const dx=after.x-before.x,dz=after.z-before.z;
  const hitMoved=o.cast(window.__V(rec.origin[0]+dx,rec.origin[1],rec.origin[2]+dz),window.__V(...rec.dir),70);
  const movedHitOk=!!hitMoved&&hitMoved.surface==='trunk'&&hitMoved.anchor?.mesh===mesh&&hitMoved.anchor?.index===i;
  mesh.visible=false;o.update(.016);const hidden=!mark.mesh.visible;
  mesh.visible=true;o.update(.016);const shown=mark.mesh.visible;
  mesh.setMatrixAt(i,orig);mesh.instanceMatrix.needsUpdate=true;o.update(.016);
  const backOk=mark.mesh.position.distanceTo(before)<1e-4;
  const zero=orig.clone();
  zero.elements[0]=zero.elements[2]=zero.elements[8]=zero.elements[10]=0;
  mesh.setMatrixAt(i,zero);mesh.instanceMatrix.needsUpdate=true;o.update(.016);
  const hiddenZero=!mark.mesh.visible;
  mesh.setMatrixAt(i,orig);mesh.instanceMatrix.needsUpdate=true;o.update(.016);
  return {dx,dz,movedHitOk,hidden,shown,backOk,hiddenZero,restored:mark.mesh.visible,
    restoredPos:mark.mesh.position.distanceTo(before)};
});
assert.ok(Math.abs(follow.dx-2)<1e-4&&Math.abs(follow.dz-1.5)<1e-4,'decal follows the moved instance');
assert.ok(follow.movedHitOk,'spatial index refreshes after instance matrix update');
assert.ok(follow.hidden&&follow.shown,'decal hides while its batch is hidden and returns when shown');
assert.ok(follow.hiddenZero,'degenerate instance matrix hides the decal');
assert.ok(follow.backOk&&follow.restored,'decal returns to its original attachment when the matrix is restored');
console.log('PASS tree matrix follow',JSON.stringify(follow));

// 5. Thin branches: the mark is reduced so a 9.8 cm disc cannot poke out.
const thin = await p.evaluate(()=>{
  const T=RimeGPU.THREE,V=window.__V,o=game.rockets;
  let tried=0;
  for(const entry of o.batches){
    const mesh=entry.mesh,arr=mesh.instanceMatrix.array;
    for(let i=0;i<mesh.count;i++){
      const e=i*16;
      const r=Math.max(Math.hypot(arr[e],arr[e+1],arr[e+2]),Math.hypot(arr[e+8],arr[e+9],arr[e+10]));
      if(r<.018||r>.075)continue;
      const ax=arr[e+4],ay=arr[e+5],az=arr[e+6],len=Math.hypot(ax,ay,az);
      if(len<.35)continue;
      const cx=arr[e+12],cy=arr[e+13],cz=arr[e+14];
      if(++tried>120)return null;
      for(let k=0;k<6;k++){
        const a=k*Math.PI/3+.37,nx=Math.cos(a),nz=Math.sin(a),D=2.4;
        const ox=cx+nx*D,oy=cy+.4,oz=cz+nz*D;
        const dx=cx-ox,dy=cy-oy,dz=cz-oz,L=Math.hypot(dx,dy,dz),dir=V(dx/L,dy/L,dz/L);
        const th=o.castTrunks(V(ox,oy,oz),dir,L+.5);
        if(!th||th.surface!=='trunk'||th.anchor?.mesh!==mesh||th.anchor?.index!==i||th.radius>.075)continue;
        const hit=o.cast(V(ox,oy,oz),dir,70);
        if(!hit||hit.surface!=='trunk'||hit.anchor?.mesh!==mesh||hit.anchor?.index!==i)continue;
        o.firearm(hit,dir.clone());
        const mark=o.decals.at(-1),z=window.__V(0,0,1).applyQuaternion(mark.mesh.quaternion);
        return {origin:[ox,oy,oz],dir:[dir.x,dir.y,dir.z],radius:hit.radius,
          scale:mark.mesh.scale.x,normalDot:z.dot(hit.normal),
          posErr:mark.mesh.position.distanceTo(hit.point.clone().addScaledVector(hit.normal,o.markOffset))};
      }
    }
  }
  return null;
});
assert.ok(thin,'no visible thin branch shot found');
assert.ok(thin.radius>0&&thin.radius<=.075,'hit is a thin branch');
assert.ok(thin.scale<1,'thin limb decal is scaled down');
const thinDiam=2*.049*thin.scale, limbDiam=2*thin.radius;
assert.ok(thinDiam<=limbDiam*.43+1e-5,'decal diameter stays well inside the limb silhouette');
assert.ok(thinDiam<limbDiam,'decal cannot extend past the limb diameter');
assert.ok(thin.normalDot>.99999&&thin.posErr<1e-5);
console.log('PASS thin limb decal clamp',JSON.stringify(thin));

// 6. Entrance trees (hand-built bark/snow shader path): thick trunk and a thin
// shoot both hit their real mesh; marks hug the bark normal and stay inside.
const bark = await p.evaluate(()=>{
  const T=RimeGPU.THREE,V=window.__V,o=game.rockets;
  let thinHit=null,thickHit=null;
  for(const mesh of o.trunkMeshes){
    if(mesh.userData.rimeTreeSurface!=='bark')continue;
    mesh.updateMatrixWorld(true);
    const pos=mesh.geometry.attributes.position,nor=mesh.geometry.attributes.normal,rad=mesh.userData.rimeRadius;
    for(let vi=0;vi<pos.count;vi+=5){
      if(thinHit&&thickHit)break;
      const r=rad[vi];
      const wantThin=!thinHit&&r>=.012&&r<=.035;
      const wantThick=!thickHit&&r>=.12&&r<=.35;
      if(!wantThin&&!wantThick)continue;
      const local=V(pos.getX(vi),pos.getY(vi),pos.getZ(vi));
      const normal=V(nor.getX(vi),nor.getY(vi),nor.getZ(vi)).transformDirection(mesh.matrixWorld).normalize();
      const world=mesh.localToWorld(local.clone()),D=1.8;
      const org=world.clone().addScaledVector(normal,D);
      if(org.y<.25)continue;
      const dir=normal.clone().negate();
      const th=o.castTrunks(org,dir,D+.5);
      if(!th||th.surface!=='bark'||th.anchor?.type!=='mesh'||th.anchor.mesh!==mesh)continue;
      if(Math.abs(th.radius-r)>Math.max(.012,r*.55))continue;
      const full=o.cast(org,dir,70);
      if(!full||full.surface!=='bark'||full.anchor?.mesh!==mesh||full.stage)continue;
      if(wantThin&&full.radius<.08){
        o.firearm(full,dir.clone());
        const mark=o.decals.at(-1),z=window.__V(0,0,1).applyQuaternion(mark.mesh.quaternion);
        thinHit={origin:[org.x,org.y,org.z],dir:[dir.x,dir.y,dir.z],radius:full.radius,surface:full.surface,
          scale:mark.mesh.scale.x,normalDot:z.dot(full.normal),
          posErr:mark.mesh.position.distanceTo(full.point.clone().addScaledVector(full.normal,o.markOffset)),
          distance:full.distance,mesh};
      }else if(wantThick&&full.radius>=.09){
        o.firearm(full,dir.clone());
        const mark=o.decals.at(-1),z=window.__V(0,0,1).applyQuaternion(mark.mesh.quaternion);
        thickHit={origin:[org.x,org.y,org.z],dir:[dir.x,dir.y,dir.z],radius:full.radius,surface:full.surface,
          scale:mark.mesh.scale.x,normalDot:z.dot(full.normal),
          posErr:mark.mesh.position.distanceTo(full.point.clone().addScaledVector(full.normal,o.markOffset)),
          point:[full.point.x,full.point.y,full.point.z],normal:[full.normal.x,full.normal.y,full.normal.z],mesh};
      }
    }
  }
  if(!thinHit||!thickHit)return {thinHit:!!thinHit,thickHit:!!thickHit};
  window.__tt.barkThin=thinHit;window.__tt.barkThick=thickHit;
  const check=h=>({radius:h.radius,surface:h.surface,scale:h.scale,normalDot:h.normalDot,posErr:h.posErr,distance:h.distance});
  return {thinHit:true,thickHit:true,thin:check(thinHit),thick:check(thickHit)};
});
assert.ok(bark.thinHit&&bark.thickHit,'found both thin shoot and thick trunk hits on entrance-tree bark');
assert.equal(bark.thin.surface,'bark');
assert.equal(bark.thick.surface,'bark');
assert.ok(bark.thin.normalDot>.99999&&bark.thin.posErr<1e-5);
assert.ok(bark.thick.normalDot>.99999&&bark.thick.posErr<1e-5);
assert.ok(bark.thin.scale<1&&2*.049*bark.thin.scale<=2*bark.thin.radius*.43+1e-5,
  'thin bark-shoot decal stays inside the limb');
assert.ok(bark.thick.scale<=Math.min(1,Math.max(.005,bark.thick.radius*.42)/.049)+1e-6);
assert.ok(bark.thick.scale>0.9,'thick trunk keeps the normal-size hole');
console.log('PASS entrance-tree bark path',JSON.stringify(bark));

// Opposite side of the big trunk is hit on its own side, and moving the bark
// mesh carries its decal along.
const barkFollow = await p.evaluate(()=>{
  const T=RimeGPU.THREE,V=window.__V,o=game.rockets,rec=window.__tt.barkThick,mesh=rec.mesh;
  const origin=V(...rec.origin),dir=V(...rec.dir).normalize();
  const hit=o.cast(origin,dir,70);
  const farOrigin=hit.point.clone().addScaledVector(dir,2.2);
  const farDir=dir.clone().negate();
  const farHit=o.cast(farOrigin,farDir,70);
  const farSame=!!farHit&&farHit.anchor?.mesh===mesh&&farHit.normal.dot(farDir)<0;
  const mark=o.decals.findLast(d=>d.anchor?.mesh===mesh);
  const before=mark.mesh.position.clone();
  mesh.position.x+=1.25;mesh.updateMatrixWorld(true);
  o.update(.016);
  const dx=mark.mesh.position.x-before.x;
  mesh.position.x-=1.25;mesh.updateMatrixWorld(true);
  o.update(.016);
  const back=mark.mesh.position.distanceTo(before);
  return {farSame,dx,back,visible:mark.mesh.visible};
});
assert.ok(barkFollow.farSame,'bark trunk occludes from behind and is hit on the incoming side');
assert.ok(Math.abs(barkFollow.dx-1.25)<1e-4,'bark decal follows the mesh transform');
assert.ok(barkFollow.back<1e-4&&barkFollow.visible);
console.log('PASS bark occlusion and matrix follow',JSON.stringify(barkFollow));

// 7. Stage-cell decals hide while their panel is detached; they are not
// anchor-less when a building changes state.
const building = await p.evaluate(()=>{
  const T=RimeGPU.THREE,V=window.__V,o=game.rockets,stage=o.stages[0];
  const cell=stage.cells.find(c=>c.state===0&&c.parts.some(p=>!p.glass));
  const part=cell.parts.find(p=>!p.glass);
  const hit={stage,part,cell,point:V(cell.p.x,cell.p.y,cell.p.z),normal:V(0,0,1),distance:1};
  o.firearm(hit,V(0,0,-1));
  const mark=o.decals.at(-1);
  o.update(0);const start=mark.mesh.visible;
  cell.state=2;o.update(0);const hidden=!mark.mesh.visible;
  cell.state=0;o.update(0);const restored=mark.mesh.visible;
  return {start,hidden,restored,hasCell:mark.cell===cell,hasAnchor:!!mark.anchor};
});
assert.ok(building.start&&building.hidden&&building.restored,'detached building cells hide their decal; reattached cells show it');
assert.ok(building.hasCell&&!building.hasAnchor);
console.log('PASS building cell detach',JSON.stringify(building));

// 8. Dense fire: bounded pool, oldest recycled, marks persist across frames,
// reset hides and returns every mesh to the free list.
const pool = await p.evaluate(()=>{
  const T=RimeGPU.THREE,V=window.__V,o=game.rockets,rec=window.__tt.small;
  const origin=V(...rec.origin),dir=V(...rec.dir).normalize();
  const hit=o.cast(origin,dir,70);
  if(!hit||hit.surface!=='trunk')return {error:'no trunk hit'};
  for(let k=0;k<250;k++)o.firearm(hit,dir);
  const afterFire={count:o.decals.length,pool:o.markPool.length,free:o.freeMarks.length,
    unique:new Set(o.decals.map(d=>d.mesh)).size};
  const snap=o.decals.map(d=>[d.mesh.position.x,d.mesh.position.y,d.mesh.position.z]);
  for(let f=0;f<300;f++)o.update(1/60);
  let moved=0,hidden=0;
  for(let i=0;i<o.decals.length;i++){
    const d=o.decals[i],p=d.mesh.position;
    if(Math.hypot(p.x-snap[i][0],p.y-snap[i][1],p.z-snap[i][2])>1e-5)moved++;
    if(!d.mesh.visible)hidden++;
  }
  const afterPersist={count:o.decals.length,moved,hidden};
  // Pool is full: the next shot must recycle exactly the oldest mesh.
  const oldest=o.decals[0].mesh;
  o.firearm(hit,dir);
  const recycled={count:o.decals.length,sameMesh:o.decals.at(-1).mesh===oldest,pool:o.markPool.length};
  o.reset();
  const afterReset={count:o.decals.length,free:o.freeMarks.length,pool:o.markPool.length,
    visible:o.markPool.filter(m=>m.visible).length};
  const hit2=o.cast(origin,dir,70);
  o.firearm(hit2,dir);
  const reused={count:o.decals.length,pool:o.markPool.length,free:o.freeMarks.length,
    visible:o.decals[0]?.mesh.visible,positive:o.decals[0]?.mesh.scale.x>0};
  return {afterFire,afterPersist,recycled,afterReset,reused,capacity:o.markCapacity};
});
assert.ok(!pool.error,pool.error);
assert.equal(pool.afterFire.count,pool.capacity);
assert.equal(pool.afterFire.pool,pool.capacity);
assert.equal(pool.afterFire.unique,pool.capacity);
assert.equal(pool.afterFire.free,0);
assert.ok(pool.afterFire.pool>70,'pool persists well past the old 70-mark cap');
assert.ok(pool.afterPersist.count===pool.capacity&&pool.afterPersist.moved===0&&pool.afterPersist.hidden===0,
  'all marks persist across 300 frames of dense fire');
assert.ok(pool.recycled.sameMesh&&pool.recycled.count===pool.capacity&&pool.recycled.pool===pool.capacity,
  'oldest mark is recycled first without growing the pool');
assert.equal(pool.afterReset.count,0);
assert.equal(pool.afterReset.visible,0);
assert.equal(pool.afterReset.free,pool.afterReset.pool);
assert.ok(pool.reused.count===1&&pool.reused.visible&&pool.reused.positive&&pool.reused.pool===pool.capacity);
console.log('PASS persistence, bounded pool and reset',JSON.stringify(pool));

// 9. Cost of the unified cast with the trunk grid on a trunk-hitting ray.
const perf = await p.evaluate(()=>{
  const V=window.__V,o=game.rockets,rec=window.__tt.small;
  const origin=V(...rec.origin),dir=V(...rec.dir).normalize();
  for(let i=0;i<5;i++)o.cast(origin,dir,70);
  const t0=performance.now(),N=80;
  for(let i=0;i<N;i++)o.cast(origin,dir,70);
  return {avgMs:(performance.now()-t0)/N,records:o.grid.size,batches:o.batches.length};
});
assert.ok(perf.avgMs<25,'unified cast plus trunk grid stays responsive');
console.log('INFO cast timing',JSON.stringify(perf));

// 10. Real menu restart clears marks and recycles the pool in the live session.
if(await p.evaluate(()=>game.state==='playing'))await p.keyboard.press('KeyP');
await until(()=>game.state!=='playing'&&!document.pointerLockElement);
await p.click('#rf-retry');
await playing();
await freezeHorde();
const restarted = await p.evaluate(()=>({
  decals:game.rockets.decals.length,
  pool:game.rockets.markPool.length,
  visible:game.rockets.markPool.filter(m=>m.visible).length,
  free:game.rockets.freeMarks.length,
  projectiles:game.rockets.projectiles.length,
  stagesClean:game.rockets.stages.every(s=>!s.broken&&!s.progress&&!s.glass.size),
  health:game.health,
}));
assert.equal(restarted.decals,0);
assert.equal(restarted.visible,0);
assert.equal(restarted.free,restarted.pool);
assert.ok(restarted.pool===pool.capacity);
assert.equal(restarted.projectiles,0);
assert.ok(restarted.stagesClean);
assert.equal(restarted.health,100);
const afterRestartShot = await p.evaluate(()=>{
  const V=window.__V,o=game.rockets,rec=window.__tt.small;
  const hit=o.cast(V(...rec.origin),V(...rec.dir).normalize(),70);
  if(!hit||hit.surface!=='trunk')return {ok:false};
  o.firearm(hit,V(...rec.dir).normalize());
  return {ok:true,count:o.decals.length,pool:o.markPool.length,free:o.freeMarks.length,visible:o.decals[0].mesh.visible};
});
assert.ok(afterRestartShot.ok&&afterRestartShot.count===1&&afterRestartShot.pool===pool.capacity&&
  afterRestartShot.free===pool.capacity-1&&afterRestartShot.visible);
console.log('PASS menu restart reset',JSON.stringify({...restarted,afterRestartShot}));

// 11. Formal-mode sign/billboard render surfaces outside destructible stages.
const signResult = await p.evaluate(()=>{
  const T=RimeGPU.THREE,V=window.__V,o=game.rockets,s=game.campus.surfaces;
  const picks=[];
  for(const mesh of s?.signs||[]){
    if(mesh.geometry?.type!=='PlaneGeometry'||!mesh.parent||!mesh.visible)continue;
    mesh.updateWorldMatrix(true,false);
    const center=V(0,0,0).applyMatrix4(mesh.matrixWorld);
    const normal=V(0,0,1).transformDirection(mesh.matrixWorld).normalize();
    if(center.y<1||Math.abs(normal.y)>.2)continue;
    const origin=center.clone().addScaledVector(normal,3.2),dir=normal.clone().negate();
    const hit=o.cast(origin,dir,70);
    if(!hit||hit.surface!=='sign'||hit.anchor?.type!=='mesh'||hit.anchor.mesh!==mesh)continue;
    const before=o.decals.length;
    o.firearm(hit,dir.clone());
    const mark=o.decals.at(-1),z=V(0,0,1).applyQuaternion(mark.mesh.quaternion);
    picks.push({
      name:mesh.name||'sign',center:center.toArray(),normal:normal.toArray(),origin:origin.toArray(),
      added:o.decals.length-before===1,anchorType:mark.anchor?.type,sameMesh:mark.anchor?.mesh===mesh,
      visible:mark.mesh.visible,
      posErr:mark.mesh.position.distanceTo(hit.point.clone().addScaledVector(hit.normal,o.markOffset)),
      normalDot:z.dot(hit.normal),depthTest:mark.mesh.material.depthTest,depthWrite:mark.mesh.material.depthWrite,
      renderOrder:mark.mesh.renderOrder,index:o.decals.length-1
    });
    if(picks.length>=2)break;
  }
  return {registered:(s?.signs||[]).length,meshes:o.surfaceMeshes.filter(e=>e.surface==='sign').length,picks};
});
assert.ok(signResult.registered>0&&signResult.meshes>=signResult.registered,'formal mode registers billboard/sign surfaces');
assert.ok(signResult.picks.length>=1,'a sign/billboard face is hit and accepts a mark');
for(const pick of signResult.picks){
  assert.ok(pick.added&&pick.visible&&pick.sameMesh&&pick.anchorType==='mesh');
  assert.ok(pick.posErr<1e-5&&pick.normalDot>.999999,'sign decal sits on the real face normal');
  assert.equal(pick.depthTest,true);assert.equal(pick.depthWrite,false);assert.ok(pick.renderOrder>=4);
}
console.log('PASS sign/billboard marks',JSON.stringify(signResult));

// First sign shot must be visible in the rendered frame (transparent sign plane
// does not write depth, so pool order/depth test must still draw the decal).
const signPick=signResult.picks[signResult.picks.length-1];
const signMarkIndex=signPick.index,signOrigin=signPick.origin;
const signCrop=await p.evaluate(async ({idx,origin})=>{
  cancelAnimationFrame(game.frameId);
  const mark=game.rockets.decals[idx].mesh;
  game.camera.position.set(...origin);
  game.camera.lookAt(mark.position);
  game.campus.draw(game.elapsed);
  await game.renderer.backend.device.queue.onSubmittedWorkDone();
  return {x:Math.round(innerWidth/2)-22,y:Math.round(innerHeight/2)-22,width:44,height:44};
},{idx:signMarkIndex,origin:signOrigin});
const signWith=await p.screenshot({clip:signCrop});
await p.evaluate(async idx=>{
  game.rockets.decals[idx].mesh.visible=false;
  game.campus.draw(game.elapsed);
  await game.renderer.backend.device.queue.onSubmittedWorkDone();
},signMarkIndex);
const signWithout=await p.screenshot({clip:signCrop});
assert.notDeepEqual(signWith,signWithout,'first sign decal alters framebuffer pixels');
await p.evaluate(idx=>{game.rockets.decals[idx].mesh.visible=true;game.last=performance.now();game.frameId=requestAnimationFrame(game.frame);},signMarkIndex);
console.log('PASS first sign mark changes framebuffer pixels');

// 12. Sports field: real turf plane (grass + track) above the snow ground, and
// the explicitly tagged stand/gym box instances in the shared campus batch.
const fieldResult = await p.evaluate(()=>{
  const T=RimeGPU.THREE,V=window.__V,o=game.rockets,s=game.campus.surfaces;
  const fields=s?.fields||[],turf=fields.find(m=>m.name?.includes('操场'));
  if(!turf)return {error:'no turf'};
  const casts=[];
  for(const [u,v] of [[0,0],[50,0],[40,40]]){
    const point=V(u,v,0).applyMatrix4(turf.matrixWorld),origin=point.clone();origin.y+=2.2;
    const dir=V(0,-1,0),hit=o.cast(origin,dir,70);
    if(!hit||hit.surface!=='field'||hit.anchor?.type!=='mesh'||hit.anchor.mesh!==turf){
      casts.push({u,v,fail:true,surface:hit?.surface??null,hit:!!hit});continue;
    }
    const before=o.decals.length;o.firearm(hit,dir);const mark=o.decals.at(-1),z=V(0,0,1).applyQuaternion(mark.mesh.quaternion);
    casts.push({
      u,v,surface:hit.surface,topY:hit.point.y,added:o.decals.length-before===1,visible:mark.mesh.visible,
      markY:mark.mesh.position.y,clearOfSnow:mark.mesh.position.y>hit.point.y&&mark.mesh.position.y>0,
      normalUp:z.dot(V(0,1,0)),
      posErr:mark.mesh.position.distanceTo(hit.point.clone().addScaledVector(hit.normal,o.markOffset)),
      depthTest:mark.mesh.material.depthTest,depthWrite:mark.mesh.material.depthWrite,renderOrder:mark.mesh.renderOrder,
      index:o.decals.length-1
    });
  }
  const entries=o.surfaceEntries,fieldInstances=entries.reduce((n,e)=>n+e.indices.length,0);
  const stageEntries=entries.filter(e=>o.stages.some(s=>s.nodes?.includes(e.mesh))).length;
  const tc=turf.getWorldPosition(V());
  let stand=null,tried=0;
  const standStage=o.stages.find(s=>s.set?.name==='grandstand');
  if(standStage)for(const cell of standStage.cells){
    if(cell.state!==0)continue;
    const top=cell.bounds.max.y,dx=cell.p.x,dz=cell.p.z;
    if(top<.35||top>3.4||Math.hypot(dx-tc.x,dz-tc.z)>90)continue;
    if(++tried>80)break;
    const dir=V(0,-1,0),hit=o.cast(V(dx,top+.35,dz),dir,70);
    if(!hit||hit.stage!==standStage||hit.cell!==cell||!hit.part)continue;
    const before=o.decals.length;o.firearm(hit,V(0,-1,0));const mark=o.decals.at(-1),z=V(0,0,1).applyQuaternion(mark.mesh.quaternion);
    stand={
      cells:standStage.cells.length,tried,surface:'cell',added:o.decals.length-before===1,visible:mark.mesh.visible,
      stageTracked:mark.stage===standStage&&mark.cell===cell,normalDot:z.dot(hit.normal),
      posErr:mark.mesh.position.distanceTo(hit.point.clone().addScaledVector(hit.normal,o.markOffset)),
      depthTest:mark.mesh.material.depthTest,depthWrite:mark.mesh.material.depthWrite,renderOrder:mark.mesh.renderOrder
    };
    break;
  }
  return {turfName:turf.name,registered:turf.userData.rimeSurface,fields:fields.length,fieldInstances,
    surfaceIndexed:o.surfaceEntries.length,stageEntries,casts,stand,barrierBoxes:o.surfaceBarriers.size};
});
assert.ok(!fieldResult.error,fieldResult.error);
assert.ok(fieldResult.registered==='field'&&fieldResult.fields>=3,'turf/court/canopy planes are registered as field surfaces');
assert.ok(fieldResult.surfaceIndexed>0&&fieldResult.fieldInstances>0,'only tagged field/stand box instances are indexed');
assert.equal(fieldResult.stageEntries,0,'destructible stage meshes are not double-indexed as field boxes');
assert.ok(fieldResult.casts.length===3&&fieldResult.casts.every(c=>!c.fail),'field ground and track hit the real turf plane');
for(const c of fieldResult.casts){
  assert.ok(c.added&&c.visible&&c.clearOfSnow,'turf decal sits above the field plane, never under the snow ground');
  assert.ok(Math.abs(c.topY-.026)<1e-4,'ray hits the actual turf surface height, not the y=0 floor');
  assert.ok(c.normalUp>.999999&&c.posErr<1e-5,'turf decal follows the real upward surface normal');
  assert.equal(c.depthTest,true);assert.equal(c.depthWrite,false);assert.ok(c.renderOrder>=4);
}
assert.ok(fieldResult.stand,'a destructible grandstand cell is hit at its rendered surface');
assert.ok(fieldResult.stand.added&&fieldResult.stand.visible&&fieldResult.stand.stageTracked&&
  fieldResult.stand.normalDot>.999999&&fieldResult.stand.posErr<1e-5);
assert.equal(fieldResult.stand.depthTest,true);assert.equal(fieldResult.stand.depthWrite,false);assert.ok(fieldResult.stand.renderOrder>=4);
console.log('PASS sports field marks',JSON.stringify({...fieldResult,casts:fieldResult.casts.map(c=>({u:c.u,v:c.v,topY:c.topY,markY:c.markY,normalUp:c.normalUp}))}));

// First field shot must be visible above the layered turf/snow ground.
const fieldIdx=fieldResult.casts.find(c=>c.index!=null).index;
const fieldCrop=await p.evaluate(async idx=>{
  cancelAnimationFrame(game.frameId);
  const V=window.__V,mark=game.rockets.decals[idx].mesh;
  game.camera.position.copy(mark.position).add(V(0,2.0,.05));
  game.camera.lookAt(mark.position);
  game.campus.draw(game.elapsed);
  await game.renderer.backend.device.queue.onSubmittedWorkDone();
  return {x:Math.round(innerWidth/2)-22,y:Math.round(innerHeight/2)-22,width:44,height:44};
},fieldIdx);
const fieldWith=await p.screenshot({clip:fieldCrop});
await p.evaluate(async idx=>{
  game.rockets.decals[idx].mesh.visible=false;
  game.campus.draw(game.elapsed);
  await game.renderer.backend.device.queue.onSubmittedWorkDone();
},fieldIdx);
const fieldWithout=await p.screenshot({clip:fieldCrop});
assert.notDeepEqual(fieldWith,fieldWithout,'first turf/track decal alters framebuffer pixels');
await p.evaluate(idx=>{game.rockets.decals[idx].mesh.visible=true;game.last=performance.now();game.frameId=requestAnimationFrame(game.frame);},fieldIdx);
console.log('PASS first field mark changes framebuffer pixels');

// 13. Detached building debris: GPU and simplified-landed fragments are picked
// at their current instance transform (never part.matrix), marks follow motion
// and retire/reset clean them up. Broken glass keeps its original hidden logic.
const debrisResult = await p.evaluate(()=>{
  const T=RimeGPU.THREE,V=window.__V,o=game.rockets,deb=game.debris;
  const tryHit=(stage,cell,part,matrix)=>{
    const geo=part.node.geometry;
    const bb=geo.boundingBox||(geo.computeBoundingBox(),geo.boundingBox);
    const faces=[
      {p:V(0,0,bb.max.z),n:V(0,0,1)},{p:V(0,0,bb.min.z),n:V(0,0,-1)},
      {p:V(bb.max.x,0,0),n:V(1,0,0)},{p:V(bb.min.x,0,0),n:V(-1,0,0)},{p:V(0,bb.max.y,0),n:V(0,1,0)}
    ];
    const nmat=new T.Matrix3();
    for(const f of faces){
      const wp=f.p.clone().applyMatrix4(matrix);
      nmat.getNormalMatrix(matrix);
      const wn=f.n.clone().applyMatrix3(nmat).normalize();
      const origin=wp.clone().addScaledVector(wn,1.35),dir=wn.clone().negate();
      const hit=o.cast(origin,dir,70);
      if(hit&&hit.debris===true&&hit.stage===stage&&hit.cell===cell&&hit.part===part)return {hit,dir,origin,wp,wn};
    }
    return null;
  };
  const candidates=(skip)=>{
    for(const stage of o.stages)for(const cell of stage.cells){
      if(cell.state!==0||(skip&&skip.has(cell)))continue;
      for(const part of cell.parts){
        if(part.glass||!(part.i>=0)||!part.node?.isInstancedMesh||part.node.geometry?.type!=='BoxGeometry')continue;
        return {stage,cell,part};
      }
    }
    return null;
  };
  const used=new Set();
  let found=null;
  for(let attempt=0;attempt<12&&!found;attempt++){
    const cand=candidates(used);if(!cand)break;used.add(cand.cell);
    const {stage,cell,part}=cand;
    if(!stage.hits)stage.hits=1; // gameplay always opens/registers through impact first
    const batch={owner:stage,cells:[cell],bounds:cell.bounds.clone(),velocity:V(0,.05,0)};
    cell.state=2;
    if(!deb.drop(batch)){cell.state=0;continue}
    const e=deb.large.find(x=>x.batch===batch);
    const pos=[e.p.x,e.p.y-1.4,e.p.z];
    deb.applyLarge(e,pos,[0,0,0,1]);stage.flush();
    const matrix=stage.renderedMatrix(part,new T.Matrix4());
    const r=tryHit(stage,cell,part,matrix);
    if(!r){deb.retire(e,false);stage.reset();continue}
    found={stage,cell,part,batch,e,pos,r,matrix};
  }
  if(!found)return {error:'no detachable fragment shot found'};
  const {stage,cell,part,batch,e,pos,r,matrix}=found;
  const visibleAfterDrop=deb.visibleFragments().includes(batch);
  // Same ray at the stale intact part.matrix pose must not hit this moved part.
  const staleOrigin=r.origin.clone();staleOrigin.y+=1.4;
  const staleHit=o.cast(staleOrigin,r.dir.clone(),70);
  const staleHitsPart=!!staleHit&&staleHit.part===part;
  const before=o.decals.length;
  o.firearm(r.hit,r.dir.clone());
  const mark=o.decals.at(-1),anchor=mark.anchor,z=V(0,0,1).applyQuaternion(mark.mesh.quaternion);
  const expected=r.hit.point.clone().addScaledVector(r.hit.normal,o.markOffset);
  const first={
    added:o.decals.length-before===1,visible:mark.mesh.visible,anchorType:anchor?.type,
    sameMesh:anchor?.mesh===part.node,sameIndex:anchor?.index===part.i,anchorCell:anchor?.cell===cell,
    anchorStage:anchor?.stage===stage,generation:anchor?.generation===stage.generation,
    normalDot:z.dot(r.hit.normal),posErr:mark.mesh.position.distanceTo(expected),
    staleDiff:Math.abs(matrix.elements[13]-part.matrix.elements[13]),
    anchorActual:Math.abs(anchor.matrix[13]-matrix.elements[13])<1e-5,
    depthTest:mark.mesh.material.depthTest,depthWrite:mark.mesh.material.depthWrite,renderOrder:mark.mesh.renderOrder
  };
  // Follow a later debris move through the same instanced transform.
  const beforePos=mark.mesh.position.clone();
  const pos2=[e.p.x+.6,e.p.y-1.15,e.p.z-.45];
  deb.applyLarge(e,pos2,[0,0,0,1]);stage.flush();o.update(1/60);
  const delta=mark.mesh.position.clone().sub(beforePos);
  const movedOk=Math.abs(delta.x-.6)<1e-4&&Math.abs(delta.y-.25)<1e-4&&Math.abs(delta.z+.45)<1e-4;
  const rehit=tryHit(stage,cell,part,stage.renderedMatrix(part,new T.Matrix4()));
  const follow={movedOk,visible:mark.mesh.visible,rehit:!!rehit,rehitSame:!!rehit&&rehit.hit.debris===true&&rehit.hit.part===part};
  // Retire hides the piece and its attached mark.
  deb.retire(e,false);o.update(1/60);
  const retire={hidden:!mark.mesh.visible,listed:deb.visibleFragments().includes(batch)};

  // Simplified landed piece stays indexed and shootable.
  const c2=candidates(used);let simple=null;
  if(c2){
    used.add(c2.cell);
    if(!c2.stage.hits)c2.stage.hits=1;
    const batch2={owner:c2.stage,cells:[c2.cell],bounds:c2.cell.bounds.clone(),velocity:V(0,0,0),chunk:false};
    c2.cell.state=2;
    const droppedSimple=deb.dropSimple(batch2,'test');
    const e2=droppedSimple?deb.simple.find(x=>x.batch===batch2):null;
    if(e2){for(let k=0;k<240&&!e2.landed;k++)deb.updateSimple(1/30)}
    const landed=!!e2&&e2.landed===true;
    const listedLanded=landed&&deb.visibleFragments().includes(batch2);
    let simpleMark=null;
    if(landed){
      const m2=c2.stage.renderedMatrix(c2.part,new T.Matrix4());
      const r2=tryHit(c2.stage,c2.cell,c2.part,m2);
      if(r2){const b=o.decals.length;o.firearm(r2.hit,r2.dir.clone());const mk=o.decals.at(-1);
        simpleMark={added:o.decals.length-b===1,visible:mk.mesh.visible,anchorType:mk.anchor?.type,
          sameMesh:mk.anchor?.mesh===c2.part.node,sameIndex:mk.anchor?.index===c2.part.i};}
    }
    simple={droppedSimple,landed,listedLanded,batchKept:!!e2&&e2.batch===batch2,simpleMark};
  }
  // Full reset/restart cleanup: no marks, pool hidden, fragments gone, cells restored.
  const genBefore=stage.generation;
  deb.reset();o.reset();
  const cleanup={
    decals:o.decals.length,poolVisible:o.markPool.filter(m=>m.visible).length,
    fragments:deb.visibleFragments().length,state:cell.state,restoredY:Math.abs(part.matrix.elements[13]-
      (()=>{const m=new T.Matrix4();part.node.getMatrixAt(part.i,m);return m.elements[13]})())<1e-4,
    genBumped:stage.generation>genBefore,simpleState:c2?c2.cell.state:0,markHidden:!mark.mesh.visible
  };
  return {visibleAfterDrop,staleHitsPart,first,follow,retire,simple,cleanup};
});
assert.ok(!debrisResult.error,debrisResult.error);
assert.ok(debrisResult.visibleAfterDrop,'GPU debris batch is exposed by visibleFragments');
assert.equal(debrisResult.staleHitsPart,false,'moved part is not hittable at its stale intact transform');
assert.ok(debrisResult.first.added&&debrisResult.first.visible&&debrisResult.first.anchorType==='instance');
assert.ok(debrisResult.first.sameMesh&&debrisResult.first.sameIndex&&debrisResult.first.anchorCell&&debrisResult.first.anchorStage);
assert.ok(debrisResult.first.generation&&debrisResult.first.normalDot>.999999&&debrisResult.first.posErr<1e-5);
assert.ok(debrisResult.first.staleDiff>1&&debrisResult.first.anchorActual,'decal attaches to the current instanced transform, not static part.matrix');
assert.equal(debrisResult.first.depthTest,true);assert.equal(debrisResult.first.depthWrite,false);assert.ok(debrisResult.first.renderOrder>=4);
assert.ok(debrisResult.follow.movedOk&&debrisResult.follow.visible&&debrisResult.follow.rehit&&debrisResult.follow.rehitSame,
  'debris decal and raycast follow the moving instance');
assert.ok(debrisResult.retire.hidden&&!debrisResult.retire.listed,'retiring debris hides its mark and drops it from the visible index');
if(debrisResult.simple){
  assert.ok(debrisResult.simple.landed&&debrisResult.simple.listedLanded&&debrisResult.simple.batchKept,
    'landed simplified fragments stay indexed after landing');
  if(debrisResult.simple.simpleMark)assert.ok(debrisResult.simple.simpleMark.added&&debrisResult.simple.simpleMark.visible&&
    debrisResult.simple.simpleMark.anchorType==='instance'&&debrisResult.simple.simpleMark.sameMesh&&
    debrisResult.simple.simpleMark.sameIndex,'landed simplified fragment accepts a decal on its current instance');
}
assert.ok(debrisResult.cleanup.decals===0&&debrisResult.cleanup.poolVisible===0&&debrisResult.cleanup.fragments===0,
  'reset clears debris marks and the visible fragment index');
assert.ok(debrisResult.cleanup.state===0&&debrisResult.cleanup.restoredY&&debrisResult.cleanup.genBumped&&
  debrisResult.cleanup.markHidden&&debrisResult.cleanup.simpleState===0,'building reset restores cells and invalidates debris marks');
console.log('PASS building debris marks',JSON.stringify(debrisResult));

assert.deepEqual(errors,[]);
console.log('PASS all trunk bullet-mark regressions');
await browser.close();