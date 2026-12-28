/* Tactical landscape authority. Seeded, bounded, DOM-free; simulation and renderer share it. */
(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.TMBattleTerrain=api;})(typeof window==='object'?window:globalThis,function(){
  'use strict';
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),mix=(a,b,t)=>a+(b-a)*t,smooth=t=>(t=clamp(t,0,1))*t*(3-2*t);
  function rng(seed){let a=seed>>>0;return()=>{a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
  function noise(x,y,seed){
    const ix=Math.floor(x),iy=Math.floor(y),fx=smooth(x-ix),fy=smooth(y-iy);
    function hash(a,b){let h=Math.imul(a,374761393)^Math.imul(b,668265263)^seed;h=Math.imul(h^(h>>>13),1274126177);return((h^(h>>>16))>>>0)/4294967295;}
    return mix(mix(hash(ix,iy),hash(ix+1,iy),fx),mix(hash(ix,iy+1),hash(ix+1,iy+1),fx),fy);
  }
  function fbm(x,y,seed){
    return noise(x,y,seed)*.55+noise(x*2.1+7.3,y*2.1-4.1,seed+19)*.30+noise(x*4.4-2.8,y*4.4+9.7,seed+43)*.15;
  }
  function segment(x,y,a,b){const dx=b.x-a.x,dy=b.y-a.y,t=clamp(((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy||1),0,1);return Math.hypot(x-a.x-dx*t,y-a.y-dy*t);}
  function raycast(a,b,height,field,scale){
    if(field)return raycastGrid(a,b,field,scale||1);
    const at=t=>[mix(a[0],b[0],t),mix(a[1],b[1],t),mix(a[2],b[2],t)];
    let lo=0,prev=a[2]-height(a[0],a[1]);if(prev<=0)return{x:a[0],y:a[1]};
    for(let i=1;i<=160;i++){const hi=i/160,p=at(hi),d=p[2]-height(p[0],p[1]);if(d<=0&&prev>0){let l=lo,h=hi;for(let j=0;j<22;j++){const m=(l+h)/2,q=at(m);if(q[2]>height(q[0],q[1]))l=m;else h=m;}const q=at((l+h)/2);return{x:q[0],y:q[1]};}lo=hi;prev=d;}return null;
  }
  function raycastGrid(a,b,g,scale){
    const d=b.map((v,i)=>v-a[i]),sx=g.w/(g.nx-1),sy=g.h/(g.ny-1);let entry=0,exit=1;
    for(const [axis,size] of [[0,g.w],[1,g.h]]){if(Math.abs(d[axis])<1e-10){if(a[axis]<0||a[axis]>size)return null;}else{let t0=-a[axis]/d[axis],t1=(size-a[axis])/d[axis];if(t0>t1)[t0,t1]=[t1,t0];entry=Math.max(entry,t0);exit=Math.min(exit,t1);}}if(entry>exit)return null;
    let i=clamp(Math.floor((a[0]+d[0]*entry)/sx),0,g.nx-2),j=clamp(Math.floor((a[1]+d[1]*entry)/sy),0,g.ny-2),t=entry;
    const ix=Math.sign(d[0]),iy=Math.sign(d[1]),deltaX=ix?sx/Math.abs(d[0]):Infinity,deltaY=iy?sy/Math.abs(d[1]):Infinity;
    let nextX=ix?((i+(ix>0?1:0))*sx-a[0])/d[0]:Infinity,nextY=iy?((j+(iy>0?1:0))*sy-a[1])/d[1]:Infinity;
    function triangle(v0,v1,v2){const e1=v1.map((v,k)=>v-v0[k]),e2=v2.map((v,k)=>v-v0[k]),p=[d[1]*e2[2]-d[2]*e2[1],d[2]*e2[0]-d[0]*e2[2],d[0]*e2[1]-d[1]*e2[0]],det=e1[0]*p[0]+e1[1]*p[1]+e1[2]*p[2];if(Math.abs(det)<1e-9)return Infinity;const v=a.map((x,k)=>x-v0[k]),u=(v[0]*p[0]+v[1]*p[1]+v[2]*p[2])/det;if(u< -1e-7||u>1.0000001)return Infinity;const q=[v[1]*e1[2]-v[2]*e1[1],v[2]*e1[0]-v[0]*e1[2],v[0]*e1[1]-v[1]*e1[0]],vv=(d[0]*q[0]+d[1]*q[1]+d[2]*q[2])/det;if(vv< -1e-7||u+vv>1.0000001)return Infinity;const hit=(e2[0]*q[0]+e2[1]*q[1]+e2[2]*q[2])/det;return hit>=entry-1e-8&&hit<=exit+1e-8?hit:Infinity;}
    for(let n=0;n<g.nx+g.ny+4&&i>=0&&j>=0&&i<g.nx-1&&j<g.ny-1&&t<=exit+1e-8;n++){
      const k=j*g.nx+i,v0=[i*sx,j*sy,g.heights[k]*scale],v1=[(i+1)*sx,j*sy,g.heights[k+1]*scale],v2=[i*sx,(j+1)*sy,g.heights[k+g.nx]*scale],v3=[(i+1)*sx,(j+1)*sy,g.heights[k+g.nx+1]*scale],end=Math.min(nextX,nextY,exit),hit=Math.min(triangle(v0,v1,v2),triangle(v1,v3,v2));
      if(hit>=t-1e-8&&hit<=end+1e-8)return{x:a[0]+d[0]*hit,y:a[1]+d[1]*hit};if(end>=exit)break;
      const crossX=nextX<=nextY,crossY=nextY<=nextX;t=end;if(crossX){i+=ix;nextX+=deltaX;}if(crossY){j+=iy;nextY+=deltaY;}
    }return null;
  }
  function create(seed,profile){
    seed=(Number(seed)>>>0)||1;profile=profile||{};const R=rng(seed^0x39a816d1),dir=(profile.provinceMeta||{}).neighborDir||'N',horizontal=dir==='E'||dir==='W';
    const w=32000+Math.floor(R()*2200),h=24000+Math.floor(R()*1500),biome=profile.biome||'plain',waterLevel=12;
    const axis=(side,main)=>horizontal?{x:w/2+(main-.5)*h,y:side*h}:{x:side*w,y:main*h};
    const deployment=side=>{const sign=(dir==='S'||dir==='E'?1:-1)*(side==='jin'?1:-1);return{x:w/2+(horizontal?sign*h*.12:0),y:h/2+(horizontal?0:sign*h*.12)};};
    function deployMask(x,y){let f=0;for(const side of ['ming','jin']){const c=deployment(side),a=Math.abs(horizontal?y-c.y:x-c.x),b=Math.abs(horizontal?x-c.x:y-c.y);f=Math.max(f,(1-smooth((a-7400)/1000))*(1-smooth((b-1350)/650)));}return f;}
    const wet=biome==='wetland',desert=biome==='desert',snow=biome==='snow'||profile.weather==='snow',density=clamp(Number(profile.dens)||.30,.12,.7);
    const river=[],crossings=[],riverW=wet?660:desert?300:440+R()*180,hasRiver=wet||!desert||R()<.35;
    const phase=R()*6.28;
    // Organic meandering S-curve river (stays inside the neutral valley band between deployment lines)
    if(hasRiver)for(let i=0;i<=128;i++){
      const t=i/128;
      const edgeAmp=0.022+0.032*Math.pow(Math.abs(t-.5)*2,1.1);
      const main=.50+edgeAmp*Math.sin(t*5.4+phase)+.014*Math.sin(t*12.5+phase*1.3);
      river.push(axis(t,clamp(main,.44,.56)));
    }
    function riverInfo(x,y){
      if(!river.length)return{distance:Infinity,x:0,y:0,tx:1,ty:0};
      const t=clamp((horizontal?y/h:x/w)*128,0,127.999),i=Math.floor(t),a=river[i],b=river[i+1],l=Math.hypot(b.x-a.x,b.y-a.y),tx=(b.x-a.x)/l,ty=(b.y-a.y)/l;
      return{distance:segment(x,y,a,b),x:mix(a.x,b.x,t-i),y:mix(a.y,b.y,t-i),tx,ty};
    }
    const bridgeT=.44+(R()-.5)*.14;
    if(hasRiver)for(const [t,kind] of [[.24,'ford'],[bridgeT,'bridge'],[.76,'ford']]){const p=axis(t,.5),b=riverInfo(p.x,p.y);crossings.push({...b,t,kind,width:kind==='bridge'?580:1040,length:riverW+480});}
    function crossingAt(x,y,pad){return crossings.find(b=>Math.abs((x-b.x)*b.tx+(y-b.y)*b.ty)<b.width/2+(pad||0)&&Math.abs(-(x-b.x)*b.ty+(y-b.y)*b.tx)<b.length/2+(pad||0));}
    const coast={};if(profile.coast||profile.island){if(profile.island||(profile.provinceMeta||{}).oceanSide==='left')coast.leftX=w*.07;else coast.rightX=w*.93;if(profile.island)coast.rightX=w*.93;}
    function coastX(side,y){const wav=70*Math.sin(y/h*23+phase)+45*Math.sin(y/h*51);return coast[side]+(side==='leftX'?1:-1)*wav;}
    function seaDepth(x,y){return Math.max(coast.leftX==null?-1e6:coastX('leftX',y)-x,coast.rightX==null?-1e6:x-coastX('rightX',y));}
    const waterBounds=river.reduce((b,p)=>({x0:Math.min(b.x0,p.x-riverW*.5),x1:Math.max(b.x1,p.x+riverW*.5),y0:Math.min(b.y0,p.y-riverW*.5),y1:Math.max(b.y1,p.y+riverW*.5)}),{x0:Infinity,x1:-Infinity,y0:Infinity,y1:-Infinity});
    function isWater(x,y){
      if(((coast.leftX!=null&&x<coast.leftX+115)||(coast.rightX!=null&&x>coast.rightX-115))&&seaDepth(x,y)>0)return true;
      if(x<waterBounds.x0||x>waterBounds.x1||y<waterBounds.y0||y>waterBounds.y1)return false;
      return riverInfo(x,y).distance<riverW*.5&&!crossingAt(x,y);
    }
    const hills=[],forests=[],ponds=[];
    // 1. Towering flanking Shan Shui mountain ranges on both sides of the valley
    for(let i=0;i<14;i++){
      const side=i%2?.90:.10,main=.05+(i>>1)*.15,p=axis(side+(R()-.5)*.09,main);
      hills.push({...p,r:2600+R()*2400,height:((desert?560:860)+R()*980)*(.72+density*1.15),stretch:1.35+R()*.7,crag:1});
    }
    // 2. Dramatic northern & southern mountain backdrop ridges framing the valley horizon
    for(let i=0;i<10;i++){
      const side=.08+(i%5)*.21+(R()-.5)*.07,main=i<5?.04:.96;
      const p=axis(side,main);
      hills.push({...p,r:3200+R()*2200,height:((desert?520:780)+R()*960)*(.75+density*1.0),stretch:1.45+R()*.55,crag:1});
    }
    // 3. Sculpted tactical mid-field hills & shoulders (outside deploy strips) for dramatic slopes & shadows
    for(const [sx,my,rad,ht] of [[.18,.44,2100,410],[.82,.56,2200,430],[.34,.24,2300,340],[.68,.76,2200,320]]){
      const p=axis(sx+(R()-.5)*.06,my+(R()-.5)*.04);
      hills.push({...p,r:rad+R()*700,height:ht*(.75+density*.9),stretch:1.25+R()*.4,crag:0.5});
    }
    const objective=axis(.64,.55);hills.push({...objective,r:1950,height:360,stretch:1.25,crag:0.4});
    objective.r=1200;objective.name='中军高地';
    // 4. Richer interlocking natural woodlands (foothills + riverside copses)
    for(let i=0;i<30;i++){const p=axis(.06+R()*.88,.06+R()*.88);if(deployMask(p.x,p.y)>.18)continue;forests.push({...p,r:(desert?520:1050)+R()*(wet?1850:1550)});}
    const settlements=[axis(.26,.445),axis(.75,.575)];
    function forestAt(x,y){if(deployMask(x,y)>.1||isWater(x,y)||crossingAt(x,y,180)||settlements.some(c=>Math.hypot(x-c.x,y-c.y)<2200))return false;for(const f of forests){const d=Math.hypot(x-f.x,y-f.y);if(d<f.r*(.72+.38*noise(x/420,y/420,seed+22)))return true;}return false;}
    // Winding natural roads curving gently through terrain contours instead of a rigid "+" cross
    const roads=[];
    for(const [t,idx] of [[.24,0],[bridgeT,1],[.76,2]]){
      const b=crossings.find(b=>Math.abs(b.t-t)<.02),mid=b?{x:b.x,y:b.y}:axis(t,.5);
      const swA=(R()-.5)*.11,swB=(R()-.5)*.11,swC=(R()-.5)*.09;
      const a=axis(clamp(t+swA,.10,.90),.04),z=axis(clamp(t+swB,.10,.90),.96);
      roads.push({
        width:idx===1?250:140,main:idx===1,
        pts:[
          a,
          axis(clamp(t+swA*.6+swC*.4,.10,.90),.24),
          {x:mid.x+(b?b.ty:0)*1050+(R()-.5)*420,y:mid.y-(b?b.tx:1)*1050},
          mid,
          {x:mid.x-(b?b.ty:0)*1050+(R()-.5)*420,y:mid.y+(b?b.tx:1)*1050},
          axis(clamp(t+swB*.6-swC*.4,.10,.90),.76),
          z
        ]
      });
    }
    function roadDistance(x,y){let v=Infinity;for(const rd of roads)for(let i=1;i<rd.pts.length;i++)v=Math.min(v,segment(x,y,rd.pts[i-1],rd.pts[i])/rd.width);return v;}
    function rawHeight(x,y){
      const f=fbm(x/2300,y/2300,seed),warp=(f-.5)*640;
      const ridge=1-Math.abs(noise(x/1500,y/1500,seed+51)*2-1);
      let z=46+26*fbm(x/1100,y/1100,seed+7)+14*noise(x/340,y/340,seed+18);
      for(const p of hills){
        const dx=x-p.x+warp,dy=(y-p.y-warp*.45)/p.stretch,d=Math.hypot(dx,dy)/p.r;
        if(d<1.35){
          const fall=Math.pow(Math.max(0,1-d/1.35),2.05);
          const cragBoost=p.crag?(0.78+0.42*ridge*p.crag):0.92;
          z+=p.height*fall*cragBoost*(0.82+0.26*f);
        }
      }
      // Subtle terraced valley floor modulation while keeping deployment zones smooth & playable
      z=mix(z,52+f*9,deployMask(x,y));
      for(const c of settlements)z=mix(z,78+f*5,1-smooth((Math.hypot(x-c.x,y-c.y)-850)/1450));
      const ri=riverInfo(x,y),shore=smooth((ri.distance-riverW*.48)/760),b=crossingAt(x,y,55);
      if(hasRiver){const bed=b?waterLevel+(b.kind==='bridge'?30:-2):waterLevel-10;z=mix(bed,z,shore);}
      const sea=seaDepth(x,y);if(sea>-300)z=mix(z,waterLevel-10,smooth((sea+300)/300));
      return z;
    }
    const nx=257,ny=193,heights=new Float32Array(nx*ny);
    for(let y=0;y<ny;y++)for(let x=0;x<nx;x++)heights[y*nx+x]=rawHeight(x*w/(nx-1),y*h/(ny-1));
    function heightAt(x,y){
      const xx=clamp(x/w*(nx-1),0,nx-1.00001),yy=clamp(y/h*(ny-1),0,ny-1.00001),i=Math.floor(xx),j=Math.floor(yy),a=xx-i,b=yy-j,k=j*nx+i;
      return a+b<=1?heights[k]+a*(heights[k+1]-heights[k])+b*(heights[k+nx]-heights[k]):heights[k+nx+1]+(1-a)*(heights[k+nx]-heights[k+nx+1])+(1-b)*(heights[k+1]-heights[k+nx+1]);
    }
    let crest={x:objective.x,y:objective.y,z:-Infinity};
    for(let dy=-650;dy<=650;dy+=65)for(let dx=-650;dx<=650;dx+=65){const x=objective.x+dx,y=objective.y+dy,z=heightAt(x,y);if(!isWater(x,y)&&deployMask(x,y)<.1&&z>crest.z)crest={x,y,z};}
    objective.x=crest.x;objective.y=crest.y;
    const props=[],fields=[],hamlets=[];
    function good(x,y){return x>350&&y>350&&x<w-350&&y<h-350&&!isWater(x,y)&&heightAt(x,y)>waterLevel+10&&!crossingAt(x,y,260)&&deployMask(x,y)<.1&&roadDistance(x,y)>1.1;}
    // Dense multi-tiered forest trees
    const treeTarget=desert?560:Math.round((wet?3100:3400)*(.65+density*1.25));
    for(let i=0;i<68000&&props.length<treeTarget;i++){
      const x=R()*w,y=R()*h;
      if(good(x,y)&&forestAt(x,y))props.push({kind:'tree',x,y,size:95+R()*135,variant:R(),rotation:R()*6.283});
    }
    // Natural scattered trees along riverbanks, foothill rims & valley verges (breaks bare grass expanses!)
    const scatterTarget=props.length+(desert?140:560);
    for(let i=0;i<16000&&props.length<scatterTarget;i++){
      const x=R()*w,y=R()*h;
      if(!good(x,y)||forestAt(x,y))continue;
      const rd=riverInfo(x,y).distance-riverW*.5;
      const nearBank=hasRiver&&rd>140&&rd<680;
      const nearHill=heightAt(x,y)>115&&heightAt(x,y)<480;
      const nearRoad=roadDistance(x,y)>1.2&&roadDistance(x,y)<3.4;
      if(nearBank||nearHill||nearRoad)props.push({kind:'tree',x,y,size:82+R()*110,variant:nearBank?.35:R(),rotation:R()*6.283});
    }
    // 3D Meadow shrubs & undergrowth bushes (rich ground parallax!)
    const bushTarget=props.length+(desert?160:720);
    for(let i=0;i<16000&&props.length<bushTarget;i++){
      const x=R()*w,y=R()*h;
      if(good(x,y)&&!forestAt(x,y))props.push({kind:'bush',x,y,size:38+R()*54,variant:R(),rotation:R()*6.283});
    }
    // Sculpted hillside rock outcrops & riverside boulders
    for(let i=0;i<560&&props.length<7400;i++){
      const x=R()*w,y=R()*h;
      if(!good(x,y))continue;
      const z=heightAt(x,y);
      const nearRiver=hasRiver&&riverInfo(x,y).distance<riverW*.5+340;
      if(z>115||nearRiver)props.push({kind:'rock',x,y,size:40+R()*128,variant:R(),rotation:R()*6.283});
    }
    for(const center of settlements){
      if(isWater(center.x,center.y))continue;
      hamlets.push({...center,r:820});
      for(let j=0;j<20;j++){const x=center.x+(j%5-2)*240+(R()-.5)*60,y=center.y+(Math.floor(j/5)-1.5)*290+(R()-.5)*60;if(good(x,y)&&!forestAt(x,y))props.push({kind:'house',x,y,size:92+R()*48,variant:R(),rotation:horizontal?Math.PI/2:0});}
      // Fortified palisades & watchtower gates around settlements
      if(profile.fort){
        for(let j=-7;j<=7;j++){if(Math.abs(j)<2)continue;const x=center.x+j*130,y=center.y+720;if(good(x,y))props.push({kind:'palisade',x,y,size:64,variant:0,rotation:0});}
        for(const wx of [-240,240]){const x=center.x+wx,y=center.y+740;if(good(x,y))props.push({kind:'tower',x,y,size:78,variant:0,rotation:0});}
      }
      for(let j=0;j<38;j++){const x=center.x+(R()-.5)*5000,y=center.y+(R()-.5)*3800,fw=480+R()*560,fh=380+R()*500;
        if(!good(x,y)||forestAt(x,y)||Math.hypot(heightAt(x+80,y)-heightAt(x-80,y),heightAt(x,y+80)-heightAt(x,y-80))>42)continue;
        if([[-1,-1],[-1,1],[1,-1],[1,1]].some(([a,b])=>isWater(x+a*fw/2,y+b*fh/2)||forestAt(x+a*fw/2,y+b*fh/2)))continue;
        if(fields.some(f=>Math.abs(x-f.x)<(fw+f.w)/2+50&&Math.abs(y-f.y)<(fh+f.h)/2+50))continue;
        fields.push({x,y,w:fw,h:fh,a:0,style:Math.floor(R()*4),rows:10+Math.floor(R()*9)});
      }
    }
    function surfaceAt(x,y){if(deployMask(x,y)>.8)return'plain';const b=crossingAt(x,y);if(b)return b.kind==='bridge'?'plain':'river';if(seaDepth(x,y)>0)return'marsh';if(riverInfo(x,y).distance<riverW/2)return'river';if(forestAt(x,y))return'forest';if(heightAt(x,y)>130)return'hill';return'plain';}
    return{version:1,seed,key:[seed,biome,dir,density,profile.coast,profile.island,profile.fort,profile.weather,(profile.provinceMeta||{}).oceanSide].join(':'),w,h,nx,ny,heights,biome,snow,waterLevel,river,riverW,crossings,coast,hills,forests,ponds,roads,props,fields,hamlets,objective,deployment,deployMask,heightAt,forestAt,surfaceAt,riverInfo,crossingAt,isWater,seaDepth,coastX,roadDistance};
  }
  return{create,raycast,rng,noise};
});
