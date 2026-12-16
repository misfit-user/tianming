/* 著卷 · 舆图画幅。图形只读，写回一律经 ScrollAtlasModel。
 * 同一画幅按归属与省道消去内部共边；通过紧凑索引把 30 万线段留在浏览器内存预算内。 */
(function (global) {
  'use strict';
  const TM=global.TM=global.TM||{},S=TM.ScrollAtlasShape;
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const sq=(a,b)=>(a[0]-b[0])**2+(a[1]-b[1])**2;
  const mid=b=>[(b[0]+b[2])/2,(b[1]+b[3])/2];
  const inside=(b,x,y)=>x>=b[0]&&x<=b[2]&&y>=b[1]&&y<=b[3];
  const unite=(a,b)=>[Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[2],b[2]),Math.max(a[3],b[3])];
  const blank=()=>[Infinity,Infinity,-Infinity,-Infinity];
  const anchor=p=>Array.isArray(p)?p:[p?.x,p?.y];
  const keyHash=s=>Array.from(String(s)).reduce((v,c)=>Math.imul(v^c.charCodeAt(0),16777619),2166136261)>>>0;
  // Ink values, not faction paint. The same colours are used by the key, not written to the scenario.
  const physical=Object.freeze({
    平原:['#e5cca1','field'],草原:['#d7c6a8','grass'],山地:['#a69786','peak'],丘陵:['#c5ae8e','hill'],
    山林:['#a59983','pine'],林地:['#bdab90','pine'],高原:['#b39985','peak'],荒漠:['#dfbc86','sand'],
    沙漠:['#dfbc86','sand'],边塞:['#d2b291','peak'],沿海:['#c0babe','wave'],河谷:['#bbadae','wave'],
    水乡:['#bcb6be','wave'],绿洲:['#c8b39c','grass'],盆地:['#d1ad8b','hill'],寒地:['#bcb1ad','peak'],
    湿地:['#b5a6ad','wave'],岛屿:['#c5acaa','wave'],水域:['#a9a7b1','wave']
  });
  // Use official game ink assignment on the same registered topology. For
  // editor-only drawings, keep the same tier convention without inventing a
  // geographic reference. The source colours/ownership IDs are never edited.
  const chartTones=['#d6b25e','#c46f58','#5f88a8','#71a07f','#a690b6','#b27c50','#66728c','#a9a255','#a8566b','#4f8b8c','#c6a27e','#93695f','#9cb47a','#7568a0','#d99a6c','#7f9a86'];
  const darkInk='#3b3025',softPaper=[239,220,178];
  const ownershipKey=(color,key=color)=>{
    const value=typeof color==='string'&&/^#(?:[0-9a-f]{6}|[0-9a-f]{3})$/i.test(color)?(color.length===4?'#'+color.slice(1).split('').map(c=>c+c).join(''):color):null;
    return value?mix(value,softPaper,.22):chartTones[keyHash(key)%chartTones.length];
  };
  function paintOf(index,topology,items,byIndex,memo) {
    if(!TM.ScrollAtlasInk||items.length>12000||index.realms.size>128) return null;
    const realms=[...index.realms.values()],no=new Map(realms.map((realm,i)=>[realm.key,i]));
    const slot=new Map(items.map(({cell},i)=>[cell.i,i])),seen=new Set(),pairs=[];
    const realmList=realms.map(({key,label,color})=>({id:key,name:label,color,area:0}));
    const regions=[],realmByRegion=new Int16Array(items.length);
    for(let i=0;i<items.length;i++){
      const it=items[i],c=it.cell,j=no.get(c.owner);
      realmList[j].area+=it.area;realmByRegion[i]=c.owner==='unowned'?-1:j;
      regions.push({circuit:c.slice.id||c.id,name:c.label});
    }
    if(topology)for(let k=0;k<topology.count;k++){
      const a=slot.get(topology.lhs[k]),b=slot.get(topology.rhs[k]);
      if(a==null||b==null||a===b)continue;
      const left=byIndex.get(topology.lhs[k]).cell,right=byIndex.get(topology.rhs[k]).cell;
      if(left.owner===right.owner&&left.slice===right.slice)continue;
      const lo=Math.min(a,b),hi=Math.max(a,b),key=lo*16384+hi;
      if(!seen.has(key)){seen.add(key);pairs.push([lo,hi]);}
    }
    const paint=TM.ScrollAtlasInk.politicsOf({regions,realmList,realmByRegion,pairs,memo});
    return {realms:new Map(realms.map(({key},i)=>[key,key==='unowned'?'#a99e83':paint.realmColors[i]])),
      circuits:new Map(items.map(({cell},i)=>[cell.slice.key,paint.circuits[paint.circuitOf[i]]?.color]))};
  }
  // Sparse engraved terrain signs. They follow the scenario's own terrain;
  // no invented rivers or historical road courses.
  const relief={
    peak:'M-23 8Q-16 7 -14 1L-10 -5L-8 -4L-5 0M-11 8L-6 3L-2 -7L2 -11L5 -9L9 -1L13 3L16 -2L19 4L23 7M-15 6L-10 -1M-9 8L-2 5L2 -7M0 6L3 1L4 -4M7 6L5 2M11 7L9 3M-21 10L-5 9M5 9H18',
    hill:'M-24 6 Q-13 0 -10 -4 Q-5 -8 -1 -3 L7 2 M-6 7 Q3 2 7 -2 Q11 -5 14 0 L22 5 M-11 5 Q-7 2 -6 0 M3 7 L11 3 M-16 9 L-6 9',
    pine:'M0 9L-2 -9M-6 -5Q-4 -9 -2 -10Q1 -7 5 -6L-3 -5M-9 0Q-4 -3 -1 -4Q2 -1 7 0H-7M-6 5L0 2L6 5H-6M-12 9L-13 -3M-18 0L-13 -5L-9 -1L-18 0M-20 5L-12 1L-7 5H-20M11 9L14 -6M8 -2L14 -7L18 -3L8 -2M6 4L13 -1L20 4H6M-20 10L5 9M7 10H16',
    grass:'M-17 7 Q-14 4 -17 0 M-16 7 L-10 1 M-16 7 L-21 3 M-5 0 L-8 -4 M-5 0 L-5 -7 M-5 0 L0 -5 M6 8 L2 2 M6 8 Q7 3 6 0 M6 8 L12 2 M15 -1 L12 -5 M15 -1 L18 -6',
    wave:'M-22 0 Q-17 -4 -12 0 T-2 0 T8 0 T18 0 M-11 6 Q-6 2 -1 6 T9 6 T19 6 M-16 -6 Q-11 -10 -6 -6 T4 -6',
    sand:'M-21 5 Q-9 4 -2 -3 Q2 -8 8 -4 Q16 3 24 4 M1 1 Q3 -2 5 -4 M-14 9 Q-6 9 5 5 Q12 2 18 7 M-19 -1 L-17 -1 M-13 -5 L-10 -5',
    field:'M-20 3 L-10 -4 H16 L5 3 Z M-10 3 L0 -4 M-1 3 L9 -4 M-15 0 H10 M-9 7 H8'
  };
  const symbols=new Map(),paperTone=[245,231,207];
  function mix(hex,other,k) {
    const h=hex.length===4?Array.from(hex.slice(1)).map(x=>x+x).join(''):hex.slice(1),n=parseInt(h,16);
    return 'rgb('+[16,8,0].map((v,i)=>Math.round(((n>>v)&255)*(1-k)+other[i]*k)).join(',')+')';
  }
  function outline(polys) {
    const p=new Path2D();
    for(const poly of polys) for(const ring of poly) {
      if(!Array.isArray(ring)||ring.length<3) continue;
      if(!ring.every(S.valid)) continue;
      p.moveTo(ring[0][0],ring[0][1]);
      for(let i=1;i<ring.length;i++) p.lineTo(ring[i][0],ring[i][1]);
      p.closePath();
    }
    return p;
  }
  // Exact registered water features only. No coordinate fitting, synthetic river routes or inference from terrain.
  const waterCache=new WeakMap();
  function mapWater(map) {
    if(waterCache.has(map))return waterCache.get(map);
    const seas=[],rivers=[];
    if(Array.isArray(map.oceans)) for(const row of map.oceans.slice(0,64)){
      const polygons=S.polygons(row),box=S.bbox(polygons);
      if(!box.every(Number.isFinite)||!polygons.length)continue;
      const p=outline(polygons),home=anchor(row.center);
      seas.push({p,box,name:typeof row.name==='string'?row.name.slice(0,36):'',center:S.valid(home)&&inside(box,...home)?home:mid(box)});
    }
    if(Array.isArray(map.rivers))for(const row of map.rivers.slice(0,96)){
      if(!Array.isArray(row?.points)||row.points.length<2||row.points.length>8000)continue;
      const pts=row.points.map(anchor);if(!pts.every(S.valid))continue;
      const path=new Path2D(),box=blank(),lens=[];let length=0;
      for(let j=0;j<pts.length;j++){
        const [x,y]=pts[j];box[0]=Math.min(box[0],x);box[1]=Math.min(box[1],y);box[2]=Math.max(box[2],x);box[3]=Math.max(box[3],y);
        if(j){path.lineTo(x,y);length+=Math.hypot(x-pts[j-1][0],y-pts[j-1][1]);}else path.moveTo(x,y);
        lens.push(length);
      }
      const home=pts[lens.findIndex(l=>l>=length*.53)]||pts[0];
      rivers.push({path,box,center:home,length,name:typeof row.name==='string'?row.name.slice(0,40):''});
    }
    rivers.sort((a,b)=>b.length-a.length);
    const next={seas,rivers};waterCache.set(map,next);return next;
  }
  // Original brushed hill profile, layered in two concentrations, never interpreted as elevation.
  const ridgeWash='M-27 8 Q-20 5 -16 -3 Q-14 -9 -11 -7 Q-8 -4 -5 0 Q-2 -2 0 -8 Q2 -15 6 -13 Q9 -12 12 -6 Q17 0 24 3 L29 7 Q11 10 -3 9 Q-16 10 -27 8Z';
  const ridgeLine='M-27 8 Q-19 6 -15 -4 Q-13 -10 -9 -6 Q-5 0 -3 1 Q0 -4 3 -12 Q5 -16 8 -12 Q12 -6 14 -4 Q19 1 26 6 M-23 9 Q-17 8 -13 0 M-15 9 Q-12 5 -10 2 M-8 9 Q-3 7 0 2 L4 -7 M1 9 Q5 6 7 -2 M8 9 Q11 5 10 0 M14 8 L13 4 M21 9 L17 6';
  // Compact edge table. The 1e-4 comparison is a drawing key, not an edit: neither
  // geometry nor the original path is snapped. Verify full endpoints after hashing.
  function mesh(shapes) {
    let n=0;
    for(const it of shapes) for(const poly of it.polys) for(const ring of poly) n+=ring.length;
    if(!n||n>1200000) return null;
    const slots=new Uint32Array(2**Math.ceil(Math.log2(n*1.6+4))),mask=slots.length-1;
    const xy=new Int32Array(n*4),lhs=new Int32Array(n),rhs=new Int32Array(n);
    const edges=new Int32Array(n);
    let count=0,edge=0;rhs.fill(-1);
    for(const it of shapes) for(const poly of it.polys) for(const ring of poly) {
      if(!Array.isArray(ring)||!ring.every(S.valid)) continue;
      const m=S.size(ring);
      for(let j=0;j<m;j++) {
        const a=ring[j],b=ring[(j+1)%m],ref=edge++;
        let x=Math.round(a[0]*10000),y=Math.round(a[1]*10000),u=Math.round(b[0]*10000),v=Math.round(b[1]*10000);
        if(x===u&&y===v) continue;
        if(x>u||(x===u&&y>v)) {[x,u]=[u,x];[y,v]=[v,y];}
        let h=(Math.imul(x,73856093)^Math.imul(y,19349663)^Math.imul(u,83492791)^Math.imul(v,123456791))&mask;
        for(;;h=(h+1)&mask) {
          const k=slots[h]-1;
          if(k<0) {
            const off=count*4;
            xy[off]=x;xy[off+1]=y;xy[off+2]=u;xy[off+3]=v;
            lhs[count]=it.cell.i;slots[h]=++count;edges[ref]=count;break;
          }
          const off=k*4;
          if(x===xy[off]&&y===xy[off+1]&&u===xy[off+2]&&v===xy[off+3]) {rhs[k]=it.cell.i;edges[ref]=-k-1;break;}
        }
      }
    }
    return {xy,lhs,rhs,count,edges};
  }
  const edgePaths=()=>({coast:new Path2D(),realm:new Path2D(),circuit:new Path2D()});
  const edgeKinds=['','coast','realm','circuit'];
  function appendEdge(p,xy,i){
    const j=i*4;p.moveTo(xy[j]/10000,xy[j+1]/10000);p.lineTo(xy[j+2]/10000,xy[j+3]/10000);
  }
  function borders(topology,byIndex) {
    const paths=edgePaths();
    if(!topology)return paths;
    const {xy,lhs,rhs,count}=topology,kind=new Uint8Array(count),next=new Uint32Array(count),head=new Map();
    for(let i=0;i<count;i++) {
      const a=byIndex.get(lhs[i])?.cell,b=byIndex.get(rhs[i])?.cell;
      const k=!b?1:a.owner!==b.owner?2:a.slice.id!==b.slice.id?3:0;
      if(!k)continue;
      appendEdge(paths[edgeKinds[k]],xy,i);
      kind[i]=k;
      next[i]=head.get(lhs[i])||0;head.set(lhs[i],i+1);
    }
    paths.local={xy,kind,next,head,key:'',paths:null};
    return paths;
  }
  function visibleBorders(lines,items,extent,scale){
    const table=lines.local;
    if(!table||items.length<64)return lines;
    // An exact stroke is wider than its geometric bounds. Include the widest
    // halo plus the 1e-4 mesh comparison margin, even at a clipped viewport edge.
    const p=5/scale+.0001,b=[extent[0]-p,extent[1]-p,extent[2]+p,extent[3]+p];
    const near=items.filter(({box})=>!(box[0]>b[2]||box[2]<b[0]||box[1]>b[3]||box[3]<b[1]));
    if(near.length*2>=items.length)return lines;
    const key=near.map(it=>it.cell.i).join(',');
    if(table.paths&&table.key===key)return table.paths;
    const paths=edgePaths(),{head,next,kind,xy}=table;
    for(const it of near)for(let slot=head.get(it.cell.i)||0;slot;slot=next[slot-1]){
      const i=slot-1;appendEdge(paths[edgeKinds[kind[i]]],xy,i);
    }
    table.key=key;table.paths=paths;return paths;
  }
  // 只精简小比例尺绘制。共用边以同一条折线计算，两端与岔口保留。
  // 选地、界点、比较、写回均继续读精确原图；缩放后最多偏离 0.4 个物理像素。
  // 仅保留一份缩略指令，无整幅位图或 DOM。换卷后弱键允许主动回收旧图。
  let overviewCache=new WeakMap();
  function overview(mesh,lines,items,byIndex,pixelScale){
    if(!mesh||mesh.count<12000||!(pixelScale>0)||pixelScale>4)return null;
    const tolerance=2**Math.floor(Math.log2(.4/pixelScale)),limit=tolerance*tolerance;
    const cached=overviewCache.get(lines);
    if(cached?.tolerance===tolerance)return cached;
    const {edges,lhs,rhs}=mesh,paths=new Map();
    const strokes={coast:new Path2D(),realm:new Path2D(),circuit:new Path2D()};
    let offset=0,retained=0,total=0;
    // Split each ring at every change of incident neighbour. On a shared section
    // choose the same traversal for both counties even when their winding differs.
    function simplify(ring,n,keep,begin,end){
      let first=ring[begin%n],last=ring[end%n];
      if(first[0]>last[0]||first[0]===last[0]&&first[1]>last[1])[begin,end]=[end,begin];
      const step=end<begin?-1:1;
      function visit(a,b,depth){
        keep[a%n]=keep[b%n]=1;
        if(Math.abs(b-a)<2)return;
        if(depth>15){for(let j=a+step;j!==b;j+=step)keep[j%n]=1;return;}
        const start=ring[a%n],finish=ring[b%n],x=start[0],y=start[1],dx=finish[0]-x,dy=finish[1]-y,len=dx*dx+dy*dy;
        let far=-1,best=limit;
        for(let j=a+step;j!==b;j+=step){
          const p=ring[j%n],u=p[0]-x,v=p[1]-y,k=len?clamp((u*dx+v*dy)/len,0,1):0;
          const d=(u-k*dx)**2+(v-k*dy)**2;
          if(d>best){best=d;far=j;}
        }
        if(far>=0){visit(a,far,depth+1);visit(far,b,depth+1);}
      }
      visit(begin,end,0);
    }
    for(const it of items){
      const path=new Path2D(),c=it.cell;paths.set(c.i,path);
      for(const poly of it.polys)for(const ring of poly){
        if(!Array.isArray(ring)||!ring.every(S.valid))continue;
        const n=S.size(ring),start=offset;offset+=n;
        if(n<3)continue;
        const keep=new Uint8Array(n);
        const side=k=>{
          const slot=edges[start+k%n];
          return slot>0?rhs[slot-1]:slot<0?lhs[-slot-1]:-2;
        };
        const cuts=[];
        for(let i=0;i<n;i++)if(side(i)!==side(i+n-1))cuts.push(i);
        if(!cuts.length){
          let a=0;
          for(let i=1;i<n;i++)if(ring[i][0]<ring[a][0]||ring[i][0]===ring[a][0]&&ring[i][1]<ring[a][1])a=i;
          cuts.push(a);
        }
        const anchor=cuts[0];cuts.push(anchor+n);
        if(n>6)for(let i=1;i<cuts.length;i++)simplify(ring,n,keep,cuts[i-1],cuts[i]);
        let visible=0;
        for(let i=0;i<n;i++)visible+=keep[i];
        if(visible<3){keep.fill(1);visible=n;} // 分辨率再低，也不抹掉小岛、内环。
        retained+=visible;total+=n;
        const home=ring[anchor];path.moveTo(home[0],home[1]);
        let prev=anchor,pen=null;
        for(let i=anchor+1;i<=anchor+n;i++){
          if(!keep[i%n])continue;
          const end=ring[i%n],slot=edges[start+prev%n];
          path.lineTo(end[0],end[1]);
          let next=null;
          if(slot>0){
            const other=byIndex.get(rhs[slot-1])?.cell;
            next=!other?strokes.coast:other.owner!==c.owner?strokes.realm:other.slice.id!==c.slice.id?strokes.circuit:null;
          }
          if(next){
            if(pen!==next){const begin=ring[prev%n];next.moveTo(begin[0],begin[1]);}
            next.lineTo(end[0],end[1]);
          }
          prev=i;pen=next;
        }
        path.closePath();
      }
    }
    const result={tolerance,paths,lines:strokes,retained,total};
    overviewCache=new WeakMap();overviewCache.set(lines,result);
    return result;
  }
  // Reopening the same project can reuse its vector drawing instructions.
  // The weak keys never pin a closed document. Keep only the last edge table so
  // undo history cannot retain a full mesh for every revision. No canvas/DOM cached.
  const cache=new WeakMap();
  let lastMesh=new WeakMap();
  function create(canvas,api) {
    const g=canvas.getContext('2d',{alpha:true}),coords=new Map();
    const activeTouches=new Map();
    let index,network=null,water=null,scene={},items=[],byIndex=new Map(),topology,lines,oldGeometry=[],oldSlots=[],frame=0,lastHit=-1;
    let width=0,height=0,dpr=1,scale=1,base=1,tx=0,ty=0,auto=true,gesture=null,hover=null,firstFit=true;
    let chosen=null,target=null,nodes=[],visibleNodes=[],drag=false,disposed=false,focusCells=[],worldBounds;
    let artwork=null,shade=null,memo={realm:new Map(),circuit:new Map()},lastMap=null,artWatched=false,layered=false;
    const cloth=TM.ScrollAtlasRelief;
    const toMap=(x,y)=>[(x-tx)/scale,(y-ty)/scale];
    const toScreen=p=>[p[0]*scale+tx,p[1]*scale+ty];
    const minZoom=()=>Math.max(1e-5,base*.65);
    const maxZoom=()=>Math.max(base*340,12);
    function bounds(cells) {
      let b=blank();
      for(const c of cells) {const it=byIndex.get(c.i);if(it) b=unite(b,it.box);}
      return b.every(Number.isFinite)?b:[0,0,Number(index.map.width)||1200,Number(index.map.height)||720];
    }
    function viewport() {
      return [toMap(0,0),toMap(width,height)].flat();
    }
    function limit() {
      const b=scene.drawing?plotArea():worldBounds,p=clamp(Math.min(width,height)*.14,28,100);
      tx=clamp(tx,p-b[2]*scale,width-p-b[0]*scale);ty=clamp(ty,p-b[3]*scale,height-p-b[1]*scale);
    }
    function zoom(k,x=width/2,y=height/2) {
      const [a,b]=toMap(x,y);auto=false;scale=clamp(scale*k,minZoom(),maxZoom());
      tx=x-a*scale;ty=y-b*scale;limit();schedule();
    }
    function fit(cells=focusCells,margin=scene.boundary?.78:1) {
      if(!width || !height || !index) return;
      const b=scene.drawing?plotArea():cells.length&&cells!==index.cells?bounds(cells):worldBounds,center=mid(b);
      const pad=width<=540?18:42,extra=scene.selected&&!scene.boundary&&!scene.drawing ? .75:margin;
      const w=Math.max(40,width-pad*2),h=Math.max(40,height-pad*2);
      const world=scene.drawing?plotArea():worldBounds;
      base=Math.min(w/Math.max(1,world[2]-world[0]),h/Math.max(1,world[3]-world[1]));
      scale=clamp(Math.min(w/Math.max(.01,b[2]-b[0]),h/Math.max(.01,b[3]-b[1]))*extra,minZoom(),maxZoom());
      tx=width/2-center[0]*scale;ty=height/2-center[1]*scale;auto=true;firstFit=false;schedule();
    }
    function resize() {
      if(disposed) return;
      const rect=canvas.getBoundingClientRect(),a=Math.round(rect.width),b=Math.round(rect.height),ratio=Math.min(global.devicePixelRatio||1,2);
      if(a<4||b<4 || a===width&&b===height&&ratio===dpr) return;
      const center=toMap(width/2,height/2);
      width=a;height=b;dpr=ratio;canvas.width=Math.round(a*dpr);canvas.height=Math.round(b*dpr);
      if(auto||firstFit) fit();else {tx=a/2-center[0]*scale;ty=b/2-center[1]*scale;limit();schedule();}
    }
    function readCamera() {
      return width&&height&&!auto ? {center:toMap(width/2,height/2),scale} : null;
    }
    function restoreCamera(camera) {
      if(!camera||!width||!height||!Number.isFinite(camera.scale)||!camera.center?.every(Number.isFinite))return;
      scale=clamp(camera.scale,minZoom(),maxZoom());auto=false;
      tx=width/2-camera.center[0]*scale;ty=height/2-camera.center[1]*scale;limit();schedule();
    }
    function notifyPoint() { api.point?.(chosen,target); }
    function clearPoint() {chosen=null;target=null;drag=false;notifyPoint();schedule();}
    function select(p) {
      chosen=p;target=null;notifyPoint();schedule();
    }
    function setTarget(p) {
      target=p.map(n=>+n.toFixed(7));
      if(S.eq(chosen,target)) target=null;
      notifyPoint();schedule();
    }
    function nudge(x,y) {
      if(!chosen) return;
      const p=target||chosen;
      setTarget([p[0]+x/scale,p[1]+y/scale]);
    }
    function plotArea() {
      const w=+index.map.width||1200,h=+index.map.height||720;
      return [0,0,w,h];
    }
    function pointToDraw(p) {
      let best=13*13,candidate=null;
      for(const it of items) for(const poly of it.polys) for(const ring of poly) for(const xy of ring) {
        const d=sq(p,toScreen(xy));
        if(d<best) {best=d;candidate=xy;}
      }
      const xy=candidate?candidate.slice():toMap(...p).map(n=>+n.toFixed(4));
      if(!inside(plotArea(),...xy)) return api.notice?.('请在虚线框内落笔。',true);
      api.addCorner?.(xy);
    }
    function drawWorkingShape() {
      if(!scene.drawing) return;
      const [,,w,h]=plotArea();
      g.save();
      g.beginPath();g.rect(0,0,w,h);g.setLineDash([6/scale,4/scale]);g.lineWidth=1.4/scale;
      g.strokeStyle='#6e5939';g.stroke();g.setLineDash([]);
      for(const it of items) for(const poly of it.polys) for(const ring of poly) for(const [x,y] of ring) {
        g.beginPath();g.arc(x,y,3.4/scale,0,Math.PI*2);
        g.fillStyle='#fef0cd';g.fill();g.lineWidth=1.3/scale;g.strokeStyle='#6b4b41';g.stroke();
      }
      const draft=scene.drawing;
      if(draft.length) {
        g.lineWidth=2.5/scale;g.lineJoin='round';g.beginPath();g.moveTo(...draft[0]);
        for(const p of draft.slice(1)) g.lineTo(...p);
        g.strokeStyle='#982e1f';g.stroke();
        if(draft.length>=3) {
          g.fillStyle='#a4492640';g.fill('evenodd');
          g.beginPath();g.moveTo(...draft.at(-1));g.lineTo(...draft[0]);g.lineWidth=1.5/scale;
          g.setLineDash([5/scale,6/scale]);g.stroke();g.setLineDash([]);
        }
        for(const [i,p] of draft.entries()) {
          g.beginPath();g.arc(...p,(i===0?5:4)/scale,0,Math.PI*2);
          g.fillStyle=i===0?'#8f321f':'#fff4d3';g.fill();g.lineWidth=1.8/scale;g.strokeStyle='#872717';g.stroke();
        }
      }
      g.restore();
    }
    function drawHandles() {
      if(!scene.boundary) return;
      const threshold=width<600?21:15,bins=new Set();
      visibleNodes=[];
      g.save();g.setTransform(dpr,0,0,dpr,0,0);g.lineWidth=1.5;
      for(const p of nodes) {
        const [x,y]=toScreen(p);if(x<0||y<0||x>width||y>height) continue;
        const col=Math.round(x/threshold),row=Math.round(y/threshold),key=col+row*16384;
        if(bins.has(key)) continue;bins.add(key);
        visibleNodes.push(p);g.beginPath();g.arc(x,y,3.4,0,Math.PI*2);g.fillStyle='#fff4d8';g.fill();g.strokeStyle='#6a4e46';g.stroke();
      }
      if(chosen) {
        const [x,y]=toScreen(chosen);g.strokeStyle='#9a2f1c';g.fillStyle='#fff6dc';g.lineWidth=2.5;
        g.beginPath();g.arc(x,y,6.2,0,Math.PI*2);g.fill();g.stroke();
        if(target) {
          const [u,v]=toScreen(target),it=byIndex.get(scene.selected.i);
          for(const poly of it.polys) for(const ring of poly) {
            const n=S.size(ring);
            for(let j=0;j<n;j++) if(S.eq(ring[j],chosen)) {
              const a=toScreen(ring[(j+n-1)%n]),b=toScreen(ring[(j+1)%n]);
              g.beginPath();g.moveTo(...a);g.lineTo(u,v);g.lineTo(...b);g.stroke();
              break;
            }
          }
          g.beginPath();g.arc(u,v,5.5,0,Math.PI*2);g.fillStyle='#af291d';g.fill();g.strokeStyle='#fff1d0';g.stroke();
        }
      }
      g.restore();
    }
    function build(idx) {
      index=idx;network=null;water=mapWater(idx.map);items=[];byIndex=new Map();const references=[];
      g.setTransform(1,0,0,1,0,0);
      for(const cell of idx.cells) {
        const r=cell.r,key=r.geometry?.coordinates||r.points||r.polygon||r;
        let pack=cache.get(key);
        if(!pack) {
          const polys=S.polygons(r),box=S.bbox(polys);
          if(!box.every(Number.isFinite)) continue;
          const path=outline(polys);
          const home=[r.referenceSeat,r.center,r.operationalPoint,r.centroid].map(anchor).filter(S.valid).find(p=>inside(box,...p))||mid(box);
          let center=home;
          if(!g.isPointInPath(path,...home,'evenodd')) {
            let best=Infinity;
            for(let y=1;y<10;y++) for(let x=1;x<10;x++) {
              const p=[box[0]+(box[2]-box[0])*x/10,box[1]+(box[3]-box[1])*y/10],d=sq(p,home);
              if(d<best&&g.isPointInPath(path,...p,'evenodd')) {center=p;best=d;}
            }
          }
          let area=0;
          for(const poly of polys) if(poly[0]?.every(S.valid)) area+=Math.abs(S.area(poly[0]));
          pack={polys,path,box,center,area};cache.set(key,pack);
        }
        const it={...pack,cell};
        items.push(it);byIndex.set(cell.i,it);references.push(key);
      }
      const saved=lastMesh.get(idx.map);
      // Compare immutable geometry, slot, owner and circuit IDs separately. A
      // transfer only invalidates borders, a renaming doesn't rebuild geometry.
      const matches=prev=>references.length===prev?.length&&references.every((x,i)=>x===prev[i]);
      const same=saved&&matches(saved.references)&&items.every((it,i)=>it.cell.i===saved.slots[i]);
      if(same)topology=saved.topology;
      else if(!matches(oldGeometry)||!items.every((it,i)=>it.cell.i===oldSlots[i])||!topology)topology=mesh(items);
      const paint=same&&items.every(({cell},i)=>cell.owner===saved.owners[i]&&cell.slice.id===saved.circuits[i]);
      oldGeometry=references;oldSlots=items.map(it=>it.cell.i);
      lines=paint?saved.lines:borders(topology,byIndex);
      if(!paint){
        lastMesh=new WeakMap();
        lastMesh.set(idx.map,{topology,lines,references,slots:oldSlots,
          owners:items.map(it=>it.cell.owner),circuits:items.map(it=>it.cell.slice.id)});
      }
      if(lastMap!==idx.map){
        lastMap=idx.map;artwork=cloth?.frame(idx.map);
        if(artwork&&!artWatched){artWatched=true;cloth.ready().then(()=>schedule());}
      }
      if(!paint||!shade)shade=paintOf(idx,topology,items,byIndex,memo);
      worldBounds=bounds(idx.cells);
      canvas.dataset.features=String(items.length);
    }
    function set(idx,next,refit=true) {
      if(index!==idx) build(idx);
      const resetPoint=scene.selected?.id!==next.selected?.id||scene.boundary!==next.boundary;
      scene=next;hover=null;lastHit=-1;
      focusCells=scene.selected?[scene.selected]:scene.slice?.cells||scene.realm?.cells||idx.cells;
      if(scene.roads)focusCells=focusCells.concat(scene.roads.map(r=>idx.byId.get(r.to)?.[0]).filter(Boolean));
      nodes=scene.boundary&&scene.selected ? (byIndex.get(scene.selected.i)?.polys||[]).flatMap(p=>p.flatMap(r=>r.slice(0,S.size(r)))) : [];
      if(resetPoint) {chosen=null;target=null;visibleNodes=[];}
      for(const it of items) {
        const c=it.cell;
        it.active=scene.roads?focusCells.includes(c):(!scene.realm||scene.realm.key===c.owner) && (!scene.slice||scene.slice.key===c.slice.key);
        const royal=shade?.realms.get(c.owner)||chartTones[keyHash(c.owner)%chartTones.length];
        const provincial=shade?.circuits.get(c.slice.key)||royal;
        const selected=scene.selected===c;
        const owned=scene.level===0?royal:provincial;
        const kind=TM.ScrollAtlasModel.terrainLabel(c.r.terrain);
        const physicalStyle=Object.hasOwn(physical,kind)?physical[kind]:null;
        it.relief=physicalStyle?.[1];
        it.ink=selected?'#e5b080':mix(owned,softPaper,scene.level===2?.46:.13);
        it.fallback=selected?'#dfab82':mix(owned,softPaper,it.active?(scene.level===2?.69:.25):.79);
        it.weighted=it.active?(scene.level===0?.68:scene.level===1?.58:.13):(scene.level===2?.05:.17);
        if(c.owner==='unowned')it.weighted*=.38;
        if(scene.layer==='terrain'){
          const tone=physicalStyle?.[0]||'#bfb49a';
          it.ink=mix(tone,softPaper,.04);it.fallback=mix(tone,softPaper,it.active?.04:.58);
          it.weighted=it.active?.36:.10;
          if(scene.litTerrain&&(kind||'未登记')!==scene.litTerrain){
            it.fallback=mix(tone,softPaper,.92);it.weighted=.07;it.active=false;
          }else if(scene.litTerrain&&it.active){it.ink=mix(tone,[88,51,47],.20);it.weighted=.67;}
        }
        if(scene.layer==='roads'&&!scene.roads){it.fallback=mix(owned,softPaper,it.active?.68:.87);it.weighted=it.active?.13:.08;}
        if(selected)it.weighted=.35;
      }
      resize();
      if(refit||firstFit) fit();else schedule();
    }
    function stroke(p,color,weight) {g.strokeStyle=color;g.lineWidth=weight/scale;g.stroke(p);}
    function labels(visible) {
      coords.clear();
      const occupied=[],groups=new Map(),level=scene.level;
      for(const it of visible) {
        const c=it.cell;
        if(!it.active && scene.selected!==c) continue;
        const group=level===0?c.realm:level===1?c.slice:c;
        if(!groups.has(group)) groups.set(group,{label:group.label,items:[],area:0,box:blank(),group});
        const row=groups.get(group);row.items.push(it);row.area+=it.area;row.box=unite(row.box,it.box);
      }
      const order=scene.multi?.size?new Map([...scene.multi].map((id,i)=>[id,i+1])):null;
      const rank=r=>r.group===scene.selected?1000:order?.has(r.group.id)?100-order.get(r.group.id):0;
      const grouped=[...groups.values()].sort((a,b)=>rank(b)-rank(a)||b.area-a.area);
      g.save();g.setTransform(dpr,0,0,dpr,0,0);g.textAlign='center';g.textBaseline='middle';g.lineJoin='round';
      for(const group of grouped) {
        const selected=group.group===scene.selected,pick=level===2&&order?.get(group.group.id);
        if(selected&&scene.boundary) continue;
        const pixels=group.area*scale*scale;
        if(!pick&&!selected&&pixels<(level===0?550:level===1?360:190)) continue;
        const center=mid(group.box);
        let best=-Infinity,pt;
        for(const it of group.items) {
          const screen=toScreen(it.center);
          if(!inside([0,0,width,height],...screen)) continue;
          const score=Math.sqrt(it.area)-Math.sqrt(sq(it.center,center))*.65;
          if(score>best) {pt=screen;best=score;}
        }
        if(!pt) continue;
        const [x,y]=pt;
        // 同时显示选中次序，和名册、国师差异清单用同一编号。
        if(pick){
          // 狭窄的核对视图中相邻编号容易相撞。优先缩小；仍挤时用短引线标出真实中心。
          const radius=(pick>9?10:9)-(height<180?2:0),dx=2*radius+3;
          let rect,px=x,py=y;
          for(const [ox,oy] of [[0,0],[0,-dx],[dx,0],[0,dx],[-dx,0],[-dx,-dx],[dx,-dx],[-dx,dx],[dx,dx]]){
            const u=x+ox,w=y+oy,r=[u-radius,w-radius,u+radius,w+radius];
            if(r[0]<1||r[1]<1||r[2]>=width||r[3]>=height||occupied.some(b=>r[2]>b[0]&&r[0]<b[2]&&r[3]>b[1]&&r[1]<b[3]))continue;
            rect=r;px=u;py=w;break;
          }
          if(!rect)continue;
          occupied.push(rect);
          if(px!==x||py!==y){
            g.beginPath();g.moveTo(x,y);g.lineTo(px,py);
            g.lineWidth=3.2;g.strokeStyle='#fff1bf';g.stroke();g.lineWidth=1.2;g.strokeStyle='#7b2a1a';g.stroke();
          }
          g.fillStyle='#882e1c';g.strokeStyle='#fff1c0';g.lineWidth=1.7;
          g.beginPath();g.arc(px,py,radius,0,Math.PI*2);g.fill();g.stroke();
          g.font='bold '+(radius<9?10:12)+'px Georgia,serif';g.fillStyle='#fff7dc';g.fillText(String(pick),px,py+.5);
          coords.set(group.group,{rect,cell:group.items[0].cell});
          // 宽屏保留地名；窄屏或重叠时只保留编号，右侧名册与清单仍可逐一核对。
          if(width>=610&&pixels>=7300&&px===x&&py===y){
            const name=group.label||'未命名',title=name.length>8?name.slice(0,7)+'…':name;
            g.font='600 17px "Noto Serif CJK SC","Songti SC","SimSun",serif';
            const half=g.measureText(title).width/2+5,dy=y+radius+14,tag=[x-half,dy-11,x+half,dy+11];
            const largeEnough=half*2<Math.sqrt(pixels)*1.1;
            const hit=occupied.some(r=>tag[2]>r[0]&&tag[0]<r[2]&&tag[3]>r[1]&&tag[1]<r[3]);
            if(largeEnough&&!hit&&tag[0]>5&&tag[2]<width-5&&tag[3]<height-6){
              g.lineWidth=3.4;g.strokeStyle='#fff1c6';g.strokeText(title,x,dy);
              g.fillStyle='#652316';g.fillText(title,x,dy);
              occupied.push(tag);coords.set(group,{rect:tag,cell:group.items[0].cell});
            }
          }
          continue;
        }
        const label=group.label||'未命名';
        const f=selected?17:clamp(Math.round(8+Math.pow(pixels,.25)),level?11:14,level===0?(width<540?20:29):level===1?20:15);
        g.font=(level===0?'700 ':'600 ')+f+'px "Noto Serif CJK SC","Songti SC","SimSun",serif';
        // Same reading hierarchy as the game: larger horizontal polity names,
        // then province names, then compact named seats. The editor's one
        // cinnabar tab is only for the unambiguously selected record.
        const land=level===2&&scene.layer==='terrain'?TM.ScrollAtlasModel.terrainLabel(group.group.r.terrain):'';
        const max=Math.max(5,Math.floor((width-45)/f)),chars=Array.from(label);
        const sub=land&&label.length+land.length+2<=max&&(selected||pixels>5500)?' · '+land:'';
        const text=(chars.length>max?chars.slice(0,max-1).join('')+'…':label)+sub;
        const [px,py]=[x,y],w=g.measureText(text).width/2+(selected?9:6),h=f*.62+(selected?4:2);
        if(!selected && (px<w+1||px>width-w-1||py<h||py>height-h||w*2>Math.max(50,Math.sqrt(pixels)*2.8))) continue;
        const rect=[px-w,py-h,px+w,py+h];
        if(!selected&&occupied.some(b=>rect[2]>b[0]&&rect[0]<b[2]&&rect[3]>b[1]&&rect[1]<b[3])) continue;
        occupied.push(rect);
        if(selected){
          const left=px-w,top=py-h;
          g.fillStyle='#873323';g.fillRect(left,top,2*w,2*h);
          g.strokeStyle='#ffeecc';g.lineWidth=.8;g.strokeRect(left+.4,top+.4,2*w-.8,2*h-.8);
          g.fillStyle='#fff0d2';g.fillText(text,px,py);
        }else{
          g.lineWidth=level===0?4:level===1?3:2.3;g.strokeStyle='#fff0cff0';g.strokeText(text,px,py);
          g.fillStyle=darkInk;g.fillText(text,px,py);
          if(level===2&&scene.layer!=='roads'&&pixels>3900){
            g.fillStyle='#4b372b';g.fillRect(px-1.7,py+h+.7,3.4,3.4);
            g.strokeStyle='#f9e7b7e8';g.lineWidth=.8;g.strokeRect(px-1.7,py+h+.7,3.4,3.4);
          }
        }
        coords.set(group.group,{rect,cell:group.items[0].cell});
      }
      if(!scene.boundary&&!scene.drawing&&scene.layer!=='roads'&&water){
        const inkLabels=water.rivers.slice(0,10).map(({name,center,length})=>({name,center,length})).concat(water.seas.map(s=>({...s,length:80/scale})));
        g.font='500 12px "Noto Serif CJK SC","Songti SC","SimSun",serif';
        for(const row of inkLabels){
          if(!row.name||row.length*scale<52)continue;
          const [x,y]=toScreen(row.center),w=g.measureText(row.name).width/2+5,h=8,q=[x-w,y-h,x+w,y+h];
          if(x<w+11||x>width-w-11||y<h+10||y>height-h-10||occupied.some(b=>q[2]>b[0]&&q[0]<b[2]&&q[3]>b[1]&&q[1]<b[3]))continue;
          occupied.push(q);
          g.strokeStyle=layered?'#e6e0c7dc':'#f2e8d0e5';g.lineWidth=3;g.strokeText(row.name,x,y);g.fillStyle=layered?'#254d5d':'#58525b';g.fillText(row.name,x,y);
        }
      }
      g.restore();
    }
    function drawSeas(extent){
      if(!water?.seas.length||scene.boundary||scene.drawing)return;
      if(!symbols.has('sea-wave'))symbols.set('sea-wave',new Path2D('M-18 0Q-15 0 -12 -3Q-8 -7 -4 -3Q0 2 4 -2Q8 -6 12 -2Q15 1 19 -1M-12 5Q-8 2 -4 4Q0 7 4 4Q8 1 12 3'));
      for(const row of water.seas){
        if(!extentHits(row.box,extent))continue;
        // Keep the recorded name and marks, not a hard polygon edge in open water.
        // Wave signs are clipped to existing sea polygons and muted underneath land boundaries.
        const [l,t,r,b]=row.box,ww=(r-l)*scale,hh=(b-t)*scale;
        if(ww<42||hh<29)continue;
        let painted=0;
        for(const [wx,wy] of [[.27,.37],[.63,.61],[.38,.76],[.81,.36],[.52,.22]]){
          const [x,y]=toScreen([l+(r-l)*wx,t+(b-t)*wy]);
          if(x<16||x>width-16||y<11||y>height-11||![-13,0,13].every(dx=>g.isPointInPath(row.p,dpr*(x+dx),dpr*y,'evenodd')))continue;
          g.save();g.clip(row.p,'evenodd');g.setTransform(dpr,0,0,dpr,dpr*x,dpr*y);
          g.strokeStyle='#5f566c67';g.lineWidth=.72;g.stroke(symbols.get('sea-wave'));g.restore();
          if(++painted>=Math.min(4,Math.floor(ww/46)+1))break;
        }
      }
    }
    function extentHits(b,v){return !(b[0]>v[2]||b[2]<v[0]||b[1]>v[3]||b[3]<v[1]);}
    function drawRivers(extent){
      if(!water?.rivers.length||scene.boundary||scene.drawing||scene.layer==='roads')return;
      for(const [i,row] of water.rivers.entries()){
        if(!extentHits(row.box,extent))continue;
        const wt=i<5?1.60:1.03;
        stroke(row.path,layered?'#e6e4c5ac':'#f6eaccc0',wt+1.1);
        stroke(row.path,layered?(i<5?'#284d60c5':'#355a6bb0'):(i<5?'#524957b0':'#6158669c'),wt);
      }
    }
    function drawRelief(visible){
      if(scene.boundary||scene.drawing||scene.roads||scene.layer==='roads')return;
      const detailed=scene.layer==='terrain',stamps=[],spacing=detailed?29:39;
      if(!symbols.has('ridge-wash')){symbols.set('ridge-wash',new Path2D(ridgeWash));symbols.set('ridge-line',new Path2D(ridgeLine));}
      for(const it of visible){
        const major=it.relief==='peak'||it.relief==='hill',area=it.area*scale*scale;
        if(!it.active||!it.relief||area<(major?(detailed?510:620):(detailed?1000:2000)))continue;
        const [x,y]=toScreen(it.center),w=(it.box[2]-it.box[0])*scale,h=(it.box[3]-it.box[1])*scale;
        const number=keyHash(it.cell.id),k=clamp(Math.min(w,h)/49,.43,major?1.32:1);
        if(x<-5||x>width+5||y<-13||y>height+13)continue;
        if(!symbols.has(it.relief))symbols.set(it.relief,new Path2D(relief[it.relief]));
        const sign=number%2?1:-1,offset=9+7*k;
        let pos;
        for(const dy of [sign*offset,-sign*offset,0]){
          const cy=y+dy;
          if(stamps.some(([u,v])=>Math.abs(u-x)<spacing*k&&Math.abs(v-cy)<Math.min(19,14*k))||cy<0||cy>=height)continue;
          if([0,-11*k,11*k].every(dx=>g.isPointInPath(it.path,dpr*(x+dx),dpr*cy,'evenodd'))){pos=cy;break;}
        }
        if(pos==null)continue;
        g.save();g.clip(it.path,'evenodd');
        g.setTransform(dpr*k,0,0,dpr*k,dpr*x,dpr*pos);
        if(major){
          const flip=number%5===3?-1:1;g.scale(flip,it.relief==='hill'?.69:1);
          g.fillStyle=detailed?'#6c514040':'#73605038';g.fill(symbols.get('ridge-wash'));
          g.strokeStyle=detailed?'#3c3029b3':'#5140399a';g.lineWidth=(major?1.01:.78)/k;g.stroke(symbols.get('ridge-line'));
        }else{
          g.strokeStyle=detailed?'#5d4a46b0':'#6a544780';g.lineWidth=.95/k;g.stroke(symbols.get(it.relief));
        }
        g.restore();stamps.push([x,pos]);if(stamps.length>=155)break;
      }
    }
    function engraveSelected(it){
      if(!it||scene.boundary)return;
      g.save();g.clip(it.path,'evenodd');g.setTransform(dpr,0,0,dpr,0,0);
      g.fillStyle='#aa473c19';g.fillRect(0,0,width,height);
      g.restore();
    }
    // An overview of graph links, not imaginary traces traced across the land.
    function drawNetwork(){
      if(scene.layer!=='roads'||scene.roads||scene.boundary||scene.drawing)return;
      if(!network){
        network={land:new Path2D(),post:new Path2D(),water:new Path2D()};
        const byId=new Map(items.filter(i=>!i.cell.why).map(i=>[i.cell.id,i]));
        const M=TM.ScrollAtlasModel,rows=new Map();
        for(const r of Array.isArray(index.map.roads)?index.map.roads:[]){
          if(!r||!byId.has(r.from)||!byId.has(r.to))continue;
          const key=M.routeKey(r.from,r.to);rows.set(key,rows.has(key)?null:r);
        }
        for(const [id,it] of byId){
          if(!Array.isArray(it.cell.r.neighbors))continue;
          for(const to of it.cell.r.neighbors){
            const other=byId.get(to);
            if(!other||id>=to||!Array.isArray(other.cell.r.neighbors)||!other.cell.r.neighbors.includes(id))continue;
            const r=rows.get(M.routeKey(id,to));
            if(r===null)continue;
            const line=r&&r.type!=='land'?network.water:r?.hasPostRoad?network.post:network.land;
            line.moveTo(...it.center);line.lineTo(...other.center);
          }
        }
      }
      g.save();stroke(network.land,scale/base<2?'#604b4274':'#634f48ad',scale/base<2?.85:1.1);
      g.setLineDash([3/scale,4/scale]);stroke(network.water,'#55566b',1.9);
      g.setLineDash([]);stroke(network.post,'#fff0ce',4);stroke(network.post,'#a52d1a',2.4);
      g.restore();
    }
    function drawRoutes(selected) {
      if(!selected||!scene.roads?.length)return;
      const from=toScreen(selected.center);
      g.save();g.setTransform(dpr,0,0,dpr,0,0);
      for(const road of scene.roads){
        const end=byIndex.get(index.byId.get(road.to)?.[0]?.i);
        if(!end||road.why)continue;
        const to=toScreen(end.center);
        const color=road.type!=='land'?'#53566e':road.hasPostRoad?'#96291c':'#594b43';
        g.beginPath();g.moveTo(...from);g.lineTo(...to);g.strokeStyle='#ffefcd';g.lineWidth=5;g.setLineDash([]);g.stroke();
        g.strokeStyle=color;g.lineWidth=road.hasPostRoad?3:2;g.setLineDash(road.hasPostRoad?[]:road.type!=='land'?[2,5]:[6,4]);g.stroke();
        g.setLineDash([]);g.beginPath();g.arc(to[0],to[1],5,0,Math.PI*2);g.fillStyle=color;g.fill();g.strokeStyle='#fff0ce';g.lineWidth=2;g.stroke();
      }
      g.restore();
    }
    function draw() {
      frame=0;if(disposed||!index||!width||!height) return;
      g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,canvas.width,canvas.height);
      g.setTransform(dpr*scale,0,0,dpr*scale,dpr*tx,dpr*ty);
      g.lineJoin='round';g.lineCap='round';
      const draft=scene.boundary||scene.drawing?null:overview(topology,lines,items,byIndex,scale*dpr);
      const b=viewport(),visible=items.filter(({box})=>extentHits(box,b));
      const ink=draft?.lines||visibleBorders(lines,items,b,scale),trace=it=>draft?.paths.get(it.cell.i)||it.path;
      canvas.dataset.detail=draft?'overview':'exact';
      canvas.dataset.displayed=draft?draft.retained+'/'+draft.total:'original';
      layered=Boolean(cloth?.draw(g,artwork));
      if(canvas.dataset.relief!==(layered?'real':'paper'))canvas.dataset.relief=layered?'real':'paper';
      if(!layered)drawSeas(b);
      stroke(ink.coast,'#4d342026',3.6);
      for(const it of visible) {
        const p=trace(it);
        g.fillStyle=layered?it.ink:it.fallback;
        g.globalAlpha=layered?it.weighted:1;
        g.fill(p,'evenodd');
        // Avoid the opaque hairline used for seam correction on paper when
        // geographic relief is visible beneath translucent ownership fills.
        if(!layered&&scene.level<2&&topology)stroke(p,it.fallback,.81);
      }
      g.globalAlpha=1;
      if(!layered)drawRelief(visible);
      drawRivers(b);
      if(scene.level===2||!topology)for(const it of visible)
        stroke(trace(it),it.active?'#553d2a94':'#664f3d58',it.active?.91:.54);
      if(scene.level>0) {
        stroke(ink.circuit,'#f9e9c1a1',scene.level===2?2.1:2.9);
        stroke(ink.circuit,'#68503bcb',scene.level===2?1.02:1.38);
      }
      stroke(ink.coast,'#fff0c99e',1.78);
      stroke(ink.coast,'#654d38cd',.92);
      if(scene.litTerrain)stroke(ink.realm,'#684c425d',1.02);
      else {
        if(scene.level<2)stroke(ink.realm,'#553b2250',scene.level===0?7:5);
        stroke(ink.realm,'#ffeac9bc',2.85);
        stroke(ink.realm,'#4d3223f4',scene.level===0?1.56:1.29);
      }
      for(const it of visible) {
        const c=it.cell;
        if((scene.level===0&&hover?.owner===c.owner)||(scene.level===1&&hover?.slice===c.slice)||(scene.level===2&&hover===c)) {
          g.fillStyle='#fff0d36e';g.fill(trace(it),'evenodd');
        }
      }
      const selected=scene.selected&&byIndex.get(scene.selected.i);
      if(scene.litTerrain)for(const it of visible)if(it.active)stroke(trace(it),'#844e3edc',1.2);
      if(scene.multi?.size)for(const it of visible)if(scene.multi.has(it.cell.id)){
        const p=trace(it);
        g.fillStyle='#b32d1c47';g.fill(p,'evenodd');
        stroke(p,'#ffedbc',4.4);stroke(p,'#902b1d',2.1);
      }
      drawNetwork();engraveSelected(selected);
      if(selected) {stroke(selected.path,'#fff1c0',5);stroke(selected.path,'#8c2815',2.6);}
      drawRoutes(selected);labels(visible);drawHandles();drawWorkingShape();
      g.setTransform(1,0,0,1,0,0);
      api.zoomed?.(scale/base,auto);
    }
    function schedule() {if(!frame&&!disposed) frame=requestAnimationFrame(draw);}
    function hit(x,y) {
      for(const {rect,cell} of coords.values()) if(inside(rect,x,y)) return cell;
      const [u,v]=toMap(x,y);
      const viable=it=>it&&inside(it.box,u,v)&&g.isPointInPath(it.path,u,v,'evenodd');
      const cached=byIndex.get(lastHit);if(viable(cached)) return cached.cell;
      for(let i=items.length-1;i>=0;i--) if(viable(items[i])) {lastHit=items[i].cell.i;return items[i].cell;}
      return null;
    }
    function local(e) {const b=canvas.getBoundingClientRect();return [e.clientX-b.left,e.clientY-b.top];}
    function nearby(x,y,r) {
      const candidates=target ? [target,...visibleNodes]:visibleNodes;
      let d=r*r,out=null;
      for(const p of candidates) {const dist=sq(toScreen(p),[x,y]);if(dist<d) {out=p;d=dist;}}
      return out;
    }
    function pointerDown(e) {
      if(e.button!==0||api.disabled()) return;
      e.preventDefault();api.hideMenu?.();api.hover?.(null);
      const p=local(e);activeTouches.set(e.pointerId,p);canvas.setPointerCapture(e.pointerId);
      if(activeTouches.size===1) {
        const vertex=scene.boundary?nearby(...p,e.pointerType==='touch'?18:10):null;
        gesture={start:p,tx,ty,moved:false,vertex};drag=!!vertex;
        if(vertex&&vertex!==target) select(vertex);
      } else if(activeTouches.size===2) {
        const [a,b]=activeTouches.values(),center=[(a[0]+b[0])/2,(a[1]+b[1])/2];
        gesture={pinch:true,dist:Math.max(1,Math.sqrt(sq(a,b))),origin:toMap(...center),scale};drag=false;
      }
    }
    function pointerMove(e) {
      if(api.disabled()) return;
      const p=local(e);
      if(!activeTouches.has(e.pointerId)) {
        if(e.pointerType!=='mouse'||activeTouches.size) return;
        const c=scene.drawing?null:hit(...p);
        canvas.style.cursor=scene.boundary||scene.drawing?'crosshair':c?'pointer':'grab';
        if(hover!==c) {hover=c;schedule();}
        api.hover?.(scene.boundary?null:c,p);return;
      }
      activeTouches.set(e.pointerId,p);
      if(!gesture) return;
      if(gesture.pinch) {
        if(activeTouches.size!==2) return;
        const [a,b]=activeTouches.values(),center=[(a[0]+b[0])/2,(a[1]+b[1])/2];
        auto=false;scale=clamp(gesture.scale*Math.sqrt(sq(a,b))/gesture.dist,minZoom(),maxZoom());
        tx=center[0]-gesture.origin[0]*scale;ty=center[1]-gesture.origin[1]*scale;limit();schedule();return;
      }
      gesture.moved=gesture.moved||sq(p,gesture.start)>16;
      if(!gesture.moved) return;
      if(drag) {setTarget(toMap(...p));return;}
      auto=false;tx=gesture.tx+p[0]-gesture.start[0];ty=gesture.ty+p[1]-gesture.start[1];
      canvas.style.cursor='grabbing';limit();schedule();
    }
    function pointerEnd(e) {
      if(!activeTouches.has(e.pointerId)) return;
      activeTouches.delete(e.pointerId);
      const old=gesture;gesture=null;drag=false;canvas.style.cursor='';
      if(old?.moved||old?.pinch)schedule(); // 拖放结束后恢复纸面叠印。
      if(e.type!=='pointerup'||!old||old.pinch||old.moved||api.disabled()) return;
      const p=local(e);
      if(scene.boundary) {
        if(chosen&&!old.vertex) setTarget(toMap(...p));
        return;
      }
      if(scene.drawing) return pointToDraw(p);
      const cell=hit(...p);
      if(cell) api.choose(cell);
    }
    const events=new AbortController(),on=(type,fn,opts={})=>canvas.addEventListener(type,fn,{...opts,signal:events.signal});
    on('pointerdown',pointerDown);on('pointermove',pointerMove);
    for(const type of ['pointerup','pointercancel','lostpointercapture']) on(type,pointerEnd);
    on('pointerleave',()=>{hover=null;api.hover?.(null);schedule();});
    on('wheel',e=>{if(api.disabled()) return;e.preventDefault();zoom(Math.exp(-clamp(e.deltaY,-180,180)*.0025),...local(e));},{passive:false});
    const resizeObserver=new ResizeObserver(resize);resizeObserver.observe(canvas);
    return {
      set,zoom,fit:()=>fit(),clearPoint,nudge,repaint:schedule,readCamera,restoreCamera,
      realmPaint:(color,key)=>shade?.realms.get(key)||ownershipKey(color,key),
      selection:()=>({from:chosen,to:target,step:1/scale}),hasShape:c=>byIndex.has(c.i),
      pan:(x,y)=>{auto=false;tx+=x;ty+=y;limit();schedule();},
      dispose:()=>{disposed=true;events.abort();resizeObserver.disconnect();cancelAnimationFrame(frame);
        activeTouches.clear();coords.clear();items=[];byIndex.clear();oldGeometry=[];oldSlots=[];focusCells=[];worldBounds=null;nodes=[];visibleNodes=[];
        index=scene=topology=lines=chosen=target=hover=gesture=lastMap=artwork=shade=null;memo.realm.clear();memo.circuit.clear();
        canvas.width=1;canvas.height=1;}
    };
  }
  function terrainKey(name) {
    const spec=Object.hasOwn(physical,name)?physical[name]:null;
    return {color:mix(spec?.[0]||'#bfb49a',paperTone,.08),path:spec?relief[spec[1]]:''};
  }
  TM.ScrollAtlasView=Object.freeze({create,terrainKey,ownershipKey});
})(window);
