(function(R,T){
  'use strict';
  const wood=0xac7757, hide=0x3b291f, horn=0x272320, flax=0xc7a87e;
  const up=R.V(0,1,0), forward=R.V(0,0,-1);

  // Laminated limbs. Bend the whole section and move the string nocks with
  // the ends so the silhouette stays continuous throughout a draw.
  function limb(parent,mats,sign){
    const root=R.group(parent);
    root.scale.y=sign;
    const m=new R.Model(root,mats);
    const profile=[
      [.136,.023,.022,0,.012],[.207,.019,.018,0,.004],[.285,.018,.012,0,.018],
      [.36,.017,.009,0,.054],[.426,.016,.008,0,.099],[.502,.014,.007,0,.157],
      [.571,.012,.006,0,.194],[.608,.011,.007,0,.199],[.643,.009,.007,0,.182],
      [.674,.008,.006,0,.146],[.691,.004,.004,0,.142]
    ];
    m.form('wood',0xe7d0a0,profile,12,.42);
    for(const s of [-1,1]) {
      const layer=profile.map(([y,w,h,x,z])=>[y,w*1.008,.0024,x,z+s*h*.88]);
      m.form('rubber',horn,layer,10,.5);
    }
    m.form('rubber',horn,[[.627,.011,.008,0,.193],[.65,.01,.009,0,.178],[.677,.008,.008,0,.146],[.699,.004,.006,0,.14]]);
    for(let j=0;j<7;j++)
      m.box('cloth',j===3?flax:hide,0,.198+j*.005,.005,.045,.0049,.041,.002);
    m.finish();
    const end=R.V(),a=R.V(),b=R.V();
    const pieces=root.children.map(mesh=>({geo:mesh.geometry,rest:mesh.geometry.attributes.position.array.slice()}));
    return charge=>{
      const angle=-charge*.31;
      const c=Math.cos(angle),s=Math.sin(angle);
      const warp=(x,y,z)=>{
        const k=R.smooth((y-.18)/.49);
        const dy=y-.16;
        return a.set(x,y+(dy*(c-1)+z*s)*k,z+(z*(c-1)-dy*s)*k);
      };
      for(const {geo,rest} of pieces) {
        const pos=geo.attributes.position;
        for(let j=0;j<pos.count;j++){
          const k=j*3;
          b.copy(warp(rest[k],rest[k+1],rest[k+2]));
          pos.setXYZ(j,b.x,b.y,b.z);
        }
        pos.needsUpdate=true;
        geo.computeVertexNormals();
      }
      end.copy(warp(0,.666,.163));
      end.y*=sign;
      return end;
    };
  }

  function recurve(root,mats){
    const m=new R.Model(root,mats);
    m.form('wood',0xf5d2b8,[
      [-.218,.019,.017,0,.004],[-.143,.025,.024,0,.012],[-.104,.028,.033,0,.013],
      [-.079,.023,.026,0,.009],[-.014,.019,.021,0,.002],[.023,.02,.028,0,.003],
      [.043,.032,.034,0,.003],[.052,.034,.035,0,.004],[.054,.019,.034,-.014,.004],
      [.117,.018,.03,-.014,.009],[.14,.024,.028,-.005,.011],[.176,.024,.023,0,.009],[.218,.019,.017,0,.004]
    ],20,.65);
    for(let j=0;j<13;j++){
      const y=-.092+j*.009,r=.024+Math.abs(y+.021)*.061;
      m.rod('rubber',j%2?0x533628:0x483024,[0,y,.004],[0,y+.009,.004],r,r*.98,18);
    }
    for(const s of [-1,1]){
      m.rod('alloy',0xbf9251,[0,s*.163,.025],[0,s*.163,.036],.01,.012,18);
      m.box('rubber',0x221c1b,0,s*.163,.036,.017,.002,.002,0,[0,0,s*.58]);
      m.box('rubber',horn,0,s*.139,.015,.046,.014,.058,.004);
      m.box('coat',flax,0,s*.139,.016,.048,.004,.058,.001);
    }
    m.finish();
    const bend=[limb(root,mats,-1),limb(root,mats,1)];
    const strings=bend.map(()=>new T.Mesh(new T.CylinderGeometry(.00155,.00155,1,7),new T.MeshStandardMaterial({color:0x68533c})));
    root.add(...strings);
    const arrow=R.group(root);
    const shaft=new R.Model(arrow,mats);
    shaft.rod('wood',0xe4c695,[0,0,0],[0,0,-.698],.0058,.0053,12);
    shaft.rod('alloy',0xb6bdc0,[0,0,-.683],[0,0,-.709],.0068,.0075);
    shaft.rod('alloy',0x616366,[0,0,-.709],[0,0,-.753],.011,.0002,4);
    for(const z of [-.035,-.145,-.667])shaft.rod('cloth',flax,[0,0,z],[0,0,z-.013],.0066,.0066);
    for(let i=0;i<3;i++){
      const angle=i*R.TAU/3;
      const points=[[.004,-.04],[.024,-.055],[.021,-.092],[.005,-.145]];
      const feather=new T.ExtrudeGeometry(new T.Shape(points.map(([x,z])=>new T.Vector2(x,-z))),{depth:.001,bevelEnabled:false});
      feather.rotateX(-Math.PI/2);feather.rotateZ(angle);
      shaft.add(feather,'cloth',i?0xe4dbb8:0x983b29);
      for(let j=0;j<12;j++){
        const x=.022-Math.max(0,j-5)*.0025,z=-.055-j*.006;
        shaft.rod('cloth',i?0x907352:0xe1ce9b,[.006*Math.cos(angle),.006*Math.sin(angle),z-.011],
          [x*Math.cos(angle),x*Math.sin(angle),z],.0008,.0004,4);
      }
    }
    shaft.finish();
    const anchor=R.V(),rest=R.V(.021,.061,0),delta=R.V();
    let previous=-1;
    const tips=[];
    return (time,flash,inspect,charge,reload)=>{
      const pull=charge-.066*flash*Math.cos(68*time);
      anchor.set(.021,.062,.197+pull*.317);
      if(previous!==pull) {
        for(let i=0;i<2;i++)tips[i]=bend[i](pull);
        previous=pull;
      }
      for(const [i,string] of strings.entries()){
        delta.subVectors(tips[i],anchor);
        string.scale.y=delta.length();
        string.quaternion.setFromUnitVectors(up,delta.normalize());
        string.position.lerpVectors(tips[i],anchor,.5);
      }
      arrow.visible=reload<.22;
      arrow.position.copy(anchor);
      arrow.position.y-=R.smooth(reload/.22)*.14;
      arrow.quaternion.setFromUnitVectors(forward,delta.subVectors(rest,arrow.position).normalize());
      return anchor;
    };
  }
  const rest=[-.17,-.222,-.665,.08,.68,.24];
  R.bow={
    name:'反曲弓',build:recurve,charged:true,rest,drawTime:.88,recovery:.55,reach:42,
    muzzle:[.021,.062,-.556],muzzleDraw:.317,muzzleDir:[0,0,-1],
    draw:[-.085,-.133,-.821,.043,.304,.18],sight:[-.081,-.149,-.861,.023,.042,.087],
    grip:[0,-.034,.002],run:[-.186,-.246,-.592,-.59,.81,.95],slide:[-.213,-.161,-.68,-.43,.6,.72],
    inspect:[[0,...rest],[.16,-.103,-.204,-.644,-.25,.4,.59],
      [.67,-.039,.021,-1.081,-.18,.04,1.34],[1.13,-.016,.016,-1.043,-.24,-.1,1.47],
      [1.76,-.026,.036,-.669,.31,-.27,1.14],[2.18,-.06,-.025,-.68,.46,-.44,.93],[2.62,...rest]]
  };
})(window.Rime,window.RimeGPU?window.RimeGPU.THREE:THREE);
