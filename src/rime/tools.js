(function(R,T){
  "use strict";
  // Items 6-8: original industrial survival tools. Same baked vertex-colour
  // Model and shared surfaces as the earlier equipment, so WebGPU keeps reusing
  // the pipelines compiled during warm-up. Palette: worn enamel over anodised
  // steel, dark rubber, brass fittings and zinc fasteners.
  const V=R.V, TAU=R.TAU;
  // Compatibility for older viewmodel imports that expected R.lerp.
  if(typeof R.lerp!=='function')R.lerp=(a,b,t)=>{
    if(typeof a==='number')return a+(b-a)*t;
    if(a&&typeof a.clone==='function'&&typeof a.lerp==='function'&&b)return a.clone().lerp(b,t);
    return b;
  };
  const STEEL=0x4b545c, STEEL_D=0x30363c, STEEL_L=0x929aa0, ANOD=0x3d4650,
    RUBBER=0x1d2023, RUBBER_L=0x2e3337, OLIVE=0x565e49, OLIVE_D=0x3f4637,
    PAINT=0xb9511d, PAINT_L=0xd67e3f, PAINT_D=0x8a3d17, COPPER=0xa9703d,
    COPPER_L=0xc98a4c, BRASS=0x9f7a41, ZINC=0xb3b9ba, INK=0x14171a,
    CERAMIC=0x262a2e, IVORY=0xd8d3c2;

  // Textile stencil plate: single colour print with worn pinholes.
  function stencil(root,pos,rot,w,h,a,b,fg='#171a1d',bar='#b9511d'){
    const map=R.canvasMap(512,Math.max(64,Math.round(512*h/w)),(g,W,H)=>{
      g.clearRect(0,0,W,H);
      if(bar){g.fillStyle=bar;g.fillRect(0,0,W*.05,H);}
      g.textAlign='left';g.textBaseline='middle';g.fillStyle=fg;
      g.font='bold '+(H*.44|0)+'px "Arial Narrow",Arial,sans-serif';
      g.fillText(a,W*.095,H*.34);
      g.font='bold '+(H*.23|0)+'px Consolas,monospace';
      if(b)g.fillText(b,W*.095,H*.78);
      g.globalCompositeOperation='destination-out';
      const rnd=R.random(733+a.length*131);
      for(let i=0;i<220;i++){
        g.fillStyle='rgba(0,0,0,'+(.3+rnd()*.65)+')';
        g.fillRect(rnd()*W,rnd()*H,rnd()*10+1,rnd()*3.2+.6);
      }
      for(let i=0;i<26;i++){
        g.fillStyle='rgba(0,0,0,.5)';
        g.fillRect(rnd()*W,rnd()*H,rnd()*34+6,rnd()*2+1);
      }
    });
    const o=R.label(root,w,h,pos,rot,map);
    o.material.opacity=.93;
    return o;
  }

  function stud(m,x,y,z,len,r,dir,col=ZINC,surf='alloy'){
    const dx=dir[0],dy=dir[1],dz=dir[2];
    m.rod(surf,INK,[x-dx*.004,y-dy*.004,z-dz*.004],[x+dx*len*.5,y+dy*len*.5,z+dz*len*.5],r*1.22,r*1.14,8);
    m.rod(surf,col,[x+dx*len*.5,y+dy*len*.5,z+dz*len*.5],[x+dx*len,y+dy*len,z+dz*len],r,r*.78,8);
  }

  // ===================================================================
  // 6. Laser cutter: pistol-grip thermal lance with a front guard, gas
  //    bottle, fin stack, focusing ring and a clawed emitter nozzle.
  // ===================================================================
  function cutter(root,mats){
    const body=R.group(root);
    const m=new R.Model(body,mats);
    const bore=.044;

    // --- receiver, rear counterweight pack ---
    m.box('coat',STEEL_D,0,.028,.126,.114,.148,.102,.024,undefined,2);
    m.box('coat',PAINT,0,.028,.178,.098,.118,.02,.008,undefined,2);
    m.box('coat',PAINT_L,0,.028,.189,.054,.026,.004,.001);
    m.box('rubber',RUBBER,0,.028,.145,.12,.034,.036,.01);
    // recessed vent grille across the rear cap
    m.box('coat',INK,0,-.032,.189,.078,.046,.006,.002);
    for(let i=-2;i<=2;i++)m.box('coat',STEEL_D,0,-.032+i*.009,.1915,.068,.0035,.004,.001);
    // rear pressure gauge + fuse cap, both face the player
    m.rod('alloy',ZINC,[-.026,.082,.168],[-.026,.082,.18],.024,.024,18);
    m.rod('coat',INK,[-.026,.082,.178],[-.026,.082,.183],.018,.018,18);
    m.ring('alloy',BRASS,-.026,.082,.183,.0185,.0028);
    m.box('coat',PAINT_L,-.028,.086,.184,.003,.013,.002,.0008,[0,0,.55]);
    m.rod('coat',STEEL_D,[.032,.082,.168],[.032,.082,.182],.014,.014,12);
    m.rod('coat',BRASS,[.032,.082,.182],[.032,.082,.188],.009,.009,10);

    // --- main housing ---
    m.box('alloy',STEEL,0,.04,-.018,.108,.15,.252,.028,undefined,3);
    // chipped enamel side plates
    for(const s of [-1,1]){
      m.box('coat',PAINT,s*.0545,.048,-.03,.016,.094,.186,.007,undefined,2);
      m.box('coat',PAINT_D,s*.0555,.1,-.03,.012,.012,.17,.004);
      m.box('coat',PAINT_D,s*.0555,-.005,-.03,.012,.012,.17,.004);
      // bare-metal chips and scuffs on the enamel
      for(const [y,z,w,h,col] of [[.082,-.108,.016,.008,STEEL_L],[.022,-.078,.022,.007,STEEL_D],[.07,-.028,.012,.017,STEEL_L],
        [.012,-.118,.009,.014,PAINT_L],[.052,.045,.018,.006,STEEL_D],[.028,-.012,.007,.02,STEEL_L]]){
        m.box('alloy',col,s*.0631,y,z,.003,w,h,.0008);
      }
      // rivets
      for(const z of [-.108,.032])for(const y of [-.002,.096])stud(m,s*.0625,y,z,.006,.0045,[s,0,0]);
      // cooling slots near the front
      for(let i=0;i<4;i++)m.box('coat',INK,s*.0628,.075-i*.016,-.112,.003,.007,.036,.0012);
    }
    // top enamel shroud + heat-sink base and rail guard
    m.box('coat',OLIVE,0,.119,-.06,.094,.03,.244,.013,undefined,2);
    m.box('coat',PAINT_L,.012,.135,-.1,.036,.003,.022,.001);
    m.box('alloy',STEEL_D,.0,.135,-.15,.05,.004,.02,.001);
    m.box('alloy',STEEL_D,0,.134,-.068,.064,.016,.19,.005);
    const fins=[STEEL_L,STEEL,STEEL_L,COPPER,STEEL_L,STEEL,COPPER,STEEL_L,STEEL,STEEL_L];
    for(let i=0;i<fins.length;i++){
      const z=-.158+i*.0175, h=i===0||i===fins.length-1?.02:.03;
      m.box('alloy',fins[i],0,.155+(h-.02)*.5,z,.076,.022,.0062,.0014);
    }
    m.tube('alloy',STEEL_L,[[0,.132,.042],[0,.182,.042],[0,.19,.028],[0,.19,-.176],[0,.178,-.196],[0,.132,-.204]],.0065,8,22);
    m.rod('rubber',RUBBER,[0,.191,-.13],[0,.191,-.012],.0105,.0105,10);
    for(const z of [-.02,-.048,-.076,-.104])m.ring('rubber',RUBBER_L,0,.191,z,.0105,.0022);
    for(const z of [.042,-.204])m.box('alloy',STEEL_D,0,.132,z,.03,.022,.022,.005);

    // --- pistol grip, trigger group ---
    m.form('rubber',RUBBER,[
      [-.004,.034,.048,0,.05],[-.03,.032,.044,0,.057],[-.075,.031,.041,0,.068],
      [-.12,.031,.041,0,.08],[-.158,.033,.044,0,.09],[-.182,.036,.047,0,.096],[-.194,.03,.04,0,.098]
    ],16,.62);
    for(let i=0;i<4;i++){
      const y=-.032-i*.03,z=.058+i*.0112;
      m.box('rubber',RUBBER_L,0,y,z-.038,.064,.014,.014,.006,[-.29,0,0],2);
    }
    // steel backstrap spine and palm swell along the rear of the grip
    m.form('alloy',STEEL_D,[
      [-.008,.012,.012,0,.095],[-.07,.013,.012,0,.108],[-.128,.013,.012,0,.121],[-.176,.015,.013,0,.132],[-.19,.011,.01,0,.134]
    ],10,.5);
    for(let i=0;i<3;i++){
      const y=-.045-i*.045,z=.1+i*.0116;
      m.box('alloy',ZINC,0,y,z,.036,.02,.006,.002,[-.29,0,0]);
    }
    m.box('alloy',STEEL_D,0,-.199,.1,.088,.024,.108,.009,undefined,2);
    m.ring('alloy',ZINC,0,-.218,.118,.016,.0038,[0,0,0],16,6);
    m.tube('alloy',STEEL_D,[[0,-.028,-.006],[0,-.072,-.012],[0,-.098,.01],[0,-.1,.04]],.0048,8,14);
    m.box('coat',PAINT_L,0,-.056,.004,.013,.042,.013,.004,[-.28,0,0]);
    m.box('coat',INK,0,-.036,.002,.018,.012,.024,.004);

    // --- front guard (left hand) ---
    m.rod('rubber',RUBBER,[0,.02,-.118],[0,.02,-.236],.047,.045,20);
    for(const z of [-.134,-.154,-.174,-.194,-.214,.0])if(z)m.ring('rubber',RUBBER_L,0,.02,z,.0462,.0044,[0,0,0],20,6);
    for(const z of [-.11,-.124,-.228,-.242])m.rod('alloy',STEEL_L,[0,.02,z+.007],[0,.02,z-.007],.051,.051,20);
    stud(m,0,-.03,-.118,.01,.006,[0,-1,0]);
    stud(m,0,-.03,-.236,.01,.006,[0,-1,0]);
    // hazard ticks on the guard clamp
    for(let i=0;i<3;i++)m.box('coat',PAINT,-.042,.02+i*.012,-.228,.018,.006,.008,.0015,[0,0,.5]);

    // --- under-barrel gas canister + hose on the left ---
    m.rod('coat',COPPER,[-.067,-.026,.03],[-.067,-.026,-.166],.0225,.0225,16);
    m.oval('coat',COPPER_L,-.067,-.026,.03,.0225,.0225,.012);
    m.oval('coat',COPPER,-.067,-.026,-.166,.0225,.0225,.014);
    for(const z of [-.012,-.142])m.ring('alloy',ZINC,-.067,-.026,z,.0238,.0038,[0,0,0],16,6);
    for(const z of [-.03,-.12])m.box('alloy',STEEL_D,-.045,-.026,z,.028,.024,.02,.005);
    m.rod('alloy',BRASS,[-.067,-.026,.036],[-.067,-.026,.056],.012,.012,10);
    m.box('coat',PAINT,-.067,-.026,.058,.024,.009,.012,.003);
    m.tube('rubber',RUBBER,[[-.067,-.026,.05],[-.086,-.006,.036],[-.093,.018,-.036],[-.088,.038,-.12],[-.075,.052,-.214],[-.046,.052,-.252]],.0064,8,22);
    m.rod('alloy',BRASS,[-.046,.052,-.252],[-.036,.05,-.268],.0095,.0085,10);

    // --- emitter assembly ---
    m.rod('alloy',STEEL_L,[0,bore,-.242],[0,bore,-.282],.0395,.0395,22);
    for(const z of [-.252,-.272])m.ring('coat',INK,0,bore,z,.0402,.0028,[0,0,0],22,6);
    stud(m,0,bore+.039,-.262,.007,.005,[0,1,0]);
    // knurled copper focusing collar
    m.rod('coat',COPPER,[0,bore,-.282],[0,bore,-.314],.041,.041,22);
    for(let i=0;i<16;i++){
      const a=i*TAU/16;
      m.box('coat',i%2?COPPER_L:PAINT_D,Math.cos(a)*.042,bore+Math.sin(a)*.042,-.298,.007,.009,.026,.0012,[0,0,a]);
    }
    m.ring('coat',INK,0,bore,-.315,.039,.0028,[0,0,0],22,6);
    // cooling shroud with radial slots
    m.rod('alloy',STEEL_D,[0,bore,-.316],[0,bore,-.36],.0355,.034,20);
    for(const z of [-.326,-.338,-.35])m.ring('alloy',STEEL_L,0,bore,z,.037,.0038,[0,0,0],20,6);
    for(let i=0;i<8;i++){
      const a=i*TAU/8+.39;
      m.box('coat',INK,Math.cos(a)*.0362,bore+Math.sin(a)*.0362,-.338,.005,.004,.03,.001,[0,0,a]);
    }
    // tapered nozzle, copper ring, ceramic lip and recessed aperture
    m.rod('alloy',STEEL,[0,bore,-.358],[0,bore,-.396],.037,.028,22);
    m.rod('coat',COPPER_L,[0,bore,-.395],[0,bore,-.404],.0295,.0275,22);
    m.rod('coat',CERAMIC,[0,bore,-.404],[0,bore,-.417],.0275,.0248,22);
    m.ring('alloy',STEEL_L,0,bore,-.417,.0238,.0026,[0,0,0],22,6);
    m.rod('coat',INK,[0,bore,-.416],[0,bore,-.419],.0205,.0205,18);
    // three protective claws around the aperture
    for(const a of [Math.PI/2,Math.PI*7/6,Math.PI*11/6]){
      const cx=Math.cos(a),cy=Math.sin(a);
      m.box('alloy',STEEL_D,cx*.029,bore+cy*.029,-.414,.014,.016,.03,.003,[0,0,a-1.57]);
      m.box('alloy',STEEL_L,cx*.025,bore+cy*.025,-.434,.009,.011,.024,.002,[-.22,0,a-1.57]);
    }
    // small pilot light + amber safety dot always drawn
    m.box('light',0x6fd4ff,.0625,.104,.058,.0035,.008,.012,.001);
    m.box('light',0xffa24a,.0625,.104,.078,.0035,.006,.007,.001);

    // --- side stencils ---
    stencil(body,[.0632,.048,-.055],[0,Math.PI/2,0],.126,.034,'TC-06','KEEP CLEAR','#1b1d1f','#e2d6bc');
    stencil(body,[-.0632,.076,-.056],[0,-Math.PI/2,0],.118,.03,'THERMAL CUTTER','TC-06  /  DRAG LOCK','#1b1d1f','#c9c2ad');
    m.finish();

    // live emitter core: hidden until the trigger lights it
    const glow=R.group(body,0,0,0);
    const g=new R.Model(glow,mats);
    g.oval('light',0xf4fdff,0,bore,-.4215,.0125,.0125,.006,undefined,14);
    g.ring('light',0x9fe2ff,0,bore,-.4205,.019,.0042,[0,0,0],18,6);
    g.box('light',0xffc478,0,bore,-.426,.0045,.0045,.002,.001,undefined,6);
    // short white-hot star at the aperture so the shot reads from first person
    g.box('light',0xe8fbff,0,bore,-.425,.085,.007,.002,.001,undefined,4);
    g.box('light',0xd2f4ff,0,bore,-.425,.007,.07,.002,.001,undefined,4);
    g.ring('light',0xaee6ff,0,bore,-.423,.034,.005,[0,0,0],18,6);
    for(const z of [.058,.034,.01])g.box('light',0xaee9ff,.0644,.104,z,.0035,.009,.015,.001);
    g.box('light',0xffe9c2,.0,bore,-.421,.02,.02,.001,.001,undefined,10);
    g.finish();
    glow.visible=false;
    const end=()=>R.V(0,bore,-.428);
    return (time,flash,w,tension,gear)=>{
      const hold=gear.toolHold||0;
      const live=Math.max(hold,flash);
      glow.visible=live>.04||hold>.02;
      const pulse=1+.1*Math.sin(time*67)*hold;
      glow.scale.setScalar((.55+.55*live)*pulse);
      const t=gear.inspect, inspect=w*R.smooth(t/.36)*R.smooth((2.95-t)/.5);
      return {
        support:[-.012*inspect,-.13*inspect,.03*inspect],
        supportRot:[-.25*inspect,0,-.4*inspect],
        fit:1-.45*inspect
      };
    };
  }

  // ===================================================================
  // 7. Delayed breaching charge: rubber-armoured olive casing, carry
  //    handle, mechanical dial with LED countdown bars and winding key.
  // ===================================================================
  function charge(root,mats){
    const body=R.group(root);
    const m=new R.Model(body,mats);

    // core casing and anodised end shoulders
    m.box('coat',OLIVE,0,.01,0,.218,.15,.12,.024,undefined,3);
    for(const s of [-1,1]){
      m.box('alloy',STEEL_D,s*.105,.01,0,.024,.148,.108,.012,undefined,2);
      for(const y of [-.04,.06])for(const z of [-.032,.032])stud(m,s*.116,y,z,.008,.006,[s,0,0],ZINC);
      m.box('coat',PAINT_D,s*.118,.01,-.004,.003,.06,.024,.001);
      m.box('coat',PAINT_L,s*.1185,.032,-.004,.002,.011,.02,.001);
    }
    // rubber shock straps wrapping the shell
    for(const z of [-.04,.042]){
      m.box('rubber',RUBBER,0,.008,z,.242,.172,.03,.012,undefined,2);
      for(let i=-2;i<=2;i++){
        m.box('rubber',RUBBER_L,i*.036,.094,z,.012,.008,.022,.003);
        m.box('rubber',RUBBER_L,i*.036,-.078,z,.012,.006,.022,.003);
      }
    }
    for(const sx of [-1,1])for(const sz of [-1,1]){
      m.box('rubber',RUBBER,sx*.102,.072,sz*.05,.032,.03,.032,.011,undefined,2);
      m.box('rubber',RUBBER,sx*.102,-.052,sz*.05,.032,.03,.032,.011,undefined,2);
    }
    // painted top strip with worn hazard blocks
    m.box('coat',PAINT,0,.088,-.026,.142,.01,.048,.004,undefined,2);
    for(const [x,z,w] of [[-.045,-.036,.02],[.012,-.02,.03],[.048,-.034,.015]])
      m.box('coat',PAINT_L,x,.0935,z,w,.002,.013,.0008);
    m.box('alloy',STEEL_L,.036,.0935,-.03,.014,.002,.008,.0006);
    // rear hazard band + stencils (faces the player while carried)
    m.box('coat',PAINT,0,-.036,.0625,.168,.03,.008,.003,undefined,2);
    for(let i=-2;i<=2;i++)m.box('coat',INK,i*.028,-.036,.0672,.009,.034,.003,.001,[0,0,.62]);
    m.box('coat',OLIVE,.055,-.04,.0672,.02,.01,.002,.0006);
    m.box('alloy',STEEL_L,-.05,-.031,.0672,.012,.007,.002,.0005);
    for(const x of [-.072,.072])for(const y of [-.058,.062])stud(m,x,y,.0604,.007,.0055,[0,0,1]);
    // bottom magnetic pads and front bumper
    for(const x of [-.062,.062])m.rod('rubber',RUBBER,[x,-.07,-.02],[x,-.084,-.02],.024,.02,14);
    m.box('alloy',STEEL_D,0,.01,-.064,.16,.072,.018,.007,undefined,2);
    for(const x of [-.062,.062])for(const y of [-.012,.032])stud(m,x,y,-.074,.007,.0055,[0,0,-1]);
    m.box('coat',INK,0,.012,-.074,.075,.022,.003,.001);
    for(let i=0;i<3;i++)m.box('alloy',ZINC,-.02+i*.02,.012,-.076,.004,.016,.002,.0005);

    // carry handle: two forged brackets, zinc bar, ribbed rubber sleeve
    for(const s of [-1,1]){
      m.box('alloy',STEEL_L,s*.079,.1,.008,.024,.036,.046,.007,undefined,2);
      stud(m,s*.079,.094,.026,.008,.006,[0,0,1]);
      m.box('coat',PAINT,s*.0915,.1,.008,.003,.016,.03,.001);
    }
    m.rod('alloy',ZINC,[-.096,.142,.008],[.096,.142,.008],.0102,.0102,16);
    m.rod('rubber',RUBBER,[-.062,.142,.008],[.062,.142,.008],.0148,.0148,16);
    for(const x of [-.042,-.014,.014,.042])m.ring('rubber',RUBBER_L,x,.142,.008,.0148,.0026,[0,Math.PI/2,0],14,6);

    // mechanical timer, tilted up toward the holder
    const timer=R.group(body,-.036,.044,.064);
    timer.rotation.x=-.42;
    const tm=new R.Model(timer,mats);
    tm.box('alloy',STEEL_D,0,0,-.014,.148,.112,.03,.012,undefined,2);
    tm.box('coat',ANOD,0,0,.001,.132,.098,.009,.007);
    tm.ring('alloy',ZINC,0,0,.009,.048,.005,[0,0,0],28,8);
    tm.ring('coat',PAINT,0,0,.007,.056,.0042,[0,0,0],28,6);
    tm.rod('coat',INK,[0,0,-.006],[0,0,.008],.043,.043,24);
    tm.ring('alloy',STEEL_D,0,0,.0085,.0425,.0034,[0,0,0],24,6);
    for(let i=0;i<12;i++){
      const a=i*TAU/12,c=Math.cos(a),s=Math.sin(a);
      if(s<-.5)continue; // lower arc holds the countdown bars
      tm.box('coat',i%3?IVORY:PAINT_L,c*.036,s*.036,.0096,i%3?.0038:.006,.0084,.0024,0,[0,0,a]);
    }
    tm.rod('alloy',ZINC,[0,.004,.006],[0,.004,.015],.0065,.0065,10);
    // dim bar sockets inside the lower dial
    for(let i=0;i<5;i++)tm.box('coat',0x24282b,-.026+i*.013,-.026,.008,.0082,.013,.0022,.001);
    // winding key on the right shoulder
    tm.rod('alloy',BRASS,[.06,0,-.004],[.1,0,-.004],.014,.014,12);
    tm.box('coat',BRASS,.106,0,-.004,.014,.038,.034,.006,undefined,2);
    tm.box('coat',INK,.114,0,-.004,.003,.022,.018,.002);
    // wire loop on the left shoulder
    tm.tube('rubber',RUBBER,[[-.058,-.032,-.004],[-.082,-.042,.004],[-.09,-.016,.006],[-.068,.02,.0]],.006,6,12);
    tm.finish();
    // countdown bars: separate models toggled by the animation
    const bars=(col)=>{
      const grp=R.group(timer),bm=new R.Model(grp,mats);
      for(let i=0;i<5;i++)bm.box('light',col,-.026+i*.013,-.026,.0088,.0082,.0125,.002,.001,undefined,4);
      bm.finish();return grp;
    };
    const barsDim=bars(0x3c3128), barsWarm=bars(0xff922f), barsHot=bars(0xff4a20);
    barsWarm.visible=barsHot.visible=false;
    // needle pivots just above the dial centre, clear of the bar row
    const needle=R.group(timer,0,.004,.0115);
    const nm=new R.Model(needle,mats);
    nm.box('light',0xffe0a6,0,.011,0,.0036,.022,.0024,.0008,undefined,4);
    nm.rod('coat',PAINT_L,[0,-.003,0],[0,-.008,0],.0032,.0022,6);
    nm.finish();

    // pull ring and safety pin on the left
    m.rod('alloy',ZINC,[-.108,.03,-.018],[-.126,.03,-.018],.007,.007,8);
    m.ring('alloy',PAINT_L,-.134,.03,-.018,.021,.0042,[.25,.12,.1],20,6);
    // side plate + stencil on the right
    m.box('alloy',STEEL_D,.119,.024,-.01,.006,.056,.07,.003,undefined,2);
    for(const y of [.002,.046])for(const z of [-.036,.016])stud(m,.122,y,z,.004,.0035,[1,0,0]);
    m.finish();
    stencil(body,[.1225,.024,-.01],[0,Math.PI/2,0],.086,.026,'DELAY 07','BREACH  /  1.6 S','#171a1c','#e0d5ba');
    stencil(body,[0,-.022,-.0745],[0,Math.PI,0],.1,.026,'ARM  ·  THROW','RIME WORKS','#c9c1ab','#b9511d');

    const restEnd=()=>R.V(0,.142,.008);
    return (time,flash,w,tension,gear)=>{
      const g=gear||{};
      const tt=g.toolToss||0, sp=g.spec||{};
      const rel=sp.releaseTime||.16, re=sp.reloadStart||.95, re2=sp.reloadEnd||1.3;
      const hidden=tt>rel+.025&&tt<re;
      body.visible=!hidden;
      // armed while winding up and until the body leaves the hand
      const armed=(g.trigger||tt>0)&&!(g.delay>0&&tt===0);
      const phase=Math.sin(time*(armed?38:6));
      barsWarm.visible=armed&&phase>-.25&&phase<=.35;
      barsHot.visible=armed&&phase>.35;
      barsDim.visible=!barsWarm.visible&&!barsHot.visible;
      const spin=armed?time*14:(w>.05?time*5:time*.5);
      needle.rotation.z=-spin-Math.sin(time*3.1)*.12;
      const t=g.inspect,w2=w;
      const open=w2*R.smooth(t/.4)*R.smooth((3.15-t)/.5);
      // left hand lets go at release and comes back with the next charge
      const out=R.smooth((tt-(rel-.07))/.09)*(1-R.smooth((tt-re+0.04)/.14));
      return {
        support:[-.03*open-.03*out,-.12*open-.26*out,.04*out],
        supportRot:[-.25*open-.45*out,-.2*open, -.3*open],
        fit:1-.45*Math.max(open,out)
      };
    };
  }

  // ===================================================================
  // 8. Demolition ball: forged faceted steel weight, painted equator
  //    belt with a riveted nameplate, cast meridian seam and a bail
  //    handle with a rubber grip.
  // ===================================================================
  function ball(root,mats){
    const body=R.group(root);
    const m=new R.Model(body,mats);
    const cy=.013, R0=.143;

    m.add(new T.IcosahedronGeometry(R0,3),'alloy',0x5b636b,[0,cy,0]);
    // painted belt with rubber edge rings
    m.add(new T.CylinderGeometry(R0+.0024,R0+.0024,.056,30,1,true),'coat',PAINT,[0,cy,0]);
    for(const s of [-1,1])m.ring('rubber',RUBBER,0,cy+s*.029,0,R0+.0032,.0036,[Math.PI/2,0,0],30,6);
    // chipped paint on the belt: exposed steel and faded enamel
    const chips=[[.95,.012,.03,.017,'alloy',STEEL_D],[-1.1,-.014,.026,.01,'alloy',STEEL_D],[2.1,.008,.024,.015,'coat',PAINT_L],
      [-2.35,.004,.02,.018,'alloy',STEEL_L],[.35,-.014,.03,.008,'coat',PAINT_L],[1.75,-.01,.018,.01,'coat',OLIVE]];
    for(const [a,y,w,h,surf,col] of chips){
      const rr=R0+.001;
      m.oval(surf,col,Math.sin(a)*rr,cy+y,Math.cos(a)*rr,w,h,.0042,[0,a,0],10);
    }
    // cast meridian seam around the sphere
    m.ring('alloy',STEEL_D,0,cy,0,R0+.002,.0062,[0,0,0],32,6);
    // rivets around the belt
    for(const a of [-.62,.62,2.62,3.66,4.7,5.76]){
      const rr=R0+.0035;
      m.oval('alloy',ZINC,Math.sin(a)*rr,cy,Math.cos(a)*rr,.0065,.0065,.0045,[0,a,0],8);
    }
    // bolted nameplate on the upper-rear shoulder, facing the holder
    const plate=R.group(body,0,cy+.041,.1375);
    plate.rotation.x=-.3;
    const pm=new R.Model(plate,mats);
    pm.box('alloy',STEEL_D,0,0,0,.088,.046,.016,.004,undefined,2);
    for(const x of [-.035,.035])for(const y of [-.015,.015])stud(pm,x,y,.009,.005,.004,[0,0,1]);
    pm.finish();
    stencil(plate,[0,0,.0092],[0,0,0],.074,.03,'WRECK 08','8 T  /  FORGED','#17191b','#d9cfb6');
    // forged top boss, cross pin and bail handle
    m.rod('alloy',STEEL_D,[0,R0+.008,0],[0,R0+.052,0],.052,.042,22);
    m.ring('alloy',STEEL_L,0,R0+.012,0,.054,.0048,[Math.PI/2,0,0],24,6);
    m.rod('alloy',ZINC,[-.054,R0+.036,0],[.054,R0+.036,0],.0078,.0078,12);
    for(const s of [-1,1])stud(m,s*.05,R0+.036,0,.009,.0095,[s,0,0],STEEL_L);
    for(const s of [-1,1])m.box('alloy',STEEL_D,s*.047,R0+.03,0,.028,.03,.036,.008,undefined,2);
    m.tube('alloy',STEEL_L,[[-.047,R0+.034,0],[-.062,R0+.066,0],[-.052,R0+.098,0],[-.026,R0+.112,0],
      [.026,R0+.112,0],[.052,R0+.098,0],[.062,R0+.066,0],[.047,R0+.034,0]],.0128,8,26);
    m.rod('rubber',RUBBER,[-.03,R0+.112,0],[.03,R0+.112,0],.0168,.0168,14);
    for(const x of [-.02,0,.02])m.ring('rubber',RUBBER_L,x,R0+.112,0,.0168,.003,[0,Math.PI/2,0],14,6);
    // welded lifting eye at the front of the boss
    m.ring('alloy',ZINC,0,R0+.022,R0-.01,.019,.0045,[.35,0,0],18,6);
    m.finish();
    stencil(body,[0,cy-.003,-(R0+.0128)],[0,Math.PI,0],.06,.024,'08','DROP','#17191b','#d9cfb6');

    return (time,flash,w,tension,gear)=>{
      const g=gear||{},tt=g.toolToss||0,sp=g.spec||{};
      const rel=sp.releaseTime||.21,re=sp.reloadStart||.98;
      const hidden=tt>rel+.03&&tt<re;
      body.visible=!hidden;
      const t=g.inspect;
      const open=w*R.smooth(t/.4)*R.smooth((3.2-t)/.5);
      const out=R.smooth((tt-(rel-.06))/.09)*(1-R.smooth((tt-re+0.02)/.16));
      return {
        support:[-.035*open-.05*out,-.11*open-.3*out,.03*out],
        supportRot:[-.3*open-.55*out,-.25*open,-.3*open],
        fit:1-.45*Math.max(open,out)
      };
    };
  }

  // Tool helper: shared pose layout, with per-tool hand placement,
  // throw keyframes and inspect track.
  R.laser={name:'激光切割器',tool:'laser',build:cutter,interval:.147,automatic:true,recoil:.02,
    muzzle:[0,.044,-.428],muzzleDir:[0,0,-1],
    rest:[.192,-.128,-.515,-.075,.345,-.07],
    sight:[.158,-.132,-.475,-.02,.21,-.03],
    run:[.262,-.285,-.505,-.11,.56,.2],
    slide:[.238,-.278,-.485,.14,.38,-.33],
    grip:[-.004,-.116,.088],gripRot:[-.34,.3,.05],
    support:[-.006,-.036,-.176],supportRot:[1.54,.1,-.25],
    inspect:[[0,.192,-.128,-.515,-.075,.345,-.07],
      [.38,.165,-.11,-.54,-.12,.5,.2],
      [1.05,.12,-.075,-.565,-.24,.92,.5],
      [1.72,.135,-.06,-.56,.02,1.18,.28],
      [2.38,.175,-.115,-.52,.12,.62,-.24],
      [3.05,.192,-.128,-.515,-.075,.345,-.07]]
  };

  R.charge={name:'延时爆破器',tool:'charge',build:charge,interval:2.04,recoil:.03,
    releaseTime:.17,reloadStart:.95,reloadEnd:1.34,tossTime:1.9,
    rest:[.214,-.128,-.49,.07,.1,-.04],
    run:[.258,-.232,-.47,-.06,.4,.16],
    slide:[.242,-.236,-.465,.12,.3,-.26],
    grip:[.084,.142,.008],gripRot:[-.12,-.1,-1.5],
    support:[-.076,-.084,-.02],supportRot:[1.38,-.25,-.3],
    toss:[[0,.214,-.128,-.49,.07,.1,-.04],
      [.15,.268,-.112,-.415,-.16,.36,.18],
      [.17,.145,-.1,-.555,.24,.04,-.08],
      [.36,.11,-.125,-.585,.4,-.1,-.18],
      [.62,.17,-.215,-.485,.22,0,-.1],
      [.95,.252,-.258,-.43,.04,.18,-.02],
      [1.2,.232,-.185,-.475,.06,.14,-.04],
      [1.55,.214,-.128,-.49,.07,.1,-.04],
      [1.9,.214,-.128,-.49,.07,.1,-.04]],
    inspect:[[0,.214,-.128,-.49,.07,.1,-.04],
      [.38,.18,-.108,-.53,-.12,.4,.24],
      [1.02,.115,-.08,-.57,-.04,1.06,.36],
      [1.7,.135,-.06,-.55,.04,1.3,-.1],
      [2.4,.19,-.112,-.51,.16,.44,-.28],
      [3.15,.214,-.128,-.49,.07,.1,-.04]]
  };

  R.ball={name:'破拆球',tool:'ball',build:ball,interval:1.27,recoil:.04,
    releaseTime:.21,reloadStart:1.0,reloadEnd:1.34,tossTime:1.55,
    rest:[.226,-.148,-.585,.48,.3,-.06],
    run:[.266,-.225,-.56,.34,.44,.16],
    slide:[.248,-.23,-.55,.48,.32,-.24],
    grip:[.0,.256,.0],gripRot:[.02,-.06,-1.5],
    support:[-.108,-.108,-.016],supportRot:[1.25,-.3,-.4],
    toss:[[0,.226,-.148,-.585,.48,.3,-.06],
      [.19,.28,-.105,-.485,.86,.4,.14],
      [.21,.15,-.1,-.6,-.18,.16,-.1],
      [.44,.11,-.052,-.635,-.5,.04,-.2],
      [.72,.17,-.16,-.575,-.06,.08,-.12],
      [1.0,.256,-.25,-.5,.3,.24,-.04],
      [1.26,.238,-.185,-.57,.44,.28,-.06],
      [1.55,.226,-.148,-.585,.48,.3,-.06]],
    inspect:[[0,.226,-.148,-.585,.48,.3,-.06],
      [.4,.19,-.12,-.57,.1,.5,.22],
      [1.05,.125,-.075,-.6,-.28,.86,.42],
      [1.75,.135,-.07,-.6,.08,1.22,-.06],
      [2.45,.185,-.115,-.57,.3,.55,-.28],
      [3.2,.226,-.148,-.585,.48,.3,-.06]]
  };
})(window.Rime,window.RimeGPU?window.RimeGPU.THREE:THREE);