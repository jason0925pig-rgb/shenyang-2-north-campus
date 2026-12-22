(function (R,T) {
  'use strict';
  R.indoors = (x,z) => (x>110 && x<125 && z>4 && z<42) || (x>17 && x<45 && z< -148 && z> -161);

  function contactMap() {
    return R.canvasMap(128,128,g=>{
      const gradient=g.createRadialGradient(64,64,1,64,64,64);
      gradient.addColorStop(0,'#140f20c0');
      gradient.addColorStop(.56,'#1413267b');
      gradient.addColorStop(1,'#19172400');
      g.fillStyle=gradient;
      g.fillRect(0,0,128,128);
    });
  }

  // The spawn plaza is identical to the tour. No introductory obstacles.
  function buildLevel(scene, space, campus) {
    for (const s of campus.solids) {
      const [x0,z0,x1,z1] = s;
      const top = s.top ?? s[4] ?? 8, bottom = s.bottom ?? s[5] ?? 0;
      const box = space.add((x0+x1)/2,(z0+z1)/2,x1-x0,z1-z0,top,bottom);
      if (box && s.kind) box.kind = s.kind;
    }
    for (const x of [-228,311]) space.add(x,-69,1.34,578);
    for (const z of [-354,216]) space.add(41,z,550,1.34);
    for (let x=-228;x<311;x+=1) {
      if (x>=48 && x<52) continue;
      space.add(x+.5,-287-campus.riverBank(x+.5,0),1.01,41.92);
    }
    space.floor = (x,z) => x>=48 && x<=52 ? .47*R.clamp(Math.min(-264.38-z,z+309.6)/1.65) : 0;
  }
  Object.assign(R,{buildLevel,contactMap});
})(window.Rime,window.RimeGPU?window.RimeGPU.THREE:THREE);
