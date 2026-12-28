/* The editor's orthographic adapter for the new-UI geographic lettering.
 * Nothing in this renderer changes map geometry, hierarchy or selection.
 * 移植自 Codex 工坊分支 web/preview/。题名改用新界面器物已装的 TM-MaShanZheng / TM-WenKai（kit/fonts.css），
 * 不另带字体子集。 */
(function(global){
  'use strict';
  const TM=global.TM=global.TM||{},core=global.TMAtlasTitleCore;
  if(!core)return;
  const workerURL=new URL('scroll-atlas-title-worker.js?v=map-letters4',document.currentScript.src);
  const family=k=>k<3?'"TM-MaShanZheng","TM-WenKai",KaiTi,"Noto Serif CJK SC",serif':'"TM-WenKai",KaiTi,"Noto Serif CJK SC",serif';
  const font=(size,k)=>'400 '+size.toFixed(2)+'px '+family(k);
  const point=p=>Array.isArray(p)?p:[p?.x,p?.y];
  const valid=p=>p.every(Number.isFinite);
  const rectHit=(a,b)=>a[2]>b[0]&&a[0]<b[2]&&a[3]>b[1]&&a[1]<b[3];
  const rgba=(v,alpha=1)=>'rgba('+v.slice(0,3).map(x=>Math.round(x*255)).join(',')+','+((v[3]??1)*alpha)+')';
  // 一块地里横着写得下字的地方：自上而下匀匀地过二十道线，记下每道线在地界上进出的几处。地界没动的只量一回
  const ROWS=20,cuts=new WeakMap();
  function cutsOf(polys,t,step){
    let rows=cuts.get(polys);
    if(rows)return rows;
    rows=Array.from({length:ROWS},(_,i)=>({y:t+(i+.5)*step,at:[]}));
    for(const ring of polys.flat())ring.forEach((p,i)=>{
      const [x0,y0]=point(p),[x1,y1]=point(ring[(i+1)%ring.length]),low=Math.min(y0,y1),high=Math.max(y0,y1);
      for(let j=Math.max(0,Math.ceil((low-t)/step-.5));j<ROWS&&rows[j].y<high;j++)rows[j].at.push(x0+(x1-x0)*(rows[j].y-y0)/(y1-y0));
    });
    for(const row of rows)row.at.sort((a,b)=>a-b);
    cuts.set(polys,rows);
    return rows;
  }
  // 半宽 w、半高 h 的一条字，整条落在自己地里的几处，离治所近的在前
  function within({polys,box:[,t,,b],center:[cx,cy]},w,h){
    const step=(b-t)/ROWS,rows=cutsOf(polys,t,step),out=[],off=([x,y])=>(x-cx)**2+(y-cy)**2;
    const holds=(x,y)=>y-h>=t&&y+h<=b&&rows.every(r=>Math.abs(r.y-y)>Math.max(h,step)||r.at.some((l,i)=>i%2===0&&l<=x-w&&r.at[i+1]>=x+w));
    if(holds(cx,cy))out.push([cx,cy]);
    for(const {y,at} of rows)for(let i=0;i<at.length;i+=2){
      const l=at[i]+w,r=at[i+1]-w,x=Math.min(r,Math.max(l,cx));
      if(l<=r&&holds(x,y))out.push([x,y]);
    }
    return out.sort((p,q)=>off(p)-off(q));
  }
  function matrix(art,bounds){
    if(art?.matrix)return new DOMMatrix(art.matrix);
    if(art?.length===6)return new DOMMatrix(art);
    const [l,t,r,b]=bounds,s=Math.max((r-l)/1900,(b-t)/1340,1e-8);
    return new DOMMatrix([s,0,0,s,(l+r-2100*s)/2,(t+b-1540*s)/2]);
  }
  // Same first matching named capital / province seat as the game adapter.
  function ranks(sc,items){
    const kids=n=>[].concat(n?.prefectures||[],n?.children||[],n?.divisions||[]).filter(x=>x&&typeof x==='object');
    const cap=n=>kids(n).find(x=>n?.capitalChildId&&String(x.id)===String(n.capitalChildId))?.name;
    const segs=t=>String(t||'').split(/[·・（）()\/\s，,、]+/).filter(x=>x&&/[一-鿿]/.test(x)&&!/^今/.test(x));
    const names=items.map(x=>x.cell.r.name||''),seats=new Set(),capitals=new Set();
    const indexOf=n=>names.findIndex(name=>name&&(name===n||name.startsWith(n)||n.startsWith(name)));
    const factions=Array.isArray(sc?.factions)?sc.factions:[],p=sc?.playerInfo||{};
    for(const [k,root] of Object.entries(sc?.adminHierarchy||{})){
      if(!root||typeof root!=='object')continue;
      const provinces=kids(root),fid=root.factionId||(k==='player'?p.factionId:k);
      const f=factions.find(x=>x&&(String(x.id)===String(fid)||x.name===root.factionName));
      for(const province of provinces){const n=cap(province),i=n?indexOf(n):-1;if(i>=0)seats.add(items[i].cell.i);}
      for(const alt of [...segs(f?.capital),...(k==='player'?segs(p.capital):[]),cap(provinces[0])].filter(Boolean)){
        const i=indexOf(alt);
        if(i>=0){capitals.add(items[i].cell.i);break;}
      }
    }
    return c=>capitals.has(c.i)?2:seats.has(c.i)?1:0;
  }
  // 几十万个点投到题名的坐标里。投过的地块记着，地界没动的不再投；点乘一百取整、装成一串整数，
  // 交给排字的那一头是整串搬过去，不必一点一点抄（那头 scroll-atlas-title-worker.js 再拆开）
  let cast=new WeakMap(),castOf='';
  function rowsFor(items,projection,rowRanks){
    const {a,b,c:c1,d,e,f}=projection.inverse(),how=[a,b,c1,d,e,f].join();
    if(how!==castOf){cast=new WeakMap();castOf=how;}
    const strip=ring=>{
      const out=new Int32Array(ring.length*2);
      ring.forEach((p,i)=>{const [x,y]=point(p);out[i*2]=Math.round((a*x+c1*y+e)*100);out[i*2+1]=Math.round((b*x+d*y+f)*100);});
      return out;
    };
    return items.map(({cell:c,polys},i)=>{
      const r=c.r;
      let had=cast.get(polys);
      if(!had||had.points!==r.points){
        const rings=polys.flat().filter(p=>p.length>=3).map(strip);
        had={points:r.points,rings,main:Array.isArray(r.points)&&r.points.length>=3&&valid(point(r.points[0]))?strip(r.points):rings[0]};
        cast.set(polys,had);
      }
      return {owner:c.owner==='unowned'?'':c.owner,realm:c.realm.label,scope:c.slice.key,
        circuit:r.circuitName||'',slot:c.i,name:r.name||c.label,poly:had.main,
        ...(had.rings.length>1?{rings:had.rings}:{}),rank:rowRanks[i]};
    }).filter(r=>r.poly?.length>=6);
  }
  function create(canvas,redraw){
    let worker=null,timer=0,generation=0,plan=null,projection=null,dead=false,current=null,previous=null;
    let recent=[]; // 近几回排好的：两份稿子来回翻着比，翻回去不必重排
    const cancel=()=>{clearTimeout(timer);timer=0;worker?.terminate();worker=null;};
    function waitFonts(labels,generationAtLoad){
      if(!document.fonts)return;
      const sets=[new Set(),new Set()];
      for(const label of labels)for(const c of label.text)sets[label.k<3?0:1].add(c);
      const exact=['"TM-MaShanZheng"','"TM-WenKai"'];
      Promise.all(sets.map((chars,i)=>chars.size?document.fonts.load('400 22px '+exact[i],[...chars].join('')):[])).then(result=>{
        if(dead||generationAtLoad!==generation)return;
        canvas.dataset.groundFonts=result.map(x=>x.filter(f=>f.status==='loaded').length).join(',');
        redraw();
      }).catch(()=>{});
    }
    function update(idx,items,art,bounds,sc){
      if(dead)return;
      // 空图没有可题的：旧的撤下。排好的留在 recent 里，翻回去不必重排
      if(!items.length){generation++;cancel();plan=projection=current=previous=null;canvas.dataset.groundTitles='ready';canvas.dataset.groundTitleCount='0';return;}
      current=idx;
      const getRank=ranks(sc,items),rowRanks=items.map(it=>getRank(it.cell));
      // Geometry identifiers are immutable by the edit writer. Non-title edits
      // often replace the scenario/index shell, but these keys still agree.
      const keys=items.map(({cell:c,polys})=>[polys,c.i,c.owner,c.realm.label,c.slice.key,c.r.circuitName,c.r.name||c.label]);
      const sameLand=x=>x&&x.art===art&&keys.length===x.keys.length&&keys.every((key,i)=>key[0]===x.keys[i][0]&&key[1]===x.keys[i][1]);
      const same=x=>sameLand(x)&&keys.every((key,i)=>rowRanks[i]===x.ranks[i]&&key.every((v,j)=>v===x.keys[i][j]));
      if(same(previous)&&canvas.dataset.groundTitles!=='fallback')return;
      const kept=recent.find(same),still=sameLand(previous);
      const serial=++generation;cancel();
      previous=kept||{art,keys,ranks:rowRanks};
      projection=matrix(art,bounds);
      if(kept){plan=kept.plan;canvas.dataset.groundTitles='ready';canvas.dataset.groundTitleCount=String(plan.length);return;}
      // 地块没动，只换了归属、名字：新的排好之前先照旧的题着，免得字闪一下
      if(!still)plan=null;
      canvas.dataset.groundTitles='loading';
      delete canvas.dataset.groundTitleCount;delete canvas.dataset.groundFonts;
      const fallback=()=>{
        if(serial!==generation||dead)return;
        cancel();plan=null;canvas.dataset.groundTitles='fallback';redraw();
      };
      try{
        worker=new Worker(workerURL);
        worker.onerror=event=>{event.preventDefault();fallback();};
        worker.onmessage=({data})=>{
          if(serial!==generation||dead)return;
          cancel();
          if(!Array.isArray(data?.labels))return fallback();
          plan=previous.plan=data.labels;
          recent=[previous,...recent].slice(0,4);
          canvas.dataset.groundTitles='ready';canvas.dataset.groundTitleCount=String(plan.length);
          waitFonts(plan,serial);redraw();
        };
        // The official land mask is registered only by the original calibrated
        // atlas artwork. A custom sheet receives the same layout, but own land.
        // The outlines take some milliseconds to project: let the new sheet
        // reach the screen first.
        timer=setTimeout(()=>{
          try{worker.postMessage({rows:rowsFor(items,projection,rowRanks),georeferenced:!!art});}catch(_){fallback();return;}
          timer=setTimeout(fallback,25000);
        });
      }catch(_){fallback();}
    }
    function draw(g,visible,scene,cam,occupied){
      if(!projection||!current||scene.drawing)return;
      const {width,height,scale,scopeFit,scopeTier=scene.level,toScreen}=cam,level=scene.level;
      const seen=new Map(visible.map(it=>[it.cell.i,it]));
      // Keep the editable layer discrete while fading the ink between layers
      // when the wheel changes scale. Ratios calibrate the existing fit for
      // the orthographic canvas, rather than pretending it is a 3-D camera.
      // scopeFit 是哪一档收拢时量的，就照那一档的远近折算：没选着哪一处、光是推近，档也会跟着换
      const d=([2000,1000,430][scopeTier]||1000)*scopeFit/Math.max(scopeFit*.32,scale);
      const factor=Math.sqrt(Math.abs(projection.a*projection.d-projection.b*projection.c))*scale;
      const onCanvas=q=>q[2]>0&&q[3]>0&&q[0]<width&&q[1]<height;
      const glyph=(c,x,y,angle,style,size,alpha)=>{
        g.save();g.translate(x,y);g.rotate(angle);g.globalAlpha=alpha;
        g.font=font(size,style.k);g.lineWidth=Math.max(.7,size*.105);
        g.strokeStyle=rgba(style.halo,1.30);g.strokeText(c,0,0);
        g.fillStyle=rgba(style.ink);g.fillText(c,0,0);
        g.restore();
      };
      const reserved=occupied.slice(),shown=new Set(),loose=[]; // loose：势力、省道的名字一个字一个字占着的地方
      const selectedId=scene.selected?.i;
      // 选着的一处、圈着的几处，名字总要写出来
      const must=scene.marks?.lit||scene.marks?.named||new Set(selectedId!=null&&!scene.boundary?[selectedId]:[]);
      // 正挑地（marks.pick）：归了谁的题势力名，远近都题，墨淡些，好让治所的圈和名字压在上头；还没归谁的题省道名
      const pick=!!scene.marks?.pick,weigh=row=>!pick||row.k>2||row.free?core.weight(d,row.k):row.k===2?0:.65*core.weight(d,1);
      const nameOf=c=>core.prefTitle({name:c.r.name||c.label,circuit:c.r.circuitName});
      // 新的还没排好，先照旧的题着：改了名的那几处不能还写着旧名
      const outdated=row=>row.k>=3&&must.has(row.slot)&&seen.has(row.slot)&&row.text!==nameOf(seen.get(row.slot).cell);
      if(plan){
        for(const row of plan){
          const local=seen.get(row.slot),isSelected=row.k>=3&&selectedId===row.slot;
          if((row.k>=3&&(!local?.active&&!isSelected))||(isSelected&&scene.boundary)||(plan!==previous?.plan&&outdated(row)))continue;
          const px=Math.min(row.size*factor,pick&&row.k<2?40:Infinity),op=core.visible(px,row.k)*weigh(row);
          if(op<(row.k>=3&&must.has(row.slot)?.45:.012))continue; // 总要写的几处，淡得看不清就改用素墨
          const style=core.KINDS[row.k];
          const positions=row.glyphs.map(({x,y,rot})=>{
            const p=projection.transformPoint({x,y});
            const u=Math.cos(rot),v=Math.sin(rot);
            return [...toScreen([p.x,p.y]),Math.atan2(projection.b*u+projection.d*v,projection.a*u+projection.c*v)];
          });
          if(!positions.length)continue;
          const half=px*.62,bounds=[Infinity,Infinity,-Infinity,-Infinity];
          for(const [x,y] of positions){bounds[0]=Math.min(bounds[0],x-half);bounds[1]=Math.min(bounds[1],y-half);bounds[2]=Math.max(bounds[2],x+half);bounds[3]=Math.max(bounds[3],y+half);}
          if(!onCanvas(bounds))continue;
          // Explicit multi-edit sequence marks are not geographic names.
          if(reserved.some(rect=>rectHit(bounds,rect)))continue;
          const chars=[...row.text];
          positions.forEach(([x,y,a],i)=>glyph(chars[i],x,y,a,style,px,op));
          // 势力、省道的名疏疏地铺开，字与字之间还写得下别的
          if(row.k>=3)occupied.push(bounds);
          else if(op>.1)loose.push(...positions.map(([x,y])=>[x-half,y-half,x+half,y+half])); // 淡得几乎看不见的，不必让它
          if(row.k>=3)shown.add(row.slot);
        }
      }
      if(!plan||[...must].some(i=>!shown.has(i))){
        // file:// workers can be unavailable, and a focused edit can be
        // smaller than the official fade threshold. Leave plain readable ink,
        // never a tag/pin or an invented county. Real shape hit-testing stays.
        // 单写的（alone）是总要写的那几处；还没排好的时候，别的照档位一方、一道、一处地写
        const groups=new Map();
        for(const it of visible){
          const c=it.cell,isSelected=c.i===selectedId,free=c.owner==='unowned',alone=must.has(c.i);
          if((plan&&(!alone||shown.has(c.i)))||(!it.active&&!isSelected)||(isSelected&&scene.boundary))continue;
          const near=level===2?c:pick?(free?level&&c.slice:c.realm):level===1?c.slice:!free&&c.realm;
          for(const group of [alone?c:null,plan?null:near])if(group&&(!groups.has(group)||groups.get(group).area<it.area))groups.set(group,it);
        }
        for(const [group,it] of [...groups].sort((a,b)=>must.has(b[1].cell.i)-must.has(a[1].cell.i)||b[1].area-a[1].area)){
          const c=it.cell,k=group===c?3:group===c.slice?2:0,alone=k===3&&must.has(c.i);
          const title=k===0?core.realmTitle(c.realm.label):k===2?core.circuitTitle(c.r.circuitName||c.slice.label,c.realm.label):nameOf(c);
          if(!title)continue;
          const [x,y]=toScreen(it.center),chars=[...title],area=it.area*scale*scale;
          const size=Math.min(k===0?32:k===2?22:14,Math.sqrt(area)/Math.max(chars.length,2)*.68);
          if(size<(alone?c.i===selectedId||pick?0:5:9))continue;
          const f=alone?Math.min(14,Math.max(12,size)):size;
          const half=chars.length*f*.5,high=f*.58,free=q=>onCanvas(q)&&!occupied.some(r=>rectHit(q,r));
          // 单写的几处，别的名字离它两旁至少空一个字：治所紧挨着的两处，名字不会连着读成一处
          const air=alone?f:0,apart=q=>free([q[0]-air,q[1],q[2]+air,q[3]]),clear=q=>apart(q)&&!loose.some(r=>rectHit(q,r));
          // 先在自己地里找一处整条写得下的，离治所越近越好，让不开就压着势力名的大字写，不写到别家地里去；
          // 自己地里写不下的（太小，压着路、压着别的名字），写到它的下头、上头、两旁；都不成再压着正中写
          const [l,t]=toScreen(it.box),[r,b]=toScreen(it.box.slice(2)),fits=!alone||half*2<(r-l)*.92&&high*2<(b-t)*.8;
          const boxOf=([u,v])=>[u-half,v-high,u+half,v+high];
          const own=alone&&onCanvas([x,y,x,y])?within(it,(half+7)/scale,high/scale).map(p=>boxOf(toScreen(p))):[];
          const rest=[...(fits?[[x,y]]:[]),...(alone?[[x,b+high+1],[x,t-high-1],[r+half+3,y],[l-half-3,y],[x,y]]:[])].map(boxOf);
          const box=own.find(clear)||own.find(apart)||rest.find(clear)||alone&&rest.find(free);
          if(!box)continue;
          occupied.push(box);
          chars.forEach((c,i)=>glyph(c,box[0]+(i+.5)*f,box[1]+high,0,core.KINDS[k],f,.88));
        }
      }
      occupied.push(...loose);
    }
    return {update,draw,dispose(){dead=true;cancel();plan=projection=current=previous=null;recent=[];}};
  }
  TM.ScrollAtlasTitles=Object.freeze({create});
})(window);
