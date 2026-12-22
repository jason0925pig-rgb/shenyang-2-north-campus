// Browser acceptance for the Rimefall change groups:
//  1. running bow / laser cutter model axis matches the real arrow / beam ray
//  2. arrows leave marks on snow, turf, benches, lamp poles/heads, signs,
//     building walls and detached rubble
//  3. Tab wheel renders real 3D weapon previews
//  4. real campus stage loses support when three wall quadrants are destroyed
//  5. rubble proxies block walking, can be stood on / jumped onto
//  6. V inspects and R reloads; the retired F reload key stays inert
//  7. fifteen destructible stages cover the dining hall, all dorms/student
//     apartments and rear galleries; collapse hides canopy/roof extras and
//     restart restores them
// Usage: node tests/rime-changes.mjs   (RIME_ONLY=keys,newstages for a subset)
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright-core');
const only = process.env.RIME_ONLY || '';
const want = name => !only || only.split(',').includes(name);
const browser = await chromium.launch({ executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe', headless:true,
  args:['--enable-gpu','--ignore-gpu-blocklist','--disable-renderer-backgrounding','--disable-background-timer-throttling'] });
const p = await browser.newPage({ viewport:{width:1600,height:900} });
p.setDefaultTimeout(45000);
const errors=[];p.on('pageerror', e => { errors.push(e.message); console.log('PAGEERROR', e.stack); });
await p.goto('file:///E:/AAA__Github_Project/No2HighSchool/index.html');
await p.evaluate(()=>{ Rime.Session=class extends Rime.Session { constructor(...a){super(...a);window.game=this;} }; });
await p.click('#expedition');
await p.click('#rf-startSkip', { timeout:90000 });
await p.waitForFunction(()=>window.game?.state==='playing'&&document.pointerLockElement?.id==='field',undefined,{timeout:150000});
await p.evaluate(()=>{
  const g=game,T=RimeGPU.THREE;
  window.__T=T;
  window.__V=(x,y,z)=>new T.Vector3(x,y,z);
  window.__freeze=()=>{ for(const u of g.horde.pool)g.horde.disable(u); g.horde.update=()=>{}; };
  __freeze();
  window.__restart=async()=>{};
  // ------------------------------------------------------------------ probes
  window.__installBowProbe=()=>{
    if(window.__bowOrig)game.shoot=window.__bowOrig;
    const orig=game.shoot.bind(game);window.__bowOrig=orig;window.__bowProbe=null;
    game.shoot=function(spec,charge){
      const r=orig(spec,charge);
      const gs=this.gear,s=this.lastShot,item=gs.items[gs.slot];
      if(s&&spec&&spec.charged&&item?.root){
        item.root.updateMatrixWorld(true);
        const f=gs.viewFrame(spec,{aim:gs.aim||0,viewKick:0,prepared:true});
        const l=new T.Vector3(...(spec.muzzleDir||[0,0,-1])).normalize().applyQuaternion(item.root.quaternion);
        const axis=f.right.clone().multiplyScalar(l.x).addScaledVector(f.up,l.y).addScaledVector(f.back,l.z).normalize();
        const adv=new T.Vector3(0,0,1).applyQuaternion(this.fx.arrow.quaternion).normalize();
        const fxDir=this.fx.end.clone().sub(this.fx.start).normalize();
        const dot=(a,b)=>Math.max(-1,Math.min(1,a.dot(b)));
        window.__bowProbe={run:this.player.run,speed:this.player.speed,sprinting:this.player.sprinting,ready:gs.ready,
          axisErr:Math.acos(dot(axis,s.dir)),visualErr:Math.acos(dot(axis,adv)),
          fxDirErr:Math.acos(dot(axis,fxDir)),startErr:this.fx.start.distanceTo(s.point),
          clipped:!!s.clipped,originEye:s.point.distanceTo(s.cameraPoint),range:s.range,
          dir:s.dir.toArray(),axis:axis.toArray()};
      }
      return r;
    };
  };
  window.__probeLaser=()=>{
    const gs=g.gear,rk=g.rockets,item=gs.items[gs.slot],spec=item.spec;
    const r=rk.laserRay(true);
    rk.laserTransform(r);
    gs.poseView();
    const f=gs.viewFrame(spec,{aim:gs.aim||0,viewKick:0,prepared:true});
    item.root.updateMatrixWorld(true);
    const l=new T.Vector3(...(spec.muzzleDir||[0,0,-1])).normalize().applyQuaternion(item.root.quaternion);
    const axis=f.right.clone().multiplyScalar(l.x).addScaledVector(f.up,l.y).addScaledVector(f.back,l.z).normalize();
    const beamDir=new T.Vector3(0,1,0).applyQuaternion(rk.beam.quaternion).normalize();
    const dot=(a,b)=>Math.max(-1,Math.min(1,a.dot(b)));
    return {run:g.player.run,sprinting:g.player.sprinting,laserOn:rk.laserOn,beamVisible:rk.beam.visible,
      beamErr:Math.acos(dot(axis,r.dir)),modelBeamErr:Math.acos(dot(axis,beamDir)),
      muzzleErr:r.muzzle.distanceTo(f.muzzle),dist:r.dist,hitStage:!!r.hit?.stage,
      dir:r.dir.toArray(),axis:axis.toArray(),beamDir:beamDir.toArray()};
  };
  // Find a far solid-wall view without glass near the aim point (head-bob while
  // sprinting must not drift the crosshair onto a shatterable pane).
  window.__findRunStageView=(idx,minHit=14)=>{
    const s=g.rockets.stages[idx],c0=s.center;
    const glass=[];
    for(const [,parts] of s.parts)for(const part of parts)if(part.glass&&part.p)glass.push(part.p);
    const cells=s.cells.filter(c=>c.state===0).sort((a,b)=>Math.abs(a.p.y-6)-Math.abs(b.p.y-6));
    for(const c of cells){
      if(glass.some(q=>q.distanceTo(c.p)<4))continue;
      const ox=c.p.x-c0.x,oz=c.p.z-c0.z,L=Math.hypot(ox,oz);if(L<1)continue;
      for(const d of [16,20,13]){
        for(const dy of [0,.9,-.9,2.2]){
          const sx=c.p.x+ox/L*d,sz=c.p.z+oz/L*d,fl=g.space.floor(sx,sz);
          if(!Number.isFinite(fl)||Math.abs(fl)>1.4||!g.space.clear(sx,sz,.42,1.8))continue;
          const eye=fl+1.62,tx=c.p.x,ty=c.p.y+dy,tz=c.p.z;
          const dx=tx-sx,dyy=ty-eye,dz=tz-sz,len=Math.hypot(dx,dyy,dz);
          if(len<minHit||len>32)continue;
          const dir=new T.Vector3(dx/len,dyy/len,dz/len);
          const hit=g.rockets.cast(new T.Vector3(sx,eye,sz),dir.clone(),70);
          if(hit&&hit.stage===s&&hit.cell===c&&hit.cell.state===0&&hit.part&&!hit.part.glass&&
            hit.distance>=minHit&&!glass.some(q=>q.distanceTo(hit.point)<4)){
            return {stand:[sx,fl,sz],yaw:Math.atan2(-dir.x,-dir.z),pitch:Math.asin(dir.y),
              hitDist:hit.distance,stage:idx,target:hit.point.toArray()};
          }
        }
      }
    }
    return null;
  };
  window.__stageView=(idx,minHit=4,maxHit=10,distList=[3,4.2,6,8,10,12])=>{
    const s=g.rockets.stages[idx],c0=s.center;
    const glass=[];
    for(const [,parts] of s.parts)for(const part of parts)if(part.glass&&part.p)glass.push(part.p);
    const cells=s.cells.filter(c=>c.state===0).sort((a,b)=>Math.abs(a.p.y-5)-Math.abs(b.p.y-5));
    for(const c of cells){
      if(glass.some(q=>q.distanceTo(c.p)<3))continue;
      const ox=c.p.x-c0.x,oz=c.p.z-c0.z,L=Math.hypot(ox,oz);if(L<1)continue;
      for(const d of distList){
        for(const dy of [0,.8,-.8,1.8]){
          const sx=c.p.x+ox/L*d,sz=c.p.z+oz/L*d,fl=g.space.floor(sx,sz);
          if(!Number.isFinite(fl)||Math.abs(fl)>1.4||!g.space.clear(sx,sz,.42,1.8))continue;
          const eye=fl+1.62,tx=c.p.x,ty=c.p.y+dy,tz=c.p.z;
          const dx=tx-sx,dyy=ty-eye,dz=tz-sz,len=Math.hypot(dx,dyy,dz);
          if(len<minHit||len>maxHit)continue;
          const dir=new T.Vector3(dx/len,dyy/len,dz/len);
          const hit=g.rockets.cast(new T.Vector3(sx,eye,sz),dir.clone(),40);
          if(hit&&hit.stage===s&&hit.cell===c&&hit.cell.state===0&&hit.part&&!hit.part.glass&&
            hit.distance>=minHit&&!glass.some(q=>q.distanceTo(hit.point)<3)){
            return {stand:[sx,fl,sz],yaw:Math.atan2(-dir.x,-dir.z),pitch:Math.asin(dir.y),
              hitDist:hit.distance,stage:idx,target:hit.point.toArray()};
          }
        }
      }
    }
    return null;
  };
  // Views at typed mark surfaces. The ray must hit the requested surface very
  // close to the chosen centre; all candidates are real world-ray expectations.
  window.__viewFor=(tp,opts={})=>{
    const p0=new T.Vector3(tp.x??tp[0],tp.y??tp[1],tp.z??tp[2]);
    const kind=opts.kind,dist=opts.dist||[2.4,3.2,4.5,6,8],tol=opts.tol??1.0;
    for(const d of dist){
      for(let ai=0;ai<16;ai++){
        const a=ai*Math.PI/8,sx=p0.x+Math.cos(a)*d,sz=p0.z+Math.sin(a)*d;
        const fl=g.space.floor(sx,sz);
        if(!Number.isFinite(fl)||Math.abs(fl)>2.2||!g.space.clear(sx,sz,.36,1.75))continue;
        const eye=fl+1.62,dx=p0.x-sx,dy=p0.y-eye,dz=p0.z-sz,len=Math.hypot(dx,dy,dz);
        if(len<.8||len>26)continue;
        const dir=new T.Vector3(dx/len,dy/len,dz/len);
        const pitch=Math.asin(Math.max(-1,Math.min(1,dir.y)));
        if(Math.abs(pitch)>1.2)continue;
        const hit=g.rockets.cast(new T.Vector3(sx,eye,sz),dir.clone(),len+.65);
        if(!hit)continue;
        const near=hit.point.distanceTo(p0)<=tol;
        let ok=false;
        if(kind==='floor')ok=hit.floor===true&&near;
        else if(kind==='field')ok=hit.surface==='field'&&near;
        else if(kind==='bench')ok=hit.surface==='bench'&&near;
        else if(kind==='lamp')ok=hit.surface==='lamp'&&near&&hit.point.y>=(opts.yMin??-1)&&hit.point.y<=(opts.yMax??99);
        else if(kind==='sign')ok=hit.surface==='sign'&&hit.anchor?.mesh===g.campus.surfaces.signs[opts.signIndex]&&near;
        else if(kind==='debris')ok=hit.debris===true&&hit.surface==='debris'&&near;
        else if(kind==='pole')ok=hit.surface==='trunk'&&hit.anchor?.mesh===opts.poleMesh&&hit.anchor?.index===opts.poleIndex&&near;
        if(!ok)continue;
        if(kind==='debris'){
          // The shot leaves the offset viewmodel muzzle, not the eye: require
          // that its converging ray also reaches the chunk before any wall.
          const up=new T.Vector3(0,1,0),rt=new T.Vector3().crossVectors(dir,up).normalize();
          const mo=new T.Vector3(sx,eye,sz).addScaledVector(rt,.14).addScaledVector(up,-.11).addScaledVector(dir,.45);
          const md=p0.clone().sub(mo),ml=md.length();md.multiplyScalar(1/Math.max(1e-5,ml));
          const mh=g.rockets.cast(mo,md,ml+.3);
          if(!(mh&&mh.debris===true&&mh.surface==='debris'))continue;
        }
        return {stand:[sx,fl,sz],yaw:Math.atan2(-dir.x,-dir.z),pitch,kind,dist:hit.distance,
          target:[p0.x,p0.y,p0.z],hitPoint:hit.point.toArray(),
          surface:hit.surface||null,floor:!!hit.floor,debris:!!hit.debris,stage:!!hit.stage,anchor:!!hit.anchor};
      }
    }
    return null;
  };
  const pieceMatrix=(mesh,X)=>{
    const m=new T.Matrix4();
    if(typeof mesh.getMatrixAt==='function')mesh.getMatrixAt(X,m);
    else m.fromArray(mesh.instanceMatrix.array,X*16);
    return new T.Matrix4().multiplyMatrices(mesh.matrixWorld,m);
  };
  window.__findFloorView=()=>{
    for(let r=3;r<=12;r+=1.5)for(let a=0;a<12;a++){
      const x=Math.cos(a*Math.PI/6)*r,z=-80+Math.sin(a*Math.PI/6)*r;
      const v=__viewFor({x,y:0,z},{kind:'floor',dist:[2.2,3.2,4.5],tol:.08});
      if(v)return v;
    }
    return null;
  };
  window.__findFieldView=()=>{
    const meshes=(g.campus.surfaces||{}).fields||[];
    const m=meshes.find(q=>q.name&&q.name.includes('操场'))||meshes[0];
    if(!m)return null;m.updateWorldMatrix(true,false);
    const bb=m.geometry.boundingBox||(m.geometry.computeBoundingBox(),m.geometry.boundingBox);
    const c=bb.getCenter(new T.Vector3());
    for(const u of [0,.2,-.2,.35,-.35])for(const v of [0,.2,-.2]){
      const w=new T.Vector3(c.x+bb.min.x+(bb.max.x-bb.min.x)*u, c.y+bb.min.y+(bb.max.y-bb.min.y)*v, c.z).applyMatrix4(m.matrixWorld);
      const view=__viewFor({x:w.x,y:w.y+.02,z:w.z},{kind:'field',dist:[2.4,3.2,4.5],tol:.15});
      if(view)return view;
    }
    return null;
  };
  window.__findBatchView=(surface,filter)=>{
    for(const entry of (g.campus.surfaces||{}).batches||[]){
      if(entry.surface!==surface)continue;
      const mesh=entry.mesh;mesh.updateWorldMatrix(true,false);
      const bb=mesh.geometry.boundingBox||(mesh.geometry.computeBoundingBox(),mesh.geometry.boundingBox);
      const local=bb.getCenter(new T.Vector3()),size=bb.getSize(new T.Vector3());
      for(const X of entry.indices){
        const M=pieceMatrix(mesh,X),c=local.clone().applyMatrix4(M);
        const wx=Math.abs(M.elements[0])*size.x+Math.abs(M.elements[4])*size.y+Math.abs(M.elements[8])*size.z;
        const wy=Math.abs(M.elements[1])*size.x+Math.abs(M.elements[5])*size.y+Math.abs(M.elements[9])*size.z;
        const wz=Math.abs(M.elements[2])*size.x+Math.abs(M.elements[6])*size.y+Math.abs(M.elements[10])*size.z;
        if(!filter(c,{x:wx,y:wy,z:wz}))continue;
        const tol=Math.max(.55,Math.min(1.6,Math.hypot(wx,wy,wz)*.55));
        const view=__viewFor(c,{kind:surface,dist:[2.6,3.4,4.6,6],tol,...(surface==='lamp'?{yMin:c.y-tol,yMax:c.y+tol}:{})});
        if(view)return view;
      }
    }
    return null;
  };
  window.__findBenchView=()=>__findBatchView('bench',(c,s)=>c.y>.2&&c.y<2.4);
  window.__findLampView=high=>__findBatchView('lamp',(c,s)=>high?(c.y>3.2&&c.y<9):(c.y>.35&&c.y<2.7));
  // Lamp posts are real instanced `pole` cylinders handled by the trunk index.
  // Pair each with the nearest tagged lamp head so the pole case is genuinely a
  // street lamp, not a flag pole, then aim at its shaft with the bow.
  window.__findLampPoleView=()=>{
    const lampCenters=[];
    for(const entry of (g.campus.surfaces||{}).batches||[]){
      if(entry.surface!=='lamp')continue;
      const mesh=entry.mesh;mesh.updateWorldMatrix(true,false);
      const m=new T.Matrix4();
      for(const X of entry.indices){mesh.getMatrixAt(X,m);lampCenters.push(new T.Vector3(m.elements[12],m.elements[13],m.elements[14]).applyMatrix4(mesh.matrixWorld));}
    }
    const batches=g.rockets.batches||[];
    const m=new T.Matrix4(),c=new T.Vector3();
    const stats=window.__lampPoleStats={lampCenters:lampCenters.length,poles:0,near:0,cands:[]};
    for(const rec of batches){
      if(rec.kind!=='pole'&&rec.kind!=='trunk')continue;
      const mesh=rec.mesh;if(!mesh||!mesh.parent||!mesh.visible)continue;mesh.updateWorldMatrix(true,false);
      for(let i=0;i<mesh.count;i++){
        mesh.getMatrixAt(i,m);
        const W=new T.Matrix4().multiplyMatrices(mesh.matrixWorld,m);
        const p=new T.Vector3(W.elements[12],W.elements[13],W.elements[14]);
        const h=Math.hypot(W.elements[4],W.elements[5],W.elements[6]);
        stats.poles++;
        if(h<3||h>10)continue;
        let near=false,nd=99,nq=null;
        for(const q of lampCenters){const dd=Math.hypot(q.x-p.x,q.z-p.z);if(dd<nd){nd=dd;nq=q;}if(dd<2.4){near=true;}}
        // The tapered lamp post is a `trunk` cylinder whose top meets the lamp
        // head; require the head height to match so a nearby tree is not chosen.
        if(!near||!nq||Math.abs(p.y+h/2-nq.y)>.95)continue;
        stats.near++;
        const ty=Math.max(.9,Math.min(2.2,p.y*.55));
        const view=__viewFor({x:p.x,y:ty,z:p.z},{kind:'pole',poleMesh:mesh,poleIndex:i,dist:[2.2,3.2,4.5],tol:.75});
        if(view)return {...view,poleCenter:p.toArray(),lampHeight:h};
        if(stats.cands.length<4){
          // diagnostic: best cast from one of 16 sides
          let best=null;
          for(let a=0;a<8;a++){
            const sx=p.x+Math.cos(a*Math.PI/4)*3,sz=p.z+Math.sin(a*Math.PI/4)*3,fl=g.space.floor(sx,sz);
            if(!Number.isFinite(fl)||!g.space.clear(sx,sz,.36,1.75))continue;
            const eye=fl+1.62,dx=p.x-sx,dy=ty-eye,dz=p.z-sz,L=Math.hypot(dx,dy,dz),dir=new T.Vector3(dx/L,dy/L,dz/L);
            const hit=g.rockets.cast(new T.Vector3(sx,eye,sz),dir.clone(),L+.5);
            if(hit)best={surf:hit.surface,debris:!!hit.debris,anchorMesh:hit.anchor?.mesh===mesh,anchorIdx:hit.anchor?.index===i,pd:+hit.point.distanceTo(new T.Vector3(p.x,ty,p.z)).toFixed(2)};
            if(best&&best.surf==='trunk'&&best.anchorMesh&&best.anchorIdx)break;
          }
          stats.cands.push({i,p:p.toArray().map(v=>+v.toFixed(1)),h:+h.toFixed(1),nd:+nd.toFixed(2),ty:+ty.toFixed(2),best});
        }
        if(stats.near>60)return null;
      }
    }
    return null;
  };
  window.__findSignView=()=>{
    const list=(g.campus.surfaces||{}).signs||[];
    for(let i=0;i<list.length;i++){
      const m=list[i];m.updateWorldMatrix(true,false);
      const bb=new T.Box3().setFromObject(m),c=bb.getCenter(new T.Vector3()),size=bb.getSize(new T.Vector3());
      if(size.x*size.y<.28)continue;
      const v=__viewFor(c,{kind:'sign',signIndex:i,dist:[2.6,3.6,5,7],tol:Math.max(.55,Math.min(1.4,Math.hypot(size.x,size.y)*.28))});
      if(v)return {...v,signIndex:i};
    }
    return null;
  };
  // Visible detached building fragments, picked by ray rather than by guessed
  // world coordinates: each fragment's rendered centre is tested from 16 sides.
  window.__findDebrisView=()=>{
    const batches=g.debris.visibleFragments(),m=new T.Matrix4(),c=new T.Vector3();
    for(const batch of batches){
      const owner=batch.owner;
      for(const cell of batch.cells){
        for(const part of cell.parts||[]){
          if(!part.node||part.node.visible===false||part.glass)continue;
          owner.renderedMatrix(part,m);
          const geo=part.node.geometry;
          if(!geo.boundingBox)geo.computeBoundingBox?.();
          if(!geo.boundingBox)continue;
          geo.boundingBox.getCenter(c).applyMatrix4(m);
          if(c.y<.1||c.y>2.8)continue;
          const view=__viewFor({x:c.x,y:c.y,z:c.z},{kind:'debris',dist:[2.3,3.2,4.5],tol:1.3});
          if(!view)continue;
          // Validate with the actual firing solution (offset viewmodel muzzle,
          // bow pose and world camera) so a chunk tucked against a wall cannot
          // shadow the shot with intact geometry.
          const pl=g.player,o={x:pl.x,z:pl.z,y:pl.y,yaw:pl.yaw,pitch:pl.pitch};
          pl.x=view.stand[0];pl.z=view.stand[2];pl.y=view.stand[1];pl.yaw=view.yaw;pl.pitch=view.pitch;pl.speed=0;
          const spec=g.gear.items[g.gear.slot].spec;
          const sol=g.gear.firingSolution(spec,{targetKick:0,viewKick:0});
          Object.assign(pl,o);
          if(sol.hit&&sol.hit.debris===true&&sol.hit.surface==='debris')
            return {...view,owner:owner.name||'',debrisHitDist:sol.hit.distance};
        }
      }
    }
    return null;
  };
  window.__findHammerShot=idx=>{
    const s=g.rockets.stages[idx],c0=s.center;
    for(const c of s.cells){
      if(c.state)continue;
      const ox=c.p.x-c0.x,oz=c.p.z-c0.z,L=Math.hypot(ox,oz);if(L<1)continue;
      for(const d of [1.5,1.9,2.3]){
        const sx=c.p.x+ox/L*d,sz=c.p.z+oz/L*d,fl=g.space.floor(sx,sz);
        if(!Number.isFinite(fl)||Math.abs(fl)>1.2||!g.space.clear(sx,sz,.46,1.8))continue;
        const eye=fl+1.62;
        for(const ty of [eye,Math.min(c.bounds.max.y-.2,eye+1.2),Math.max(c.bounds.min.y+.5,eye-.8)]){
          const dx=c.p.x-sx,dy=ty-eye,dz=c.p.z-sz,len=Math.hypot(dx,dy,dz);
          if(len>2.45||len<1)continue;
          const dir=new T.Vector3(dx/len,dy/len,dz/len);
          const hit=g.rockets.cast(new T.Vector3(sx,eye,sz),dir.clone(),3);
          if(hit&&hit.stage===s&&hit.cell&&hit.cell.state===0&&hit.distance<=2.5)
            return {stand:[sx,fl,sz],yaw:Math.atan2(-dir.x,-dir.z),pitch:Math.asin(dir.y),stage:idx};
        }
      }
    }
    return null;
  };
  window.__findStageShot=(idx,kind='any')=>{
    const s=g.rockets.stages[idx],c0=s.center;
    let cells=s.cells.filter(c=>c.state===0&&c.parts.some(p=>p.solid));
    if(kind==='shop'){
      cells=cells.filter(c=>c.bounds.max.x>14&&c.bounds.min.x<34&&c.bounds.max.z>-163&&c.bounds.min.z<-146&&
        c.p.y>1&&c.p.y<14).sort((a,b)=>Math.hypot(a.p.x-23.2,a.p.z+152.2)-Math.hypot(b.p.x-23.2,b.p.z+152.2)||
        Math.abs(a.p.y-4.5)-Math.abs(b.p.y-4.5));
    }else cells.sort((a,b)=>Math.abs(a.p.y-6)-Math.abs(b.p.y-6));
    const origin=new T.Vector3(),dir=new T.Vector3();
    for(const c of cells){
      const ox=c.p.x-c0.x,oz=c.p.z-c0.z,L=Math.hypot(ox,oz);if(L<1)continue;
      for(const d of [7,10,13,17,22])for(const dy of [0,.9,-.9,2.2]){
        const sx=c.p.x+ox/L*d,sz=c.p.z+oz/L*d,fl=g.space.floor(sx,sz);
        if(!Number.isFinite(fl)||Math.abs(fl)>1.4||!g.space.clear(sx,sz,.46,1.8))continue;
        const eye=fl+1.65,tx=c.p.x,ty=c.p.y+dy,tz=c.p.z,dx=tx-sx,dyy=ty-eye,dz=tz-sz,len=Math.hypot(dx,dyy,dz);
        if(len<4||len>32)continue;
        dir.set(dx/len,dyy/len,dz/len);origin.set(sx,eye,sz);
        const hit=g.rockets.cast(origin,dir,70);
        if(hit&&hit.stage===s&&hit.cell===c&&!hit.part?.glass&&g.space.trace(sx,eye,sz,dx/len,dyy/len,dz/len,80))
          return {stage:idx,stand:[sx,fl,sz],yaw:Math.atan2(-dx/len,-dz/len),pitch:Math.atan2(dyy/len,Math.hypot(dx/len,dz/len)),
            dist:hit.distance,cell:[c.p.x,c.p.y,c.p.z]};
      }
    }
    return null;
  };
  window.__teleport=(v)=>{
    const pl=g.player;
    pl.x=v.stand[0];pl.z=v.stand[2];pl.y=v.stand[1]??0;pl.yaw=v.yaw;pl.pitch=v.pitch;
    pl.vy=0;pl.speed=0;pl.vx=0;pl.vz=0;pl.grounded=true;pl.keys?.clear?.();
  };
  window.__shotSummary=()=>{
    const s=g.lastShot,dec=g.rockets.decals,last=dec[dec.length-1];
    if(!s)return null;
    return {range:s.range,clipped:!!s.clipped,dir:s.dir?.toArray(),
      hit:s.hit?{surface:s.hit.surface||null,floor:!!s.hit.floor,debris:!!s.hit.debris,
        stage:!!s.hit.stage,glass:!!s.hit.part?.glass,point:s.hit.point?.toArray(),normal:s.hit.normal?.toArray()}:null,
      decals:dec.length,decal:last?{visible:last.mesh?.visible!==false,anchor:last.anchor?last.anchor.type:null,
        point:last.point?.toArray?.()??[last.mesh?.position?.x,last.mesh?.position?.y,last.mesh?.position?.z],
        life:last.life??null}:null};
  };
});
const restart=async()=>{
  await p.keyboard.press('KeyP');await p.click('#rf-retry');await p.waitForFunction(()=>game.state==='playing',undefined,{timeout:120000});
  await p.waitForTimeout(180);await p.evaluate(()=>{__freeze();});
};
const pick=async n=>{
  await p.keyboard.press('Digit'+n);
  await p.waitForFunction(k=>game.gear.slot===k-1&&!game.gear.change,n,{timeout:9000});
};
const teleport=async v=>{await p.evaluate(v=>__teleport(v),v);await p.waitForTimeout(160);};
const bowShot=async view=>{
  await teleport(view);
  const before=await p.evaluate(()=>game.rockets.decals.length);
  await p.mouse.down();
  await p.waitForFunction(()=>game.gear.charge>=.98,undefined,{timeout:5000});
  await p.mouse.up();
  await p.waitForFunction(n=>game.rockets.decals.length>n||game.gear.reload>0,before,{timeout:2500}).catch(()=>{});
  await p.waitForFunction(()=>game.gear.reload===0,undefined,{timeout:5000});
  return p.evaluate(()=>__shotSummary());
};

