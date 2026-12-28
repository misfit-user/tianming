/* Orthographic workshop plate using the formal game's actual georeference and
 * boxed, pre-baked elevation plate. No 3D scene, additional model or save.
 * The uploaded original edits are not overwritten by any physical geography. */
(function (TM) {
  'use strict';
  const finite=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
  const apply=([a,b,c,d,e,f],[x,y])=>[a*x+c*y+e,b*x+d*y+f];
  const registered=new WeakMap();
  const url=new URL('img/workshop-map-relief.webp?v=r19',document.currentScript.src);
  let image=null, loading=null;
  function frame(map) {
    if(!map||typeof map!=='object')return null;
    if(registered.has(map))return registered.get(map);
    // The same declared projection and verified historical Tianqi fallback as
    // tm-shanhe-runtime.js. Refuse unregistered or contradictory coordinates,
    // even if there is a familiar map name in an imported document.
    const p=map.projection;let m,minimum=20,declared=null;
    if(p?.type==='equirectangular'&&finite(p.offset)&&Array.isArray(p.bbox)&&p.bbox.length===4&&p.bbox.every(Number.isFinite)){
      const sx=Number(p.scaleX||p.scale),sy=Number(p.scaleY||p.scale);
      if(sx>0&&sy>0&&Number.isFinite(sx)&&Number.isFinite(sy)&&p.bbox[0]<p.bbox[2]&&p.bbox[1]<p.bbox[3]) {
        m=[sx,0,0,-sy,p.offset[0]-p.bbox[0]*sx,p.offset[1]+p.bbox[3]*sy];
        minimum=Math.min(20,Math.max(3,map.regions?.length||0));
        const [w,s,e,n]=p.bbox;
        const [l,t]=p.offset,r=l+(e-w)*sx,b=t+(n-s)*sy;
        // Some official maps (e.g. Shaosong) supply the explicit projected
        // sheet rather than geographic seat records. Only accept that
        // contract if the declared extents and the current sheet agree.
        if(w>=55&&e<=160&&s>=-10&&n<=67&&l>=0&&t>=0&&
          Math.abs(Number(map.width)-(r+l))<1&&Math.abs(Number(map.height)-(b+t))<1){
          declared=[l,t,r,b];
        }
      }
    }else if(/^tianqi-prefecture/.test(String(map.id))&&Array.isArray(map.geographicReferences)){
      const s=8.0233106153169,a=1.4754689984884712,b=9.670324999283973e-7,c=5.11350135290467e-7,d=1.4754637602098157;
      const x=64-48.706749407286495*s,y=74.5962396826697+77.7323326083888*s;
      m=[a*s,b*s,-c*s,-d*s,a*x+c*y-169.54437093926194,b*x+d*y-251.36277969083244];
    }
    let out=null;
    if(m&&m.every(Number.isFinite)){
      let checks=0,off=0,referenceConflict=false;
      const inBox=([x,y])=>x>=55&&x<=160&&y>=-10&&y<=67;
      const agrees=(ll,xy)=>{
        const q=apply(m,ll);
        return Math.hypot(q[0]-xy[0],q[1]-xy[1])<.15&&inBox(ll);
      };
      for(const r of Array.isArray(map.geographicReferences)?map.geographicReferences:[]){
        if(!r||r.accepted===false||!finite(r.lonLat)||!finite(r.xy))continue;
        if(agrees(r.lonLat,r.xy))checks++;else referenceConflict=true;
      }
      for(const r of Array.isArray(map.regions)?map.regions:[]){
        if(!finite(r?.geographicCenter)||!finite(r?.center))continue;
        if(agrees(r.geographicCenter,r.center))checks++;else off++;
      }
      let sheetFits=false;
      if(declared&&checks===0&&off===0){
        const [l,t,r,b]=declared;
        let seats=0,inside=0;
        for(const row of Array.isArray(map.regions)?map.regions:[]){
          const p=[row?.center,row?.centroid,row?.referenceSeat].find(finite);
          if(!p)continue;
          seats++;
          if(p[0]>=l-1&&p[0]<=r+1&&p[1]>=t-1&&p[1]<=b+1)inside++;
        }
        sheetFits=seats>=3&&inside>=seats*.98;
      }
      // The workshop writes the projection of its own sheets itself: a blank
      // one, or one with a cell or two, lies on the same ground.
      const own=map.atlasSchema==='tm-atlas/1'&&!!declared&&!off;
      if(!referenceConflict&&((checks>=minimum&&checks>=4*off)||sheetFits||own)) {
        const [a,b,c,d]=m;
        const [x,y]=apply(m,[55,67]);
        out=Object.freeze([a/20,b/20,-c/20,-d/20,x,y]);
      }
    }
    registered.set(map,out);return out;
  }
  function ready(){
    if(loading)return loading;
    loading=new Promise(resolve=>{
      const next=new Image();
      next.onload=()=>{image=next;resolve(true);};
      next.onerror=()=>resolve(false);
      next.src=url.href;
    });
    return loading;
  }
  function draw(ctx,m) {
    if(!image||!m)return false;
    ctx.save();ctx.transform(...m);ctx.imageSmoothingEnabled=true;
    const now=ctx.getTransform?.();   // 推近了，底图一格顶好几格画：细细补间，山水不起方块
    ctx.imageSmoothingQuality=now&&Math.hypot(now.a,now.b)>1.5?'high':'low';
    ctx.drawImage(image,0,0,2100,1540);ctx.restore();
    return true;
  }
  TM.ScrollAtlasRelief=Object.freeze({frame,ready,draw});
})(window.TM=window.TM||{});
