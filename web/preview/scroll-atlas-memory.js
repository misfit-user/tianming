/* 大图内存：仅复用逐数相同、完整冻结的几何轨道。
 * 不以 ID 相同代替几何相同；地图、地块、底稿、行政和其他自定义字段始终独立。
 * 共享轨道不可变，勘界通过 ScrollAtlasModel 换入新的轨道，绝不原地改点。 */
(function(g,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else(g.TM=g.TM||{}).ScrollAtlasMemory=api;
})(typeof self==='undefined'?this:self,function(){
  'use strict';
  const arr=Array.isArray,obj=v=>v&&typeof v==='object'&&!arr(v);
  const own=(v,k)=>v&&Object.prototype.hasOwnProperty.call(v,k);
  const outer=v=>v?.type==='MultiPolygon'?v.coordinates?.[0]?.[0]:v?.type==='Polygon'?v.coordinates?.[0]:null;
  const marks=new WeakSet();
  function dense(sc){
    if(!arr(sc?.map?.regions)||!arr(sc?.mapData?.regions))return false;
    let vertices=0;
    for(const r of sc.map.regions){
      vertices+=(r?.points?.length||outer(r?.geometry)?.length||0);
      if(vertices>20000)return true;
    }
    return false;
  }
  // All imported coordinates are plain JSON. Reject arrays containing metadata,
  // unknown objects, non-finite numbers, sparse slots or a different point order.
  function equal(a,b,level=0) {
    if(level>6)return false;
    if(typeof a==='number')return Number.isFinite(a)&&Object.is(a,b);
    if(arr(a)) {
      if(!arr(b)||a.length!==b.length||!a.length||Object.keys(a).length!==a.length||Object.keys(b).length!==b.length)return false;
      for(let i=0;i<a.length;i++)if(!equal(a[i],b[i],level+1))return false;
      return true;
    }
    if(!obj(a)||!obj(b)||!Number.isFinite(a.x)||!Number.isFinite(a.y)||!Object.is(a.x,b.x)||!Object.is(a.y,b.y))return false;
    const ak=Object.keys(a),bk=Object.keys(b);
    return ak.length===2&&bk.length===2&&ak[0]===bk[0]&&ak[1]===bk[1];
  }
  // 只有由本模块逐层校验、冻结的 JSON 轨道才可在底稿与编辑稿间复用。
  // IndexedDB 反序列化不会保留冻结标记，外部传来的浅冻结也不是深只读证明。
  const sealedRails=new WeakSet();
  function seal(v,level=0){
    if(level>6)return false;
    if(typeof v==='number')return Number.isFinite(v);
    if(arr(v)){
      if(!v.length||Object.keys(v).length!==v.length)return false;
      for(let i=0;i<v.length;i++){
        if(!own(v,i)||!seal(v[i],level+1))return false;
      }
    }else if(!obj(v)||!own(v,'x')||!own(v,'y')||!Number.isFinite(v.x)||!Number.isFinite(v.y)||Object.keys(v).length!==2)return false;
    Object.freeze(v);
    if(!level&&arr(v))sealedRails.add(v);
    return true;
  }
  function compact(sc,transfer=false){
    if(!dense(sc)||!transfer&&marks.has(sc))return sc;
    const main=sc.map,mirror=sc.mapData;
    if(main===mirror)return sc;
    const take=(ref,other,k)=>{
      if(!arr(ref)||!other||!own(other,k)||!arr(other[k]))return;
      if(ref!==other[k]&&!equal(ref,other[k]))return;
      if(!transfer&&!sealedRails.has(ref)&&!seal(ref))return;
      if(ref!==other[k])other[k]=ref;
    };
    if(typeof main.basemap==='string'&&main.basemap===mirror.basemap)mirror.basemap=main.basemap;
    const slots=new Map();
    for(const r of main.regions)if(r?.id)slots.set(r.id,slots.has(r.id)?null:r);
    for(const r of mirror.regions) {
      const ref=slots.get(r?.id);
      if(!ref||!r||ref===r)continue;
      take(ref.points,r,'points');
      if(typeof ref.path==='string'&&ref.path===r.path)r.path=ref.path;
      if(ref.geometry?.type&&ref.geometry.type===r.geometry?.type)take(ref.geometry.coordinates,r.geometry,'coordinates');
      const ring=outer(ref.geometry);
      if(ring&&arr(ref.points)&&equal(ring,ref.points)){
        take(ring,ref,'points');take(ring,r,'points');
      }
      // Some official counties represent the same rail as all three legacy
      // keys. Use the already certified points rail when the JSON values and
      // representation match exactly. Flat arrays, {x,y} records, differing
      // point orders and custom fields are deliberately not normalized.
      for(const key of ['polygon','coords']){
        take(ref.points,ref,key);
        take(ref[key],r,key);
      }
    }
    if(!transfer)marks.add(sc);
    return sc;
  }
  // A new original and a new active draft must not share a mutable object, even
  // indirectly. Only memoize entire coordinate rails, never a million vertices.
  function clone(sc,copy) {
    if(!dense(sc))return copy(sc);
    const cache=new WeakMap();
    function rail(input) {
      if(!arr(input)||!Object.isFrozen(input))return copy(input);
      if(sealedRails.has(input))return input;
      if(cache.has(input))return cache.get(input);
      const v=copy(input);seal(v);cache.set(input,v);return v;
    }
    function duplicate(obj,mode) {
      const next={};
      for(const [key,value] of Object.entries(obj)){
        let out;
        if(mode==='root'&&(key==='map'||key==='mapData')&&value&&typeof value==='object'&&!arr(value))out=duplicate(value,'map');
        else if(mode==='map'&&key==='regions'&&arr(value))out=value.map(row=>row&&typeof row==='object'&&!arr(row)?duplicate(row,'region'):copy(row));
        else if(mode==='region'&&['points','polygon','coords'].includes(key))out=rail(value);
        else if(mode==='region'&&key==='geometry'&&value&&typeof value==='object'&&!arr(value))out=duplicate(value,'shape');
        else if(mode==='shape'&&key==='coordinates')out=rail(value);
        else out=copy(value);
        if(key==='__proto__')Object.defineProperty(next,key,{value:out,enumerable:true,configurable:true,writable:true});
        else next[key]=out;
      }
      return next;
    }
    return compact(duplicate(sc,'root'));
  }
  return Object.freeze({compact,clone});
});
