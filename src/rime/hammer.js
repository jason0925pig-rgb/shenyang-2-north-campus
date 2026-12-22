(function(R,T) {
  'use strict';
  // Procedural end grain, hammer scale and abrasion. No downloaded textures.
  function finish(kind) {
    const metal=kind==='steel', rng=R.random(metal?137:932);
    const map=R.canvasMap(512,512,(g,w,h)=>{
      const img=g.createImageData(w,h);
      for(let j=0;j<h;j++) for(let i=0;i<w;i++) {
        const x=i/w,y=j/h,k=(j*w+i)*4;
        let a=x*100+Math.sin(y*7+x*16)*.77+Math.sin(y*3+x*40)*.29;
        let mottled=Math.sin(65*x+Math.sin(33*y))*Math.sin(47*y+Math.sin(13*x))*.4+
          Math.cos(8*x+1.3)*Math.sin(17*y-3)*.5+Math.cos(x*11+y*14)*.3;
        const v=metal? 122+43*mottled+65*(rng()-.5) :
          172+21*Math.sin(a)+9*Math.cos(a*4)+22*Math.sin(x*12+y*3)+rng()*25;
        img.data[k]=v;
        img.data[k+1]=metal?v+2:v*.63;
        img.data[k+2]=metal?v+5:v*.345;
        img.data[k+3]=255;
      }
      g.putImageData(img,0,0);
      for(let i=0;i<(metal?3000:1700);i++) {
        const x=rng()*w,y=rng()*h,len=rng()**3*(metal?38:340);
        g.strokeStyle=rng()>.62?'rgba(245,223,198,.32)':metal?'rgba(68,32,15,.44)':'rgba(59,30,14,.33)';
        g.lineWidth=.33+rng()*.91;
        g.beginPath();g.moveTo(x,y);
        if(metal)g.lineTo(x+len,y+len*(rng()*2-1));
        else g.quadraticCurveTo(x+rng()*4-2,y+len*.45,x+rng()*7-3,y+len);
        g.stroke();
      }
      if(metal) for(let j=0;j<96;j++){
        const x=rng()*w,y=rng()*h,r=rng()*22;
        for(let i=0;i<85;i++){
          g.fillStyle=rng()<.4?'#2f1b10a9':'#86452380';
          g.fillRect(x+(rng()-.5)*r,y+(rng()-.5)*r,rng()*2,rng()*2);
        }
      }
    });
    map.wrapS=map.wrapT=T.RepeatWrapping;
    return new T.MeshStandardMaterial({vertexColors:true,map,bumpMap:map,bumpScale:metal?.0013:.0006,
      roughness:metal?.51:.72,metalness:metal?.44:.02});
  }

  function hammer(root,mats) {
    mats.steel=finish('steel');
    mats.wood=finish('wood');
    const m=new R.Model(root,mats);
    m.form('wood',0xffffff,[
      [-.696,.023,.019],[-.689,.027,.023],[-.658,.026,.022],[-.55,.021,.019],
      [-.365,.023,.019],[-.23,.024,.018],[-.155,.025,.018],[-.09,.029,.021],
      [-.077,.032,.023],[-.042,.033,.024],[.063,.032,.023]
    ],32);
    // Rolled octagonal forging with discoloured cheeks and polished faces.
    const rows=[[-.158,.052,.046],[-.154,.058,.052],[-.146,.061,.055],[-.118,.061,.055],
      [-.104,.058,.052],[-.043,.061,.054],[-.032,.064,.056],[.032,.064,.056],[.043,.061,.054],
      [.104,.058,.052],[.118,.061,.055],[.146,.061,.055],[.154,.058,.052],[.158,.052,.046]];
    const geo=R.profile(rows,8,.45);
    // Clip the four corners of the forged section.
    geo.rotateZ(Math.PI/2);
    geo.computeVertexNormals();
    const pos=geo.attributes.position;
    for(let i=0;i<pos.count;i++){
      const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
      geo.attributes.uv.setXY(i,(x+z*.53)*2.6+.5,(y-z*.8)*3+.5);
    }
    m.add(geo,'steel',0x999b9d);
    for(const s of [-1,1]) {
      m.rod('steel',0xe7e5dd,[s*.153,0,0],[s*.159,0,0],.056,.052,8);
      m.rod('steel',0xfffdf3,[s*.159,0,0],[s*.16,0,0],.052,.05,8);
      // End faces have their own planar projection.
      m.oval('steel',0x333230,0,s*.065,0,.042,.006,.028);
      m.oval('wood',0xb5a284,0,s*.067,0,.033,.005,.022);
    }
    m.box('steel',0xf5ede0,0,.071,0,.041,.003,.004,.001,[0,.23,0]);
    m.rod('rubber',0x48251c,[0,-.11,0],[0,-.069,0],.03,.034,24);
    for(let j=0;j<4;j++)m.ring('cloth',0x713b28,0,-.078-.009*j,0,.032-j*.001,.003,[Math.PI/2,0,.08]);
    for(let j=0;j<14;j++) {
      const y=-.62+j*.014;
      m.rod('rubber',j%3?0x382b24:0x47362d,[0,y,0],[0,y+.014,0],.024,.0247,24);
      m.ring('cloth',0x201915,0,y,0,.024,.001,[Math.PI/2,0,.175],24,6);
    }
    m.finish();
    const mark=R.canvasMap(384,148,(g,w,h)=>{
      g.strokeStyle='#15110dc0';g.lineWidth=6;g.strokeRect(6,6,w-12,h-12);
      g.textAlign='center';g.fillStyle='#131619da';g.font='bold 68px Georgia';g.fillText('DROP',192,70);
      g.font='bold 43px Georgia';g.fillText('F O R G E D',192,123);
    });
    R.label(root,.065,.025,[-.068,0,.055],[0,0,0],mark);
    return ()=>{};
  }
  const rest=[.301,-.008,-.71,-.94,-1.02,.29];
  R.hammer={
    name:'木柄重锤',build:hammer,grip:[0,-.316,0],support:[-.018,-.147,.005],supportAngle:[.11,-.2,-.12],
    rest,run:[.238,-.156,-.713,-.85,-.63,.81],slide:[.31,-.098,-.704,-.9,-.83,-.17],
    inspect:[[0,...rest],[.19,.158,-.051,-.626,-.58,-.32,.37],
      [.59,-.04,.04,-.47,-.19,.09,.51],[1.12,-.042,.052,-.45,.27,.18,.53],
      [1.82,-.05,.018,-.49,-.34,1.09,.32],[2.14,-.036,.03,-.496,-.51,1.25,.29],
      [2.52,-.035,.04,-.591,-.74,.04,.47],[2.9,...rest]],
    attack:[[0,...rest],[.094,.446,.172,-.533,-.37,-.89,-.39],
      [.181,.206,.101,-.81,-.93,-.73,.43],[.228,-.027,-.028,-.954,-1.08,-.73,.99],
      [.316,-.24,-.208,-.784,-1.26,-.25,1.13],[.438,-.192,-.193,-.73,-1.18,-.4,1.08],
      [.623,.145,-.057,-.711,-.96,-.79,.32],[.75,...rest]],
    contact:.223,reach:2.85,halfAngle:1.02,damage:74,knock:5.9
  };
})(window.Rime,window.RimeGPU?window.RimeGPU.THREE:THREE);
