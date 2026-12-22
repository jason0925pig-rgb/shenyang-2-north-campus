// Original viewmodels. All transforms are in the isolated first-person scene.
(function(R,T) {
  'use strict';
  const ink=0x1c2024, black=0x303439, blue=0x49505a, edge=0x96948f;
  const nickel=0xbdb5a1, brass=0xcb9154, red=0xc74f2b, tan=0x87735b;
  const side=[0,Math.PI/2,0];
  // Actual bore axes of the three models below. Local -Z is muzzle forward;
  // the offsets are the real barrel centres, shared with gear.js firing.
  const MUZZLE=Object.freeze({
    pistol:Object.freeze([0,.061,-.248]),
    smg:Object.freeze([0,.056,-.491]),
    launcher:Object.freeze([0,.106,-.652])
  });
  function muzzleFlash(root,mats,pos,size=1){
    const spark=R.group(root,pos[0],pos[1],pos[2]);
    const bloom=R.canvasMap(96,96,ctx=>{
      const light=ctx.createRadialGradient(48,48,1,48,48,48);
      light.addColorStop(0,'#fffce9');light.addColorStop(.19,'#ffdf8c');
      light.addColorStop(.47,'#ffa83f74');light.addColorStop(1,'#ff743000');
      ctx.fillStyle=light;ctx.fillRect(0,0,96,96);
    });
    const flare=R.label(spark,.26*size,.26*size,[0,0,-.018*size],[0,0,0],bloom);
    flare.material.blending=T.AdditiveBlending;
    const streak=new R.Model(spark,mats);
    for(let i=0;i<7;i++){
      const a=R.TAU*i/7;
      streak.rod('light',i%2?0xffdb77:0xfff4cd,[0,0,0],
        [.049*size*Math.cos(a),.049*size*Math.sin(a),(-.02-.02*(i%3))*size],.009*size,.001,5);
    }
    streak.finish();
    spark.visible=false;
    return spark;
  }
  function stud(m,x,y,z,r=.005){
    for(const s of [-1,1]){
      m.rod('alloy',ink,[s*(x-.003),y,z],[s*x,y,z],r*1.25,r*1.25,16);
      m.rod('alloy',edge,[s*x,y,z],[s*(x+.001),y,z],r,r,12);
      m.rod('coat',ink,[s*(x+.001),y,z],[s*(x+.0014),y,z],r*.52,r*.52,6);
    }
  }
  function stamp(root,pos,s,w,h,primary,secondary){
    const map=R.canvasMap(512,144,(ctx,width,height)=>{
      ctx.fillStyle='#e6d7b6';ctx.textAlign='center';
      ctx.font='bold 80px Georgia';ctx.fillText(primary,width/2,79);
      ctx.font='bold 42px Consolas';ctx.fillText(secondary,width/2,132);
      ctx.globalCompositeOperation='destination-out';
      const random=R.random(491);
      for(let n=0;n<550;n++)ctx.fillRect(random()*width,random()*height,random()*3,random()*7);
    });
    R.label(root,w,h,pos,[0,s*Math.PI/2,0],map).material.opacity=.81;
  }
  function grip(m,walnut){
    const col=walnut?0x844929:0x363731;
    m.form('coat',black,[
      [-.113,.024,.041,0,.023],[-.105,.025,.041,0,.022],[-.082,.023,.036,0,.018],
      [-.032,.024,.034,0,.006],[-.009,.025,.035,0,.002],[.009,.026,.047,0,.008],
      [.022,.022,.04,0,.006]
    ],24,.57);
    for(const s of [-1,1]){
      m.box('coat',col,s*.022,-.056,.013,.011,.099,.058,.005,[-.215,0,0],2);
      for(let i=0;i<13;i++){
        const y=-.092+.006*i;
        m.box('rubber',walnut?0x402513:ink,s*.0276,y,.001-y*.215,.001,.002,.045,0,[-.09,0,0]);
      }
    }
    stud(m,.028,-.019,.005);stud(m,.028,-.092,.02);
    m.tube('coat',black,[[0,-.031,-.019],[0,-.035,-.063],[0,-.027,-.085],[0,.009,-.091]],.006);
    m.tube('alloy',edge,[[0,.012,-.056],[0,-.01,-.053],[0,-.024,-.062]],.004);
    m.box('alloy',blue,0,-.111,.023,.053,.008,.085,.003);
  }

  function handgun(root,mats,mag,moving){
    const m=new R.Model(root,mats),top=new R.Model(moving,mats);
    grip(m,true);
    m.box('coat',black,0,.014,-.071,.051,.035,.249,.008);
    m.box('alloy',blue,0,.027,-.088,.053,.012,.288,.003);
    m.box('coat',ink,0,.034,-.089,.05,.005,.283);
    m.box('alloy',blue,0,.003,-.147,.042,.018,.102,.005);
    for(let i=0;i<6;i++)m.box('alloy',ink,0,-.005,-.1-i*.017,.044,.005,.008,.001);
    for(const s of [-1,1]) {
      m.box('alloy',edge,.027*s,.019,-.012,.005,.011,.049,.003);
      for(let j=0;j<6;j++)m.box('coat',ink,.0295*s,.019,.007-j*.004,.002,.009,.002);
      m.box('coat',red,.027*s,.018,.028,.002,.007,.008,.001);
    }
    stud(m,.026,.01,-.055);stud(m,.027,.015,.042);
    // Bevels, polished shoulders and a recessed rear plate catch the sunset.
    top.box('alloy',nickel,0,.058,-.09,.057,.045,.299,.008,undefined,3);
    top.box('coat',0x807d73,0,.08,-.09,.038,.004,.28,.001);
    top.box('coat',ink,0,.059,.058,.042,.034,.006,.003);
    top.box('alloy',blue,0,.059,.061,.031,.027,.004,.002);
    for(let j=0;j<7;j++)top.box('alloy',ink,0,.049+.003*j,.063,.026,.001,.001);
    for(const s of [-1,1]){
      top.box('alloy',0xe2d7bf,s*.026,.076,-.091,.002,.002,.289,.0007);
      for(const [z,n] of [[.046,11],[-.187,6]])for(let i=0;i<n;i++){
        top.box('alloy',0x504c46,.0284*s,.057,z-i*.006,.002,.034,.003,.0006,[.21,0,0]);
        top.box('alloy',0xd8d1c3,.029*s,.057,z-i*.006+.0017,.001,.034,.001,0,[.21,0,0]);
      }
      top.box('coat',ink,.017*s,.089,.031,.017,.021,.021,.003,[-.18,0,0]);
      top.rod('light',0xffe8ad,[s*.016,.09,.041],[s*.016,.09,.043],.003);
    }
    top.box('coat',black,0,.084,.028,.055,.008,.03,.002);
    top.box('alloy',ink,0,.089,-.214,.008,.019,.024,.002);
    top.box('light',0xff6d2e,0,.093,-.201,.005,.009,.003,.001);
    top.box('coat',ink,.006,.077,-.066,.044,.012,.073,.003);
    top.box('alloy',blue,.006,.079,-.066,.04,.01,.069,.003);
    top.box('alloy',edge,.026,.068,-.066,.009,.025,.072,.002);
    top.box('alloy',ink,.03,.068,-.066,.002,.017,.063,.001);
    stamp(moving,[-.0287,.057,-.108],-1,.101,.026,'KESTREL','N ° 0 1   /   7 3 6');
    m.rod('alloy',blue,[0,.061,-.19],[0,.061,-.246],.019);
    m.rod('coat',ink,[0,.061,-.246],[0,.061,-.247],.012);
    m.finish();top.finish();
    const a=new R.Model(mag,mats);
    a.box('alloy',blue,0,-.074,.015,.034,.099,.058,.005,[-.2,0,0]);
    a.box('rubber',black,0,-.121,.023,.052,.013,.083,.004);
    a.box('coat',brass,0,-.115,.023,.05,.002,.079);
    a.finish();
  }

  function automatic(root,mats,mag,moving) {
    const m=new R.Model(root,mats);
    grip(m,false);
    m.box('coat',0x594f42,0,.021,-.063,.064,.066,.318,.011);
    m.box('alloy',black,0,.055,-.109,.075,.064,.451,.014,undefined,2);
    m.box('coat',tan,0,.056,-.094,.077,.051,.368,.007);
    m.box('alloy',blue,0,.08,-.106,.064,.021,.407,.005);
    m.box('rubber',ink,0,.046,.112,.074,.073,.033,.011);
    m.box('coat',blue,0,.048,.129,.063,.061,.012,.006);
    for(let i=0;i<7;i++)m.box('alloy',black,0,.022+.008*i,.135,.046,.003,.003,.001);
    m.box('rubber',black,0,.022,.174,.054,.053,.091,.009,[.21,0,0]);
    m.box('coat',blue,0,.024,.179,.056,.025,.109,.007,[.21,0,0]);
    m.box('rubber',ink,0,.018,.232,.065,.083,.038,.012,[.19,0,0]);
    m.box('coat',0x554f46,0,.005,-.161,.062,.076,.085,.006,[-.09,0,0]);
    for(let i=0;i<4;i++)m.box('alloy',blue,0,-.007*i,-.161,.065,.003,.085,.001);
    m.box('alloy',ink,0,.093,-.102,.048,.013,.417,.002);
    for(let i=0;i<30;i++)m.box('alloy',blue,0,.101,.092-i*.014,.055,.01,.009,.002);
    for(const s of [-1,1]){
      m.box('alloy',black,s*.039,.065,-.058,.002,.022,.151,.001);
      m.box('alloy',ink,s*.04,.065,-.058,.002,.013,.146);
      m.box('alloy',edge,s*.039,.034,-.091,.001,.0014,.349);
      m.rod('coat',ink,[s*.031,.025,.016],[s*.044,.025,.016],.014,.014,16);
      m.box('coat',black,s*.043,.023,.033,.011,.014,.053,.004,[.18,0,0]);
      m.box('coat',red,s*.041,.031,-.003,.005,.007,.004);
      m.box('coat',black,s*.039,.063,.042,.002,.028,.009,.001);
      for(let j=0;j<4;j++)m.box('coat',ink,s*.039,.06,.057+j*.007,.003,.039,.003,0,[-.14,0,0]);
    }
    const bolt=new R.Model(moving,mats);
    bolt.box('alloy',edge,0,.065,-.104,.083,.012,.046,.002);
    bolt.rod('alloy',black,[-.036,.066,-.121],[-.069,.066,-.121],.008);
    bolt.box('coat',blue,-.069,.066,-.12,.02,.021,.042,.005);
    bolt.finish();
    for(const z of [-.253,-.157,.087])stud(m,.04,.045,z);
    stud(m,.035,.013,-.103);
    stamp(root,[-.039,.045,-.069],-1,.105,.016,'NORTHWIND','M K    I I');
    // Ribbed fore-end, paired sight hoops and cloth winding.
    m.box('rubber',black,0,.04,-.325,.084,.081,.156,.014);
    for(let j=0;j<11;j++) {
      const z=-.257-j*.014;
      m.box('coat',j===1||j===2?0x916b45:blue,0,.04,z,.087,.086,.007,.003);
      for(const s of [-1,1])m.box('coat',ink,s*.043,.065,z,.003,.017,.009,.001);
    }
    m.rod('coat',ink,[0,.056,-.398],[0,.056,-.485],.024,.022,28);
    for(const [z,l,r] of [[-.406,.015,.036],[-.435,.012,.026],[-.468,.044,.03]]){
      m.rod('alloy',blue,[0,.056,z-l*.5],[0,.056,z+l*.5],r,r,28);
    }
    for(let j=0;j<8;j++)m.ring('coat',ink,0,.056,-.452-.004*j,.0295,.0017);
    m.rod('coat',ink,[0,.056,-.49],[0,.056,-.491],.019);
    for(const z of [.047,-.383]){
      m.box('alloy',black,0,.105,z,.058,.022,.046,.004);
      m.box('alloy',blue,0,.121,z,.033,.019,.023,.003);
      m.ring('coat',ink,0,.145,z,.024,.006,undefined,32,10);
      m.ring('alloy',edge,0,.145,z+.004,.023,.0016);
    }
    m.box('alloy',black,0,.132,-.383,.006,.026,.008,.002);
    m.box('light',0xffb151,0,.145,-.379,.005,.005,.005);
    m.finish();
    const a=new R.Model(mag,mats);
    a.form('alloy',blue,[[-.192,.023,.034,0,-.189],[-.162,.023,.034,0,-.18],
      [-.11,.023,.034,0,-.168],[-.052,.023,.034,0,-.162],[0,.023,.034,0,-.16]],16,.4);
    for(const s of [-1,1])for(let j=-1;j<=1;j++) {
      const z=-.162+.018*j;
      a.tube('coat',ink,[[s*.023,-.046,z],[s*.023,-.11,z-.006],[s*.023,-.178,z-.024]],.002);
    }
    a.box('cloth',0x9c6235,0,-.148,-.178,.051,.024,.072,.004,[.26,0,.04]);
    a.box('rubber',ink,0,-.194,-.19,.055,.017,.079,.004,[.26,0,0]);
    a.finish();
  }

  // The launcher has its own shoulder pose, offset open sight and a separate
  // animated front cap. The rocket is rendered in world space.
  function launcher(root,mats){
    const m=new R.Model(root,mats),olive=0x686b43,trim=0xb6a57a;
    grip(m,false);
    m.box('coat',black,0,.034,.005,.065,.045,.167,.008);
    m.box('alloy',blue,0,.029,-.144,.038,.033,.239,.008);
    const barrel=(surf,c,z,l,r)=>m.rod(surf,c,[0,.106,z+l/2],[0,.106,z-l/2],r,r,40);
    barrel('coat',olive,-.167,.81,.077);
    barrel('rubber',ink,.208,.126,.085);
    barrel('cloth',0x554938,.113,.105,.079);
    barrel('rubber',black,-.279,.194,.08);
    for(let i=0;i<14;i++)barrel('rubber',i%2?0x413d32:0x514633,-.19-i*.0135,.011,.083);
    for(const z of [-.569,-.506,-.385,-.176,.026,.173,.243]){
      barrel('alloy',blue,z,.024,.086);
      m.ring('alloy',edge,0,.106,z+.01,.086,.0019);
      m.ring('coat',ink,0,.106,z-.013,.08,.0022);
      stud(m,.087,.106,z,.006);
    }
    for(const z of [-.481,-.457])barrel('coat',0xd39b4c,z,.015,.078);
    m.box('rubber',black,.011,-.009,.154,.111,.096,.153,.025,[.16,0,0],2);
    m.box('coat',black,0,-.011,-.299,.052,.109,.066,.011);
    for(let i=0;i<7;i++)m.box('rubber',blue,0,-.053+.013*i,-.299,.056,.008,.069,.003);
    for(const z of [-.139,.012]){
      m.box('alloy',ink,-.077,.147,z,.08,.024,.026,.005,[0,0,-.38]);
      m.box('coat',black,-.107,.162,z,.028,.057,.019,.004);
      m.ring('alloy',black,-.107,.219,z,.039,.005);
      m.ring('alloy',trim,-.107,.219,z+.005,.038,.001);
      for(let i=0;i<4;i++){
        const a=R.TAU*i/4;
        m.box('alloy',ink,-.107+Math.cos(a)*.031,.219+Math.sin(a)*.031,z,.017,.002,.004,0,[0,0,a]);
      }
    }
    m.box('coat',black,-.077,.106,-.074,.006,.051,.149,.003);
    stamp(root,[-.0805,.106,-.074],-1,.124,.039,'BOREAL','S E R I E S    /    0 5');
    for(let i=0;i<9;i++)
      m.box('coat',i%3?brass:ink,-.073,.134,-.442+i*.006,.004,.015,.004,.001,[.23,0,0]);
    m.finish();
    const cap=R.group(root),c=new R.Model(cap,mats);
    c.rod('alloy',edge,[0,.106,-.515],[0,.106,-.586],.064);
    c.rod('coat',olive,[0,.106,-.586],[0,.106,-.636],.064,.038,32);
    c.rod('coat',brass,[0,.106,-.634],[0,.106,-.652],.038,.022,32);
    c.finish();
    const spark=muzzleFlash(root,mats,MUZZLE.launcher,1.42);
    return (time,flash,w,reload,gear)=>{
      const t=1-reload/gear.spec.recovery;
      const out=R.smooth((t-.14)/.22)*(1-R.smooth((t-.48)/.34));
      cap.visible=!gear.empty||reload>0&&t>.38;
      cap.position.set(-.135*out,-.296*out,-.161*out);
      const k=R.clamp((flash-.48)*2.2);
      spark.visible=k>.05;
      spark.scale.setScalar(k);
      spark.rotation.z=time*9;
      return cap.position;
    };
  }
  const heavy=[.213,-.287,-.461,.118,.237,-.067];
  R.launcher={
    name:'巴祖卡',build:launcher,capacity:1,launcher:true,interval:.24,recovery:1.97,reach:80,
    rest:heavy,grip:[0,-.043,.012],support:[-.018,-.014,-.301],sight:[.107,-.219,-.431,0,0,0],
    muzzle:MUZZLE.launcher,muzzleDir:[0,0,-1],
    run:[.241,-.297,-.52,-.111,.641,.216],slide:[.235,-.306,-.469,.014,.326,-.252],
    reloadPose:[.155,-.101,-.601,.239,.785,.45],
    inspect:[[0,...heavy],[.34,.143,-.164,-.576,.084,.572,.013],
      [.96,.104,-.081,-.676,.023,1.253,.166],[1.46,.122,-.047,-.687,-.064,1.41,-.17],
      [1.99,.13,-.146,-.528,.123,.702,-.54],[2.51,.076,-.141,-.606,.396,-.312,-.54],
      [3.08,...heavy]]
  };

  function build(auto) {
    return (root,mats)=>{
      const mag=R.group(root),moving=R.group(root);
      (auto?automatic:handgun)(root,mats,mag,moving);
      const spark=muzzleFlash(root,mats,auto?MUZZLE.smg:MUZZLE.pistol,auto?.68:1);
      return (t,flash,w,reload,gear)=>{
        const k=R.clamp((flash-.53)*2.15);
        spark.visible=k>.05;
        spark.scale.setScalar(k*(auto?.68:1));
        spark.rotation.z=t*12;
        const e=gear.empty&&!auto?1:0;
        moving.position.z=(auto?.061:.043)*Math.max(e,Math.pow(flash,1.6));
        const f=reload?1-reload/gear.spec.recovery:0;
        // Left hand and magazine leave the frame together before returning.
        const out=R.smooth((f-.18)/.2)*(1-R.smooth((f-.46)/.31));
        mag.position.set(-.064*out,-.36*out,.038*out);
        mag.rotation.z=-.17*out;
        return mag.position;
      };
    };
  }

  const short=[.133,-.151,-.393,.091,.248,-.063];
  const long=[.176,-.216,-.493,.081,.232,-.08];
  R.pistol={
    name:'手枪',build:build(false),rest:short,capacity:12,interval:.24,recovery:1.24,
    reach:39,damage:61,knock:3.2,kick:.034,grip:[0,-.047,.012],support:[-.049,-.064,-.018],
    sight:[0,-.096,-.365,0,0,0],muzzle:MUZZLE.pistol,muzzleDir:[0,0,-1],
    reloadPose:[.075,.002,-.465,.56,.64,.58],
    run:[.198,-.173,-.457,.55,.51,.19],slide:[.177,-.21,-.427,.19,.36,-.44],
    inspect:[[0,...short],[.35,.09,-.051,-.38,.45,.77,.37],
      [.8,.028,-.03,-.345,.091,1.27,.11],[1.26,.033,-.016,-.326,-.03,1.39,-.31],
      [1.79,.054,-.061,-.335,.18,.54,-.82],[2.28,-.019,-.05,-.413,.28,-.79,-.42],
      [2.62,-.019,-.066,-.395,.31,-.86,-.26],[3,...short]]
  };
  R.smg={
    name:'冲锋枪',build:build(true),rest:long,capacity:30,automatic:true,interval:.092,recovery:1.63,
    reach:34,damage:32,knock:1.5,kick:.016,grip:[0,-.047,.012],support:[-.014,.017,-.316],
    sight:[0,-.145,-.474,0,0,0],muzzle:MUZZLE.smg,muzzleDir:[0,0,-1],
    reloadPose:[.096,-.057,-.54,.37,.52,.61],
    run:[.221,-.222,-.537,-.24,.9,.22],slide:[.201,-.252,-.519,.06,.37,-.42],
    inspect:[[0,...long],[.32,.123,-.116,-.508,.19,.55,.11],
      [.9,.088,-.026,-.531,.02,1.12,.21],[1.55,.082,-.008,-.491,.01,1.24,-.24],
      [2.06,.109,-.071,-.53,.12,.57,-.68],[2.52,.041,-.067,-.557,.28,-.38,-.68],
      [3.1,...long]]
  };
})(window.Rime,window.RimeGPU?window.RimeGPU.THREE:THREE);
