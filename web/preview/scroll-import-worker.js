// 大卷的读取、严格 UTF-8 解码与 JSON 解析只在临时线程中进行。
// 仅接受本机文件。绝不执行剧本内容，也不在这里访问存档或发出请求。
'use strict';
self.onmessage=async ({data})=>{
  let reason='read';
  try {
    const {file}=data;
    if (!(file instanceof Blob) || file.size>96*1024*1024) throw Error();
    let bytes=await file.arrayBuffer();
    reason='encoding';
    let text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
    if (typeof bytes.transfer==='function') {try {bytes.transfer(0);}catch(_){}}
    bytes=null;
    reason='json';
    const book=JSON.parse(text);text=null;
    reason='transfer';
    self.postMessage({book});
  } catch (_) {
    self.postMessage({error:reason});
  } finally {
    self.close();
  }
};
