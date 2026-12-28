/* Instanced authored procedural assets: painterly TW:3K sunlit foliage, smooth subsurface glow,
 * snow-capped pines, ceramic tile roofs, and generous LOD ranges (zero blocky artifacts). */
(function(root){'use strict';
  const A=root.TMBattleAssets,S=root.TMBattleShadows;
  const alpha=`float hashLeaf(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*4375.585);}
    float noise2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
      return mix(mix(hashLeaf(i),hashLeaf(i+vec2(1.0,0.0)),f.x),mix(hashLeaf(i+vec2(0.0,1.0)),hashLeaf(i+vec2(1.0,1.0)),f.x),f.y);}
    void leafMask(){if(vMaterial>2.9&&vMaterial<3.15){vec2 v=vUV*2.0-1.0;if(dot(v,v)>1.12)discard;}}`;
  const attributes=`attribute vec3 aPos,aNrm,aCol,aIPos;attribute vec2 aUV;attribute float aMaterial;attribute vec4 aIParams;uniform mat4 uMVP;uniform vec2 uCam;varying vec2 vUV;varying vec3 vN,vCol,vWorld;varying float vMaterial,vD,vH;`;
  const transform=`float c=aIParams.x,s=aIParams.y,scale=aIParams.z;vec3 p=vec3(aPos.x*c-aPos.y*s,aPos.x*s+aPos.y*c,aPos.z)*scale+aIPos;vN=vec3(aNrm.x*c-aNrm.y*s,aNrm.x*s+aNrm.y*c,aNrm.z);vCol=aCol*(.91+aIParams.w*.18);vUV=aUV;vMaterial=aMaterial;vWorld=p*.02;vH=aPos.z;vD=distance(p.xy,uCam);gl_Position=uMVP*vec4(p,1.0);`;
  function create(gl,compile){
    const ext=gl.getExtension('ANGLE_instanced_arrays');if(!ext||gl.getParameter(gl.MAX_VERTEX_ATTRIBS)<7)return null;
    const vertex=attributes+S.vertexDecl+'void main(){'+transform+'vShadow0=uShadow0*vec4(p,1.0);vShadow1=uShadow1*vec4(p,1.0);}';
    const fragment=`precision highp float;varying vec2 vUV;varying vec3 vN,vCol,vWorld;varying float vMaterial,vD,vH;uniform vec3 uSky,uSun;uniform float uFn,uFf,uDry;${S.fragmentDecl}${alpha}
      vec3 aces(vec3 x){return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0);}
      void main(){leafMask();vec3 N=normalize(vN);bool leaf=vMaterial>2.9&&vMaterial<4.0;bool snowLeaf=vMaterial>4.5;
      if((leaf||snowLeaf)&&!gl_FrontFacing)N=-N;
      vec3 L=normalize(uSun);
      float nSoft=noise2(vWorld.xy*2.4-vec2(vWorld.z*1.2));
      float nLeaf=noise2(vWorld.xy*9.5+vec2(vWorld.z*3.2));
      float nFine=fract(sin(dot(floor(vWorld.xy*20.0),vec2(127.1,311.7)))*43758.5453);
      // Fast procedural leaf-bunch micro-normal breakup (2x faster ALU while keeping crisp dappled foliage!)
      if(leaf||snowLeaf){
        float bx=sin(vWorld.x*14.0+nLeaf*5.0)*.42;
        float by=cos(vWorld.y*14.0-nSoft*5.0)*.42;
        N=normalize(N+vec3(bx,by,(nLeaf-.5)*.55)*.78);
      }
      vec3 base=vCol;
      if(vMaterial<.5){float bark=sin(vUV.x*82.0+nSoft*4.5)*.14;base*=clamp(.86+bark,0.45,1.2);}
      else if(vMaterial<1.5){base*=.88+.14*nSoft+.08*nLeaf;}
      else if(vMaterial<2.5){float tile=step(.08,fract(vUV.x*16.0))*step(.09,fract(vUV.y*7.0));base*=.76+.26*tile;}
      else if(leaf){
        vec3 warmAutumn=mix(vec3(.48,.33,.15),vec3(.38,.39,.16),smoothstep(.30,.72,nSoft));
        base=mix(base,warmAutumn,uDry*.45);
        float crownAO=smoothstep(.32,2.05,vH);
        float leafGap=smoothstep(.16,.84,nLeaf*.72+nSoft*.28);
        base*=(.54+.52*crownAO)*(.54+.70*leafGap);
      }
      else if(snowLeaf){
        float patchN=nSoft*.58+nLeaf*.42;
        float snowMask=smoothstep(.42,.74,N.z*0.86+patchN*0.42)*smoothstep(.30,.85,vH*.55+N.z*.65);
        vec3 pineDark=vec3(.09,.17,.15)*(.74+.42*nLeaf);
        vec3 snowTint=vec3(.88,.93,.98)*(.92+.12*nSoft);
        base=mix(pineDark,snowTint,clamp(snowMask,0.0,.94));
      }
      else if(vMaterial<4.5){
        base*=.74+.38*nSoft;
        float moss=smoothstep(.58,.86,N.z)*smoothstep(.42,.72,nSoft)*(1.0-uDry*.7);
        base=mix(base,vec3(.20,.27,.14),moss*.38);
      }
      float ndl=max(dot(N,L),0.0);
      float wrap=clamp((dot(N,L)+.32)/1.32,0.0,1.0);
      float shadow=landscapeShadow();
      vec3 skyAmb=mix(vec3(.16,.21,.28),vec3(.36,.44,.54),clamp(N.z*.5+.5,0.0,1.0));
      vec3 sunCol=snowLeaf?vec3(1.24,1.18,1.15):vec3(1.30,1.08,.82);
      vec3 color=base*(skyAmb+sunCol*((leaf||snowLeaf)?wrap:ndl)*shadow*.90);
      // Warm golden-hour leaf subsurface scatter & edge backlighting
      if(leaf){
        float back=pow(clamp(dot(-N,L)*.5+.5,0.0,1.0),2.2)*.22*shadow;
        float rim=pow(1.0-max(N.z,0.0),2.0)*max(dot(N,L)+.30,0.0)*.24*shadow;
        color+=base*vec3(.52,.42,.18)*(back+rim);
      }
      if(snowLeaf){
        float spk=smoothstep(.76,.95,nFine)*pow(max(dot(N,normalize(L+vec3(0.0,.55,.83))),0.0),26.0)*.40*shadow;
        color+=vec3(1.0,.98,.96)*spk*smoothstep(.45,.75,base.b);
      }
      float rough=vMaterial<.5?.86:vMaterial<1.5?.92:vMaterial<2.5?.58:(leaf||snowLeaf)?.92:.78;
      vec3 V=normalize(vec3(0.0,.58,.81)),H=normalize(V+L);
      float shine=pow(max(dot(N,H),0.0),mix(52.0,8.0,rough))*(1.0-rough)*.18;
      color+=vec3(shine*shadow);
      float fog=smoothstep(uFn*.80,uFf*1.04,vD)*.72;
      color=mix(color,uSky,fog);
      gl_FragColor=vec4(aces(color),1.0);}`;
    const program=compile(vertex,fragment),shadowProgram=compile(attributes+'void main(){'+transform+'}',`precision highp float;varying vec2 vUV;varying float vMaterial;${alpha}void main(){leafMask();gl_FragColor=vec4(1.0);}`);
    const meshes=new Map(),locations=new Map(),uploads=new Map();let drawn=0,triangles=0,lodCounts=[0,0,0],key='',previous=[],poseWorld=null,poses=[],visibleKey='',visibleGroups=null,uploadBytes=0,allocations=0;
    function loc(p){if(locations.has(p))return locations.get(p);const a={},u={};for(const n of ['aPos','aNrm','aCol','aUV','aMaterial','aIPos','aIParams'])a[n]=gl.getAttribLocation(p,n);for(const n of ['uMVP','uCam','uSky','uSun','uFn','uFf','uDry'])u[n]=gl.getUniformLocation(p,n);const o={a,u};locations.set(p,o);return o;}
    function mesh(kind,lod,variant){const key=kind+':'+lod+':'+variant;if(meshes.has(key))return meshes.get(key);const asset=A.generate(kind,lod,variant),buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,asset.vertices,gl.STATIC_DRAW);const result={buffer,count:asset.count};meshes.set(key,result);return result;}
    function draw(p,geo,items,batchKey){const l=loc(p),attrs=[['aPos',3,0],['aNrm',3,12],['aCol',3,24],['aUV',2,36],['aMaterial',1,44]];gl.bindBuffer(gl.ARRAY_BUFFER,geo.buffer);
      for(const [n,size,offset] of attrs){const a=l.a[n];if(a>=0){ext.vertexAttribDivisorANGLE(a,0);gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,size,gl.FLOAT,false,48,offset);}}
      let b=uploads.get(batchKey);if(!b||b.capacity<items.length){if(b)gl.deleteBuffer(b.buffer);const capacity=2**Math.ceil(Math.log2(Math.max(16,items.length)));b={buffer:gl.createBuffer(),capacity,data:new Float32Array(capacity*7),items:null};uploads.set(batchKey,b);gl.bindBuffer(gl.ARRAY_BUFFER,b.buffer);gl.bufferData(gl.ARRAY_BUFFER,b.data.byteLength,gl.DYNAMIC_DRAW);allocations++;}else gl.bindBuffer(gl.ARRAY_BUFFER,b.buffer);
      if(b.items!==items){for(let i=0;i<items.length;i++){const o=items[i],k=i*7,d=b.data;d[k]=o.x;d[k+1]=o.y;d[k+2]=o.z;d[k+3]=o._c;d[k+4]=o._s;d[k+5]=o.size;d[k+6]=o.variant||0;}gl.bufferSubData(gl.ARRAY_BUFFER,0,b.data.subarray(0,items.length*7));b.items=items;uploadBytes+=items.length*28;}
      for(const [n,size,offset] of [['aIPos',3,0],['aIParams',4,12]]){const a=l.a[n];if(a>=0){gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,size,gl.FLOAT,false,28,offset);ext.vertexAttribDivisorANGLE(a,1);}}
      ext.drawArraysInstancedANGLE(gl.TRIANGLES,0,geo.count,items.length);
      for(const n of ['aIPos','aIParams'])if(l.a[n]>=0){ext.vertexAttribDivisorANGLE(l.a[n],0);gl.disableVertexAttribArray(l.a[n]);}
    }
    function batches(world,ex,cam,range,quality,shadow,project){
      if(poseWorld!==world){poseWorld=world;poses=world.props.map(p=>({...p,z:world.heightAt(p.x,p.y)*ex,_c:Math.cos(p.rotation||0),_s:Math.sin(p.rotation||0)}));visibleKey='';}
      if(key!==world.key){key=world.key;previous=new Uint8Array(world.props.length);previous.fill(2);}const groups=new Map();
      const d0=quality==='high'?2200:1200,d1=quality==='high'?5400:3400;
      for(let i=0;i<world.props.length;i++){const p=world.props[i],d=Math.hypot(p.x-cam.x,p.y-cam.y);if(d>range)continue;if(project){const s=project(p.x,p.y);if(s.x<-180||s.y<-260||s.x>innerWidth+180||s.y>innerHeight+260)continue;}
        let lod=quality==='low'?2:d<d0?0:d<d1?1:2;if(shadow)lod=shadow.far?2:Math.max(quality==='high'?0:1,lod);else if(quality!=='low'){const last=previous[i],edge=last===0?d0:d1;if(last!==lod&&Math.abs(d-edge)<180)lod=last;previous[i]=lod;}else previous[i]=2;
        const kind=A.kindFor(p,world),variant=Math.min(2,Math.floor((p.variant||0)*3)),id=kind+':'+lod+':'+variant;if(!groups.has(id))groups.set(id,{kind,lod,variant,items:[]});groups.get(id).items.push(poses[i]);
      }return groups;
    }
    function render(world,ex,mvp,cam,dist,shadows,quality,project){
      const pal=(root.TMBattleLandscape&&root.TMBattleLandscape.palette)?root.TMBattleLandscape.palette(world):null;
      drawn=0;triangles=0;lodCounts=[0,0,0];const l=loc(program);gl.useProgram(program);gl.enable(gl.DEPTH_TEST);gl.depthMask(true);gl.disable(gl.BLEND);gl.uniformMatrix4fv(l.u.uMVP,false,mvp);gl.uniform2f(l.u.uCam,cam.x,cam.y);gl.uniform3fv(l.u.uSky,pal?pal.skyMid:[.72,.75,.72]);if(l.u.uSun)gl.uniform3fv(l.u.uSun,pal?pal.sunDir:[-.52,-.56,.65]);gl.uniform1f(l.u.uFn,dist*1.15);gl.uniform1f(l.u.uFf,dist*2.9);gl.uniform1f(l.u.uDry,world.biome==='desert'?1:(world.biome==='plain'?.48:0));shadows.bind(program);
      uploadBytes=0;const viewKey=[world.key,ex,quality,dist,cam.x,cam.y,...mvp].join(':');if(viewKey!==visibleKey||poseWorld!==world){visibleGroups=batches(world,ex,cam,dist*2.5+4500,quality,null,project);visibleKey=viewKey;}
      for(const [id,g] of visibleGroups){const geo=mesh(g.kind,g.lod,g.variant);draw(program,geo,g.items,'view:'+id);drawn+=g.items.length;triangles+=geo.count/3*g.items.length;lodCounts[g.lod]+=g.items.length;}
    }
    function shadow(world,ex,matrix,area,quality){const l=loc(shadowProgram);gl.useProgram(shadowProgram);gl.uniformMatrix4fv(l.u.uMVP,false,matrix);gl.uniform2f(l.u.uCam,area.x,area.y);for(const [id,g] of batches(world,ex,area,area.radius*1.7+1500,quality,area,null))draw(shadowProgram,mesh(g.kind,g.lod,g.variant),g.items,'shadow:'+id);}
    function destroy(){for(const m of meshes.values())gl.deleteBuffer(m.buffer);meshes.clear();for(const b of uploads.values())gl.deleteBuffer(b.buffer);uploads.clear();gl.deleteProgram(program);gl.deleteProgram(shadowProgram);locations.clear();}
    return{render,shadow,destroy,idle(){uploadBytes=0;},get stats(){return{instancing:true,drawn,triangles,lodCounts:lodCounts.slice(),geometryBuffers:meshes.size,uploadBytes,bufferAllocations:allocations};}};
  }
  root.TMBattleProps={create};
})(window);
