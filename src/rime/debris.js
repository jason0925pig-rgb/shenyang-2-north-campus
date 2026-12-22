(function(R,T){
  'use strict';
  // GPU rigid bodies (three-avbd) for the survival destructible scenery.
  // The solver runs on the same WebGPU device as the renderer. Poses are read
  // back only for awake bodies; sleeping pieces are fixed until a new contact
  // wakes them (or retire their GPU slot, see the slot budget below).
  const STEP=1/60, ACTIVE_CAP=96, MAX_BODIES=128, SLEEP_KEEP=24;
  const SMALL=64, MAX_WRECKS=160, MAX_SHADOWS=18, MAX_AGE=9;
  // Saturated/large collapses may put distant pieces on a budgeted visual
  // fallback. It reuses the same cell meshes and applyLarge(), has no GPU body,
  // and only lands on the flat ground with a couple of light bounces; real
  // multi-piece contact piles remain the job of the foreground GPU bodies.
  const SIMPLIFIED_CAP=512, SIMPLE_GRAVITY=-19, SIMPLE_BOUNCE=.24;
  const SIMPLE_MAX_BOUNCES=2, SIMPLE_MAX_AGE=8, GROUND_Y=.04;
  // Motion budget: a simplified wave never writes more than this many cell
  // transforms into instance buffers per update; the cursor rotates fairly so
  // every falling piece is refreshed while the worst-case instance upload stays
  // bounded. Spin is capped for the same reason (no exploding tumble pose).
  const SIMPLE_CELL_BUDGET=4096, SIMPLE_SPIN_CAP=6.5, SIMPLE_AIR_DRAG=.18;
  // three-avbd allocates `maxBodies` slots once; .add() reuses free slots and
  // returns null at the cap. 128 slots = 1 ground + up to 96 awake + 24 sleeping
  // wrecks kept in the solver so later impacts can wake them + 7 spare. Parked
  // gravel owns no GPU body: a small piece gets a slot only while flying and
  // returns it on sleep/retire. Any sleeping wreck beyond SLEEP_KEEP frees its
  // slot as well while keeping its landed visual pose.
  const HIDDEN=new T.Matrix4().makeTranslation(0,-2000,0);
  const q=new T.Quaternion(),M=new T.Matrix4();
  const offset=R.V(),scale=R.V(1,1,1),lift=R.V(),euler=new T.Euler();
  const ZERO=[0,0,0],UP_Q=[0,0,0,1];

  // Chipped irregular shards are shared by the gravel pool. Several asymmetric
// outlines, broken (non-parallel) end rings and clipped corners keep the small
// rubble from reading as repeated wedges. Exposed fracture faces use a fresh
// warm aggregate palette while the outer faces keep the weathered facade tone.
  const PROFILES=[
    [[-.5,-.32],[.12,-.5],[.52,-.22],[.37,.44],[-.41,.33]],
    [[-.48,-.24],[-.04,-.5],[.46,-.36],[.53,.06],[.26,.48],[-.28,.44],[-.52,.1]],
    [[-.52,-.38],[.02,-.46],[.5,-.16],[.44,.28],[.06,.5],[-.34,.36],[-.56,-.04]],
    [[-.46,-.42],[.18,-.48],[.5,-.3],[.34,-.04],[.48,.34],[-.08,.46],[-.42,.28],[-.56,-.08]],
    [[-.44,-.34],[-.12,-.52],[.36,-.44],[.54,-.06],[.22,.22],[.3,.48],[-.26,.42],[-.5,.12]]
  ];
  const WEATHERED=[0x8c8a86,0x75747a,0x9a958c,0x66676d];
  const CORE=[0x515057,0x5f5c5e,0x47464d];
  const FRACTURE=[0xd8cebc,0xb9ad98,0xcbb9a0,0xa59686,0xe5dbc9,0x9a8d7d];
  function addShard(out,size,rand,ox,oy,oz,tone){
    const pts=PROFILES[Math.floor(rand()*PROFILES.length)%PROFILES.length];
    const n=pts.length;
    const h=size*(.34+rand()*.38),z=size*(.42+rand()*.45);
    const fx=(rand()-.5)*.34,fz=(rand()-.5)*.22,fs=.48+rand()*.3;
    const verts=[];
    for(const k of [-1,1]){
      const s=k===1?fs:1;
      const twist=(rand()-.5)*.34;
      for(const [px,pz] of pts){
        const radial=1+(rand()-.5)*.24;
        const cx=px*Math.cos(twist)-pz*Math.sin(twist),cz=px*Math.sin(twist)+pz*Math.cos(twist);
        const zJit=1+(rand()-.5)*.32;
        const yJit=(rand()-.5)*h*.24;
        verts.push([
          ox+(cx*radial*size*s+(k===1?fx*size:0)),
          oy+k*h*.5+yJit,
          oz+(cz*radial*z*zJit*s+(k===1?fz*size:0))
        ]);
      }
    }
    const faces=[[...Array(n).keys()].reverse().map(i=>i+n),[...Array(n).keys()]];
    for(let i=0;i<n;i++){
      const j=(i+1)%n;faces.push([i,j,j+n,i+n]);
    }
    const pick=(list)=>list[Math.floor(rand()*list.length)%list.length];
    for(const [i,f] of faces.entries()){
      let base;
      if(i===0)base=pick(WEATHERED);          // weathered outer surface
      else if(i===1)base=pick(FRACTURE);      // freshly exposed back face
      else base=pick(i%3===0?CORE:FRACTURE);  // chipped sides / inner layers
      const c=new T.Color(base).multiplyScalar((.72+rand()*.42)*tone);
      for(let j=2;j<f.length;j++)for(const k of [f[0],f[j-1],f[j]]){
        const v=verts[k];
        const shade=.93+rand()*.15;
        out.pos.push(v[0],v[1],v[2]);
        out.color.push(c.r*shade,c.g*shade,c.b*shade);
      }
    }
  }
  function fragment(size,rand){
    const out={pos:[],color:[]};
    const h=size*(.34+rand()*.38),z=size*(.42+rand()*.45);
    // One primary chunk plus one or two tiny satellite chips merged into the
    // same BufferGeometry: local debris granularity without adding instances.
    addShard(out,size,rand,0,0,0,1);
    const extra=rand()<.72?1+(rand()<.34?1:0):0;
    for(let i=0;i<extra;i++){
      const a=rand()*Math.PI*2, off=size*(.33+rand()*.17);
      addShard(out,size*(.2+rand()*.2),rand,Math.cos(a)*off,(rand()-.5)*h*.5,Math.sin(a)*off*.72,.9+rand()*.16);
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(out.pos,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(out.color,3));
    geo.computeVertexNormals();
    return {geo,dims:[size*1.16,h,z*1.14]};
  }

  class Debris {
    constructor(game){
      this.game=game;
      this.ready=false;this.world=null;this.reading=false;this.destroyed=false;
      this.gen=0;this.resetStep=0;
      this.awake=new Set();this.byBody=new Map();this.sleeping=[];
      this.caps=Object.freeze({active:ACTIVE_CAP,maxBodies:MAX_BODIES,sleepKeep:SLEEP_KEEP,
        small:SMALL,maxWrecks:MAX_WRECKS,maxShadows:MAX_SHADOWS,maxAge:MAX_AGE,
        simplified:SIMPLIFIED_CAP,simpleBounces:SIMPLE_MAX_BOUNCES});
      this.stats={spawned:0,slept:0,retired:0,maxLiveBodies:1,
        simplified:0,simplifiedLanded:0,simplifiedBounces:0,maxSimplified:0};
      // Fixed-size transform slots for simplified falls. No per-frame objects
      // are allocated: applyLarge() consumes the pos/rot arrays in place.
      this.simple=Array.from({length:SIMPLIFIED_CAP},()=>({
        active:false,landed:false,batch:null,owner:null,reason:'',
        p:new T.Vector3(),dim:new T.Vector3(),half:new T.Vector3(),
        pos:[0,0,0],rot:[0,0,0,1],vel:[0,0,0],ang:[0,0,0],
        angle:[0,0,0],age:0,bounces:0,shadow:null
      }));
      this.simpleFree=Array.from({length:SIMPLIFIED_CAP},(_,i)=>SIMPLIFIED_CAP-1-i);
      this.simpleOwners=new Set();this.simpleActive=0;this.simplePeak=0;this.simpleCursor=0;
      this.shadowMaterial=new T.MeshBasicMaterial({map:R.contactMap(),transparent:true,depthWrite:false,opacity:.76});
      this.plane=new T.PlaneGeometry();
      this.shadowPool=[];this.shadowInUse=0;
      const random=R.random(5416);
      const mat=new T.MeshLambertMaterial({vertexColors:true});
      this.small=Array.from({length:SMALL},(_,i)=>{
        const size=.19+random()**1.6*.62;
        const {geo,dims}=fragment(size,random);
        const mesh=new T.Mesh(geo,mat);mesh.visible=false;
        game.scene.add(mesh);
        return {mesh,size,dims,shadow:null,age:0,still:0,slow:false,asleep:true,retired:false,
          mass:.7+size*3,b:null,col:null,park:[8,-320-i*2.2,-40]};
      });
      this.large=[];
      this.colliders=new Set();
      this.rand=R.random(34671);
      this.active=this.peak=this.clock=this.soundDelay=this.dustDelay=0;
      this.contacts=this.released=this.retired=0;
      this.initPromise=this.init();
      this.initPromise.catch(error=>{this.initError=error;console.error('RimeGPU physics:',error)});
    }
    async init(){
      const GPU=window.RimeGPU;
      const world=await GPU.createWorld(this.game.renderer,{maxBodies:MAX_BODIES,gravity:[0,-19,0],dt:STEP,iterations:9,maxContactEvents:4096});
      if(this.destroyed){world.destroy();return}
      world.readbackEvery=0;
      this.world=world;
      // A deep slab: its top stays on the campus ground so swept-away pieces
      // can never cross the mid-plane and be pushed out through the bottom.
      this.ground=world.addBox({size:[570,40,602],position:[40,-19.967,-69],fixed:true,friction:.74});
      world.onContact(event=>this.contact(event));
      // Upload the ground and issue one warm-up step/render compile. Parked
      // gravel has no bodies yet, so idle scenes leave 127 GPU slots free.
      world.step();
      this.resetStep=world.stepCount;
      this.ready=true;
      world.read().catch(()=>{});
    }
    acquireShadow(w,d){
      if(this.shadowInUse>=MAX_SHADOWS)return null;
      let m=this.shadowPool.pop();
      if(!m){
        m=new T.Mesh(this.plane,this.shadowMaterial);
        m.rotation.x=-Math.PI/2;
        this.game.scene.add(m);
      }
      this.shadowInUse++;
      m.scale.set(Math.max(.5,w)*1.55,Math.max(.5,d)*1.55,1);
      m.visible=false;
      return m;
    }
    releaseShadow(e){
      const m=e&&e.shadow;if(!m)return;
      m.visible=false;e.shadow=null;
      this.shadowInUse=Math.max(0,this.shadowInUse-1);
      this.shadowPool.push(m);
    }
    addSmallBody(e,spawn){
      const [w,h,d]=e.dims;
      const body=this.world.addBox({
        size:[w*.94,h,d*.94],position:spawn.pos,rotation:spawn.rot,
        velocity:spawn.vel,angularVelocity:spawn.ang,
        density:e.mass/(w*h*d),friction:.74,reportContacts:true
      });
      if(!body)return null;
      e.b=body;this.byBody.set(body,e);
      this.stats.maxLiveBodies=Math.max(this.stats.maxLiveBodies,this.byBody.size);
      return body;
    }
    dropBody(e){
      const body=e&&e.b;if(!body)return;
      this.byBody.delete(body);
      if(body.alive)body.remove();
      e.b=null;
    }
    wake(e){
      if(!e||!e.asleep||!e.b||!e.b.alive||this.awake.size>=ACTIVE_CAP)return;
      const j=this.sleeping.indexOf(e);
      if(j>=0)this.sleeping.splice(j,1);
      if(e.b.fixed)e.b.setFixed(false);
      e.asleep=false;e.retired=false;
      e.age=0;e.still=0;e.slow=false;
      this.awake.add(e);
      this.active=this.awake.size;
      this.peak=Math.max(this.peak,this.active);
    }
    contact(ev){
      if(ev.type!=='begin'||ev.step<=this.resetStep)return;
      this.contacts++;
      const ea=this.byBody.get(ev.a),eb=this.byBody.get(ev.b);
      if(ea&&ea.asleep)this.wake(ea);
      if(eb&&eb.asleep)this.wake(eb);
      if(this.game.state!=='playing')return;
      const heavy=ea&&ea.batch?ea:(eb&&eb.batch?eb:null);
      const mass=heavy?heavy.mass:(ea?ea.mass:(eb?eb.mass:0));
      if(!(mass>0))return;
      const v=ev.impulse/mass;
      if(v<2.2)return;
      if(heavy&&v>4&&!this.dustDelay){
        this.game.rockets.puff(ev.point[0],.35,ev.point[2],2.8,'dust');
        this.dustDelay=.038;
      }
      if(this.soundDelay<=0){
        this.game.sound.land(mass,v);
        if(heavy&&v>7)this.game.sound.crash();
        this.soundDelay=heavy?.109:.065;
      }
    }
    reset(){
      this.gen++;
      const world=this.world;
      this.cancelSimple(null);
      this.clearColliders();
      for(const e of this.simple){
        if(e.shadow)this.releaseShadow(e);
        e.active=false;e.landed=false;e.batch=null;e.owner=null;e.reason='';
        e.age=0;e.bounces=0;e.vel[0]=e.vel[1]=e.vel[2]=0;e.ang[0]=e.ang[1]=e.ang[2]=0;
      }
      this.simpleFree=Array.from({length:SIMPLIFIED_CAP},(_,i)=>SIMPLIFIED_CAP-1-i);
      this.simpleActive=0;this.simplePeak=0;this.simpleCursor=0;
      for(const e of this.large){
        this.dropBody(e);this.releaseShadow(e);
      }
      this.large.length=0;
      this.sleeping.length=0;
      this.awake.clear();
      for(const e of this.small){
        this.dropBody(e);this.releaseShadow(e);this.removeSmallCollider(e);
        e.asleep=true;e.retired=false;e.age=e.still=0;e.slow=false;
        e.mesh.visible=false;
        e.mesh.position.set(e.park[0],e.park[1],e.park[2]);e.mesh.quaternion.set(0,0,0,1);
      }
      this.byBody.clear();
      this.rand=R.random(34671);
      this.active=this.peak=this.clock=this.soundDelay=this.dustDelay=0;
      this.contacts=this.released=this.retired=0;
      this.stats.spawned=this.stats.slept=this.stats.retired=0;this.stats.maxLiveBodies=1;
      this.stats.simplified=this.stats.simplifiedLanded=this.stats.simplifiedBounces=0;
      this.stats.maxSimplified=0;
      this.resetStep=world?world.stepCount:0;
    }
    colliderSpace(){
      const sp=this.game?.space;
      return sp&&typeof sp.add==='function'&&typeof sp.resize==='function'&&typeof sp.remove==='function'?sp:null;
    }
    dropCollider(batch){
      if(!batch?.collider)return;
      if(this.game?.space?.remove)this.game.space.remove(batch.collider);
      this.colliders.delete(batch.collider);
      batch.collider=null;
    }
    clearColliders(){
      const sp=this.game?.space;
      if(sp&&typeof sp.remove==='function')for(const c of this.colliders)sp.remove(c);
      this.colliders.clear();
    }
    // Every visible chunk owns an axis-aligned proxy in the same 12 m grid the
    // player, enemies and ray casts already use. The proxy follows the rigid
    // pose (OBB extents projected to AABB) so rubble blocks walking and can be
    // stood on with Space's normal vertical-interval collision.
    aabbFromPose(pos,rot,dim,out){
      const hx=Math.max(.05,dim.x*.47),hy=Math.max(.05,dim.y*.48),hz=Math.max(.05,dim.z*.47);
      const x=rot?rot[0]:0,y=rot?rot[1]:0,z=rot?rot[2]:0,w=rot?rot[3]:1;
      const r00=1-2*(y*y+z*z),r01=2*(x*y-z*w),r02=2*(x*z+y*w);
      const r10=2*(x*y+z*w),r11=1-2*(x*x+z*z),r12=2*(y*z-x*w);
      const r20=2*(x*z-y*w),r21=2*(y*z+x*w),r22=1-2*(x*x+y*y);
      const ex=Math.abs(r00)*hx+Math.abs(r01)*hy+Math.abs(r02)*hz;
      const ey=Math.abs(r10)*hx+Math.abs(r11)*hy+Math.abs(r12)*hz;
      const ez=Math.abs(r20)*hx+Math.abs(r21)*hy+Math.abs(r22)*hz;
      out[0]=pos[0]-ex;out[1]=pos[0]+ex;out[2]=pos[2]-ez;out[3]=pos[2]+ez;out[4]=pos[1]-ey;out[5]=pos[1]+ey;
      return out;
    }
    updateCollider(e,pos,rot){
      const batch=e?.batch;
      if(!batch)return;
      const sp=this.colliderSpace();if(!sp)return;
      let c=batch.collider;
      if(!c){
        c=sp.add(0,0,.001,.001,0,0);
        batch.collider=c;this.colliders.add(c);
      }
      const dim=e.dim||batch.bounds.getSize(R.V());
      const a=this.aabbFromPose(pos,rot,dim,this._ca||(this._ca=[0,0,0,0,0,0]));
      sp.resize(c,a[0],a[1],a[2],a[3],a[4],a[5],true);
    }
    updateSmallCollider(e){
      if(!e)return;
      const sp=this.colliderSpace();if(!sp)return;
      if(!e.col){e.col=sp.add(0,0,.001,.001,0,0);this.colliders.add(e.col);}
      const m=e.mesh,p=m.position,q=m.quaternion;
      const a=this.aabbFromPose([p.x,p.y,p.z],[q.x,q.y,q.z,q.w],{x:e.dims[0],y:e.dims[1],z:e.dims[2]},
        this._ca||(this._ca=[0,0,0,0,0,0]));
      sp.resize(e.col,a[0],a[1],a[2],a[3],a[4],a[5],true);
    }
    removeSmallCollider(e){
      if(!e?.col)return;
      if(this.game?.space?.remove)this.game.space.remove(e.col);
      this.colliders.delete(e.col);
      e.col=null;
    }
    launch(e){
      if(e.b&&e.b.alive&&e.b.fixed)e.b.setFixed(false);
      e.age=0;e.still=0;e.slow=false;e.asleep=false;e.retired=false;
      this.awake.add(e);
      this.active=this.awake.size;this.released++;
      this.peak=Math.max(this.peak,this.active);
    }
    spray(p,axis,n=15){
      if(!this.ready)return;
      const r=this.rand;
      for(const e of this.small){
        if(n<=0||this.awake.size>=ACTIVE_CAP-8)break;
        if(!e.asleep||e.b)continue;
        this.removeSmallCollider(e);
        const a=r()*R.TAU, speed=(2.1+r()*5.5)/Math.sqrt(e.size);
        const x=Math.cos(a),z=Math.sin(a);
        const pos=[p.x+x*(.9+r()),Math.max(.61,p.y+r()*2-1),p.z+z*(.9+r())];
        euler.set(r()*4,r()*4,r()*4);q.setFromEuler(euler);
        const rot=[q.x,q.y,q.z,q.w];
        const vel=[(x+axis.x)*speed,2+r()*7,(z+axis.z)*speed];
        const ang=[(r()-.5)*16,(r()-.5)*16,(r()-.5)*16];
        let body=this.addSmallBody(e,{pos,rot,vel,ang});
        if(!body){this.retireOldest(1);body=this.addSmallBody(e,{pos,rot,vel,ang});}
        if(!body)break;
        e.mesh.position.set(pos[0],pos[1],pos[2]);
        e.mesh.quaternion.set(rot[0],rot[1],rot[2],rot[3]);
        e.mesh.visible=true;
        if(!e.shadow&&pos[1]<3.2)e.shadow=this.acquireShadow(e.size,e.size);
        if(e.shadow){e.shadow.position.set(pos[0],.067,pos[2]);e.shadow.visible=pos[1]<3.2;}
        this.stats.spawned++;
        this.launch(e);n--;
      }
    }
    // Release one compact falling piece (one cell, or a small window-bearing
    // wall slice), including its trim and glass attachments. Each piece owns
    // an independent rigid body transform until it sleeps or retires.
    drop(batch){
      if(!this.ready||!batch||!batch.cells||!batch.cells.length||batch.dispatched||batch.simple||this.awake.size>=ACTIVE_CAP)return false;
      const bounds=batch.bounds;
      const p=bounds.getCenter(R.V()),dim=bounds.getSize(R.V());
      const r=this.rand;
      const w=Math.max(.28,dim.x),h=Math.max(.24,dim.y),d=Math.max(.28,dim.z);
      const mass=Math.max(1.2,Math.min(42,w*h*d*4.2));
      const sx=w*.94,sy=h*.97,sz=d*.94;
      const v=batch.velocity;
      const pose={
        size:[sx,sy,sz],
        position:[p.x,Math.max(p.y,sy*.5+.04),p.z],
        velocity:[v.x,v.y,v.z],
        angularVelocity:[(r()-.5)*3.0+v.z*.27,(r()-.5)*2.6,(r()-.5)*3.0-v.x*.27],
        density:mass/(sx*sy*sz),friction:.74,reportContacts:true
      };
      let body=this.world.addBox(pose);
      if(!body){this.retireOldest(1);body=this.world.addBox(pose);}
      if(!body)return false;
      const e={b:body,batch,p,dim,mass,age:0,still:0,slow:false,asleep:false,retired:false,
        shadow:this.acquireShadow(w,d)};
      if(e.shadow)e.shadow.visible=false;
      this.large.push(e);this.byBody.set(body,e);
      this.updateCollider(e,pose.position,UP_Q);
      this.stats.spawned++;
      this.stats.maxLiveBodies=Math.max(this.stats.maxLiveBodies,this.byBody.size);
      this.launch(e);
      return true;
    }
    // Budgeted visual fallback for waiting/distant chunks. This deliberately
    // owns no three-avbd slot and never touches awake/active, so the 96-body GPU
    // foreground remains intact. Cells keep their existing meshes and flow
    // through applyLarge() exactly like GPU batches.
    dropSimple(batch,reason){
      if(!this.ready||!batch||!batch.cells||!batch.cells.length||batch.dispatched||batch.simple)return false;
      const index=this.simpleFree.pop();
      if(index===undefined)return false;
      const e=this.simple[index];
      batch.bounds.getCenter(e.p);batch.bounds.getSize(e.dim);
      const r=this.rand;
      const w=Math.max(.28,e.dim.x),h=Math.max(.24,e.dim.y),d=Math.max(.28,e.dim.z);
      const spin=batch.chunk?.34:.95;
      const v=batch.velocity;
      e.batch=batch;e.owner=batch.owner;e.reason=reason||'saturated';
      e.half.set(w*.5,h*.5,d*.5);
      e.pos[0]=e.p.x;e.pos[1]=Math.max(e.p.y,h*.5+GROUND_Y);e.pos[2]=e.p.z;
      e.vel[0]=v.x;e.vel[1]=v.y;e.vel[2]=v.z;
      const cap=(n)=>Math.max(-SIMPLE_SPIN_CAP,Math.min(SIMPLE_SPIN_CAP,n));
      e.ang[0]=cap(((r()-.5)*3+v.z*.27)*spin);
      e.ang[1]=cap(((r()-.5)*2.6)*spin);
      e.ang[2]=cap(((r()-.5)*3-v.x*.27)*spin);
      e.angle[0]=e.angle[1]=e.angle[2]=0;
      e.rot[0]=e.rot[1]=e.rot[2]=0;e.rot[3]=1;
      e.age=0;e.bounces=0;e.landed=false;e.active=true;
      e.shadow=this.acquireShadow(w,d);
      batch.simple=true;
      this.simpleActive++;this.simplePeak=Math.max(this.simplePeak,this.simpleActive);
      this.stats.simplified++;this.stats.maxSimplified=Math.max(this.stats.maxSimplified,this.simpleActive);
      this.applyLarge(e,e.pos,e.rot);
      return true;
    }
    cancelSimple(owner){
      let n=0;
      for(let i=0;i<this.simple.length;i++){
        const e=this.simple[i];
        if(!e.active||(owner&&e.owner!==owner))continue;
        if(e.shadow)this.releaseShadow(e);
        if(e.batch)this.dropCollider(e.batch);
        if(e.batch)e.batch.simple=false;
        e.active=false;e.landed=false;e.batch=null;e.owner=null;e.reason='';
        e.age=0;e.bounces=0;e.vel[0]=e.vel[1]=e.vel[2]=0;e.ang[0]=e.ang[1]=e.ang[2]=0;
        this.simpleFree.push(i);n++;
      }
      this.simpleActive=Math.max(0,this.simpleActive-n);
      return n;
    }
    simpleExtent(e){
      const x=e.rot[0],y=e.rot[1],z=e.rot[2],w=e.rot[3];
      return Math.abs(2*(x*y+w*z))*e.half.x+
        Math.abs(1-2*(x*x+z*z))*e.half.y+
        Math.abs(2*(y*z-w*x))*e.half.z;
    }
    updateSimple(dt){
      if(!this.simpleActive)return;
      const owners=this.simpleOwners;owners.clear();
      let budget=SIMPLE_CELL_BUDGET;
      const len=this.simple.length,cursor=this.simpleCursor||0;
      for(let n=0;n<len;n++){
        const i=(cursor+n)%len;
        const e=this.simple[i];
        if(!e.active)continue;
        e.age+=dt;
        e.vel[1]+=SIMPLE_GRAVITY*dt;
        e.pos[0]+=e.vel[0]*dt;e.pos[1]+=e.vel[1]*dt;e.pos[2]+=e.vel[2]*dt;
        e.angle[0]+=e.ang[0]*dt;e.angle[1]+=e.ang[1]*dt;e.angle[2]+=e.ang[2]*dt;
        euler.set(e.angle[0],e.angle[1],e.angle[2]);q.setFromEuler(euler);
        e.rot[0]=q.x;e.rot[1]=q.y;e.rot[2]=q.z;e.rot[3]=q.w;
        const floor=this.simpleExtent(e)+GROUND_Y;
        let settled=false;
        if(e.pos[1]<=floor){
          e.pos[1]=floor;
          if(e.vel[1]<-1.8&&e.bounces<SIMPLE_MAX_BOUNCES&&e.age<SIMPLE_MAX_AGE){
            e.bounces++;this.stats.simplifiedBounces++;
            e.vel[1]=Math.min(-e.vel[1]*SIMPLE_BOUNCE,2.8);
            e.vel[0]*=.64;e.vel[2]*=.64;
            e.ang[0]*=.55;e.ang[1]*=.55;e.ang[2]*=.55;
          }else settled=true;
        }else if(e.age>=SIMPLE_MAX_AGE){
          // Safety valve: never leave a simplified piece hanging forever.
          e.pos[1]=floor;settled=true;
        }
        const owner=e.batch&&e.batch.owner;
        if(settled){
          e.vel[0]=e.vel[1]=e.vel[2]=0;e.ang[0]=e.ang[1]=e.ang[2]=0;
          e.landed=true;
          this.applyLarge(e,e.pos,e.rot);
          if(owner)owners.add(owner);
          if(e.shadow)this.releaseShadow(e);
          e.active=false; // keep batch/owner: landed slots stay indexed for mark raycasts until reused
          this.simpleActive=Math.max(0,this.simpleActive-1);
          this.stats.simplifiedLanded++;this.simpleFree.push(i);
        }else{
          // Fair rotating motion budget: physics advances every frame, but
          // instance-buffer writes are capped per update. Landed pieces above
          // always flush, so their resting pose is exact.
          const cells=e.batch&&e.batch.cells?e.batch.cells.length:1;
          if(cells<=budget){
            this.applyLarge(e,e.pos,e.rot);
            budget-=cells;
            if(owner)owners.add(owner);
          }else this.stats.simpleDeferred=(this.stats.simpleDeferred||0)+1;
        }
      }
      this.simpleCursor=(cursor+1)%len;
      for(const owner of owners){
        if(owner&&typeof owner.flush==='function')owner.flush();
      }
    }
    // Read-only index of visible detached scenery fragments: GPU bodies still
    // rendered (awake, sleeping or parked) and simplified pieces in flight or
    // landed. Hidden/retired pieces are omitted. Batches are reused in place.
    visibleFragments(out=[]){
      out.length=0;
      for(const e of this.large)if(e.batch&&!e.hidden)out.push(e.batch);
      for(const e of this.simple)if(e.batch&&(e.active||e.landed))out.push(e.batch);
      return out;
    }
    // World-space transform for a piece: T(pos) R(rot) T(-p)
    applyLarge(e,pos,rot){
      q.set(rot[0],rot[1],rot[2],rot[3]);
      offset.copy(e.p).applyQuaternion(q);
      lift.set(pos[0]-offset.x,pos[1]-offset.y,pos[2]-offset.z);
      M.compose(lift,q,scale);
      e.batch.owner.move(e.batch.cells,M);
      this.updateCollider(e,pos,rot);
      const sh=e.shadow;
      if(sh){
        sh.position.set(pos[0],.067,pos[2]);
        sh.visible=pos[1]>-2&&pos[1]<Math.max(e.dim.y,e.dim.x,e.dim.z)+.6;
      }
    }
    sleep(e){
      if(!e)return;
      if(!e.asleep){
        e.asleep=true;this.awake.delete(e);
        if(e.batch)this.stats.slept++;
      }
      e.slow=false;e.still=0;
      // Freeze the resting body in the solver. If a later collision wakes it,
      // wake() unfixes it first; otherwise it cannot drift unseen in mid-air.
      if(e.b&&e.b.alive&&!e.b.fixed)e.b.setFixed(true);
      if(e.batch){
        e.batch.owner.flush();
        if(e.b&&e.b.alive){this.sleeping.push(e);this.trimSleeping();}
        this.recycle();
      }else{
        // Gravel keeps its resting visual pose but returns its GPU slot now.
        this.dropBody(e);
        this.releaseShadow(e);
        this.updateSmallCollider(e);
      }
      this.active=this.awake.size;
    }
    // Sleeping wrecks beyond SLEEP_KEEP give back their GPU slot; their visual
    // stays parked in the last read-back pose and reset restores the building.
    trimSleeping(){
      while(this.sleeping.length>SLEEP_KEEP){
        const e=this.sleeping.shift();
        if(!e||!e.b)continue;
        this.dropBody(e);
        e.retired=true;
      }
    }
    retireOldest(n){
      let freed=0;
      while(freed<n&&this.sleeping.length){
        const e=this.sleeping.shift();
        if(!e||!e.b)continue;
        this.dropBody(e);
        e.retired=true;
        freed++;
      }
      return freed;
    }
    // Keep the visual table bounded too: the oldest sleeping wrecks leave the
    // tracked list (their already-applied visual pose remains on the mesh).
    recycle(){
      while(this.large.length>MAX_WRECKS){
        const i=this.large.findIndex(e=>e.asleep);
        if(i<0)break;
        const e=this.large.splice(i,1)[0];
        this.dropBody(e);
        this.releaseShadow(e);
        const j=this.sleeping.indexOf(e);
        if(j>=0)this.sleeping.splice(j,1);
      }
      this.active=this.awake.size;
    }
    // Expired / out-of-bounds pieces are retired instead of frozen mid-air.
    retire(e,puff=false){
      if(!e)return;
      const body=e.b;
      const pos=body&&body.alive?body.position:null;
      this.dropBody(e);
      this.awake.delete(e);
      const j=this.sleeping.indexOf(e);
      if(j>=0)this.sleeping.splice(j,1);
      e.asleep=true;e.slow=false;e.still=0;e.retired=true;
      this.retired++;this.stats.retired++;
      if(e.batch){
        this.dropCollider(e.batch);
        if(!e.hidden){
          e.hidden=true;
          e.batch.owner.move(e.batch.cells,HIDDEN);
          e.batch.owner.flush();
        }
        if(puff&&pos&&pos[1]>-2)this.game.rockets.puff(pos[0],pos[1],pos[2],1.35,'dust');
        this.releaseShadow(e);
        const k=this.large.indexOf(e);
        if(k>=0)this.large.splice(k,1);
      }else{
        this.removeSmallCollider(e);
        e.mesh.visible=false;
        e.mesh.position.set(e.park[0],e.park[1],e.park[2]);
        e.mesh.quaternion.set(0,0,0,1);
        this.releaseShadow(e);
      }
      this.active=this.awake.size;
    }
    requestRead(){
      if(this.reading||!this.ready)return;
      const list=[];
      for(const e of this.awake)if(e.b&&e.b.alive)list.push(e.b);
      if(!list.length)return;
      this.reading=true;
      const gen=this.gen,world=this.world;
      world.read(list).then(()=>{
        this.reading=false;
        if(gen!==this.gen||this.world!==world)return;
        this.processRead(list);
      },error=>{
        this.reading=false;
        if(gen===this.gen)console.error('RimeGPU readback:',error);
      });
    }
    // Only bodies included in the readback have fresh poses: bodies woken
    // while the read was in flight keep their previous state until the next one.
    processRead(list){
      let flushed=null;
      for(const b of list){
        const e=this.byBody.get(b);
        if(!e||!e.b||!e.b.alive||!this.awake.has(e))continue;
        const pos=b.position,rot=b.rotation,vel=b.velocity,ang=b.angularVelocity;
        if(![pos[0],pos[1],pos[2],rot[0],rot[1],rot[2],rot[3]].every(Number.isFinite)){
          this.retire(e,false);continue;
        }
        const v2=vel[0]*vel[0]+vel[1]*vel[1]+vel[2]*vel[2];
        const w2=ang[0]*ang[0]+ang[1]*ang[1]+ang[2]*ang[2];
        e.slow=v2<.46&&w2<.8;
        if(!e.slow)e.still=0;
        if(e.batch){
          this.applyLarge(e,pos,rot);flushed=e.batch.owner;
        }else{
          const m=e.mesh;
          m.position.set(pos[0],pos[1],pos[2]);
          m.quaternion.set(rot[0],rot[1],rot[2],rot[3]);
        }
        if(e.shadow){
          e.shadow.position.set(pos[0],.067,pos[2]);
          e.shadow.visible=pos[1]>-2&&pos[1]<(e.batch?Math.max(e.dim.y,e.dim.x,e.dim.z)+.6:3.2);
        }
        if(e.slow&&e.still>.5){this.sleep(e);continue;}
        // MAX_AGE is a safety valve for a jittering or over-water piece. Only
        // pieces already resting on ground/debris may sleep there; an airborne
        // or fast-expiring one is retired (hidden + dust) so nothing hovers.
        if(e.age>=MAX_AGE||pos[1]<-25){
          const hy=e.batch?e.dim[1]:e.dims[1];
          if(e.slow||pos[1]<=.6+hy)this.sleep(e);
          else this.retire(e,pos[1]>-2);
        }
      }
      if(flushed)flushed.flush();
    }
    update(dt){
      this.soundDelay=Math.max(0,this.soundDelay-dt);
      this.dustDelay=Math.max(0,this.dustDelay-dt);
      if(!this.ready)return;
      // Simplified falls advance on every frame, even when no GPU body is awake.
      this.updateSimple(dt);
      for(const e of [...this.awake]){
        e.age+=dt;if(e.slow)e.still+=dt;
        if(e.age>MAX_AGE+4){
          if(e.slow)this.sleep(e);else this.retire(e,false);
        }
      }
      this.active=this.awake.size;
      if(!this.active)return;
      this.clock+=dt;
      let steps=0,stepped=false;
      while(this.clock>=STEP&&steps<4){this.clock-=STEP;this.world.step();steps++;stepped=true}
      if(this.clock>STEP*2)this.clock=0;
      if(stepped)this.requestRead();
      this.peak=Math.max(this.peak,this.active);
    }
  }
  R.Debris=Debris;
})(window.Rime,window.RimeGPU?window.RimeGPU.THREE:THREE);