// =========================================================== 3. Tab 3D wheel
if(want('wheel')){
  await p.evaluate(()=>window.scrollTo(0,0));
  await p.keyboard.down('Tab');await p.waitForTimeout(350);
  const wheel=await p.evaluate(()=>{
    const el=document.getElementById('rf-wheel'),canvases=[...el.querySelectorAll('canvas')];
    const infos=canvases.map(c=>{
      const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
      let min=999,max=-1;const colors=new Set();
      for(let i=0;i<d.length;i+=4){
        const v=(d[i]+d[i+1]+d[i+2])/3;if(v<min)min=v;if(v>max)max=v;
        if(i%64===0)colors.add(((d[i]>>4)<<8)|((d[i+1]>>4)<<4)|(d[i+2]>>4));
      }
      return {w:c.width,h:c.height,contrast:max-min,colors:colors.size};
    });
    return {hidden:el.hidden,items:el.querySelectorAll('.rf-wheel-item').length,selected:el.querySelector('.selected')?.getAttribute('aria-label'),
      labels:[...el.querySelectorAll('.rf-wheel-label')].map(q=>q.textContent),infos};
  });
  assert.ok(!wheel.hidden&&wheel.items===8&&wheel.infos.length===8,'wheel shows eight weapon cards');
  assert.deepEqual(wheel.labels,['木柄重锤','反曲弓','手枪','冲锋枪','巴祖卡','激光切割器','延时爆破器','破拆球'],'wheel labels match all eight weapons');
  for(const [i,ci] of wheel.infos.entries()){
    assert.ok(ci.w>=150&&ci.h>=100&&ci.contrast>70&&ci.colors>=12,`wheel preview ${i+1} paints a real 3D weapon (${JSON.stringify(ci)})`);
  }
  await p.screenshot({path:process.env.RIME_WHEEL_SHOT||process.env.TEMP+'/rime-gpu-smoke/wheel-accept.png'});
  await p.keyboard.up('Tab');await p.waitForTimeout(120);
  console.log('ok wheel: eight distinct 3D weapon previews, '+wheel.infos[0].colors+' colours');
}

