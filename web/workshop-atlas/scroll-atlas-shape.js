/* 著卷 · 勘界。坐标只来自本卷；几何校验和所有镜像写入在同一个候选上完成。 */
(function (global, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../tm-map-realm-layout.js'));
  else (global.TM = global.TM || {}).ScrollAtlasShape = factory(global.TMMapRealmLayout);
})(typeof window === 'undefined' ? this : window, function (layout) {
  'use strict';
  const arr = x => Array.isArray(x) ? x : [];
  const owns = (o,k) => Object.prototype.hasOwnProperty.call(o,k);
  const point = p => Array.isArray(p) ? p : [p?.x, p?.y];
  const valid = p => Array.isArray(p) && p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]);
  const eq = (a,b) => Math.abs(a[0]-b[0]) < 1e-7 && Math.abs(a[1]-b[1]) < 1e-7;
  const dist = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);
  const cross = (a,b,c) => (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  const sgn = x => x < -1e-8 ? -1 : x > 1e-8 ? 1 : 0;
  const size = ring => ring.length-(ring.length > 1 && eq(ring[0],ring[ring.length-1]) ? 1 : 0);
  const between = (x,a,b) => x >= Math.min(a,b)-1e-7 && x <= Math.max(a,b)+1e-7;
  function on(a,b,p) {
    return between(p[0],a[0],b[0]) && between(p[1],a[1],b[1]) && !sgn(cross(a,b,p));
  }
  function intersects(a,b,c,d) {
    return on(a,b,c) || on(a,b,d) || on(c,d,a) || on(c,d,b) ||
      (sgn(cross(a,b,c))*sgn(cross(a,b,d)) < 0 && sgn(cross(c,d,a))*sgn(cross(c,d,b)) < 0);
  }
  function triangle(p,a,b,c) {
    const w=sgn(cross(a,b,c));
    return w && w*sgn(cross(a,b,p))>=0 && w*sgn(cross(b,c,p))>=0 && w*sgn(cross(c,a,p))>=0;
  }
  function area(ring) {
    let a=0;
    for(let i=1;i+1<ring.length;i++) a+=cross(ring[0],ring[i],ring[i+1]);
    return a/2;
  }
  function ringOf(source) {
    if(!Array.isArray(source)) return [];
    if(typeof source[0]==='number') {
      if(source.length%2) return [];
      const ring=[];
      for(let i=0;i<source.length;i+=2) ring.push([source[i],source[i+1]]);
      return ring;
    }
    return Array.isArray(source[0]) ? source : source.map(point);
  }
  // Shape is always an array of polygons, each [outer, ...holes]. Keep source rings by
  // reference while reading; only changed regions ever have their geometry copied.
  function polygons(region) {
    const g=region?.geometry;
    if(g?.type==='Polygon' && Array.isArray(g.coordinates)) return [g.coordinates];
    if(g?.type==='MultiPolygon' && Array.isArray(g.coordinates)) return g.coordinates;
    const ring=ringOf(region?.points?.length ? region.points : region?.polygon?.length ? region.polygon : region?.coords);
    if(ring.length) return [[ring,...arr(region.holes).map(ringOf)],...arr(region.extraPolygons).map((r,i)=>[ringOf(r),...arr(region.extraPolygonHoles?.[i]).map(ringOf)])];
    if(region?.d || region?.path) return arr(layout?.ringsFromPath(region.d || region.path)).map(r=>[ringOf(r)]);
    return [];
  }
  // 这一圈画得成地块么：点都在图里、围得出面积。定了版的一圈（冻住的）不会再变，查过一回就记着
  const sounded=new WeakMap();
  function sound(ring,w,h) {
    if(!Array.isArray(ring)||ring.length<3) return false;
    const key=w+'x'+h,had=sounded.get(ring);
    if(had?.key===key) return had.ok;
    const ok=!ring.some(p=>!valid(p)||p[0]<0||p[1]<0||p[0]>w||p[1]>h)&&Math.abs(area(ring))>=1e-11;
    if(Object.isFrozen(ring)) sounded.set(ring,{key,ok});
    return ok;
  }
  // 两份地界一样么。同一份稿子的两幅图、国师另抄的草稿，多半就是同一块，不必逐点看
  const alike=(a,b)=>a===b||Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>alike(v,b[i]));
  function bbox(polys) {
    const b=[Infinity,Infinity,-Infinity,-Infinity];
    for(const poly of polys) for(const ring of arr(poly)) for(const p of arr(ring)) {
      if(!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
      if(p[0]<b[0]) b[0]=p[0]; if(p[1]<b[1]) b[1]=p[1];
      if(p[0]>b[2]) b[2]=p[0]; if(p[1]>b[3]) b[3]=p[1];
    }
    return b;
  }
  function pathOf(polys) {
    const n = x => +x.toFixed(9);
    return polys.map(poly=>poly.map(ring=>ring.map((p,i)=>(i?'L':'M')+n(p[0])+','+n(p[1])).join(' ')+' Z').join(' ')).join(' ');
  }
  function format(old,ring) {
    return typeof old?.[0]==='number' ? ring.flat() :
      old?.[0] && !Array.isArray(old[0]) ? ring.map((p,i)=>({...old[i],x:p[0],y:p[1]})) : ring;
  }
  function shapeValues(r,polys) {
    const original=polygons(r),primary=polys[0][0],path=pathOf(polys),result={path};
    if((r.d || r.path) && !r.geometry && /[AaCcHhQqSsTtVv]|[mlz]/.test(r.d || r.path)) throw Error('此旧图含曲线或相对坐标，无法安全转写。');
    if(r.geometry && !['Polygon','MultiPolygon'].includes(r.geometry.type)) throw Error('不支持此类混合几何。');
    if(r.geometry) result.geometry={...r.geometry,coordinates:r.geometry.type==='Polygon'?polys[0]:polys};
    if(owns(r,'d')) result.d=path;
    for(const key of ['points','polygon','coords']) if(Array.isArray(r[key]) && r[key].length) {
      const old=ringOf(r[key]);
      if(size(old)!==size(original[0][0]) || old.slice(0,size(old)).some((p,i)=>!valid(p)||dist(p,original[0][0][i])>0.001))
        throw Error('地块的多份顶点记录不一致，未强行覆盖。');
      const normalized=primary.slice(0,size(primary));
      if(old.length>size(old)) normalized.push(normalized[0]);
      result[key]=format(r[key],normalized);
    }
    if(Array.isArray(r.holes)) result.holes=polys[0].slice(1).map((ring,i)=>format(r.holes[i],ring));
    if(Array.isArray(r.extraPolygons)) result.extraPolygons=polys.slice(1).map((p,i)=>format(r.extraPolygons[i],p[0]));
    if(Array.isArray(r.extraPolygonHoles)) result.extraPolygonHoles=polys.slice(1).map((p,i)=>p.slice(1).map((ring,j)=>format(r.extraPolygonHoles[i]?.[j],ring)));
    return result;
  }
  // 任选方向只改变一个共边内点，不走端点、不跨界，也不猜飞地属于哪一段。
  // 复核仍要走 move，它会对全卷的相邻多边形、治所、交叉与重叠进行检查。
  function seam(left,right) {
    const key=p=>JSON.stringify(p),edge=(a,b)=>JSON.stringify(a<b?[a,b]:[b,a]);
    const listed=new Set(),nodes=new Map(),seen=new Set();
    const visit=(r,fn)=>{
      for(const poly of polygons(r)) for(const ring of poly){
        const n=size(ring);
        if(n<3||!ring.every(valid))throw Error('两地的界线数据不完整。');
        for(let j=0;j<n;j++)fn(ring[j],ring[(j+1)%n]);
      }
    };
    visit(left,(a,b)=>{const k=edge(key(a),key(b));if(listed.has(k))throw Error('首地边界含有重合线段，不能自动选点。');listed.add(k);});
    const connect=(p,to)=>{
      const k=key(p);
      if(!nodes.has(k))nodes.set(k,{p,links:[]});
      nodes.get(k).links.push(to);
    };
    visit(right,(a,b)=>{
      const x=key(a),y=key(b),k=edge(x,y);
      if(!listed.has(k))return;
      if(seen.has(k)||eq(a,b))throw Error('两地的共界有重叠或零长度段。');
      seen.add(k);connect(a,y);connect(b,x);
    });
    if(!seen.size)throw Error('这两处没有可识别的共同边界，不能代画陆界。');
    const list=[...nodes.entries()],ends=list.filter(([,n])=>n.links.length===1).sort(([x],[y])=>x<y?-1:x>y?1:0);
    if(ends.length!==2||list.some(([,n])=>n.links.length>2))throw Error('两地有多段或闭合共界。请在图上指定一个白点。');
    const chain=[];let prev=null,here=ends[0][0],length=0;
    while(here!=null&&chain.length<=nodes.size){
      const {p,links}=nodes.get(here);
      if(prev!==null)length+=dist(p,chain.at(-1).p);
      chain.push({p,length});
      [prev,here]=[here,links.find(x=>x!==prev)];
    }
    if(chain.length!==nodes.size)throw Error('两地有不相连的共界。请在图上指定一个白点。');
    if(chain.length<3)throw Error('共界只有两个端点，不能自动改动邻地交汇处。请先点选界点。');
    return {chain,length};
  }
  function nudgeCommon(map,left,right,direction) {
    const d=({东:[1,0],西:[-1,0],南:[0,1],北:[0,-1]})[direction];
    if(!valid(d))throw Error('请指定向东、南、西或北微移。');
    const {chain,length}=seam(left,right);
    const candidates=[];
    for(let i=1;i<chain.length-1;i++){
      const pt=chain[i],p=pt.p,a=chain[i-1].p,b=chain[i+1].p;
      const step=Math.min(dist(a,p)*.14,dist(b,p)*.14,Math.max(+map.width||1200,+map.height||720)*.00024);
      if(step<1e-5||Math.abs((a[0]-b[0])*d[1]-(a[1]-b[1])*d[0])<dist(a,b)*.15)continue;
      candidates.push({from:p,to:p.map((v,k)=>d[k]?+(v+step*d[k]).toFixed(7):v),offset:Math.abs(pt.length-length/2)});
    }
    if(!candidates.length)throw Error('此方向几乎沿着共界，无法安全微调。请改方向或在图上选点。');
    const {from,to}=candidates.sort((a,b)=>a.offset-b.offset)[0];
    const moved=move(map,map.regions.indexOf(left),from,to);
    if(moved.regions.length!==2||![left,right].every(r=>moved.regions.some(row=>map.regions[row.i]===r)))
      throw Error('候选点还牵涉其他地块。请在图上重新选点。');
    return {from:from.slice(),to};
  }
  function move(map,index,from,to) {
    if(!valid(from) || !valid(to)) throw Error('请点选现有界点，再指定新位置。');
    const distance=dist(from,to);
    if(distance<=1e-6) throw Error('界点未移动。');
    if(to[0]<0||to[1]<0||to[0]>Number(map.width||Infinity)||to[1]>Number(map.height||Infinity)) throw Error('界点必须留在图幅内。');
    const touched=[],spokes=[],all=[];
    for(const [i,r] of arr(map.regions).entries()) {
      if(!r) continue;
      const polys=polygons(r),b=bbox(polys);
      all.push({i,r,polys,b});
      if(!between(from[0],b[0],b[2]) || !between(from[1],b[1],b[3])) continue;
      const hits=[];
      for(const [pi,p] of polys.entries()) for(const [ri,ring] of p.entries()) {
        if(!Array.isArray(ring)||!ring.every(valid)||size(ring)<3) throw Error('相邻地块的轮廓无效，无法勘界。');
        const len=size(ring);
        for(let j=0;j<len;j++) if(eq(from,ring[j])) hits.push({pi,ri,j,ring,len});
      }
      if(!hits.length) continue;
      if(hits.length>1 || r.mutable===false) throw Error('此处为重合界点或锁定区，换一个相邻点。');
      const {pi,ri,j,ring,len}=hits[0];
      const prev=ring[(j+len-1)%len],next=ring[(j+1)%len];
      for(const p of [prev,next]) {
        if(eq(p,to)||dist(from,p)<1e-6) throw Error('界点不能重合。');
        let spoke=spokes.find(s=>eq(s.p,p));
        if(!spoke) spokes.push(spoke={p,regions:[]});
        spoke.regions.push(i);
      }
      const nextRing=ring.slice();nextRing[j]=to;
      if(j===0&&ring.length>len) nextRing[len]=to;
      const a=area(ring),b2=area(nextRing);
      if(a*b2<=0 || Math.abs((a-b2)/a)>.2) throw Error('移动过大或使轮廓翻转，请缩小调整幅度。');
      const changed=polys.slice();changed[pi]=polys[pi].slice();changed[pi][ri]=nextRing;
      touched.push({i,r,polys:changed});
    }
    if(!touched.some(x=>x.i===index)) throw Error('当前地块没有这个界点，请重新选点。');
    if(spokes.some(s=>s.regions.length>2) || spokes.filter(s=>s.regions.length===1).length>2)
      throw Error('邻接轮廓不成对，无法保证无缝，请换一个界点。');
    const longest=Math.max(...spokes.map(s=>dist(s.p,from)));
    if(distance>longest*.85 || distance>Math.max(Number(map.width)||0,Number(map.height)||0,1000)*.025)
      throw Error('仅限局部微调，请靠近原点。');
    for(let i=0;i<spokes.length;i++) for(let j=i+1;j<spokes.length;j++) {
      const a=spokes[i].p,b=spokes[j].p;
      if(on(to,a,b)||on(to,b,a)) throw Error('相邻边将重叠，请换个位置。');
    }
    // No new intersection or swept-over hole, island, junction, or reference seat.
    // Ordinary shared vertices move once across every adjacent polygon; a T-junction
    // lying inside a longer undecomposed segment is deliberately not editable here.
    const reach=longest+distance;
    for(const {r,polys,b} of all) {
      if(b[0]>from[0]+reach||b[2]<from[0]-reach||b[1]>from[1]+reach||b[3]<from[1]-reach) continue;
      for(const anchor of [r.center,r.referenceSeat,r.operationalPoint]) {
        const p=point(anchor);
        if(valid(p)&&spokes.some(s=>triangle(p,from,to,s.p))) throw Error('界线将越过治所或地块定位点。');
      }
      for(const poly of polys) for(const ring of poly) {
        if(!ring.every(valid)) throw Error('附近有不能安全识别的轮廓。');
        const n=size(ring);
        for(let j=0;j<n;j++) {
          const p=ring[j],q=ring[(j+1)%n];
          if(eq(p,from)||eq(q,from)) continue;
          if(on(p,q,from)) throw Error('此处有未分段的共边，请选择别的界点。');
          if(on(p,q,to)) throw Error('不能把界点移到另一条边上。');
          for(const {p:a} of spokes) {
            if(eq(a,p)||eq(a,q)) {
              if(on(to,a,eq(a,p)?q:p)) throw Error('界线将折回或与邻边重叠。');
              continue;
            }
            if(intersects(to,a,p,q)||triangle(p,from,to,a)||triangle(q,from,to,a))
              throw Error('移动会穿过其他轮廓，请换个位置。');
          }
        }
      }
    }
    const regions=touched.map(({i,r,polys})=>({i,id:String(r.id??r.mapRegionId??''),values:shapeValues(r,polys)}));
    const edges=[];
    for(const table of ['edges','roads'])for(const [i,e] of arr(map[table]).entries()) {
      if(!e || !Number.isFinite(e.sharedBoundaryLength)) continue;
      const pair=spokes.filter(s=>s.regions.length===2&&s.regions.every(j=>[String(e.from),String(e.to)].includes(String(map.regions[j].id??map.regions[j].mapRegionId))));
      if(!pair.length) continue;
      const delta=pair.reduce((v,s)=>v+dist(to,s.p)-dist(from,s.p),0),value=+(e.sharedBoundaryLength+delta).toFixed(6);
      if(value<=0) throw Error('本次移动会切断邻接关系。');
      edges.push({table,i,value});
    }
    return {regions,edges};
  }
  function makePolygon(map,points) {
    if(!Array.isArray(points)||points.length<3||points.length>161||!points.every(valid)) throw Error('请在画幅内依次点选 3 至 160 个界点。');
    const width=Number(map.width)||1200,height=Number(map.height)||720;
    const ring=points.map(p=>p.slice());
    if(eq(ring[0],ring.at(-1))) ring.pop();
    const n=ring.length;
    if(n<3||n>160) throw Error('请添加至少三个不同的界点。');
    if(ring.some(p=>!insideBox(p))) throw Error('请把界点画在图幅框线内。');
    function insideBox(p) { return p[0]>=0&&p[1]>=0&&p[0]<=width&&p[1]<=height; }
    const at=i=>ring[(i+n)%n],shared=new Map();
    for(let i=0;i<n;i++) {
      const a=at(i),b=at(i+1),c=at(i-1);
      if(dist(a,b)<1e-4||on(c,a,b)||on(a,b,c)) throw Error('界点重合或原路折回，请撤掉最后一点。');
      for(let j=i+1;j<n;j++) if(j!==i+1&&!(i===0&&j===n-1)&&intersects(a,b,at(j),at(j+1)))
        throw Error('界线交叉，不能形成一块地。请撤掉最后一点。');
    }
    if(Math.abs(area(ring))<Math.max(width*height*1e-9,.00001)) throw Error('地块面积太小，请将界点拉开。');
    function contains(r,p) {
      let yes=false;
      for(let i=0,j=r.length-1;i<r.length;j=i++) {
        const a=r[i],b=r[j];
        if(on(a,b,p)) return false;
        if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0]) yes=!yes;
      }
      return yes;
    }
    const box=bbox([[ring]]);
    for(const [i,r] of arr(map.regions).entries()) {
      if(!r) continue;
      const polys=polygons(r);
      if(!polys.length) continue;
      const bounds=bbox(polys);
      if(box[0]>bounds[2]||box[2]<bounds[0]||box[1]>bounds[3]||box[3]<bounds[1]) continue;
      for(const poly of polys) {
        if(poly.length!==1) throw Error('新勾地靠近复杂内环，不能确定是否留出空隙。请另选一处。');
        const old=poly[0],m=size(old);
        if(old.some(p=>contains(ring,p))||ring.some(p=>contains(old,p))) throw Error('新地块与「'+(r.name||r.id)+'」重叠。');
        for(let j=0;j<n;j++) for(let k=0;k<m;k++) {
          const a=at(j),b=at(j+1),c=old[k],d=old[(k+1)%m];
          if(!intersects(a,b,c,d)) continue;
          const same=eq(a,c)&&eq(b,d),reverse=eq(a,d)&&eq(b,c);
          if(same||reverse) {
            if((area(ring)*area(old)>0)===same) throw Error('共边两侧的地块不可互相覆盖。');
            shared.set(i,(shared.get(i)||0)+dist(a,b));continue;
          }
          const end=eq(a,c)||eq(b,c)||eq(a,d)||eq(b,d);
          if(end && ![c,d].some(p=>!eq(p,a)&&!eq(p,b)&&on(a,b,p)) && ![a,b].some(p=>!eq(p,c)&&!eq(p,d)&&on(c,d,p))) continue;
          throw Error('界线穿过已有地块。要拼接请依次点击已有界点。');
        }
      }
    }
    // Select an interior seat, not the bounding-box center of a concave polygon.
    let center=null,best=0;
    const ys=[...new Set(ring.map(p=>p[1]))].sort((a,b)=>a-b);
    for(let k=1;k<ys.length;k++) {
      const y=(ys[k-1]+ys[k])/2,xx=[];
      for(let j=0;j<n;j++) {
        const a=at(j),b=at(j+1);
        if((a[1]>y)!==(b[1]>y)) xx.push(a[0]+(y-a[1])*(b[0]-a[0])/(b[1]-a[1]));
      }
      xx.sort((a,b)=>a-b);
      for(let j=1;j<xx.length;j+=2) {
        const weight=(xx[j]-xx[j-1])*(ys[k]-ys[k-1]);
        if(weight>best) {best=weight;center=[(xx[j]+xx[j-1])/2,y];}
      }
    }
    if(!center) throw Error('地块没有足够的内部空间。');
    ring.push(ring[0].slice());
    const path=pathOf([[ring]]);
    return {shared,values:{geometry:{type:'Polygon',coordinates:[ring]},points:ring,polygon:ring.map(([x,y])=>({x,y})),coords:ring.flat(),path,d:path,center,centroid:center.slice()}};
  }
  // 只接受共享边界成对抵消后恰好剩一条外环的合并，拒绝隔海、点接或填洞。
  function join(a,b) {
    const A=a.slice(0,size(a)),B=b.slice(0,size(b));
    if(area(A)*area(B)<0)B.reverse();
    const key=p=>JSON.stringify(p),edges=new Map();
    let shared=0;
    for(const ring of [A,B])for(let i=0;i<ring.length;i++){
      const p=ring[i],q=ring[(i+1)%ring.length],u=key(p),v=key(q);
      if(edges.has(v+'>'+u)){edges.delete(v+'>'+u);shared++;continue;}
      if(edges.has(u+'>'+v))throw Error('两块地轮廓重叠，不能合并。');
      edges.set(u+'>'+v,{u,v,p});
    }
    if(!shared)throw Error('只能合并共享完整边线的相邻州县。');
    const byStart=new Map();
    for(const edge of edges.values()){
      if(byStart.has(edge.u))throw Error('合并将产生分叉或内环，不能安全合并。');
      byStart.set(edge.u,edge);
    }
    const start=byStart.keys().next().value,out=[];
    let k=start;
    while(byStart.has(k)){
      const e=byStart.get(k);out.push(e.p);byStart.delete(k);k=e.v;
    }
    if(!out.length||k!==start||byStart.size>0||Math.abs(Math.abs(area(out))-Math.abs(area(A))-Math.abs(area(B)))>.0001)
      throw Error('合并将丢失轮廓或产生内环，未执行。');
    return out;
  }
  // 拆分在原边界内寻找面积较均衡的合法对角线；新点只放在外边上，
  // 保留原治所所在一侧。每个候选沿用手绘的自交、重叠及共边检查。
  function partition(map,slot,ring) {
    const source=map.regions[slot],others=map.regions.filter((_,i)=>i!==slot);
    const points=ring.slice(0,size(ring)),c=point(source.center),full=Math.abs(area(points));
    function has(r,p){
      let hit=false;
      for(let i=0;i<r.length;i++){
        const a=r[i],b=r[(i+1)%r.length];
        if(on(a,b,p))return false;
        if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])hit=!hit;
      }
      return hit;
    }
    const candidates=[];
    function consider(a,b){
      const v=Math.abs(area(a)),w=Math.abs(area(b)),ratio=Math.min(v,w)/full;
      if(!Number.isFinite(ratio)||ratio<.10||Math.abs(v+w-full)>1e-5||area(a)*area(b)<=0)return;
      const x=a[0],y=a.at(-1);
      if(!has(points,[(x[0]+y[0])/2,(x[1]+y[1])/2]))return;
      const anchors=[c,point(source.referenceSeat),point(source.operationalPoint)].filter(valid);
      if(anchors.every(p=>has(a,p)))candidates.push({a,b,ratio});
      else if(anchors.every(p=>has(b,p)))candidates.push({a:b,b:a,ratio});
    }
    if(points.length>160)throw Error('此地界点过多，请先简化轮廓。');
    for(let i=0;i<points.length;i++)for(let j=i+2;j<points.length;j++) {
      if(!i&&j===points.length-1)continue;
      consider(points.slice(i,j+1),points.slice(j).concat(points.slice(0,i+1)));
    }
    if(!candidates.length)for(const [i,p] of points.entries()){
      const q=points[(i+1)%points.length];
      const mid=[p[0]*.64+q[0]*.36,p[1]*.64+q[1]*.36].map(x=>+x.toFixed(7));
      const loop=[mid,...points.slice(i+1),...points.slice(0,i+1)];
      for(let j=2;j<loop.length-1;j++)consider(loop.slice(0,j+1),loop.slice(j).concat([mid]));
    }
    for(const {a,b} of candidates.sort((u,v)=>v.ratio-u.ratio).slice(0,50)) {
      try {
        const old=makePolygon({...map,regions:others},a);
        makePolygon({...map,regions:others.concat(old.values)},b);
        return {kept:a,created:b};
      }catch(_){/* Try another genuine diagonal. */}
    }
    throw Error('未找到能保留原治所且不穿过邻地的界线。请另选州县或手工勾绘。');
  }
  return Object.freeze({polygons,bbox,area,sound,alike,pathOf,move,seam,nudgeCommon,size,valid,eq,makePolygon,join,partition});
});
