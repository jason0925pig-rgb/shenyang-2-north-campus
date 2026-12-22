(function (R,T) {
  'use strict';
  const black=0x161e28, hide=0x4d443b, ash=0x626f76, ice=0x807a68;
  const cuff=0x292723, leather=0x70472e, yellow=0xa19273;
  const up=R.V(0,1,0);

  // Hand local +Y runs along the grip. The thumb and digits have different
  // profiles for the holding hand and the hand cupping the resonator.
  function hand(parent,mats,side,open) {
    const root=R.group(parent);
    root.scale.x=side;
    const m=new R.Model(root,mats);
    m.form('rubber',hide,[
      [-.064,.018,.027,.050,.019],[-.050,.028,.036,.049,.011],
      [-.022,.032,.043,.045,.009],[.016,.028,.046,.042,.006],
      [.041,.021,.039,.037,.003],[.052,.01,.032,.032,.003]
    ],20,.68);
    m.oval('cloth',black,.045,-.018,.032,.030,.045,.025,[.2,0,-.2]);
    // Heel pad and stitched leather saddle on the back of the glove.
    m.oval('rubber',black,.064,-.004,.008,.019,.05,.039);
    m.oval('cloth',leather,.067,-.003,.010,.0175,.045,.034,[0,-.12,.12]);
    m.box('rubber',black,.079,-.006,.013,.014,.062,.049,.006,[.15,-.18,-.07],2);
    for (let j=-2;j<=2;j++) {
      m.box('coat',ash,.086,j*.010-.006,.012,.004,.005,.033,.0018,[.15,-.18,.06]);
    }
    for (let i=0;i<4;i++) {
      const y=.036-i*.023, r=[.0129,.0132,.012,.0105][i];
      const tip=open ? -.045-i*.003 : -.025+i*.002;
      const points=[
        [.047,y,-.019],[.020,y+.001,-.036],[-.009,y-.001,-.035],
        [tip,y-.004,open?-.026:-.019],[tip-.003,y-.003,open?-.006:.006],
        [open ? tip+.005 : tip+.013,y-.002,open?.008:.023]
      ];
      m.tube('rubber',i===0?hide:black,points,r,10,15);
      m.oval('rubber',black,...points[1],.021,r*1.14,.015,[0,.33,0]);
      m.oval('coat',i===0?leather:ash,.021,y+.001,-.044,.013,r*.8,.008,[0,.28,0]);
      const q=points[4];
      m.oval('cloth',hide,q[0]-.005,y-.003,q[2],.010,r*.83,.014,[0,.38,0]);
      m.oval('rubber',hide,...points[5],r*.97,r*.96,r*1.13);
      m.rod('cloth',ash,points[3],points[4],r*.96,r*.96,10);
      for (let j=0;j<3;j++) {
        const a=points[2], b=points[3], t=.28+j*.21;
        m.oval('rubber',black,a[0]+(b[0]-a[0])*t,y-.002,a[2]+(b[2]-a[2])*t,
          .002,r*1.025,r*1.045,[0,.38,0]);
      }
    }
    // The thumb crosses the index finger instead of passing through the shaft.
    const thumb=R.group(root,.048,-.014,.033);
    const a=new R.Model(thumb,mats);
    const path=[[.003,-.006,.003],[-.003,.016,.006],[-.022,.039,.009],[-.043,.05,.006],[-.06,.051,-.003]];
    a.tube('rubber',hide,path,.015,12,19);
    a.oval('rubber',hide,...path[4],.017,.015,.014,[.2,-.4,.18]);
    a.oval('cloth',leather,-.01,.027,.015,.013,.023,.010,[.2,0,.61]);
    a.oval('rubber',black,-.042,.052,.017,.018,.014,.007,[0,-.37,.2]);
    a.oval('coat',ash,-.042,.054,.022,.012,.008,.004,[0,-.37,.2]);
    for (let j=0;j<6;j++)
      a.oval('cloth',0xf0aa63,-.019-j*.002,.025+j*.003,.021,.0008,.0012,.001);
    a.finish();
    m.oval('cloth',black,.056,-.035,.044,.028,.029,.023,[.3,.2,0]);
    m.finish();
    const wrist=R.group(root,.069,-.043,.048);
    return {root,thumb,wrist};
  }

  function sleeve(parent,mats,side) {
    const root=R.group(parent);
    const m=new R.Model(root,mats);
    const band=(y0,y1,r,col,s='rubber')=>m.rod(s,col,[0,y0,0],[0,y1,0],r,r,24);
    m.form('rubber',black,[[-.038,.029,.031],[-.018,.045,.04],[.015,.047,.042],[.06,.042,.04]],20);
    for (let j=0;j<4;j++) band(.006*j,.006*j+.003,.0475,cuff);
    band(.02,.028,.049,black);
    band(.028,.033,.050,ice,'coat');
    band(.033,.073,.0515,cuff);
    band(.035,.04,.053,leather,'coat');
    band(.064,.069,.053,black);
    for (let i=0;i<15;i++) {
      const a=i*R.TAU/15;
      m.box('cloth',hide,.052*Math.sin(a),.052,.052*Math.cos(a),.013,.02,.003,.001,[0,a,0]);
    }
    m.form('cloth',0x515449,[
      [.06,.049,.049],[.085,.067,.066],[.099,.06,.055],[.113,.066,.067,.003],
      [.126,.063,.061],[.165,.075,.072,-.006],[.18,.073,.064],[.193,.078,.074],
      [.25,.081,.081],[.272,.077,.072,.002],[.31,.087,.085],[.40,.092,.086]
    ],20,.86);
    for (let i=0;i<3;i++) m.ring('rubber',cuff,0,.088+i*.007,0,.063,.003,[Math.PI/2,0,.08],24,6);
    m.box('rubber',black,0,.153,.065,.075,.082,.017,.008,[.13,0,0]);
    m.box('coat',leather,0,.154,.075,.066,.066,.008,.004,[.13,0,0]);
    for (const s of [-1,1]) {
      m.box('cloth',ice,.009*s,.15,.081,.026,.007,.003,0,[.13,0,-s*.62]);
      m.box('coat',yellow,0,.182,.073,.04,.006,.005);
    }
    m.finish();
    const elbow=R.V(side*.39,-.48,-.023);
    const dir=R.V();
    return (socket, active) => {
      root.visible=active;
      if (!active) return;
      socket.getWorldPosition(root.position);
      dir.subVectors(elbow,root.position);
      root.scale.y=dir.length()/.385;
      root.quaternion.setFromUnitVectors(up,dir.normalize());
    };
  }
  R.gloves = (scene, mats) => {
    const right=hand(scene,mats,1,false), left=hand(scene,mats,-1,true);
    const sleeveR=sleeve(scene,mats,1), sleeveL=sleeve(scene,mats,-1);
    return { right,left,fit(flex) {
      right.thumb.rotation.y=-.09*flex;
      left.thumb.rotation.z=.21*flex;
      sleeveR(right.wrist,true);
      sleeveL(left.wrist,left.root.visible);
    }};
  };
})(window.Rime,window.RimeGPU?window.RimeGPU.THREE:THREE);
