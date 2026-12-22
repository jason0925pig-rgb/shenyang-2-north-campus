(function (R,T) {
  'use strict';

  function poseAt(keys,t,out) {
    let i=1;
    while (i<keys.length-1 && t>keys[i][0]) i++;
    const a=keys[i-1], b=keys[i], prev=keys[i-2]||a, next=keys[i+1]||b;
    const dt=b[0]-a[0], u=R.clamp((t-a[0])/dt), v=1-u;
    for (let j=1;j<=6;j++) {
      const enter=(b[j]-prev[j])*dt/(b[0]-prev[0]);
      const leave=(next[j]-a[j])*dt/(next[0]-a[0]);
      out[j-1]=a[j]*v*v*(1+2*u)+b[j]*u*u*(1+2*v)+u*v*(v*enter-u*leave);
    }
    return out;
  }
  function mix(p,q,a) {
    for (let i=0;i<6;i++) p[i]+=(q[i]-p[i])*a;
  }
  const lastTime = keys => keys[keys.length-1][0];
  const FIRE_READY=.84, MUZZLE_FAR=18;
  const gunSpec = spec => !!(spec && spec.capacity && !spec.tool && !spec.charged);
  // Viewmodel pose is a Y-X-Z Euler pose in camera space. Keep the transform
  // math here pure so drawing, muzzle projection and tests reuse one pose.
  function posePoint(p,local,scale,out) {
    const cz=Math.cos(p[5]),sz=Math.sin(p[5]);
    const cx=Math.cos(p[3]),sx=Math.sin(p[3]);
    const cy=Math.cos(p[4]),sy=Math.sin(p[4]);
    const x=local[0]*scale,y=local[1]*scale,z=local[2]*scale;
    const x1=x*cz-y*sz, y1=x*sz+y*cz;
    const y2=y1*cx-z*sx, z2=y1*sx+z*cx;
    const x3=x1*cy+z2*sy, z3=-x1*sy+z2*cy;
    return out.set(p[0]+x3,p[1]+y2,p[2]+z3);
  }
  function poseDir(p,dir,out) {
    const cz=Math.cos(p[5]),sz=Math.sin(p[5]);
    const cx=Math.cos(p[3]),sx=Math.sin(p[3]);
    const cy=Math.cos(p[4]),sy=Math.sin(p[4]);
    const x=dir[0],y=dir[1],z=dir[2];
    const x1=x*cz-y*sz, y1=x*sz+y*cz;
    const y2=y1*cx-z*sx, z2=y1*sx+z*cx;
    return out.set(x1*cy+z2*sy,y2,-x1*sy+z2*cy);
  }
  function poseMuzzle(p,spec,scale,tension,out) {
    const m=spec.muzzle||[0,0,-.5];
    const z=m[2]+(spec.muzzleDraw||0)*R.clamp(tension||0);
    return posePoint(p,[m[0],m[1],z],scale,out);
  }
  // 3/4 only: compact one-shot kick, bounded automatic climb, calmer ADS and balanced viewmodel depth.
  const GUN_FEEL = Object.freeze({
    sidearm: Object.freeze({ impulse:.96, cap:1.12, decay:15.5, adsDecay:1.35, ads:.52,
      lift:.042, back:.046, pitch:.112, roll:.016, depth:-.022, scale:.97 }),
    automatic: Object.freeze({ impulse:.58, cap:.86, decay:23.5, adsDecay:1.2, ads:.62,
      lift:.022, back:.028, pitch:.058, roll:.011, depth:.032, scale:1.04 })
  });
  const gunFeel = spec => spec && spec.capacity && !spec.launcher && !spec.tool && !spec.charged
    ? (spec.automatic ? GUN_FEEL.automatic : GUN_FEEL.sidearm) : null;

  class Gear {
    constructor(game, specs) {
      this.game = game;
      this.scene = new T.Scene();
      this.camera = new T.PerspectiveCamera(55,1,.018,3.2);
      this.worldView = new T.PerspectiveCamera(55,1,.018,120);
      const mats=R.surfaces();
      this.arms=R.gloves(this.scene,mats);
      this.items=specs.map(spec=>{
        const root=R.group(this.scene);
        return { spec, root, animate:spec.build(root,mats) };
      });
      this.scene.add(new T.HemisphereLight(0xe5f3ff,0x8c9da5,1.62));
      for (const [x,y,z,c,p] of [[-1,2,1,0xffcbab,2.14],[2,.1,1,0xaeccff,1.15],[.2,1,-2,0xffb286,3.31]]) {
        const key=new T.DirectionalLight(c,p);
        key.position.set(x,y,z);
        this.scene.add(key);
      }
      this.pose=[];
      this.tmp=[];
      this.bowGrip=R.V(0,-.265,.018);
      this.support=R.V();
      this.toolHold=0;
      this.toolToss=0;
      this.toolReleased=false;
      this.ready=1;
      this.fireAlign=0;
      this.lastShot=null;
      this.reset();
    }
    get spec() { return this.items[this.slot].spec; }
    get rounds() { return this.items[this.slot].rounds; }
    get empty() { return this.rounds===0; }
    get status() {
      const name=this.spec.name;
      if(this.spec.tool)return name+(this.delay>0&&!this.spec.automatic?'　准备中':'');
      if(this.spec.capacity)return name+'　'+(this.reload?'换弹中':this.rounds+' / '+this.spec.capacity);
      return name+(this.charge?'　'+Math.round(this.charge*100)+'%':'');
    }
    get mobility() { return this.aimHeld||this.aim>.12?.63:this.tension>0?.74:this.attack>=0?.79:1; }
    gunProfile(spec=this.spec) { return gunFeel(spec); }
    recoilAmount(spec=this.spec) {
      const feel=gunFeel(spec);
      return feel ? this.recoil*(1-(1-feel.ads)*this.aim) : 0;
    }
    aimAt(held) {
      this.aimHeld=!!(held&&this.spec.sight&&!this.change);
      if(this.aimHeld)this.inspecting=false;
    }
    select(slot) {
      if(slot===this.slot || !this.items[slot] || this.change>0)return;
      this.release();
      this.change=.38;
      this.next=slot;
      this.game.sound.gear(1.07);
    }
    reset() {
      this.charge=this.tension=this.reload=this.change=this.next=this.slot=0;
      this.previous=1;
      this.aim=0;
      this.delay=0;
      for(const [i,item] of this.items.entries()){
        item.root.visible=i===0;
        item.rounds=item.spec.capacity;
      }
      this.attack=-1;
      this.inspect=-1;
      this.weight=0;
      this.flash=0;
      this.recoil=0;
      this.shots=0;
      this.toolHold=0;
      this.toolToss=0;
      this.toolReleased=false;
      this.ready=1;
      this.fireAlign=0;
      this.lastShot=null;
      this.release();
    }
    release() {
      this.aimHeld=false;
      this.charge=this.tension=0;
      this.trigger=false;
      this.buffer=0;
      this.inspecting=false;
      this.recoil=0;
      this.shots=0;
      this.ready=1;
      this.fireAlign=0;
      const s=this.items?.[this.slot]?.spec;
      if(s?.tool){
        this.toolHold=0;
        this.toolToss=0;
        this.toolReleased=false;
        this.game.rockets?.toolHold?.(s.tool,0,this);
      }
    }
    action(code) {
      if(/^Digit[1-9]$/.test(code))this.select(Number(code.at(-1))-1);
      if(code==='KeyQ')this.select(this.previous);
      if(code==='KeyR' && this.spec.capacity && this.rounds<this.spec.capacity && !this.change && !this.reload) {
        this.release();
        this.refill();
      }
      if (code==='KeyV' && !this.change && !this.trigger && !this.reload && !this.aimHeld && !(this.toolToss>0)) {
        const p=this.game.player;
        if (this.attack>=0 || p.slide || p.sprinting) return;
        if (this.inspecting) { this.inspecting=false; return; }
        this.inspect=0;
        this.inspecting=true;
        this.game.sound.gear(.9);
      }
    }
    press() {
      if(this.change>0)return;
      if(this.reload>0) {
        if(this.spec.automatic)this.trigger=true;
        return;
      }
      if(this.spec.charged)this.game.sound.drawBow();
      this.trigger=true;
      this.inspecting=false;
      this.buffer=.145;
      if(this.spec.tool==='laser'){
        // The visible beam follows the real held trigger immediately; damage
        // remains on its own interval in update().
        this.toolHold=1;
        this.game.rockets?.toolHold?.('laser',1,this);
      }
    }
    lift() {
      if(this.spec.charged && this.trigger && !this.change){
        this.game.shoot(this.spec,this.charge);
        this.game.sound.loose(this.charge);
        this.reload=this.spec.recovery;
        this.charge=0;
        this.flash=1;
      } else if(this.spec.tool==='laser'){
        // Stop the beam, light and loop on the release event itself, not on a
        // later animation frame or the damage timer.
        this.buffer=0;
        this.toolHold=0;
        this.game.rockets?.toolHold?.('laser',0,this);
      }
      this.trigger=false;
    }
    refill(){
      this.reload=this.spec.recovery;
      this.inspecting=false;
      this.buffer=0;
      this.game.sound.gear(.72);
    }
    updateGun(dt) {
      const spec=this.spec, item=this.items[this.slot];
      this.delay=Math.max(-dt,this.delay-dt);
      if(this.change)return;
      if(this.reload) {
        const seat=spec.recovery*.24;
        if(this.reload>seat && this.reload-dt<=seat)this.game.sound.gear(1.41);
        this.reload=Math.max(0,this.reload-dt);
        if(!this.reload)item.rounds=spec.capacity;
        return;
      }
      if(this.empty) {
        if(this.delay<=0)this.refill();
        return;
      }
      if(this.delay<=0 && (!gunSpec(spec)||this.ready>=FIRE_READY) &&
          (this.buffer>0 || (this.trigger && spec.automatic))){
        item.rounds--;
        this.delay=spec.interval+(spec.automatic&&!this.buffer?this.delay:0);
        this.flash=1;
        if(gunSpec(spec))this.fireAlign=1;
        const feel=gunFeel(spec);
        if(feel){
          this.recoil=Math.min(feel.cap,this.recoil+feel.impulse);
          this.shots++;
        }
        this.buffer=0;
        this.inspecting=false;
        this.game.shoot(spec);
        if(!spec.launcher)this.game.sound.report(spec.automatic);
      }
      this.buffer=Math.max(0,this.buffer-dt);
    }
    update(dt) {
      const game=this.game, p=game.player;
      if(this.change>0){
        this.change=Math.max(0,this.change-dt);
        if(this.change<.19 && this.next!==this.slot){
          this.items[this.slot].root.visible=false;
          this.previous=this.slot;
          this.slot=this.next;
          this.items[this.slot].root.visible=true;
          this.attack=-1;
          this.delay=this.reload=this.flash=this.weight=0;
          this.toolHold=this.toolToss=0;
          this.toolReleased=false;
          this.ready=1;
          this.fireAlign=0;
        }
      }
      const spec=this.spec;
      const sight=this.aimHeld&&(!this.reload||spec.charged)&&!this.change&&!p.slide;
      this.aim=R.damp(this.aim,sight?1:0,sight?(spec.launcher?11:18):22,dt);
      if(this.aim<.0001)this.aim=0;
      const feel=gunFeel(spec);
      if(feel){
        this.recoil*=Math.exp(-feel.decay*(1+feel.adsDecay*this.aim)*dt);
        if(this.recoil<.0005)this.recoil=0;
      } else this.recoil=0;
      if (p.sprinting || p.slide) this.inspecting=false;
      if (this.inspecting) {
        this.inspect+=dt;
        if (this.inspect-dt<1.21 && this.inspect>=1.21) game.sound.gear(1.26);
        if (this.inspect>=lastTime(spec.inspect)) this.inspecting=false;
      }
      this.weight=R.damp(this.weight, this.inspecting?1:0, this.trigger?34:19,dt);
      this.flash*=Math.exp(-17*dt);
      if(gunSpec(spec)){
        const moving=(p.sprinting||p.slide)&&!this.trigger&&this.buffer<=0&&!this.aimHeld&&this.flash<.12;
        this.ready=R.damp(this.ready,moving?0:1,moving?22:95,dt);
        if(moving&&this.ready<.001)this.ready=0;
        if(!moving&&this.ready>1-.001)this.ready=1;
        const firingNow=this.trigger||this.buffer>0||this.flash>.08;
        this.fireAlign=R.damp(this.fireAlign,firingNow?1:0,firingNow?38:9,dt);
        if(!firingNow&&this.fireAlign<.001)this.fireAlign=0;
      } else {
        this.ready=1;
        this.fireAlign=R.damp(this.fireAlign,0,18,dt);
        if(this.fireAlign<.001)this.fireAlign=0;
      }
      if(spec.tool){
        this.delay=Math.max(0,this.delay-dt);
        if(spec.tool==='laser'){
          if(!this.change&&!this.delay&&(this.buffer>0||this.trigger&&spec.automatic)){
            this.flash=1;
            this.buffer=0;
            this.delay=spec.interval;
            game.shoot(spec);
          }
          // 1 while genuinely held, 0 on release/change/pause. No damped tail:
          // ordnance refreshes the visible beam on render frames and turns it
          // off synchronously when this becomes 0.
          const live=this.trigger&&!this.change?1:0;
          this.toolHold=live;
          this.buffer=Math.max(0,this.buffer-dt);
          game.rockets?.toolHold?.('laser',live,this);
          return;
        }
        // Thrown tools: short wind-up, release, follow-through, re-arm.
        if(this.toolToss>0){
          this.toolToss+=dt;
          if(!this.toolReleased&&this.toolToss>=spec.releaseTime){
            this.toolReleased=true;
            this.flash=1;
            this.delay=spec.interval;
            game.shoot(spec);
          }
          if(this.toolToss>=spec.tossTime){
            this.toolToss=0;
            this.toolReleased=false;
          }
        } else if(!this.change&&!this.delay&&this.buffer>0){
          this.toolToss=.0001;
          this.toolReleased=false;
          this.buffer=0;
          this.inspecting=false;
          game.sound.toolWindup?.(spec.tool);
        }
        this.buffer=Math.max(0,this.buffer-dt);
        return;
      }
      if(spec.capacity)return this.updateGun(dt);
      if(spec.charged){
        this.reload=Math.max(0,this.reload-dt);
        if(this.trigger)this.charge=Math.min(1,this.charge+dt/spec.drawTime);
        const pose=this.trigger?.21+.79*this.charge:0;
        this.tension=R.damp(this.tension,pose,this.trigger?23:13,dt);
        if(!this.trigger&&this.tension<.002)this.tension=0;
        return;
      }
      if (this.attack>=0) {
        this.attack+=dt;
        if (this.attack-dt<spec.contact && this.attack>=spec.contact) {
          game.strike(spec);
          this.flash=1;
        }
        if (this.attack>=lastTime(spec.attack)) this.attack=-1;
      }
      if (this.attack<0 && (this.trigger || this.buffer>0)) {
        this.attack=0;
        this.buffer=0;
        this.inspecting=false;
        game.sound.swing();
      }
      this.buffer=Math.max(0,this.buffer-dt);
    }
    poseView() {
      const game=this.game, player=game.player, time=game.elapsed;
      const { spec,root,animate }=this.items[this.slot];
      const feel=gunFeel(spec), gun=gunSpec(spec);
      const poseReady=gun?R.smooth(R.clamp((this.ready??1)/FIRE_READY)):1;
      const carry=gun?1-poseReady:1;
      const p=this.pose, t=this.inspect, w=this.weight;
      for (let i=0;i<6;i++) p[i]=spec.rest[i];
      mix(p,spec.run,player.run*carry);
      mix(p,spec.slide,player.dip*carry);
      if (this.attack>=0) mix(p,poseAt(spec.attack,this.attack,this.tmp),R.smooth(this.attack/.075));
      if(spec.charged)mix(p,spec.draw,this.tension);
      if(spec.sight)mix(p,spec.sight,this.aim);
      const reloadPhase=this.reload?1-this.reload/spec.recovery:0;
      if(spec.capacity){
        const lift=R.smooth(reloadPhase/.22)*R.smooth((1-reloadPhase)/.25);
        mix(p,spec.reloadPose,lift);
        if(feel){
          const r=this.recoilAmount(spec);
          p[1]+=feel.lift*r;
          p[2]+=feel.back*r;
          p[3]+=feel.pitch*r;
          p[5]+=feel.roll*r;
        } else {
          const force=this.flash*R.smooth((1-this.flash)/.32)*(spec.automatic?.5:1.1)*(1-.57*this.aim);
          p[2]+=.047*force;
          p[3]+=.192*force;
          p[5]+=.066*force;
        }
      }
      if (w>.001) mix(p,poseAt(spec.inspect,t,this.tmp),w);
      if(spec.tool){
        if(spec.tool==='laser'){
          const k=this.toolHold;
          if(k>0){
            p[2]-=.012*k;
            p[0]+=Math.cos(time*53)*.001*k;
            p[1]+=Math.sin(time*68)*.0014*k;
            p[5]+=Math.sin(time*41)*.008*k;
          }
        } else if(spec.toss && this.toolToss>0){
          const tt=this.toolToss;
          poseAt(spec.toss,tt,this.tmp);
          const k=R.smooth(tt/.04)*R.smooth((spec.tossTime-tt)/.22);
          mix(p,this.tmp,k);
        }
      }

      if(feel)p[2]+=feel.depth;
      const shake=game.settings?.shake??1;
      const gait=player.gait, k=shake*(1-this.aim);
      const runPose=gun?player.run*(1-.85*poseReady):player.run;
      const bob=player.bob*k*(1+.7*runPose)*(1-w*.73);
      p[0]+=Math.sin(gait)*.021*bob;
      p[1]+=Math.sin(time*2.8)*.003*k-Math.cos(gait*2)*.009*bob;
      p[3]+=Math.sin(gait*2+.2)*.034*bob;
      p[5]+=.032*Math.cos(gait)*bob+.025*player.lean*(1-this.aim)*(gun?1-.7*poseReady:1);
      if(feel){
        const turnK=shake*(1-.58*this.aim);
        p[0]+=.07*player.lookX*turnK;
        p[1]-=.06*player.lookY*turnK;
        p[3]+=.05*player.lookY*turnK;
        p[4]+=.27*player.lookX*turnK;
        p[5]+=.12*player.lookX*turnK;
      } else {
        p[0]+=.14*player.lookX*k;
        p[1]-=.14*player.lookY*k;
        p[4]+=.34*player.lookX*k;
      }
      const scale=feel?feel.scale:1;
      const laser=spec.tool==='laser';
      const alignK=spec.muzzle&&(gun||laser||spec.charged)
        ? (gun?R.clamp(this.fireAlign||0)*(1-this.aim)
          : laser?R.clamp(this.toolHold||0)*(1-this.aim)
          : R.clamp(Math.max(this.trigger?1:0,this.tension,this.flash||0))*(1-this.aim))
        : 0;
      if(alignK>.0005){
        const v=R.V();
        for(let pass=0;pass<4;pass++){
          poseMuzzle(p,spec,scale,this.tension,v);
          if(v.z>-.05)break;
          const dx=-v.x,dy=-v.y,dz=-MUZZLE_FAR-v.z;
          const len=Math.hypot(dx,dy,dz)||1;
          const wantPitch=Math.asin(R.clamp(dy/len,-1,1));
          const wantYaw=Math.atan2(-dx/len,-dz/len);
          p[3]+=(wantPitch-p[3])*alignK;
          p[4]+=(wantYaw-p[4])*alignK;
        }
      }
      // Give the viewmodel a little more room on non-widescreen monitors.
      const fit=R.clamp((1.62-this.camera.aspect)*.39,0,.38)*(1-this.aim);
      const stow=Math.sin(Math.PI*this.change/.38);
      root.position.set(p[0]*(1-fit),p[1]-stow*.82,p[2]-fit*.39);
      root.rotation.set(p[3],p[4],p[5],'YXZ');
      root.scale?.setScalar(scale);
      const {left,right}=this.arms;
      if(spec.tool){
        // Tools drive their own two-handed placement: the right hand follows
        // the item-local grip, the left hand supports (and lets go on throws).
        const v=animate(time,this.flash,w,this.tension,this)||{};
        const gd=v.grip||[0,0,0], ga=v.gripRot, g0=spec.gripRot||[-.207,.22,0];
        right.root.visible=v.right!==false;
        right.root.position.set(spec.grip[0]+gd[0],spec.grip[1]+gd[1],spec.grip[2]+gd[2]);
        right.root.position.applyQuaternion(root.quaternion).add(root.position);
        right.root.quaternion.copy(root.quaternion);
        right.root.rotateX(g0[0]+(ga?ga[0]:0));
        right.root.rotateY(g0[1]+(ga?ga[1]:0));
        right.root.rotateZ(g0[2]+(ga?ga[2]:0));
        const sd=v.support||[0,0,0], sa=v.supportRot, s0=spec.supportRot||[1.54,-.47,0];
        left.root.visible=v.left!==false;
        if(left.root.visible){
          left.root.position.set(spec.support[0]+sd[0],spec.support[1]+sd[1],spec.support[2]+sd[2]);
          left.root.position.applyQuaternion(root.quaternion).add(root.position);
          left.root.quaternion.copy(root.quaternion);
          left.root.rotateX(s0[0]+(sa?sa[0]:0));
          left.root.rotateY(s0[1]+(sa?sa[1]:0));
          left.root.rotateZ(s0[2]+(sa?sa[2]:0));
        }
        this.arms.fit(v.fit??1);
        return;
      }
      const nock=spec.capacity?animate(time,this.flash,w,this.reload,this):
        animate(time,this.flash,w,this.tension,this.reload);

      if(spec.charged) {
        left.root.visible=true;
        left.root.position.set(...spec.grip).applyQuaternion(root.quaternion).add(root.position);
        left.root.quaternion.copy(root.quaternion);
        left.root.rotateY(-.67);
        const hold=w*R.smooth((t-.09)/.4)*R.smooth((lastTime(spec.inspect)-t-.08)/.39);
        right.root.position.copy(nock).lerp(this.bowGrip,hold).applyQuaternion(root.quaternion).add(root.position);
        right.root.position.y-=Math.sin(Math.PI*hold)*.165;
        right.root.position.y-=.017+.23*Math.sin(Math.PI*this.reload/spec.recovery);
        right.root.position.x+=.018+.125*Math.sin(Math.PI*this.reload/spec.recovery);
        right.root.quaternion.copy(root.quaternion);
        right.root.rotateY(.58+hold*1.95);
        this.arms.fit(this.tension);
        return;
      }
      right.root.position.set(...spec.grip).applyQuaternion(root.quaternion).add(root.position);
      right.root.quaternion.copy(root.quaternion);
      if(spec.capacity||spec.tool) {
        right.root.rotateX(-.207);
        right.root.rotateY(.22);
        left.root.visible=true;
        const reach=R.smooth(reloadPhase/.18)*R.smooth((1-reloadPhase)/.24);
        if(spec.launcher)this.support.set(0,.074,-.492).add(nock);
        else this.support.set(-.006,spec.automatic?-.152:-.165,spec.automatic?-.183:.035).add(nock);
        left.root.position.set(...spec.support).lerp(this.support,reach);
        const open=w*R.smooth(t/.39)*R.smooth((lastTime(spec.inspect)-t)/.48);
        if(!spec.automatic&&!spec.launcher) {
          left.root.position.x-=open*.21;
          left.root.position.y-=open*.48;
        }
        left.root.position.y-=.067*Math.sin(Math.PI*reach);
        left.root.position.applyQuaternion(root.quaternion).add(root.position);
        left.root.quaternion.copy(root.quaternion);
        left.root.rotateX(spec.launcher||spec.tool?1.54:spec.automatic?1.55*(1-reach):-.16);
        left.root.rotateY(-.47*(1-reach));
        this.arms.fit(1-reach);
        return;
      }
      right.root.rotateY(R.clamp(-p[4]*.94+.07,-.67,1.33));
      const support=w*R.smooth((t-.12)/.36)*R.smooth((1.69-t)/.47);
      left.root.visible=support>.01;
      if (left.root.visible) {
        left.root.position.set(...spec.support).applyQuaternion(root.quaternion).add(root.position);
        left.root.position.x-=.19*(1-support);
        left.root.position.y-=.39*(1-support);
        left.root.rotation.set(...spec.supportAngle,'YXZ');
        left.root.quaternion.premultiply(root.quaternion);
        left.root.rotateZ(-.6*(1-support));
      }
      this.arms.fit(support);
    }
    syncWorldView(kick=this.game.kick||0,aim=this.aim){
      const game=this.game, p=game.player;
      if(!this.worldView)this.worldView=new T.PerspectiveCamera(55,1,.018,120);
      const cam=this.worldView;
      const aspect=game.camera?.aspect||this.camera.aspect||1.6;
      if(cam.aspect!==aspect){cam.aspect=aspect;cam.updateProjectionMatrix?.();}
      const amount=(game.settings?.shake??1)*(1-.82*aim);
      if(p?.camera){
        p.camera(cam,amount,kick,aim);
      }else{
        const floor=game.space?.floor?game.space.floor(p.x,p.z):0;
        cam.position?.set?.(p.x||0,(p.eye||1.65)+floor,p.z||0);
        cam.rotation?.set?.(p.pitch||0,p.yaw||0,0,'YXZ');
        cam.fov=(R.tuning?.fov||68)-23*aim;
      }
      if(p?.camera){
        const floor=game.space?.floor?game.space.floor(p.x,p.z):0;
        cam.position.y+=floor;
      }
      cam.updateProjectionMatrix?.();
      cam.updateMatrixWorld?.(true);
      return cam;
    }
    // Project the current viewmodel's local muzzle/direction through the same
    // shot at the viewmodel and world cameras. No world rays are cast here, so
    // the continuous cutter can refresh its visible emitter every frame while
    // reusing its throttled surface hits.
    viewFrame(spec,opts={}){
      const game=this.game;
      const aim=opts.aim??this.aim??0;
      const viewKick=opts.viewKick??game.kick??0;
      if(!opts.prepared)this.poseView();
      const cam=this.syncWorldView(viewKick,aim);
      const e=cam.matrixWorld.elements;
      const cameraPos=R.V(e[12],e[13],e[14]);
      const cameraDir=R.V(-e[8],-e[9],-e[10]).normalize();
      const right=R.V(e[0],e[1],e[2]);
      const up=R.V(e[4],e[5],e[6]);
      const back=R.V(e[8],e[9],e[10]);
      const aspectView=this.camera.aspect||1.6;
      const aspectWorld=cam.aspect||game.camera?.aspect||aspectView;
      const tanV=Math.tan((this.camera.fov||55)*Math.PI/360);
      const tanW=Math.tan((cam.fov||R.tuning?.fov||68)*Math.PI/360);
      const scale=this.gunProfile(spec)?.scale||1;
      const vc=R.V();
      poseMuzzle(this.pose,spec,scale,this.tension,vc);
      const front=vc.z<-.03;
      const ndcX=front?(vc.x/(-vc.z))/(tanV*aspectView):0;
      const ndcY=front?(vc.y/(-vc.z))/tanV:0;
      const depth=front?R.clamp(-vc.z,.08,2.6):.25;
      const xw=ndcX*depth*tanW*aspectWorld, yw=ndcY*depth*tanW;
      const muzzle=cameraPos.clone().addScaledVector(right,xw).addScaledVector(up,yw).addScaledVector(back,-depth);
      const av=R.V();
      poseDir(this.pose,spec.muzzleDir||[0,0,-1],av);
      const axis=right.clone().multiplyScalar(av.x).addScaledVector(up,av.y).addScaledVector(back,av.z).normalize();
      return {cam,cameraPos,cameraDir,right,up,back,focal:{aspectView,aspectWorld,tanV,tanW},scale,muzzle,axis};
    }
    // One firing solution shared by the visible muzzle/flash, world tracer,
    // rocket spawn and collision ray. The crosshair target is resolved through
    // the real world camera; the model muzzle is projected through the actual
    // viewmodel pose and both cameras' FOVs, then aimed back at that target.
    firingSolution(spec,opts={}){
      const game=this.game, rockets=game.rockets;
      const aim=opts.aim??this.aim??0;
      const targetKick=opts.targetKick??game.kick??0;
      const viewKick=opts.viewKick??targetKick;
      this.poseView();
      const camA=this.syncWorldView(targetKick,aim);
      const eA=camA.matrixWorld.elements;
      const camPos=R.V(eA[12],eA[13],eA[14]);
      const camDir=R.V(-eA[8],-eA[9],-eA[10]).normalize();
      const reach=spec.launcher?(spec.reach||80):(spec.reach||40);
      let centerHit=null;
      if(rockets?.cast)centerHit=rockets.cast(camPos.clone(),camDir.clone(),reach);
      const target=centerHit
        ? (centerHit.point?centerHit.point.clone():camPos.clone().addScaledVector(camDir,centerHit.distance))
        : camPos.clone().addScaledVector(camDir,reach);
      const frame=this.viewFrame(spec,{aim,viewKick,prepared:true});
      const {muzzle,axis}=frame;
      let origin=muzzle.clone(), clipped=false, muzzleBlock=null;
      const toM=muzzle.clone().sub(camPos), dm=toM.length();
      if(rockets?.cast&&dm>.015){
        const md=toM.clone().multiplyScalar(1/dm);
        muzzleBlock=rockets.cast(camPos.clone(),md.clone(),dm);
        // A block between the camera and the viewmodel muzzle while the crosshair
        // line itself stays clear well past the block is side cover next to
        // the gun (an eave, frame or corner), not a wall in front of the shot.
        // Keep the real muzzle there instead of collapsing the spawn point
        // against that edge and detonating the shot in the player's face.
        const sideCover=muzzleBlock&&centerHit&&centerHit.distance>muzzleBlock.distance+.15;
        let clipAt=null;
        if(muzzleBlock&&!sideCover&&muzzleBlock.distance<dm-.004)clipAt=muzzleBlock.distance;
        // The crosshair can land on a wall cell while the slightly offset
        // camera->muzzle ray slips past its edge (window frame, column). If the
        // wall is closer than the muzzle, pull the origin back along the same
        // muzzle screen ray to the wall plane so the shot cannot start behind it.
        if(clipAt===null&&centerHit&&centerHit.distance<dm-.004){
          const n=centerHit.normal;
          let t=centerHit.distance;
          if(n){
            const den=md.dot(n);
            if(Math.abs(den)>1e-4){
              const plane=centerHit.point.clone().sub(camPos).dot(n)/den;
              if(plane>0&&Number.isFinite(plane))t=plane;
            }
          }
          clipAt=Math.min(dm,t);
        }
        if(clipAt!==null){
          clipped=true;
          const keep=Math.max(0,clipAt-.018);
          origin.copy(camPos).addScaledVector(md,keep);
        }
      }
      const toTarget=target.clone().sub(origin);
      let len=toTarget.length(), dir;
      if(len>1e-5)dir=toTarget.multiplyScalar(1/len);
      else {dir=camDir.clone();len=reach;}
      let hit=null;
      if(rockets?.cast&&len>1e-4)hit=rockets.cast(origin.clone(),dir.clone(),len+.002);
      const solution={point:origin,dir,muzzle,axis,target,cameraPoint:camPos,cameraDir:camDir,
        hit,centerHit,distance:hit?hit.distance:len,range:len,clipped,spec,targetKick,viewKick,aim};
      this.lastShot=solution;
      return solution;
    }
    draw(renderer,aspect) {
      if (this.camera.aspect!==aspect) {
        this.camera.aspect=aspect;
        this.camera.updateProjectionMatrix();
      }
      this.poseView();
      renderer.autoClear=false;
      renderer.clearDepth();
      renderer.render(this.scene,this.camera);
      renderer.autoClear=true;
    }
  }
  R.Gear=Gear;
})(window.Rime,window.RimeGPU?window.RimeGPU.THREE:THREE);
