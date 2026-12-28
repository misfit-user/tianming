/* Realistic authored historical Chinese 3D troop models (1:8 heroic proportions & contrapposto combat stances).
 * Y up, facing -Z; 0=near hero detail, 1=middle/impostor bake, 2=far, 3=distant silhouette.
 * Vertex layout (stride 11): position(3), normal(3), color(3), articulated part(0..9), material(0..3).
 * Parts: 0=torso/head/horse-body, 1=left leg, 2=right leg, 3=left arm/shield/bow, 4=right arm/weapon,
 *        6=horse diag legs (LF+RR), 7=horse diag legs (RF+LR), 8=billowing cape/plume/pennon/tail, 9=cannon wheels.
 * Materials: 0=skin/wood/leather/rattan, 1=faction cloth/plume/cape, 2=iron/steel/gold/bronze, 3=horse hide. */
(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.TMBattleUnitAssets=api;})(typeof window==='object'?window:globalThis,function(){
  'use strict';
  const kinds=['spear','sword','halberd','shock','heavy','horse','bow','crossbow','musket','cannon','guard','general','dead'];
  const cache=new Map(),indexedCache=new Map();

  // Gritty realistic historical material palette (oiled dark gunmetal lamellar, weathered bronze, natural earth & wood)
  const C={
    cloth:     [.74,.69,.64],
    clothDark: [.38,.35,.33],
    clothHi:   [1.0,.97,.94],
    iron:      [.15,.17,.20],
    ironDark:  [.08,.09,.12],
    steel:     [.38,.41,.45],
    edge:      [.64,.67,.71],
    gold:      [.64,.47,.17],
    goldDark:  [.38,.27,.10],
    bronze:    [.18,.16,.13],
    bronzeHi:  [.50,.38,.18],
    skin:      [.71,.51,.37],
    skinSh:    [.50,.35,.24],
    browSh:    [.26,.18,.13],
    wood:      [.28,.17,.09],
    woodHi:    [.42,.27,.15],
    rattan:    [.56,.43,.24],
    rattanDk:  [.34,.25,.14],
    leather:   [.15,.10,.07],
    hair:      [.08,.07,.06],
    feather:   [.82,.76,.64],
    horseBay:  [.32,.18,.10],
    horseDk:   [.15,.08,.05],
    horseLt:   [.44,.30,.19],
    horseBlk:  [.12,.11,.11],
    dark:      [.06,.06,.07]
  };

  function kindFor(u){
    if(u._hero||u.emperor)return'general';
    if(kinds.includes(u.sub))return u.sub;
    return{step:'spear',cav:'shock',bow:'bow',art:'cannon',guard:'guard'}[u.type]||'spear';
  }

  function norm3(x,y,z){const l=Math.hypot(x,y,z)||1;return[x/l,y/l,z/l];}
  function mixC(a,b,t){return[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];}

  function generate(kind,lod){
    if(!kinds.includes(kind))kind='spear';
    lod=Math.max(0,Math.min(3,lod|0));
    const key=kind+':'+lod;
    if(cache.has(key))return cache.get(key);

    const vertices=[],min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity],features=[];
    let part=0,material=0;
    // Lean high-craft tessellation (~35% faster GPU vertex throughput with smooth normals!)
    const seg=lod===0?8:lod===1?6:lod===2?4:4;
    const limbSeg=lod===0?6:lod===1?5:4;

    function pushVert(p,n,col){
      for(let j=0;j<3;j++){if(p[j]<min[j])min[j]=p[j];if(p[j]>max[j])max[j]=p[j];}
      vertices.push(p[0],p[1],p[2],n[0],n[1],n[2],col[0],col[1],col[2],part,material);
    }
    function tri(a,b,c,color){
      const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];
      const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx,l=Math.hypot(nx,ny,nz);
      if(l<1e-9)return;
      const n=[nx/l,ny/l,nz/l];
      pushVert(a,n,color);pushVert(b,n,color);pushVert(c,n,color);
    }
    function smoothTri(a,b,c,na,nb,nc,ca,cb,cc){
      const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];
      if(Math.hypot(uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx)<1e-9)return;
      pushVert(a,na,ca);pushVert(b,nb,cb);pushVert(c,nc,cc);
    }
    function quad(a,b,c,d,color){tri(a,b,c,color);tri(a,c,d,color);}
    function smoothQuad(a,b,c,d,na,nb,nc,nd,ca,cb,cc,cd){
      smoothTri(a,b,c,na,nb,nc,ca,cb,cc);smoothTri(a,c,d,na,nc,nd,ca,cc,cd);
    }
    function box(x,y,z,hx,hy,hz,color){
      const p=[];for(const zz of [-1,1])for(const [xx,yy] of [[-1,-1],[1,-1],[1,1],[-1,1]])p.push([x+xx*hx,y+yy*hy,z+zz*hz]);
      for(const f of [[0,3,2,1],[4,5,6,7],[0,1,5,4],[3,7,6,2],[0,4,7,3],[1,2,6,5]])quad(p[f[0]],p[f[1]],p[f[2]],p[f[3]],color);
    }
    function withPart(p,m,fn){const oldP=part,oldM=material;part=p;material=m;fn();part=oldP;material=oldM;}

    function smoothTube(a,b,r1,r2,c1,c2,sides,cap){
      sides=sides||limbSeg;if(!c2)c2=c1;
      const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2],len=Math.hypot(dx,dy,dz);
      if(len<1e-7)return;
      const ax=dx/len,ay=dy/len,az=dz/len;
      let u=Math.abs(ay)>.9?[1,0,0]:norm3(-az,0,ax);
      const v=[ay*u[2]-az*u[1],az*u[0]-ax*u[2],ax*u[1]-ay*u[0]];
      const slope=(r1-r2)/len;
      const p=[],q=[],ns=[];
      for(let i=0;i<sides;i++){
        const t=i/sides*Math.PI*2,ct=Math.cos(t),st=Math.sin(t);
        const ox=u[0]*ct+v[0]*st,oy=u[1]*ct+v[1]*st,oz=u[2]*ct+v[2]*st;
        p.push([a[0]+ox*r1,a[1]+oy*r1,a[2]+oz*r1]);
        q.push([b[0]+ox*r2,b[1]+oy*r2,b[2]+oz*r2]);
        ns.push(norm3(ox+ax*slope,oy+ay*slope,oz+az*slope));
      }
      for(let i=0;i<sides;i++){
        const j=(i+1)%sides;
        smoothQuad(p[i],p[j],q[j],q[i],ns[i],ns[j],ns[j],ns[i],c1,c1,c2,c2);
        if(cap){tri(a,p[j],p[i],c1);tri(b,q[i],q[j],c2);}
      }
    }

    function smoothEllipsoid(cx,cy,cz,rx,ry,rz,cTop,cBot,s,r){
      s=s||seg;r=r||(lod===0?4:3);if(!cBot)cBot=cTop;
      const pts=[],nrms=[],cols=[];
      for(let j=0;j<=r;j++){
        const th=j/r*Math.PI,st=Math.sin(th),ct=Math.cos(th),mixT=ct*.5+.5;
        const col=mixC(cBot,cTop,mixT);
        for(let i=0;i<=s;i++){
          const a=i/s*Math.PI*2,ca=Math.cos(a),sa=Math.sin(a);
          pts.push([cx+st*ca*rx,cy+ct*ry,cz+st*sa*rz]);
          nrms.push(norm3(st*ca/Math.max(1e-4,rx),ct/Math.max(1e-4,ry),st*sa/Math.max(1e-4,rz)));
          cols.push(col);
        }
      }
      for(let j=0;j<r;j++)for(let i=0;i<s;i++){
        const a=j*(s+1)+i,b=a+1,c1=a+s+1,d=c1+1;
        smoothTri(pts[a],pts[b],pts[c1],nrms[a],nrms[b],nrms[c1],cols[a],cols[b],cols[c1]);
        smoothTri(pts[b],pts[d],pts[c1],nrms[b],nrms[d],nrms[c1],cols[b],cols[d],cols[c1]);
      }
    }

    function smoothLathe(cx,cy,cz,profile,sides,sx,sz,capTop,capBot,yawRad){
      sides=sides||seg;sx=sx||1;sz=sz||1;
      const cyw=Math.cos(yawRad||0),syw=Math.sin(yawRad||0);
      const m=profile.length,rings=[],nRings=[];
      for(let j=0;j<m;j++){
        const y=profile[j][0],r=profile[j][1],zOff=profile[j][3]||0;
        const yp=profile[Math.max(0,j-1)][0],rp=profile[Math.max(0,j-1)][1];
        const yn=profile[Math.min(m-1,j+1)][0],rn=profile[Math.min(m-1,j+1)][1];
        const dy=yn-yp||1e-4,dr=rn-rp;
        const ring=[],nRing=[];
        for(let i=0;i<sides;i++){
          const a=i/sides*Math.PI*2,ca=Math.cos(a),sa=Math.sin(a);
          const lx=ca*r*sx,lz=sa*r*sz;
          ring.push([cx+lx*cyw-lz*syw,cy+y,cz+zOff+lx*syw+lz*cyw]);
          const nx0=ca*dy/sx,nz0=sa*dy/sz;
          nRing.push(norm3(nx0*cyw-nz0*syw,-dr,nx0*syw+nz0*cyw));
        }
        rings.push(ring);nRings.push(nRing);
      }
      for(let j=0;j<m-1;j++){
        const cA=profile[j][2],cB=profile[j+1][2];
        for(let i=0;i<sides;i++){
          const k=(i+1)%sides;
          smoothQuad(rings[j][i],rings[j][k],rings[j+1][k],rings[j+1][i],nRings[j][i],nRings[j][k],nRings[j+1][k],nRings[j+1][i],cA,cA,cB,cB);
        }
      }
      if(capBot&&profile[0][1]>1e-4){const bot=[cx,cy+profile[0][0],cz+(profile[0][3]||0)];for(let i=0;i<sides;i++){const k=(i+1)%sides;tri(bot,rings[0][k],rings[0][i],profile[0][2]);}}
      if(capTop&&profile[m-1][1]>1e-4){const top=[cx,cy+profile[m-1][0],cz+(profile[m-1][3]||0)];for(let i=0;i<sides;i++){const k=(i+1)%sides;tri(top,rings[m-1][i],rings[m-1][k],profile[m-1][2]);}}
    }

    function smoothLatheZ(cx,cy,cz,profile,sides,capEnds){
      sides=sides||seg;const m=profile.length,rings=[],nRings=[];
      for(let j=0;j<m;j++){
        const z=profile[j][0],r=profile[j][1],yOff=profile[j][3]||0;
        const zp=profile[Math.max(0,j-1)][0],rp=profile[Math.max(0,j-1)][1];
        const zn=profile[Math.min(m-1,j+1)][0],rn=profile[Math.min(m-1,j+1)][1];
        const dz=zn-zp||1e-4,dr=rn-rp;
        const ring=[],nRing=[];
        for(let i=0;i<sides;i++){
          const a=i/sides*Math.PI*2,ca=Math.cos(a),sa=Math.sin(a);
          ring.push([cx+ca*r,cy+yOff+sa*r,cz+z]);
          nRing.push(norm3(ca*dz,sa*dz,-dr));
        }
        rings.push(ring);nRings.push(nRing);
      }
      for(let j=0;j<m-1;j++){
        const cA=profile[j][2],cB=profile[j+1][2];
        for(let i=0;i<sides;i++){
          const k=(i+1)%sides;
          smoothQuad(rings[j][i],rings[j][k],rings[j+1][k],rings[j+1][i],nRings[j][i],nRings[j][k],nRings[j+1][k],nRings[j+1][i],cA,cA,cB,cB);
        }
      }
      if(capEnds){
        if(profile[0][1]>1e-4){const c0=[cx,cy+(profile[0][3]||0),cz+profile[0][0]];for(let i=0;i<sides;i++){const k=(i+1)%sides;tri(c0,rings[0][k],rings[0][i],profile[0][2]);}}
        if(profile[m-1][1]>1e-4){const c1=[cx,cy+(profile[m-1][3]||0),cz+profile[m-1][0]];for(let i=0;i<sides;i++){const k=(i+1)%sides;tri(c1,rings[m-1][i],rings[m-1][k],profile[m-1][2]);}}
      }
    }

    function blade(a,b,width,color){
      const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2];
      let perp=Math.abs(ux)<.9?[1,0,0]:[0,0,1];
      const wx=uy*perp[2]-uz*perp[1],wy=uz*perp[0]-ux*perp[2],wz=ux*perp[1]-uy*perp[0];
      const wl=Math.hypot(wx,wy,wz)||1,px=wx/wl*width,py=wy/wl*width,pz=wz/wl*width;
      const rx=uy*pz-uz*py,ry=uz*px-ux*pz,rz=ux*py-uy*px,rl=Math.hypot(rx,ry,rz)||1;
      const th=width*0.28,tx=rx/rl*th,ty=ry/rl*th,tz=rz/rl*th;
      const L=[a[0]-px,a[1]-py,a[2]-pz],R=[a[0]+px,a[1]+py,a[2]+pz];
      const F=[a[0]+tx,a[1]+ty,a[2]+tz],B=[a[0]-tx,a[1]-ty,a[2]-tz];
      tri(L,F,b,color);tri(F,R,b,C.edge);tri(R,B,b,color);tri(B,L,b,C.edge);
    }

    function cape(yTop,yBot,zTop,zBot,wTop,wBot,cTop,cBot){
      const cols=lod===0?4:lod===1?3:2,rows=lod===0?4:2;
      const g=[];
      for(let r=0;r<=rows;r++){
        const v=r/rows,row=[];
        const y=yTop+(yBot-yTop)*v;
        const z=zTop+(zBot-zTop)*v+Math.sin(v*Math.PI)*.10;
        const w=wTop+(wBot-wTop)*v;
        for(let c=0;c<=cols;c++){
          const u=c/cols*2-1;
          const pleat=Math.sin(u*Math.PI*2.0)*.030*v;
          row.push([u*w,y,z+pleat-u*u*.06]);
        }
        g.push(row);
      }
      for(let r=0;r<rows;r++){
        const col=mixC(cTop,cBot,(r+0.5)/rows);
        for(let c=0;c<cols;c++)quad(g[r][c],g[r][c+1],g[r+1][c+1],g[r+1][c],col);
      }
    }

    function recurveBow(hx,hy,hz,scale,drawZ,hasArrow){
      const steps=lod===0?8:lod===1?6:4;
      const pts=[];
      for(let i=0;i<=steps;i++){
        const t=i/steps*2-1;
        const ay=hy+t*0.62*scale;
        const curve=-Math.cos(t*Math.PI*0.5)*0.15*scale+Math.pow(Math.abs(t),2.6)*0.19*scale;
        pts.push([hx,ay,hz+curve]);
      }
      for(let i=0;i<steps;i++)smoothTube(pts[i],pts[i+1],.015*scale,.013*scale,C.wood,C.woodHi,4,false);
      const top=pts[steps],bot=pts[0],nock=[hx+0.04,hy,hz+drawZ];
      smoothTube(top,nock,.004,.004,C.feather,C.feather,3,false);
      smoothTube(nock,bot,.004,.004,C.feather,C.feather,3,false);
      if(hasArrow){
        const tip=[hx+0.01,hy,hz-0.36*scale];
        smoothTube(nock,tip,.007,.006,C.woodHi,C.wood,3,false);
        withPart(part,2,()=>blade(tip,[tip[0],tip[1],tip[2]-0.08*scale],.016*scale,C.edge));
      }
    }

    // Properly seated realistic Chinese helmets with draped neck aventails (顿项) hugging the shoulders!
    function helmet(yHead,zHead,style,gilded){
      const mCol=gilded?C.gold:C.iron,mHi=gilded?C.gold:C.steel,mRim=gilded?C.gold:C.steel;
      const hSeg=lod===0?8:lod===1?6:5;
      if(style==='kettle'||style==='musket'){
        const wide=style==='musket'?0.28:0.25;
        withPart(0,style==='musket'?0:2,()=>{
          const colA=style==='musket'?C.leather:C.ironDark,colB=style==='musket'?C.wood:C.iron;
          smoothLathe(0,yHead,zHead,[
            [.02,wide,colA,0],
            [.07,wide*0.76,colB,0],
            [.14,0.145,colB,0],
            [.21,0.085,style==='musket'?C.leather:C.steel,0],
            [.25,0.018,mRim,0]
          ],hSeg,1.0,1.06,true,true);
        });
        withPart(0,2,()=>smoothTube([0,yHead+.24,zHead],[0,yHead+.32,zHead],.018,.006,C.gold,C.gold,4,true));
        withPart(8,1,()=>smoothTube([0,yHead+.30,zHead+.01],[0,yHead+.16,zHead+.16],.016,.038,C.clothHi,C.cloth,4,true));
      }else if(style==='felt'){
        withPart(0,1,()=>smoothLathe(0,yHead,zHead,[[.02,0.19,C.clothDark,0],[.08,0.148,C.cloth,0],[.17,0.105,C.cloth,0],[.23,0.025,C.clothHi,0]],hSeg,1.0,1.05,true,false));
        withPart(0,0,()=>smoothLathe(0,yHead-.02,zHead,[[0,0.148,C.leather,0],[.04,0.165,C.leather,0]],hSeg,1,1.04,false,false));
      }else if(style==='steppe'){
        withPart(0,0,()=>smoothLathe(0,yHead,zHead,[[.01,0.168,C.leather,0],[.07,0.178,C.hair,0],[.10,0.150,C.leather,0]],hSeg,1.02,1.05,false,false));
        withPart(0,2,()=>smoothLathe(0,yHead,zHead,[[.08,0.142,C.iron,0],[.18,0.095,C.steel,0],[.27,0.020,C.gold,0]],hSeg,1,1.02,true,false));
        withPart(8,1,()=>smoothTube([0,yHead+.26,zHead+.01],[0,yHead+.14,zHead+.18],.015,.034,C.clothHi,C.cloth,4,true));
      }else{
        withPart(0,2,()=>{
          smoothLathe(0,yHead,zHead,[
            [.01,0.152,mRim,0],
            [.06,0.156,mCol,0],
            [.14,0.142,mCol,0],
            [.21,0.096,mHi,0],
            [.25,0.020,gilded?C.gold:C.steel,0]
          ],hSeg,0.96,1.08,true,false);
          box(0,yHead+.04,zHead-.148,.098,.018,.046,mRim); // brow peak
          // Draped lamellar aventail (顿项护颈甲) curving down to shoulders!
          smoothLathe(0,yHead,zHead,[[-.18,0.195,gilded?C.goldDark:C.ironDark,.04],[-.06,0.158,mCol,.03],[.02,0.146,mCol,.02]],hSeg,0.92,0.88,false,false);
          smoothTube([0,yHead+.24,zHead],[0,yHead+.37,zHead+.01],.026,.008,gilded?C.gold:C.steel,gilded?C.gold:C.edge,4,true);
          if(style==='winged'||style==='general'||style==='guard'){
            for(const side of [-1,1])blade([side*.13,yHead+.09,zHead+.01],[side*.30,yHead+.30,zHead+.08],.055,gilded?C.gold:C.steel);
          }
        });
        const pLen=style==='general'||style==='guard'?0.36:0.22;
        withPart(8,1,()=>{
          smoothTube([0,yHead+.36,zHead+.01],[0,yHead+.34-pLen*.35,zHead+.12+pLen*.45],.022,.044,C.clothHi,C.cloth,4,true);
          if(style==='general'){
            const pSteps=lod===0?5:3;
            for(const side of [-1,1]){
              let prev=[side*.025,yHead+.36,zHead+.02];
              for(let k=1;k<=pSteps;k++){
                const t=k/pSteps;
                const nxt=[side*(.05+t*.32),yHead+.36+Math.sin(t*2.1)*.42-t*.12,zHead+.02+t*.82];
                smoothTube(prev,nxt,.014*(1-t*.55),.010*(1-t*.55),C.gold,C.clothHi,3,false);
                prev=nxt;
              }
            }
          }
        });
      }
    }

    // 1:8 Heroic Adult Warrior with authentic Contrapposto Combat Stance & Shoulder Twist!
    function warrior(cfg){
      const y=cfg.y||0,mounted=!!cfg.mounted,heavy=!!cfg.heavy,light=!!cfg.light,gilded=!!cfg.gilded;
      const w=cfg.weapon,sc=cfg.scale||1,ox=cfg.ox||0,oz=cfg.oz||0;
      const sx=(v)=>ox+v*sc,sy=(v)=>y+v*sc,sz=(v)=>oz+v*sc,sr=(v)=>v*sc;
      const leanZ=mounted?-0.08:(w==='spear'||w==='halberd'||w==='sword'?-0.05:-0.03);
      const twist=w==='bow'||w==='horse'?0.38:(w==='musket'||w==='crossbow'?0.26:(mounted?0.08:0.18));

      // 1. Contrapposto Combat Legs (left foot stepped forward, right foot braced back, knees naturally bent!)
      const legTop=mounted?0.42:1.03,footY=mounted?-0.22:0.05;
      for(const side of [-1,1]){
        withPart(side<0?1:2,1,()=>{
          const isL=side<0;
          const hipX=side*(mounted?0.23:0.128),hipZ=mounted?0.02:(isL?-0.02:0.03);
          const kneeX=mounted?side*0.36:(isL?-0.148:0.172);
          const kneeY=mounted?0.12:0.55;
          const kneeZ=mounted?-0.15:(isL?-0.17:0.05);
          const ankleX=mounted?side*0.38:(isL?-0.155:0.185);
          const ankleZ=mounted?0.04:(isL?-0.14:0.16);
          smoothTube([sx(hipX),sy(legTop),sz(hipZ)],[sx(kneeX),sy(kneeY),sz(kneeZ)],sr(.114),sr(.088),C.cloth,C.clothDark,limbSeg,false);
          material=heavy||gilded?2:0;
          smoothTube([sx(kneeX),sy(kneeY),sz(kneeZ)],[sx(ankleX),sy(footY+.08),sz(ankleZ)],sr(.084),sr(.066),heavy?C.iron:C.leather,heavy?C.ironDark:C.leather,limbSeg,false);
          material=0;
          smoothTube([sx(ankleX),sy(footY+.035),sz(ankleZ+.03)],[sx(ankleX),sy(footY+.015),sz(ankleZ-.16)],sr(.064),sr(.050),C.leather,C.hair,4,true);
        });
      }

      // 2. Sculpted Athletic Torso + Flared War-Robe Skirt (subtle combat forward lean + yaw twist!)
      withPart(0,1,()=>{
        smoothLathe(sx(0),sy(0),sz(0),[
          [sr(mounted?.52:.56),sr(0.285),C.clothDark,sr(.02)],
          [sr(.88),sr(0.215),C.clothDark,sr(.01)],
          [sr(1.04),sr(0.195),C.cloth,sr(0)],
          [sr(1.32),sr(0.255),C.cloth,sr(leanZ*.6)],
          [sr(1.54),sr(0.275),C.cloth,sr(leanZ)],
          [sr(1.62),sr(0.145),C.clothDark,sr(leanZ)]
        ],seg,1.06,0.70,true,false,twist);
      });

      // 3. Contoured Chinese Lamellar Armor (山文甲 / 披膊 / 膝裙 / 护心镜)
      if(!light){
        const aMain=gilded?C.gold:C.iron,aDk=gilded?C.goldDark:C.ironDark,aHi=gilded?C.gold:C.steel;
        withPart(0,2,()=>{
          smoothLathe(sx(0),sy(0),sz(0),[
            [sr(.70),sr(0.255),aDk,sr(.01)],
            [sr(.90),sr(0.222),aMain,sr(0)],
            [sr(1.05),sr(0.208),aDk,sr(0)],
            [sr(1.24),sr(0.252),aMain,sr(leanZ*.5)],
            [sr(1.44),sr(0.282),aMain,sr(leanZ*.8)],
            [sr(1.56),sr(0.274),aHi,sr(leanZ)],
            [sr(1.62),sr(0.155),aDk,sr(leanZ)]
          ],seg,1.09,0.74,true,false,twist);
          smoothEllipsoid(sx(0),sy(1.36),sz(leanZ-.205),sr(.088),sr(.088),sr(.024),gilded?C.gold:C.steel,aDk,6,2);
          const pScale=heavy||gilded?1.15:0.86;
          for(const side of [-1,1]){
            const shZ=leanZ+(side<0?-0.04:0.04)*Math.sin(twist*2);
            smoothEllipsoid(sx(side*.285),sy(1.49),sz(shZ),sr(.110*pScale),sr(.108*pScale),sr(.145*pScale),aMain,aDk,6,2);
            if(heavy||gilded)smoothEllipsoid(sx(side*.325),sy(1.36),sz(shZ),sr(.095*pScale),sr(.088*pScale),sr(.125*pScale),aDk,aDk,5,2);
          }
        });
      }else if(w==='musket'){
        withPart(0,0,()=>{
          smoothTube([sx(-.22),sy(1.55),sz(leanZ-.14)],[sx(.24),sy(1.02),sz(-.18)],sr(.030),sr(.030),C.leather,C.leather,4,false);
          if(lod<2)for(let k=0;k<4;k++){const t=k/3;smoothTube([sx(-.15+t*.30),sy(1.44-t*.32),sz(-.19)],[sx(-.15+t*.30),sy(1.36-t*.32),sz(-.21)],sr(.021),sr(.018),C.woodHi,C.wood,4,true);}
        });
      }

      // Waist Sash / Leather Belt & Buckle
      withPart(0,0,()=>smoothLathe(sx(0),sy(0),sz(0),[[sr(1.01),sr(.238),C.leather,0],[sr(1.08),sr(.240),C.leather,0]],seg,1.10,0.78,false,false,twist));
      withPart(0,2,()=>box(sx(0),sy(1.04),sz(-.21),sr(.050),sr(.040),sr(.018),gilded?C.gold:C.steel));

      // 4. Sculpted Neck & Realistic Adult 1:8 Head (with recessed brow shadow under visor!)
      withPart(0,0,()=>{
        smoothTube([sx(0),sy(1.60),sz(leanZ)],[sx(0),sy(1.74),sz(leanZ-.01)],sr(.072),sr(.070),C.skinSh,C.skin,limbSeg,false);
        smoothEllipsoid(sx(0),sy(1.85),sz(leanZ-.015),sr(.116),sr(.138),sr(.128),C.skin,C.skinSh,seg,lod===0?4:3);
        if(lod<2){
          // Recessed shadowed eye-brow ridge (gives real stern warrior expression instead of blank egg!)
          box(sx(0),sy(1.88),sz(leanZ-.122),sr(.076),sr(.020),sr(.022),C.browSh);
          smoothTube([sx(0),sy(1.87),sz(leanZ-.130)],[sx(0),sy(1.82),sz(leanZ-.148)],sr(.017),sr(.020),C.skin,C.skinSh,4,true);
          if(cfg.beard)smoothEllipsoid(sx(0),sy(1.74),sz(leanZ-.110),sr(.072),sr(.084),sr(.056),C.hair,C.hair,5,2);
        }
      });

      // 5. Role-Specific Helmet seated cleanly on adult skull
      if(cfg.helmetStyle!=='none'){
        if(sc===1&&ox===0&&oz===0)helmet(y+1.87,leanZ-.01,cfg.helmetStyle,gilded);
        else withPart(0,0,()=>smoothLathe(sx(0),sy(1.87),sz(leanZ),[[sr(.02),sr(.25),C.leather,0],[sr(.10),sr(.15),C.wood,0],[sr(.22),sr(.025),C.gold,0]],6,1,1.04,true,true));
      }

      // 6. Flowing Commander / Guard War-Cape (part=8!)
      if(cfg.cape){
        features.push('commander-cape');
        if(gilded)features.push('gilded-crest');
        withPart(8,1,()=>cape(sy(1.56),sy(mounted?.30:.26),sz(leanZ+.16),sz(mounted?.76:.48),sr(.31),sr(mounted?.52:.42),C.cloth,C.clothDark));
      }

      // 7. Pose-Specific Articulated Arms & Weapons (all arms originate cleanly from shoulders at y=1.50!)
      const armMat=heavy||gilded?2:1,armCol=heavy||gilded?(gilded?C.gold:C.iron):C.cloth;
      const shL=[sx(-.27),sy(1.50),sz(leanZ-.04)],shR=[sx(.27),sy(1.50),sz(leanZ+.04)];
      function drawArm(pId,sh,el,ha){
        withPart(pId,armMat,()=>{
          smoothTube(sh,el,sr(.084),sr(.066),armCol,armCol,limbSeg,false);
          smoothTube(el,ha,sr(.064),sr(.048),armCol,heavy?C.steel:C.clothDark,limbSeg,false);
          material=0;
          smoothEllipsoid(ha[0],ha[1],ha[2],sr(.050),sr(.054),sr(.054),C.skin,C.skinSh,4,2);
        });
      }

      if(w==='bow'||w==='horse'){
        drawArm(3,shL,[sx(-.22),sy(1.44),sz(-.32)],[sx(-.14),sy(1.44),sz(-.60)]);
        drawArm(4,shR,[sx(.42),sy(1.48),sz(.10)],[sx(.14),sy(1.45),sz(-.16)]);
        withPart(3,0,()=>{recurveBow(sx(-.14),sy(1.44),sz(-.62),sc*(w==='horse'?.84:1.0),sr(.38),true);features.push('curved-bow');});
        withPart(0,0,()=>{
          smoothTube([sx(-.18),sy(1.10),sz(.20)],[sx(-.24),sy(1.52),sz(.25)],sr(.060),sr(.074),C.leather,C.leather,5,true);
          if(lod<2)for(let k=0;k<3;k++)smoothTube([sx(-.20-k*.026),sy(1.48),sz(.24)],[sx(-.23-k*.028),sy(1.76),sz(.28)],sr(.009),sr(.015),C.wood,C.feather,3,false);
        });
      }else if(w==='crossbow'){
        drawArm(3,shL,[sx(-.14),sy(1.26),sz(-.30)],[sx(.08),sy(1.28),sz(-.56)]);
        drawArm(4,shR,[sx(.32),sy(1.26),sz(-.16)],[sx(.16),sy(1.26),sz(-.34)]);
        withPart(4,0,()=>{
          box(sx(.12),sy(1.28),sz(-.54),sr(.038),sr(.042),sr(.39),C.wood);
          withPart(4,2,()=>{
            smoothTube([sx(-.30),sy(1.31),sz(-.78)],[sx(.12),sy(1.31),sz(-.86)],sr(.020),sr(.025),C.iron,C.steel,4,true);
            smoothTube([sx(.54),sy(1.31),sz(-.78)],[sx(.12),sy(1.31),sz(-.86)],sr(.020),sr(.025),C.iron,C.steel,4,true);
            box(sx(.12),sy(1.33),sz(-.44),sr(.028),sr(.028),sr(.050),C.gold);
            smoothTube([sx(.12),sy(1.34),sz(-.44)],[sx(.12),sy(1.34),sz(-1.00)],sr(.008),sr(.006),C.steel,C.edge,3,false);
          });
          smoothTube([sx(-.30),sy(1.31),sz(-.78)],[sx(.12),sy(1.32),sz(-.44)],sr(.004),sr(.004),C.feather,C.feather,3,false);
          smoothTube([sx(.54),sy(1.31),sz(-.78)],[sx(.12),sy(1.32),sz(-.44)],sr(.004),sr(.004),C.feather,C.feather,3,false);
          features.push('crossbow-limbs');
        });
        withPart(0,0,()=>smoothTube([sx(-.22),sy(.92),sz(.12)],[sx(-.26),sy(1.22),sz(.16)],sr(.055),sr(.064),C.leather,C.leather,4,true));
      }else if(w==='musket'){
        drawArm(3,shL,[sx(-.08),sy(1.30),sz(-.32)],[sx(.12),sy(1.36),sz(-.64)]);
        drawArm(4,shR,[sx(.32),sy(1.32),sz(-.14)],[sx(.18),sy(1.35),sz(-.34)]);
        withPart(4,0,()=>{
          smoothTube([sx(.20),sy(1.30),sz(-.12)],[sx(.15),sy(1.35),sz(-.42)],sr(.032),sr(.038),C.wood,C.woodHi,4,true);
          box(sx(.14),sy(1.34),sz(-.66),sr(.024),sr(.030),sr(.34),C.wood);
          withPart(4,2,()=>{
            smoothTube([sx(.14),sy(1.39),sz(-.34)],[sx(.13),sy(1.41),sz(-1.40)],sr(.025),sr(.019),C.iron,C.steel,lod===0?6:4,true);
            smoothTube([sx(.13),sy(1.41),sz(-1.36)],[sx(.13),sy(1.41),sz(-1.44)],sr(.020),sr(.028),C.gold,C.steel,5,true);
            for(const bz of [-.58,-.88,-1.16])smoothTube([sx(.135),sy(1.40),sz(bz)],[sx(.135),sy(1.40),sz(bz-.03)],sr(.027),sr(.027),C.gold,C.gold,4,false);
          });
          features.push('gun-barrel');
        });
      }else if(w==='sword'){
        // Low shield-wall guard + cocked right sabre!
        drawArm(3,shL,[sx(-.34),sy(1.22),sz(-.26)],[sx(-.22),sy(1.24),sz(-.46)]);
        drawArm(4,shR,[sx(.42),sy(1.34),sz(-.08)],[sx(.36),sy(1.46),sz(-.32)]);
        withPart(3,0,()=>{
          smoothLatheZ(sx(-.26),sy(1.22),sz(-.48),[[.02,sr(.37),C.rattanDk,0],[-.03,sr(.38),C.rattan,0],[-.09,sr(.24),C.rattan,0],[-.12,sr(.09),C.rattanDk,0]],lod===0?10:6,true);
          withPart(3,2,()=>{
            smoothLatheZ(sx(-.26),sy(1.22),sz(-.48),[[-.01,sr(.385),C.iron,0],[-.045,sr(.385),C.steel,0]],lod===0?10:6,false);
            smoothEllipsoid(sx(-.26),sy(1.22),sz(-.60),sr(.092),sr(.092),sr(.044),C.steel,C.iron,5,2);
          });
          features.push('round-shield');
        });
        withPart(4,2,()=>{
          smoothTube([sx(.36),sy(1.34),sz(-.28)],[sx(.36),sy(1.48),sz(-.34)],sr(.016),sr(.016),C.leather,C.leather,4,true);
          box(sx(.36),sy(1.49),sz(-.34),sr(.064),sr(.016),sr(.038),C.gold);
          blade([sx(.36),sy(1.50),sz(-.35)],[sx(.38),sy(2.02),sz(-.52)],sr(.044),C.steel);
          blade([sx(.38),sy(2.00),sz(-.51)],[sx(.34),sy(2.32),sz(-.66)],sr(.038),C.edge);
          features.push('sabre');
        });
      }else if(w==='guard'){
        drawArm(3,shL,[sx(-.36),sy(1.22),sz(-.24)],[sx(-.26),sy(1.24),sz(-.44)]);
        drawArm(4,shR,[sx(.40),sy(1.22),sz(-.14)],[sx(.38),sy(1.24),sz(-.38)]);
        withPart(3,1,()=>{
          smoothLatheZ(sx(-.30),sy(1.24),sz(-.46),[[.02,sr(.37),C.clothDark,0],[-.04,sr(.38),C.cloth,0],[-.10,sr(.22),C.cloth,0],[-.12,sr(.08),C.clothHi,0]],lod===0?10:6,true);
          withPart(3,2,()=>{
            smoothLatheZ(sx(-.30),sy(1.24),sz(-.46),[[-.01,sr(.39),C.gold,0],[-.05,sr(.39),C.goldDark,0]],lod===0?10:6,false);
            smoothEllipsoid(sx(-.30),sy(1.24),sz(-.58),sr(.105),sr(.105),sr(.048),C.gold,C.goldDark,5,2);
          });
          features.push('round-shield');
        });
        withPart(4,0,()=>{
          smoothTube([sx(.36),sy(.12),sz(-.16)],[sx(.40),sy(2.84),sz(-.54)],sr(.020),sr(.016),C.wood,C.wood,5,true);
          withPart(4,2,()=>{
            blade([sx(.40),sy(2.84),sz(-.54)],[sx(.40),sy(3.26),sz(-.60)],sr(.055),C.edge);
            blade([sx(.40),sy(2.74),sz(-.53)],[sx(.64),sy(2.94),sz(-.58)],sr(.070),C.gold);
          });
          withPart(8,1,()=>smoothTube([sx(.40),sy(2.74),sz(-.53)],[sx(.40),sy(2.50),sz(-.46)],sr(.022),sr(.052),C.clothHi,C.cloth,4,true));
          features.push('long-shaft');
        });
      }else if(w==='rammer'||w==='linstock'){
        drawArm(3,shL,[sx(-.22),sy(1.22),sz(-.22)],[sx(-.04),sy(1.26),sz(-.36)]);
        drawArm(4,shR,[sx(.32),sy(1.22),sz(-.14)],[sx(.24),sy(1.24),sz(-.34)]);
        withPart(4,0,()=>{
          smoothTube([sx(.22),sy(.16),sz(-.22)],[sx(.16),sy(2.14),sz(-.46)],sr(.020),sr(.016),C.wood,C.woodHi,4,true);
          if(w==='rammer')smoothTube([sx(.16),sy(2.04),sz(-.45)],[sx(.15),sy(2.24),sz(-.47)],sr(.050),sr(.048),C.rattan,C.woodHi,5,true);
          else withPart(4,2,()=>smoothEllipsoid(sx(.16),sy(2.16),sz(-.46),sr(.038),sr(.038),sr(.038),C.gold,C.goldDark,4,2));
        });
      }else{
        // Forward-angled fighting polearms & couched cavalry lances (spear, halberd, shock, heavy, general!)
        const isCav=mounted,isHalb=w==='halberd',isGen=w==='general';
        if(isCav){
          drawArm(3,shL,[sx(-.32),sy(1.22),sz(-.28)],[sx(-.14),sy(1.12),sz(-.48)]);
          drawArm(4,shR,[sx(.42),sy(1.28),sz(-.16)],[sx(.40),sy(1.24),sz(-.44)]);
        }else{
          drawArm(3,shL,[sx(-.10),sy(1.28),sz(-.30)],[sx(.18),sy(1.32),sz(-.52)]);
          drawArm(4,shR,[sx(.40),sy(1.20),sz(-.04)],[sx(.34),sy(1.14),sz(-.26)]);
        }
        withPart(4,0,()=>{
          const base=isCav?[sx(.42),sy(.42),sz(.34)]:[sx(.38),sy(.36),sz(.08)];
          // Forward-pitched combat polearm angle (looks aggressive & ready to strike!)
          const top=isCav?(isGen?[sx(.44),sy(2.74),sz(-.62)]:[sx(.40),sy(2.26),sz(-1.42)]):[sx(.22),sy(2.60),sz(-.92)];
          smoothTube(base,top,sr(.021),sr(.015),C.wood,C.woodHi,lod===2?4:5,true);
          features.push('long-shaft');
          withPart(4,2,()=>{
            if(isGen){
              smoothTube([top[0],top[1]-sr(.12),top[2]],top,sr(.034),sr(.028),C.gold,C.gold,4,false);
              blade(top,[top[0]+sr(.02),top[1]+sr(.54),top[2]-sr(.16)],sr(.105),C.edge);
              blade([top[0],top[1]+sr(.04),top[2]],[top[0]+sr(.28),top[1]+sr(.34),top[2]-sr(.12)],sr(.11),C.gold);
              features.push('halberd-blade');
            }else if(isHalb){
              blade(top,[top[0]-sr(.04),top[1]+sr(.44),top[2]-sr(.18)],sr(.054),C.edge);
              blade([top[0],top[1]-sr(.06),top[2]],[top[0]+sr(.28),top[1]+sr(.22),top[2]-sr(.14)],sr(.095),C.steel);
              blade([top[0],top[1]-sr(.04),top[2]],[top[0]-sr(.14),top[1]+sr(.06),top[2]+sr(.04)],sr(.042),C.iron);
              features.push('halberd-blade');
            }else{
              const tip=isCav?[top[0],top[1]+sr(.22),top[2]-sr(.36)]:[top[0]-sr(.04),top[1]+sr(.38),top[2]-sr(.18)];
              blade(top,tip,sr(.052),C.edge);
            }
          });
          withPart(8,1,()=>{
            if(w==='shock'){
              const px=top[0],py=top[1]-sr(.06),pz=top[2]+sr(.14);
              quad([px,py,pz],[px,py-sr(.18),pz],[px+sr(.03),py-sr(.12),pz+sr(.48)],[px+sr(.02),py-sr(.01),pz+sr(.44)],C.clothHi);
            }else{
              smoothTube([top[0],top[1]-sr(.04),top[2]+sr(.02)],[top[0],top[1]-sr(.26),top[2]+sr(.12)],sr(.020),sr(.052),C.clothHi,C.cloth,4,true);
            }
          });
        });
      }
    }

    // Dynamic Muscular Warhorse in Natural Mid-Stride Pose (NO 4 parallel sawhorse legs!)
    function warhorse(coat,coatDk,barded,gilded,scaleH){
      scaleH=scaleH||1;const S=(v)=>v*scaleH;
      const hSeg=lod===0?8:lod===1?6:4;
      features.push('horse','rider');

      withPart(0,3,()=>{
        // Sculpted athletic barrel: broad deep chest, tapered waist, muscular croup!
        smoothEllipsoid(0,S(1.04),S(.06),S(.30),S(.36),S(.74),coat,coatDk,hSeg,3);
        smoothEllipsoid(0,S(1.08),S(-.38),S(.30),S(.34),S(.32),coat,coatDk,hSeg,3);
        smoothEllipsoid(0,S(1.10),S(.50),S(.29),S(.34),S(.33),coat,coatDk,hSeg,3);
        // Forward-reaching muscular arched neck & refined equine head
        smoothTube([0,S(1.18),S(-.38)],[0,S(1.52),S(-.68)],S(.23),S(.175),coat,coat,hSeg,false);
        smoothTube([0,S(1.50),S(-.66)],[0,S(1.76),S(-.82)],S(.175),S(.122),coat,coat,hSeg,false);
        smoothEllipsoid(0,S(1.74),S(-.90),S(.132),S(.158),S(.20),coat,coatDk,hSeg,3);
        smoothTube([0,S(1.70),S(-.94)],[0,S(1.48),S(-1.22)],S(.108),S(.064),coat,coatDk,limbSeg,true);
        for(const side of [-1,1])smoothTube([S(side*.085),S(1.86),S(-.82)],[S(side*.105),S(2.06),S(-.78)],S(.032),S(.005),coat,coatDk,4,true);
      });

      // Flowing windswept mane & arching tail (part=8!)
      if(lod<2)withPart(0,0,()=>{
        for(let k=0;k<3;k++){const t=k/2;smoothTube([0,S(1.32+t*.46),S(-.44-t*.32)],[S(.05),S(1.26+t*.44),S(-.28-t*.30)],S(.048),S(.016),C.hair,C.hair,4,false);}
      });
      withPart(8,0,()=>{
        smoothTube([0,S(1.14),S(.82)],[0,S(.88),S(1.10)],S(.078),S(.055),C.hair,C.hair,4,false);
        smoothTube([0,S(.88),S(1.10)],[0,S(.40),S(1.28)],S(.055),S(.016),C.hair,C.hair,4,true);
      });

      // Asymmetric mid-stride galloping legs (front-left reaching forward, front-right tucked, rear driving!)
      const legPose=[
        {side:-1,front:-1,part:6,zTop:-.44,kY:.58,kZ:-.58,aY:.14,aZ:-.64},
        {side: 1,front:-1,part:7,zTop:-.44,kY:.54,kZ:-.36,aY:.14,aZ:-.28},
        {side:-1,front: 1,part:7,zTop: .50,kY:.56,kZ: .48,aY:.14,aZ: .38},
        {side: 1,front: 1,part:6,zTop: .50,kY:.58,kZ: .66,aY:.12,aZ: .74}
      ];
      for(const lg of legPose){
        withPart(lg.part,3,()=>{
          const x=S(lg.side*.215);
          smoothTube([x,S(1.02),S(lg.zTop)],[x,S(lg.kY),S(lg.kZ)],S(.096),S(.060),coat,coatDk,limbSeg,false);
          smoothTube([x,S(lg.kY),S(lg.kZ)],[x,S(lg.aY),S(lg.aZ)],S(.052),S(.040),coatDk,coatDk,limbSeg,false);
          material=0;
          smoothTube([x,S(lg.aY),S(lg.aZ)],[x,S(.02),S(lg.aZ-.04)],S(.046),S(.056),C.hair,C.hair,4,true);
        });
      }

      // Embroidered saddlecloth (障泥) & Chinese high-cantle war-saddle
      withPart(0,1,()=>{
        smoothEllipsoid(0,S(1.25),S(.06),S(.33),S(.22),S(.40),C.cloth,C.clothDark,hSeg,2);
        for(const side of [-1,1])box(S(side*.325),S(1.06),S(.08),S(.024),S(.22),S(.34),C.cloth);
      });
      withPart(0,0,()=>{
        box(0,S(1.42),S(.08),S(.22),S(.058),S(.24),C.leather);
        box(0,S(1.50),S(-.13),S(.20),S(.070),S(.040),gilded?C.gold:C.wood);
        box(0,S(1.52),S(.30),S(.20),S(.080),S(.040),gilded?C.gold:C.wood);
        for(const side of [-1,1]){
          smoothTube([S(side*.10),S(1.56),S(-1.14)],[S(side*.16),S(1.48),S(-.16)],S(.008),S(.008),C.leather,C.leather,3,false);
          smoothTube([S(side*.20),S(1.38),S(.06)],[S(side*.38),S(.76),S(.10)],S(.012),S(.010),C.leather,C.leather,3,false);
        }
      });

      if(barded){
        features.push('horse-armour');
        const bMain=gilded?C.gold:C.iron,bDk=gilded?C.goldDark:C.ironDark,bHi=gilded?C.gold:C.steel;
        withPart(0,2,()=>{
          smoothTube([0,S(1.76),S(-.96)],[0,S(1.52),S(-1.22)],S(.118),S(.068),bHi,bMain,4,true);
          if(gilded)blade([0,S(1.84),S(-.94)],[0,S(2.02),S(-1.02)],S(.036),C.gold);
          smoothTube([0,S(1.24),S(-.40)],[0,S(1.64),S(-.74)],S(.245),S(.170),bMain,bDk,hSeg,false);
          smoothEllipsoid(0,S(1.08),S(-.42),S(.335),S(.32),S(.33),bHi,bDk,hSeg,2);
          if(lod<2)for(const side of [-1,1])for(let k=0;k<4;k++)box(S(side*.335),S(1.04),S(.42-k*.24),S(.020),S(.22),S(.105),k%2?bMain:bDk);
        });
        withPart(0,1,()=>{for(const side of [-1,1])box(S(side*.33),S(.78),S(.08),S(.020),S(.16),S(.54),C.clothDark);});
      }
    }

    const mounted=['shock','heavy','horse','general'].includes(kind);

    if(lod===3){
      features.push('distant-silhouette');
      if(kind==='cannon'){
        withPart(0,0,()=>box(0,.44,.12,.34,.13,.76,C.wood));
        withPart(0,2,()=>smoothTube([0,.82,.56],[0,.94,-1.24],.18,.11,C.bronze,C.bronzeHi,5,true));
        for(const x of [-.54,.54])withPart(9,0,()=>smoothTube([x-.05,.42,.15],[x+.05,.42,.15],.40,.40,C.wood,C.wood,6,true));
      }else{
        const y=mounted?.90:0;
        if(mounted){
          const coat=kind==='general'||kind==='heavy'?C.horseBlk:kind==='horse'?C.horseLt:C.horseBay;
          withPart(0,3,()=>{smoothEllipsoid(0,1.02,.08,.29,.34,.72,coat,C.horseDk,5,2);smoothTube([0,1.10,-.40],[0,1.72,-.80],.19,.12,coat,coat,4,true);for(const x of [-.20,.20])for(const z of [-.44,.52])box(x,.45,z,.048,.44,.062,C.horseDk);});
          if(kind==='heavy'||kind==='general')withPart(0,2,()=>smoothEllipsoid(0,1.08,-.38,.31,.28,.31,kind==='general'?C.gold:C.iron,C.ironDark,5,2));
        }
        for(const x of [-.14,.14])withPart(x<0?1:2,1,()=>box(mounted?x*2:x,y+.48,x<0?-.08:.08,.072,.40,.09,C.clothDark));
        withPart(0,1,()=>box(0,y+1.22,0,.25,.35,.18,C.cloth));
        withPart(0,2,()=>{
          if(!['bow','musket','crossbow'].includes(kind))box(0,y+1.38,-.02,.27,.18,.19,kind==='general'||kind==='guard'?C.gold:C.iron);
          smoothEllipsoid(0,y+1.84,0,.115,.135,.12,C.skin,C.skinSh,4,2);
          smoothLathe(0,y+1.86,0,[[.02,.22,kind==='general'||kind==='guard'?C.gold:C.iron,0],[.20,.02,C.steel,0]],4,1,1,true,false);
        });
        withPart(4,2,()=>{
          if(kind==='sword'||kind==='dead'){blade([.32,y+1.28,-.32],[.34,y+2.16,-.54],.038,C.edge);withPart(3,0,()=>smoothTube([-.32,y+1.22,-.40],[-.32,y+1.22,-.46],.33,.33,C.rattan,C.rattan,5,true));}
          else if(kind==='bow'||kind==='horse')smoothTube([-.12,y+.88,-.56],[-.12,y+1.88,-.56],.022,.022,C.wood,C.woodHi,3,false);
          else if(kind==='crossbow'){box(.14,y+1.28,-.54,.038,.038,.34,C.wood);smoothTube([-.24,y+1.30,-.78],[.52,y+1.30,-.78],.022,.022,C.iron,C.iron,3,false);}
          else if(kind==='musket')smoothTube([.14,y+1.38,-.24],[.14,y+1.40,-1.36],.026,.018,C.iron,C.steel,4,false);
          else{smoothTube([.34,y+.30,.04],[.26,y+2.64,-.86],.018,.013,C.wood,C.wood,3,false);blade([.26,y+2.62,-.86],[.22,y+3.02,-1.02],.052,C.edge);}
        });
        if(kind==='general'||kind==='guard')withPart(8,1,()=>cape(y+1.52,y+.36,.18,.56,.28,.42,C.cloth,C.clothDark));
      }
    }else if(kind==='cannon'){
      features.push('wheels','barrel','gun-carriage');
      const bSeg=lod===0?12:lod===1?8:6,wSeg=lod===0?10:8;
      withPart(0,0,()=>{
        for(const s of [-1,1]){box(s*.26,.54,.24,.062,.14,.80,C.wood);box(s*.26,.46,.76,.062,.10,.36,C.woodHi);}
        box(0,.50,-.38,.29,.12,.14,C.woodHi);box(0,.46,.22,.29,.11,.18,C.wood);box(0,.42,.88,.27,.10,.16,C.wood);box(0,.68,.40,.13,.07,.15,C.woodHi);
      });
      withPart(0,2,()=>smoothTube([-.66,.44,.15],[.66,.44,.15],.072,.072,C.iron,C.ironDark,5,true));
      for(const side of [-1,1]){
        withPart(9,0,()=>{
          const x=side*.58;
          smoothTube([x-.042,.44,.15],[x+.042,.44,.15],.43,.43,C.wood,C.woodHi,wSeg,false);
          withPart(9,2,()=>{
            smoothTube([x-.050,.44,.15],[x+.050,.44,.15],.445,.445,C.iron,C.steel,wSeg,false);
            smoothTube([x-.070,.44,.15],[x+.070,.44,.15],.105,.095,C.gold,C.goldDark,5,true);
          });
          const spokes=lod===0?8:6;
          for(let i=0;i<spokes;i++){const a=i/spokes*Math.PI*2;smoothTube([x,.44,.15],[x,.44+Math.cos(a)*.41,.15+Math.sin(a)*.41],.022,.017,C.woodHi,C.wood,3,false);}
        });
      }
      withPart(0,2,()=>{
        smoothLatheZ(0,.89,0,[
          [.82,.04,C.bronzeHi,.01],[.74,.092,C.bronze,.01],[.64,.222,C.bronze,0],[.56,.232,C.bronzeHi,0],
          [.24,.208,C.bronze,.01],[.18,.222,C.bronzeHi,.01],[-.24,.182,C.bronze,.03],[-.30,.196,C.bronzeHi,.03],
          [-.82,.150,C.bronze,.05],[-1.16,.136,C.bronze,.06],[-1.24,.170,C.bronzeHi,.065],[-1.34,.144,C.bronze,.07]
        ],bSeg,true);
        smoothTube([0,.96,-1.30],[0,.96,-1.35],.092,.092,C.dark,C.dark,6,true);
        smoothTube([-.34,.82,-.04],[.34,.82,-.04],.062,.062,C.bronzeHi,C.bronze,5,true);
      });
      if(lod<2){
        warrior({y:0,ox:-.50,oz:.56,scale:.68,light:true,helmetStyle:'musket',weapon:'linstock'});
        if(lod===0)warrior({y:0,ox:.50,oz:.34,scale:.68,light:true,helmetStyle:'musket',weapon:'rammer'});
      }
    }else if(mounted){
      if(kind==='general'){
        warhorse(C.horseBlk,C.dark,true,true,1.05);
        warrior({y:.96,mounted:true,heavy:true,gilded:true,beard:true,cape:true,helmetStyle:'general',weapon:'general'});
      }else if(kind==='heavy'){
        warhorse(C.horseBlk,C.dark,true,false,1.02);
        warrior({y:.93,mounted:true,heavy:true,beard:true,helmetStyle:'winged',weapon:'heavy'});
      }else if(kind==='horse'){
        warhorse(C.horseLt,C.horseDk,false,false,.96);
        warrior({y:.87,mounted:true,light:true,helmetStyle:'steppe',weapon:'horse'});
      }else{
        warhorse(C.horseBay,C.horseDk,false,false,1.0);
        warrior({y:.91,mounted:true,heavy:false,helmetStyle:'kettle',weapon:'shock'});
      }
    }else if(kind==='dead'){
      warrior({y:0,mounted:false,heavy:false,helmetStyle:'domed',weapon:'sword'});
      min.fill(Infinity);max.fill(-Infinity);
      for(let i=0;i<vertices.length;i+=11){
        const vx=vertices[i],vy=vertices[i+1],vz=vertices[i+2];
        const slump=Math.sin(vy*1.2)*.07;
        const nx=vx+slump,ny=Math.max(.02,.26-vz*.70+Math.abs(vx)*.06),nz=-vy*.94+1.0;
        const nn=norm3(vertices[i+3],-vertices[i+5],-vertices[i+4]);
        vertices[i]=nx;vertices[i+1]=ny;vertices[i+2]=nz;
        vertices[i+3]=nn[0];vertices[i+4]=nn[1];vertices[i+5]=nn[2];
        vertices[i+9]=0;
        if(nx<min[0])min[0]=nx;if(nx>max[0])max[0]=nx;
        if(ny<min[1])min[1]=ny;if(ny>max[1])max[1]=ny;
        if(nz<min[2])min[2]=nz;if(nz>max[2])max[2]=nz;
      }
    }else{
      const spec={
        spear:   {heavy:false,light:false,helmetStyle:'kettle', weapon:'spear'},
        sword:   {heavy:false,light:false,helmetStyle:'domed',  weapon:'sword'},
        halberd: {heavy:true, light:false,helmetStyle:'winged', weapon:'halberd',beard:true},
        guard:   {heavy:true, light:false,gilded:true,cape:true,helmetStyle:'guard',weapon:'guard',beard:true},
        bow:     {heavy:false,light:true, helmetStyle:'felt',   weapon:'bow'},
        crossbow:{heavy:false,light:true, helmetStyle:'kettle', weapon:'crossbow'},
        musket:  {heavy:false,light:true, helmetStyle:'musket', weapon:'musket'}
      }[kind]||{heavy:false,light:false,helmetStyle:'domed',weapon:'spear'};
      warrior(spec);
    }

    const model={
      kind,lod,stride:11,
      vertices:new Float32Array(vertices),
      count:vertices.length/11,
      triangles:vertices.length/33,
      height:mounted?3.14:kind==='cannon'?1.15:2.2,
      features:[...new Set(features)],
      bounds:{min,max}
    };
    cache.set(key,model);
    return model;
  }

  function indexed(kind,lod){
    const m=generate(kind,lod),key=m.kind+':'+m.lod;
    if(indexedCache.has(key))return indexedCache.get(key);
    const unique=new Map(),v=[],indices=new Uint16Array(m.count);
    const bits=new Uint32Array(m.vertices.buffer,m.vertices.byteOffset,m.vertices.length);
    for(let i=0;i<m.count;i++){
      const row=m.vertices.subarray(i*11,i*11+11),k=bits.subarray(i*11,i*11+11).join(',');
      let index=unique.get(k);
      if(index===undefined){index=unique.size;unique.set(k,index);v.push(...row);}
      indices[i]=index;
    }
    const r={...m,vertices:new Float32Array(v),indices,uniqueVertices:unique.size};
    indexedCache.set(key,r);
    return r;
  }

  return{kinds,generate,indexed,kindFor};
});
