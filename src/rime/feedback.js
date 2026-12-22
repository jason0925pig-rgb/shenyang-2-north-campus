(function(R,T){
  'use strict';
  // Cosmetic chips, the released arrow and ground pickups are pooled. They
  // never participate in rigid-body solving or obstruct navigation.
  function satchel(){
    const root=new T.Group(),m=new R.Model(root,R.surfaces());
    m.box('rubber',0x302c22,0,.21,0,.59,.37,.345,.061);
    m.box('cloth',0xb6562f,0,.226,0,.606,.36,.36,.062);
    for(const side of [-1,1]){
      m.box('rubber',0x44332a,.206*side,.214,0,.045,.392,.377,.022);
      m.box('light',0xf6ead7,0,.225,side*.181,.071,.23,.01);
      m.box('light',0xf6ead7,0,.225,side*.181,.23,.071,.01);
    }
    m.tube('cloth',0x574132,[[-.126,.409,0],[-.091,.454,0],[.09,.454,0],[.126,.409,0]],.016);
    m.finish();
    R.label(root,1.16,.83,[0,.006,0],[-Math.PI/2,0,0],R.contactMap());
    return root;
  }

  class Feedback {
    constructor(game){
      this.game=game;
      const template=satchel();
      this.bags=Array.from({length:6},()=>{
        const bag=template.clone();game.scene.add(bag);return bag;
      });
      const count=112;
      this.bits=Array.from({length:count},()=>({t:0,v:R.V(),p:R.V(),c:new T.Color()}));
      this.mesh=new T.InstancedMesh(new T.OctahedronGeometry(),new T.MeshBasicMaterial(),count);
      this.mesh.frustumCulled=false;
      this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      this.mesh.setColorAt(0,new T.Color());
      this.tmp=new T.Object3D();
      this.arrow=R.group(game.scene);
      const m=new R.Model(this.arrow,R.surfaces());
      m.rod('coat',0xc69762,[0,0,-.34],[0,0,.34],.012);
      m.rod('cloth',0xf2deab,[0,0,-.34],[0,0,-.246],.026,.015,4);
      m.finish();
      this.start=R.V();this.end=R.V();
      game.scene.add(this.mesh);
    }
    reset(){
      this.serial=this.next=this.mesh.count=this.life=this.heal=0;
      this.arrow.visible=false;
      for(const bit of this.bits)bit.t=0;
      for(const bag of this.bags)bag.visible=false;
      this.drop(5.2,-86.8);this.drop(-6.45,-101);
    }
    drop(x,z){
      const b=this.bags[this.serial++%this.bags.length];
      b.position.set(x,this.game.space.floor(x,z)+.05,z);
      b.rotation.y=Math.sin(x*8+z)*.86;
      b.visible=true;
    }
    fly(x,y,z,dx,dy,dz,range,exact=false){
      const a=exact?range:Math.min(range,dy<0?-y/dy:Infinity);
      if(exact)this.start.set(x,y,z);
      else this.start.set(x+dx*.52+dz*.083,y-.108,z+dz*.52-dx*.083);
      this.end.set(x+dx*a,y+dy*a,z+dz*a);
      this.duration=this.life=R.clamp(a/122,.041,.32);
      this.arrow.position.copy(this.start);
      this.arrow.lookAt(this.end);
    }
    burst(x,y,z,kind){
      const ice=kind==='glass',stone=kind==='stone';
      const count=ice?28:stone?19:9;
      for(let i=0;i<count;i++){
        const b=this.bits[this.next++%this.bits.length];
        const r=Math.random,a=r()*R.TAU,v=1+r()*3;
        b.t=.17+r()*(ice||stone?.47:.2);
        b.p.set(x+r()*.2-.1,y+r()*.25,z+r()*.2-.1);
        b.v.set(Math.sin(a)*v,.54+r()*3.45,Math.cos(a)*v);
        b.c.set(ice?(i%2?0x95cce1:0xe3fbff):stone?0x887b70:i%2?0x41373a:0x9c9788);
        b.size=(ice||stone?.025:.012)*(1+r()*.9);
      }
    }
    update(dt){
      const game=this.game,p=game.player;
      this.heal=Math.max(0,this.heal-dt);
      if(game.health>0&&game.health<100)for(const b of this.bags){
        const dx=b.position.x-p.x,dz=b.position.z-p.z;
        if(!b.visible || dx*dx+dz*dz>1.68 || game.space.trace(p.x,.53,p.z,dx,0,dz))continue;
        b.visible=false;
        this.gain=Math.min(32,100-game.health);
        game.health+=this.gain;
        this.heal=1.25;
        game.sound.pickup();
        break;
      }
      this.arrow.visible=this.life>0;
      if(this.life>0){
        this.life=Math.max(0,this.life-dt);
        this.arrow.position.lerpVectors(this.end,this.start,this.life/this.duration);
      }
      let n=0;
      for(const b of this.bits){
        if(b.t<=0)continue;
        b.t-=dt;b.v.y-=11*dt;
        b.p.addScaledVector(b.v,dt);
        if(b.p.y<0){b.t=0;continue;}
        const s=b.size*R.clamp(b.t*8);
        this.tmp.position.copy(b.p);
        this.tmp.rotation.set(b.t*17,b.t*21,b.p.z);
        this.tmp.scale.set(s*.65,s,s*1.68);
        this.tmp.updateMatrix();
        this.mesh.setMatrixAt(n,this.tmp.matrix);
        this.mesh.setColorAt(n++,b.c);
      }
      this.mesh.count=n;
      if(n)this.mesh.instanceMatrix.needsUpdate=this.mesh.instanceColor.needsUpdate=true;
    }
  }
  R.Feedback=Feedback;
})(window.Rime,window.RimeGPU?window.RimeGPU.THREE:THREE);
