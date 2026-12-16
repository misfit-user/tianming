// 只读：回读本人已提交的项目根，使用同一存储所有者重算纯数据 SHA-256。
// 不读取游戏档案、不打开其他来源、不接收外部脚本路径、不在此工作线程写入。
'use strict';
importScripts('../tm-start-contracts.js?v=20260928-release1353','../tm-start-compiler.js?v=20260928-release1353',
  '../tm-project-assets.js?v=20261215-scrollcompact');
self.onmessage = async ({data}) => {
  try {
    const {id,revision,worldHash}=data;
    const archive=data.action==='archive';
    if (archive) {
      if (!/^project_[-A-Za-z0-9_:.]{1,152}$/.test(id) || id.includes('..')) throw Error('无法识别此案卷编号。');
    } else if (typeof id!=='string' || !Number.isSafeInteger(revision) || revision<1 || !/^[a-f0-9]{64}$/.test(worldHash)) throw Error('回执不完整');
    const packet=await self.TM.ProjectAssets.getProject(id,{verify:true,
      expected:archive ? undefined : {revision,worldHash},asVerifiedFile:true,archiveSummary:archive});
    if (!packet.file || !packet.shell) throw Error('回执检查未完成');
    self.postMessage(packet);
  } catch (error) {
    self.postMessage({error:String(error.message || '读取失败').slice(0,180),code:String(error.code || 'project-readback')});
  } finally { self.close(); }
};
