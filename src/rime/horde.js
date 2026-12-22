(function(R,T) {
  'use strict';
  const { clamp,damp,smooth }=R;
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);

  // A local reverse breadth-first field routes the group around obstacles.
  // Rebuild on demand, only when a straight approach is blocked.
  class Navigation {
    constructor(space) {
      this.space=space;
      this.n=87;
      const cells=this.n*this.n;
      this.d=new Int16Array(cells);
      this.queue=new Int16Array(cells);
      this.revision=-1;
    }
    steer(u,p,time) {
      const s=this.space,n=this.n;
      const x=Math.round(p.x),z=Math.round(p.z);
      if (this.revision!==s.revision || ((this.x!==x || this.z!==z) && time>=this.next)) {
        this.revision=s.revision;
        this.x=x; this.z=z; this.next=time+.19;
        this.ox=x-43;this.oz=z-43;
        this.d.fill(-1);
        let head=0,end=0;
        const push=(k,value)=>{
          if (this.d[k]!==-1) return;
          const i=k%n,j=Math.floor(k/n);
          if (!i || !j || i===n-1 || j===n-1 ||
              !s.clear(this.ox+i,this.oz+j,.48,1.78)) {
            this.d[k]=-2;return;
          }
          this.d[k]=value;
          this.queue[end++]=k;
        };
        for (let r=0;r<=4 && end===0;r++)
          for(let a=-r;a<=r;a++)for(let b=-r;b<=r;b++)push((43+b)*n+43+a,0);
        while(head<end) {
          const k=this.queue[head++],v=this.d[k]+1;
          push(k-1,v);push(k+1,v);push(k-n,v);push(k+n,v);
        }
      }
      let best=Infinity,angle=Math.atan2(p.x-u.x,p.z-u.z);
      const i=Math.round(u.x-this.ox),j=Math.round(u.z-this.oz);
      for(let a=-2;a<=2;a++)for(let b=-2;b<=2;b++){
        if(i+a<0||i+a>=n||j+b<0||j+b>=n)continue;
        const cost=this.d[(j+b)*n+i+a];
        if(cost<0||cost>=best)continue;
        const dx=i+a+this.ox-u.x,dz=j+b+this.oz-u.z;
        if(Math.hypot(dx,dz)<.21 || this.space.blocked(u,{x:u.x+dx,z:u.z+dz}))continue;
        best=cost;angle=Math.atan2(dx,dz);
      }
      return angle;
    }
  }

  function pose(unit,game,dt) {
    const {root,bones:b,material}=unit.rig;
    const dead=unit.hp<=0;
    const t=unit.phase, f=unit.stride;
    const gait=unit.gait=damp(unit.gait,dead?0:unit.moving?1:0,11,dt);
    const breath=Math.sin(t*3.1);
    const fall=dead?smooth(unit.down/.79):0;
    const flinch=smooth(unit.stun/.39);
    const swing=unit.swing>0?Math.sin(Math.PI*smooth(1-unit.swing/.86)):0;
    const walk=Math.sin(f)*gait;
    const floor=game.space.floor(unit.x,unit.z);
    const sink=dead?smooth((unit.down-6)/2)*.61:0;
    root.position.set(unit.x,floor-sink,unit.z);
    root.rotation.y=unit.angle;
    b.hip.position.y=.931-.044*gait*Math.abs(Math.sin(f))+.008*breath-.731*fall;
    b.hip.rotation.set(-1.52*fall,.115*walk,.04*walk+.21*fall);
    b.spine.rotation.set(.345+.068*breath+.21*swing-.42*flinch-.19*fall,
      -.21*walk+.19*flinch+.32*swing,.048*Math.sin(t*2.4)+.22*flinch);
    b.neck.rotation.x=-.23+.06*breath;
    b.head.rotation.set(-.08+.078*Math.cos(t*3.9)-.42*flinch-.19*swing,
      .1*Math.sin(t*2.1)-.26*swing,.095+.092*Math.sin(t*1.2));
    b.jaw.rotation.x=.21+.11*Math.sin(t*4)+.27*swing;
    for(const s of [-1,1]) {
      const out=s>0;
      const leg=f+(out?0:Math.PI);
      const knee=Math.max(0,Math.cos(leg))*gait;
      b['thigh'+s].rotation.set(-.18+walk*(out?.52:-.41)-.29*knee+.17*fall,0,s*(.06+.18*fall));
      b['knee'+s].rotation.x=.19+knee*.61+.09*fall;
      b['foot'+s].rotation.x=-.09-knee*.15;
      const reach=(unit.alert?(out?1.31:.95):.18)+.22*breath*s;
      b['arm'+s].rotation.set(-reach+.32*walk*s-(out?1.04:.61)*swing+.59*flinch+fall*.7,
        s*.1,s*(.19+.1*Math.sin(t*2.6+s)+fall*.76+.13*flinch));
      b['elbow'+s].rotation.set(-.37+.19*Math.cos(t*3+s)-.33*flinch,.17*s,-.19*s);
      b['hand'+s].rotation.set(.48+.13*breath-.45*swing,.2*s,-.14*s);
    }
    material.emissive.setRGB(.24*flinch, .08*flinch,0);
    unit.shadow.position.set(unit.x,floor+.059,unit.z);
    unit.shadow.scale.set(.94+fall,1.03+fall,1);
    unit.shadow.material.opacity=.76*(1-sink/.61);
  }

  class Horde {
    constructor(game) {
      this.game=game;
      this.nav=new Navigation(game.space);
      this.pool=[];
      this.models=[R.createSkin(false),R.createSkin(true)];
      this.shade=R.canvasMap(96,96,g=>{
        const a=g.createRadialGradient(48,48,3,48,48,48);
        a.addColorStop(0,'#111327d8');a.addColorStop(.55,'#17152470');a.addColorStop(1,'#13152200');
        g.fillStyle=a;g.fillRect(0,0,96,96);
      });
      this.plane=new T.PlaneGeometry();
    }
    reset(){
      for(const u of this.pool) this.disable(u);
      this.nav.revision=-1;
      this.rng=R.random(87654);
      this.wave=1;this.wait=0;this.next=4.6;this.remaining=2;
      this.spawn(-1.1,-87.7,0,false);
      this.spawn(6.7,-93.3,0,false);
    }
    disable(u){
      u.active=false;
      u.rig.root.visible=u.shadow.visible=false;
    }
    allocate(type){
      let u=this.pool.find(u=>!u.active && u.type===type);
      if(!u) {
        const shadow=new T.Mesh(this.plane,new T.MeshBasicMaterial({map:this.shade,transparent:true,depthWrite:false}));
        shadow.rotation.x=-Math.PI/2;
        this.game.scene.add(shadow);
        u={rig:this.models[type](this.game.scene),type,shadow};
        u.rig.root.scale.setScalar(type?.965:1.025);
        this.pool.push(u);
      }
      u.rig.root.visible=u.shadow.visible=true;
      return u;
    }
    spawn(x,z,type,alert=true){
      const p=this.game.player;
      const u=this.allocate(type);
      Object.assign(u,{active:true,alert,x,z,hp:type?76:105,down:0,stun:0,gait:0,stride:this.rng()*6,
        phase:this.rng()*5,angle:Math.atan2(p.x-x,p.z-z),swing:0,cool:0,moving:false,kx:0,kz:0,
        speed:(type?3.28:1.57)+this.rng()*.35+Math.min(this.wave-1,7)*.102,voice:this.rng()*3});
      pose(u,this.game,0);
    }
    incoming(){
      const {player:p,space:s}=this.game;
      for(let i=0;i<36;i++){
        const angle=p.yaw+(this.rng()-.5)*(i<8?1.74:6.28);
        const d=i<24?14+this.rng()*9:7+this.rng()*6;
        const x=p.x-Math.sin(angle)*d,z=p.z-Math.cos(angle)*d;
        if(x< -226||x>309||z< -352||z>214||!s.clear(x,z,.62,1.85))continue;
        if(this.pool.some(u=>u.active&&Math.hypot(u.x-x,u.z-z)<1))continue;
        if(i<27&&s.blocked({x,z},p))continue;
        this.spawn(x,z,Number(this.wave>=2 && this.rng()<.19+Math.min(.34,this.wave*.045)));
        return true;
      }
      return false;
    }
    hit(u,damage,knock){
      if(!u.active||u.hp<=0)return;
      const game=this.game,p=game.player,d=Math.max(.1,dist(p,u));
      u.hp-=damage;
      u.kx=(u.x-p.x)*knock/d;u.kz=(u.z-p.z)*knock/d;
      u.alert=true;
      u.stun=.43;
      u.swing=0;
      game.fx.burst(u.x,game.space.floor(u.x,u.z)+1.26,u.z,'coat');
      if(u.hp<=0 && ++game.kills%6===0)game.fx.drop(u.x,u.z);
    }
    step(u,dt){
      const game=this.game,p=game.player,s=game.space;
      const dx=p.x-u.x,dz=p.z-u.z,d=Math.hypot(dx,dz);
      if(u.hp<=0){
        u.down+=dt;
        if(u.down>8)return this.disable(u);
      } else if(d>43) {
        this.disable(u);
        this.remaining++;
        return;
      }
      u.stun=Math.max(0,u.stun-dt);
      u.moving=false;
      u.phase+=dt;
      let vx=0,vz=0;
      if(u.hp>0 && !u.stun){
        u.alert ||= d<8.8 || game.elapsed>1.8;
        if(u.alert){
          u.voice-=dt;
          const blocked=s.blocked(u,p);
          const a=blocked?this.nav.steer(u,p,game.elapsed):Math.atan2(dx,dz);
          const delta=a-u.angle;
          u.angle+=Math.atan2(Math.sin(delta),Math.cos(delta))*Math.min(1,dt*10);
          if(u.voice<0 && d<13){
            game.sound.growl(d,(-dx*Math.cos(p.yaw)+dz*Math.sin(p.yaw))/(d+.01));
            u.voice=3+this.rng()*4;
          }
          u.cool-=dt;
          if (u.swing>0) {
            u.swing=Math.max(0,u.swing-dt);
            if(u.swing<=.428&&u.swing+dt>.428 && d<1.88&&!blocked)game.damage(u.type?13:18);
          } else if(!blocked&&d<1.44&&u.cool<=0){
            u.swing=.86;u.cool=1.66;
            game.sound.growl(d,0,true);
          } else if(d>1.07 || blocked){
            u.moving=true;
            vx=Math.sin(a)*u.speed;vz=Math.cos(a)*u.speed;
            u.stride+=dt*(u.type?9.4:6.2);
          }
          for(const b of this.pool) {
            if(b===u||!b.active||b.hp<=0)continue;
            const l=dist(u,b);
            if(l<.86&&l>.001){
              vx+=(u.x-b.x)*(.86-l)*5/l;
              vz+=(u.z-b.z)*(.86-l)*5/l;
            }
          }
        }
      }
      if(d<.84 && d>0 && u.hp>0) {
        vx-=dx*(.84-d)*17/d;vz-=dz*(.84-d)*17/d;
      }
      s.move(u,(vx+u.kx)*dt,(vz+u.kz)*dt,.32,1.78);
      u.kx*=Math.exp(-7.2*dt);u.kz*=Math.exp(-7.2*dt);
      pose(u,game,dt);
    }
    update(dt) {
      const g=this.game;
      let count=0;
      for(const u of this.pool) if(u.active){
        this.step(u,dt);
        if(u.active&&u.hp>0)count++;
      }
      this.alive=count;
      if(g.state!=='playing')return;
      if(this.remaining) {
        this.next-=dt;
        if (this.next<=0 && count<10 && this.incoming()){
          this.remaining--;
          this.next=Math.max(1.07,3.3-this.wave*.23);
        }
      } else if(!count) {
        if(!this.wait) {
          this.wait=5;
          g.health=Math.min(100,g.health+24);
          g.sound.gear(1.25);
          if(this.wave===6)g.stop('won','已守住六波　·　击倒 '+g.kills+' 只');
        }
        this.wait-=dt;
        if(this.wait<=0) {
          this.wait=0;
          this.wave++;
          this.next=0;
          this.remaining=Math.min(21,2+2*this.wave);
        }
      }
    }
  }
  R.Horde=Horde;
})(window.Rime,window.RimeGPU?window.RimeGPU.THREE:THREE);
