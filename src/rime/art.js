// Model tools shared by the articulated equipment, creatures and set pieces.
// Bake rigid details into indexed buffers grouped by material, keeping a
// separate pivot only for parts that need to move relative to each other.
(function (R, T) {
  'use strict';
  const PI = Math.PI, TAU = 2 * PI, V = (x,y,z) => new T.Vector3(x,y,z);
  const axis = V(0,1,0), zero = [0,0,0], one = [1,1,1];
  const geometries = new Map();
  function cached(key, create) {
    if (!geometries.has(key)) geometries.set(key, create());
    return geometries.get(key);
  }
  function canvasMap(w, h, draw, color = true) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    draw(c.getContext('2d'), w, h);
    const map = new T.CanvasTexture(c);
    map.anisotropy = 4;
    if (color) map.colorSpace = T.SRGBColorSpace;
    return map;
  }
  function label(parent, w, h, pos, rotation, map, color = 0xffffff) {
    const m = new T.MeshBasicMaterial({ map, color, transparent:true, depthWrite:false });
    const o = new T.Mesh(new T.PlaneGeometry(w,h),m);
    o.position.set(...pos);
    o.rotation.set(...rotation,'YXZ');
    parent.add(o);
    return o;
  }
  function group(parent, x=0, y=0, z=0) {
    const g = new T.Group();
    parent.add(g);
    g.position.set(x,y,z);
    return g;
  }
  function rounded(w,h,d,r,segments) {
    r = Math.min(w*.4999, h*.4999, d*.4999, r);
    const n = 2*segments+1;
    const g = new T.BoxGeometry(1,1,1,n,n,n);
    const { position, normal } = g.attributes;
    const q = V(), p = V(), b = V(w/2-r, h/2-r, d/2-r);
    for (let i=0; i<position.count; i++) {
      p.fromBufferAttribute(position,i);
      q.set(Math.sign(p.x)*b.x, Math.sign(p.y)*b.y, Math.sign(p.z)*b.z);
      p.set(p.x-Math.sign(p.x)*.5/n, p.y-Math.sign(p.y)*.5/n, p.z-Math.sign(p.z)*.5/n).normalize();
      q.addScaledVector(p,r);
      position.setXYZ(i,q.x,q.y,q.z);
      normal.setXYZ(i,p.x,p.y,p.z);
    }
    return g;
  }

  // Each profile row describes height, two radii, then optional centre offsets
  // and a local twist. Useful for bent sleeves, boots and tapered castings.
  function profile(rows, sides = 16, exponent = 1) {
    const xyz=[], uv=[], index=[];
    const power = x => Math.sign(x)*Math.pow(Math.abs(x),exponent);
    for (const [j,[y,rx,rz,x=0,z=0,twist=0]] of rows.entries()) {
      const c = Math.cos(twist), s = Math.sin(twist);
      for (let i=0; i<=sides; i++) {
        const a=TAU*i/sides, u=power(Math.cos(a))*rx, v=power(Math.sin(a))*rz;
        xyz.push(x+u*c+v*s,y,z-u*s+v*c);
        uv.push(i/sides,j/(rows.length-1));
        if (j && i) {
          const k=xyz.length/3-1, b=k-sides-1;
          index.push(b-1,k-1,k, b-1,k,b);
        }
      }
    }
    const last=(rows.length-1)*(sides+1);
    for (let i=1; i<sides-1; i++) index.push(0,i,i+1,last,last+i+1,last+i);
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
    geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    geo.setIndex(index);
    geo.computeVertexNormals();
    return geo;
  }

  class Model {
    constructor(parent, materials) {
      this.parent = parent;
      this.materials = materials;
      this.batches = new Map();
      this.tmp = new T.Object3D();
      this.matrix = new T.Matrix3();
      this.point = V();
      this.color = new T.Color();
    }
    add(geo, surface, color, pos=zero, scale=one, rot=zero) {
      const material = this.materials[surface] || surface;
      if (!this.batches.has(material)) this.batches.set(material, { p:[], n:[], c:[], uv:[], idx:[] });
      const b = this.batches.get(material), base=b.p.length/3;
      const o=this.tmp, v=this.point, col=this.color.set(color);
      o.position.set(...pos);
      o.scale.set(...scale);
      if (rot.isQuaternion) o.quaternion.copy(rot);
      else o.rotation.set(...rot,'YXZ');
      o.updateMatrix();
      this.matrix.getNormalMatrix(o.matrix);
      const { position, normal, uv }=geo.attributes;
      for (let i=0;i<position.count;i++) {
        v.fromBufferAttribute(position,i).applyMatrix4(o.matrix);
        b.p.push(v.x,v.y,v.z);
        v.fromBufferAttribute(normal,i).applyMatrix3(this.matrix).normalize();
        b.n.push(v.x,v.y,v.z);
        b.c.push(col.r,col.g,col.b);
        b.uv.push(uv ? uv.getX(i) : 0,uv ? uv.getY(i) : 0);
        if (!geo.index) b.idx.push(base+i);
      }
      if (geo.index) for (const i of geo.index.array) b.idx.push(base+i);
      return this;
    }
    box(s,c,x,y,z,w,h,d,r=0,rot=zero,segments=1) {
      if (!r) return this.add(cached('cube',()=>new T.BoxGeometry()),s,c,[x,y,z],[w,h,d],rot);
      const geo = cached([w,h,d,r,segments].join(','),()=>rounded(w,h,d,r,segments));
      return this.add(geo,s,c,[x,y,z],one,rot);
    }
    oval(s,c,x,y,z,rx,ry,rz,rot=zero,n=12) {
      const geo=cached('sphere'+n,()=>new T.SphereGeometry(1,n,Math.max(5,n*.65|0)));
      return this.add(geo,s,c,[x,y,z],[rx,ry,rz],rot);
    }
    rod(s,c,a,b,r,end=r,n=12) {
      const p=V(...a), d=V(...b).sub(p), len=d.length();
      const rot=new T.Quaternion().setFromUnitVectors(axis,d.normalize());
      const geo=cached('bar'+n+':'+(end/r),()=>new T.CylinderGeometry(end/r,1,1,n));
      return this.add(geo,s,c,p.lerp(V(...b),.5).toArray(),[r,len,r],rot);
    }
    tube(s,c,points,r,n=10,steps=18) {
      const curve=new T.CatmullRomCurve3(points.map(p=>V(...p)));
      return this.add(new T.TubeGeometry(curve,steps,r,n),s,c);
    }
    ring(s,c,x,y,z,r,tube,rot=zero,n=36,sides=8,arc=TAU) {
      const geo=cached('ring'+[tube/r,n,sides,arc].join(),()=>new T.TorusGeometry(1,tube/r,sides,n,arc));
      return this.add(geo,s,c,[x,y,z],[r,r,r],rot);
    }
    form(s,c,rows,n=16,power=.86,rot=zero,pos=zero) {
      return this.add(profile(rows,n,power),s,c,pos,one,rot);
    }
    plate(s,c,points,z,d,bevel=.002) {
      const shape=new T.Shape(points.map(p=>new T.Vector2(...p)));
      const geo=new T.ExtrudeGeometry(shape,{ depth:d, bevelEnabled:!!bevel,
        bevelSegments:2, bevelThickness:bevel, bevelSize:bevel, curveSegments:2 });
      return this.add(geo,s,c,[0,0,z]);
    }
    finish(shadows=false) {
      for (const [mat,b] of this.batches) {
        const g = new T.BufferGeometry();
        for (const [name,arr] of [['position',b.p],['normal',b.n],['color',b.c],['uv',b.uv]])
          g.setAttribute(name,new T.Float32BufferAttribute(arr,name==='uv'?2:3));
        g.setIndex(b.idx);
        g.computeBoundingSphere();
        const m = new T.Mesh(g,mat);
        m.castShadow = m.receiveShadow = shadows && !mat.isMeshBasicMaterial;
        this.parent.add(m);
      }
      this.batches.clear();
      return this.parent;
    }
  }

  function surfaceMap(type) {
    const rng=R.random(5047);
    const map=canvasMap(256,256,(g,w,h)=>{
      const pixels=g.createImageData(w,h);
      for (let j=0;j<h;j++) {
        const grain=rng();
        for (let i=0;i<w;i++) {
          let v=236+rng()*18;
          if (type==='alloy') v -= grain*14;
          if (type==='canvas') v -= ((i+j)%4===1 ? 47 : 0)+((i-j)%3===0 ? 28 : 0)+rng()*21;
          if (type==='skin') v -= 18*Math.sin(i*6/w+j*.07)*Math.cos(j*.033) + rng()*22;
          const k=(j*w+i)*4;
          pixels.data[k]=pixels.data[k+1]=pixels.data[k+2]=v;
          pixels.data[k+3]=255;
        }
      }
      g.putImageData(pixels,0,0);
      if (type==='alloy') for (let j=0;j<114;j++) {
        const x=rng()*w, y=rng()*h;
        g.strokeStyle=rng()>.3?'#23364452':'#ffffffb8';
        g.lineWidth=.28+rng()*.8;
        g.beginPath();g.moveTo(x,y);g.lineTo(x+rng()*29,y+rng()*7-2);g.stroke();
      }
    });
    map.wrapS = map.wrapT = T.RepeatWrapping;
    return map;
  }
  function surfaces() {
    const paint=surfaceMap('alloy'), cloth=surfaceMap('canvas');
    const standard = (map,roughness,metalness) => new T.MeshStandardMaterial({
      vertexColors:true, map, roughness, metalness
    });
    return {
      coat:standard(paint,.46,.24), alloy:standard(paint,.29,.76),
      rubber:standard(cloth,.79,.07), cloth:standard(cloth,.94,0),
      skin:standard(surfaceMap('skin'),.7,.06),
      light:new T.MeshBasicMaterial({ vertexColors:true })
    };
  }
  Object.assign(R, { V, TAU, profile, canvasMap, label, group, Model, surfaces, surfaceMap });
})(window.Rime, window.RimeGPU?window.RimeGPU.THREE:THREE);