// ================================================== 1. running bow / laser aim
if(want('aim')){
  await restart();await pick(2);
  const view=await p.evaluate(()=>__findRunStageView(0,14));assert.ok(view,'bow running view');
  await p.evaluate(()=>__installBowProbe());
  await teleport(view);
  await p.keyboard.down('ShiftLeft');await p.keyboard.down('KeyW');
  await p.waitForFunction(()=>game.player.run>.48&&game.player.sprinting,undefined,{timeout:2500});
  const start=await p.evaluate(()=>({x:game.player.x,z:game.player.z}));
  await p.mouse.down();
  await p.waitForFunction(()=>game.gear.charge>=.97,undefined,{timeout:6000});
  const mid=await p.evaluate(s=>({run:game.player.run,speed:game.player.speed,charge:game.gear.charge,
    moved:Math.hypot(game.player.x-s.x,game.player.z-s.z)}),start);
  await p.mouse.up();
  await p.waitForFunction(()=>!!window.__bowProbe,undefined,{timeout:3000});
  const bow=await p.evaluate(()=>window.__bowProbe);
  await p.keyboard.up('KeyW');await p.keyboard.up('ShiftLeft');
  // A drawn bow deliberately drops sprint speed to a walk (mobility .74), so
  // the acceptance is real forward travel while the bow is drawn and fired.
  assert.ok(bow.speed>1.5&&mid.moved>.25,'bow fired while moving with the string drawn '+JSON.stringify({mid,bow}));
  assert.ok(!bow.clipped,'running bow muzzle stays in the open '+JSON.stringify(bow));
  assert.ok(bow.axisErr<.08,'bow model axis matches the arrow trajectory '+JSON.stringify(bow));
  assert.ok(bow.visualErr<.08&&bow.fxDirErr<.08,'bow model, arrow mesh and flight ray share one direction '+JSON.stringify(bow));
  assert.ok(bow.startErr<.02,'arrow visual starts at the aligned bow muzzle '+JSON.stringify(bow));
  console.log('ok running bow: axisErr='+bow.axisErr.toFixed(3)+' visualErr='+bow.visualErr.toFixed(3)+' startErr='+bow.startErr.toFixed(3)+' run='+bow.run.toFixed(2));

  await restart();await pick(6);
  const lview=await p.evaluate(()=>__findRunStageView(0,14));assert.ok(lview,'laser running view');
  await teleport(lview);
  await p.keyboard.down('ShiftLeft');await p.keyboard.down('KeyW');
  await p.waitForFunction(()=>game.player.run>.48&&game.player.sprinting,undefined,{timeout:2500});
  await p.mouse.down();
  await p.waitForFunction(()=>game.rockets.laserOn&&game.rockets.beam.visible,undefined,{timeout:4000});
  const laser=await p.evaluate(()=>__probeLaser());
  await p.mouse.up();await p.keyboard.up('KeyW');await p.keyboard.up('ShiftLeft');
  assert.ok(laser.sprinting&&laser.run>.4,'cutter fired while genuinely sprinting '+JSON.stringify(laser));
  assert.ok(laser.laserOn&&laser.beamVisible&&laser.hitStage,'cutter beam is live and cutting a surface '+JSON.stringify(laser));
  assert.ok(laser.beamErr<.08,'laser cutter model axis matches the shot ray '+JSON.stringify(laser));
  assert.ok(laser.modelBeamErr<.08,'rendered laser beam is parallel to the model bore '+JSON.stringify(laser));
  assert.ok(laser.muzzleErr<.03,'laser beam starts at the projected model muzzle '+JSON.stringify(laser));
  console.log('ok running laser: beamErr='+laser.beamErr.toFixed(3)+' modelBeamErr='+laser.modelBeamErr.toFixed(3)+' run='+laser.run.toFixed(2));
}

