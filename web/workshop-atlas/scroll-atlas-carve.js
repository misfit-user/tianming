/* 著卷 · 裁地。几何底子：几块并成一块，一块割成两片，一片划给邻州。
 * 守一条：相邻两块共用的界，两边一个点一个点都对得上——割出新界点时四邻跟着添上。
 * 只算形状，不碰账；长短大小都照图上坐标。 */
(function (global, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./scroll-atlas-shape.js'), require('./scroll-atlas-survey.js'), require('../libs/polygon-clipping-0.15.7.min.js'));
  else (global.TM = global.TM || {}).ScrollAtlasCarve = factory(global.TM.ScrollAtlasShape, global.TM.ScrollAtlasSurvey, global.polygonClipping);
})(typeof window === 'undefined' ? this : window, function (shape, survey, clip) {
  'use strict';
  const dist = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);
  const signed = ring => shape.area(ring);
  const whole = polys => survey.area(polys);

  // ---------- 界线 ----------
  // owned = [[主, 多边形]…]。每条界记成有方向的一段，主总在同一侧；两边同主的一段不是界，抵掉；
  // 两边各有主的，彼此认得对面是谁（other）；对面没有主的是海、是图边
  function borders(owned,node) {
    const out=new Map(),all=[];
    owned.forEach(([key,polys],from)=>{
      for(const poly of polys) poly.forEach((ring,i)=>{
        const n=shape.size(ring),flip=signed(ring)>0===i>0;
        if(n<3) return;
        for(let k=0;k<n;k++) {
          let a=ring[k],b=ring[(k+1)%n];
          if(flip) [a,b]=[b,a];
          const x=node(a),y=node(b);
          if(x===y) continue;
          const e={key,from,a,b,x,y,other:undefined,twin:null},back=out.get(y)?.find(f=>f.y===x&&!f.twin);
          if(back) {e.twin=back;back.twin=e;e.other=back.key;back.other=key;}
          if(!out.has(x)) out.set(x,[]);
          out.get(x).push(e);all.push(e);
        }
      });
    });
    return all.filter(e=>!e.twin||e.other!==e.key);
  }
  // 一段段接成圈。一点上有几条去路时总拐最靠主人那一侧的；自己碰到自己的地方拆成两圈
  function chain(edges) {
    const out=new Map(),rings=[],used=new Set();
    for(const e of edges) {if(!out.has(e.x)) out.set(e.x,[]);out.get(e.x).push(e);}
    const turn=(e,f)=>{const ax=e.b[0]-e.a[0],ay=e.b[1]-e.a[1],bx=f.b[0]-f.a[0],by=f.b[1]-f.a[1];return Math.atan2(ax*by-ay*bx,ax*bx+ay*by);};
    for(const first of edges) {
      if(used.has(first)) continue;
      const walk=[],seen=new Map([[first.x,0]]);
      for(let e=first;e;) {
        used.add(e);walk.push(e);
        if(seen.has(e.y)) {
          const loop=walk.splice(seen.get(e.y));
          for(const s of loop) if(s.x!==e.y) seen.delete(s.x);
          rings.push(loop);
          if(!walk.length) break;
        } else seen.set(e.y,walk.length);
        const ways=(out.get(e.y)||[]).filter(f=>!used.has(f)),from=e;
        e=ways.length<2?ways[0]:ways.reduce((a,b)=>turn(from,b)>turn(from,a)?b:a);
      }
    }
    return rings;
  }
  // 圈归成多边形：正的是外圈，反的是里头挖去的，归给套着它的那一圈（湖心有岛的，岛不算套着湖）。大的一片在前
  function shut(rings) {
    const outer=rings.filter(r=>r.length>2&&signed(r)>0).sort((a,b)=>signed(b)-signed(a)).map(r=>[r]);
    for(const hole of rings.filter(r=>r.length>2&&signed(r)<0)) {
      const p=survey.heart([[hole]]),home=outer.filter(o=>signed(o[0])>-signed(hole)&&survey.inside([[o[0]]],p)).pop();
      if(home) home.push(hole);
    }
    return outer;
  }
  const slim = ring => {let len=0;for(let i=0;i<ring.length;i++) len+=dist(ring[i],ring[(i+1)%ring.length]);return Math.abs(signed(ring))*4*Math.PI/(len*len||1)<.03;};
  // 几块并成一块。共用的界两边点点对得上，抵掉就是；有几段是两边各画各的（压着一线、错着一线），那才交给裁剪库去合。
  // 原先两块之间细如发丝的缝，并的时候一起抹平
  function weld(list,node) {
    const total=list.reduce((s,p)=>s+whole(p),0),dust=ring=>Math.abs(signed(ring))<total*1e-3&&slim(ring),mixed=l=>l.some(e=>e.from!==l[0].from);
    const fuse=sides=>shut(chain(borders(sides.map(p=>[0,p]),node)).filter(l=>!(mixed(l)&&dust(l.map(e=>e.a)))).map(l=>l.map(e=>e.a)));
    let polys=fuse(list);
    if(list.length>1&&polys.length>1) {   // 一边画成一条直线、另一边沿着它点了好些点的：互相补上界点，就对得上了
      const next=fuse(list.map((p,i)=>stud(p,list.flatMap((q,j)=>j===i?[]:q.flat(2)),node)));
      if(next.length<polys.length) polys=next;
    }
    if(list.length>1&&polys.length>1) {
      let one=polys;
      try {one=clip.union(...polys.map(p=>[p])).map(p=>p.map(r=>r.slice(0,shape.size(r))));} catch(_e) {one=polys;}   // 裁剪库偶有接不上的，那就各归各，不硬合
      if(one.length<polys.length||whole(one)<whole(polys)*(1-1e-6)) polys=stud(shut(one.flatMap(([out,...holes])=>[signed(out)<0?[...out].reverse():out,...holes.filter(h=>!dust(h)).map(h=>signed(h)>0?[...h].reverse():h)])),polys.flat(2),node);
    }
    return polys;
  }

  // ---------- 添界点 ----------
  // 点若落在某条边的中间，就在那里添一个界点；形状一点不变。别处割出来的新界点、裁的时候丢掉的直边上的点，都靠它补齐
  function stud(polys,pts,node) {
    const have=new Set(polys.flat(2).map(node)),extra=pts.filter(p=>!have.has(node(p))).sort((a,b)=>a[0]-b[0]);
    if(!extra.length) return polys;
    const from=x=>{let lo=0,hi=extra.length;while(lo<hi) {const m=lo+hi>>1;if(extra[m][0]<x) lo=m+1;else hi=m;}return lo;};
    let any=false;
    const next=polys.map(poly=>poly.map(ring=>{
      const n=shape.size(ring),made=[];let hit=false;
      for(let i=0;i<n;i++) {
        const a=ring[i],b=ring[(i+1)%n],len=dist(a,b),on=[];
        made.push(a);
        const near=1e-6*(1+len),end=Math.max(a[0],b[0])+near;
        for(let j=from(Math.min(a[0],b[0])-near);j<extra.length&&extra[j][0]<=end;j++) {
          const p=extra[j],t=((p[0]-a[0])*(b[0]-a[0])+(p[1]-a[1])*(b[1]-a[1]))/(len*len||1);
          if(t>0&&t<1&&Math.abs((b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]))/(len||1)<=near) on.push([t,p]);
        }
        if(on.length) {hit=true;made.push(...on.sort((x,y)=>x[0]-y[0]).map(x=>x[1]));}
      }
      if(!hit) return ring;
      any=true;
      if(ring.length>n) made.push(made[0]);
      return made;
    }));
    return any?next:polys;
  }

  // ---------- 割 ----------
  // 同一处、同一名目割出来的界总是一个样：弯曲照名目定，不照当时的运气
  function dice(seed) {
    let s=2166136261;
    for(const ch of String(seed)) s=Math.imul(s^ch.codePointAt(0),16777619);
    return ()=>{s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};
  }
  // 两点之间一条自然弯曲的线（不含末一点）：一折再折，每折偏出去的不过长短的一成多
  function river(a,b,step,rnd,bend=.13) {
    const len=dist(a,b);
    if(len<=step) return [a];
    const off=(rnd()+rnd()-1)*bend*len,m=[(a[0]+b[0])/2-(b[1]-a[1])/len*off,(a[1]+b[1])/2+(b[0]-a[0])/len*off];
    return [...river(a,m,step,rnd,bend),...river(m,b,step,rnd,bend)];
  }
  // 凸的一框里头有多少地：逐边削去框外的
  function within(polys,box) {
    let sum=0;
    for(const poly of polys) for(const [i,ring] of poly.entries()) {
      let r=ring.slice(0,shape.size(ring));
      for(let k=0;k<box.length&&r.length;k++) {
        const a=box[k],b=box[(k+1)%box.length],side=p=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]),made=[];
        for(let j=0;j<r.length;j++) {
          const p=r[j],q=r[(j+1)%r.length],u=side(p),v=side(q);
          if(u>=0) made.push(p);
          if(u>=0!==v>=0) made.push([p[0]+(q[0]-p[0])*u/(u-v),p[1]+(q[1]-p[1])*u/(u-v)]);
        }
        r=made;
      }
      if(r.length>2) sum+=(i?-1:1)*Math.abs(signed(r));
    }
    return sum;
  }
  // 割一片出来。side：割哪一面（方向，如 [1,0] 是东）；from：从这一点往外圈出去（贴着一段短界往里扩）；share：割出来的占几成。
  // 返回 { taken, left, share }。两片各自连成一片；小岛不拦腰切开，心在哪一面就整座归哪一面；占比量准了为止
  function cut(polys,how) {
    const {node,side,from,share,bend=1}=how,all=whole(polys),big=polys.filter(p=>whole([p])>=all*.2);
    const land=big.length?big:[survey.mainOf(polys)],isles=polys.filter(p=>!land.includes(p)).map(p=>({poly:p,at:survey.heart([p]),area:whole([p])}));
    const pts=land.flatMap(p=>p[0]),lo=[Infinity,Infinity],hi=[-Infinity,-Infinity];
    for(const p of polys.flatMap(p=>p[0])) for(const k of [0,1]) {lo[k]=Math.min(lo[k],p[k]);hi[k]=Math.max(hi[k],p[k]);}
    const len=side&&Math.hypot(side[0],side[1]),d=side&&[side[0]/len,side[1]/len],e=d&&[-d[1],d[0]],mid=from||[(lo[0]+hi[0])/2,(lo[1]+hi[1])/2];
    const span=dist(lo,hi)*1.2+(from?dist(from,lo):0)||1,typical=land.reduce((s,p)=>s+p[0].reduce((q,x,i)=>q+dist(x,p[0][(i+1)%p[0].length]),0),0)/pts.length;
    // deep(p)：这一点有多靠里——直割看它往那一面走了多远，圈割看它离圆心多近。大过界线的归割出来的那片
    const deep=d?p=>(p[0]-mid[0])*d[0]+(p[1]-mid[1])*d[1]:p=>-dist(p,mid);
    const half=t=>{const o=[mid[0]+d[0]*t,mid[1]+d[1]*t];return [[-1,0],[1,0],[1,2],[-1,2]].map(([u,v])=>[o[0]+(e[0]*u+d[0]*v)*span,o[1]+(e[1]*u+d[1]*v)*span]);};
    const disc=t=>Array.from({length:48},(_,i)=>{const a=i/48*2*Math.PI;return [mid[0]-Math.cos(a)*t,mid[1]-Math.sin(a)*t];});
    const box=t=>{const b=d?half(t):disc(t);return signed(b)<0?b.reverse():b;};
    const seek=goal=>{
      let a=-span,b=d?span:0;
      for(let i=0;i<44;i++) {const t=(a+b)/2;if(within(land,box(t))+isles.reduce((s,x)=>s+(deep(x.at)>t?x.area:0),0)>goal*all) a=t;else b=t;}
      return (a+b)/2;
    };
    // 界要弯得自然：疏密照这块地原来的界，原来太疏的加密
    const knife=(t,rnd)=>{
      if(!d) {const c=disc(t).filter((_,i)=>i%6===0),step=Math.max(-t/40,Math.min(-t/5,typical*1.5));return c.flatMap((p,i)=>river(p,c[(i+1)%c.length],step,rnd,.1*bend));}
      const box=half(t),run=[];
      for(const poly of land) for(const ring of poly) for(let i=0;i<ring.length;i++) {
        const p=ring[i],q=ring[(i+1)%ring.length],u=deep(p)-t,v=deep(q)-t;
        if(u>=0!==v>=0) {const k=u/(u-v);run.push((p[0]+(q[0]-p[0])*k-mid[0])*e[0]+(p[1]+(q[1]-p[1])*k-mid[1])*e[1]);}
      }
      const a=Math.min(...run),b=Math.max(...run),at=s=>[mid[0]+d[0]*t+e[0]*s,mid[1]+d[1]*t+e[1]*s],step=Math.max((b-a)/64,Math.min((b-a)/10,typical*1.5));
      return run.length?[box[0],...river(at(a),at(b),step,rnd,.13*bend),at(b),box[1],box[2],box[3]]:box;
    };
    const marks=polys.flat(2);
    // 裁剪库偶有接不上圈的（两点只差在小数第十几位）：那就把坐标收到五位小数再割，割完原有的点各还原样
    const key=p=>p[0].toFixed(5)+','+p[1].toFixed(5),was=new Map(marks.map(p=>[key(p),p]));
    const clean=(op,poly,line)=>{
      try {return clip[op]([poly],[line]);} catch(_e) {
        const five=r=>r.map(p=>[+p[0].toFixed(5),+p[1].toFixed(5)]);
        return clip[op]([poly.map(five)],[five(line)]).map(p=>p.map(r=>r.map(q=>was.get(key(q))||q)));
      }
    };
    const split=(goal,seed)=>{
      const t=seek(goal),line=knife(t,dice(seed));
      const pieces=land.flatMap((poly,of)=>[1,0].flatMap(mine=>clean(mine?'intersection':'difference',poly,line).map(p=>
        ({polys:[p.map(r=>r.slice(0,shape.size(r)))],of,mine,area:whole([p]),to:null,near:new Set()})))).filter(p=>p.area>all*1e-9);
      const known=marks.concat(pieces.flatMap(p=>p.polys.flat(2)));
      for(const p of pieces) p.polys=stud(p.polys,known,node);
      borders(pieces.map((p,i)=>[i,p.polys]),node).forEach(x=>{if(x.other!==undefined) pieces[x.key].near.add(pieces[x.other]);});
      // 一片陆地割开，两边最大的先站定；割散了的碎片，挨着自己那边的归自己，挨不着的归对面
      for(const of of land.keys()) for(const mine of [0,1]) {const top=pieces.filter(p=>p.of===of&&p.mine===mine).sort((x,y)=>y.area-x.area)[0];if(top) top.to=mine;}
      for(let go=true;go;) {
        go=false;
        for(const p of pieces.filter(p=>p.to===null).sort((x,y)=>y.area-x.area)) {
          const by=new Set([...p.near].map(q=>q.to));
          if(by.has(0)||by.has(1)) {p.to=by.has(p.mine)?p.mine:1-p.mine;go=true;}
        }
      }
      const [left,taken]=[0,1].map(k=>[...pieces.filter(p=>(p.to??p.mine)===k).map(p=>p.polys),...isles.filter(x=>+(deep(x.at)>t)===k).map(x=>[x.poly])]);
      return {taken,left,share:taken.reduce((s,p)=>s+whole(p),0)/all};
    };
    let best=null,goal=share,why=null;
    for(let i=0;i<5&&(!best||Math.abs(best.share-share)>.01);i++) {
      let got;
      try {got=split(goal,how.seed+(why?'·'+i:''));} catch(err) {why=err;continue;}   // 还接不上，换一条弯法再割
      if(!best||Math.abs(got.share-share)<Math.abs(best.share-share)) best=got;
      goal=Math.min(.98,Math.max(.02,goal+(share-got.share)*.8));
    }
    if(!best) throw why;
    return {taken:weld(best.taken,node),left:weld(best.left,node),share:best.share};
  }

  // 划一片给邻州：贴着两州的共界（line）往里割，割下来的并进邻州。共界占满一面的，照它的朝向直割；
  // 只挨着一小段的，以那一段为心圈出来。side：指定割哪一面。割下来的挨不着邻州就不成（返回 null）
  function cede(polys,to,{line,side,...how}) {
    let face=[0,0],len=0,from=null;
    const near=Math.sqrt(whole(polys))*1e-3,here=survey.sieve(polys);
    for(const {a,b} of line) {
      const l=dist(a,b),n=[(b[1]-a[1])/(l||1),(a[0]-b[0])/(l||1)],m=[(a[0]+b[0])/2,(a[1]+b[1])/2],k=here([m[0]+n[0]*near,m[1]+n[1]*near])?-l:l;
      face=[face[0]+n[0]*k,face[1]+n[1]*k];len+=l;
    }
    if(!side) {
      const one=Math.hypot(...face)||1,e=[-face[1]/one,face[0]/one],on=p=>p[0]*e[0]+p[1]*e[1],reach=list=>Math.max(...list)-Math.min(...list);
      if(Math.hypot(...face)>len*.3&&reach(line.flatMap(x=>[on(x.a),on(x.b)]))>=reach(polys.flatMap(p=>p[0]).map(on))*.55) side=face;
      else {let half=len/2;from=line.reduce((at,x)=>{if(half<0) return at;half-=dist(x.a,x.b);return [(x.a[0]+x.b[0])/2,(x.a[1]+x.b[1])/2];},null);}
    }
    const got=cut(polys,{...how,side:from?undefined:side,from}),next=weld([to,...got.taken.map(p=>[p])],how.node);
    // 割下来的大片要跟邻州连成一气
    const big=survey.mainOf(got.taken),seat=big&&survey.heart([big]),home=seat&&next.find(p=>survey.inside([p],seat));
    if(!home||!to.some(p=>{const q=survey.heart([p]);return survey.inside([home],q);})) return null;
    return {left:got.left,to:next,taken:got.taken,share:got.share};
  }
  return Object.freeze({weld,stud,cut,cede,borders,chain,shut,within,river,dice});
});
