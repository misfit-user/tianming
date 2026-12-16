// 独立舆图：按稳定地块 ID 复核，仅编辑显示名和地形；不能把降维转换结果覆盖整个原卷。
(function (global) {
  'use strict';
  const doc = global.TM?.ScrollDocument, bridge = global.MapEditorBridge;
  const app = global.TM_SCENARIO_EDITOR_RESET_APP;
  if (!doc || !bridge || !app) return;
  function fieldOf(s) {
    return ['map','mapData'].find(k => Array.isArray(s[k]?.regions) && s[k].regions.length);
  }
  function shape(polygon) {
    if (!Array.isArray(polygon) || polygon.length < 3) return '';
    const points = [];
    for (const point of polygon) {
      const x = point?.[0] ?? point?.x, y = point?.[1] ?? point?.y;
      if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x)>1e7 || Math.abs(y)>1e7) return '';
      points.push(Math.round(x*100)/100 + ',' + Math.round(y*100)/100);
    }
    return 'M' + points.join(' ') + 'Z';
  }
  function outlines(r, d) {
    const ring = shape(d.polygon) || shape(r.polygon);
    if (!ring && Array.isArray(r.geometry?.coordinates)) {
      const {type,coordinates} = r.geometry;
      const polygons = type==='Polygon' ? [coordinates] : type==='MultiPolygon' ? coordinates : [];
      return polygons.flatMap(poly=>Array.isArray(poly) ? poly.map(shape) : []).join('');
    }
    if (!ring) return '';
    const rings = [ring];
    for (const source of [r.holes, r.extraPolygons]) {
      if (Array.isArray(source)) for (const ring of source) rings.push(shape(ring));
    }
    if (Array.isArray(r.extraPolygonHoles)) for (const group of r.extraPolygonHoles)
      if (Array.isArray(group)) for (const ring of group) rings.push(shape(ring));
    return rings.join('');
  }
  function stableRegionId(r) {
    if (r.id === 0 || r.id) return r.id;
    return r.mapRegionId;
  }
  function open() {
    const lease = doc.adapter.captureLease(), s = doc.adapter.getScenario(), field = fieldOf(s);
    if (!field) throw Error('当前案卷尚未绘图，请先到地图绑定中建立地图。');
    const map = s[field];
    if (map.regions.some(r => !r || typeof r !== 'object' || (r.neighbors && !Array.isArray(r.neighbors))))
      throw Error('本卷包含特殊地块格式，请到专业表单复核。');
    // 只投影地图，不把行政父级展平当成地图叶子。图形不反写，避免丢失飞地、内环和其他格式。
    const projected = bridge.convertScenarioToMapEditor({map});
    const size = [projected.bitmapWidth, projected.bitmapHeight].map(Number);
    if (size.some(n=>!Number.isFinite(n) || n<=0)) throw Error('地图尺寸无效。');
    const factions = new Map();
    for(const f of Array.isArray(s.factions)?s.factions:[]) {
      if (f?.id!=null && f.name) factions.set(f.id, factions.has(f.id)?'':f.name);
    }
    const rows = projected.divisions.map((d,i) => {
      const r = map.regions[i], color = r.factionColor || r.color;
      const id = stableRegionId(r), ownerId = r.currentOwnerKey || r.ownerKey || r.factionId || d.factionId || '';
      const owner = r.ownerName || r.factionName || (typeof r.owner==='string' ? r.owner:'') || factions.get(ownerId) || ownerId;
      const name = typeof r.name==='string' ? r.name : '';
      const terrain = typeof r.terrain==='string' ? r.terrain:'';
      return {id, name, terrain, owner, ownerId, needle:[name,id,owner,ownerId,terrain,r.adminBinding].join(' ').toLowerCase(),
        path:outlines(r,d), color:typeof color==='string' && /^#[a-f0-9]{6}$/i.test(color)?color:'#9e936c'};
    });
    return {lease, field, rows, viewBox:'0 0 ' + size.join(' ')};
  }
  function review(session, index, name, terrain) {
    doc.requireCurrent(session.lease);
    const row = session.rows[index], source = doc.adapter.getScenario()[session.field]?.regions?.[index];
    if (!row || !source || (row.id!==0 && !row.id) || row.id !== stableRegionId(source) || !['number','string'].includes(typeof row.id))
      throw Error('地块编号不确定，未写入。');
    if (!name.trim() || name.trim().length>100 || terrain.length>100) throw Error('地块名、地形各限 100 字，名称不能为空。');
    // 使用正式桥的回程，只提取本次获准的两个标量。保留原来空白的地形，不接受隐式默认值。
    const back = bridge.convertMapEditorToGame({divisions:[{id:row.id,name:name.trim(),terrain:terrain.trim(),polygon:[]}]},
      {splitExclaves:false}).regions[0];
    if (!back || String(row.id)!==back.id) throw Error('回传地块与原卷不一致。');
    const before = {}, values = {};
    for (const key of ['name','terrain']) {
      const typed = key==='name'?name:terrain;
      if (typed === (source[key]??'')) continue; // 只改另一项时，连旧名首尾空格也不规范化
      const proposed = key==='name'?back.name:terrain.trim()?back.terrain:'';
      if (proposed === (source[key]??'')) continue;
      if (!proposed || (source[key]!==undefined && typeof source[key]!=='string'))
        throw Error('不支持清空地形或改变字段类型。');
      before[key]=source[key]; values[key]=proposed;
    }
    if (!Object.keys(values).length) throw Error('原卷未变化。');
    return {lease:session.lease, id:row.id, before, values};
  }
  function commit(edit) {
    doc.requireCurrent(edit.lease);
    return app.applyMapPatch(null,{scrollEdit:edit});
  }
  // 仅改变当前 SVG 的观察框；缩放、定位、拖移都不写地块，列表仍是完整键盘入口。
  function viewport(svg,session,status,action='map') {
    const [, ,w,h] = session.viewBox.split(' ').map(Number);
    const clamp = (x,low,high) => Math.max(low,Math.min(high,x));
    let scale=1, cx=w/2, cy=h/2, drag=null, suppressed=false;
    function paint() {
      const x=w/(2*scale), y=h/(2*scale);
      cx=clamp(cx,x,w-x); cy=clamp(cy,y,h-y);
      svg.setAttribute('viewBox',[cx-x,cy-y,2*x,2*y].join(' '));
      svg.classList.toggle('zoomed',scale>1);
      status.textContent=Math.round(scale*100)+'%';
      status.parentNode?.querySelector('[data-act="'+action+'Plus"]')?.toggleAttribute('disabled',scale>=24);
      status.parentNode?.querySelector('[data-act="'+action+'Minus"]')?.toggleAttribute('disabled',scale<=1);
    }
    function center(node) {
      if (!node || typeof node.getBBox!=='function') return false;
      const box=node.getBBox();
      if (!(box.width>0 && box.height>0)) return false;
      cx=box.x+box.width/2; cy=box.y+box.height/2;
      const fit=Math.min(w/box.width,h/box.height);
      scale=clamp(fit>1.1?Math.max(1.1,fit*.65):1,1,24);
      paint();
      return true;
    }
    function zoom(factor) {
      scale=clamp(scale*factor,1,24); paint();
    }
    function reset() { scale=1;paint(); }
    // 放大围绕手指或鼠标，不在每一步重新猜测地块。双指松开后的合成 click 也不能误选。
    const touches=new Map();
    let pinch=null;
    const hint=svg.ownerDocument.createElement('span');
    hint.className='mapTag';hint.setAttribute('aria-hidden','true');hint.hidden=true;
    svg.parentNode.appendChild(hint);
    function describe(node) {
      if (drag?.pan || pinch) node=null;
      else if (!node) node=svg.querySelector('.marked');
      const value=node?.querySelector('title')?.textContent || '';
      hint.textContent=value;
      hint.hidden=!value;
    }
    function anchor(x,y) {
      const m=svg.getScreenCTM?.(),b=svg.getBoundingClientRect();
      if (!m?.a || !m.d || !b.width || !b.height) return null;
      const midX=b.left+b.width/2,midY=b.top+b.height/2;
      return {scale,midX,midY,x:cx+(x-midX)/m.a,y:cy+(y-midY)/m.d,a:m.a,d:m.d};
    }
    function zoomAt(origin,x,y,multiplier) {
      const next=clamp(origin.scale*multiplier,1,24);
      const ratio=origin.scale/next;
      cx=origin.x-(x-origin.midX)*ratio/origin.a;
      cy=origin.y-(y-origin.midY)*ratio/origin.d;
      scale=next;paint();
    }
    function distance() {
      const [a,b]=touches.values();
      return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,span:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
    }
    function down(e) {
      if (e.button!==0) return;
      if (e.isPrimary) suppressed=false;
      if (e.pointerType==='touch') {
        if (e.isPrimary) touches.clear();
        if (touches.size>=2) return;
        touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
        if (touches.size===2) {
          const {x,y,span}=distance(),origin=anchor(x,y);
          if (!origin) return;
          suppressed=true;drag=null;pinch={span,origin};
          svg.classList.add('panning');
          for(const id of touches.keys()) if(!svg.hasPointerCapture(id)) svg.setPointerCapture(id);
          describe();
          return;
        }
      }
      if (!e.isPrimary) return;
      const matrix=svg.getScreenCTM?.();
      if (!matrix || !matrix.a || !matrix.d) return;
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,cx,cy,a:matrix.a,d:matrix.d};
      if (action==='link' && e.pointerType==='touch') {
        drag.path=svg.getRootNode().elementFromPoint?.(e.clientX,e.clientY);
        drag.start=e.timeStamp;
      }
    }
    function move(e) {
      if (touches.has(e.pointerId)) {
        touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
        if (pinch && touches.size===2) {
          const {x,y,span}=distance();
          zoomAt(pinch.origin,x,y,span/pinch.span);
          return;
        }
      }
      if (!drag || drag.id!==e.pointerId) return;
      const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
      if (!drag.pan && Math.hypot(dx,dy)<5) return;
      if (!drag.pan) {
        drag.pan=true; suppressed=true;
        svg.setPointerCapture(e.pointerId);svg.classList.add('panning');
        describe();
      }
      cx=drag.cx-dx/drag.a;cy=drag.cy-dy/drag.d;paint();
    }
    function up(e) {
      if (e.type==='lostpointercapture' && e.target!==svg) return;
      // 捏合、拖移后，部分内核的下一次轻点只有 pointerup，没有 click。
      // 只为同一地块的单指短按转发一次待选；沿用既有弹窗、租约及确认，不直接写正文。
      const tapped=e.type==='pointerup' && e.pointerType==='touch' && e.isPrimary && e.button===0 &&
        drag?.id===e.pointerId && drag.path?.matches?.('path[data-act^="linkPoint:"]') && svg.contains(drag.path) && !drag.pan && !pinch && !suppressed &&
        e.timeStamp-drag.start<450 && Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<5 &&
        svg.getRootNode().elementFromPoint?.(e.clientX,e.clientY)===drag.path && drag.path;
      if (touches.delete(e.pointerId) && pinch) {
        pinch=null;
        if (touches.size===1) {
          const [[id,{x,y}]]=touches, matrix=svg.getScreenCTM?.();
          if (matrix?.a && matrix.d) drag={id,x,y,cx,cy,a:matrix.a,d:matrix.d,pan:true};
        }
      }
      if (drag?.id===e.pointerId) drag=null;
      if (!drag && !pinch) {
        svg.classList.remove('panning');
        describe();
      }
      if (tapped) {
        tapped.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,clientX:e.clientX,clientY:e.clientY}));
        suppressed=true; // 忽略这次触摸随后可能生成的原生 click；下一次主指按下会复位。
      }
    }
    svg.addEventListener('wheel',e=>{
      // 页面滚动和浏览器自身的辅助缩放优先。只有图已获焦或是独立图选才接收滚轮。
      if (e.ctrlKey || e.metaKey || e.altKey || !e.deltaY || drag || pinch ||
          (action==='map' && svg.getRootNode().activeElement!==svg)) return;
      const origin=anchor(e.clientX,e.clientY);
      if (!origin) return;
      const dy=clamp(e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?100:1),-160,160);
      e.preventDefault();
      zoomAt(origin,e.clientX,e.clientY,Math.exp(-dy/320));
    },{passive:false});
    svg.addEventListener('pointerdown',down);
    svg.addEventListener('pointermove',move);
    for(const name of ['pointerup','pointercancel','lostpointercapture']) svg.addEventListener(name,up);
    svg.addEventListener('pointerover',e=>{
      if (e.pointerType!=='touch') describe(e.target.closest('path'));
    });
    svg.addEventListener('pointerleave',e=>{
      if (drag&&!drag.pan && !svg.hasPointerCapture(e.pointerId)) up(e);
      describe();
    });
    svg.addEventListener('click',e=>{if(suppressed){e.stopPropagation();suppressed=false;}},true);
    svg.addEventListener('keydown',e=>{
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const key=e.key.toLowerCase();
      if (key==='+'||key==='=') zoom(1.5);
      else if (key==='-'||key==='_') zoom(1/1.5);
      else if (key==='home'||key==='0') reset();
      else if (key==='enter') center(svg.querySelector('.marked'));
      else if (['arrowleft','arrowright','arrowup','arrowdown'].includes(key)) {
        if (key==='arrowleft') cx-=w/(5*scale);
        if (key==='arrowright') cx+=w/(5*scale);
        if (key==='arrowup') cy-=h/(5*scale);
        if (key==='arrowdown') cy+=h/(5*scale);
        paint();
      } else return;
      e.preventDefault();
    });
    paint();
    return {center,zoom,reset,describe};
  }
  global.TM.ScrollMap = {fieldOf, open, review, commit, viewport};
})(window);