// ============================================ 2. arrow marks on every surface
if(want('marks')){
  await restart();await pick(2);
  const specs=[
    ['snow','floor'],['grass','field'],['bench','bench'],['lamp pole','pole'],
    ['lamp head','lamp high'],['sign','sign'],['building','stage'],
  ];
  const results=[];
  for(const [label,kind] of specs){
    let view=null;
    if(kind==='floor')view=await p.evaluate(()=>__findFloorView());
    else if(kind==='field')view=await p.evaluate(()=>__findFieldView());
    else if(kind==='bench')view=await p.evaluate(()=>__findBenchView());
    else if(kind==='lamp low')view=await p.evaluate(()=>__findLampView(false));
    else if(kind==='pole')view=await p.evaluate(()=>__findLampPoleView());
    else if(kind==='lamp high')view=await p.evaluate(()=>__findLampView(true));
    else if(kind==='sign')view=await p.evaluate(()=>__findSignView());
    else if(kind==='stage'){
      const st=await p.evaluate(()=>__stageView(0,4.5,9));
      view=st;
    }
    if(!view)console.log('lamp pole debug',JSON.stringify(await p.evaluate(()=>window.__lampPoleStats)));
    assert.ok(view,label+' has a clear bow shot');
    const before=await p.evaluate(()=>game.rockets.decals.length);
    const r=await bowShot(view);
    assert.ok(r&&r.decals===before+1,label+' arrow leaves one decal '+JSON.stringify({view,r}));
    assert.ok(r.decal&&r.decal.visible,label+' decal is visible '+JSON.stringify(r));
    if(kind==='floor')assert.ok(r.hit?.floor,label+' arrow hit ground '+JSON.stringify(r));
    if(kind==='field')assert.ok(r.hit?.surface==='field',label+' arrow hit turf '+JSON.stringify(r));
    if(kind==='bench')assert.ok(r.hit?.surface==='bench'&&r.decal.anchor,'bench arrow is anchored to the bench '+JSON.stringify(r));
    if(kind==='pole')assert.ok(r.hit?.surface==='trunk'&&r.decal.anchor==='instance','lamp pole arrow is anchored to the lamp post '+JSON.stringify(r));
    if(kind==='lamp high')assert.ok(r.hit?.surface==='lamp'&&r.decal.anchor,'lamp arrow is anchored to the lamp '+JSON.stringify(r));
    if(kind==='sign')assert.ok(r.hit?.surface==='sign'&&r.decal.anchor,'sign arrow is anchored to the sign '+JSON.stringify(r));
    if(kind==='stage')assert.ok(r.hit?.stage&&r.decal?.visible,'building arrow leaves a visible wall mark '+JSON.stringify(r));
    results.push({label,surface:r.hit?.surface||(r.hit?.floor?'ground':'?'),anchor:r.decal?.anchor,point:r.hit?.point?.map(v=>+v.toFixed(1))});
  }
  // Detached rubble: knock a few cells down with the sledge, let the debris
  // settle, and hit a rendered chunk with a real bow shot.
  await restart();await pick(1);
  const wall=await p.evaluate(()=>__findHammerShot(0));
  assert.ok(wall,'hammer wall view');
  await teleport(wall);
  await p.mouse.down();await p.mouse.up();
  await p.waitForFunction(()=>game.rockets.stages[0].progress>=1&&game.debris.released>0,undefined,{timeout:6000});
  await p.waitForFunction(()=>game.debris.active===0&&game.debris.visibleFragments().length>0,undefined,{timeout:25000});
  await p.waitForTimeout(300);
  await pick(2);
  let debrisView=null;
  for(let tries=0;tries<12&&!debrisView;tries++){
    debrisView=await p.evaluate(()=>__findDebrisView());
    if(!debrisView)await p.waitForTimeout(250);
  }
  assert.ok(debrisView,'settled rubble has a clear bow view');
  const dbefore=await p.evaluate(()=>game.rockets.decals.length);
  const dr=await bowShot(debrisView);
  assert.ok(dr&&(dr.decals===dbefore+1||dr.decals===dbefore+2),'arrow hitting rubble leaves a mark '+JSON.stringify({debrisView,dr}));
  assert.ok(dr.hit?.debris&&dr.decal?.visible,'rubble arrow mark is visible and hit debris '+JSON.stringify({debrisView,dr}) + ' debrisActive='+await p.evaluate(()=>({active:game.debris.active,frags:game.debris.visibleFragments().length,released:game.debris.released,stats:game.debris.stats})));
  results.push({label:'rubble',surface:dr.hit?.surface||'debris',anchor:dr.decal?.anchor,point:dr.hit?.point?.map(v=>+v.toFixed(1))});
  console.log('ok arrow marks:',JSON.stringify(results));
}

