/* Keep the title-only raster and the official shape solver away from the editor thread. */
'use strict';
importScripts('scroll-atlas-title-core.js?v=map-letters2','scroll-atlas-title-mask.js?v=map-letters1');
async function land(){
  const data=Uint8Array.from(atob(self.TMAtlasLetterMask),c=>c.charCodeAt(0));
  const stream=new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
/* Outlines arrive as flat integer strips (x*100, y*100): cheap to hand over, unpacked here. */
const open=strip=>{const ring=[];for(let i=0;i<strip.length;i+=2)ring.push([strip[i]/100,strip[i+1]/100]);return ring;};
self.onmessage=async({data})=>{
  try{
    let rows=data?.rows;
    if(!Array.isArray(rows)||rows.length>10000)throw Error('label input');
    rows=rows.map(r=>({...r,poly:open(r.poly),center:open(r.center)[0],...(r.rings?{rings:r.rings.map(open)}:{})}));
    const form=!!data.georeferenced;
    self.postMessage({labels:self.TMAtlasTitleCore.layout(rows,form?await land():null,form?'formal':'custom')});
  }catch(_){self.postMessage({error:true});}
  finally{self.close();}
};
