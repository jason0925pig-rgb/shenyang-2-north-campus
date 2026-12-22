(function(R,T){
  "use strict";

  const UP=R.V(0,1,0);
  const TA=R.V(), TB=R.V(), TC=R.V(), TD=R.V();
  const LASER_REACH=52, LASER_MAX_VISUAL_CAST=.034, LASER_CUT_TOL=.16;
  const LASER_STROKE_STEP=.24, LASER_STROKE_MAX=12;

  // Two-tone pooled bullet mark: a dark hole with a pale chipped rim and a
  // softer surface scuff. It reads on both dark and pale low-light walls and
  // remains an ordinary depth-tested surface decal.
  function makeMarkGeometry(){
    const segments=18, radii=[.45,.55,.65,.80,.925];
    const shades=[
      [.015,.012,.011], // deep core
      [.009,.008,.008], // core lip
      [.78,.71,.62],    // pale chipped rim: contrast on dark surfaces
      [.26,.21,.17],    // dusty scrape
      [.07,.055,.046],  // faint outer soot
    ];
    const pos=[0,0,0], col=[...shades[0]], idx=[];
    for(let r=0;r<radii.length;r++)for(let i=0;i<segments;i++){
      const a=i/segments*Math.PI*2;
      let rad=radii[r];
      if(r===2)rad+=.04*Math.sin(a*5+.6)+.022*Math.sin(a*9);
      else if(r===3)rad+=.03*Math.sin(a*4+1.2);
      else if(r===4)rad+=.045*Math.sin(a*3+.4)+.025*Math.sin(a*7+2);
      pos.push(Math.cos(a)*rad*.049,Math.sin(a)*rad*.049,(r===4?.00015:0));
      col.push(...shades[r]);
    }
    for(let i=0;i<segments;i++)idx.push(0,1+i,1+(i+1)%segments);
    for(let r=0;r<radii.length-1;r++)for(let i=0;i<segments;i++){
      const a=1+r*segments+i, b=1+r*segments+(i+1)%segments;
      const c=1+(r+1)*segments+i, d=1+(r+1)*segments+(i+1)%segments;
      idx.push(a,c,d,a,d,b);
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(col,3));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    return geo;
  }

  class Ordnance {
    constructor(game){
      this.game=game;
      this.stages=game.campus.stages.map((set,i)=>new R.Building(game,set,i));
      this.originalBoxes=game.space.boxes.length;
      this.ray=new T.Raycaster();
      this.ray.near=0;this.ray.far=Infinity;
      this.projectiles=[];
      this.cursor=0;
      this.decals=[];
      this.markCapacity=192;
      this.markPool=[];this.freeMarks=[];
      this.markOffset=.007;
      this.markZ=R.V(0,0,1);
      this.tmpMat=new T.Matrix4();this.tmpMat2=new T.Matrix4();this.tmpInv=new T.Matrix4();
      this.tmpNormal=new T.Matrix3();this.anchorPoint=R.V();this.anchorNormal=R.V();
      this.probe=new T.Mesh();this.probe.matrixAutoUpdate=false;
      this.hits=[];
      this.grid=new Map();this.gridCell=12;this.batches=[];this.batchCount=-1;this.trunkMeshCount=-1;
      this.markMaterial=new T.MeshBasicMaterial({color:0xffffff,vertexColors:true,toneMapped:false,
        transparent:true,depthWrite:false});
      this.markGeometry=makeMarkGeometry();
      // Real tree/limb surfaces supplied by campus.js: base-scene trunk/pole
      // InstancedMeshes, entrance-tree bark/snow meshes, and the walk-only
      // barriers that tree() added to the navigation space.
      const trunk=game.campus.trunks||{batches:[],meshes:[],barriers:[]};
      this.trunkBatches=trunk.batches||[];
      this.trunkMeshes=trunk.meshes||[];
      this.treeBarriers=new Set();
      if(trunk.barriers?.length){
        const key=b=>[b[0],b[1],b[2],b[3]].map(v=>v.toFixed(3)).join(',');
        const keys=new Set(trunk.barriers.map(key));
        for(const b of game.space.boxes){
          if(keys.has([b.left,b.back,b.right,b.front].map(v=>v.toFixed(3)).join(',')))this.treeBarriers.add(b);
        }
      }
      // Non-stage rendered surfaces registered by campus.js in survival mode:
      // sign/billboard meshes, field/court/canopy planes, tagged stand box
      // instances, and their walk-only obstacles (skipped in traceWall so the
      // real rendered geometry is what stops a shot).
      const surface=game.campus.surfaces||{signs:[],fields:[],batches:[],barriers:[]};
      this.surfaceMeshes=[];
      for(const mesh of surface.signs||[])this.surfaceMeshes.push({mesh,surface:'sign'});
      for(const mesh of surface.fields||[])this.surfaceMeshes.push({mesh,surface:'field'});
      this.surfaceEntries=(surface.batches||[]).map(entry=>({mesh:entry.mesh,surface:entry.surface||'field',indices:entry.indices,matrix:new T.Matrix4()}));
      this.surfaceGrid=new Map();this.surfaceCell=12;
      this.surfaceBarriers=new Set();
      if(surface.barriers?.length){
        const key=b=>[b[0],b[1],b[2],b[3]].map(v=>v.toFixed(3)).join(',');
        const keys=new Set(surface.barriers.map(key));
        for(const b of game.space.boxes){
          if(keys.has([b.left,b.back,b.right,b.front].map(v=>v.toFixed(3)).join(',')))this.surfaceBarriers.add(b);
        }
      }
      this.rebuildSurfaces();
      this.fragmentBatches=[];
      this.rebuildTrunks();
      const texture=R.canvasMap(96,96,ctx=>{
        const gradient=ctx.createRadialGradient(48,48,2,48,48,47);
        gradient.addColorStop(0,"rgba(255,255,255,1)");
        gradient.addColorStop(.37,"rgba(255,255,255,.77)");
        gradient.addColorStop(1,"rgba(255,255,255,0)");
        ctx.fillStyle=gradient;ctx.fillRect(0,0,96,96);
      });
      this.cloud=Array.from({length:120},()=>{
        const sprite=new T.Sprite(new T.SpriteMaterial({map:texture,transparent:true,depthWrite:false}));
        sprite.visible=false;
        game.scene.add(sprite);
        return sprite;
      });
      // 6. Laser: a cool gray-white/cyan core with a thin warm sheath, both
      // additive and refreshed every rendered frame while the trigger is held.
      this.beam=new T.Mesh(new T.CylinderGeometry(.0085,.0115,1,6,1,true),
        new T.MeshBasicMaterial({color:0xe4f7ff,transparent:true,opacity:.98,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false}));
      this.beam.visible=false;this.beam.renderOrder=3;game.scene.add(this.beam);
      this.beamHalo=new T.Mesh(new T.CylinderGeometry(.019,.028,1,6,1,true),
        new T.MeshBasicMaterial({color:0xff9a52,transparent:true,opacity:.34,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false}));
      this.beamHalo.visible=false;this.beamHalo.renderOrder=2;game.scene.add(this.beamHalo);
      this.flash=new T.PointLight(0xff8a42,0,21,1.9);
      game.scene.add(this.flash);
      this.laserOn=false;this.laserSpark=0;this.laserCache=null;this.laserPrev=null;

      // Pooled additive sprites for sparks, embers, glows and hot cores.
      const sparkTex=R.canvasMap(64,64,ctx=>{
        const gr=ctx.createRadialGradient(32,32,1,32,32,31);
        gr.addColorStop(0,"rgba(255,255,255,1)");
        gr.addColorStop(.25,"rgba(255,246,220,.96)");
        gr.addColorStop(.58,"rgba(255,190,110,.5)");
        gr.addColorStop(1,"rgba(255,140,60,0)");
        ctx.fillStyle=gr;ctx.fillRect(0,0,64,64);
        ctx.globalCompositeOperation="lighter";
        ctx.fillStyle="rgba(255,255,255,.8)";
        ctx.fillRect(30,6,4,52);ctx.fillRect(6,30,52,4);
      });
      this.sparks=Array.from({length:56},()=>{
        const s=new T.Sprite(new T.SpriteMaterial({map:sparkTex,transparent:true,depthWrite:false,blending:T.AdditiveBlending}));
        s.visible=false;game.scene.add(s);return s;
      });
      this.sparkCursor=0;

      this.geometries={
        rocket:new T.CylinderGeometry(.064,.076,.53,12),
        charge:new T.BoxGeometry(.27,.15,.2),
        ball:new T.IcosahedronGeometry(.39,2),
      };
      this.materials={
        rocket:new T.MeshStandardMaterial({color:0x918571,roughness:.56,metalness:.15}),
        charge:new T.MeshStandardMaterial({color:0x494f40,roughness:.91}),
        ball:new T.MeshStandardMaterial({color:0x30343a,roughness:.53,metalness:.37}),
      };
      // World props share the palette and primitives of the held tools. These
      // standard materials only differ in colour, so the warmed pipelines are
      // reused instead of compiling new shader families mid-fight.
      const mk=(base,color)=>{const m=base.clone();m.color.set(color);return m;};
      this.toolMats={
        olive:mk(this.materials.charge,0x56604b),
        paint:mk(this.materials.charge,0xb9511d),
        rubber:mk(this.materials.charge,0x1d2023),
        dark:mk(this.materials.ball,0x2b3036),
        steel:mk(this.materials.ball,0x5b636b),
        zinc:mk(this.materials.ball,0xb0b6b7),
        brass:mk(this.materials.ball,0xa4713b),
        ivory:mk(this.materials.charge,0xd8d3c2),
        face:mk(this.materials.ball,0x1d2428),
      };
      const led=color=>new T.MeshBasicMaterial({color,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-4,toneMapped:false});
      this.ledMats={amber:led(0xff9a32),hot:led(0xff4822),dim:led(0x43352b)};
      const warnMap=R.canvasMap(256,128,(g,w,h)=>{
        g.fillStyle='#be521d';g.fillRect(0,0,w,h);
        g.fillStyle='#171a1c';
        for(let i=-2;i<8;i++){
          g.beginPath();g.moveTo(i*44,0);g.lineTo(i*44+22,0);g.lineTo(i*44-8,h);g.lineTo(i*44-30,h);g.closePath();g.fill();
        }
        g.fillStyle='#e7dcc3';g.fillRect(8,12,w-16,h-24);
        g.fillStyle='#171a1c';g.textAlign='center';g.textBaseline='middle';
        g.font='bold 64px "Arial Narrow",Arial,sans-serif';g.fillText('07',w*.26,h*.48);
        g.font='bold 27px Consolas,monospace';g.fillText('DELAY',w*.68,h*.35);g.fillText('KEEP CLEAR',w*.68,h*.66);
        g.strokeStyle='#171a1c';g.lineWidth=4;g.strokeRect(w*.43,12,2,h-24);
      });
      this.warnMat=new T.MeshBasicMaterial({map:warnMap,toneMapped:false});
      this.chargeFrontGeos={
        warn:new T.PlaneGeometry(.112,.056),
        label:new T.PlaneGeometry(.12,.042),
      };
      this.chargeLabelMap=R.canvasMap(256,96,(g,w,h)=>{
        g.fillStyle='#202427';g.fillRect(0,0,w,h);
        g.fillStyle='#d9cfb8';g.textAlign='center';g.textBaseline='middle';
        g.font='bold 36px Consolas,monospace';g.fillText('RIME WORKS',w*.5,h*.34);
        g.fillStyle='#e07a3d';g.font='bold 25px Consolas,monospace';g.fillText('07 / KEEP CLEAR',w*.5,h*.72);
      });
      this.chargeBackMat=new T.MeshBasicMaterial({map:this.chargeLabelMap,toneMapped:false});
      this.toolGeos={
        cBody:new T.BoxGeometry(.37,.25,.18),
        cEnd:new T.BoxGeometry(.045,.26,.175),
        cStrap:new T.BoxGeometry(.405,.285,.045),
        cRib:new T.BoxGeometry(.018,.014,.036),
        cCorner:new T.BoxGeometry(.052,.045,.038),
        cBand:new T.BoxGeometry(.32,.052,.018),
        cStripe:new T.BoxGeometry(.031,.074,.012),
        cBracket:new T.BoxGeometry(.05,.07,.06),
        cBar:new T.CylinderGeometry(.017,.017,.36,12),
        cGrip:new T.CylinderGeometry(.025,.025,.23,14),
        cRing:new T.TorusGeometry(.026,.006,6,16),
        cHouse:new T.BoxGeometry(.25,.18,.06),
        cBezel:new T.TorusGeometry(.08,.011,10,32),
        cRing2:new T.TorusGeometry(.094,.007,8,32),
        cFace:new T.CylinderGeometry(.074,.074,.015,32).rotateX(Math.PI/2),
        cHub:new T.CylinderGeometry(.014,.016,.018,16).rotateX(Math.PI/2),
        cBar5:new T.BoxGeometry(.019,.034,.009),
        cNeedle:new T.BoxGeometry(.009,.064,.008).translate(0,.024,0),
        cTick:new T.BoxGeometry(.007,.018,.008),
        cPulse:new T.CircleGeometry(.019,18),
        cPull:new T.TorusGeometry(.038,.008,8,22),
        cPin:new T.CylinderGeometry(.009,.009,.048,10),
        cPads:new T.CylinderGeometry(.046,.052,.035,16),
        bBand:new T.TorusGeometry(.386,.042,8,26),
        bSeam:new T.TorusGeometry(.392,.02,6,24),
        bEye:new T.TorusGeometry(.06,.016,8,18),
      };
      this.fuseBeeps=[.12,.5,.82,1.06,1.24,1.38,1.49,1.57,1.62];
    }
    reset(){
      for(const s of this.stages)s.reset();
      this.game.space.trim(this.originalBoxes);
      for(const entry of this.projectiles)this.game.scene.remove(entry.mesh);
      this.projectiles.length=0;
      this.decals.length=0;this.freeMarks.length=0;
      for(const mesh of this.markPool){mesh.visible=false;mesh.position.set(0,0,0);mesh.scale.setScalar(1);this.freeMarks.push(mesh)}
      for(const sprite of this.cloud)sprite.visible=false;
      for(const s of this.sparks)s.visible=false;
      this.flash.intensity=0;this.flash._laser=false;
      this.beam.visible=false;this.beamHalo.visible=false;
      this.laserOn=false;this.laserSpark=0;this.laserCache=null;this.laserPrev=null;
      this.game.sound.laserStop?.();
    }
    rebuildTrunks(){
      const grid=this.grid,cell=this.gridCell,key=(ix,iz)=>ix*100000+iz;
      grid.clear();this.batches.length=0;
      for(const mesh of this.trunkBatches){
        if(!mesh||!mesh.isInstancedMesh||!mesh.instanceMatrix)continue;
        const entry={mesh,version:mesh.instanceMatrix.version,kind:mesh.userData.rimeTrunk,matrix:new T.Matrix4()};
        this.batches.push(entry);
        const arr=mesh.instanceMatrix.array,count=mesh.count;
        for(let i=0;i<count;i++){
          const o=i*16,cx=arr[o+12],cy=arr[o+13],cz=arr[o+14];
          const ax=arr[o+4]*.5,ay=arr[o+5]*.5,az=arr[o+6]*.5;
          const r=Math.max(Math.hypot(arr[o],arr[o+1],arr[o+2]),Math.hypot(arr[o+8],arr[o+9],arr[o+10]));
          if(!(r>1e-6)||!Number.isFinite(cx+cy+cz+ax+ay+az))continue;
          const bound=Math.hypot(ax,ay,az)+r;
          const minX=cx-Math.abs(ax)-r,maxX=cx+Math.abs(ax)+r,minZ=cz-Math.abs(az)-r,maxZ=cz+Math.abs(az)+r;
          const rec={entry,i,cx,cy,cz,r,bound};
          for(let ix=Math.floor(minX/cell);ix<=Math.floor(maxX/cell);ix++)
            for(let iz=Math.floor(minZ/cell);iz<=Math.floor(maxZ/cell);iz++){
              const k=key(ix,iz);let list=grid.get(k);
              if(!list)grid.set(k,list=[]);
              list.push(rec);
            }
        }
      }
      this.batchCount=this.trunkBatches.length;this.trunkMeshCount=this.trunkMeshes.length;
    }
    syncTrunkIndex(){
      let stale=this.trunkBatches.length!==this.batchCount||this.trunkMeshes.length!==this.trunkMeshCount;
      if(!stale)for(const entry of this.batches)if(entry.mesh.instanceMatrix.version!==entry.version){stale=true;break}
      if(stale)this.rebuildTrunks();
    }
    // Spatial index over only the explicitly tagged field/stand box instances,
    // never the whole shared non-stage campus batch.
    rebuildSurfaces(){
      const grid=this.surfaceGrid,cell=this.surfaceCell,key=(ix,iz)=>ix*100000+iz;
      grid.clear();
      for(const entry of this.surfaceEntries){
        const mesh=entry.mesh;
        if(!mesh||!mesh.isInstancedMesh||!mesh.instanceMatrix)continue;
        const geo=mesh.geometry;
        if(geo&&!geo.boundingSphere&&geo.computeBoundingSphere)geo.computeBoundingSphere();
        const radii=geo&&geo.boundingSphere?geo.boundingSphere.radius:1;
        const arr=mesh.instanceMatrix.array;
        for(const i of entry.indices){
          if(i>=mesh.count)continue;
          const o=i*16,cx=arr[o+12],cy=arr[o+13],cz=arr[o+14];
          const sx=Math.hypot(arr[o],arr[o+1],arr[o+2]),sy=Math.hypot(arr[o+4],arr[o+5],arr[o+6]),sz=Math.hypot(arr[o+8],arr[o+9],arr[o+10]);
          const r=Math.max(sx,sy,sz)*radii||.5;
          if(!Number.isFinite(cx+cy+cz+r)||!(r>0))continue;
          const rec={entry,i,cx,cy,cz,bound:r};
          const minX=cx-r,maxX=cx+r,minZ=cz-r,maxZ=cz+r;
          for(let ix=Math.floor(minX/cell);ix<=Math.floor(maxX/cell);ix++)
            for(let iz=Math.floor(minZ/cell);iz<=Math.floor(maxZ/cell);iz++){
              const k=key(ix,iz);let list=grid.get(k);
              if(!list)grid.set(k,list=[]);
              list.push(rec);
            }
        }
      }
    }
    castSurfaces(origin,dir,limit){
      if(!(limit>0))return null;
      const ray=this.ray;ray.set(origin,dir);ray.near=0;ray.far=limit;
      let best=null;
      const take=(mesh,baseMatrix,hit,surface,anchor)=>{
        const nLocal=hit.face?hit.face.normal.clone():R.V();
        this.tmpNormal.getNormalMatrix(baseMatrix);
        const normal=nLocal.clone().applyMatrix3(this.tmpNormal).normalize();
        if(normal.dot(dir)>0){normal.negate();nLocal.negate()}
        nLocal.normalize();
        this.tmpInv.copy(baseMatrix).invert();
        const localPoint=hit.point.clone().applyMatrix4(this.tmpInv);
        best={distance:hit.distance,point:hit.point.clone(),normal,surface,
          anchor:{...anchor,mesh,localPoint,localNormal:nLocal,matrix:null,offset:this.markOffset}};
      };
      for(const {mesh,surface} of this.surfaceMeshes){
        if(!mesh||!mesh.parent||!mesh.visible)continue;
        mesh.updateWorldMatrix(true,false);
        const geo=mesh.geometry;
        if(!geo)continue;
        if(!geo.boundingSphere&&geo.computeBoundingSphere)geo.computeBoundingSphere();
        const sph=geo.boundingSphere;
        if(sph){
          const e=mesh.matrixWorld.elements;
          const cx=e[0]*sph.center.x+e[4]*sph.center.y+e[8]*sph.center.z+e[12];
          const cy=e[1]*sph.center.x+e[5]*sph.center.y+e[9]*sph.center.z+e[13];
          const cz=e[2]*sph.center.x+e[6]*sph.center.y+e[10]*sph.center.z+e[14];
          const scale=Math.max(Math.hypot(e[0],e[1],e[2]),Math.hypot(e[4],e[5],e[6]),Math.hypot(e[8],e[9],e[10]));
          const bound=sph.radius*scale+.001;
          const ox=cx-origin.x,oy=cy-origin.y,oz=cz-origin.z;
          let t=ox*dir.x+oy*dir.y+oz*dir.z;
          if(t<0)t=0;else if(t>limit)t=limit;
          const dx=origin.x+dir.x*t-cx,dy=origin.y+dir.y*t-cy,dz=origin.z+dir.z*t-cz;
          if(dx*dx+dy*dy+dz*dz>bound*bound)continue;
        }
        this.hits.length=0;mesh.raycast(ray,this.hits);
        for(const h of this.hits){
          if(h.distance>limit||(best&&h.distance>=best.distance))continue;
          take(mesh,mesh.matrixWorld,h,surface,{type:'mesh'});
        }
      }
      if(this.surfaceEntries.length){
        const grid=this.surfaceGrid,cell=this.surfaceCell;
        const endX=origin.x+dir.x*limit,endZ=origin.z+dir.z*limit;
        const minI=Math.floor(Math.min(origin.x,endX)/cell),maxI=Math.floor(Math.max(origin.x,endX)/cell);
        const minJ=Math.floor(Math.min(origin.z,endZ)/cell),maxJ=Math.floor(Math.max(origin.z,endZ)/cell);
        const seen=new Set();
        for(let ix=minI;ix<=maxI;ix++)for(let iz=minJ;iz<=maxJ;iz++){
          const list=grid.get(ix*100000+iz);if(!list)continue;
          for(const rec of list){
            if(seen.has(rec))continue;seen.add(rec);
            const mesh=rec.entry.mesh;
            if(!mesh||!mesh.parent||!mesh.visible||rec.i>=mesh.count)continue;
            const ox=rec.cx-origin.x,oy=rec.cy-origin.y,oz=rec.cz-origin.z;
            let t=ox*dir.x+oy*dir.y+oz*dir.z;
            if(t<0)t=0;else if(t>limit)t=limit;
            const dx=origin.x+dir.x*t-rec.cx,dy=origin.y+dir.y*t-rec.cy,dz=origin.z+dir.z*t-rec.cz;
            if(dx*dx+dy*dy+dz*dz>rec.bound*rec.bound)continue;
            rec.entry.matrix.fromArray(mesh.instanceMatrix.array,rec.i*16);
            this.tmpMat2.multiplyMatrices(mesh.matrixWorld,rec.entry.matrix);
            this.probe.geometry=mesh.geometry;this.probe.material=mesh.material;
            this.probe.matrixWorld.copy(this.tmpMat2);
            this.hits.length=0;this.probe.raycast(ray,this.hits);
            for(const h of this.hits){
              if(h.distance>limit||(best&&h.distance>=best.distance))continue;
              take(mesh,this.tmpMat2,h,rec.entry.surface,{type:'instance',index:rec.i});
            }
          }
        }
      }
      return best;
    }
    // Detached building fragments (awake, landed, simplified) are tested only
    // against the debris index's visible batches and each part's current
    // rendered transform, so intact walls and broken glass keep their logic.
    castDebris(origin,dir,limit){
      const debris=this.game.debris;
      if(!(limit>0)||!debris||typeof debris.visibleFragments!=='function')return null;
      const fragments=debris.visibleFragments(this.fragmentBatches);
      if(!fragments.length)return null;
      const ray=this.ray;ray.set(origin,dir);ray.near=0;ray.far=limit;
      let best=null;
      for(const stage of this.stages){
        const h=stage.pickFragments(ray,this.probe,this.hits,fragments);
        if(h&&h.distance<limit&&(!best||h.distance<best.distance)){
          best=h;limit=h.distance;ray.far=limit;
        }
      }
      if(!best)return null;
      const nLocal=best.face?best.face.normal.clone():R.V();
      this.tmpNormal.getNormalMatrix(best.matrix);
      const normal=nLocal.clone().applyMatrix3(this.tmpNormal).normalize();
      if(normal.dot(dir)>0){normal.negate();nLocal.negate()}
      nLocal.normalize();
      this.tmpInv.copy(best.matrix).invert();
      const localPoint=best.point.clone().applyMatrix4(this.tmpInv);
      const part=best.part;
      const anchor=part.i>=0
        ?{type:'instance',mesh:part.node,index:part.i,localPoint,localNormal:nLocal,matrix:null,offset:this.markOffset}
        :{type:'mesh',mesh:part.node,localPoint,localNormal:nLocal,matrix:null,offset:this.markOffset};
      anchor.cell=best.cell;anchor.stage=best.stage;anchor.generation=best.stage.generation|0;
      return {distance:best.distance,point:best.point,normal,stage:best.stage,cell:best.cell,part,face:best.face,
        matrix:best.matrix,debris:true,surface:'debris',anchor};
    }
    // Same slab test as Space.trace(..., skipScenery=true), additionally
    // skipping invisible tree navigation proxies: weapon hits use the real
    // rendered trunk/limb boundary, walking collision stays unchanged.
    traceWall(space,x,y,z,dx,dy,dz,limit){
      if(!(limit>0))return null;
      const local=Math.max(Math.abs(dx),Math.abs(dz))*limit<2?space.near(x,z):space.boxes;
      let wall=null;
      for(const b of local){
        if(!b.enabled||b.stage||this.treeBarriers.has(b)||this.surfaceBarriers.has(b))continue;
        const ax=b.left-x,bx=b.right-x,ay=b.bottom-y,by=b.top-y,az=b.back-z,bz=b.front-z;
        if((!dx&&(ax>0||bx<0))||(!dy&&(ay>0||by<0))||(!dz&&(az>0||bz<0)))continue;
        const t=Math.max(0,dx?(dx>0?ax:bx)/dx:0,dy?(dy>0?ay:by)/dy:0,dz?(dz>0?az:bz)/dz:0);
        if(t>=limit||(dx&&(dx>0?bx:ax)/dx<t)||(dy&&(dy>0?by:ay)/dy<t)||(dz&&(dz>0?bz:az)/dz<t))continue;
        limit=t;wall=b;
      }
      return wall?{box:wall,distance:limit}:null;
    }
    boxNormal(b,p,dir){
      const faces=[];
      if(Math.abs(dir.x)>1e-9)faces.push([Math.abs(p.x-(dir.x>0?b.left:b.right)),dir.x>0?-1:1,0,0]);
      if(Math.abs(dir.y)>1e-9)faces.push([Math.abs(p.y-(dir.y>0?b.bottom:b.top)),0,dir.y>0?-1:1,0]);
      if(Math.abs(dir.z)>1e-9)faces.push([Math.abs(p.z-(dir.z>0?b.back:b.front)),0,0,dir.z>0?-1:1]);
      faces.sort((a,b)=>a[0]-b[0]);
      const f=faces[0];
      if(!f||f[0]>1e-3)return dir.clone().negate();
      return R.V(f[1],f[2],f[3]);
    }
    sampleRadius(mesh,hit,local){
      const radii=mesh.userData.rimeRadius;
      if(!radii||!hit.face||hit.face.a==null)return .12;
      const {a,b,c}=hit.face,pos=mesh.geometry.attributes.position.array;
      const ax=pos[a*3],ay=pos[a*3+1],az=pos[a*3+2];
      const bx=pos[b*3],by=pos[b*3+1],bz=pos[b*3+2];
      const cx=pos[c*3],cy=pos[c*3+1],cz=pos[c*3+2];
      const v0x=bx-ax,v0y=by-ay,v0z=bz-az,v1x=cx-ax,v1y=cy-ay,v1z=cz-az;
      const v2x=local.x-ax,v2y=local.y-ay,v2z=local.z-az;
      const d00=v0x*v0x+v0y*v0y+v0z*v0z,d01=v0x*v1x+v0y*v1y+v0z*v1z,d11=v1x*v1x+v1y*v1y+v1z*v1z;
      const d20=v2x*v0x+v2y*v0y+v2z*v0z,d21=v2x*v1x+v2y*v1y+v2z*v1z;
      const den=d00*d11-d01*d01;
      if(Math.abs(den)<1e-12)return (radii[a]+radii[b]+radii[c])/3;
      const v=(d11*d20-d01*d21)/den,w=(d00*d21-d01*d20)/den,u=1-v-w;
      const r=u*radii[a]+v*radii[b]+w*radii[c];
      return Number.isFinite(r)&&r>0?r:.12;
    }
    castTrunks(origin,dir,limit){
      if(!(limit>0))return null;
      this.syncTrunkIndex();
      const ray=this.ray;ray.set(origin,dir);ray.near=0;ray.far=limit;
      let best=null;
      const cell=this.gridCell,grid=this.grid;
      const endX=origin.x+dir.x*limit,endZ=origin.z+dir.z*limit;
      const minI=Math.floor(Math.min(origin.x,endX)/cell),maxI=Math.floor(Math.max(origin.x,endX)/cell);
      const minJ=Math.floor(Math.min(origin.z,endZ)/cell),maxJ=Math.floor(Math.max(origin.z,endZ)/cell);
      const seen=new Set();
      for(let ix=minI;ix<=maxI;ix++)for(let iz=minJ;iz<=maxJ;iz++){
        const list=grid.get(ix*100000+iz);if(!list)continue;
        for(const rec of list){
          if(seen.has(rec))continue;seen.add(rec);
          const ox=rec.cx-origin.x,oy=rec.cy-origin.y,oz=rec.cz-origin.z;
          let t=ox*dir.x+oy*dir.y+oz*dir.z;
          if(t<0)t=0;else if(t>limit)t=limit;
          const dx=origin.x+dir.x*t-rec.cx,dy=origin.y+dir.y*t-rec.cy,dz=origin.z+dir.z*t-rec.cz;
          if(dx*dx+dy*dy+dz*dz>rec.bound*rec.bound)continue;
          const mesh=rec.entry.mesh;
          if(!mesh.parent||!mesh.visible||rec.i>=mesh.count)continue;
          rec.entry.matrix.fromArray(mesh.instanceMatrix.array,rec.i*16);
          this.probe.geometry=mesh.geometry;this.probe.material=mesh.material;
          this.probe.matrixWorld.multiplyMatrices(mesh.matrixWorld,rec.entry.matrix);
          this.hits.length=0;this.probe.raycast(ray,this.hits);
          for(const h of this.hits){
            if(h.distance>limit||(best&&h.distance>=best.distance))continue;
            const nLocal=h.face?h.face.normal.clone():R.V();
            this.tmpNormal.getNormalMatrix(this.probe.matrixWorld);
            const normal=nLocal.clone().applyMatrix3(this.tmpNormal).normalize();
            if(normal.dot(dir)>0){normal.negate();nLocal.negate()}
            this.tmpInv.copy(this.probe.matrixWorld).invert();
            const local=h.point.clone().applyMatrix4(this.tmpInv);
            const sx=Math.hypot(this.probe.matrixWorld.elements[0],this.probe.matrixWorld.elements[1],this.probe.matrixWorld.elements[2]);
            const taper=rec.entry.kind==='trunk'?.55:1;
            const radius=Math.abs(sx)*(1+(taper-1)*R.clamp(local.y+.5,0,1));
            best={distance:h.distance,point:h.point.clone(),normal,surface:'trunk',radius,
              anchor:{type:'instance',mesh,index:rec.i,localPoint:local,localNormal:nLocal.normalize(),matrix:null,offset:this.markOffset}};
          }
        }
      }
      for(const mesh of this.trunkMeshes){
        if(!mesh||!mesh.isMesh||!mesh.parent||!mesh.visible)continue;
        mesh.updateWorldMatrix(true,false);
        const mw=mesh.matrixWorld.elements;
        const scale=Math.max(Math.hypot(mw[0],mw[1],mw[2]),Math.hypot(mw[4],mw[5],mw[6]),Math.hypot(mw[8],mw[9],mw[10]));
        const geo=mesh.geometry;
        if(!geo.boundingSphere)geo.computeBoundingSphere();
        const bs=geo.boundingSphere;if(!bs)continue;
        const scx=mw[0]*bs.center.x+mw[4]*bs.center.y+mw[8]*bs.center.z+mw[12];
        const scy=mw[1]*bs.center.x+mw[5]*bs.center.y+mw[9]*bs.center.z+mw[13];
        const scz=mw[2]*bs.center.x+mw[6]*bs.center.y+mw[10]*bs.center.z+mw[14];
        const ox=scx-origin.x,oy=scy-origin.y,oz=scz-origin.z;
        let t=ox*dir.x+oy*dir.y+oz*dir.z;if(t<0)t=0;else if(t>limit)t=limit;
        const dx=origin.x+dir.x*t-scx,dy=origin.y+dir.y*t-scy,dz=origin.z+dir.z*t-scz;
        const rr=bs.radius*scale;
        if(dx*dx+dy*dy+dz*dz>rr*rr)continue;
        this.hits.length=0;mesh.raycast(ray,this.hits);
        for(const h of this.hits){
          if(h.distance>limit||(best&&h.distance>=best.distance))continue;
          const ln=h.face?h.face.normal.clone().normalize():R.V();
          this.tmpNormal.getNormalMatrix(mesh.matrixWorld);
          const normal=ln.clone().applyMatrix3(this.tmpNormal).normalize();
          if(normal.dot(dir)>0){normal.negate();ln.negate()}
          this.tmpInv.copy(mesh.matrixWorld).invert();
          const local=h.point.clone().applyMatrix4(this.tmpInv);
          const radius=this.sampleRadius(mesh,h,local);
          best={distance:h.distance,point:h.point.clone(),normal,surface:mesh.userData.rimeTreeSurface||'bark',radius,
            anchor:{type:'mesh',mesh,localPoint:local,localNormal:ln.normalize(),matrix:null,offset:this.markOffset}};
        }
      }
      return best;
    }
    puff(x,y,z,size,kind="dust",vx,vy,vz,duration,grow){
      const s=this.cloud[this.cursor++%this.cloud.length],random=Math.random;
      const flame=kind==="fire";
      s.position.set(x,y,z);
      s.material.color.set(flame?0xffb161:kind==="smoke"?0x68656b:0xb6a28d);
      s.material.blending=flame?T.AdditiveBlending:T.NormalBlending;
      s.material.rotation=random()*R.TAU;
      s.visible=true;s.scale.setScalar(size);
      s.userData={age:0,duration:duration??(flame?.24:kind==="smoke"?.98:1.83),size,
        vx:vx??((random()-.5)*size*.96),vy:vy??(.34+size*.32),vz:vz??((random()-.5)*size*.96),
        flame,grow:grow??(flame?.86:2.25)};
    }
    spark(x,y,z,vx,vy,vz,size,life,color,grav=9.5,drag=2.4,grow=.55){
      const s=this.sparks[this.sparkCursor++%this.sparks.length];
      s.position.set(x,y,z);
      s.material.color.set(color);
      s.material.opacity=1;
      s.material.rotation=Math.random()*R.TAU;
      s.scale.setScalar(size);
      s.visible=true;
      s.userData={age:0,life,size,vx,vy,vz,grav,drag,grow};
      return s;
    }
    aim(spec,opts){
      const g=this.game, p=g.player;
      const current=spec||g.gear?.spec;
      const gun=current&&current.capacity&&!current.tool&&!current.charged;
      const projected=current&&(current.charged||current.tool==='laser');
      if(current&&(gun||(projected&&g.gear?.camera))&&g.gear?.firingSolution){
        const shot=g.gear.firingSolution(current,opts||{});
        this.lastShot=shot;
        return shot;
      }
      const point=R.V(p.x,p.eye+this.game.space.floor(p.x,p.z),p.z);
      const dir=R.V(-Math.sin(p.yaw),Math.tan(p.pitch),-Math.cos(p.yaw)).normalize();
      const shot={point,dir};
      this.lastShot=shot;
      return shot;
    }
    cast(origin,dir,max){
      const {x,y,z}=origin,{space}=this.game;
      const floor=dir.y<0?Math.max(0,-y/dir.y):Infinity;
      const wall=this.traceWall(space,x,y,z,dir.x,dir.y,dir.z,Math.min(max,floor));
      let hit=null;
      if(wall){
        const point=origin.clone().addScaledVector(dir,wall.distance);
        hit={distance:wall.distance,point,normal:this.boxNormal(wall.box,point,dir),wall:wall.box};
      }
      if(floor<max&&(!hit||floor<hit.distance)){
        hit={distance:floor,point:origin.clone().addScaledVector(dir,floor),normal:R.V(0,1,0),floor:true};
      }
      const ray=this.ray;ray.set(origin,dir);ray.near=0;
      for(const stage of this.stages){
        ray.far=hit?.distance??max;
        const h=stage.pick(ray);
        if(h&&(!hit||h.distance<hit.distance)){
          if(h.face&&h.part){
            this.tmpNormal.getNormalMatrix(h.part.matrix);
            const n=h.face.normal.clone().applyMatrix3(this.tmpNormal).normalize();
            if(n.dot(dir)>0)n.negate();
            h.normal=n;
          }
          hit=h;
        }
      }
      let limit=hit?.distance??max;
      ray.far=limit;
      const surface=this.castSurfaces(origin,dir,limit);
      if(surface&&(!hit||surface.distance<hit.distance))hit=surface;
      limit=hit?.distance??max;
      ray.far=limit;
      const tree=this.castTrunks(origin,dir,limit);
      if(tree&&(!hit||tree.distance<hit.distance))hit=tree;
      limit=hit?.distance??max;
      const wreck=this.castDebris(origin,dir,limit);
      if(wreck&&(!hit||wreck.distance<hit.distance))hit=wreck;
      if(hit&&!hit.point)hit.point=origin.clone().addScaledVector(dir,hit.distance);
      if(hit&&!hit.normal)hit.normal=dir.clone().negate();
      return hit;
    }
    acquireMark(){
      if(this.freeMarks.length)return this.freeMarks.pop();
      if(this.markPool.length<this.markCapacity){
        const mesh=new T.Mesh(this.markGeometry,this.markMaterial);
        mesh.visible=false;
        // Draw after the surface, including alpha-cutout signs, while testing depth.
        mesh.renderOrder=4;
        this.game.scene.add(mesh);this.markPool.push(mesh);return mesh;
      }
      // Fixed pool: recycle the oldest active mark first.
      return this.decals.shift().mesh;
    }
    matrixScale(m){
      const e=m.elements||m;
      return (Math.hypot(e[0],e[1],e[2])+Math.hypot(e[8],e[9],e[10]))*.5||1;
    }
    sameMatrix(a,b){
      for(let i=0;i<16;i++)if(a[i]!==b[i])return false;
      return true;
    }
    placeAnchor(mark,anchor,matrix){
      const p=this.anchorPoint.copy(anchor.localPoint).applyMatrix4(matrix);
      this.tmpNormal.getNormalMatrix(matrix);
      const n=this.anchorNormal.copy(anchor.localNormal).applyMatrix3(this.tmpNormal);
      if(!Number.isFinite(p.x+p.y+p.z)||p.y<-500||!(n.lengthSq()>1e-12))return false;
      n.normalize();
      mark.mesh.position.copy(p).addScaledVector(n,anchor.offset);
      mark.mesh.quaternion.setFromUnitVectors(this.markZ,n);
      const ratio=this.matrixScale(matrix)/anchor.anchorScale;
      if(Number.isFinite(ratio)&&ratio>0)mark.mesh.scale.setScalar(anchor.scale*ratio);
      return true;
    }
    syncAnchor(mark,anchor){
      const mesh=anchor.mesh;
      let ok=!!mesh&&!!mesh.parent&&mesh.visible;
      if(ok&&anchor.stage&&(anchor.cell?.state!==2||anchor.generation!==(anchor.stage.generation|0)))ok=false;
      if(ok&&anchor.type==='instance')ok=mesh.isInstancedMesh===true&&anchor.index<mesh.count;
      if(!ok){mark.mesh.visible=false;return}
      mesh.updateWorldMatrix(true,false);
      if(anchor.type==='instance'){
        this.tmpMat.fromArray(mesh.instanceMatrix.array,anchor.index*16);
        this.tmpMat2.multiplyMatrices(mesh.matrixWorld,this.tmpMat);
        if(!this.sameMatrix(anchor.matrix,this.tmpMat2.elements)){
          anchor.matrix=Array.from(this.tmpMat2.elements);
          if(!this.placeAnchor(mark,anchor,this.tmpMat2)){mark.mesh.visible=false;return}
        }
      }else if(!this.sameMatrix(anchor.matrix,mesh.matrixWorld.elements)){
        anchor.matrix=Array.from(mesh.matrixWorld.elements);
        if(!this.placeAnchor(mark,anchor,mesh.matrixWorld)){mark.mesh.visible=false;return}
      }
      mark.mesh.visible=true;
    }
    syncMarks(){
      for(const mark of this.decals){
        if(mark.anchor)this.syncAnchor(mark,mark.anchor);
        else mark.mesh.visible=mark.cell?.state!==2;
      }
    }
    firearm(hit,dir){
      const {stage,part,point}=hit;
      if(stage?.shatter(part)){
        this.game.fx.burst(point.x,point.y,point.z,"glass");
        this.game.sound.crash();
        return;
      }
      const normal=hit.normal&&hit.normal.lengthSq()>1e-10?hit.normal.clone().normalize():dir.clone().negate().normalize();
      // Keep holes modest on thin limbs instead of letting a 9.8 cm disc
      // poke out of the silhouette.
      const size=hit.radius>0?Math.min(.049,Math.max(.005,hit.radius*.42)):.049;
      const mesh=this.acquireMark();
      mesh.position.copy(point).addScaledVector(normal,this.markOffset);
      mesh.quaternion.setFromUnitVectors(this.markZ,normal);
      mesh.scale.setScalar(size/.049);
      mesh.visible=true;
      let anchor=null;
      if(hit.anchor){
        anchor={...hit.anchor,localPoint:hit.anchor.localPoint.clone(),localNormal:hit.anchor.localNormal.clone(),matrix:null,scale:size/.049,anchorScale:1};
        if(anchor.type==='instance'){
          this.tmpMat.fromArray(anchor.mesh.instanceMatrix.array,anchor.index*16);
          this.tmpMat2.multiplyMatrices(anchor.mesh.matrixWorld,this.tmpMat);
          anchor.matrix=Array.from(this.tmpMat2.elements);
        }else anchor.matrix=Array.from(anchor.mesh.matrixWorld.elements);
        anchor.anchorScale=this.matrixScale(anchor.matrix);
      }
      this.decals.push({mesh,stage,cell:hit.cell,anchor});
      this.game.fx.burst(point.x,point.y,point.z,"stone");
    }
    wallHit(hit,dir,reach){
      if(!hit?.stage)return;
      hit.stage.impact(hit.point,dir,hit.cell,reach);
      this.game.debris.spray(hit.point,dir,reach<2?7:20);
      this.game.fx.burst(hit.point.x,hit.point.y,hit.point.z,"stone");
    }
    // Viewmodel nozzle mapped through the same screen position into the world
    // camera. Rooted in the held model's actual local emitter, so it follows
    // idle sway, aiming, run bob and recoil instead of sitting at a fixed eye
    // offset.
    laserMuzzle(point,dir,yaw,pitch,dist){
      const g=this.game, gear=g.gear;
      const aspect=(gear?.camera?.aspect||g.camera?.aspect||1.6)||1.6;
      const item=gear?.items?.[gear.slot];
      let cam=null, modelTan=.52, worldTan=.67, depth=.55;
      if(item&&item.spec?.tool==='laser'&&item.root){
        item.root.updateWorldMatrix(true,false);
        const m=item.spec.muzzle||[0,.044,-.428];
        const p=TC.set(m[0],m[1],m[2]).applyMatrix4(item.root.matrixWorld);
        if(Number.isFinite(p.x+p.y+p.z)&&p.z<-.03){
          cam=p.clone();
          modelTan=Math.tan((gear.camera?.fov||55)*Math.PI/360)||.52;
          const worldFov=(g.camera?.fov>0?g.camera.fov:(R.tuning&&R.tuning.fov)||68);
          worldTan=Math.tan(worldFov*Math.PI/360)||.67;
        }
      }
      const muzzle=R.V();
      if(cam){
        const nx=cam.x/(-cam.z*modelTan*aspect), ny=cam.y/(-cam.z*modelTan);
        const rx=Math.cos(yaw), rz=-Math.sin(yaw);
        const ux=Math.sin(yaw)*Math.sin(pitch), uy=Math.cos(pitch), uz=Math.cos(yaw)*Math.sin(pitch);
        const sx=nx*depth*worldTan*aspect, sy=ny*depth*worldTan;
        muzzle.copy(point).addScaledVector(dir,depth);
        muzzle.x+=rx*sx+ux*sy;muzzle.y+=uy*sy;muzzle.z+=rz*sx+uz*sy;
      }else{
        const p=g.player, cy=Math.cos(yaw), sy=Math.sin(yaw);
        const eye=point.y;
        muzzle.set(p.x+cy*.026+dir.x*.42,eye-.052+dir.y*.42,p.z-sy*.026+dir.z*.42);
      }
      if(dist<.55)muzzle.copy(point).addScaledVector(dir,Math.max(.015,dist-.05));
      return muzzle;
    }
    // Per-frame cast for the cutter. The beam must follow the live aim each
    // frame (no 25 Hz stale gap) so sweeping the beam leaves a continuous cut.
    laserRay(force=false){
      const g=this.game,p=g.player,gear=g.gear,item=gear?.items?.[gear?.slot];
      const full=!!(gear&&gear.camera&&gear.poseView&&gear.viewFrame&&gear.firingSolution&&
        item?.spec?.tool==='laser'&&item.root?.position?.set&&p?.camera);
      if(full){
        gear.poseView();
        const spec=item.spec,now=g.elapsed||0,c=this.laserCache;
        const stale=!c||c.full!==true||force||now-c.at>=LASER_MAX_VISUAL_CAST||now<c.at;
        let origin,target,hit,dist,dir,range;
        if(stale){
          // The model is aligned to the crosshair before this solution is
          // taken, so the beam, muzzle and held cutter share one direction.
          const sol=gear.firingSolution(spec,{targetKick:0,viewKick:0});
          const end=sol.hit?.point?sol.hit.point.clone():sol.target.clone();
          const camDist=sol.cameraPoint.distanceTo(end);
          this.laserCache={at:now,full:true,sol,end,camDist,hit:sol.hit,range:sol.range};
          origin=sol.point.clone();
          target=end.clone();
          dir=target.clone().sub(origin);
          dist=dir.length();
          if(dist>1e-5)dir.multiplyScalar(1/dist);
          else {dir=sol.dir.clone();dist=sol.range;}
          hit=sol.hit?{...sol.hit}:null;
          range=sol.range;
        }else{
          // World hits are throttled, but the visible emitter and beam start
          // follow the live held pose every rendered frame.
          const frame=gear.viewFrame(spec,{targetKick:0,viewKick:0,prepared:true});
          target=frame.cameraPos.clone().addScaledVector(frame.cameraDir,c.camDist);
          origin=frame.muzzle.clone();
          dir=target.clone().sub(origin);
          dist=dir.length();
          if(dist>1e-5)dir.multiplyScalar(1/dist);
          else {dir=c.sol.dir.clone();dist=c.range;}
          hit=c.hit?{...c.hit,point:target.clone(),distance:dist}:null;
          range=c.range;
        }
        return {dir,hit,dist,target,muzzle:origin,range};
      }
      const f=g.space.floor(p.x,p.z), eye=p.eye+f;
      const yaw=p.yaw,pitch=p.pitch;
      const cy=Math.cos(yaw), sy=Math.sin(yaw), cp=Math.cos(pitch), sp=Math.sin(pitch);
      const dir=R.V(-sy*cp,sp,-cy*cp);
      const point=R.V(p.x,eye,p.z);
      const now=g.elapsed||0, c=this.laserCache;
      const stale=!c||!c.point||force||now-c.at>=LASER_MAX_VISUAL_CAST||now<c.at;
      if(stale){
        const hit=this.cast(point,dir,LASER_REACH);
        const dist=hit?hit.distance:LASER_REACH;
        this.laserCache={at:now,point:point.clone(),dir:dir.clone(),hit,dist};
      }
      const hit=this.laserCache.hit, dist=this.laserCache.dist;
      const target=point.clone().addScaledVector(dir,dist);
      const muzzle=this.laserMuzzle(point,dir,yaw,pitch,dist);
      const beam=target.clone().sub(muzzle);
      const beamLen=beam.length();
      const beamDir=beamLen>1e-5?beam.multiplyScalar(1/beamLen):dir.clone();
      return {dir:beamDir,hit,dist:Math.max(.04,beamLen),target,muzzle};
    }
    laserTransform(r){
      TA.copy(r.target).sub(r.muzzle);
      const len=Math.max(.04,TA.length());
      TA.multiplyScalar(1/len);
      TB.copy(r.muzzle).add(r.target).multiplyScalar(.5);
      for(const b of [this.beam,this.beamHalo]){
        b.position.copy(TB);
        b.quaternion.setFromUnitVectors(UP,TA);
        b.scale.set(1,len,1);
        b.visible=true;
      }
      return len;
    }
    emitCutSparks(r){
      const x=r.target.x-r.dir.x*.03, y=r.target.y-r.dir.y*.03, z=r.target.z-r.dir.z*.03;
      const rnd=Math.random;
      // white-hot contact flash
      this.spark(x,y,z,0,0,0,.14+rnd()*.1,.075,0xfff3d6,0,0,1.5);
      // thin warm splash, thrown back and up from the cut
      const n=2+(rnd()<.45?1:0);
      const cols=[0xffd27a,0xffa544,0xff7c2c,0xffe7b0];
      for(let i=0;i<n;i++){
        const side=(rnd()-.5)*3.4;
        this.spark(x,y,z,
          side-r.dir.x*.5+r.dir.z*(rnd()-.5)*.8,
          .7+rnd()*2.9-r.dir.y*.7,
          (rnd()-.5)*3.4-r.dir.z*.5-r.dir.x*(rnd()-.5)*.8,
          .038+rnd()*.05,.17+rnd()*.27,cols[(rnd()*cols.length)|0],9.6,2.3,.5);
      }
      if(rnd()<.3){
        this.spark(x,y,z,(rnd()-.5)*1.1,.5+rnd()*.8,(rnd()-.5)*1.1,.034,.5+rnd()*.25,0xff7a2a,7.5,1.1,.35);
      }
    }
    // Carve the wall along the cutter's path. A hit opens its compact cell at
    // once (walk collision walls are disabled synchronously by Building), and
    // the segment from the previous frame's contact point fills any gap left by
    // a fast sweep or fixed step. Damage is per crossed cell, never a radius
    // multiplier, so one contact cannot erase the whole building.
    laserCut(r){
      const hit=r.hit;
      if(!hit||!hit.stage)return 0;
      const stage=hit.stage;
      if(hit.part&&hit.part.glass){
        if(stage.shatter(hit.part)){
          this.game.fx?.burst?.(hit.point.x,hit.point.y,hit.point.z,"glass");
          this.game.sound.crash?.();
        }
        return 0;
      }
      const prev=this.laserPrev;
      let opened=0;
      if(prev&&prev.stage===stage&&prev.point){
        const dx=hit.point.x-prev.point.x,dy=hit.point.y-prev.point.y,dz=hit.point.z-prev.point.z;
        if(dx*dx+dy*dy+dz*dz<=LASER_STROKE_MAX*LASER_STROKE_MAX)
          opened=stage.cutSegment(prev.point,hit.point,r.dir,hit.cell,LASER_CUT_TOL);
        else opened=stage.cutSegment(hit.point,hit.point,r.dir,hit.cell,LASER_CUT_TOL);
      }else opened=stage.cutSegment(hit.point,hit.point,r.dir,hit.cell,LASER_CUT_TOL);
      if(opened>0){
        this.game.debris?.spray?.(hit.point,r.dir,opened>1?8:3);
        this.game.fx?.burst?.(hit.point.x,hit.point.y,hit.point.z,"stone");
      }
      return opened;
    }
    // Explicit on/off from Gear: beam, emitter light and loop react on the
    // same event/frame as the trigger. Sparks already in flight keep their
    // short cool-down as the brief afterglow.
    toolHold(kind,v){
      if(kind!=="laser")return;
      if(v>0){
        if(!this.laserOn){
          this.laserOn=true;this.laserCache=null;this.laserPrev=null;this.laserSpark=0;
          this.game.sound.laserStart?.();
        }
      }else{
        const was=this.laserOn||this.beam.visible||this.beamHalo.visible||this.flash._laser;
        this.laserOn=false;this.laserCache=null;this.laserPrev=null;this.laserSpark=0;
        if(!was)return;
        this.beam.visible=false;this.beamHalo.visible=false;
        if(this.flash._laser)this.flash.intensity=0;
        this.flash._laser=false;
        this.game.sound.laserStop?.();
      }
    }
    updateLaser(dt){
      if(!this.laserOn){this.laserPrev=null;return;}
      const r=this.laserRay(false);
      this.laserTransform(r);
      const g=this.game;
      this.flash.position.copy(r.target);
      this.flash.intensity=8.5+Math.sin((g.elapsed||0)*63)*3.1;
      this.flash._laser=true;
      // Live path: cut the segment swept since the previous frame and keep the
      // contact point for the next frame. No distance falloff inside reach.
      if(r.hit&&r.hit.stage&&r.dist<=LASER_REACH+.001){
        this.laserCut(r);
        this.laserPrev=!r.hit.part?.glass?{stage:r.hit.stage,point:r.hit.point.clone()}:null;
      }else this.laserPrev=null;
      this.laserSpark-=dt;
      let guard=0;
      if(r.dist<LASER_REACH-.15){
        while(this.laserSpark<=0&&guard++<3){
          this.laserSpark+=.034;
          this.emitCutSparks(r);
        }
      }else if(this.laserSpark<0)this.laserSpark=0;
      if(this.laserSpark<0)this.laserSpark=0;
    }
    fire(kind="rocket",solution){
      const g=this.game;
      if(kind==="laser"){
        const r=this.laserRay(true);
        this.laserTransform(r);
        if(!this.laserOn){this.laserOn=true;g.sound.laserStart?.();}
        this.laserSpark=Math.min(this.laserSpark,.002);
        this.laserCut(r);
        this.laserPrev=r.hit&&r.hit.stage&&!r.hit.part?.glass?{stage:r.hit.stage,point:r.hit.point.clone()}:null;
        this.hitCreature(r.muzzle,r.dir,r.dist,38);
        return;
      }
      const shot=(kind==="rocket"&&solution)||this.aim();
      const {point,dir}=shot;
      if(kind==="charge"||kind==="ball"){
        const p=g.player, rx=Math.cos(p.yaw), rz=-Math.sin(p.yaw);
        const mesh=kind==="charge"?this.makeCharge():this.makeBall();
        mesh.position.copy(point).addScaledVector(dir,kind==="charge"?.38:.34)
          .addScaledVector(R.V(rx,0,rz),.12).addScaledVector(UP,kind==="charge"?-.15:-.11);
        if(kind==="charge"){
          // Launch upright with the timer face toward the thrower, so the
          // dial, hazard plate and landing direction stay readable in flight.
          const zAxis=dir.clone().negate();
          const xAxis=new T.Vector3().crossVectors(UP,zAxis);
          if(xAxis.lengthSq()<1e-4)xAxis.set(1,0,0);
          xAxis.normalize();
          const yAxis=new T.Vector3().crossVectors(zAxis,xAxis);
          mesh.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(xAxis,yAxis,zAxis));
        }else mesh.quaternion.setFromUnitVectors(UP,dir);
        g.scene.add(mesh);
        const speed=kind==="ball"?21:12;
        const v=dir.clone().multiplyScalar(speed);
        v.y+=kind==="ball"?3.2:2.4;
        if(kind==="charge"){
          const model=mesh.userData;
          this.projectiles.push({kind,mesh,v,age:0,trail:0,rest:false,beep:0,spin:0,leds:model.leds,needle:model.needle,pulse:model.pulse});
          g.kick=.016;
          g.sound.chargeThrow?.();
        }else{
          this.projectiles.push({kind,mesh,v,age:0,trail:0,rest:false});
          g.kick=.036;
          g.sound.ballThrow?.();
        }
        return;
      }
      const mesh=new T.Mesh(this.geometries[kind],this.materials[kind]);
      const muzzle=point.clone();
      mesh.position.copy(muzzle);
      mesh.quaternion.setFromUnitVectors(UP,dir);
      g.scene.add(mesh);
      const v=dir.clone().multiplyScalar(72);
      this.projectiles.push({kind,mesh,v,age:0,trail:0,rest:false,origin:muzzle.clone(),muzzle:muzzle.clone(),dir:dir.clone(),fresh:true});
      // The first rendered launch frame already carries the rocket and the
      // muzzle smoke/fire at the same model-space origin as the tracer ray.
      this.flash.position.copy(muzzle).addScaledVector(dir,.04);
      this.flash.intensity=Math.max(this.flash.intensity,18);
      this.flash._laser=false;
      if(Array.isArray(this.cloud)&&this.cloud.length){
        this.puff(muzzle.x,muzzle.y,muzzle.z,.48,"fire",dir.x*.9,.18+dir.y*.3,dir.z*.9);
        this.puff(muzzle.x,muzzle.y,muzzle.z,.42,"smoke",dir.x*.45,.22+dir.y*.15,dir.z*.45);
      }
      g.kick=.058;
      g.sound.voice("noise",720,132,.37,.73);
      g.sound.voice("lowpass",1310,142,.46,.85);
    }
    // Thrown delayed charge: matches the held original's shell proportions,
    // rubber wraps, carry handle, tilted 5-bar timer/needle and hazard plate.
    makeCharge(){
      const group=new T.Group(),m=this.toolMats,G=this.toolGeos;
      const add=(parent,geo,mat,x,y,z,rx=0,ry=0,rz=0)=>{
        const o=new T.Mesh(geo,mat);o.position.set(x,y,z);o.rotation.set(rx,ry,rz);parent.add(o);return o;
      };
      // main olive casing with anodised shoulders and bolted corner shoes
      add(group,G.cBody,m.olive,0,0,0);
      for(const s of [-1,1]){
        add(group,G.cEnd,m.dark,s*.198,0,0);
        add(group,G.cBracket,m.steel,s*.213,.072,0,0,0,0);
        add(group,G.cBracket,m.steel,s*.213,-.072,0,0,0,0);
        for(const y of [-.105,.105])for(const z of [-.061,.061])
          add(group,G.cCorner,m.rubber,s*.184,y,z);
      }
      // two rubber shock straps wrapping the shell
      for(const z of [-.061,.061]){
        add(group,G.cStrap,m.rubber,0,0,z);
        for(const x of [-.156,-.078,0,.078,.156]){
          add(group,G.cRib,m.dark,x,.143,z);
          add(group,G.cRib,m.dark,x,-.143,z);
        }
      }
      // carry handle: forged brackets, zinc bar and ribbed rubber sleeve
      for(const s of [-1,1])add(group,G.cBracket,m.dark,s*.13,.164,0);
      add(group,G.cBar,m.zinc,0,.214,0,0,0,Math.PI/2);
      add(group,G.cGrip,m.rubber,0,.214,0,0,0,Math.PI/2);
      for(const x of [-.074,-.026,.026,.074])add(group,G.cRing,m.dark,x,.214,0,0,Math.PI/2,0);
      // magnetic feet and bumper rail under the casing
      for(const x of [-.105,.105])for(const z of [-.048,.048])add(group,G.cPads,m.rubber,x,-.138,z);
      add(group,G.cBand,m.steel,0,-.128,.045,0,0,0);
      // front hazard band with diagonal dark stripes
      add(group,G.cBand,m.paint,0,-.097,.092,0,0,0);
      for(let i=0;i<7;i++)add(group,G.cStripe,m.dark,-.132+i*.044,-.097,.103,0,0,.62);
      // tilted mechanical timer face, bars and needle
      const timer=new T.Group();timer.position.set(-.055,.045,.102);timer.rotation.x=-.22;group.add(timer);
      add(timer,G.cHouse,m.dark,0,0,.01);
      add(timer,G.cRing2,m.paint,0,0,.043);
      add(timer,G.cBezel,m.zinc,0,0,.046);
      add(timer,G.cFace,m.face,0,0,.039);
      add(timer,G.cHub,m.zinc,0,.008,.054);
      for(let i=0;i<12;i++){
        const a=i*Math.PI*2/12,c=Math.cos(a),s=Math.sin(a);
        if(s<-.48)continue; // lower arc holds the countdown bars
        add(timer,G.cTick,i%3?m.ivory:m.paint,c*.061,s*.061,.052,0,0,a-Math.PI/2);
      }
      const leds=[];
      for(let i=0;i<5;i++)leds.push(add(timer,G.cBar5,this.ledMats.dim,-.044+i*.022,-.022,.053));
      const needle=new T.Group();needle.position.set(0,.008,.058);timer.add(needle);
      add(needle,G.cNeedle,this.ledMats.amber,0,0,0);
      const pulse=add(timer,G.cPulse,this.ledMats.dim,0,-.071,.052);
      // warning plate on the right, readable from the throwing side
      const warn=new T.Mesh(this.chargeFrontGeos.warn,this.warnMat);
      warn.position.set(.133,.025,.0935);group.add(warn);
      // pull ring and safety pin on the left shoulder
      add(group,G.cPin,m.zinc,-.236,.018,.018,0,0,Math.PI/2);
      add(group,G.cPull,m.paint,-.268,.018,.018,0,0,.2);
      // stencil on the back face
      const back=new T.Mesh(this.chargeFrontGeos.label,this.chargeBackMat);
      back.position.set(0,-.006,-.0915);back.rotation.y=Math.PI;group.add(back);
      group.userData={leds,needle,pulse};
      return group;
    }
    makeBall(){
      const group=new T.Group(),m=this.toolMats,G=this.toolGeos;
      group.add(new T.Mesh(this.geometries.ball,this.materials.ball));
      const band=new T.Mesh(G.bBand,m.paint);band.rotation.x=Math.PI/2;group.add(band);
      const seam=new T.Mesh(G.bSeam,m.steel);seam.rotation.y=Math.PI/2;group.add(seam);
      const eye=new T.Mesh(G.bEye,m.zinc);eye.position.set(0,.42,0);group.add(eye);
      return group;
    }
    hitCreature(origin,dir,max,power){
      let nearest=null,distance=max;
      for(const u of this.game.horde.pool){
        if(!u.active||u.hp<=0)continue;
        const diff=R.V(u.x-origin.x,1.16-origin.y,u.z-origin.z);
        const d=diff.dot(dir);
        if(d<-.4||d>=distance||diff.addScaledVector(dir,-d).lengthSq()>.74)continue;
        nearest=u;distance=Math.max(0,d);
      }
      if(nearest){this.game.horde.hit(nearest,power,4.2);this.game.hit=.16;}
      return nearest?distance:null;
    }
    burst(point,dir,hit,kind){
      const g=this.game;
      if(kind==="ball"){
        this.wallHit(hit,dir,3.7);
        g.sound.ballImpact();g.sound.land(6,8);
        // short, low dust skirt and bright metal chips; nothing lingers
        for(let i=0;i<6;i++){
          const a=i/6*R.TAU+Math.random()*.6, sp=.9+Math.random()*.7;
          this.puff(point.x+Math.cos(a)*.38,point.y-.14+Math.random()*.18,point.z+Math.sin(a)*.38,
            .8+Math.random()*.55,"dust",Math.cos(a)*sp,.28+Math.random()*.2,Math.sin(a)*sp,.5+Math.random()*.18,.6);
        }
        for(let i=0;i<11;i++){
          const a=Math.random()*R.TAU, sp=3+Math.random()*5;
          this.spark(point.x-dir.x*.12,point.y-dir.y*.12,point.z-dir.z*.12,
            Math.cos(a)*sp-dir.x*.8,1.2+Math.random()*3.4-dir.y*1.2,Math.sin(a)*sp-dir.z*.8,
            .045+Math.random()*.055,.2+Math.random()*.25,i%3?0xffb055:0xff7530,11,2.2,.5);
        }
        this.spark(point.x-dir.x*.15,point.y-dir.y*.15,point.z-dir.z*.15,0,0,0,1.5,.11,0xffd9a0,0,0,1.8);
        this.flash.position.copy(point).addScaledVector(dir,-.3);
        this.flash.intensity=24;this.flash._laser=false;
        return;
      }
      if(hit?.stage)this.wallHit(hit,dir,kind==="charge"?6.9:5.2);
      else g.debris.spray(point,dir,10);
      for(const u of g.horde.pool){
        if(!u.active||u.hp<=0)continue;
        const dx=u.x-point.x,dy=1.15-point.y,dz=u.z-point.z;
        if(Math.hypot(dx,dy,dz)>5.8)continue;
        if(g.space.trace(point.x,point.y,point.z,dx,dy,dz,1,0,false,true))continue;
        g.horde.hit(u,132,6.3);g.hit=.18;
      }
      this.flash.position.copy(point);this.flash.intensity=74;this.flash._laser=false;
      if(kind!=="charge"){
        for(let i=0;i<13;i++){
          const p=point.clone().addScaledVector(R.V(Math.random()-.5,Math.random()*.52,Math.random()-.5),3.5);
          this.puff(p.x,p.y,p.z,1.5+Math.random()*2.3,i<5?"fire":"dust");
        }
        g.sound.impact(1);g.sound.fracture(false);
        return;
      }
      // Delayed charge: layered white core, fire, slow smoke and a fast low
      // dust ring that dies out (no hanging cloud), plus pooled warm embers.
      const bx=point.x-dir.x*.35,by=point.y-dir.y*.35,bz=point.z-dir.z*.35;
      this.spark(bx,by,bz,0,0,0,4.4,.125,0xfff7e2,0,0,1.15);
      this.spark(bx,by,bz,0,0,0,2.7,.21,0xffc06a,0,0,1.4);
      for(let i=0;i<7;i++){
        const a=i/7*R.TAU+Math.random()*.5, sp=1.4+Math.random()*2.8;
        this.puff(bx+Math.cos(a)*.5,by+(Math.random()-.3)*.7,bz+Math.sin(a)*.5,
          1.6+Math.random()*1.9,"fire",Math.cos(a)*sp,.5+Math.random()*.9,Math.sin(a)*sp,.23+Math.random()*.12,1.2);
      }
      for(let i=0;i<5;i++){
        const a=i/5*R.TAU+Math.random()*.6;
        this.puff(bx+Math.cos(a)*.7,by+.4+Math.random()*.5,bz+Math.sin(a)*.7,
          2.2+Math.random()*1.4,"smoke",Math.cos(a)*.9,.55+Math.random()*.45,Math.sin(a)*.9,.85+Math.random()*.25,1.5);
      }
      for(let i=0;i<14;i++){
        const a=i/14*R.TAU+.13+Math.random()*.2, sp=3.6+Math.random()*2.8;
        this.puff(point.x+Math.cos(a)*.5,point.y-.22+Math.random()*.3,point.z+Math.sin(a)*.5,
          1.1+Math.random()*.9,"dust",Math.cos(a)*sp,.25+Math.random()*.55,Math.sin(a)*sp,.52+Math.random()*.26,.5);
      }
      for(let i=0;i<18;i++){
        const a=Math.random()*R.TAU, sp=4+Math.random()*8;
        this.spark(bx,by,bz,Math.cos(a)*sp,(Math.random()-.25)*6.5,Math.sin(a)*sp,
          .05+Math.random()*.07,.3+Math.random()*.5,i%3?0xffb055:0xff6a28,6.5,1.9,.45);
      }
      g.sound.chargeBlast();
      g.sound.fracture(false);
    }
    updateChargeProjectile(p){
      const prog=Math.min(1,p.age/1.65);
      const pos=p.mesh.position;
      while(p.beep<this.fuseBeeps.length&&p.age>=this.fuseBeeps[p.beep]){
        p.beep++;
        this.game.sound.chargeTick?.(prog,p.beep);
        this.spark(pos.x,pos.y,pos.z,0,0,0,.4+prog*.42,.115,0xffa84a,0,0,1.7);
        this.flash.position.copy(pos);
        this.flash.intensity=Math.max(this.flash.intensity,5+prog*8);
        this.flash._laser=false;
      }
      const remain=Math.max(1,5-Math.floor(prog*5.2));
      const period=.34+(.085-.34)*prog*prog;
      const on=(p.age%period)<period*(.64-prog*.22);
      const live=prog>.62?this.ledMats.hot:this.ledMats.amber;
      // Remaining bars stay readable; the separate pulse lamp blinks faster
      // as the fuse progresses.
      for(let i=0;i<5;i++)p.leds[i].material=i<remain?live:this.ledMats.dim;
      if(p.pulse){
        p.pulse.material=on?live:this.ledMats.dim;
        p.pulse.scale.setScalar(on?.88+Math.sin(p.age*42)*.16:1);
      }
      p.needle.rotation.z=-(prog*R.TAU*1.6+p.age*2.4);
    }
    // Mount a landed charge so the dial and bars keep facing the thrower:
    // upright on floors, stuck flat on walls and props.
    settleCharge(p,hit,direction){
      const pos=p.mesh.position, hp=hit?.point;
      if(hp&&Math.abs(direction.y)>.58){
        const yaw=Math.atan2(-direction.x,-direction.z);
        const fy=this.game.space.floor(hp.x,hp.z);
        pos.set(hp.x+direction.x*.24,fy+.158,hp.z+direction.z*.24);
        p.mesh.rotation.order='YXZ';
        p.mesh.rotation.set(-Math.PI/2,yaw,p.spin||0);
        return;
      }
      if(hp)pos.copy(hp).addScaledVector(direction,-.094);
      const zAxis=TD.copy(direction).negate();
      const xAxis=new T.Vector3().crossVectors(UP,zAxis);
      if(xAxis.lengthSq()<1e-4)xAxis.set(1,0,0);
      xAxis.normalize();
      const yAxis=new T.Vector3().crossVectors(zAxis,xAxis);
      p.mesh.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(xAxis,yAxis,zAxis));
      if(p.spin)p.mesh.rotateZ(p.spin);
    }
    stepProjectile(p,dt){
      p.age+=dt;
      if(p.kind==="charge"){
        this.updateChargeProjectile(p);
        if(p.age>=1.65){
          const dir=p.lastDirection??R.V(0,0,-1);
          const nearby=p.hit??this.cast(p.mesh.position,dir,4.4);
          this.burst(p.mesh.position,dir,nearby,"charge");
          return false;
        }
      }
      if(p.age>3.4)return false;
      if(p.rest)return true;
      // The rocket reaches a surface at the end of this tick and detonates on
      // the next one. Keeping the contact frame visible matters on slow frames
      // (dt clamped at 0.1 s) and also lets the smoke trail read the impact.
      if(p.impact){
        this.burst(p.impact.origin,p.impact.direction,p.impact.hit,p.kind);
        return false;
      }
      if(p.kind!=="rocket")p.v.y-=8.5*dt;
      const length=p.v.length()*dt;
      const direction=p.v.clone().normalize();
      const origin=p.mesh.position;
      const hit=this.cast(origin,direction,length);
      let creature=null;
      if(p.kind!=="charge")creature=this.hitCreature(origin,direction,hit?.distance??length,p.kind==="rocket"?124:97);
      if(hit||creature!==null){
        origin.addScaledVector(direction,(creature??hit.distance)*.99);
        if(p.kind==="charge"){
          p.rest=true;p.hit=hit;p.lastDirection=direction;
          this.settleCharge(p,hit,direction);
          this.updateChargeProjectile(p);
          this.game.sound.chargeLand?.();
          const q=p.mesh.position;
          this.puff(q.x,q.y-.09,q.z,.75,"dust",0,.4,0,.42,.7);
          for(let i=0;i<4;i++)this.spark(q.x,q.y,q.z,(Math.random()-.5)*2.2,1+Math.random()*1.6,(Math.random()-.5)*2.2,
            .035+Math.random()*.03,.2+Math.random()*.16,0xffb055,8,2.5,.5);
          return true;
        }
        if(p.kind==="rocket"){
          p.mesh.position.copy(origin);
          p.impact={origin:origin.clone(),direction:direction.clone(),hit:creature===null?hit:null};
          return true;
        }
        this.burst(origin,direction,creature===null?hit:null,p.kind);
        return false;
      }
      origin.addScaledVector(direction,length);
      if(p.kind==="charge"){p.spin=(p.spin||0)+dt*.6;p.mesh.rotateZ(dt*.6);}
      else p.mesh.rotateX(dt*(p.kind==="ball"?5.4:4));
      if(p.kind==="rocket"){
        p.mesh.quaternion.setFromUnitVectors(UP,direction);
        const trailStep=.81;
        p.trail+=length;
        for(let i=0;i<8&&p.trail>=trailStep;i++){
          const q=origin.clone().addScaledVector(direction,-p.trail);
          this.puff(q.x,q.y,q.z,.48,i===0?"fire":"smoke");
          p.trail-=trailStep;
        }
      }
      return true;
    }
    update(dt){
      for(let i=this.projectiles.length-1;i>=0;i--){
        const p=this.projectiles[i];
        // A rocket is born inside gear.update(), before rockets.update() in the
        // same simulation frame. Keep it at the muzzle for its launch frame, even
        // at low frame rates (dt capped at 0.1 s), so it never tunnels through a
        // close wall before the muzzle flash and projectile are ever rendered.
        if(p.fresh){p.fresh=false;continue;}
        if(this.stepProjectile(p,dt))continue;
        this.game.scene.remove(p.mesh);this.projectiles.splice(i,1);
      }
      for(const stage of this.stages)stage.update(dt);
      this.syncMarks();
      // Keep the muzzle/burst flash readable for a beat even when simulation dt is
      // clamped at 0.1 s on a slow frame; at 60 Hz it still fades in ~0.3 s.
      this.flash.intensity*=Math.exp(-dt*12);
      this.updateLaser(dt);
      // pooled sparks & embers (short winding-down afterglow)
      const floor=this.game.space.floor;
      for(const s of this.sparks)if(s.visible){
        const u=s.userData;
        u.age+=dt;
        const q=u.age/u.life;
        if(q>=1){s.visible=false;continue;}
        if(u.grav){
          u.vy-=u.grav*dt;
          const d=Math.exp(-u.drag*dt);
          u.vx*=d;u.vz*=d;
          s.position.x+=u.vx*dt;s.position.y+=u.vy*dt;s.position.z+=u.vz*dt;
          const fy=floor(s.position.x,s.position.z)+.02;
          if(s.position.y<fy){s.position.y=fy;u.vy*=-.32;u.vx*=.55;u.vz*=.55;}
        }
        s.scale.setScalar(u.size*(1+q*(u.grow-1)));
        s.material.opacity=(1-q*q)*Math.min(1,q*14+.3);
      }
      for(const s of this.cloud)if(s.visible){
        const u=s.userData;
        u.age+=dt;
        const q=R.clamp(u.age/u.duration);
        s.position.x+=u.vx*dt;s.position.y+=u.vy*dt;s.position.z+=u.vz*dt;
        s.scale.setScalar(u.size*(.62+q*u.grow));
        s.material.opacity=(u.flame?.91:.65)*(1-q);
        if(q>=1)s.visible=false;
      }
      if(!this.laserOn){this.beam.visible=false;this.beamHalo.visible=false;}
    }
    flush(){for(const stage of this.stages)stage.flush();}
  }
  R.Ordnance=Ordnance;
})(window.Rime,window.RimeGPU?window.RimeGPU.THREE:THREE);