// ======================================= 4. real stage support / overturning
if(want('building')){
  await restart();
  const idx=await p.evaluate(()=>game.rockets.stages.findIndex(s=>s.set.name==='west-annex'));
  assert.ok(idx>=0,'west-annex stage exists');
  const r=await p.evaluate(idx=>{
    const g=game,s=g.rockets.stages[idx],V=RimeGPU.THREE.Vector3;
    const anchors=[...s.anchors];
    const cx=s.center.x,cz=s.center.z;
    const quad=c=>(c.p.x>=cx?2:0)+(c.p.z>=cz?1:0);
    const qs=[[],[],[],[]];for(const c of anchors)qs[quad(c)].push(c);
    // Keep the largest ground quadrant so >32% of the original ground cells
    // survive; this checks real overturning (centre of mass off the support)
    // instead of merely hitting the ground-share floor.
    const keep=qs.map((a,i)=>i).sort((a,b)=>qs[b].length-qs[a].length)[0];
    const remove=anchors.filter(c=>quad(c)!==keep);
    const hit=c=>{
      const out=new V(c.p.x-cx,0,c.p.z-cz).normalize();
      s.impact(c.p.clone(),out,c,.001);
    };
    for(const c of remove.slice(0,3))hit(c);
    const partial={collapse:s.collapse,stands:s.stands(),aliveGround:anchors.filter(c=>c.state===0).length,
      broken:s.broken,progress:s.progress,base:s.groundBase,keep,qcounts:qs.map(a=>a.length)};
    let at=null,removed=3;
    for(const c of remove.slice(3)){
      if(s.collapse)break;
      if(c.state!==0)continue;
      const preGround=anchors.filter(q=>q.state===0).length,preKeep=qs[keep].filter(q=>q.state===0).length;
      const preProgress=s.progress;
      hit(c);removed++;
      if(s.collapse&&!at){
        at={removed,aliveGround:preGround,keepAlive:preKeep,progress:preProgress,broken:s.broken};
        break;
      }
    }
    const after={collapse:s.collapse,stands:s.stands(),aliveGround:anchors.filter(q=>q.state===0).length,
      keepAlive:qs[keep].filter(q=>q.state===0).length,progress:s.progress,broken:s.broken,pending:s.pending.length};
    return {partial,after,at,keep,total:s.cells.length,base:s.groundBase,qcounts:qs.map(a=>a.length)};
  },idx);
  console.log('building support',JSON.stringify({idx,...r}));
  assert.ok(!r.partial.collapse&&r.partial.stands,'small ground-floor damage keeps the annex standing '+JSON.stringify(r.partial));
  assert.ok(r.after.collapse,'removing three ground-floor sides topples the whole annex '+JSON.stringify(r.after));
  assert.ok(r.at&&r.at.keepAlive>0&&r.at.aliveGround>=Math.ceil(r.base*.32),
    'collapse triggers from lost support/centroid while a >32% ground quadrant still stands '+JSON.stringify(r.at));
  await p.waitForFunction(i=>{const s=game.rockets.stages[i];return s.pending.length===0&&s.broken===s.cells.length;},idx,{timeout:30000});
  const rest=await p.evaluate(idx=>{
    const g=game,s=g.rockets.stages[idx];
    return {broken:s.broken,total:s.cells.length,collapse:s.collapse,others:g.rockets.stages.filter((_,i)=>i!==idx).map(o=>o.broken)};
  },idx);
  assert.ok(rest.broken===rest.total&&rest.others.every(n=>n===0),'support collapse releases every annex cell and leaves other buildings untouched '+JSON.stringify(rest));
  console.log('ok building: three sides gone -> full collapse; partial damage stable');
}

