/* 著卷 · 铺图。一份名单、一幅底图（别卷的舆图），铺出一幅新图：每处先占治所所在的那块旧地，
 * 再一块块往外长，谁近归谁；一块旧地里挤着几处的，从治所之间裁开。海岸、旧界都照底图原样，
 * 只在裁开的地方添新界。铺好了裁边、缩放，印到一张新纸上，经纬跟着带过来。这里只算形状与四邻，不写稿子。 */
(function (global, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./scroll-atlas-shape.js'), require('./scroll-atlas-survey.js'), require('./scroll-atlas-carve.js'));
  else (global.TM = global.TM || {}).ScrollAtlasLay = factory(global.TM.ScrollAtlasShape, global.TM.ScrollAtlasSurvey, global.TM.ScrollAtlasCarve);
})(typeof window === 'undefined' ? this : window, function (shape, survey, carve) {
  'use strict';
  const LONG = 1600, FAR = 400, SEAM = .5, DOT = .3;   // 新图的长边；治所离岸多少千米以外就不认了；纸上多窄算一道缝、多小算一个墨点
  const dist = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);
  const middle = list => {const s=[...list].sort((a,b)=>a-b);return s.length?s[s.length>>1]:0;};
  const whole = polys => survey.area(polys);
  const pair = (a,b) => a<b?a+'\n'+b:b+'\n'+a;

  // ---------- 名单 ----------
  // 一行一处：「名字（别名、别名） 经度,纬度 口数」。正好占底图上哪几处的写「名字=甲+乙」，经纬就可以省；别名、口数也可省。
  // 也收 { name, at, of, people, aka }。经纬写颠倒了的（纬度过不了 67）摆正
  const listed=v=>(Array.isArray(v)?v:String(v??'').split(/[+、,，;；/]/)).map(s=>String(s).trim()).filter(Boolean);
  function line(said) {
    const row={name:'',aliases:[],at:null,of:[],people:0},given=v=>v!=null&&v!=='';
    let nums=[];
    if(said&&typeof said==='object'&&!Array.isArray(said)) {
      Object.assign(row,{name:String(said.name??'').trim(),aliases:listed(said.aka),of:listed(said.of),people:+said.people||0});
      if(given(said.at)) nums=arrOf(said.at).map(Number);
    } else {
      let t=String(said??'').replace(/[\uFF01-\uFF5E]/g,c=>String.fromCharCode(c.charCodeAt(0)-0xFEE0)).replace(/\s+/g,' ').trim();
      for(let m;nums.length<4&&(m=/(?:^|[\s,:;@[(]|(?=东经|北纬))\s*(?:东经|北纬|[ENen])?\s*(-?\d+(?:\.\d+)?)\s*(万)?\s*[°度口人ENen\])]*$/.exec(t));) {nums.unshift(+m[1]*(m[2]?1e4:1));t=t.slice(0,m.index).trim();}
      const [head,from]=t.split(/\s*=\s*/),m=/^(.*?)\s*\(([^()]*)\)?$/.exec(head);
      Object.assign(row,{name:(m?m[1]:head).trim(),aliases:m?listed(m[2]):[],of:listed(from)});
      if(nums.length===1&&row.of.length||nums.length===3) row.people=nums.pop();
    }
    if(!row.name) throw Error('有一行没写名字：「'+(typeof said==='string'?said:JSON.stringify(said))+'」');
    if(nums.length&&(nums.length!==2||!nums.every(Number.isFinite))) throw Error('「'+row.name+'」的经纬没看懂，写成「'+row.name+' 经度,纬度」');
    if(nums.length) row.at=Math.abs(nums[1])>67&&Math.abs(nums[0])<=67?[nums[1],nums[0]]:nums;
    if(!row.at&&!row.of.length) throw Error('「'+row.name+'」没写经纬，也没写占底图上的哪几处');
    return row;
  }
  const arrOf=v=>Array.isArray(v)?v:String(v).split(/[,，\s]+/);

  // ---------- 底图 ----------
  // 每块旧地的形状、治所、多大；谁与谁登记过相邻（隔着江海的也在内）。算一回记着
  const books=new WeakMap();
  function ground(idx) {
    if(books.has(idx.map)) return books.get(idx.map);
    const f=survey.frame(idx.map),size=survey.sizes(idx);
    if(!f.geo) throw Error('那一卷的图没有经纬，不能拿来铺地。');
    const lots=idx.cells.map(c=>{const polys=shape.polygons(c.r);return {cell:c,polys,box:shape.bbox(polys),hub:survey.seat(c.r),size:size.get(c)||0};}).filter(l=>l.polys.length&&l.hub);
    const byId=new Map(lots.map(l=>[l.cell.id,l])),how=new Map((Array.isArray(idx.map.roads)?idx.map.roads:[]).filter(Boolean).map(r=>[pair(String(r.from),String(r.to)),r.type]));
    const kin=[];
    for(const l of lots) for(const to of Array.isArray(l.cell.r.neighbors)?l.cell.r.neighbors:[]) {const m=byId.get(String(to));if(m&&l.cell.i<m.cell.i) kin.push([l,m,how.get(pair(l.cell.id,m.cell.id))||'land']);}
    const book={f,lots,kin,node:survey.grid(idx.map),km:(a,b)=>survey.span(f.exact(a),f.exact(b))};
    books.set(idx.map,book);
    return book;
  }
  // 一点落在哪块旧地。落在水里、图外的，挪到最近的岸上
  function landing(book,p) {
    const [x,y]=p,hit=book.lots.find(l=>x>=l.box[0]&&x<=l.box[2]&&y>=l.box[1]&&y<=l.box[3]&&survey.inside(l.polys,p));
    if(hit) return {lot:hit,at:p,off:0};
    let best=null;
    for(const l of book.lots) {
      const far=Math.hypot(Math.max(l.box[0]-x,0,x-l.box[2]),Math.max(l.box[1]-y,0,y-l.box[3]));
      if(best&&far>=best.d) continue;
      for(const poly of l.polys) for(let i=0,ring=poly[0],n=shape.size(ring);i<n;i++) {
        const a=ring[i],b=ring[(i+1)%n],len=(b[0]-a[0])**2+(b[1]-a[1])**2,t=len?Math.max(0,Math.min(1,((x-a[0])*(b[0]-a[0])+(y-a[1])*(b[1]-a[1]))/len)):0;
        const q=[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t],d=dist(p,q);
        if(!best||d<best.d) best={lot:l,q,d,poly};
      }
    }
    if(!best) return null;
    // 上了岸再往里走一点，不贴着水边
    const heart=survey.heart([best.poly]),side=Math.sqrt(whole([best.poly])),off=book.km(p,best.q),l=dist(best.q,heart)||1;
    for(const k of [.04,.08,.15,.3,.6]) {
      const step=Math.min(l,side*k),at=[best.q[0]+(heart[0]-best.q[0])/l*step,best.q[1]+(heart[1]-best.q[1])/l*step];
      if(survey.inside([best.poly],at)) return {lot:best.lot,at,off};
    }
    return {lot:best.lot,at:heart,off};
  }

  // ---------- 裁开 ----------
  // 过 p 横切一刀，朝 d 的那一面占几成
  function beyond(polys,p,d) {
    const e=[-d[1],d[0]],b=shape.bbox(polys),far=2*Math.hypot(b[2]-b[0],b[3]-b[1])||1;
    const box=[[-1,0],[1,0],[1,1],[-1,1]].map(([u,v])=>[p[0]+(e[0]*u+d[0]*v)*far,p[1]+(e[1]*u+d[1]*v)*far]);
    return carve.within(polys,shape.area(box)<0?box.reverse():box)/(whole(polys)||1);
  }
  // 一块旧地里挤着几处：挑隔得最开的一道空档横着裁开，两边再各自裁，直到一处一片。都裁不开就回 null
  function part(polys,seats,node,seed) {
    if(seats.length<2) return [{seat:seats[0],polys}];
    const ways=[];
    for(let i=0;i<16;i++) {
      const d=[Math.cos(i*Math.PI/8),Math.sin(i*Math.PI/8)],row=seats.map(s=>({s,at:s.at[0]*d[0]+s.at[1]*d[1]})).sort((a,b)=>a.at-b.at);
      for(let k=1;k<row.length;k++) {
        const gap=row[k].at-row[k-1].at,p=[0,1].map(j=>(row[k].s.at[j]+row[k-1].s.at[j])/2),share=beyond(polys,p,d);
        if(!(share>.02&&share<.98)) continue;
        // 空档宽的好；两边的地跟两边的处数大致相称的好
        const fair=Math.min(share/((row.length-k)/row.length),(1-share)/(k/row.length));
        ways.push({score:gap*Math.min(1,Math.sqrt(fair)),d,share,out:row.slice(k).map(r=>r.s),rest:row.slice(0,k).map(r=>r.s)});
      }
    }
    for(const w of ways.sort((a,b)=>b.score-a.score).slice(0,12)) for(const [bend,tag] of [[1,''],[.5,'·二'],[.15,'·三']]) {
      const got=carve.cut(polys,{side:w.d,share:w.share,seed:seed+tag,bend,node});
      if(!w.out.every(s=>survey.inside(got.taken,s.at))||!w.rest.every(s=>survey.inside(got.left,s.at))) continue;
      const a=part(got.left,w.rest,node,seed+'一'),b=a&&part(got.taken,w.out,node,seed+'二');
      if(b) return [...a,...b];
    }
    return null;
  }

  // ---------- 分地 ----------
  // list：[{ key, at:[经,纬]|null, own:[底图的州县…]（指明了整块要哪几处的）, soft（整道要来的里头的一块，own 只它自己：别处的治所落在里头，就让给那一处） }]
  // reach：每处最远管到多少千米（不写照疏密定）；指明了旧地的不往外长
  // 返回 { places:[{ key, at, off, polys, parts:[{cell, share 那块旧地的人口归它几成, size 占地}] }], idle:[挨着铺好的地、却没人要的旧地…], ties:[{a,b,type,length,km}], book }
  function share(idx,list,how) {
    const {book,all,places,reach}=claim(idx,list,how),{node,km}=book;
    for(const u of all) if(u.place) u.place.lots.push(u);
    return {book,reach,ties:ties(all,places,km),idle:all.filter(u=>!u.place&&[...u.near.keys()].some(n=>n.place)).map(u=>u.lot.cell),
      places:places.map(p=>({key:p.key,at:p.at,off:p.off,polys:carve.weld(p.lots.map(u=>u.polys),node),parts:p.lots.map(u=>({cell:u.lot.cell,share:u.folk,size:u.size}))}))};
  }
  // 各处隔着多远，一处就管到多远（千米）：离得最近的那一处，取中数的两倍多些
  const apartOf=(book,ats)=>ats.map((p,i)=>ats.reduce((d,q,j)=>i===j?d:Math.min(d,book.km(p,q)),1e9));
  const wont=apart=>Math.max(120,Math.min(500,middle(apart.filter(x=>x<1e9))*2.2||300));
  // 只算哪块旧地归哪一处，不并形状：各块的 place 就是归它的那一处
  function claim(idx,list,{reach}={}) {
    const book=ground(idx),{node,km}=book,lotOf=new Map(book.lots.map(l=>[l.cell.i,l]));   // 底图算过一回就记着，编次比对象靠得住
    let places=list.map(p=>({key:p.key,soft:!!p.soft,own:(p.own||[]).map(c=>lotOf.get(c.i)).filter(Boolean),at:null,off:0,lots:[],pin:p.at}));
    // 一、照治所落点；指明了旧地的先占。顺手整道要来的，里头另有一处的就让出去
    const sit=new Map(),claim=new Map(),astray=[],put=(l,p)=>{if(!sit.has(l)) sit.set(l,[]);sit.get(l).push(p);};
    for(const p of places) {
      const spot=p.pin?landing(book,book.f.point(p.pin)):null;
      if(spot&&spot.off>FAR) astray.push('「'+p.key+'」（'+p.pin.join(',')+'）'+Math.round(spot.off)+' 千米');
      if(spot) Object.assign(p,{at:spot.at,off:spot.off,home:spot.lot});
      else if(p.own.length) Object.assign(p,{at:p.own[0].hub,home:p.own[0]});
      else throw Error('「'+p.key+'」没写经纬，也没写占底图上的哪几处。');
    }
    if(astray.length) throw Error('这几处离底图上的地太远，请核对经纬：'+astray.slice(0,12).join('、')+(astray.length>12?' 等 '+astray.length+' 处':'')+'。');
    const firm=new Set(places.filter(p=>!p.soft).flatMap(p=>[p.home,...p.own]));
    places=places.filter(p=>!p.soft||!firm.has(p.home));
    for(const p of places) for(const l of p.own) {
      if(claim.has(l)) throw Error('底图上的「'+l.cell.label+'」同时派给了「'+claim.get(l).key+'」和「'+p.key+'」。');
      claim.set(l,p);
    }
    for(const p of places) put(p.home,{at:p.at,place:p});
    for(const [l,p] of claim) if(p.home!==l) put(l,{at:l.hub,place:p});
    // 二、挤着几处的旧地裁开
    // 地照实占的算；人不全照地摊：挤在一块里的几处，一半照地、一半照处数，治所挨得近的不至于没人
    const all=[],bits=new Map(),fresh=[],unit=(l,polys,hub,share,place,mates=1)=>{
      const u={lot:l,polys,hub,size:l.size*share,share,folk:(share+1/mates)/2,place,near:new Map(),kin:[]};
      all.push(u);if(!bits.has(l)) bits.set(l,[]);bits.get(l).push(u);if(share<1) fresh.push(u);
    };
    for(const l of book.lots) {
      const s=sit.get(l);
      if(!s||s.length<2) {unit(l,l.polys,s?s[0].at:l.hub,1,s?s[0].place:null);continue;}
      const got=part(l.polys,s,node,l.cell.id);
      if(!got) throw Error('底图上的「'+l.cell.label+'」里挤着 '+s.length+' 处（'+s.slice(0,4).map(x=>x.place.key).join('、')+(s.length>4?'……':'')+'），挨得太近，裁不开。');
      const land=whole(l.polys);
      for(const g of got) unit(l,g.polys,g.seat.at,whole(g.polys)/land,g.seat.place,s.length);
    }
    if(fresh.length) {   // 裁出来的新界点，挨着的旧地跟着添上，两边的界才点点对得上
      const was=new Set(fresh.flatMap(u=>u.lot.polys.flat(2).map(node))),pts=fresh.flatMap(u=>u.polys.flat(2)).filter(p=>!was.has(node(p)));
      for(const u of all) u.polys=carve.stud(u.polys,pts,node);
    }
    if(fresh.length) for(const [u,v,len] of rims(all,node)) u.near.set(v,len);
    else {   // 一块也没裁开的，谁挨着谁照底图算过的那一回
      const unit=new Map(all.map(u=>[u.lot,u]));
      book.rims||=rims(book.lots.map(l=>Object.assign({},l,{of:l})),node).map(([a,b,len])=>[a.of,b.of,len]);
      for(const [a,b,len] of book.rims) unit.get(a).near.set(unit.get(b),len);
    }
    // 登记过相邻、界却不相接的：隔着江海，或是两边各画各的
    for(const [l,m,type] of book.kin) {
      const x=bits.get(l),y=bits.get(m);
      if(x.some(u=>y.some(v=>u.near.has(v)))) continue;
      const [u,v]=x.flatMap(u=>y.map(v=>[u,v,dist(u.hub,v.hub)])).reduce((a,b)=>b[2]<a[2]?b:a);
      u.kin.push([v,type]);v.kin.push([u,type]);
    }
    // 三、往外长：谁近归谁，跨一道旧省界、一道水算远一些。太大的旧地（草原、瀚海）不顺手带上
    const seated=all.filter(u=>u.place),lone=apartOf(book,places.map(p=>p.at)),apart=new Map(places.map((p,i)=>[p,lone[i]]));
    const usual=reach||wont(lone),huge=reach?Infinity:6*middle(seated.map(u=>u.size));
    const far=p=>reach||Math.max(usual,Math.min(600,apart.get(p)*1.3)),queue=[];
    const push=(u,p,cross)=>{
      if(p.own.length) return;
      for(const [n,wet] of [...[...u.near.keys()].map(n=>[n,0]),...u.kin.map(([n,type])=>[n,type==='land'?0:1])]) if(!n.place&&n.size<=huge) {
        const over=cross+wet+(n.lot.cell.slice!==u.lot.cell.slice?1:0),d=km(p.at,n.hub);
        if(d<=far(p)) queue.push({u:n,p,cross:over,cost:d*(1+.15*over)});
      }
    };
    for(const u of seated) push(u,u.place,0);
    while(queue.length) {
      let k=0;for(let i=1;i<queue.length;i++) if(queue[i].cost<queue[k].cost) k=i;
      const q=queue[k];queue[k]=queue[queue.length-1];queue.pop();
      if(!q.u.place) {q.u.place=q.p;push(q.u,q.p,q.cross);}
    }
    // 四、夹在中间没人要的小块，归挨得最多的那一处
    const mid=middle(seated.map(u=>u.size)),seen=new Set(),round=u=>u.polys.reduce((t,poly)=>t+poly[0].reduce((s,p,i,r)=>s+dist(p,r[(i+1)%r.length]),0),0);
    for(const first of all) {
      if(first.place||seen.has(first)) continue;
      const pool=[first];seen.add(first);
      for(const v of pool) for(const n of v.near.keys()) if(!n.place&&!seen.has(n)) {seen.add(n);pool.push(n);}
      let land=0,edge=0,rim=0;
      for(const v of pool) {land+=v.size;rim+=round(v);for(const [n,len] of v.near) if(n.place) edge+=len;else rim-=len;}
      if(!edge||land>(edge>rim*.5?8:2)*mid) continue;
      for(let go=true;go;) {
        go=false;const next=[];
        for(const v of pool) if(!v.place) {
          const by=new Map();
          for(const [n,len] of v.near) if(n.place) by.set(n.place,(by.get(n.place)||0)+len);
          if(by.size) next.push([v,[...by].reduce((a,b)=>b[1]>a[1]?b:a)[0]]);
        }
        for(const [v,p] of next) {v.place=p;go=true;}
      }
    }
    return {book,all,places,reach:usual};
  }
  // 谁挨着谁、共着多长的界（两个方向各一条）
  function rims(units,node) {
    const out=new Map();
    for(const e of carve.borders(units.map(u=>[u,u.polys]),node)) if(e.other) {
      if(!out.has(e.key)) out.set(e.key,new Map());
      const m=out.get(e.key);m.set(e.other,(m.get(e.other)||0)+dist(e.a,e.b));
    }
    return [...out].flatMap(([u,m])=>[...m].map(([v,len])=>[u,v,len]));
  }
  // 谁与谁相邻：共着界的照界长；底图上登记过相邻的照旧（隔江、隔海）；还连不到一起的几片，拣治所最近的两处连上
  function ties(all,places,km) {
    const out=new Map(),no=new Map(places.map((p,i)=>[p,i])),add=(p,q,type,len)=>{
      if(p===q) return;
      const [a,b]=no.get(p)<no.get(q)?[p,q]:[q,p],k=no.get(a)*places.length+no.get(b),had=out.get(k);
      if(!had) out.set(k,{a:a.key,b:b.key,type,length:len,km:km(a.at,b.at)});
      else {had.length+=len;if(len) had.type='land';}
    };
    for(const u of all) if(u.place) {
      for(const [n,len] of u.near) if(n.place&&no.get(n.place)>no.get(u.place)) add(u.place,n.place,'land',len);
      for(const [n,type] of u.kin) if(n.place) add(u.place,n.place,type,0);
    }
    const isle=new Map();   // 底图上同在一片陆地的
    for(const first of all) if(!isle.has(first)) {isle.set(first,first);const pool=[first];for(const v of pool) for(const n of v.near.keys()) if(!isle.has(n)) {isle.set(n,first);pool.push(n);}}
    const lead=places.map((_,i)=>i),head=i=>{while(lead[i]!==i) i=lead[i]=lead[lead[i]];return i;},key=new Map(places.map((p,i)=>[p.key,i]));
    for(const t of out.values()) lead[head(key.get(t.a))]=head(key.get(t.b));
    if(new Set(places.map((_,i)=>head(i))).size>1) {
      const rows=[];
      places.forEach((p,i)=>places.forEach((q,j)=>{if(i<j) rows.push([km(p.at,q.at),i,j]);}));
      for(const [,i,j] of rows.sort((a,b)=>a[0]-b[0])) if(head(i)!==head(j)) {
        const p=places[i],q=places[j];
        add(p,q,isle.get(p.lots[0])===isle.get(q.lots[0])?'land':'sea',0);
        out.get(i*places.length+j).far=true;lead[head(i)]=head(j);
      }
    }
    return [...out.values()];
  }

  // ---------- 印到新纸上 ----------
  const off=(p,a,b)=>{const l=(b[0]-a[0])**2+(b[1]-a[1])**2,t=l?Math.max(0,Math.min(1,((p[0]-a[0])*(b[0]-a[0])+(p[1]-a[1])*(b[1]-a[1]))/l)):0;return Math.hypot(p[0]-a[0]-(b[0]-a[0])*t,p[1]-a[1]-(b[1]-a[1])*t);};
  // 底图上两块地各画各的界，没对严的地方并到一处以后还留着一道缝：轮廓线钻进去，又贴着原路回来。
  // 从缝尖起两边一齐往外数，数到缝口，里头的点都去掉；整圈都贴在一起的，就不要了。邻州照着同样的点数，收得也一样
  function mend(r) {
    for(let i=0;i<r.length;i++) {
      const n=r.length,at=k=>r[(k%n+n)%n];let a=i,b=i;
      while(b-a<n-1) {
        const p=at(a-1),q=at(b+1),x=off(p,at(b),q),y=off(q,at(a),p);
        if(x<=SEAM&&x<=y) a--;else if(y<=SEAM) b++;else break;
      }
      if(b-a>=n-1) return [];
      const da=dist(at(a),r[i]),db=dist(at(b),r[i]);
      if(Math.max(da,db)<SEAM*3) continue;
      const rest=[];for(let k=b+1;k<a+n;k++) rest.push(at(k));
      if(da>=db-SEAM*2) rest.push(at(a));
      if(db>=da-SEAM*2) rest.push(at(b));
      r=rest;i=-1;
    }
    return r;
  }
  // 裁到有地的范围，四边的白一样宽，长边一千六百。经纬是等距的，连着投影写在纸上：游戏里就照它落到真山水上
  function press({book,places,ties:links}) {
    const b=shape.bbox(places.flatMap(p=>p.polys)),k=LONG/Math.max(b[2]-b[0],b[3]-b[1]),m=Math.round(LONG*.03),f=book.f,cut=(x,n)=>+x.toFixed(n);
    const o=f.point([0,0]),u=f.point([1,1]),nw=f.exact([b[0],b[1]]),se=f.exact([b[2],b[3]]);
    const projection={type:'equirectangular',bbox:[nw[0],se[1],se[0],nw[1]].map(x=>cut(x,6)),scaleX:cut((u[0]-o[0])*k,6),scaleY:cut((o[1]-u[1])*k,6),offset:[m,m]};
    // 底图上算作同一点的，印出来是同一个数
    const spots=new Map(),at=p=>[cut((p[0]-b[0])*k+m,2),cut((p[1]-b[1])*k+m,2)],print=p=>{const n=book.node(p);if(!spots.has(n)) spots.set(n,at(p));return spots.get(n);};
    const ring=r=>mend(r.slice(0,shape.size(r)).map(print).filter((p,i,l)=>{const q=l[(i+1)%l.length];return p[0]!==q[0]||p[1]!==q[1];}));
    const size=r=>r.length>2?Math.abs(shape.area(r)):0,close=r=>[...r,r[0]].map(q=>q.slice());
    // 针尖大的礁、洞不印；洞里另有一处州县的留着
    const inked=places.map(p=>p.polys.map(poly=>poly.map(ring)).filter(poly=>size(poly[0])).sort((a,b)=>size(b[0])-size(a[0]))),user=new Map();
    inked.forEach((polys,i)=>{for(const q of polys.flat(2)) user.set(q,(user.get(q)??i)===i?i:-1);});
    const trim=polys=>polys.filter((poly,i)=>!i||size(poly[0])>=DOT).map(poly=>poly.filter((r,i)=>!i||size(r)>=DOT*10||size(r)&&r.some(q=>user.get(q)<0)).map(close));
    return {width:Math.round((b[2]-b[0])*k+m*2),height:Math.round((b[3]-b[1])*k+m*2),projection,
      places:places.map((p,i)=>({...p,seat:at(p.at),lonLat:f.exact(p.at).map(x=>cut(x,4)),polys:trim(inked[i])})),
      ties:links.map(t=>({...t,length:cut(t.length*k,3),km:Math.round(t.km)}))};
  }

  // ---------- 写进稿子 ----------
  const GEOM=['geometry','path','d','points','coords','polygon','holes','extraPolygons','extraPolygonHoles'];
  const LISTS=['territories','provinceIds','territory'];   // 势力名下记辖地的几张单子
  function desk({index,mapsOf,jurisdictions,targetOf,ownerValues,terrainLabel,canDraw,keyFor,nextId,clean,deep,arr,obj,own,safe,one}) {
    const souls=n=>{const p=n?.population,d=n?.populationDetail;return Math.max(0,Math.round(+(d?.mouths||(obj(p)?p.mouths:p))||0));};
    const plain=list=>arr(list).every(n=>!obj(n)||!n.mapAccounting&&plain(n.children));
    // 整幅铺图要一张白纸：还没有地块的、工坊里自己绘的铺的都行。官方的图连着来源分账、通路、名册，不整幅换
    function canLay(sc) {
      const fields=mapsOf(sc),h=sc.adminHierarchy;
      if(sc.publicTreasuryConfig?.schema||sc.mapRuntimeContract||sc.map!=null&&!obj(sc.map)) return false;
      if(fields.some(k=>sc[k].regions.length)) return canDraw(sc);
      return h==null||(Array.isArray(h)?plain(h):obj(h)&&Object.values(h).every(r=>!obj(r)||plain(r.divisions)));
    }
    // 主角一方是谁（还没定的为空）
    const lordOf=sc=>{const f=arr(sc.factions).filter(x=>obj(x)&&x.id&&(sc.playerInfo?.factionId===x.id||sc.playerInfo?.factionName===x.name));return f.length===1?String(f[0].id):'';};
    // 区划树抄一份来改。模板里带来的一列式区划归主角一方（lord）
    function grove(sc,lord) {
      const h=sc.adminHierarchy;
      if(!Array.isArray(h)) return deep(h||{});
      const f=arr(sc.factions).find(x=>obj(x)&&lord&&x.id===lord);
      if(h.length&&!f) throw Error('模板带来的区划没有明确归谁，请先定下主角一方。');
      return h.length?{player:{factionId:f.id,factionName:f.name,divisions:deep(h)}}:{};
    }
    function roll(h) {   // 树上的每一条：在哪一列、哪一方名下、上头是谁
      const rows=[],walk=(list,root,up)=>{for(const node of list) if(obj(node)) {rows.push({node,list,root,up});walk(arr(node.children),root,node);}};
      for(const root of Object.values(h)) if(obj(root)) walk(arr(root.divisions),root,null);
      return rows;
    }
    const rounded=n=>n<1000?Math.round(n):Number(n.toPrecision(3));

    // 一份名单，在底图上铺好，写成引擎的一笔。sc 是要铺的这一卷；base 是拿来当底的那一卷，只看不改
    // want：{ ground:底图卷名, reach, people, circuits:[{ name, ownerId, people, places:[{ name, at, own:[底图地块编号…], soft, ownerId, terrain, people, aliases }] }] }
    function compose(sc,base,want) {
      const from=index(base),slots=jurisdictions(base,from).cells,here=index(sc),rows=want.circuits.flatMap(c=>c.places.map(p=>({...p,circuit:c}))),seen=new Set();
      if(!rows.length) throw Error('名单是空的：每一道下至少写一处州县。');
      for(const r of rows.filter(r=>!r.soft)) {if(seen.has(r.name)) throw Error('「'+r.name+'」报了两回；同名的两处要写得分得开。');seen.add(r.name);}
      const list=rows.filter(r=>!r.soft||!seen.has(r.name)&&seen.add(r.name)),laid=share(from,list.map(r=>({key:r.name,at:r.at||null,own:(r.own||[]).map(id=>one(from.byId,id)),soft:r.soft})),{reach:want.reach});
      const sheet=press(laid),row=new Map(list.map(r=>[r.name,r])),old=new Map();
      const lord=lordOf(sc);
      for(const {node} of roll(grove(sc,lord))) if(node.name&&!old.has(node.name)) old.set(node.name,node);
      // 这一卷区划里本来写着的数。上一回铺图时摊上去、至今没动过的不算：地换了，数跟着重摊
      const said=(name,of,key)=>{const v=of(old.get(name)||{}),was=here.map.ground===undefined?[]:here.byName.get(name)||[];return v&&!was.some(c=>Math.abs(c.r[key]-v)<=2)?v:0;};
      // 口数：写明的照写明的；说了总数的，余下几处照底图那片地的多寡来摊；都没说的，区划里写着的照旧，再没有就照底图（底图也没记的，一平方千米算八口）
      const goods=sheet.places.map(p=>{
        const r=row.get(p.key),looks=new Map();let n=0,rich=0,land=0;
        for(const {cell,share:s,size} of p.parts) {
          const node=slots.get(cell.id)?.node,m=(souls(node)||souls(cell.r))*s,look=terrainLabel(cell.r.terrain);
          n+=m;land+=size;rich+=m*(+(node?.prosperity??cell.r.prosperity)||50);if(look) looks.set(look,(looks.get(look)||0)+size);
        }
        return {p,r,weight:n||land*8,prosperity:said(p.key,x=>+x.prosperity||0,'prosperity')||(n?Math.round(rich/n):50),terrain:r.terrain||[...looks].reduce((a,b)=>b[1]>a[1]?b:a,['平原',0])[0],people:r.people||0};
      });
      const spread=(list,total,whose)=>{
        const rest=list.filter(g=>!g.people),w=rest.reduce((s,g)=>s+g.weight,0),left=total-list.reduce((s,g)=>s+g.people,0);
        if(rest.length&&left<=0) throw Error(whose+'的口数 '+total+'，写明了的几处加起来已经不止。');
        for(const g of rest) g.people=Math.max(1,rounded(left*g.weight/(w||1)));
      };
      for(const c of want.circuits) if(c.people) spread(goods.filter(g=>g.r.circuit===c),c.people,'「'+c.name+'」');
      if(want.people) spread(goods,want.people,'全图');
      for(const g of goods) if(!g.people) g.people=said(g.p.key,souls,'population')||Math.max(1,rounded(g.weight));
      // 编号：旧图上同名的沿用旧编号，别处提到它的就不落空
      const used=new Map(here.byId),ids=new Map(),halls=new Map(),taken=new Map([...here.registry]);
      for(const g of goods) {const had=here.byName.get(g.p.key);if(had?.length===1) ids.set(g.p.key,had[0].id);}
      for(const g of goods) if(!ids.has(g.p.key)) {const id=keyFor('atlas-place-',g.p.key,used);used.set(id,[1]);ids.set(g.p.key,id);}
      for(const c of want.circuits) if(!halls.has(c.name)) {
        const had=[...here.registry].filter(([,l])=>l.length===1&&l[0].e.name===c.name),id=had.length===1?had[0][0]:keyFor('atlas-circuit-',c.name,taken);
        taken.set(id,[1]);halls.set(c.name,id);
      }
      const live=new Set(goods.map(g=>g.r.circuit.name)),kept=new Set(ids.values());
      const op={kind:'lay',id:'',map:here.map.id||keyFor('atlas-map-',goods.map(g=>ids.get(g.p.key)).join('·'),new Map()),ground:want.ground||'',lord,sheet:{width:sheet.width,height:sheet.height,projection:sheet.projection},
        circuits:[...halls].filter(([name])=>live.has(name)).map(([name,id])=>({id,name})),
        places:goods.map(({p,r,people,prosperity,terrain})=>({id:ids.get(p.key),name:p.key,ownerId:r.ownerId||r.circuit.ownerId,circuitId:halls.get(r.circuit.name),terrain,
          seat:p.seat,lonLat:p.lonLat,people,prosperity,...(r.aliases?.length?{aliases:r.aliases}:{}),polys:p.polys})),
        ties:sheet.ties.map(t=>({from:ids.get(t.a),to:ids.get(t.b),type:t.type,length:t.length,km:t.km,...(t.far?{far:true}:{})}))};
      return {op,told:{reach:Math.round(laid.reach),moved:sheet.places.filter(p=>p.off>=1).map(p=>({name:p.key,km:Math.round(p.off)})),
        idle:laid.idle.map(c=>({name:c.label,at:laid.book.f.place(survey.seat(c.r))})),links:sheet.ties.filter(t=>t.type!=='land'||t.far).map(t=>({from:t.a,to:t.b,type:t.type,km:t.km})),
        dropped:here.cells.filter(c=>!kept.has(c.id)).map(c=>c.label)}};
    }

    // ---------- 借图 ----------
    // 官方一卷的州县原样搬来：各方在图上挑一处作治所，旧地归离得最近的一方。from 是底图的索引，先算归谁、看一眼，合意了再写
    // seats：[{ ownerId, id（底图地块编号） }]，一个也没有时只看这幅图借不借得；reach：每方最远管到多少千米（不写照疏密定）。返回 { owners: Map(底图地块下标 → ownerId), reach }
    function divide(from,seats,{reach}={}) {
      const book=ground(from);
      if(!seats.length) return {owners:new Map(),reach:reach||300};
      const lots=new Map(book.lots.map(l=>[l.cell.i,l])),taken=new Set();
      const list=seats.map(s=>{
        const c=one(from.byId,s.id),l=c&&lots.get(c.i);
        if(!l) throw Error('底图上没有这一处。');
        if(taken.has(l)) throw Error('「'+c.label+'」已是别家的治所。');
        taken.add(l);
        return {key:s.ownerId,at:book.f.exact(l.hub),hub:l.hub};
      });
      // 照疏密定的也先折成整数：拉尺子拉到同一个数，分出来是一样的
      const got=claim(from,list,{reach:reach||Math.round(wont(apartOf(book,list.map(p=>p.hub)))/20)*20});
      return {owners:new Map(got.all.filter(u=>u.place).map(u=>[u.lot.cell.i,u.place.key])),reach:Math.round(got.reach)};
    }
    // 势力自己写着的都城名：注文、并列的第二处不算
    const capitalOf=f=>{const s=typeof f?.capital==='string'?f.capital.trim().split(/[（(，,、；;／/·\s]/)[0]:'';return s&&s.length<=12&&!/[\u0000-\u001f]/.test(s)?s:'';};
    // 这座城在底图上是哪一处：名字、别名写着它的，差一个府、州这类字眼的也认；图上另记着经纬的旧地名，照经纬落点。认不出回 null
    const LEVEL='府州县城郡军镇监卫京都';
    function seatOf(from,name) {
      const same=s=>s===name||s.slice(0,-1)===name&&LEVEL.includes(s.slice(-1))||name.slice(0,-1)===s&&s.length>1&&LEVEL.includes(name.slice(-1));
      if(!name) return null;
      for(const hit of [s=>s===name,same]) {
        const rows=from.cells.filter(c=>[...c.label.split('·'),...arr(c.r.aliases)].some(s=>typeof s==='string'&&hit(s)));
        if(rows.length===1) return rows[0];
        const ref=arr(from.map.geographicReferences).filter(r=>r&&r.accepted!==false&&typeof r.name==='string'&&hit(r.name)&&arr(r.lonLat).length===2);
        if(!rows.length&&ref.length) return seatAt(from,ref[0].lonLat);
      }
      return null;
    }
    const seatAt=(from,lonLat)=>{const book=ground(from),l=landing(book,book.f.point(lonLat));return l&&l.off<FAR?one(from.byId,l.lot.cell.id):null;};
    const lonLatOf=(from,c)=>ground(from).f.exact(survey.seat(c.r));
    // 底图上各处记着多少口（没记的是 0）：地块下标 → 口
    function peopleOf(base,from) {const cells=jurisdictions(base,from).cells;return new Map(from.cells.map(c=>[c.i,souls(cells.get(c.id)?.node)||souls(c.r)||0]));}
    // 还没写的时候看一眼：底图的地，这一卷的势力
    const OWNED=['factionId','currentOwner','owner','currentOwnerKey','ownerKey','stableFactionId','factionName','ownerName','factionColor','color'];
    function mock(sc,from,owners) {
      const none=Object.fromEntries(OWNED.map(k=>[k,'']));
      return {factions:sc.factions,playerInfo:sc.playerInfo,map:{...from.map,factions:{},regions:from.map.regions.map((r,i)=>obj(r)?{...r,...none,factionId:owners.get(i)||'',mutable:true}:r)}};
    }
    // 编成铺图的一笔：省道、州县连名带界照旧；做了治所的那一处，用势力自己写着的都城名，旧名记作别名
    function borrow(sc,base,{ground:name='',seats,reach,people}) {
      const from=index(base),{owners}=divide(from,seats,{reach}),cells=jurisdictions(base,from).cells,facs=new Map(arr(sc.factions).filter(obj).map(f=>[String(f.id),f]));
      const used=new Set(from.cells.filter(c=>owners.has(c.i)).map(c=>c.label)),rename=new Map();
      for(const s of seats) {
        const c=one(from.byId,s.id),cap=capitalOf(facs.get(s.ownerId));
        if(cap&&cap!==c.label&&!used.has(cap)) {used.add(cap);rename.set(c.i,cap);}
      }
      const chief=c=>{const s=cells.get(c.id);return !!s?.parent&&s.parent.node.capitalChildId===s.node.id;},seen=new Map(),named=new Map();
      const only=(n,c)=>{let k=n;if(seen.has(k)) k=n+'（'+c.slice.label+'）';for(let i=2;seen.has(k);i++) k=n+i;seen.set(k,c);named.set(c.i,k);return k;};   // 底图上同名的两处，分开写
      const circuits=[...from.slices.values()].map(sl=>{
        const kids=sl.cells.filter(c=>owners.has(c.i)).sort((a,b)=>chief(b)-chief(a));
        return {name:sl.label,ownerId:kids.length?owners.get(kids[0].i):'',places:kids.map(c=>({name:only(rename.get(c.i)||c.label,c),own:[c.id],ownerId:owners.get(c.i),
          aliases:[...new Set([...(rename.has(c.i)?[c.label]:[]),...arr(c.r.aliases)])].filter(s=>typeof s==='string'&&s)}))};
      }).filter(c=>c.places.length);
      const got=compose(sc,base,{ground:name,people,circuits}),hall=new Map(got.op.places.map(p=>[p.name,p.id]));
      const bare=seats.filter(s=>{const v=facs.get(s.ownerId)?.capital;return v==null||v==='';});   // 没写都城的，这处治所就是它的都城
      if(bare.length) got.op.courts=bare.map(s=>({ownerId:s.ownerId,id:hall.get(named.get(one(from.byId,s.id).i))}));
      return got;
    }

    function stage(sc,all,edit,tx) {
      if(!canLay(sc)) throw Error('这一卷的图连着自家的区划与账目，不能整幅重铺。要添州县，从现有的地里分设。');
      const {sheet,circuits,places,ties:links}=edit,base=all[0],owners=new Map(),halls=new Map(),ids=new Set(),names=new Set();
      const num=(...l)=>l.every(Number.isFinite),sane=id=>typeof id==='string'&&safe(id)&&id.length<=180&&!/[\u0000-\u001f]/.test(id);
      if(!sane(edit.map)||!obj(sheet)||!num(sheet.width,sheet.height)||!obj(sheet.projection)||![circuits,places,links].every(Array.isArray)||!places.length||places.length>1200) throw Error('铺图的这一笔不完整。');
      for(const c of circuits) {if(!sane(c?.id)||halls.has(c.id)) throw Error('省道编号不合规。');halls.set(c.id,{...c,name:clean(c.name),members:[]});}
      for(const p of places) {
        if(!sane(p?.id)||ids.has(p.id)||names.has(p.name)||!halls.has(p.circuitId)) throw Error('州县的编号、名字或上级有重复、有缺漏。');
        if(!num(...arr(p.seat),...arr(p.lonLat),p.people)||p.seat.length!==2||p.lonLat.length!==2||!arr(p.polys).length) throw Error('「'+p.name+'」没有可用的轮廓或治所。');
        clean(p.name);clean(p.terrain);ids.add(p.id);names.add(p.name);halls.get(p.circuitId).members.push(p.id);
        if(!owners.has(p.ownerId)) owners.set(p.ownerId,targetOf(base,p.ownerId));
      }
      const near=new Map(places.map(p=>[p.id,[]]));
      for(const t of links) {if(!near.has(t?.from)||!near.has(t?.to)||t.from===t.to) throw Error('四邻登记指向图外的州县。');near.get(t.from).push(t.to);near.get(t.to).push(t.from);}
      const shed=base.cells.filter(c=>!ids.has(c.id)),lost=new Set(shed.flatMap(c=>[c.id,c.label]));   // 旧图上撤下来的
      const {tree,seats}=plant(sc,edit,owners,halls,new Set(shed.map(c=>c.id)));
      for(const field of mapsOf(sc).length?mapsOf(sc):['map']) {
        const m=obj(sc[field])?sc[field]:{},was=new Map(arr(m.regions).filter(obj).map(r=>[String(r.id),r]));
        const regions=places.map(p=>{
          const t=owners.get(p.ownerId),hall=halls.get(p.circuitId),old={...was.get(p.id)},node=seats.get(p.id),path=shape.pathOf(p.polys);
          for(const k of GEOM) delete old[k];
          const place={id:p.id,name:p.name,mapRegionId:p.id,circuitId:hall.id,circuitName:hall.name,parentId:hall.id,terrain:p.terrain};
          return {...old,...place,level:'prefecture',adminBinding:node.id,population:souls(node),prosperity:node.prosperity,data:{...(obj(old.data)?old.data:{}),...place,parentDivisionId:node.parentDivisionId},
            ...ownerValues(old,t,true),...(p.aliases?{aliases:p.aliases}:{}),geometry:p.polys.length>1?{type:'MultiPolygon',coordinates:p.polys}:{type:'Polygon',coordinates:p.polys[0]},
            points:p.polys[0][0],path,center:p.seat,centroid:p.seat,referenceSeat:p.seat,geographicCenter:p.lonLat,neighbors:near.get(p.id)};
        });
        const roads=links.filter(t=>t.type!=='land'||t.far).map(t=>({id:t.type+'-'+t.from+'--'+t.to,from:t.from,to:t.to,type:t.type,distance:Math.max(.1,+(t.km/100).toFixed(2)),distanceKm:Math.max(1,t.km),hasPostRoad:false}));
        const legends=[...owners.values()].map(t=>[t.id,{id:t.id,key:t.id,name:t.name,label:t.name,scenarioFactionId:t.id,scenarioFactionName:t.name,color:t.color}]);
        tx.write([field],{...m,id:m.id||edit.map,width:sheet.width,height:sheet.height,projection:sheet.projection,source:'tm-atlas',atlasSchema:'tm-atlas/1',atlasAdminVersion:1,ground:edit.ground||'',
          regions,factions:Object.fromEntries(legends),circuitRegistry:[...halls.values()].map(h=>({id:h.id,key:h.id,name:h.name,level:'province',accounting:'derived-view-only',memberRegionIds:h.members})),
          edges:links.filter(t=>t.length>0).map(t=>({from:t.from,to:t.to,type:'land',sharedBoundaryLength:t.length})),roads});
      }
      tx.write(['adminHierarchy'],tree);
      arr(sc.factions).forEach((f,i)=>{
        for(const k of LISTS) if(Array.isArray(f?.[k])) {
          const mine=places.filter(p=>owners.get(p.ownerId).i===i).map(p=>k==='provinceIds'?p.id:p.name),next=[...f[k].filter(v=>!lost.has(v)&&!mine.includes(v)&&!names.has(v)&&!ids.has(v)),...mine];
          if(next.length!==f[k].length||next.some((v,n)=>v!==f[k][n])) tx.write(['factions',i,k],next);
        }
      });
      for(const c of arr(edit.courts)) {
        const t=owners.get(c?.ownerId),p=places.find(p=>p.id===c.id),f=t&&sc.factions[t.i];
        if(!p) throw Error('铺图的这一笔不完整。');
        if(f.capital==null||f.capital==='') tx.write(['factions',t.i,'capital'],p.name);
      }
      tx.resultId=places[0].id;
      const share=[...owners.values()].map(t=>[t.name,places.filter(p=>p.ownerId===t.id).length]).sort((a,b)=>b[1]-a[1]);
      tx.brief=places.length+' 处，隶 '+circuits.length+' 道：'+share.slice(0,8).map(([name,n])=>name+' '+n).join('、')+(share.length>8?'，等 '+share.length+' 方':'')
        +(shed.length?'；撤下旧图 '+shed.length+' 处：'+shed.slice(0,6).map(c=>c.label).join('、')+(shed.length>6?'……':''):'');
      return '铺图：'+places.length+' 处，隶 '+circuits.length+' 道，归 '+owners.size+' 方'+(shed.length?'，撤下旧图 '+shed.length+' 处':'');
    }
    // 区划跟着图立起来。原来就写好的省道、州县照名字认回来（官长、口数、说明都在），挪到新的上级之下；图上没有的原样留着，旧图撤下的州县跟着撤
    function plant(sc,edit,owners,halls,gone) {
      const h=grove(sc,edit.lord),had=new Set(roll(h).filter(r=>arr(r.node.children).length).map(r=>r.node)),used=new Map(roll(h).map(r=>[String(r.node.id||''),[1]])),doors=new Map(),seats=new Map(),claimed=new Set();
      const rootOf=t=>{
        const keys=Object.keys(h).filter(k=>obj(h[k])&&(h[k].factionId?h[k].factionId===t.id:k===t.id||k===t.name||h[k].factionName===t.name||k==='player'&&edit.lord===t.id));
        if(keys.length>1) throw Error('「'+t.name+'」在区划里有两份，不知往哪一份里添。');
        const key=keys[0]||(edit.lord===t.id&&!own(h,'player')?'player':t.id);
        if(!safe(key)||key.includes('.')||!keys.length&&own(h,key)) throw Error('「'+t.name+'」的编号不能用来立区划。');
        const root=h[key]=obj(h[key])?h[key]:{};
        Object.assign(root,{factionId:t.id,factionName:t.name});if(!Array.isArray(root.divisions)) root.divisions=[];
        return root;
      };
      const fresh=(id,prefix)=>{const key=used.has(id)?nextId(prefix,used):id;used.set(key,[1]);return key;};
      const want=new Set(edit.places.map(p=>p.name));
      const door=(t,hall)=>{   // 这一方名下的这一道
        const key=t.id+'\n'+hall.id;
        if(doors.has(key)) return doors.get(key);
        const root=rootOf(t),hit=root.divisions.filter(n=>obj(n)&&!claimed.has(n)&&(n.mapRegionId===hall.id||n.name===hall.name&&(!want.has(n.name)||arr(n.children).length)))[0];
        const node=hit||{id:fresh(hall.id,'atlas-admin-'),level:'province',regionType:'省道',children:[]};
        if(!hit) root.divisions.push(node);
        if(!node.id) node.id=fresh(hall.id,'atlas-admin-');
        Object.assign(node,{name:hall.name,factionId:t.id,factionName:t.name,mapRegionId:hall.id,regionId:hall.id});
        claimed.add(node);doors.set(key,{node,kids:[],rest:arr(node.children)});
        return doors.get(key);
      };
      for(const p of edit.places) door(owners.get(p.ownerId),halls.get(p.circuitId));
      for(const p of edit.places) {
        const t=owners.get(p.ownerId),hall=halls.get(p.circuitId),to=door(t,hall);
        const same=roll(h).filter(r=>!claimed.has(r.node)&&(r.node.mapRegionId===p.id||r.node.name===p.name)),hit=same.find(r=>r.node.mapRegionId===p.id)||same.find(r=>r.up===to.node)||same.find(r=>r.root.factionId===t.id)||same[0];
        const node=hit?.node||{id:fresh(p.id,'atlas-admin-'),level:'prefecture',divisionType:'州县',regionType:'normal',children:[]};
        if(hit) hit.list.splice(hit.list.indexOf(node),1);
        if(!node.id) node.id=fresh(p.id,'atlas-admin-');
        Object.assign(node,{name:p.name,mapRegionId:p.id,parentDivisionId:to.node.id,parentId:hall.id,circuitId:hall.id,circuitName:hall.name,terrain:p.terrain,factionId:t.id,factionName:t.name,owner:t.name});
        if(!arr(node.children).length) node.children=[];
        if(souls(node)!==p.people) {
          const m=p.people,d=obj(node.populationDetail)?node.populationDetail:{};
          node.population=obj(node.population)?{...node.population,mouths:m,households:Math.round(m/5)}:m;
          node.populationDetail={...d,mouths:m,households:Math.round(m/5),ding:Math.round(m/4),fugitives:d.fugitives||0,hiddenCount:d.hiddenCount||0};
        }
        node.prosperity=p.prosperity;
        claimed.add(node);seats.set(p.id,node);to.kids.push(node);
      }
      const leaving=n=>gone.has(n.mapRegionId)&&!arr(n.children).length;
      for(const {node,kids,rest} of doors.values()) {
        node.children=[...kids,...rest.filter(n=>!claimed.has(n)&&!(obj(n)&&leaving(n)))];
        node.mappedRegions=kids.map(n=>n.mapRegionId);
        if(!node.children.some(n=>n.id===node.capitalChildId)) node.capitalChildId=kids[0].id;
        const sum=k=>node.children.reduce((s,n)=>s+(k==='mouths'?souls(n):+n.populationDetail?.[k]||0),0);   // 省道原先记着口数的，照辖下重合一遍
        if(obj(node.population)) Object.assign(node.population,{mouths:sum('mouths'),households:sum('households')});
        else if(node.population!=null) node.population=sum('mouths');
        if(obj(node.populationDetail)) for(const k of ['mouths','households','ding']) if(own(node.populationDetail,k)) node.populationDetail[k]=sum(k);
      }
      for(const {node,list} of roll(h).reverse()) if(!claimed.has(node)&&(leaving(node)||had.has(node)&&!arr(node.children).length)) list.splice(list.indexOf(node),1);
      return {tree:h,seats};
    }
    return {canLay,compose,stage,borrow:Object.freeze({divide,seatOf,seatAt,lonLatOf,capitalOf,peopleOf,mock,compose:borrow})};
  }
  return Object.freeze({line,ground,landing,part,share,press,desk});
});
