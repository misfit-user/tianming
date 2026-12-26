/* 著卷 · 踏勘。只读：一块地在哪里、多大、四邻各在哪一面、临不临水、是个什么形状。
 * 国师读图、落点凭它，割地、铺地的几样活也凭它；什么也不写。 */
(function (global, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./scroll-atlas-shape.js'));
  else (global.TM = global.TM || {}).ScrollAtlasSurvey = factory(global.TM.ScrollAtlasShape);
})(typeof window === 'undefined' ? this : window, function (shape) {
  'use strict';
  const arr = x => Array.isArray(x) ? x : [];
  const num = x => typeof x === 'number' && Number.isFinite(x);
  const pair = p => num(p?.[0]) && num(p?.[1]) ? [p[0],p[1]] : num(p?.x) && num(p?.y) ? [p.x,p.y] : null;
  const dist = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);
  const round = (x,n) => +x.toFixed(n);

  // ---------- 经纬 ----------
  // 官方几幅图都是等距经纬：图上走一格，经纬也走一格。写明投影的照它换算；没写、但留着一批「经纬—图上」
  // 对照点的，照对照点回推，差得远就不认。两样都没有（自绘的、虚构的天下），位置说成自左、自上百分之几。
  function projected(p) {
    const box=arr(p?.bbox),off=pair(p?.offset),kx=p?.scaleX??p?.scale,ky=p?.scaleY??p?.scale;
    if(p?.type!=='equirectangular'||box.length!==4||!box.every(num)||!off||!(kx>0)||!(ky>0)) return null;
    return {kx,bx:off[0]-box[0]*kx,ky:-ky,by:off[1]+box[3]*ky};
  }
  function fitted(map,span) {
    const rows=arr(map.geographicReferences).map(g=>[pair(g?.lonLat),pair(g?.xy)]).filter(([a,b])=>a&&b);
    if(rows.length<6) return null;
    const line=i=>{
      let u=0,v=0,uu=0,uv=0;
      for(const [a,b] of rows) {u+=a[i];v+=b[i];uu+=a[i]*a[i];uv+=a[i]*b[i];}
      const n=rows.length,k=(n*uv-u*v)/(n*uu-u*u),b=(v-k*u)/n;
      return rows.every(([p,q])=>Math.abs(p[i]*k+b-q[i])<=span*1e-4)?[k,b]:null;   // 点都挤在一条经线上，算不出斜率（NaN），也落在这里
    };
    const x=line(0),y=line(1);
    return x&&y&&x[0]>0&&y[0]<0?{kx:x[0],bx:x[1],ky:y[0],by:y[1]}:null;
  }
  const EARTH=6371;   // 千米
  // 两地相去多少千米（经纬度，大圆）
  function span([a,b],[c,d]) {
    const rad=Math.PI/180,h=Math.sin((d-b)*rad/2)**2+Math.cos(b*rad)*Math.cos(d*rad)*Math.sin((c-a)*rad/2)**2;
    return 2*EARTH*Math.asin(Math.min(1,Math.sqrt(h)));
  }
  const frames=new WeakMap();
  function frame(map) {
    if(frames.has(map)) return frames.get(map);
    const w=Number(map?.width)||0,h=Number(map?.height)||0,g=projected(map?.projection)||fitted(map||{},Math.max(w,h));
    let f;
    if(g) {
      const at=([x,y])=>[(x-g.bx)/g.kx,(y-g.by)/g.ky],rad=Math.PI/180;
      f={geo:true,exact:at,place:p=>{const q=at(p);return [round(q[0],2),round(q[1],2)];},point:([u,v])=>[u*g.kx+g.bx,v*g.ky+g.by],
        land:ring=>{   // 平方千米：按等积圆柱算，高纬的地不会显得过大
          let s=0;
          for(let i=0;i<ring.length;i++) {const a=at(ring[i]),b=at(ring[(i+1)%ring.length]);s+=(b[0]-a[0])*rad*(Math.sin(a[1]*rad)+Math.sin(b[1]*rad))/2;}
          return Math.abs(s)*EARTH*EARTH;
        }};
      const a=at([0,h]),b=at([w,0]);
      f.box=[a[0],a[1],b[0],b[1]].map(x=>round(x,1));
    } else f={geo:false,place:([x,y])=>[round(x/(w||1)*100,1),round(y/(h||1)*100,1)],point:([u,v])=>[u*w/100,v*h/100],land:ring=>Math.abs(shape.area(ring)),box:[0,0,100,100]};
    if(Object.isFrozen(map)) frames.set(map,f);   // 定了版的图不会再变，算一回就够
    return f;
  }

  // ---------- 一块地 ----------
  function holds(ring,[x,y]) {
    let odd=false;
    for(let i=0,j=ring.length-1;i<ring.length;j=i++) {
      const [ax,ay]=ring[i],[bx,by]=ring[j];
      if(ay>y!==by>y&&x<(bx-ax)*(y-ay)/(by-ay)+ax) odd=!odd;
    }
    return odd;
  }
  const inside=(polys,p)=>polys.some(poly=>poly.reduce((odd,ring)=>holds(ring,p)?!odd:odd,false));
  // 要一连问许多点在不在界内时用：界线先按高低分行收好，问一点只看它那一行
  function sieve(polys) {
    const [x0,y0,x1,y1]=shape.bbox(polys)||[0,0,0,0],segs=[];
    for(const ring of polys.flat()) for(let i=0,j=ring.length-1;i<ring.length;j=i++) if(ring[i][1]!==ring[j][1]) segs.push([ring[i],ring[j]]);
    const n=Math.min(2000,Math.max(1,segs.length>>1)),k=n/((y1-y0)||1),rows=Array.from({length:n+1},()=>[]);
    for(const s of segs) for(let r=Math.floor((Math.min(s[0][1],s[1][1])-y0)*k),to=Math.floor((Math.max(s[0][1],s[1][1])-y0)*k);r<=to;r++) rows[r].push(s);
    return ([x,y])=>{
      if(!(x>=x0&&x<=x1&&y>=y0&&y<=y1)) return false;
      let odd=false;
      for(const [[ax,ay],[bx,by]] of rows[Math.floor((y-y0)*k)]) if(ay>y!==by>y&&x<(bx-ax)*(y-ay)/(by-ay)+ax) odd=!odd;
      return odd;
    };
  }
  const ringArea=ring=>Math.abs(shape.area(ring));
  const area=polys=>polys.reduce((a,poly)=>a+poly.reduce((s,ring,i)=>s+(i?-1:1)*ringArea(ring),0),0);
  const mainOf=polys=>polys.reduce((a,b)=>!a||ringArea(b[0])>ringArea(a[0])?b:a,null);
  function middle(ring) {
    const o=ring[0];let a=0,x=0,y=0;
    for(let i=1;i+1<ring.length;i++) {
      const p=ring[i],q=ring[i+1],w=(p[0]-o[0])*(q[1]-o[1])-(p[1]-o[1])*(q[0]-o[0]);
      a+=w;x+=w*(p[0]+q[0]-2*o[0]);y+=w*(p[1]+q[1]-2*o[1]);
    }
    return a?[o[0]+x/a/3,o[1]+y/a/3]:o;
  }
  // 地心：大的那一片的重心；重心落在外头（弯月形、环湖）时，取同一高低上最宽的一段的中点
  function heart(polys) {
    const main=mainOf(polys);
    if(!main) return null;
    const c=middle(main[0]);
    if(inside([main],c)) return c;
    const cuts=[];
    for(const ring of main) for(let i=0,j=ring.length-1;i<ring.length;j=i++) {
      const [ax,ay]=ring[i],[bx,by]=ring[j];
      if(ay>c[1]!==by>c[1]) cuts.push((bx-ax)*(c[1]-ay)/(by-ay)+ax);
    }
    cuts.sort((a,b)=>a-b);
    let best=null;
    for(let i=0;i+1<cuts.length;i+=2) if(!best||cuts[i+1]-cuts[i]>best[1]-best[0]) best=[cuts[i],cuts[i+1]];
    return best?[(best[0]+best[1])/2,c[1]]:c;
  }
  // 治所：图上记着的治所、中心，落在界内才算数；没有便取地心
  function seat(r) {
    const polys=shape.polygons(r);
    for(const k of ['referenceSeat','operationalPoint','center','centroid']) {
      const p=pair(r?.[k]);
      if(p&&inside(polys,p)) return p;
    }
    return heart(polys);
  }
  // 多大：有经纬的图说平方千米，留两位有效数字；没有的说是中等一块地的几倍
  function sizes(idx) {
    const f=frame(idx.map),of=new Map(),raw=idx.cells.map(c=>{
      const s=shape.polygons(c.r).reduce((a,poly)=>a+poly.reduce((t,ring,i)=>t+(i?-1:1)*f.land(ring),0),0);
      return [c,Number.isFinite(s)?s:0];
    });
    const list=raw.map(x=>x[1]).filter(x=>x>0).sort((a,b)=>a-b),mid=list[list.length>>1]||1;
    for(const [c,s] of raw) of.set(c,f.geo?+s.toPrecision(2):round(s/mid,2));
    return of;
  }

  // ---------- 四邻 ----------
  const WINDS=['东','东北','北','西北','西','西南','南','东南'];
  const wind=(dx,dy)=>WINDS[(Math.round(Math.atan2(-dy,dx)/(Math.PI/4))+8)%8];
  // 图上的一点记成一个整数：两块地各记各的界点，差在小数末尾也认得是同一点
  function grid(map) {
    const q=6e7/Math.max(Number(map?.width)||0,Number(map?.height)||0,1);
    return p=>Math.round(p[0]*q)*67108864+Math.round(p[1]*q);
  }
  function edges(polys,node,fn) {
    for(const poly of polys) for(const [i,ring] of poly.entries()) for(let k=0,n=shape.size(ring);k<n;k++) {
      const a=ring[k],b=ring[(k+1)%n],x=node(a),y=node(b);
      if(x!==y) fn(x<y?x:y,x<y?y:x,a,b,i>0);
    }
  }
  // 一块地与四邻：各在哪一面、共界占它一圈的几成；余下的一段外头没有地——临海、临大湖，或到了图边。
  // 官方几幅图里有些界是两边各画各的，点对不上（压着一线，或隔着一线、一条江）：往外一步踏进哪一州，就算与它共界；
  // 踏进的那一州没登记成它的邻州，也列出来，标 loose。line 是共界的一段段
  function around(idx,c) {
    const node=grid(idx.map),mine=shape.polygons(c.r),o=middle((mainOf(mine)||[[[0,0]]])[0]),book=new Map();
    let whole=0;
    edges(mine,node,(x,y,a,b,hole)=>{
      if(!book.has(x)) book.set(x,[]);
      const len=dist(a,b);
      book.get(x).push({y,a,b,len,hole});
      if(!hole) whole+=len;
    });
    const face=list=>{   // 一串界朝哪一面：各段按长短出力，力气抵消了的是绕着一圈
      let x=0,y=0,len=0;
      for(const e of list) {const p=[(e.a[0]+e.b[0])/2,(e.a[1]+e.b[1])/2],d=dist(p,o)||1;x+=(p[0]-o[0])/d*e.len;y+=(p[1]-o[1])/d*e.len;len+=e.len;}
      return {len,wind:Math.hypot(x,y)<len*.35?'四面':wind(x,y)};
    };
    const rows=[],me=seat(c.r),near=[],open=[],by=new Map();
    for(const id of new Set(arr(c.r.neighbors).map(String))) {
      const n=idx.byId.get(id)?.length===1?idx.byId.get(id)[0]:null;
      if(!n||n===c) continue;
      const polys=shape.polygons(n.r),shared=[];
      edges(polys,node,(x,y)=>{const e=book.get(x)?.find(e=>e.y===y&&!e.by);if(e){e.by=n;shared.push(e);}});
      near.push({cell:n,polys,shared});
    }
    const side=Math.max(Number(idx.map?.width)||0,Number(idx.map?.height)||0,1),step=side/1000,home=sieve(mine),b=shape.bbox(mine)||[0,0,0,0];
    const has=n=>(n.has||(n.has=sieve(n.polys))),listed=new Set(near.map(n=>n.cell)),far=[];
    for(const n of idx.cells) if(n!==c&&!listed.has(n)) {
      const polys=shape.polygons(n.r),o=shape.bbox(polys);
      if(o&&o[0]<=b[2]+step&&o[2]>=b[0]-step&&o[1]<=b[3]+step&&o[3]>=b[1]-step) far.push({cell:n,polys,shared:[],loose:true});
    }
    for(const e of [...book.values()].flat()) if(!e.by&&!e.hole) for(let i=0,n=Math.ceil(e.len/(side/150));i<n;i++) {   // 长的一段分几截量
      const at=k=>[e.a[0]+(e.b[0]-e.a[0])*k/n,e.a[1]+(e.b[1]-e.a[1])*k/n],s={a:at(i),b:at(i+1),len:e.len/n},m=at(i+.5);
      const out=[1,-1].map(k=>[m[0]-(e.b[1]-e.a[1])/e.len*step*k,m[1]+(e.b[0]-e.a[0])/e.len*step*k]).filter(p=>!home(p));
      const to=[...near,...far].find(n=>out.some(p=>has(n)(p)));
      (to?to.shared:open).push(s);
    }
    for(const {cell,shared,loose} of [...near,...far]) {
      if(shared.length) {const f=face(shared);rows.push({cell,wind:f.wind,share:whole?f.len/whole:0,line:shared,...loose&&{loose}});}
      else if(!loose) {const s=seat(cell.r);rows.push({cell,wind:s&&me?wind(s[0]-me[0],s[1]-me[1]):'',share:0,line:[]});}
    }
    for(const e of open) {const w=wind((e.a[0]+e.b[0])/2-o[0],(e.a[1]+e.b[1])/2-o[1]);by.set(w,(by.get(w)||0)+e.len);}
    const winds=[...by].filter(([,l])=>whole&&l/whole>=.05).sort((a,b)=>b[1]-a[1]).map(([w])=>w);
    return {rows:rows.sort((a,b)=>b.share-a.share),open:{share:whole?open.reduce((s,e)=>s+e.len,0)/whole:0,winds}};
  }
  // 轮廓：大的那一片，拣要紧的拐点留下（去掉它面积变得最少的先去），够读出形状即可
  function outline(polys,most=40) {
    const main=mainOf(polys);
    if(!main) return [];
    const pts=main[0].slice(0,shape.size(main[0])).map(p=>({p})),n=pts.length;
    pts.forEach((v,i)=>{v.prev=pts[(i+n-1)%n];v.next=pts[(i+1)%n];});
    const weigh=v=>Math.abs((v.p[0]-v.prev.p[0])*(v.next.p[1]-v.prev.p[1])-(v.p[1]-v.prev.p[1])*(v.next.p[0]-v.prev.p[0]));
    for(const v of pts) v.w=weigh(v);
    let left=n;
    while(left>Math.max(3,most)) {
      const v=pts.reduce((a,b)=>b.gone||a&&a.w<=b.w?a:b,null);
      v.gone=true;v.prev.next=v.next;v.next.prev=v.prev;left--;
      for(const u of [v.prev,v.next]) u.w=Math.max(v.w,weigh(u));
    }
    return pts.filter(v=>!v.gone).map(v=>v.p);
  }
  return Object.freeze({frame,span,seat,heart,inside,sieve,area,sizes,around,outline,wind,grid,edges,mainOf,WINDS});
});