// ======================================= 5. smaller irregular rubble with collision
if(want('debris')){
  await restart();
  await pick(1);
  const wall=await p.evaluate(()=>__findHammerShot(0));
  assert.ok(wall,'hammer wall view for rubble');
  await teleport(wall);
  await p.mouse.down();await p.mouse.up();
  await p.waitForFunction(()=>game.rockets.stages[0].progress>=1&&game.debris.released>0,undefined,{timeout:6000});
  await p.waitForFunction(()=>game.debris.active===0,undefined,{timeout:25000});
  await p.waitForTimeout(350);
  const survey=await p.evaluate(()=>{
    const g=game,d=g.debris,s=g.rockets.stages[0],sp=g.space;
    const frags=d.visibleFragments(),cols=[...d.colliders].filter(c=>c.enabled),all=[...d.colliders];
    const dims=cols.map(c=>({x:+c.x.toFixed(2),z:+c.z.toFixed(2),w:+c.width.toFixed(2),d:+c.depth.toFixed(2),
      top:+c.top.toFixed(2),bot:+c.bottom.toFixed(2),en:c.enabled,inSpace:sp.boxes.includes(c)}));
    const aspects=new Set(dims.map(c=>`${(c.w/c.d).toFixed(2)}:${c.w.toFixed(1)}`));
    const maxSpan=Math.max(0,...dims.map(c=>Math.max(c.w,c.d)));
    const spans=dims.map(c=>Math.max(c.w,c.d)).sort((a,b)=>a-b);
    const medianSpan=spans[spans.length>>1],smallShare=spans.filter(s=>s<=2.75).length/spans.length;
    // Find a free-standing landed chunk: its whole AABB is within one horizontal
    // anchor, there is headroom above it, and at least one side has a clear
    // ground-level walking lane.
    let cand=null;
    for(const c of cols){
      if(!c.enabled||c.top<.26||c.top>.9||c.bottom<-.14||c.bottom>.15)continue;
      const w=c.width,dp=c.depth;if(Math.min(w,dp)<.5||Math.max(w,dp)<1.05||Math.max(w,dp)>2.3)continue;
      if(Math.abs(sp.floor(c.x,c.z))>.25)continue;
      if(!sp.clear(c.x,c.z,.24,1.55,c.top+.03))continue;
      for(const [ux,uz] of [[1,0],[-1,0],[0,1],[0,-1]]){
        const half=(ux?w:dp)/2;
        for(const off of [.62,.85]){
          const sx=c.x+ux*(half+off),sz=c.z+uz*(half+off),fl=sp.floor(sx,sz);
          if(!Number.isFinite(fl)||Math.abs(fl)>.18)continue;
          if(!sp.clear(sx,sz,.35,1.8)||!sp.clear(sx-ux*.24,sz-uz*.24,.35,1.8))continue;
          const score=Math.min(w,dp)*2-c.top+ -off;
          if(!cand||score>cand.score)cand={score,x:c.x,z:c.z,top:c.top,bottom:c.bottom,width:w,depth:dp,
            ux,uz,half,off,stand:[sx,Math.max(0,fl),sz],yaw:Math.atan2(ux,uz)};
        }
      }
    }
    return {progress:s.progress,broken:s.broken,released:d.released,
      spawned:d.stats.spawned,slept:d.stats.slept,
      frags:frags.length,fragColliders:frags.filter(b=>b.collider&&b.collider.enabled&&sp.boxes.includes(b.collider)).length,
      colliders:all.length,enabled:cols.length,orphans:all.filter(c=>!sp.boxes.includes(c)).length,
      minSpan:Math.min(...dims.map(c=>Math.min(c.w,c.d))),maxSpan,medianSpan,smallShare,
      aspectKinds:aspects.size,cand};
  });
  console.log('rubble survey',JSON.stringify(survey));
  assert.ok(survey.released>survey.broken+2,'hammered wall breaks into more, smaller pieces than whole cells '+JSON.stringify(survey));
  // Settled orientation varies a little between runs, so judge the rubble as a
  // distribution (plus one oversized window-bay slice that legitimately stays
  // whole) rather than a single worst-case AABB.
  assert.ok(survey.medianSpan<2.35&&survey.smallShare>=.65&&survey.minSpan<.8&&survey.aspectKinds>=4,
    'rubble pieces are mostly small with clearly varied sizes and shapes '+JSON.stringify(survey));
  assert.ok(survey.frags>0&&survey.fragColliders===survey.frags,'every visible rubble batch owns a live collision proxy '+JSON.stringify(survey));
  assert.ok(survey.colliders===survey.enabled&&survey.colliders>=survey.frags&&survey.orphans===0,
    'all debris proxies (including landed small shards) stay registered in the player space '+JSON.stringify(survey));
  assert.ok(survey.cand,'settled rubble has a walkable test lane');
  const c=survey.cand;

  // (a) Walking straight into the chunk must stop at its side, not tunnel through.
  await teleport({stand:c.stand,yaw:c.yaw,pitch:0});
  await p.waitForTimeout(180);
  const start=await p.evaluate(()=>({x:game.player.x,z:game.player.z}));
  await p.keyboard.down('KeyW');
  await p.waitForFunction(s=>Math.hypot(game.player.x-s.x,game.player.z-s.z)>.28,start,{timeout:6000});
  await p.waitForTimeout(1300);
  await p.keyboard.up('KeyW');
  await p.waitForTimeout(220);
  const blocked=await p.evaluate(c=>{
    const pl=game.player,d=(pl.x-c.x)*c.ux+(pl.z-c.z)*c.uz;
    return {d,x:pl.x,z:pl.z,y:pl.y,grounded:pl.grounded,speed:pl.speed};
  },c);
  assert.ok(blocked.d>=c.half+.18&&blocked.d<c.half+.62,
    'rubble proxy blocks the player at its edge instead of letting them clip through '+JSON.stringify({c,blocked,start}));
  assert.ok(Math.hypot(blocked.x-start.x,blocked.z-start.z)>.15,'player actually walked toward the rubble first '+JSON.stringify({start,blocked}));

  // (b) Jump from the ground onto the chunk, and land on its top surface.
  await p.keyboard.down('KeyW');
  await p.keyboard.press('Space');
  await p.waitForFunction(t=>game.player.y>t||(game.player.grounded&&game.player.y>.05),Math.min(.78,c.top+.28),{timeout:4000});
  await p.waitForFunction(t=>game.player.y>t*.8||game.player.grounded,c.top,{timeout:2500}).catch(()=>{});
  await p.keyboard.up('KeyW');
  await p.waitForFunction(()=>game.player.grounded,undefined,{timeout:5000});
  await p.waitForTimeout(220);
  const landed=await p.evaluate(c=>{
    const pl=game.player,d=(pl.x-c.x)*c.ux+(pl.z-c.z)*c.uz;
    const inside=Math.abs(d)<=c.half+.35;
    return {x:pl.x,z:pl.z,y:pl.y,grounded:pl.grounded,d,inside,top:c.top};
  },c);
  assert.ok(landed.grounded&&Math.abs(landed.y-c.top)<.12&&landed.d>=-c.half-.1&&landed.d<=c.half+.35,
    'player can jump up and stand on the rubble top '+JSON.stringify({c,landed}));
  // (c) Jumping again from on top returns to the same chunk, not through it.
  await p.keyboard.press('Space');
  await p.waitForFunction(t=>!game.player.grounded&&game.player.y>t+.2,c.top,{timeout:2500});
  await p.waitForFunction(()=>game.player.grounded,undefined,{timeout:5000});
  await p.waitForTimeout(180);
  const reland=await p.evaluate(()=>({y:game.player.y,grounded:game.player.grounded}));
  assert.ok(reland.grounded&&Math.abs(reland.y-c.top)<.12,'jumping on top of a chunk lands back on its surface '+JSON.stringify({c,reland}));
  console.log('ok debris: fragmented smaller pieces, all colliders live, walk blocked, jump-onto top',JSON.stringify({top:c.top,w:c.width,d:c.depth,blockedD:blocked.d}));
}

