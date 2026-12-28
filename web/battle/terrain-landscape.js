/* Procedural surface atlas, TW:3K Chinese Shan Shui GPU terrain/water shaders,
 * dramatic terracotta karst mountain horizon skirt, arched Chinese stone/timber bridges,
 * and ivory rice-paper ink-wash minimap. Pure visual presentation; deterministic via T.rng / T.noise. */
(function(root){'use strict';
  const T=root.TMBattleTerrain,S=root.TMBattleShadows;

  // Photorealistic TW:3K filmic Chinese landscape palettes (calibrated for ACES Filmic tone mapping & golden-hour aerial depth)
  const palettes={
    plain:{
      grass:[96,108,52], dry:[166,128,74], forest:[38,54,28], rock:[138,94,64], bank:[128,112,82],
      fields:['#947e46','#ae9254','#64763c','#7c643c'], hedge:'#8a7a50', road:'rgba(136,112,76,.68)',
      wood:[.20,.29,.14], waterDeep:[.08,.18,.24], waterShallow:[.19,.30,.28],
      cliff:[.56,.38,.27], cliffDark:[.30,.21,.16], skirtLow:[.24,.31,.19], skirtHigh:[.66,.46,.34],
      skyTop:[.22,.39,.66], skyMid:[.76,.75,.68], skyBot:[.96,.85,.69], mtnFar:[.56,.58,.62], mtnNear:[.38,.36,.32],
      sunDir:[-.54,-.54,.66], sunCol:[1.32,1.10,.82], ambCol:[.34,.42,.54]
    },
    verdant:{
      grass:[72,98,46], dry:[150,122,70], forest:[28,48,24], rock:[128,90,64], bank:[122,110,78],
      fields:['#6e823e','#9e864a','#506c36','#66703e'], hedge:'#847e54', road:'rgba(128,108,74,.66)',
      wood:[.15,.28,.13], waterDeep:[.07,.19,.26], waterShallow:[.17,.31,.30],
      cliff:[.52,.38,.28], cliffDark:[.28,.21,.17], skirtLow:[.19,.30,.18], skirtHigh:[.60,.45,.34],
      skyTop:[.20,.38,.68], skyMid:[.70,.76,.76], skyBot:[.92,.86,.74], mtnFar:[.48,.56,.62], mtnNear:[.30,.36,.32],
      sunDir:[-.54,-.54,.66], sunCol:[1.28,1.10,.86], ambCol:[.34,.44,.56]
    },
    wetland:{
      grass:[62,90,50], dry:[114,110,70], forest:[26,46,30], rock:[96,94,82], bank:[102,102,78],
      fields:['#5a7446','#76824c','#466446','#5e6e48'], hedge:'#78845e', road:'rgba(112,104,78,.64)',
      wood:[.14,.26,.16], waterDeep:[.07,.18,.23], waterShallow:[.16,.29,.29],
      cliff:[.40,.40,.36], cliffDark:[.23,.24,.23], skirtLow:[.19,.29,.23], skirtHigh:[.46,.47,.44],
      skyTop:[.28,.41,.58], skyMid:[.66,.73,.74], skyBot:[.86,.86,.80], mtnFar:[.46,.54,.58], mtnNear:[.30,.38,.36],
      sunDir:[-.54,-.54,.66], sunCol:[1.18,1.08,.94], ambCol:[.38,.47,.55]
    },
    desert:{
      grass:[164,132,84], dry:[186,144,92], forest:[88,90,48], rock:[156,102,64], bank:[152,126,86],
      fields:['#aa8c54','#be9c60','#7e7e48','#987848'], hedge:'#a69066', road:'rgba(156,126,84,.66)',
      wood:[.30,.28,.16], waterDeep:[.10,.24,.28], waterShallow:[.22,.36,.34],
      cliff:[.62,.40,.26], cliffDark:[.35,.23,.16], skirtLow:[.50,.38,.26], skirtHigh:[.72,.48,.33],
      skyTop:[.26,.44,.70], skyMid:[.82,.77,.66], skyBot:[.98,.86,.70], mtnFar:[.64,.57,.52], mtnNear:[.48,.38,.30],
      sunDir:[-.54,-.54,.66], sunCol:[1.36,1.12,.84], ambCol:[.38,.44,.52]
    },
    snow:{
      grass:[198,208,218], dry:[104,98,86], forest:[44,62,56], rock:[72,78,90], bank:[88,90,86],
      fields:['#a8b2ae','#bcc4c0','#869690','#9e9c92'], hedge:'#c2ccd4', road:'rgba(104,98,86,.58)',
      wood:[.13,.22,.19], waterDeep:[.06,.14,.23], waterShallow:[.14,.24,.32],
      cliff:[.34,.38,.45], cliffDark:[.18,.21,.28], skirtLow:[.54,.62,.72], skirtHigh:[.88,.92,.96],
      skyTop:[.20,.33,.54], skyMid:[.62,.72,.82], skyBot:[.86,.90,.95], mtnFar:[.46,.56,.68], mtnNear:[.30,.38,.48],
      sunDir:[-.54,-.54,.66], sunCol:[1.24,1.18,1.16], ambCol:[.36,.46,.62]
    }
  };
  function palette(w){return palettes[w&&w.snow?'snow':(w&&w.biome)]||palettes.plain;}

  function bake(w){
    if(w.atlas)return w.atlas;
    const P=palette(w),c=document.createElement('canvas');
    c.width=2048;c.height=Math.round(2048*w.h/w.w);
    const ctx=c.getContext('2d');
    const small=document.createElement('canvas');
    small.width=1024;small.height=Math.round(1024*w.h/w.w);
    const sc=small.getContext('2d'),data=sc.createImageData(small.width,small.height);
    const sw=small.width,sh=small.height;

    for(let y=0;y<sh;y++)for(let x=0;x<sw;x++){
      const wx=(x+.5)/sw*w.w,wy=(y+.5)/sh*w.h,z=w.heightAt(wx,wy);
      const nMacro=T.noise(wx/2400,wy/2400,w.seed);
      const nMid=T.noise(wx/720,wy/720,w.seed+9);
      const nFine=T.noise(wx/210,wy/210,w.seed+21);
      const fbm=nMacro*.54+nMid*.30+nFine*.16;

      const zx=w.heightAt(wx+90,wy)-w.heightAt(wx-90,wy);
      const zy=w.heightAt(wx,wy+90)-w.heightAt(wx,wy-90);
      const slope=Math.min(1,Math.hypot(zx,zy)/78);

      const forest=w.forestAt(wx,wy);
      const bankWob=(nMid-.5)*190+(nFine-.5)*75;
      const rDist=w.riverInfo(wx,wy).distance-w.riverW*.5+bankWob;
      const seaD=w.seaDepth(wx,wy);
      const bankW=Math.max(
        rDist<420?Math.max(0,1-Math.max(0,rDist)/420):0,
        seaD>-360?Math.max(0,Math.min(1,(seaD+360)/360)):0
      );

      // Realistic multi-tone earth & meadow turf (organic dry-grass ridges, lush mossy hollows, loamy soil)
      const dry=Math.min(.92,Math.max(0,(fbm-.32)*1.50)+(z>175?(z-175)/420:0));
      let r=P.grass[0]*(1-dry)+P.dry[0]*dry;
      let g=P.grass[1]*(1-dry)+P.dry[1]*dry;
      let b=P.grass[2]*(1-dry)+P.dry[2]*dry;

      if(forest){
        const fm=.62+nFine*.24;
        r=r*(1-fm)+P.forest[0]*fm;
        g=g*(1-fm)+P.forest[1]*fm;
        b=b*(1-fm)+P.forest[2]*fm;
      }

      // Exposed sandstone/slate rock only on genuinely steeper ridges (keeps meadows lush and natural)
      if(slope>.22){
        const rk=Math.min(.92,(slope-.22)*1.95);
        r=r*(1-rk)+P.rock[0]*rk;
        g=g*(1-rk)+P.rock[1]*rk;
        b=b*(1-rk)+P.rock[2]*rk;
      }

      if(w.snow&&z>115&&slope<.42){
        const sn=Math.min(.88,(z-115)/240);
        r=r*(1-sn)+226*sn; g=g*(1-sn)+233*sn; b=b*(1-sn)+242*sn;
      }

      // Natural eroded wet-mud, shingle gravel & reed-marsh riverbanks
      if(bankW>.02){
        const wetEdge=bankW>.58?(bankW-.58)/.42:0;
        const bk=bankW*.82;
        r=r*(1-bk)+P.bank[0]*bk;
        g=g*(1-bk)+P.bank[1]*bk;
        b=b*(1-bk)+P.bank[2]*bk;
        if(wetEdge>0){const damp=wetEdge*(.38+.14*nFine);r*=1-damp;g*=1-damp*.96;b*=1-damp*.86;}
      }

      const ao=Math.min(1.06,Math.max(.76,.86+Math.min(z,280)/1150));
      const grain=.91+nFine*.18;
      const k=(y*sw+x)*4;
      data.data[k]=Math.max(0,Math.min(255,r*ao*grain));
      data.data[k+1]=Math.max(0,Math.min(255,g*ao*grain));
      data.data[k+2]=Math.max(0,Math.min(255,b*ao*grain));
      data.data[k+3]=255;
    }
    sc.putImageData(data,0,0);
    ctx.imageSmoothingEnabled=true;
    ctx.drawImage(small,0,0,c.width,c.height);

    ctx.save();
    ctx.scale(c.width/w.w,c.height/w.h);
    const Q=T.rng(w.seed^0x3e53c7c9);

    // Subtle terraced rice/wheat paddies with soft organic earth bunds
    for(const f of w.fields){
      ctx.fillStyle='rgba(28,22,12,.12)';
      ctx.fillRect(f.x-f.w/2+12,f.y-f.h/2+16,f.w,f.h);
      ctx.globalAlpha=0.72;
      ctx.fillStyle=P.fields[f.style%P.fields.length];
      ctx.fillRect(f.x-f.w/2,f.y-f.h/2,f.w,f.h);
      ctx.globalAlpha=1;
      ctx.lineWidth=6;
      ctx.strokeStyle='rgba(44,36,18,.18)';
      ctx.beginPath();
      for(let i=1;i<f.rows;i++){const yy=f.y-f.h/2+f.h*i/f.rows;ctx.moveTo(f.x-f.w/2+18,yy);ctx.lineTo(f.x+f.w/2-18,yy);}
      ctx.stroke();
      ctx.strokeStyle=P.hedge;
      ctx.lineWidth=14;
      ctx.strokeRect(f.x-f.w/2,f.y-f.h/2,f.w,f.h);
    }

    // Worn earthen military roads with feathered gravel verges, dual wagon ruts & subtle grass median
    function smoothRoad(points,off){
      ctx.beginPath();ctx.moveTo(points[0].x+(off||0),points[0].y);
      for(let i=1;i<points.length-1;i++){
        const mx=(points[i].x+points[i+1].x)*.5+(off||0),my=(points[i].y+points[i+1].y)*.5;
        ctx.quadraticCurveTo(points[i].x+(off||0),points[i].y,mx,my);
      }
      ctx.lineTo(points[points.length-1].x+(off||0),points[points.length-1].y);
    }
    ctx.lineCap='round';ctx.lineJoin='round';
    for(const rd of w.roads){
      smoothRoad(rd.pts,0);ctx.strokeStyle='rgba(52,42,26,.14)';ctx.lineWidth=rd.width+155;ctx.stroke();
      smoothRoad(rd.pts,0);ctx.strokeStyle='rgba(96,82,56,.22)';ctx.lineWidth=rd.width+62;ctx.stroke();
      smoothRoad(rd.pts,0);ctx.strokeStyle=P.road;ctx.lineWidth=rd.width*.84;ctx.stroke();
      smoothRoad(rd.pts,-rd.width*.20);ctx.strokeStyle='rgba(54,42,26,.28)';ctx.lineWidth=rd.width*.14;ctx.stroke();
      smoothRoad(rd.pts, rd.width*.20);ctx.strokeStyle='rgba(54,42,26,.28)';ctx.lineWidth=rd.width*.14;ctx.stroke();
      if(!w.snow){smoothRoad(rd.pts,0);ctx.setLineDash([74,92]);ctx.strokeStyle='rgba(76,88,42,.20)';ctx.lineWidth=rd.width*.16;ctx.stroke();ctx.setLineDash([]);}
    }

    // Organic ground mottling: wild grass clumps, damp soil hollows & exposed loam speckles
    for(let i=0;i<36000;i++){
      const x=Q()*w.w,y=Q()*w.h;
      ctx.fillStyle=i%9===0?'rgba(182,154,96,.10)':i%3===0?'rgba(24,38,18,.15)':i%2?'rgba(92,76,46,.11)':'rgba(48,60,28,.12)';
      ctx.fillRect(x,y,10+Q()*34,5+Q()*16);
    }

    // Sun-aligned directional ambient ground shadows anchoring trees, scrub & boulders (sun from -x,-y → cast toward +x,+y)
    for(const p of w.props){
      if(p.kind==='bush'){
        ctx.fillStyle='rgba(12,18,10,.18)';
        ctx.beginPath();ctx.ellipse(p.x+p.size*.24,p.y+p.size*.22,p.size*.82,p.size*.58,.78,0,Math.PI*2);ctx.fill();
        continue;
      }
      ctx.fillStyle=p.kind==='tree'?(w.snow?'rgba(22,32,48,.24)':'rgba(12,20,10,.30)'):'rgba(20,18,14,.28)';
      ctx.beginPath();ctx.ellipse(p.x+p.size*.38,p.y+p.size*.34,p.size*1.02,p.size*.62,.78,0,Math.PI*2);ctx.fill();
    }
    ctx.restore();
    w.atlas=c;
    return c;
  }

  // Authentic TW:3K Ivory Rice-Paper Ink-Wash Topographic Minimap (宣纸水墨舆图)
  function bakeParchmentMinimap(w){
    if(w.parchmentMap)return w.parchmentMap;
    const c=document.createElement('canvas');
    c.width=480;c.height=Math.round(480*w.h/w.w);
    const ctx=c.getContext('2d');
    const mw=c.width,mh=c.height;
    const img=ctx.createImageData(mw,mh);
    let maxH=1;
    for(let i=0;i<w.heights.length;i++)if(w.heights[i]>maxH)maxH=w.heights[i];

    for(let y=0;y<mh;y++)for(let x=0;x<mw;x++){
      const wx=(x+.5)/mw*w.w,wy=(y+.5)/mh*w.h;
      const h=w.heightAt(wx,wy);
      const hx=w.heightAt(wx+110,wy)-w.heightAt(wx-110,wy);
      const hy=w.heightAt(wx,wy+110)-w.heightAt(wx,wy-110);
      const shade=Math.max(-.32,Math.min(.18,(-hx*.62-hy*.58)/185));
      const paper=T.noise(wx/680,wy/680,w.seed+91);

      let r=239+(paper-.5)*11+shade*82;
      let g=234+(paper-.5)*10+shade*78;
      let b=222+(paper-.5)*10+shade*72;

      const band=(h/135)%1;
      if(h>90&&(band<.045||band>.955)){r-=20;g-=20;b-=19;}
      if(h>165){
        const rk=Math.min(.48,(h-165)/Math.max(320,maxH));
        r=r*(1-rk)+110*rk;g=g*(1-rk)+106*rk;b=b*(1-rk)+98*rk;
      }
      if(w.forestAt(wx,wy)){
        const fk=.26+.14*T.noise(wx/250,wy/250,w.seed+31);
        r=r*(1-fk)+118*fk;g=g*(1-fk)+126*fk;b=b*(1-fk)+108*fk;
      }
      const k=(y*mw+x)*4;
      img.data[k]=Math.max(0,Math.min(255,r));
      img.data[k+1]=Math.max(0,Math.min(255,g));
      img.data[k+2]=Math.max(0,Math.min(255,b));
      img.data[k+3]=255;
    }
    ctx.putImageData(img,0,0);

    ctx.save();
    ctx.scale(mw/w.w,mh/w.h);
    ctx.lineCap='round';ctx.lineJoin='round';

    for(const rd of w.roads){
      ctx.beginPath();rd.pts.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));
      ctx.strokeStyle=rd.main?'rgba(146,128,98,.58)':'rgba(156,140,112,.36)';
      ctx.lineWidth=rd.main?220:130;ctx.stroke();
    }
    if(w.river.length){
      ctx.beginPath();w.river.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));
      ctx.strokeStyle='rgba(152,182,196,.48)';ctx.lineWidth=w.riverW+220;ctx.stroke();
      ctx.strokeStyle='rgba(168,198,210,.95)';ctx.lineWidth=w.riverW;ctx.stroke();
    }
    for(const side of ['leftX','rightX'])if(w.coast[side]!=null){
      ctx.fillStyle='rgba(154,186,202,.88)';ctx.beginPath();const outer=side==='leftX'?0:w.w;ctx.moveTo(outer,0);
      for(let y=0;y<=w.h;y+=w.h/48)ctx.lineTo(w.coastX(side,y),y);ctx.lineTo(outer,w.h);ctx.closePath();ctx.fill();
    }
    for(const b of w.crossings){
      ctx.strokeStyle=b.kind==='bridge'?'#644e34':'#dcd2be';
      ctx.lineWidth=b.kind==='bridge'?b.width*1.05:b.width*.72;
      ctx.beginPath();
      ctx.moveTo(b.x+b.ty*b.length*.55,b.y-b.tx*b.length*.55);
      ctx.lineTo(b.x-b.ty*b.length*.55,b.y+b.tx*b.length*.55);
      ctx.stroke();
    }
    for(const h of w.hamlets){
      ctx.fillStyle='rgba(92,80,62,.62)';
      ctx.beginPath();ctx.arc(h.x,h.y,360,0,Math.PI*2);ctx.fill();
    }
    ctx.restore();

    const vg=ctx.createRadialGradient(mw*.5,mh*.5,mw*.36,mw*.5,mh*.5,mw*.74);
    vg.addColorStop(0,'rgba(110,92,66,0)');
    vg.addColorStop(1,'rgba(64,50,34,.18)');
    ctx.fillStyle=vg;ctx.fillRect(0,0,mw,mh);

    w.parchmentMap=c;
    return c;
  }

  function drawMap(ctx,w){
    ctx.drawImage(bake(w),0,0,w.w,w.h);
    ctx.save();ctx.lineCap='round';ctx.lineJoin='round';
    if(w.river.length){
      const P=palette(w);
      ctx.beginPath();w.river.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));
      ctx.strokeStyle='rgb('+P.waterShallow.map(v=>Math.round(v*255)).join(',')+')';ctx.lineWidth=w.riverW+60;ctx.stroke();
      ctx.strokeStyle='rgb('+P.waterDeep.map(v=>Math.round(v*255)).join(',')+')';ctx.lineWidth=w.riverW;ctx.stroke();
    }
    for(const side of ['leftX','rightX'])if(w.coast[side]!=null){ctx.fillStyle='#244858';ctx.beginPath();const outer=side==='leftX'?0:w.w;ctx.moveTo(outer,0);for(let y=0;y<=w.h;y+=w.h/64)ctx.lineTo(w.coastX(side,y),y);ctx.lineTo(outer,w.h);ctx.closePath();ctx.fill();}
    for(const b of w.crossings){ctx.strokeStyle=b.kind==='bridge'?'#9c8660':'#768a84';ctx.lineWidth=b.width;ctx.beginPath();ctx.moveTo(b.x+b.ty*b.length/2,b.y-b.tx*b.length/2);ctx.lineTo(b.x-b.ty*b.length/2,b.y+b.tx*b.length/2);ctx.stroke();}
    ctx.restore();
  }

  // Photorealistic PBR-inspired TW:3K GPU terrain shader: per-pixel bump micro-normals, fractured cliffs, drifting cloud shadows & ACES Filmic grading
  const vertex=`attribute vec3 aPos,aNrm;attribute vec2 aUV;uniform mat4 uMVP;varying vec2 vUV;varying vec3 vN,vW;${S.vertexDecl}
    void main(){vUV=aUV;vN=aNrm;vW=aPos;vShadow0=uShadow0*vec4(aPos,1.0);vShadow1=uShadow1*vec4(aPos,1.0);gl_Position=uMVP*vec4(aPos,1.0);}`;
  const fragment=`precision highp float;varying vec2 vUV;varying vec3 vN,vW;uniform sampler2D uTex,uDetail;uniform vec2 uCam;uniform vec3 uSun,uSky;uniform float uModern,uFn,uFf,uTime;${S.fragmentDecl}
    vec3 aces(vec3 x){return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0);}
    void main(){
      vec3 gN=normalize(vN),L=normalize(uSun);
      float dist=distance(vW.xy,uCam);
      float nearF=1.0-smoothstep(1400.0,14000.0,dist);
      float closeF=1.0-smoothstep(500.0,5200.0,dist);
      vec3 tex=texture2D(uTex,vUV).rgb;
      float isSnow=smoothstep(.64,.76,tex.b)*smoothstep(.60,.74,tex.r);

      // Lean 4-tap world-space detail sampling (cuts GPU texture bandwidth 3x while preserving crisp close-up relief!)
      vec4 sMacro=texture2D(uDetail,vW.xy*.00072);
      vec4 sMid=texture2D(uDetail,vW.xy*.0032);
      vec4 sFine=texture2D(uDetail,vW.xy*.0155);
      vec4 sBumpX=texture2D(uDetail,(vW.xy+vec2(14.0,0.0))*.0075);
      vec4 sBumpY=texture2D(uDetail,(vW.xy+vec2(0.0,14.0))*.0075);

      float slope=clamp(1.0-gN.z,0.0,1.0);
      float cliffW=smoothstep(.20,.44,slope)*uModern;
      float hC=sMid.r*.52+sFine.g*.48+sMid.b*cliffW*.55;
      float hX=sBumpX.r*.52+sBumpX.g*.48+sBumpX.b*cliffW*.55;
      float hY=sBumpY.r*.52+sBumpY.g*.48+sBumpY.b*cliffW*.55;
      float bumpAmt=(mix(.72,1.22,cliffW)*nearF+mix(.22,.54,cliffW)*(1.0-nearF))*uModern;
      vec3 N=normalize(gN+vec3((hC-hX)*bumpAmt,(hC-hY)*bumpAmt,0.0));

      float grainMix=(sMacro.r-.5)*.24+(sMid.g-.5)*.28+(sFine.g-.5)*.38*nearF+(sFine.a-.5)*.24*closeF;
      float dryPatch=smoothstep(.32,.72,sMacro.r*.68+sMid.r*.32);
      vec3 dryTint=mix(vec3(1.12,.97,.78),vec3(.96,.98,1.02),isSnow);
      vec3 lushTint=mix(vec3(.82,.94,.76),vec3(.90,.95,1.04),isSnow);
      tex=tex*mix(lushTint,dryTint,dryPatch)*(1.0+grainMix);

      float rockCrack=smoothstep(.12,.58,sMid.b*.62+sFine.b*.38);
      float dipLayer=fract((vW.z+sMacro.r*220.0+sMid.r*75.0)*.0042);
      dipLayer=1.0-abs(dipLayer*2.0-1.0);
      vec3 cliffLit=mix(vec3(.56,.38,.27),vec3(.42,.46,.54),isSnow);
      vec3 cliffCrv=mix(vec3(.24,.17,.13),vec3(.19,.22,.29),isSnow);
      vec3 cliffCol=mix(cliffCrv,cliffLit,clamp(rockCrack*.65+dipLayer*.42,0.0,1.0))*(.82+.34*sFine.b);
      float mossLedge=(1.0-isSnow)*smoothstep(.54,.82,sMid.r)*(1.0-smoothstep(.20,.42,slope));
      cliffCol=mix(cliffCol,vec3(.24,.34,.18),mossLedge*.45);
      vec3 albedo=mix(tex,cliffCol,cliffW*.92);

      float wetShore=(1.0-smoothstep(14.0,56.0,vW.z))*uModern;
      albedo=mix(albedo,albedo*mix(vec3(.58,.56,.50),vec3(.78,.74,.64),sFine.b*.5+sFine.a*.5),wetShore*.58);

      // Zero-extra-tap drifting cloud shadows using trig-warped macro field
      float clRaw=sin(vW.x*.00042+uTime*.045+sMacro.r*3.2)*cos(vW.y*.00038-uTime*.025+sMacro.g*2.4)*.5+.5;
      float cloudSh=1.0-smoothstep(.54,.86,clRaw)*.28*uModern;

      float ndl=max(dot(N,L),0.0);
      float sh=landscapeShadow()*cloudSh;
      vec3 V=normalize(vec3(uCam.x-vW.x,uCam.y-vW.y,max(700.0,dist*.68)));
      vec3 H=normalize(L+V);
      float ndh=max(dot(N,H),0.0),ndv=max(dot(N,V),0.0);

      float wetSpec=wetShore*pow(ndh,42.0)*.42*sh;
      float snowSparkle=isSnow*smoothstep(.76,.96,sFine.a)*pow(ndh,28.0)*.46*sh*closeF;
      float grassVelvet=(1.0-cliffW)*(1.0-isSnow)*pow(1.0-ndv,3.2)*max(dot(gN,L)+.3,0.0)*.14*sh;

      vec3 sunCol=mix(vec3(1.32,1.10,.82),vec3(1.24,1.18,1.16),isSnow);
      vec3 skyAmb=mix(vec3(.24,.31,.42),vec3(.30,.40,.58),isSnow);
      vec3 gndBounce=mix(vec3(.20,.18,.13),vec3(.24,.28,.34),isSnow);
      vec3 hemi=mix(gndBounce,skyAmb,clamp(N.z*.5+.5,0.0,1.0));
      vec3 col=albedo*(hemi+sunCol*(ndl*sh*.96))+sunCol*(wetSpec+snowSparkle)+albedo*vec3(.45,.40,.22)*grassVelvet;

      float fog=smoothstep(uFn*.80,uFf*1.04,dist)*(.66*uModern+.14);
      float valleyMist=(1.0-smoothstep(24.0,680.0,vW.z))*smoothstep(uFn*.36,uFf*.86,dist)*.24*uModern;
      vec3 hazeCol=mix(uSky,vec3(.96,.86,.70),.24*(1.0-isSnow));
      col=mix(col,hazeCol,clamp(fog+valleyMist,0.0,.84));
      gl_FragColor=vec4(aces(col),1.0);
    }`;

  // Tileable 256×256 4-channel micro-detail atlas: R=fbm height, G=grass/soil grain, B=cellular fractured rock, A=fine pebble/snow sparkle
  function detailTexture(gl){
    const s=256,d=new Uint8Array(s*s*4),t=gl.createTexture();
    const h2=(x,y,p)=>{let n=Math.imul(x&255,374761393)^Math.imul(y&255,668265263)^p;n=Math.imul(n^(n>>>13),1274126177);return((n^(n>>>16))>>>0)/4294967295;};
    const v2=(x,y,period,p)=>{
      const gx=(x/s)*period,gy=(y/s)*period;
      const ix=Math.floor(gx),iy=Math.floor(gy);
      const fx=gx-ix,fy=gy-iy;
      const sx=fx*fx*(3-2*fx),sy=fy*fy*(3-2*fy);
      const x0=((ix%period)+period)%period,x1=(x0+1)%period,y0=((iy%period)+period)%period,y1=(y0+1)%period;
      const a=h2(x0,y0,p),b=h2(x1,y0,p),c=h2(x0,y1,p),e=h2(x1,y1,p);
      return (a+(b-a)*sx)+((c+(e-c)*sx)-(a+(b-a)*sx))*sy;
    };
    const voronoiEdge=(x,y,cells,p)=>{
      const gx=(x/s)*cells,gy=(y/s)*cells,ix=Math.floor(gx),iy=Math.floor(gy);
      let d1=9,d2=9;
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
        const cx=((ix+dx)%cells+cells)%cells,cy=((iy+dy)%cells+cells)%cells;
        const px=ix+dx+.15+.70*h2(cx,cy,p),py=iy+dy+.15+.70*h2(cx,cy,p+71);
        const dist=Math.hypot(gx-px,gy-py);
        if(dist<d1){d2=d1;d1=dist;}else if(dist<d2)d2=dist;
      }
      return Math.min(1,Math.max(0,(d2-d1)*1.85));
    };
    for(let y=0;y<s;y++)for(let x=0;x<s;x++){
      const rFbm=v2(x,y,5,11)*.44+v2(x,y,12,37)*.32+v2(x,y,28,89)*.16+v2(x,y,64,173)*.08;
      const gGrain=v2(x,y,16,53)*.34+v2(x,y,42,107)*.36+v2(x,y,96,199)*.30;
      const bRock=voronoiEdge(x,y,10,241)*.62+voronoiEdge(x,y,24,313)*.38;
      const aSpeck=v2(x,y,64,401)*.45+h2(x,y,509)*.55;
      const k=(y*s+x)*4;
      d[k]=Math.max(0,Math.min(255,Math.round(rFbm*255)));
      d[k+1]=Math.max(0,Math.min(255,Math.round(gGrain*255)));
      d[k+2]=Math.max(0,Math.min(255,Math.round(bRock*255)));
      d[k+3]=Math.max(0,Math.min(255,Math.round(aSpeck*255)));
    }
    gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,s,s,0,gl.RGBA,gl.UNSIGNED_BYTE,d);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT);
    gl.generateMipmap(gl.TEXTURE_2D);
    return t;
  }

  function makeRenderer(gl,compile){
    const p=compile(
      `attribute vec3 aPos,aNrm,aCol;uniform mat4 uMVP;uniform vec2 uCam;varying vec3 vN,vC,vW;varying float vD;${S.vertexDecl}
        void main(){vN=aNrm;vC=aCol;vW=aPos;vD=distance(aPos.xy,uCam);vShadow0=uShadow0*vec4(aPos,1.0);vShadow1=uShadow1*vec4(aPos,1.0);gl_Position=uMVP*vec4(aPos,1.0);}`,
      `precision highp float;varying vec3 vN,vC,vW;varying float vD;uniform vec3 uSky;uniform float uFn,uFf,uTime,uWater,uSkirt;${S.fragmentDecl}
      float hash2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(hash2(i),hash2(i+vec2(1.0,0.0)),f.x),mix(hash2(i+vec2(0.0,1.0)),hash2(i+vec2(1.0,1.0)),f.x),f.y);}
      vec3 aces(vec3 x){return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0);}
      void main(){
        vec3 N=normalize(vN),L=normalize(vec3(-.54,-.54,.66));
        float sh=uSkirt>.5?1.0:landscapeShadow();
        if(uWater>.5){
          // Translucent noise-feathered riverbanks + multi-directional capillary ripples + realistic dark-slate river reflection
          float bankRaw=clamp(vN.z,0.0,1.0);
          float bankWarp=(noise2(vW.xy*.0075)-.5)*.34+(noise2(vW.xy*.024)-.5)*.14;
          float shoreDepth=clamp(bankRaw+bankWarp,0.0,1.0);
          float waterAlpha=smoothstep(0.06,0.36,shoreDepth);
          if(waterAlpha<.02)discard;
          float w1=sin(vW.x*.016+uTime*1.65+sin(vW.y*.009)*2.0)+cos(vW.y*.020-uTime*1.35);
          float w2=sin((vW.x*.85+vW.y*.55)*.048-uTime*2.4)*0.55;
          float w3=(noise2(vW.xy*.034+vec2(uTime*.75,-uTime*.45))-.5)*1.6;
          vec3 wn=normalize(vec3((w1+w2+w3)*.075,(w1-w2-w3)*.075,1.0));
          float ndl=max(dot(wn,L),0.0);
          vec3 V=normalize(vec3(0.0,.58,.81));
          vec3 H=normalize(L+V);
          float spec=pow(max(dot(wn,H),0.0),92.0)*sh*1.25+pow(max(dot(wn,H),0.0),24.0)*sh*.16;
          float fres=0.04+0.44*pow(1.0-max(dot(wn,V),0.0),3.4);
          float shallowBand=1.0-smoothstep(0.28,0.72,shoreDepth);
          float edgeFoam=smoothstep(0.08,0.22,shoreDepth)*(1.0-smoothstep(0.22,0.44,shoreDepth))*smoothstep(.15,.95,w1+w2+w3)*.34;
          vec3 reflSky=mix(uSky*0.74,vec3(.92,.84,.70),0.18);
          vec3 deepCol=vC*vec3(.78,.86,.88);
          vec3 shlCol=vec3(.20,.25,.19);
          vec3 waterBase=mix(deepCol,shlCol,shallowBand*.72)*(.46+.64*ndl*sh)+vec3(.012,.020,.022)*(w1+w2*.5);
          vec3 c=mix(waterBase,reflSky,fres*smoothstep(0.18,0.55,shoreDepth))+vec3(1.18,1.04,.84)*spec+vec3(.86,.90,.90)*edgeFoam;
          gl_FragColor=vec4(aces(mix(c,uSky,smoothstep(uFn*.85,uFf,vD)*.66)),waterAlpha*0.95);
          return;
        }
        if(uSkirt>.5){
          // Monumental Chinese Shan Shui karst spires with fractured vertical cliff strata, forest foothills & layered golden mist
          float ndl=max(dot(N,L),0.0);
          float steep=smoothstep(.18,.58,1.0-N.z);
          float cragN=noise2(vW.xy*.00065+vec2(vW.z*.0012,0.0));
          float strata=(noise2(vec2(vW.x*.00045,vW.z*.0028+cragN*2.4))-.5)*.22;
          vec3 rockCol=mix(vC,vec3(.66,.46,.35),steep*.52)*(1.0+strata);
          vec3 amb=mix(vec3(.24,.31,.42),vec3(.40,.42,.44),clamp(N.z*.5+.5,0.0,1.0));
          vec3 base=rockCol*(amb+vec3(1.26,1.05,.80)*ndl*.92);
          float valleyMist=(1.0-smoothstep(140.0,1750.0,vW.z))*.48;
          float fogK=smoothstep(uFn*.68,uFf*1.75,vD);
          vec3 mistCol=mix(uSky,vec3(.94,.85,.72),.24);
          gl_FragColor=vec4(aces(mix(base,mistCol,clamp(.14+fogK*.70+valleyMist,0.0,.92))),1.0);
          return;
        }
        // Weathered stone masonry & timber grain on bridges and static structures
        float grain=(noise2(vW.xy*.045+vec2(vW.z*.08))-.5)*.18+(noise2(vW.xy*.18)-.5)*.10;
        float mortar=smoothstep(.04,.10,abs(fract(vW.z*.048)-.5));
        float isStone=step(vC.b,vC.g)*step(.36,vC.b);
        vec3 matCol=vC*(1.0+grain)*mix(1.0,.88+.12*mortar,isStone);
        float d=max(dot(N,L),0.0);
        vec3 amb=mix(vec3(.24,.30,.38),vec3(.38,.42,.46),clamp(N.z*.5+.5,0.0,1.0));
        vec3 c=matCol*(amb+vec3(1.26,1.08,.84)*d*sh*.88);
        gl_FragColor=vec4(aces(mix(c,uSky,smoothstep(uFn*.85,uFf,vD)*.66)),1.0);
      }`
    );
    const locations={};for(const n of ['uMVP','uCam','uSky','uFn','uFf','uTime','uWater','uSkirt'])locations[n]=gl.getUniformLocation(p,n);
    const attrs=['aPos','aNrm','aCol'].map(n=>gl.getAttribLocation(p,n));let chunks=[],water=null,skirt=null,key='';
    function dispose(){for(const c of chunks)gl.deleteBuffer(c.buffer);chunks=[];if(water)gl.deleteBuffer(water.buffer);water=null;if(skirt)gl.deleteBuffer(skirt.buffer);skirt=null;key='';}
    function upload(data,center){const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.STATIC_DRAW);return{buffer,n:data.length/9,center};}
    function build(w,ex,detailed){const nextKey=w.key+':'+!!detailed;if(key===nextKey)return;dispose();key=nextKey;const batches=new Map(),P=palette(w);let current=[];
      function triangle(a,b,c,col){const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];let nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx,l=Math.hypot(nx,ny,nz)||1;nx/=l;ny/=l;nz/=l;for(const v of [a,b,c])current.push(...v,nx,ny,nz,...col);}
      function box(x,y,z,sx,sy,sz,col,rot){const c=Math.cos(rot||0),s=Math.sin(rot||0),v=[];for(const zz of [0,sz])for(const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,1]])v.push([x+a*sx*c-b*sy*s,y+a*sx*s+b*sy*c,z+zz]);for(const [a,b,c,d] of [[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]]){triangle(v[a],v[b],v[c],col);triangle(v[a],v[c],v[d],col);}}
      function crown(x,y,z,r,h,col,phase){const n=7,v=[];for(let i=0;i<n;i++){const a=i/n*Math.PI*2+phase;v.push([x+Math.cos(a)*r,y+Math.sin(a)*r,z]);}for(let i=0;i<n;i++){const j=(i+1)%n;triangle(v[i],v[j],[x-r*.12,y,z+h],col);triangle(v[j],v[i],[x,y,z-h*.32],col);}}
      function batch(x,y){const ix=Math.floor(x/3500),iy=Math.floor(y/3500),k=ix+':'+iy;if(!batches.has(k))batches.set(k,{data:[],center:{x:(ix+.5)*3500,y:(iy+.5)*3500}});current=batches.get(k).data;}
      for(const o of (detailed?[]:w.props)){batch(o.x,o.y);const z=w.heightAt(o.x,o.y)*ex,s=o.size,c=P.wood.map(v=>v*(.86+o.variant*.32));
        if(o.kind==='tree'){box(o.x,o.y,z,s*.085,s*.085,s*.8,[.28,.23,.16],o.rotation);if(w.snow){crown(o.x,o.y,z+s*.95,s*.68,s*.9,c,o.rotation);crown(o.x,o.y,z+s*1.22,s*.55,s*.62,[.78,.82,.80],o.rotation);}else{crown(o.x,o.y,z+s*.85,s*.82,s*.7,c,o.rotation);crown(o.x-s*.35,o.y+s*.16,z+s*.92,s*.53,s*.53,c.map(v=>v*1.08),o.rotation+1);}}
        else if(o.kind==='bush')crown(o.x,o.y,z+s*.18,s*.78,s*.48,c,o.rotation);
        else if(o.kind==='rock')crown(o.x,o.y,z+s*.17,s,s*.72,[.44+o.variant*.10,.41+o.variant*.08,.35+o.variant*.06],o.rotation);
        else if(o.kind==='palisade'){for(let i=-2;i<=2;i++)box(o.x+i*s*.42,o.y,z,s*.19,s*.19,s*2.1,[.39,.32,.22],0);}
        else if(o.kind==='tower'){box(o.x,o.y,z,s*.8,s*.8,s*1.8,[.46,.42,.34],0);crown(o.x,o.y,z+s*1.9,s*1.1,s*.7,[.26,.29,.30],0);}
        else if(o.kind==='house'){box(o.x,o.y,z,s,s*.66,s*.95,[.72,.65,.48],o.rotation);const roof=[.25,.28,.29],c=Math.cos(o.rotation),sn=Math.sin(o.rotation),at=(x,y,zz)=>[o.x+x*c-y*sn,o.y+x*sn+y*c,z+zz];
          const a=at(-s*1.2,-s*.85,s*.91),b=at(s*1.2,-s*.85,s*.91),cc=at(s*1.2,s*.85,s*.91),d=at(-s*1.2,s*.85,s*.91),e=at(-s*1.22,0,s*1.5),f=at(s*1.22,0,s*1.5);triangle(a,b,f,roof);triangle(a,f,e,roof);triangle(e,f,cc,roof.map(v=>v*.8));triangle(e,cc,d,roof.map(v=>v*.8));triangle(a,e,d,[.48,.41,.28]);triangle(b,cc,f,[.48,.41,.28]);
          box(o.x,o.y-s*.674,z+s*.05,s*.16,4,s*.48,[.19,.17,.12],o.rotation);
        }
      }
      // Sculpted arched Chinese stone & weathered-timber bridge with stone piers, approach abutments, and zero Z-fighting
      for(const b of w.crossings)if(b.kind==='bridge'){
        batch(b.x,b.y);
        const steps=16,ang=Math.atan2(b.tx,-b.ty),rot=ang-Math.PI/2,segLen=b.length/steps;
        for(let i=0;i<=steps;i++){
          const f=i/steps,t=(f-.5)*b.length,x=b.x-b.ty*t,y=b.y+b.tx*t;
          const arch=Math.sin(f*Math.PI)*44,zBase=w.heightAt(x,y)*ex,z=zBase+10+arch;
          const deckCol=[0.50,0.42,0.32];
          // Non-overlapping main stone/timber deck segments + raised transverse planks (eliminates coplanar Z-fighting!)
          box(x,y,z,b.width*.52,segLen*.50,16,deckCol,rot);
          box(x,y,z+16.2,b.width*.47,segLen*.28,3.2,i%2?[0.55,0.46,0.35]:[0.46,0.38,0.28],rot);
          // Stone support piers dipping into the river
          if(i===4||i===8||i===12){
            for(const s of [-0.36,0,0.36]){
              const px=x+b.tx*b.width*s,py=y+b.ty*b.width*s;
              box(px,py,zBase-30,28,34,z-zBase+34,[0.48,0.46,0.42],rot);
            }
          }
          for(const s of [-1,1]){
            const rx=x+b.tx*b.width*.49*s,ry=y+b.ty*b.width*.49*s;
            box(rx,ry,z+16,13,segLen*.49,34,[0.38,0.29,0.20],rot);
            if(i%3===0)box(rx,ry,z+15,18,18,48,[0.44,0.32,0.22],rot);
            if(i===0||i===steps){
              box(rx,ry,z-16,36,44,74,[0.52,0.50,0.46],rot);
              box(rx,ry,z+58,42,50,10,[0.44,0.42,0.38],rot);
            }
          }
        }
      }
      for(const b of batches.values())chunks.push(upload(b.data,b.center));

      // 3D Surrounding Sculpted Chinese Shan Shui Karst Mountain Horizon Skirt (sharp sunlit vertical spires & misty ridges!)
      current=[];
      const rings=[0,2600,7200,15500,27000],segs=56;
      const borderPt=(edge,u,dist)=>{
        const x0=edge===0?u*w.w:edge===1?w.w:edge===2?(1-u)*w.w:0;
        const y0=edge===0?0:edge===1?u*w.h:edge===2?w.h:(1-u)*w.h;
        const ox=edge===1?1:edge===3?-1:0,oy=edge===0?-1:edge===2?1:0;
        const diagX=(edge===0||edge===2)?(u-.5)*dist*1.32:0;
        const diagY=(edge===1||edge===3)?(u-.5)*dist*1.32:0;
        const px=x0+ox*dist+diagX,py=y0+oy*dist+diagY;
        const zEdge=w.heightAt(Math.max(0,Math.min(w.w,x0)),Math.max(0,Math.min(w.h,y0)))*ex;
        if(dist<=0)return[px,py,zEdge-4];
        const n1=T.noise(px/5200,py/5200,w.seed+77);
        const n2=T.noise(px/2100,py/2100,w.seed+131);
        const n3=T.noise(px/950,py/950,w.seed+211);
        const ridge=Math.pow(1-Math.abs(n2*2-1),1.45);
        const crag=Math.pow(1-Math.abs(n3*2-1),2.1);
        const lift=dist===2600?(240+n1*560+ridge*380)
          :dist===7200?(1100+n1*1650+ridge*1480+crag*540)
          :dist===15500?(2450+n1*2600+ridge*2550+crag*1100)
          :(3600+n1*3200+ridge*3100+crag*1250);
        if((edge===3&&w.coast.leftX!=null)||(edge===1&&w.coast.rightX!=null))return[px,py,w.waterLevel*ex-14];
        return[px,py,zEdge+lift];
      };
      const skirtCol=(z,rIdx)=>{
        const lo=P.skirtLow||[.24,.36,.22],hi=P.skirtHigh||[.68,.46,.34];
        const t=Math.max(0,Math.min(1,(z-320)/3600));
        const c=[lo[0]+(hi[0]-lo[0])*t,lo[1]+(hi[1]-lo[1])*t,lo[2]+(hi[2]-lo[2])*t];
        if(rIdx>=2){const m=rIdx===2?.22:.42;return[c[0]*(1-m)+P.mtnFar[0]*m,c[1]*(1-m)+P.mtnFar[1]*m,c[2]*(1-m)+P.mtnFar[2]*m];}
        return c;
      };
      for(let edge=0;edge<4;edge++){
        for(let r=0;r<rings.length-1;r++){
          for(let i=0;i<segs;i++){
            const u0=i/segs,u1=(i+1)/segs;
            const p00=borderPt(edge,u0,rings[r]),p10=borderPt(edge,u1,rings[r]);
            const p11=borderPt(edge,u1,rings[r+1]),p01=borderPt(edge,u0,rings[r+1]);
            const col=skirtCol((p00[2]+p10[2]+p11[2]+p01[2])*.25,r);
            triangle(p00,p10,p11,col);triangle(p00,p11,p01,col);
          }
        }
      }
      if(current.length)skirt=upload(current,{x:w.w/2,y:w.h/2});

      // Shimmering 3D river & coast water mesh with smooth shore-depth attribute in normal.z (feathers translucent organic banks!)
      current=[];
      function waterTri(a,b,c,da,db,dc,col){
        current.push(...a,0,0,da,...col,...b,0,0,db,...col,...c,0,0,dc,...col);
      }
      function riverVertex(i,f){const p=w.river[i],a=w.river[Math.max(0,i-1)],b=w.river[Math.min(w.river.length-1,i+1)],l=Math.hypot(b.x-a.x,b.y-a.y)||1;return[p.x-(b.y-a.y)/l*w.riverW*.5*f,p.y+(b.x-a.x)/l*w.riverW*.5*f,w.waterLevel*ex+2];}
      const bands=[[-1.10,-.72,0.0,0.48,P.waterShallow],[-.72,-.36,0.48,0.95,P.waterDeep],[-.36,.36,0.95,0.95,P.waterDeep],[.36,.72,0.95,0.48,P.waterDeep],[.72,1.10,0.48,0.0,P.waterShallow]];
      for(let i=0;i<w.river.length-1;i++){
        for(const [f1,f2,d1,d2,col] of bands){
          const p1=riverVertex(i,f1),p2=riverVertex(i+1,f1),p3=riverVertex(i+1,f2),p4=riverVertex(i,f2);
          waterTri(p1,p2,p3,d1,d1,d2,col);waterTri(p1,p3,p4,d1,d2,d2,col);
        }
      }
      for(const side of ['leftX','rightX'])if(w.coast[side]!=null){const left=side==='leftX';for(let i=0;i<128;i++){const y=i*w.h/128,y2=(i+1)*w.h/128,outer=left?0:w.w,z=w.waterLevel*ex,p1=[w.coastX(side,y),y,z],p2=[w.coastX(side,y2),y2,z],p3=[outer,y2,z],p4=[outer,y,z];waterTri(p1,p2,p3,0.12,0.12,1.0,P.waterDeep);waterTri(p1,p3,p4,0.12,1.0,1.0,P.waterDeep);}}
      if(current.length)water=upload(current,{x:w.w/2,y:w.h/2});
    }
    function drawMesh(m){gl.bindBuffer(gl.ARRAY_BUFFER,m.buffer);attrs.forEach((a,i)=>{gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,3,gl.FLOAT,false,36,i*12);});gl.drawArrays(gl.TRIANGLES,0,m.n);}
    function render(w,ex,mvp,cam,dist,time,detailed,shadows,pass){
      if(!w)return;build(w,ex,detailed);const P=palette(w);
      gl.useProgram(p);gl.enable(gl.DEPTH_TEST);gl.depthMask(true);gl.disable(gl.BLEND);
      gl.uniformMatrix4fv(locations.uMVP,false,mvp);gl.uniform2f(locations.uCam,cam.x,cam.y);
      gl.uniform3fv(locations.uSky,P.skyMid);gl.uniform1f(locations.uFn,dist*1.15);gl.uniform1f(locations.uFf,dist*2.9);
      gl.uniform1f(locations.uTime,time);gl.uniform1f(locations.uWater,0);gl.uniform1f(locations.uSkirt,0);
      if(shadows)shadows.bind(p);
      if(pass!=='water'){
        if(skirt){gl.uniform1f(locations.uSkirt,1);drawMesh(skirt);gl.uniform1f(locations.uSkirt,0);}
        for(const c of chunks)if(Math.hypot(c.center.x-cam.x,c.center.y-cam.y)<dist*2.6+5500)drawMesh(c);
      }
      if(water&&pass!=='static'){gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);gl.uniform1f(locations.uWater,1);drawMesh(water);gl.depthMask(true);gl.disable(gl.BLEND);}
    }
    function shadow(matrix,program){gl.useProgram(program);gl.uniformMatrix4fv(gl.getUniformLocation(program,'uMVP'),false,matrix);const a=gl.getAttribLocation(program,'aPos');for(const c of chunks){gl.bindBuffer(gl.ARRAY_BUFFER,c.buffer);gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,3,gl.FLOAT,false,36,0);gl.drawArrays(gl.TRIANGLES,0,c.n);}}
    return{render,dispose,prepare:build,shadow,get stats(){return{chunks:chunks.length,vertices:chunks.reduce((n,c)=>n+c.n,0)+(water?water.n:0)+(skirt?skirt.n:0)};}};
  }
  root.TMBattleLandscape={bake,bakeParchmentMinimap,drawMap,palette,vertex,fragment,detailTexture,makeRenderer};
})(window);
