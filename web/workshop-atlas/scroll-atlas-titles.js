/* The editor's orthographic adapter for the new-UI geographic lettering.
 * Nothing in this renderer changes map geometry, hierarchy or selection.
 * 移植自 Codex 工坊分支 web/preview/。题名改用新界面器物已装的 TM-MaShanZheng / TM-WenKai（kit/fonts.css），
 * 不另带字体子集。 */
(function(global){
  'use strict';
  const TM=global.TM=global.TM||{},core=global.TMAtlasTitleCore;
  if(!core)return;
  const workerURL=new URL('scroll-atlas-title-worker.js?v=map-letters1',document.currentScript.src);
  const family=k=>k<3?'"TM-MaShanZheng","TM-WenKai",KaiTi,"Noto Serif CJK SC",serif':'"TM-WenKai",KaiTi,"Noto Serif CJK SC",serif';
  const font=(size,k)=>'400 '+size.toFixed(2)+'px '+family(k);
  const point=p=>Array.isArray(p)?p:[p?.x,p?.y];
  const valid=p=>p.every(Number.isFinite);
  const rectHit=(a,b)=>a[2]>b[0]&&a[0]<b[2]&&a[3]>b[1]&&a[1]<b[3];
  const rgba=(v,alpha=1)=>'rgba('+v.slice(0,3).map(x=>Math.round(x*255)).join(',')+','+((v[3]??1)*alpha)+')';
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
  function rowsFor(items,projection,rowRanks){
    const inv=projection.inverse();
    const toWorld=p=>{
      const [x,y]=point(p),z=inv.transformPoint({x,y});
      return [Math.round(z.x*100)/100,Math.round(z.y*100)/100];
    };
    return items.map(({cell:c,polys,center},i)=>{
      const r=c.r,rings=polys.flat().filter(p=>p.length>=3).map(p=>p.map(toWorld));
      const main=Array.isArray(r.points)&&r.points.length>=3&&valid(point(r.points[0]))?r.points.map(toWorld):rings[0];
      const seat=[r.referenceSeat,r.center,r.centroid].filter(Boolean).map(point).find(valid)||center;
      return {owner:c.owner==='unowned'?'':c.owner,realm:c.realm.label,scope:c.slice.key,
        circuit:r.circuitName||'',slot:c.i,name:r.name||c.label,poly:main,
        ...(rings.length>1?{rings}:{}),center:toWorld(seat),rank:rowRanks[i]};
    }).filter(r=>r.poly?.length>=3);
  }
  function create(canvas,redraw){
    let worker=null,timer=0,generation=0,plan=null,projection=null,dead=false,current=null,previous=null;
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
      if(dead||!items.length)return;
      current=idx;
      const getRank=ranks(sc,items),rowRanks=items.map(it=>getRank(it.cell));
      // Geometry identifiers are immutable by the edit writer. Non-title edits
      // often replace the scenario/index shell, but these keys still agree.
      const keys=items.map(({cell:c,polys})=>{
        const r=c.r,p=[r.referenceSeat,r.center,r.centroid].filter(Boolean).map(point).find(valid)||[];
        return [polys,c.i,c.owner,c.realm.label,c.slice.key,r.circuitName,r.name||c.label,p[0],p[1]];
      });
      const same=previous&&previous.art===art&&keys.length===previous.keys.length&&
        keys.every((key,i)=>rowRanks[i]===previous.ranks[i]&&key.every((v,j)=>v===previous.keys[i][j]));
      if(same&&canvas.dataset.groundTitles!=='fallback')return;
      previous={art,keys,ranks:rowRanks};
      const serial=++generation;cancel();plan=null;
      projection=matrix(art,bounds);canvas.dataset.groundTitles='loading';
      delete canvas.dataset.groundTitleCount;delete canvas.dataset.groundFonts;
      const fallback=()=>{
        if(serial!==generation||dead)return;
        cancel();canvas.dataset.groundTitles='fallback';redraw();
      };
      try{
        worker=new Worker(workerURL);
        worker.onerror=event=>{event.preventDefault();fallback();};
        worker.onmessage=({data})=>{
          if(serial!==generation||dead)return;
          cancel();
          if(!Array.isArray(data?.labels))return fallback();
          plan=data.labels;
          canvas.dataset.groundTitles='ready';canvas.dataset.groundTitleCount=String(plan.length);
          waitFonts(plan,serial);redraw();
        };
        // The official land mask is registered only by the original calibrated
        // atlas artwork. A custom sheet receives the same layout, but own land.
        worker.postMessage({rows:rowsFor(items,projection,rowRanks),georeferenced:!!art});
        timer=setTimeout(fallback,25000);
      }catch(_){fallback();}
    }
    function draw(g,visible,scene,cam,occupied){
      if(!projection||!current||scene.drawing)return;
      const {width,height,scale,scopeFit,toScreen}=cam,level=scene.level;
      const seen=new Map(visible.map(it=>[it.cell.i,it]));
      // Keep the editable layer discrete while fading the ink between layers
      // when the wheel changes scale. Ratios calibrate the existing fit for
      // the orthographic canvas, rather than pretending it is a 3-D camera.
      const d=([2000,1000,430][level]||1000)*scopeFit/Math.max(scopeFit*.32,scale);
      const factor=Math.sqrt(Math.abs(projection.a*projection.d-projection.b*projection.c))*scale;
      const onCanvas=q=>q[2]>0&&q[3]>0&&q[0]<width&&q[1]<height;
      const glyph=(c,x,y,angle,style,size,alpha)=>{
        g.save();g.translate(x,y);g.rotate(angle);g.globalAlpha=alpha;
        g.font=font(size,style.k);g.lineWidth=Math.max(.7,size*.105);
        g.strokeStyle=rgba(style.halo,1.30);g.strokeText(c,0,0);
        g.fillStyle=rgba(style.ink);g.fillText(c,0,0);
        g.restore();
      };
      const reserved=occupied.slice();
      let selectedShown=false;
      const selectedId=scene.selected?.i;
      if(plan){
        for(const row of plan){
          const local=seen.get(row.slot),isSelected=row.k>=3&&selectedId===row.slot;
          if((row.k>=3&&(!local?.active&&!isSelected))||(isSelected&&scene.boundary))continue;
          const px=row.size*factor,op=core.visible(px,row.k)*core.weight(d,row.k);
          if(op<.012)continue;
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
          occupied.push(bounds);
          if(isSelected)selectedShown=true;
        }
      }
      if(!plan||(!selectedShown&&selectedId!=null&&!scene.boundary)){
        // file:// workers can be unavailable, and a focused edit can be
        // smaller than the official fade threshold. Leave plain readable ink,
        // never a tag/pin or an invented county. Real shape hit-testing stays.
        const groups=new Map();
        for(const it of visible){
          const c=it.cell,isSelected=c.i===selectedId;
          if((plan&&!isSelected)||(!it.active&&!isSelected)||(isSelected&&scene.boundary))continue;
          const group=level===0?c.realm:level===1?c.slice:c;
          if(level===0&&c.owner==='unowned')continue;
          if(!groups.has(group)||groups.get(group).area<it.area)groups.set(group,it);
        }
        for(const it of [...groups.values()].sort((a,b)=>b.area-a.area)){
          const c=it.cell,k=level===0?0:level===1?2:3;
          const title=level===0?core.realmTitle(c.realm.label):level===1?core.circuitTitle(c.r.circuitName||c.slice.label,c.realm.label):core.prefTitle({name:c.r.name||c.label,circuit:c.r.circuitName});
          if(!title)continue;
          const [x,y]=toScreen(it.center),chars=[...title],area=it.area*scale*scale;
          const size=Math.min(level===0?32:level===1?22:14,Math.sqrt(area)/Math.max(chars.length,2)*.68);
          if(size<9&&!plan)continue;
          const f=plan?Math.min(14,Math.max(10,size)):size;
          const half=chars.length*f*.5,box=[x-half,y-f*.58,x+half,y+f*.58];
          if(!onCanvas(box)||occupied.some(r=>rectHit(box,r)))continue;
          if(plan&&selectedShown)continue;
          occupied.push(box);
          chars.forEach((c,i)=>glyph(c,x+(i-(chars.length-1)/2)*f,y,0,core.KINDS[k],f,.88));
        }
      }
    }
    return {update,draw,dispose(){dead=true;cancel();plan=projection=current=previous=null;}};
  }
  TM.ScrollAtlasTitles=Object.freeze({create});
})(window);