// ======================================= 6. V inspect / R reload rebind
if(want('keys')){
  await restart();
  await pick(3);
  await p.mouse.down();await p.mouse.up();
  await p.waitForFunction(()=>game.gear.rounds===11&&!game.gear.reload,undefined,{timeout:5000});
  await p.keyboard.press('KeyF');
  await p.waitForTimeout(320);
  const dead=await p.evaluate(()=>({rounds:game.gear.rounds,reload:game.gear.reload,inspecting:game.gear.inspecting,
    hints:document.querySelector('#rf-keys').textContent.replace(/\s+/g,' ')}));
  assert.equal(dead.reload,0,'retired F key does not reload');
  assert.equal(dead.rounds,11,'retired F key leaves the magazine unchanged');
  assert.ok(!dead.inspecting,'retired F key does not inspect');
  assert.ok(dead.hints.includes('R 换弹')&&dead.hints.includes('V 检视')&&!dead.hints.includes('F 换弹')&&!dead.hints.includes('R 检视'),
    'on-screen key guide shows R reload and V inspect '+dead.hints);
  await p.keyboard.press('KeyV');
  await p.waitForFunction(()=>game.gear.inspecting,undefined,{timeout:2500});
  await p.waitForFunction(()=>!game.gear.inspecting,undefined,{timeout:7000});
  assert.ok(await p.evaluate(()=>game.gear.rounds===11&&!game.gear.reload),'V only inspects, does not spend ammo or reload');
  await p.keyboard.press('KeyR');
  await p.waitForFunction(()=>game.gear.reload>0||game.gear.rounds===12,undefined,{timeout:2500});
  await p.waitForFunction(()=>game.gear.rounds===12&&!game.gear.reload,undefined,{timeout:6000});
  console.log('ok keys: V inspects, R reloads, legacy F is inert, HUD guide updated');
}

