/* Instanced articulated troop rendering. Bounded reusable upload buffers; view LOD never changes simulation. */
(function(root){'use strict';
  const A=root.TMBattleUnitAssets,S=root.TMBattleShadows,V=root.TMBattleUnitVisibility,groups={},pools=new Map(),bounds=new Map();let lastInstances={};
  function instances(units,o){
    for(const key in groups)groups[key].length=0;
    const quality=o.quality||'balanced',ex=o.EX,zoom=o.cam.zoom,now=o.now,zMul=Math.max(1,Math.min(1.8,.12/zoom));let total=0;
    function add(kind,lod,x,y,angle,scale,tint,phase,am,cf,sf){
      if(total>=8000)return;const z=ex*o.heightAt(x,y);if(cf===undefined){cf=Math.cos(angle-Math.PI/2);sf=Math.sin(angle-Math.PI/2);}if(V&&o.frustum){if(!bounds.has(kind))bounds.set(kind,V.bounds(A.generate(kind,0)));const b=bounds.get(kind);if(!V.visible(o.frustum,x+(b.x*cf+b.z*sf)*scale,y+(b.x*sf-b.z*cf)*scale,z+b.y*scale,b.r*scale))return;}
      const key=kind+':'+lod;if(!pools.has(key))pools.set(key,[]);if(!groups[key])groups[key]=[];const pool=pools.get(key),i=groups[key].length,instance=pool[i]||(pool[i]={});
      instance.x=x;instance.y=y;instance.z=z;instance.cf=cf;instance.sf=sf;instance.s=scale;instance.t=tint;instance.ph=phase;instance.am=am;groups[key].push(instance);total++;
    }
    // Commanders first: the global visual budget may never hide a named leader behind a massed cohort.
    const sorted=units.filter(u=>u.alive&&!(u.hidden&&u.side!=='ming')).sort((a,b)=>Number(!!b._hero)-Number(!!a._hero));
    for(const u of sorted){
      if(total>=6200)break;const p=o.project(u.x,u.y);if(!o.frustum&&(p.x<-180||p.x>o.W+180||p.y<-180||p.y>o.H+300))continue;
      const kind=A.kindFor(u),distance=Math.hypot(u.x-o.cam.x,u.y-o.cam.y),head=o.project(u.x,u.y,84*zMul),pixels=Math.hypot(head.x-p.x,head.y-p.y),lod=o.impostors&&pixels<64?4:pixels<18?3:quality==='low'?2:zoom>.65&&distance<2200?0:zoom>.15&&distance<6500?1:2;
      const tint=u.emperor?[1.20,1.0,.58]:u.side==='ming'?[1.12,.80,.65]:[.58,.88,1.28],isMounted=['shock','heavy','horse','general'].includes(kind),scale=(isMounted?84/3.14:62/2.2)*zMul;
      const cf=Math.cos(u.facing-Math.PI/2),sf=Math.sin(u.facing-Math.PI/2);
      const moving=u._inMelee||u.state==='rout'||(u.tx!=null&&Math.hypot(u.x-u.tx,u.y-u.ty)>12),am=u._inMelee?.9:moving?.28:0;
      if(kind==='cannon'){const n=Math.max(1,Math.min(5,Math.round(u.soldiers/300)));for(let i=0;i<n;i++){const d=(i-(n-1)/2)*50;add(kind,lod,u.x-Math.sin(u.facing)*d,u.y+Math.cos(u.facing)*d,u.facing,38*zMul,tint,now*.005,am,cf,sf);}continue;}
      const men=u._men||[];for(let i=0;i<men.length&&total<6200;i++){const m=men[i],role=kind==='general'&&i>0?(u.emperor?'guard':'heavy'):kind;add(role,lod,m.x,m.y,u.facing,scale*(kind==='general'&&i===0?1.12:1),tint,now*.0065+(m.ph||i)*1.3,am,cf,sf);}
    }
    const tint=[.65,.65,.62];for(const list of [o.corpses||[],o.dying||[]])for(const c of list){const p=o.project(c.x,c.y);if(p.x<-160||p.x>o.W+160||p.y<-160||p.y>o.H+260)continue;add('dead',2,c.x,c.y,c.ff??c.a??c.ca??0,62/2.2*zMul,tint,0,0);}
    lastInstances={count:total,groups:Object.keys(groups).filter(k=>groups[k].length).length};return groups;
  }
  function create(gl,compile,options){
    const ext=gl.getExtension('ANGLE_instanced_arrays');if(!ext||gl.getParameter(gl.MAX_VERTEX_ATTRIBS)<8)return null;
    const vertex=`attribute vec3 aPos,aNrm,aCol,aIPos,aIParm,aITint;attribute vec2 aRole;attribute vec4 aIAnim;uniform mat4 uMVP;uniform float uBake,uMounted;varying vec3 vN,vCol,vLocal;varying float vMat,vH;${S.vertexDecl}
      vec3 rotX(vec3 p,vec3 piv,float a){float c=cos(a),s=sin(a);vec3 d=p-piv;return piv+vec3(d.x,d.y*c-d.z*s,d.y*s+d.z*c);}
      vec3 rotY(vec3 p,vec3 piv,float a){float c=cos(a),s=sin(a);vec3 d=p-piv;return piv+vec3(d.x*c+d.z*s,d.y,-d.x*s+d.z*c);}
      vec3 rotZ(vec3 p,vec3 piv,float a){float c=cos(a),s=sin(a);vec3 d=p-piv;return piv+vec3(d.x*c-d.y*s,d.x*s+d.y*c,d.z);}
      void main(){vec3 p=aPos,n=aNrm;float part=aRole.x,sw=aIAnim.x,amb=aIAnim.y;vMat=aRole.y;vH=aPos.y;vLocal=aPos;
        float live=1.0-step(0.5,uBake);
        float cw=live*aIAnim.z;
        float am=mix(abs(sw),aIAnim.w,live);
        float isMelee=smoothstep(0.45,0.75,am);
        float isMove=smoothstep(0.05,0.22,am)*(1.0-isMelee);
        float mnt=step(0.5,uMounted);
        float yOff=mnt*0.92;
        // Snappy non-linear combat strike wave (fast lunge, crisp wind-up & recovery!)
        float strike=sign(sw)*pow(abs(sw)+1e-4,0.72);
        // 1. Human legs: hip-pivoted stride + knee flexion on foot; stirrup grip flex when mounted!
        if(part>.5&&part<2.5){
          float side=(part<1.5)?1.0:-1.0;
          float ang=side*sw*mix(1.45,0.48,isMelee)*mix(1.0,0.14,mnt);
          p=rotX(p,vec3(0.0,1.02+yOff,0.0),ang);
          n=rotX(n,vec3(0.0),ang);
          float kneeMask=(1.0-smoothstep(0.42,0.68,aPos.y-yOff))*(1.0-mnt);
          float lift=max(0.0,side*cw)*mix(0.06,0.16,isMove)*kneeMask;
          p.y+=lift;p.z+=lift*0.55;
        }
        // 2. Left arm / Shield / Bow: shoulder-pivoted shield bash in melee or natural counter-swing on march!
        if(part>2.5&&part<3.5){
          float shA=mix(sw*0.95,-strike*0.44+0.18,isMelee)*mix(1.0,0.55,mnt);
          p=rotX(p,vec3(-0.26,1.50+yOff,0.0),shA);
          n=rotX(n,vec3(0.0),shA);
        }
        // 3. Right arm / Weapon: true shoulder-pivoted overhead chop / spear thrust + inward slash!
        if(part>3.5&&part<4.5){
          float wPitch=mix(-sw*0.95,strike*0.86,isMelee)*mix(1.0,0.72,mnt);
          float wYaw=strike*0.36*isMelee;
          vec3 shPiv=vec3(0.26,1.50+yOff,0.0);
          p=rotX(p,shPiv,wPitch);
          p=rotY(p,shPiv,wYaw);
          n=rotX(n,vec3(0.0),wPitch);
          n=rotY(n,vec3(0.0),wYaw);
        }
        // 4. Spine/Upper-body dynamic twist & lunge (exact waist height for both foot and mounted riders!)
        float upper=smoothstep(0.96+yOff,1.16+yOff,aPos.y)*(1.0-step(5.5,part));
        if(upper>0.01&&vMat<2.5){
          float torsoY=mix(sw*0.26,strike*0.34,isMelee);
          float torsoX=mix(0.06*isMove,max(0.0,strike)*0.18,isMelee)+amb*0.022*live+mnt*(0.08*isMove);
          vec3 wPiv=vec3(0.0,1.02+yOff,0.0);
          vec3 pt=rotY(rotX(p,wPiv,torsoX),wPiv,torsoY);
          p=mix(p,pt,upper);
          n=normalize(mix(n,rotY(rotX(n,vec3(0.0),torsoX),vec3(0.0),torsoY),upper));
        }
        // 5. Warhorse 4-beat pivoted gallop legs + body pitch rock + arched neck nod!
        if(part>5.5&&part<7.5){
          float side=(part<6.5)?1.0:-1.0;
          float isFront=step(aPos.z,0.05);
          vec3 piv=mix(vec3(0.0,1.08,0.48),vec3(0.0,1.06,-0.42),isFront);
          float gAng=side*sw*mix(-1.65,1.85,isFront)*mix(1.0,0.62,isMelee);
          p=rotX(p,piv,gAng);
          n=rotX(n,vec3(0.0),gAng);
          p.y+=max(0.0,side*cw)*0.14*(1.0-smoothstep(0.25,0.75,aPos.y));
        }
        if(vMat>2.5&&part<0.5){
          float rock=cw*mix(0.08,0.16,isMove)+amb*0.018*live;
          p=rotX(p,vec3(0.0,1.04,0.06),rock);
          n=rotX(n,vec3(0.0),rock);
          float neckM=(1.0-smoothstep(-0.52,-0.34,aPos.z))*smoothstep(1.12,1.38,aPos.y);
          if(neckM>0.01){
            float nod=(sw*0.28+amb*0.06*live)*neckM;
            p=rotX(p,vec3(0.0,1.22,-0.40),nod);
            n=rotX(n,vec3(0.0),nod);
          }
        }
        // 6. Living billowing capes, helmet tassels, lance pennons, pheasant plumes & horse tails!
        if(part>7.5&&part<8.5){
          float drape=clamp(max(0.0,aPos.z)+max(0.0,1.5-aPos.y)*0.55,0.15,1.4);
          float wind=amb*0.11+sw*0.12;
          p.x+=wind*drape;
          p.z+=abs(wind)*0.08*drape;
          p.y+=sin(amb*3.1+aPos.x*4.0)*0.03*drape;
        }
        // 7. Cannon wheel rotation around exact axle (0.44, 0.15)
        if(part>8.5){vec2 yz=p.yz-vec2(.44,.15);p.yz=mat2(aIAnim.z,-aIAnim.w,aIAnim.w,aIAnim.z)*yz+vec2(.44,.15);}
        // Natural stride bounce & breathing
        float bounce=abs(sw)*mix(0.07,0.16,isMove)+amb*0.012*live*step(0.9,aPos.y);
        p.y+=min(bounce,uBake>.5?0.07:0.14);
        float cf=aIParm.x,sf=aIParm.y;vec3 mp=vec3(p.x,-p.z,p.y)*aIParm.z,mn=vec3(n.x,-n.z,n.y),wp=vec3(mp.x*cf-mp.y*sf,mp.x*sf+mp.y*cf,mp.z)+aIPos;
        vN=vec3(mn.x*cf-mn.y*sf,mn.x*sf+mn.y*cf,mn.z);vCol=aCol;
        if(uBake<.5&&vMat>.5&&vMat<1.5){
          float lum=dot(aCol,vec3(.299,.587,.114));
          vec3 dye=(aITint.r>1.15&&aITint.g>.92)?vec3(.68,.46,.14):(aITint.r>aITint.b)?vec3(.48,.11,.08):vec3(.13,.22,.35);
          float silkBoost=smoothstep(.88,.98,lum)*.42;
          vCol=dye*(.32+1.02*lum+silkBoost);
        }
        vShadow0=uShadow0*vec4(wp,1.0);vShadow1=uShadow1*vec4(wp,1.0);gl_Position=uMVP*vec4(wp,1.0);}`;
    const fragment=`precision highp float;varying vec3 vN,vCol,vLocal;varying float vMat,vH;${S.fragmentDecl}
      vec3 aces(vec3 x){return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0);}
      void main(){vec3 N=normalize(vN);if(!gl_FrontFacing)N=-N;vec3 L=normalize(vec3(-.54,-.54,.66));vec3 V=normalize(vec3(0.0,.58,.81));vec3 H=normalize(L+V);
      float shade=landscapeShadow();
      float groundAO=.54+.48*smoothstep(0.0,1.30,vH);
      vec3 albedo=vCol;
      // Procedural per-pixel micro-craftsmanship: lamellar iron armor scales (山文甲), woven linen cloth, rattan shield & dusty boot weathering!
      float dust=(1.0-smoothstep(.04,.66,vH))*.26;
      if(vMat>.5&&vMat<1.5){
        float weave=sin(vLocal.y*85.0)*cos((vLocal.x+vLocal.z)*75.0)*.055;
        float stitch=sin(vLocal.y*26.0+vLocal.x*18.0)*.04;
        albedo*=(1.0+weave+stitch);
        albedo=mix(albedo,vec3(.28,.24,.18),dust);
      }else if(vMat>1.5&&vMat<2.5){
        // Overlapping lamellar scale relief on torso/barding (y 0.65..1.55)
        float isArmor=smoothstep(.60,.70,vLocal.y)*(1.0-smoothstep(1.56,1.66,vLocal.y));
        float row=fract(vLocal.y*15.5);
        float col=fract((vLocal.x+vLocal.z*0.7)*14.0+floor(vLocal.y*15.5)*.5);
        float plateEdge=smoothstep(.05,.16,row)*smoothstep(.06,.18,col);
        float scaleTone=mix(1.0,.68+.38*plateEdge,isArmor);
        albedo*=scaleTone;
        N=normalize(N+vec3((col-.5)*.16,(row-.5)*.18,0.0)*isArmor);
      }else if(vMat<.5){
        float grain=sin(vLocal.y*52.0+vLocal.x*34.0)*.06;
        albedo*=(1.0+grain);
        albedo=mix(albedo,vec3(.26,.22,.16),dust*.85);
      }else{
        float coat=sin((vLocal.z+vLocal.y)*36.0)*.05;
        albedo*=(1.0+coat);
      }
      float light=max(dot(N,L),0.0),ndv=max(dot(N,V),0.0),ndh=max(dot(N,H),0.0);
      float rim=pow(1.0-ndv,2.8);
      vec3 hemi=mix(vec3(.18,.17,.16),vec3(.32,.38,.48),clamp(N.z*.5+.5,0.0,1.0));
      vec3 color=albedo*groundAO*(hemi+vec3(1.24,1.06,.82)*light*.90*shade);
      if(vMat>.5&&vMat<1.5){color+=albedo*vec3(.32,.28,.22)*rim*.38*shade;}
      else if(vMat>1.5&&vMat<2.5){
        // Tight forged-iron & steel specular glints (kills Stormtrooper white-plastic wash!)
        float spec=pow(ndh,68.0)*.72+pow(ndh,20.0)*.14;
        vec3 refl=mix(vec3(.18,.22,.28),vec3(.78,.68,.52),clamp(N.z*.5+.5,0.0,1.0))*rim*.22;
        color+=mix(vec3(.88,.90,.94),albedo*2.2,.40)*spec*shade+refl;
      }else if(vMat>2.5){
        color+=vec3(.44,.35,.26)*pow(ndh,28.0)*.24*shade+vec3(.28,.24,.20)*rim*.14;
      }else{
        color+=vec3(.92,.82,.68)*rim*.10*shade;
      }
      gl_FragColor=vec4(aces(color),1.0);}`;
    const sprites=options&&options.software&&root.TMBattleImpostors?root.TMBattleImpostors.create(gl,compile,A,S,vertex):null;
    const program=compile(vertex,fragment),attributes={},meshes=new Map(),buffers=new Map();for(const n of ['aPos','aNrm','aCol','aRole','aIPos','aIParm','aITint','aIAnim'])attributes[n]=gl.getAttribLocation(program,n);
    const mvpLoc=gl.getUniformLocation(program,'uMVP'),mountedLoc=gl.getUniformLocation(program,'uMounted');let stats={generated:true,instances:0,triangles:0,drawCalls:0,lodCounts:[0,0,0,0,0],uploads:0,bufferAllocations:0};
    function mesh(key){if(meshes.has(key))return meshes.get(key);const [kind,lod]=key.split(':'),m=A.indexed(kind,+lod),buffer=gl.createBuffer(),index=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,m.vertices,gl.STATIC_DRAW);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,index);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,m.indices,gl.STATIC_DRAW);const geo={buffer,index,count:m.count};meshes.set(key,geo);return geo;}
    function draw(groups,mvp,shadows,yaw){
      const spriteOK=sprites&&sprites.draw(groups,mvp,shadows,yaw||0);
      stats.instances=stats.triangles=stats.drawCalls=stats.uploads=0;stats.lodCounts=[0,0,0,0,0];gl.useProgram(program);gl.enable(gl.DEPTH_TEST);gl.depthMask(true);gl.disable(gl.BLEND);gl.disable(gl.CULL_FACE);gl.uniformMatrix4fv(mvpLoc,false,mvp);shadows.bind(program);
      for(const key in groups){const list=groups[key];if(!list.length||(key.endsWith(':4')&&spriteOK))continue;const geo=mesh(key.endsWith(':4')?key.slice(0,-1)+'2':key),n=list.length;let b=buffers.get(key);
        if(!b||b.capacity<n){if(b)gl.deleteBuffer(b.buffer);const capacity=Math.pow(2,Math.ceil(Math.log2(Math.max(n,16))));b={capacity,data:new Float32Array(capacity*13),buffer:gl.createBuffer()};buffers.set(key,b);gl.bindBuffer(gl.ARRAY_BUFFER,b.buffer);gl.bufferData(gl.ARRAY_BUFFER,b.data.byteLength,gl.DYNAMIC_DRAW);stats.bufferAllocations++;}
        const isCan=key.startsWith('cannon:');
        if(mountedLoc)gl.uniform1f(mountedLoc,(key.startsWith('shock:')||key.startsWith('heavy:')||key.startsWith('horse:')||key.startsWith('general:'))?1.0:0.0);
        for(let i=0;i<n;i++){const o=list[i],k=i*13,d=b.data;d[k]=o.x;d[k+1]=o.y;d[k+2]=o.z;d[k+3]=o.cf;d[k+4]=o.sf;d[k+5]=o.s;d[k+6]=o.t[0];d[k+7]=o.t[1];d[k+8]=o.t[2];d[k+9]=Math.sin(o.ph)*o.am;d[k+10]=Math.sin(o.ph*.6);d[k+11]=isCan?Math.cos(o.ph*o.am):(Math.cos(o.ph)*o.am);d[k+12]=isCan?Math.sin(o.ph*o.am):o.am;}
        gl.bindBuffer(gl.ARRAY_BUFFER,geo.buffer);for(const [name,size,offset] of [['aPos',3,0],['aNrm',3,12],['aCol',3,24],['aRole',2,36]]){const a=attributes[name];if(a<0)continue;ext.vertexAttribDivisorANGLE(a,0);gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,size,gl.FLOAT,false,44,offset);}
        gl.bindBuffer(gl.ARRAY_BUFFER,b.buffer);gl.bufferSubData(gl.ARRAY_BUFFER,0,b.data.subarray(0,n*13));for(const [name,size,offset] of [['aIPos',3,0],['aIParm',3,12],['aITint',3,24],['aIAnim',4,36]]){const a=attributes[name];if(a<0)continue;gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,size,gl.FLOAT,false,52,offset);ext.vertexAttribDivisorANGLE(a,1);}
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,geo.index);const calls=1;ext.drawElementsInstancedANGLE(gl.TRIANGLES,geo.count,gl.UNSIGNED_SHORT,0,n);for(const name of ['aIPos','aIParm','aITint','aIAnim']){const a=attributes[name];if(a<0)continue;ext.vertexAttribDivisorANGLE(a,0);gl.disableVertexAttribArray(a);}
        stats.instances+=n;stats.triangles+=geo.count/3*n*calls;stats.drawCalls+=calls;stats.lodCounts[key.endsWith(':4')?2:+key.split(':')[1]]+=n;stats.uploads+=n*52;
      }
      if(spriteOK){const s=sprites.stats;stats.instances+=s.instances;stats.triangles+=s.triangles;stats.drawCalls+=s.drawCalls;stats.lodCounts[4]=s.instances;stats.uploads+=s.uploads;}
    }
    function destroy(){if(sprites)sprites.destroy();for(const m of meshes.values()){gl.deleteBuffer(m.buffer);gl.deleteBuffer(m.index);}for(const b of buffers.values())gl.deleteBuffer(b.buffer);gl.deleteProgram(program);meshes.clear();buffers.clear();}
    return{draw,destroy,get impostorsAvailable(){return!!sprites&&sprites.available;},get stats(){return{...stats,bufferAllocations:stats.bufferAllocations+(sprites?sprites.stats.bufferAllocations:0),impostors:sprites&&sprites.stats,lodCounts:stats.lodCounts.slice(),geometryBuffers:meshes.size,instanceBuffers:buffers.size};}};
  }
  root.TMBattleUnitRenderer={create,instances,get lastInstances(){return lastInstances;}};
})(window);
