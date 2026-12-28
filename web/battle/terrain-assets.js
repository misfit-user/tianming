/* Original, editable tactical prop models. Smooth painterly foliage normals, tiered Chinese conifers,
 * layered broadleaf/willow canopies, arched-roof timber buildings, and three explicit descending LODs. */
(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.TMBattleAssets=api;})(typeof window==='object'?window:globalThis,function(){
  'use strict';
  const cache=new Map(),materials={wood:0,wall:1,roof:2,leaf:3,stone:4,snow:5};
  function generate(kind,lod,variant){
    lod=Math.max(0,Math.min(2,lod|0));variant=variant|0;const key=kind+':'+lod+':'+variant;if(cache.has(key))return cache.get(key);
    const out=[],min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];let material=0;
    function norm3(v){const l=Math.hypot(v[0],v[1],v[2])||1;return[v[0]/l,v[1]/l,v[2]/l];}
    function pushVert(p,n,color,uv){
      for(let j=0;j<3;j++){min[j]=Math.min(min[j],p[j]);max[j]=Math.max(max[j],p[j]);}
      out.push(p[0],p[1],p[2],n[0],n[1],n[2],color[0],color[1],color[2],uv[0],uv[1],material);
    }
    function tri(a,b,c,color,uv){
      const u=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],v=[c[0]-a[0],c[1]-a[1],c[2]-a[2]];
      let nx=u[1]*v[2]-u[2]*v[1],ny=u[2]*v[0]-u[0]*v[2],nz=u[0]*v[1]-u[1]*v[0],l=Math.hypot(nx,ny,nz);
      if(l<1e-9)return;
      const n=[nx/l,ny/l,nz/l];
      const pts=[a,b,c];
      for(let i=0;i<3;i++)pushVert(pts[i],n,color,uv?uv[i]:[pts[i][0],pts[i][2]]);
    }
    function smoothTri(a,b,c,na,nb,nc,ca,cb,cc,uv){
      const u=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],v=[c[0]-a[0],c[1]-a[1],c[2]-a[2]];
      const area=Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]);
      if(area<1e-9)return;
      pushVert(a,na,ca,uv?uv[0]:[a[0],a[2]]);
      pushVert(b,nb,cb,uv?uv[1]:[b[0],b[2]]);
      pushVert(c,nc,cc,uv?uv[2]:[c[0],c[2]]);
    }
    function box(x,y,z,hx,hy,hz,c){const p=[];for(const zz of [z,z+hz])for(const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,1]])p.push([x+a*hx,y+b*hy,zz]);for(const [a,b,c1,d] of [[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]]){tri(p[a],p[b],p[c1],c);tri(p[a],p[c1],p[d],c);}}
    function branch(a,b,r1,r2,c,sides){
      const dz=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],len=Math.hypot(...dz)||1,axis=dz.map(v=>v/len);
      let u=Math.abs(axis[2])>.9?[1,0,0]:[-axis[1],axis[0],0];u=norm3(u);
      const v=[axis[1]*u[2]-axis[2]*u[1],axis[2]*u[0]-axis[0]*u[2],axis[0]*u[1]-axis[1]*u[0]],p=[],q=[],ns=[];
      for(let i=0;i<sides;i++){
        const t=i/sides*Math.PI*2,off=[u[0]*Math.cos(t)+v[0]*Math.sin(t),u[1]*Math.cos(t)+v[1]*Math.sin(t),u[2]*Math.cos(t)+v[2]*Math.sin(t)];
        ns.push(norm3(off));
        p.push([a[0]+off[0]*r1,a[1]+off[1]*r1,a[2]+off[2]*r1]);
        q.push([b[0]+off[0]*r2,b[1]+off[1]*r2,b[2]+off[2]*r2]);
      }
      const cBot=c.map(x=>x*.84);
      for(let i=0;i<sides;i++){
        const j=(i+1)%sides;
        smoothTri(p[i],p[j],q[j],ns[i],ns[j],ns[j],cBot,cBot,c);
        smoothTri(p[i],q[j],q[i],ns[i],ns[j],ns[i],cBot,c,c);
      }
    }
    // Ruffled organic foliage bough cluster (perturbed silhouette + irregular leaf-bunch normals, zero smooth clay balls!)
    function foliageDome(cx,cy,cz,rx,ry,rz,cTop,cBot,segments,rings,seedOff){
      const p=[],nrm=[],col=[];
      for(let j=0;j<=rings;j++){
        const v=j/rings,theta=v*Math.PI;
        const st=Math.sin(theta),ct=Math.cos(theta);
        for(let i=0;i<=segments;i++){
          const a=i/segments*Math.PI*2;
          const ruffle=1+0.19*Math.sin(a*3+seedOff+j*1.6)+0.12*Math.cos(a*5-seedOff*1.7+j*2.1)+0.07*Math.sin(a*7+seedOff*0.9);
          const droop=ct<0?1.14:0.95;
          const px=cx+st*Math.cos(a)*rx*ruffle*droop;
          const py=cy+st*Math.sin(a)*ry*ruffle*droop;
          const pz=cz+ct*rz*(ct<0?0.74:1.06)+(ruffle-1)*rz*0.24;
          p.push([px,py,pz]);
          const nx=st*Math.cos(a)+0.22*Math.cos(a*4+seedOff);
          const ny=st*Math.sin(a)+0.22*Math.sin(a*4-seedOff);
          nrm.push(norm3([nx,ny,ct*0.78+0.34]));
          const mixT=Math.max(0,Math.min(1,0.48+ct*0.52+0.12*Math.sin(a*3+seedOff)));
          col.push([cBot[0]+(cTop[0]-cBot[0])*mixT,cBot[1]+(cTop[1]-cBot[1])*mixT,cBot[2]+(cTop[2]-cBot[2])*mixT]);
        }
      }
      for(let j=0;j<rings;j++)for(let i=0;i<segments;i++){
        const a=j*(segments+1)+i,b=a+1,c1=a+segments+1,d=c1+1;
        smoothTri(p[a],p[c1],p[b],nrm[a],nrm[c1],nrm[b],col[a],col[c1],col[b]);
        smoothTri(p[b],p[c1],p[d],nrm[b],nrm[c1],nrm[d],col[b],col[c1],col[d]);
      }
    }
    // Flat-faceted fractured craggy boulder (crisp sunlit stone planes & angular crevices)
    function cragRock(cx,cy,cz,rx,ry,rz,cLit,cDark,segments,rings,seedOff){
      const p=[];
      for(let j=0;j<=rings;j++){
        const theta=j/rings*Math.PI,st=Math.sin(theta),ct=Math.cos(theta);
        for(let i=0;i<=segments;i++){
          const a=i/segments*Math.PI*2;
          const jag=0.82+0.24*Math.abs(Math.sin(a*2.5+seedOff+j*1.4))+0.14*Math.cos(a*4.0-seedOff*1.9);
          const flatBot=ct<0?0.52:1.0;
          p.push([cx+st*Math.cos(a)*rx*jag,cy+st*Math.sin(a)*ry*jag,cz+ct*rz*flatBot*jag]);
        }
      }
      for(let j=0;j<rings;j++)for(let i=0;i<segments;i++){
        const a=j*(segments+1)+i,b=a+1,c1=a+segments+1,d=c1+1;
        const t=Math.max(0,Math.min(1,1-(j+0.5)/rings));
        const col=[cDark[0]+(cLit[0]-cDark[0])*t,cDark[1]+(cLit[1]-cDark[1])*t,cDark[2]+(cLit[2]-cDark[2])*t];
        tri(p[a],p[c1],p[b],col);
        tri(p[b],p[c1],p[d],col);
      }
    }
    // Jagged star-frond drooping conifer bough whorl (real alternating protruding boughs & deep shadowed notches, zero smooth ice-cream cones!)
    function pineTier(cx,cy,zBase,zTop,rBase,rTop,cTop,cBot,sides,seedOff,droop){
      const midZ=zBase+(zTop-zBase)*0.48,midR=rBase*0.60+rTop*0.40;
      const ring0=[],ring1=[],ring2=[],n0=[],n1=[],n2=[],col0=[],col1=[];
      for(let i=0;i<=sides;i++){
        const idx=i%sides;
        const a=idx/sides*Math.PI*2+seedOff;
        const isTip=(idx%2===0);
        const jitter=0.92+0.16*Math.sin(idx*2.7+seedOff*3.1);
        const frondR=isTip?(1.20*jitter):(0.64*jitter);
        const frondMid=isTip?(1.08*jitter):(0.76*jitter);
        const ca=Math.cos(a),sa=Math.sin(a);
        const zDip=isTip?(-droop*1.65):(droop*0.42);
        ring0.push([cx+ca*rBase*frondR,cy+sa*rBase*frondR,zBase+zDip]);
        ring1.push([cx+ca*midR*frondMid,cy+sa*midR*frondMid,midZ+(isTip?-droop*0.35:droop*0.18)]);
        ring2.push([cx+ca*rTop,cy+sa*rTop,zTop]);
        n0.push(norm3([ca*0.84,sa*0.84,isTip?0.48:0.22]));
        n1.push(norm3([ca*0.62,sa*0.62,isTip?0.76:0.46]));
        n2.push(norm3([ca*0.32,sa*0.32,0.94]));
        const shadeK=isTip?1.0:0.72;
        col0.push([cBot[0]*shadeK,cBot[1]*shadeK,cBot[2]*shadeK]);
        col1.push([(cBot[0]*0.34+cTop[0]*0.66)*shadeK,(cBot[1]*0.34+cTop[1]*0.66)*shadeK,(cBot[2]*0.34+cTop[2]*0.66)*shadeK]);
      }
      const cUnder=cBot.map(v=>v*0.58);
      const centerBot=[cx,cy,zBase+0.08],nDown=[0,0,-1];
      for(let i=0;i<sides;i++){
        smoothTri(ring0[i],ring0[i+1],ring1[i+1],n0[i],n0[i+1],n1[i+1],col0[i],col0[i+1],col1[i+1]);
        smoothTri(ring0[i],ring1[i+1],ring1[i],n0[i],n1[i+1],n1[i],col0[i],col1[i+1],col1[i]);
        if(rTop>0.02){
          smoothTri(ring1[i],ring1[i+1],ring2[i+1],n1[i],n1[i+1],n2[i+1],col1[i],col1[i+1],cTop);
          smoothTri(ring1[i],ring2[i+1],ring2[i],n1[i],n2[i+1],n2[i],col1[i],cTop,cTop);
        }else{
          smoothTri(ring1[i],ring1[i+1],[cx,cy,zTop],n1[i],n1[i+1],[0,0,1],col1[i],col1[i+1],cTop);
        }
        if(lod<2)smoothTri(ring0[i+1],ring0[i],centerBot,nDown,nDown,nDown,cUnder,cUnder,cUnder);
      }
    }
    if(kind==='house'){
      material=materials.stone;box(0,0,0,1.03,.69,.16,[.45,.44,.38]);material=materials.wall;box(0,0,.13,1,.66,.86,[.72,.66,.52]);
      material=materials.wood;for(const x of [-.93,0,.93])for(const y of [-.64,.64])box(x,y,.15,.045,.045,.86,[.28,.22,.15]);
      box(0,-.672,.15,.17,.013,.58,[.22,.18,.12]);for(const x of [-.6,.6]){box(x,-.675,.48,.16,.016,.24,[.25,.23,.18]);if(lod===0)for(let j=-2;j<=2;j++)box(x+j*.055,-.698,.48,.009,.012,.24,[.52,.44,.30]);}
      material=materials.roof;const count=lod===0?16:lod===1?8:2,rows=lod===0?7:lod===1?4:1;
      for(const side of [-1,1])for(let i=0;i<count;i++)for(let j=0;j<rows;j++){
        const x0=-1.24+2.48*i/count,x1=-1.24+2.48*(i+1)/count,t0=j/rows,t1=(j+1)/rows;
        const flare=t=>1.60-.72*t+.19*t*t+(lod===0?Math.sin(i*Math.PI*.5)*.014:0),y0=t0*.92*side,y1=t1*.92*side,col=[.24+(i%3)*.015,.28+(j%2)*.01,.31];
        const a=[x0,y0,flare(t0)],b=[x1,y0,flare(t0)],c=[x1,y1,flare(t1)],d=[x0,y1,flare(t1)];
        if(side>0){tri(a,b,c,col,[[i/count,t0],[i/count+.08,t0],[i/count+.08,t1]]);tri(a,c,d,col,[[i/count,t0],[i/count+.08,t1],[i/count,t1]]);}
        else{tri(a,c,b,col,[[i/count,t0],[i/count+.08,t1],[i/count+.08,t0]]);tri(a,d,c,col,[[i/count,t0],[i/count,t1],[i/count+.08,t1]]);}
      }
      material=materials.wall;for(const x of [-1,1])tri([x,-.66,.98],[x,.66,.98],[x,0,1.56],[.60,.54,.40]);
      material=materials.roof;box(0,0,1.58,1.28,.04,.06,[.34,.36,.36]);material=materials.wood;box(0,0,.94,1.22,.90,.045,[.32,.26,.18]);
      if(lod===0){material=materials.stone;box(0,-.92,.01,.32,.21,.07,[.50,.48,.39]);material=materials.wood;for(const y of [-.45,.45])box(0,y,.90,1.08,.025,.05,[.25,.22,.16]);}
    }else if(kind==='tower'){
      material=materials.stone;box(0,0,0,.86,.86,.95,[.48,.46,.40]);
      material=materials.wood;
      for(const x of [-.68,.68])for(const y of [-.68,.68])box(x,y,.90,.10,.10,1.55,[.34,.24,.16]);
      box(0,0,1.88,.94,.94,.14,[.42,.31,.20]);
      box(0,-.88,2.02,.90,.06,.34,[.36,.26,.17]);box(0,.88,2.02,.90,.06,.34,[.36,.26,.17]);
      box(-.88,0,2.02,.06,.90,.34,[.36,.26,.17]);box(.88,0,2.02,.06,.90,.34,[.36,.26,.17]);
      material=materials.roof;
      const e=1.24,z0=2.45,z1=3.12,col=[.25,.29,.31];
      tri([-e,-e,z0],[e,-e,z0],[0,0,z1],col);tri([e,-e,z0],[e,e,z0],[0,0,z1],col.map(v=>v*.92));
      tri([e,e,z0],[-e,e,z0],[0,0,z1],col.map(v=>v*.84));tri([-e,e,z0],[-e,-e,z0],[0,0,z1],col.map(v=>v*.92));
    }else if(kind==='palisade'){
      material=materials.wood;for(let i=-2;i<=2;i++){const x=i*.42;branch([x,0,0],[x,0,1.92],.19,.14,[.42,.33,.22],lod===0?8:4);tri([x-.14,0,1.9],[x+.14,0,1.9],[x,0,2.18],[.55,.44,.29]);}box(0,-.19,.55,1.05,.05,.1,[.30,.24,.15]);box(0,-.19,1.4,1.05,.05,.1,[.30,.24,.15]);
    }else if(kind==='rock'){
      material=materials.stone;
      cragRock(0,0,.28,1.02,.84,.74,[.52,.47,.40],[.27,.25,.22],lod===0?10:lod===1?7:5,lod===0?5:lod===1?3:2,variant*2.1);
      if(lod<2)cragRock(.46,.22,.16,.56,.46,.42,[.46,.42,.36],[.24,.22,.19],lod===0?7:5,lod===0?3:2,variant*3.7+1);
      if(lod===0)cragRock(-.42,-.28,.12,.42,.36,.30,[.44,.41,.35],[.22,.20,.18],6,3,variant*1.9+2.4);
    }else if(kind==='bush'){
      material=materials.leaf+0.4;
      const cTop=variant===0?[.28,.37,.17]:variant===1?[.37,.39,.18]:[.23,.32,.15];
      const cBot=variant===0?[.12,.18,.08]:variant===1?[.17,.19,.09]:[.10,.15,.07];
      const lumps=lod===0?5:lod===1?3:2;
      for(let i=0;i<lumps;i++){
        const a=i*2.15+variant*1.1,r=i===0?0:.38;
        foliageDome(Math.cos(a)*r,Math.sin(a)*r,.22+(i%2)*.10,.52-.05*i,.46-.05*i,.32,cTop,cBot,lod===0?8:6,lod===0?4:2,variant+i*1.7);
      }
    }else{
      const pine=kind==='pine'||kind==='snow-pine',snow=kind==='snow-pine',willow=kind==='willow';
      const wood=[.25,.19,.13];
      if(pine){
        // Realistic Chinese mountain pine & boreal snow-spruce (ragged overhanging star-boughs exposing trunk & dark evergreen shadows!)
        material=materials.wood;
        const leanX=(variant-1)*0.07,leanY=((variant%2)-0.5)*0.05;
        branch([0,0,0],[leanX*0.5,leanY*0.5,0.92],.14,.09,wood,lod===0?8:5);
        branch([leanX*0.5,leanY*0.5,0.88],[leanX,leanY,2.35],.09,.02,wood,lod===0?7:5);
        const cTop=snow?[.32,.42,.38]:(variant===2?[.22,.33,.17]:[.18,.30,.16]);
        const cBot=snow?[.10,.18,.16]:[.08,.16,.09];
        const tiers=lod===0?6:lod===1?4:3;
        const sides=lod===0?12:lod===1?8:6;
        material=snow?materials.snow:(materials.leaf+0.4);
        for(let i=0;i<tiers;i++){
          const f=i/(tiers-1);
          const z0=0.44+f*1.46,z1=z0+(i===tiers-1?0.76:0.54);
          const r0=(0.98-f*0.60)*(variant===1?1.08:variant===2?0.94:1.0);
          const r1=i===tiers-1?0.0:(r0*0.26);
          pineTier(leanX*f,leanY*f,z0,z1,r0,r1,cTop,cBot,sides,variant*2.3+i*0.95,0.13*(1-f*0.45));
        }
      }else{
        // Realistic gnarled-limb Chinese broadleaf & drooping riverside willow (asymmetric ruffled crowns + muted natural palettes!)
        material=materials.wood;
        const leanX=(variant-1)*0.11,leanY=((variant%2)-0.5)*0.08;
        branch([0,0,0],[leanX*0.55,leanY*0.55,0.78],.15,.09,wood,lod===0?8:5);
        branch([leanX*0.55,leanY*0.55,0.74],[leanX,leanY,1.46],.09,.04,wood,lod===0?7:5);
        const palTop=willow?[.30,.42,.18]:(variant===0?[.27,.38,.17]:variant===1?[.36,.40,.18]:[.44,.35,.16]);
        const palBot=willow?[.12,.21,.09]:(variant===0?[.10,.18,.07]:variant===1?[.15,.19,.08]:[.18,.15,.07]);
        const lobes=lod===0?8:lod===1?5:3;
        const seg=lod===0?9:lod===1?7:5;
        const rng=lod===0?4:lod===1?3:2;
        for(let i=0;i<lobes;i++){
          const isCrown=i===0;
          const a=(i-1)*2.399+variant*1.05;
          const distR=isCrown?0.06:(0.46+(i%3)*0.14);
          const cx=leanX+Math.cos(a)*distR,cy=leanY+Math.sin(a)*distR;
          const cz=isCrown?1.72:(1.16+(i%3)*0.22-(willow?0.20:0));
          const radXY=isCrown?0.68:(0.52-(i%2)*0.07);
          const radZ=willow?(radXY*0.96):(radXY*0.66);
          if(!isCrown&&lod<2){material=materials.wood;branch([leanX*0.72,leanY*0.72,0.88],[cx*0.82,cy*0.82,cz-0.14],.052,.018,wood,5);}
          material=materials.leaf+0.4;
          const tint=0.88+((i*37)%10)*0.024;
          foliageDome(cx,cy,cz,radXY,radXY*(0.90+(i%2)*0.12),radZ,palTop.map(v=>Math.min(1,v*tint)),palBot,seg,rng,variant*3.1+i*1.7);
        }
      }
    }
    const mesh={kind,lod,variant,stride:12,vertices:new Float32Array(out),count:out.length/12,triangles:out.length/36,bounds:{min,max}};cache.set(key,mesh);return mesh;
  }
  function kindFor(prop,world){
    if(prop.kind==='bush')return world.snow?'rock':'bush';
    if(prop.kind!=='tree')return prop.kind;
    if(world.snow)return'snow-pine';
    if(world.biome==='wetland')return'willow';
    return prop.variant>.68?'pine':'broadleaf';
  }
  return{generate,kindFor,materials};
});