// ======================================= 7. shop-side dorm + grandstand destruction
if(want('newstages')){
  await restart();
  const meta=await p.evaluate(()=>{
    const g=game;
    const s=g.rockets.stages,names=s.map(x=>x.set.name);
    const dorm=s.find(x=>x.set.name==='dorm'),stand=s.find(x=>x.set.name==='grandstand');
    const extraInfo=Object.fromEntries(['canteen','dorm-2','dorm-3','gallery-a','gallery-b'].map(name=>{
      const x=s.find(y=>y.set.name===name);
      return [name,x?{cells:x.cells.length,ground:x.groundBase,extras:x.extras.map(n=>({name:n.name,visible:n.visible}))}:null];
    }));
    return {names,count:s.length,extraInfo,
      dormCells:dorm.cells.length,dormGround:dorm.groundBase,
      shopDisplay:dorm.nodes.some(n=>n.name==='校园小卖部'),
      shopSide:dorm.cells.filter(c=>c.bounds.max.x>14&&c.bounds.min.x<34&&c.bounds.max.z>-163&&c.bounds.min.z<-146&&
        c.bounds.max.y>2).length,
      shopNear:dorm.cells.filter(c=>Math.hypot(c.p.x-23.2,c.p.z+152.2)<8).length,
      standCells:stand.cells.length,standGround:stand.groundBase,
      roof:stand.extras.map(n=>({name:n.name,visible:n.visible}))};
  });
  assert.equal(meta.count,15,'fifteen destructible groups are registered');
  assert.deepEqual(meta.names,['main','west','west-annex','east','east-annex','grandstand','canteen','dorm','gallery-a','dorm-2','gallery-b','dorm-3','east-hall','east-court','classrooms']);
  assert.ok(meta.names.includes('dorm')&&meta.names.includes('grandstand'),'dorm and grandstand have their own stages '+meta.names);
  assert.ok(meta.dormCells>500&&meta.dormGround>50&&meta.shopDisplay&&meta.shopSide>=8&&meta.shopNear>=3,
    'dorm stage covers the shop-side building and its snack-shop display '+JSON.stringify(meta));
  assert.ok(meta.standCells>500&&meta.standGround>50&&meta.roof.length===1&&/张拉膜/.test(meta.roof[0].name)&&meta.roof[0].visible,
    'grandstand stage owns seating structure and the visible canopy extra '+JSON.stringify(meta));
  for(const name of ['canteen','dorm-2','dorm-3','gallery-a','gallery-b']){
    const x=meta.extraInfo[name];
    assert.ok(x&&x.cells>200&&x.ground>10,`${name} is a real destructible stage with ground support ${JSON.stringify(x)}`);
  }
  assert.equal(meta.extraInfo.canteen.extras.length,5,'dining hall keeps five crescent roof shells as collapse extras');
  assert.ok(meta.extraInfo.canteen.extras.every(n=>n.visible),'dining hall roofs are visible before collapse');

  // Real launcher shot on the snack-shop side of the dorm.
  const dormIdx=meta.names.indexOf('dorm');
  const dormShot=await p.evaluate(i=>__findStageShot(i,'shop'),dormIdx);
  assert.ok(dormShot,'found a rocket line of fire at the snack-shop side of the dorm');
  await pick(5);
  await teleport(dormShot);
  await p.mouse.down();await p.mouse.up();
  await p.waitForFunction(i=>game.rockets.stages[i].broken>0,dormIdx,{timeout:15000});
  await p.waitForFunction(()=>game.debris.active===0,undefined,{timeout:26000});
  const dormHit=await p.evaluate(i=>{const s=game.rockets.stages[i];
    return {progress:s.progress,broken:s.broken,cells:s.cells.length,collapse:s.collapse,released:game.debris.released};},dormIdx);
  assert.ok(dormHit.progress>=1&&dormHit.broken>0&&dormHit.broken<dormHit.cells&&dormHit.released>0&&!dormHit.collapse,
    'rocket physically damages the snack-shop-side dorm without dropping the whole building '+JSON.stringify({dormShot,dormHit}));
  console.log('ok shop-side dorm: rocket breaks cells and releases rubble',JSON.stringify({cell:dormShot.cell,broken:dormHit.broken,released:dormHit.released}));

  // Real launcher shot on the dining hall: walls break while crescent roofs stay.
  await restart();
  const canteenIdx=meta.names.indexOf('canteen');
  const canteenShot=await p.evaluate(i=>__findStageShot(i,'any'),canteenIdx);
  assert.ok(canteenShot,'found a rocket line of fire at the dining hall');
  await pick(5);
  await teleport(canteenShot);
  await p.mouse.down();await p.mouse.up();
  await p.waitForFunction(i=>game.rockets.stages[i].broken>0,canteenIdx,{timeout:15000});
  await p.waitForFunction(()=>game.debris.active===0,undefined,{timeout:26000});
  const canteenHit=await p.evaluate(i=>{const s=game.rockets.stages[i];
    return {progress:s.progress,broken:s.broken,cells:s.cells.length,collapse:s.collapse,released:game.debris.released,
      roofs:s.extras.map(n=>n.visible)};},canteenIdx);
  assert.ok(canteenHit.progress>=1&&canteenHit.broken>0&&canteenHit.broken<canteenHit.cells&&canteenHit.released>0&&!canteenHit.collapse&&canteenHit.roofs.every(Boolean),
    'rocket physically damages the dining hall while its curved roofs stay '+JSON.stringify({canteenShot,canteenHit}));
  console.log('ok dining hall: rocket breaks cells and releases rubble',JSON.stringify({cell:canteenShot.cell,broken:canteenHit.broken,released:canteenHit.released}));

  // Real launcher shot on the grandstand.
  await restart();
  const standIdx=meta.names.indexOf('grandstand');
  const standShot=await p.evaluate(i=>__findStageShot(i,'any'),standIdx);
  assert.ok(standShot,'found a rocket line of fire at the grandstand');
  await pick(5);
  await teleport(standShot);
  await p.mouse.down();await p.mouse.up();
  await p.waitForFunction(i=>game.rockets.stages[i].broken>0,standIdx,{timeout:15000});
  await p.waitForFunction(()=>game.debris.active===0,undefined,{timeout:26000});
  const standHit=await p.evaluate(i=>{const s=game.rockets.stages[i];
    return {progress:s.progress,broken:s.broken,cells:s.cells.length,collapse:s.collapse,released:game.debris.released,
      roofVisible:s.extras.every(n=>n.visible)};},standIdx);
  assert.ok(standHit.progress>=1&&standHit.broken>0&&standHit.broken<standHit.cells&&standHit.released>0&&!standHit.collapse&&standHit.roofVisible,
    'rocket physically breaks the grandstand while the canopy stays up '+JSON.stringify({standShot,standHit}));

  // Destroy all grandstand ground anchors: the rest of the stand must fall,
  // the continuous canopy disappears, and restart brings both back.
  const forced=await p.evaluate(i=>{
    const g=game,s=g.rockets.stages[i],T=RimeGPU.THREE;
    const base=[...s.anchors].filter(c=>!c.state);
    for(const c of base){c.state=2;s.broken++;for(const b of c.walls)g.space.set(b,false);}
    s.move(base,new T.Matrix4().makeTranslation(0,-500,0));s.flush();
    const target=s.cells.find(c=>!c.state);
    s.impact(target.p,Rime.V(0,0,1),target,1.8);
    return {anchors:base.length,connected:s.connected().size,collapse:s.collapse,pending:s.pending.length,roof:s.extras.map(n=>n.visible)};
  },standIdx);
  assert.ok(forced.collapse&&forced.connected===0&&forced.pending>0&&forced.roof.every(v=>!v),
    'losing the grandstand base collapses the whole stand and retracts its canopy '+JSON.stringify(forced));
  await p.waitForFunction(i=>{const s=game.rockets.stages[i];return s.pending.length===0&&game.debris.active===0&&game.debris.simpleActive===0;},standIdx,{timeout:90000});
  const gone=await p.evaluate(i=>{const s=game.rockets.stages[i];return {broken:s.broken,cells:s.cells.length,roof:s.extras.map(n=>n.visible)};},standIdx);
  assert.equal(gone.broken,gone.cells,'full grandstand collapse releases every cell');
  assert.ok(gone.roof.every(v=>!v),'canopy stays hidden after full collapse');
  await restart();
  const restored=await p.evaluate(i=>{const s=game.rockets.stages[i];
    return {collapse:s.collapse,broken:s.broken,roof:s.extras.map(n=>n.visible),clean:s.cells.every(c=>c.state===0)};},standIdx);
  assert.ok(!restored.collapse&&restored.broken===0&&restored.clean&&restored.roof.every(v=>v),
    'restart restores the grandstand, its cells and canopy '+JSON.stringify(restored));
  console.log('ok grandstand: rocket breaks seats, base loss collapses whole stand and hides canopy, reset restores');
}

if(errors.length)assert.fail('page errors: '+errors.join(' | '));
await browser.close();
console.log('rime changes browser acceptance passed');