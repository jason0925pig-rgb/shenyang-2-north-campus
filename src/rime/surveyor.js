// The frostbitten surveyor. A shared skin with separate pelvis, spine, jaw,
// wrists, shins and feet. Its bind pose faces +Z.
(function (R,T) {
  'use strict';
  const PI=Math.PI;
  const skeleton=[
    ['hip',null,0,.935,0],['spine','hip',0,.045,0],['neck','spine',0,.497,.046],
    ['head','neck',0,.061,.035],['jaw','head',0,.078,.061]
  ];
  for (const s of [-1,1]) {
    skeleton.push(
      ['arm'+s,'spine',s*.242,.391,.012],['elbow'+s,'arm'+s,0,-.313,0],
      ['hand'+s,'elbow'+s,0,-.286,0],['thigh'+s,'hip',s*.119,-.03,0],
      ['knee'+s,'thigh'+s,0,-.412,0],['foot'+s,'knee'+s,0,-.404,0]
    );
  }
  function rig(root) {
    const bones={}, joints=[];
    for (const [name,parent,x,y,z] of skeleton) {
      const b=new T.Bone();
      b.position.set(x,y,z);
      b.name=name;
      bones[name]=b;
      joints.push(b);
      (bones[parent] || root).add(b);
    }
    root.updateMatrixWorld(true);
    return { bones, joints };
  }

  // Collapse rigid details to a single skin. Joint margins blend into the
  // parent to keep the coat and trousers continuous when limbs bend.
  function bindMesh(joints) {
    const p=[], n=[], uv=[], colors=[], index=[], ids=[], weights=[];
    const rng=R.random(442);
    for (const [i,b] of joints.entries()) {
      const parent=joints.indexOf(b.parent);
      const seam=/elbow|knee/.test(b.name);
      for (const mesh of b.children) {
        if (!mesh.isMesh) continue;
        const g=mesh.geometry;
        const positions=g.attributes.position.array;
        const start=p.length/3;
        for (let j=1;j<positions.length;j+=3) {
          const blend=seam?R.smooth((positions[j]+.045)/.09)*.46:0;
          ids.push(i,Math.max(parent,0),0,0);
          weights.push(1-blend,blend,0,0);
        }
        g.applyMatrix4(b.matrixWorld);
        for (const v of g.attributes.position.array) p.push(v);
        for (const v of g.attributes.normal.array) n.push(v);
        for (const v of g.attributes.uv.array) uv.push(v);
        const col=g.attributes.color.array;
        for (let j=0;j<col.length;j+=3) {
          const variation=.84+rng()*.25;
          const f=mesh.material.name==='light'?5:variation;
          colors.push(col[j]*f,col[j+1]*f,col[j+2]*f);
        }
        for (const k of g.index.array) index.push(k+start);
      }
    }
    const geo=new T.BufferGeometry();
    for (const [name,a,size] of [['position',p,3],['normal',n,3],['uv',uv,2],['color',colors,3],['skinWeight',weights,4]])
      geo.setAttribute(name,new T.Float32BufferAttribute(a,size));
    geo.setAttribute('skinIndex',new T.Uint16BufferAttribute(ids,4));
    geo.setIndex(index);
    geo.boundingSphere=new T.Sphere(R.V(0,.85,0),2.5);
    return geo;
  }

  const pitch=0x17242e, cloth=0x38404b, black=0x151821, boot=0x3f302b;
  const sick=0x9bb4a7, pale=0xc2c7ae, bruise=0x576875, wound=0x4d2e39;
  const bone=0xdecba8, frost=0xb5e6f0, shard=0x68a7ba, tape=0xe8ba78;
  function sculpt(bone) {
    return new R.Model(bone,{body:{name:'body'},light:{name:'light'}});
  }
  function splinter(m,x,y,z,r,tx,ty,tz,c=shard) {
    const p=[x,y,z], tip=[x+tx,y+ty,z+tz], mid=[x+tx*.32,y+ty*.32,z+tz*.32];
    m.rod('body',c,p,mid,r*.61,r,5);
    m.rod('body',frost,mid,tip,r,.0004,5);
  }

  function face(bones,rng,runner) {
    const neck=sculpt(bones.neck);
    neck.form('body',bruise,[[-.08,.09,.076],[.025,.07,.064,0,.01],[.115,.068,.065,0,.032]]);
    for (const s of [-1,1]) {
      neck.rod('body',sick,[s*.066,-.041,.036],[s*.051,.113,.062],.015,.009,7);
      neck.rod('body',wound,[s*.041,.01,.061],[s*.034,.097,.08],.004,.001,5);
    }
    neck.finish();
    const m=sculpt(bones.head);
    const skin=runner?0xb2afa1:0xaaa894;
    // Displace the face around the eye sockets and the cheekbones. Wrinkles,
    // skin and wound edges share the same local texture as the jaw.
    const skull=R.profile([
      [.034,.056,.059,0,0],[.061,.068,.079,0,.006],[.076,.073,.092,0,.011],
      [.09,.076,.096,0,.012],[.103,.082,.098,0,.008],[.123,.095,.104,0,.004],
      [.137,.097,.104,0,.004],[.149,.097,.105,0,.002],[.16,.098,.107,0,0],
      [.173,.099,.111,0,-.001],[.18,.101,.112,0,-.002],[.198,.102,.112,0,-.003],
      [.221,.103,.112,0,-.011],[.247,.094,.108,-.005,-.016],
      [.268,.078,.089,-.004,-.022],[.286,.049,.057,-.002,-.021],[.292,.018,.021,0,-.02]
    ],48,.87);
    const pt=skull.attributes.position;
    for(let i=0;i<pt.count;i++){
      const x=pt.getX(i),y=pt.getY(i),z=pt.getZ(i);
      if(z<=.012)continue;
      const eye=Math.exp(-(((Math.abs(x)-.04)/.033)**2+((y-.152)/.019)**2));
      const cheek=Math.exp(-(((Math.abs(x)-.055)/.026)**2+((y-.093)/.019)**2));
      const brow=Math.exp(-(((Math.abs(x)-.047)/.048)**2+((y-.174-.06*Math.abs(x))/.012)**2));
      pt.setZ(i,z-.023*eye-.016*cheek+.009*brow+.0017*rng());
    }
    skull.computeVertexNormals();
    m.add(skull,'body',skin);
    m.oval('body',0x472d2b,-.002,.067,.101,.054,.025,.019,[0,0,-.06]);
    m.oval('body',0x231918,0,.052,.101,.049,.037,.019);
    for(let j=-4;j<=4;j++){
      if (j===3||j===-2&&!runner)continue;
      const y=.077-rng()*.004;
      m.box('body',0xc0ac8d,.0091*j,y,.119-.00064*j*j,.008,.012+rng()*.008,.007,.002,[0,j*.12,rng()*.33-.16]);
    }
    for(const s of [-1,1]){
      const x=s*.041,y=.151+s*.002,z=.092;
      m.oval('body',0x433d3a,x,y,z-.005,.034,.021,.014,[.05,s*.18,.08*s]);
      m.oval('body',0x201d1f,x,y,z,.027,.014,.012,[.05,s*.18,.05*s]);
      m.oval('body',0x998a67,x,y,z+.007,.015,.008,.009);
      m.oval('light',0xc9581c,x,y,z+.015,.0068,.0069,.003);
      m.oval('body',pitch,x,y,z+.018,.0026,.0031,.001);
      m.oval('light',0xffec9a,x-.002,y+.002,z+.019,.0016,.0016,.001);
      m.oval('body',0x665e52,x,.173,.103,.03,.005,.007,[0,s*.19,s*.045]);
      m.oval('body',skin,s*.095,.126,-.004,.018,.034,.021,[.19,0,-s*.12]);
      m.oval('body',0x775648,s*.106,.125,.003,.008,.022,.013);
      m.oval('body',skin,s*.014,.111,.114,.011,.01,.011);
      m.oval('body',0x393031,s*.011,.107,.123,.007,.003,.004);
      for(let j=0;j<6;j++){
        const x=s*(.021+rng()*.031), y=.126-rng()*.024;
        m.rod('body',0x776658,[x,y,.106-1.5*x*x],[x+s*.016,y-.018,.094-2*x*x],.0017,.0003,5);
      }
      m.tube('body',wound,[[s*.039,.067,.108],[.051*s,.072,.095],[s*.067,.089,.066]],.0038,5,6);
      for(let j=0;j<9;j++){
        const x=.03+rng()*.03,y=rng()*.027+.110;
        m.oval('body',j%2?0x795f4e:0x726550,x*s,y,.107-x*x*1.64,.002,rng()*.005,.003,[0,s*.42,-s*.1],6);
      }
    }
    m.form('body',0x918b77,[[.104,.008,.009,0,.114],[.116,.014,.016,0,.122],[.14,.011,.012,0,.112],[.171,.007,.007,0,.109]],10,.89);
    // Torn hairline, exposed temple and a ragged scarf. Keep the two heads
    // distinct at distance as well as in close-up.
    const hair=0x302b28;
    m.oval('body',hair,-.005,.236,-.043,.104,.071,.118,[.24,0,-.11],16);
    m.oval('body',hair,0,.169,-.077,.103,.103,.064);
    if(runner){
      m.form('body',0x4b3932,[[.182,.111,.121,0,-.014],[.239,.112,.121,0,-.016],[.282,.091,.102,0,-.017],[.309,.041,.065,.008,-.032],[.312,.012,.013,.013,-.036]],24);
      m.form('body',0x614737,[[.174,.114,.125,0,-.015],[.182,.117,.127,0,-.014],[.214,.116,.125,0,-.014],[.218,.112,.123,0,-.014]],24);
      for(let i=0;i<50;i++){
        const a=i*R.TAU/50,x=Math.sin(a)*.114,z=Math.cos(a)*.126-.014;
        m.rod('body',0x463834,[x,.178,z],[x,.211,z],.002,.002,5);
      }
    }else{
      for(let j=0;j<96;j++) {
        const ang=rng()*R.TAU, r=Math.sqrt(rng()),x=Math.sin(ang)*r*.094,z=Math.cos(ang)*r*.109-.013;
        const y=.307-.056*r*r;
        m.rod('body',j%4?hair:0x52483d,[x,y-.007,z],[x+.016,y+rng()*.026-.008,z-.032],.012,.002,4);
      }
      for(const s of [-1,1])for(let i=0;i<15;i++){
        const z=rng()*.096-.052;
        m.rod('body',hair,[s*.095,.216,z],[s*.097,.152+rng()*.058,z+.01],.011,.001,4);
      }
    }
    m.finish();
    const jaw=sculpt(bones.jaw);
    jaw.oval('body',0x6b594e,.002,-.053,.029,.051,.027,.038,[0,0,.07]);
    jaw.oval('body',skin,.001,-.059,.038,.044,.019,.03);
    jaw.oval('body',wound,0,-.04,.052,.046,.011,.015);
    for(const s of [-1,1])
      jaw.rod('body',skin,[s*.044,-.053,.018],[s*.068,.009,-.019],.021,.015,9);
    for(let j=-4;j<=4;j++)
      jaw.rod('body',0xb4a083,[j*.009,-.041,.059-j*j*.0005],[j*.009,-.033+rng()*.008,.061-j*j*.0004],.005,.003,6);
    jaw.finish();
  }


  function body(bones,rng,runner) {
    const coat=runner?0x9a6940:0x5e6c60, wet=runner?0x70472f:0x424d46;
    const hip=sculpt(bones.hip);
    hip.form('body',cloth,[[-.124,.192,.119],[-.052,.209,.128],[.086,.187,.128]]);
    hip.finish();
    const m=sculpt(bones.spine);
    m.form('body',coat,[
      [-.16,.235,.15],[-.12,.241,.163],[-.08,.218,.144],[.01,.209,.138,0,-.013],
      [.036,.186,.127],[.058,.199,.142],[.09,.208,.146,-.008],
      [.17,.199,.149],[.242,.225,.161],[.305,.252,.179,0,-.01],
      [.364,.261,.167,0,-.02],[.417,.235,.142,0,-.02],[.47,.153,.114,0,-.012]
    ],20,.8);
    m.oval('body',wet,0,.398,-.111,.231,.15,.129);
    m.form('body',wet,[[.317,.181,.15],[.407,.194,.165,0,-.025],[.477,.161,.143,0,-.01],[.516,.136,.139,0,-.021]],18);
    for(let i=0;i<4;i++)
      m.ring('body',i%2?0x55443f:0x694b42,0,.453+.018*i,.039,.111+.006*i,.024,[1.42,0,.066*i],22,7);
    for(const s of [-1,1]){
      m.rod('body',coat,[s*.084,.349,.139],[s*.168,.49,.037],.048,.033,7);
      for(let i=0;i<3;i++)m.box('body',wet,s*.119,.123+i*.027,.115,.177,.016,.04,.007,[0,s*.39,.2*s]);
    }
    m.form('body',pitch,[[.02,.215,.154],[.073,.207,.153]],16,.78);
    m.box('body',0x918d7d,0,.038,.16,.092,.045,.013,.004);
    m.box('body',pitch,.003,.038,.168,.071,.027,.01);
    for(const s of [-1,1]) {
      m.box('body',wet,s*.13,.263,.139,.123,.125,.038,.012,[-.07,s*.24,s*.04]);
      m.box('body',coat,s*.128,.3,.163,.136,.047,.018,.006,[.18,s*.25,s*.066]);
      m.oval('body',0x989384,s*.126,.294,.174,.007,.007,.004);
      m.box('body',tape,s*.117,.351,.155,.175,.017,.009,0,[0,s*.24,s*.065]);
      m.box('body',0x4d3e34,s*.163,.051,.115,.094,.101,.061,.009,[0,s*.37,s*.21]);
      for(let i=0;i<8;i++){
        const x=rng()*.213*s;
        m.rod('body',i%2?wet:coat,[x,-.127,.11],[x+.012,-.165-rng()*.112,.132],.028,.005,5);
      }
    }
    m.tube('body',pitch,[[0,-.145,.158],[.006,.089,.142],[-.006,.311,.181],[.025,.45,.152]],.015,6,10);
    m.tube('body',0x91887b,[[0,-.145,.172],[.006,.089,.157],[-.006,.311,.195],[.025,.45,.166]],.004,5,10);
    m.tube('body',boot,[[.156,.439,.089],[.081,.293,.195],[-.051,.17,.176],[-.167,.048,.14]],.019,6,10);
    // Mineral crust clings to the shoulder seam, seams split near the cuff.
    for(let j=0;j<6;j++){
      const x=-.225+rng()*.136, z=-.134+rng()*.208;
      splinter(m,x,.413,z,.014+rng()*.016,-.018-rng()*.03,.01+rng()*.067,-rng()*.046);
    }
    for(let j=0;j<33;j++){
      const x=(rng()-.5)*.31;
      m.oval('body',j%4?wet:wound,x,.16+rng()*.24,.148-.58*x*x,.004+rng()*.012,rng()*.022,.013,[0,x,.44],6);
    }
    m.finish();

    for (const s of [-1,1]) {
      const arm=sculpt(bones['arm'+s]);
      arm.form('body',coat,[[-.339,.066,.074],[-.302,.079,.077],[-.274,.087,.085],
        [-.241,.077,.073],[-.204,.087,.09],[-.078,.093,.104],[-.012,.1,.099],[.036,.08,.076],[.058,.04,.045]],14);
      arm.rod('body',wet,[0,-.174,0],[0,-.12,0],.106,.107);
      arm.rod('body',tape,[0,-.146,0],[0,-.127,0],.107,.108);
      arm.finish();
      const fore=sculpt(bones['elbow'+s]);
      fore.form('body',sick,[[-.318,.043,.038],[-.251,.04,.042],[-.16,.058,.053],[-.067,.069,.061],[.03,.055,.059]],12);
      const hem=s<0?-.25:-.122;
      fore.form('body',wet,[[hem,.067,.068],[hem+.028,.078,.072],[-.074,.075,.078],[-.055,.083,.082],[-.026,.077,.069],[.026,.069,.068]],12);
      for(let j=0;j<9;j++) {
        const a=j*R.TAU/9,x=Math.sin(a)*.063,z=Math.cos(a)*.063;
        fore.rod('body',coat,[x,hem+.02,z],[x,hem-rng()*.073,z],.02,.003,4);
        if (j%2) fore.rod('body',bruise,[x*.82,-.14,z*.82],[x*.61,-.291,z*.61],.006,.003,4);
      }
      fore.finish();
      const hand=sculpt(bones['hand'+s]);
      hand.form('body',sick,[[-.113,.035,.023],[-.087,.052,.029],[-.046,.043,.032],[0,.036,.037],[.019,.034,.031]],12,.7);
      for (let j=0;j<5;j++) {
        const x=(j-1.55)*s*.022, thumb=j===4, l=thumb?.04:.042+.015*Math.sin(j);
        const a=[x,thumb?-.06:-.093,0], b=[x*1.31, a[1]-l,.019], c=[b[0]-.005*s,b[1]-.026,.046];
        hand.rod('body',pale,a,b,.013,.010,7);
        hand.rod('body',bruise,b,c,.011,.008,6);
        hand.rod('body',pitch,c,[c[0],c[1]-.006,.069],.009,.002,5);
      }
      hand.finish();
      const leg=sculpt(bones['thigh'+s]);
      leg.form('body',cloth,[[-.432,.083,.087],[-.384,.086,.091],[-.36,.089,.101],[-.321,.085,.095],[-.186,.107,.105],[-.107,.108,.123],[.025,.101,.115]],14);
      leg.box('body',pitch,s*.084,-.221,0,.052,.145,.151,.019);
      leg.box('body',cloth,s*.107,-.177,.002,.025,.055,.155,.008);
      leg.finish();
      const shin=sculpt(bones['knee'+s]);
      shin.form('body',cloth,[[-.322,.067,.076],[-.284,.079,.082],[-.245,.068,.073],[-.181,.08,.087,0,-.012],
        [-.094,.078,.09,0,-.015],[-.055,.08,.082],[.004,.081,.093],[.033,.073,.074]],14);
      shin.oval('body',pitch,0,-.017,.071,.069,.079,.032);
      shin.rod('body',boot,[0,-.413,0],[0,-.236,0],.072,.082);
      shin.rod('body',pitch,[0,-.24,0],[0,-.217,0],.084,.086);
      for(let j=0;j<5;j++)shin.rod('body',0x837464,[-.042,-.374+j*.03,.065],[.042,-.35+j*.03,.065],.006,.006,5);
      shin.finish();
      const foot=sculpt(bones['foot'+s]);
      foot.box('body',pitch,0,-.067,.047,.154,.04,.297,.018);
      foot.form('body',boot,[[-.058,.078,.146,0,.045],[-.023,.076,.142,0,.045],[.019,.073,.118,0,.03],[.066,.068,.071]],12,.65);
      foot.oval('body',pitch,0,-.026,.133,.078,.048,.067);
      foot.finish();
    }
  }

  function createSkin(runner) {
    const root=new T.Group(), {bones,joints}=rig(root), rng=R.random(runner?23:71);
    face(bones,rng,runner);
    body(bones,rng,runner);
    const geo=bindMesh(joints);
    // Stable bind-space grain keeps grime attached when the mesh bends.
    const {position,uv}=geo.attributes;
    for(let i=0;i<position.count;i++){
      const x=position.getX(i),y=position.getY(i),z=position.getZ(i);
      uv.setXY(i,(x+z*.78)*2.71,(y+z*.49)*2.71);
    }
    const texture=R.canvasMap(512,512,(g,w,h)=>{
      const data=g.createImageData(w,h);
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const k=(x+y*w)*4;
        const a=Math.sin(x*.083+y*.028)*Math.cos(y*.097+Math.sin(.071*x));
        const v=208+42*rng()+a*21+Math.cos(x*2.81+y*1.47)*8;
        data.data[k]=data.data[k+1]=data.data[k+2]=v;data.data[k+3]=255;
      }
      g.putImageData(data,0,0);
      for(let j=0;j<470;j++) {
        const x=rng()*w,y=rng()*h,r=3+rng()**3*64;
        for(let i=0;i<70;i++){
          const angle=rng()*R.TAU,dist=r*rng()**2;
          g.fillStyle=i%7?'#37271d49':'#af724250';
          g.fillRect(x+Math.cos(angle)*dist,y+Math.sin(angle)*dist,1+rng()*3,1+rng()*6);
        }
      }
    });
    texture.wrapS=texture.wrapT=T.RepeatWrapping;
    return function create(parent) {
      const root=R.group(parent), {bones,joints}=rig(root);
      const material=new T.MeshStandardMaterial({vertexColors:true,map:texture,bumpMap:texture,bumpScale:.00042,roughness:.81});
      const mesh=new T.SkinnedMesh(geo,material);
      root.add(mesh);
      mesh.bind(new T.Skeleton(joints));
      mesh.boundingSphere=geo.boundingSphere;
      return { root,bones,material };
    };
  }
  R.createSkin=createSkin;
})(window.Rime,window.RimeGPU?window.RimeGPU.THREE:THREE);
