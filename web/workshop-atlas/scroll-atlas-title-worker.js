/* Keep the title-only raster and the official shape solver away from the editor thread. */
'use strict';
importScripts('scroll-atlas-title-core.js?v=map-letters1','scroll-atlas-title-mask.js?v=map-letters1');
async function land(){
  const data=Uint8Array.from(atob(self.TMAtlasLetterMask),c=>c.charCodeAt(0));
  const stream=new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
self.onmessage=async({data})=>{
  try{
    const rows=data?.rows;
    if(!Array.isArray(rows)||rows.length>10000)throw Error('label input');
    const form=!!data.georeferenced;
    self.postMessage({labels:self.TMAtlasTitleCore.layout(rows,form?await land():null,form?'formal':'custom')});
  }catch(_){self.postMessage({error:true});}
  finally{self.close();}
};
