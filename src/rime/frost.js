(function(R,T){
  'use strict';
  const temp=new T.Matrix4(),source=new T.Matrix4(),pivot=new T.Vector3();
  // Each set contains original campus draw calls. Group their individual
  // instances into panels and move matching windows, trim and roof together.
  class Scenery {
    constructor(game,set,index) {
      this.game=game;
      this.set=set;
      this.age=-1;
      this.barriers=game.space.boxes.slice(set.first,set.end);
      for(const b of this.barriers)b.stage=this;
      this.parts=[];
      this.tiles=[];
      const cells=new Map(),rand=R.random(1350+index);
      const record=(node,i,matrix)=>{
        const x=Math.floor(matrix.elements[12]/10),z=Math.floor(matrix.elements[14]/10);
        // Keep the main facade, glass and canopy in the same moving strip.
        const key=set.name==='main'?x:x*256+z;
        if(!cells.has(key)){
          const tile={x:0,z:0,count:0,delay:.16+rand()*.69,turn:(rand()-.5)*.21,
            tilt:(rand()-.5)*.33,transform:new T.Object3D()};
          cells.set(key,tile);this.tiles.push(tile);
        }
        const t=cells.get(key);
        t.x+=matrix.elements[12];t.z+=matrix.elements[14];t.count++;
        this.parts.push({node,i,t,matrix:matrix.clone()});
      };
      for(const node of set.nodes){
        node.updateMatrix();
        if(node.isInstancedMesh) {
          node.instanceMatrix.setUsage(T.DynamicDrawUsage);
          for(let i=0;i<node.count;i++){
            node.getMatrixAt(i,source);record(node,i,source);
          }
        } else record(node,-1,node.matrix);
      }
      const density=set.name==='main'?64:18;
      const rubble=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshLambertMaterial(),cells.size*density);
      const o=new T.Object3D(),palette=[0x8e999f,0xe4e8ed,0xb0bcc7,0x47566b,0x738999];
      let j=0;
      for(const tile of this.tiles){
        tile.x/=tile.count;tile.z/=tile.count;
        for(let i=0;i<density;i++){
          const long=i%3===0;
          o.position.set(tile.x+rand()*9-4.5,.06+rand()*.19,tile.z+(rand()-.5)*(density===64?24:9));
          o.scale.set(long?2+rand()*2:.46+rand()*1.4,.19+rand()*.32,.33+rand()*.97);
          o.rotation.set((rand()-.5)*.48,rand()*R.TAU,(rand()-.5)*.37);
          o.updateMatrix();
          rubble.setMatrixAt(j,o.matrix);
          rubble.setColorAt(j++,new T.Color(palette[i%5]));
        }
      }
      rubble.visible=false;
      game.scene.add(rubble);this.rubble=rubble;
      this.rest=set.nodes.map(n=>[n,n.visible,n.frustumCulled]);
    }
    reset(){
      if(this.age<0)return;
      for(const [node,vis,cull] of this.rest) {
        node.visible=vis;node.frustumCulled=cull;
        if(node.isInstancedMesh)node.instanceMatrix.needsUpdate=true;
      }
      for(const {node,i,matrix} of this.parts) {
        if(i<0)matrix.decompose(node.position,node.quaternion,node.scale);
        else node.setMatrixAt(i,matrix);
      }
      for(const b of this.barriers)this.game.space.set(b,true);
      this.age=-1;this.rubble.visible=false;
    }
    begin(point){
      if(this.age>=0)return;
      this.age=0;
      this.point=point.clone();
      this.game.debris.scatter(point.x,point.y,point.z);
      for(const n of this.set.nodes)n.frustumCulled=false;
      for(const t of this.tiles)t.puff=false;
    }
    update(dt,cloud){
      if(this.age<0||this.age>=2.7)return;
      const game=this.game,last=this.age;
      this.age+=dt;
      if(last<.59&&this.age>=.59)game.sound.fracture(false);
      if(last<1.47&&this.age>=1.47) {
        game.sound.land(10,7);
        game.debris.scatter(this.point.x,1,this.point.z);
      }
      if(this.age>1.28){
        this.rubble.visible=true;
        this.rubble.position.y=-.94*(1-R.smooth((this.age-1.28)/.72));
      }
      if(this.age>=2.7){
        for(const n of this.set.nodes)n.visible=false;
        for(const b of this.barriers)game.space.set(b,false);
        return;
      }
      for(const t of this.tiles){
        const v=R.clamp((this.age-t.delay)/1.56);
        const fall=v*v,tilt=R.smooth(v);
        const o=t.transform;
        o.scale.y=1-.68*tilt;
        o.rotation.set(t.tilt*tilt,t.turn*tilt,t.turn*tilt);
        pivot.set(t.x,0,t.z).applyQuaternion(o.quaternion);
        o.position.set(t.x-pivot.x,-pivot.y-16*fall+Math.sin(31*this.age)*.039,t.z-pivot.z);
        o.updateMatrix();
        if(!t.puff&&v>.47) {
          t.puff=true;
          cloud.puff(t.x,2,t.z,10);
          cloud.puff(t.x-1.5,1,t.z+(this.set.name==='main'?12:3),7.5);
          cloud.puff(t.x+1.5,1,t.z-(this.set.name==='main'?12:3),8);
        }
      }
      for(const {node,i,t,matrix} of this.parts){
        temp.multiplyMatrices(t.transform.matrix,matrix);
        if(i<0)temp.decompose(node.position,node.quaternion,node.scale);
        else node.setMatrixAt(i,temp);
      }
      for(const n of this.set.nodes)if(n.isInstancedMesh)n.instanceMatrix.needsUpdate=true;
    }
  }

  class Frost {
    constructor(game) {
      this.game=game;
      this.stages=game.campus.stages.map((s,i)=>new Scenery(game,s,i));
      this.ray=new T.Raycaster();
      this.origin=R.V();this.dir=R.V();this.pos=R.V();
      this.bolt=R.group(game.scene);
      const shell=new T.Mesh(new T.IcosahedronGeometry(.172,1),
        new T.MeshBasicMaterial({color:0xc4f3ff}));
      this.bolt.add(shell);
      const vapor=R.canvasMap(96,96,g=>{
        const a=g.createRadialGradient(48,48,0,48,48,48);
        a.addColorStop(0,'#ebf6ff');a.addColorStop(.34,'#c4dceaaf');a.addColorStop(1,'#b0d1ee00');
        g.fillStyle=a;g.fillRect(0,0,96,96);
      });
      const mist=new T.SpriteMaterial({map:vapor,depthWrite:false,transparent:true});
      this.cloud=Array.from({length:116},()=>{
        const s=new T.Sprite(mist.clone());
        game.scene.add(s);return s;
      });
      this.rings=[0,1].map(i=>{
        const mesh=new T.Mesh(new T.TorusGeometry(1,i?.015:.034,6,48),
          new T.MeshBasicMaterial({color:i?0x88cbf3:0xecfaff,transparent:true,depthWrite:false}));
        mesh.rotation.x=i?1.57:0;
        game.scene.add(mesh);return mesh;
      });
      this.reset();
    }
    reset(){
      this.cursor=0;this.target=null;
      this.bolt.visible=false;
      this.impact=0;
      for(const sprite of this.cloud)sprite.visible=false;
      for(const ring of this.rings)ring.visible=false;
      for(const stage of this.stages)stage.reset();
    }
    puff(x,y,z,size,trail=false){
      const s=this.cloud[this.cursor++%this.cloud.length];
      s.position.set(x,y,z);s.visible=true;
      s.userData={age:0,duration:trail?.38:1.39,size,drift:Math.random()-.5};
      s.scale.setScalar(size);s.material.opacity=trail?.85:.57;
    }
    fire(){
      const game=this.game,p=game.player;
      this.dir.set(-Math.sin(p.yaw),Math.tan(p.pitch),-Math.cos(p.yaw)).normalize();
      this.origin.set(p.x,p.eye+game.space.floor(p.x,p.z),p.z);
      this.pos.copy(this.origin);
      this.bolt.visible=true;
      this.bolt.position.copy(this.pos);
      this.distance=0;this.trail=0;
      this.limit=this.dir.y<0?Math.min(142,-this.origin.y/this.dir.y):142;
      this.target=null;
      // Cast once against the render meshes for tall scenery and openings.
      // Short, generic walk barriers alone don't describe the skyline.
      const {x,y,z}=this.origin,d=this.dir;
      const hit=game.space.trace(x,y,z,d.x,d.y,d.z,this.limit,0,false,true);
      if(hit){this.limit=hit.distance;this.target=hit.box.prop||null;}
      const ray=this.ray;
      ray.set(this.origin,d);
      for(const stage of this.stages){
        if(stage.age>=0)continue;
        ray.far=this.limit;
        const contacts=ray.intersectObjects(stage.set.nodes,false);
        if(!contacts.length||contacts[0].distance>=this.limit)continue;
        this.limit=contacts[0].distance;this.target=stage;
      }
      game.kick=.057;
      game.sound.loose(1);
      game.sound.voice('lowpass',1150,98,.53,.73);
    }
    arrive(){
      this.bolt.visible=false;
      const g=this.game,{x,y,z}=this.pos;
      for(const u of g.horde.pool){
        if(!u.active||u.hp<=0)continue;
        const dx=u.x-x,dz=u.z-z,dy=1.15+g.space.floor(u.x,u.z)-y;
        if(Math.hypot(dx,dy,dz)>6.5)continue;
        if(g.space.trace(x,y,z,dx,dy,dz))continue;
        g.horde.hit(u,132,5.6,2);g.hit=.18;
      }
      if(this.target instanceof Scenery)this.target.begin(this.pos);
      else if(this.target)g.debris.break(this.target,this.dir.x,this.dir.z);
      for(const prop of g.debris.props)
        if(Math.hypot(prop.x-x,prop.z-z,y-1)<4.7)g.debris.break(prop,this.dir.x,this.dir.z);
      g.fx.burst(x,y,z,'ice');
      this.impact=.48;
      for(const ring of this.rings){
        ring.position.copy(this.pos);ring.visible=true;
      }
      this.rings[0].quaternion.copy(g.camera.quaternion);
      for(let i=0;i<10;i++)this.puff(x+Math.cos(i)*1.4,y+Math.random(),z+Math.sin(i)*1.4,1.7);
      g.sound.fracture(true);g.sound.impact(1);
    }
    update(dt){
      const g=this.game;
      if(this.bolt.visible){
        const a=this.origin,d=this.dir;
        const next=Math.min(this.limit,this.distance+dt*78);
        // The game checks the traversed segment, so short frames and long
        // frames hit the same moving creature without tunnelling.
        for(const u of g.horde.pool){
          if(!u.active||u.hp<=0)continue;
          const length2=d.x*d.x+d.z*d.z;
          const t=R.clamp(((u.x-a.x)*d.x+(u.z-a.z)*d.z)/Math.max(.0001,length2),this.distance,next);
          const y=a.y+d.y*t-g.space.floor(u.x,u.z);
          if(y<0||y>2.05||Math.hypot(u.x-a.x-d.x*t,u.z-a.z-d.z*t)>.51)continue;
          if(t<this.limit){this.limit=t;this.target=null;}
        }
        this.distance=Math.min(next,this.limit);
        this.pos.copy(a).addScaledVector(d,this.distance);
        this.bolt.position.copy(this.pos);
        if(this.distance>=this.limit){
          if(this.limit<142)this.arrive();
          else this.bolt.visible=false;
        } else if(this.distance>this.trail){
          this.trail=this.distance+.66;
          this.puff(this.pos.x,this.pos.y,this.pos.z,.26,true);
        }
      }
      for(const stage of this.stages)stage.update(dt,this);
      for(const s of this.cloud)if(s.visible){
        const u=s.userData;
        u.age+=dt;
        const q=R.clamp(u.age/u.duration);
        s.position.x+=u.drift*dt;
        s.position.y+=dt*u.size*.42;
        s.scale.setScalar(u.size*(.56+q*1.86));
        s.material.opacity=.65*(1-q);
        if(q>=1)s.visible=false;
      }
      if(this.impact>0) {
        this.impact=Math.max(0,this.impact-dt);
        for(const r of this.rings){
          r.scale.setScalar(.24+6*(1-this.impact/.48));
          r.material.opacity=this.impact*1.66;
          r.visible=this.impact>0;
        }
      }
    }
  }
  R.Frost=Frost;
})(window.Rime,THREE);
