'use strict';
// 旧的按文件小沙箱：装正式玩家选择器、双边账及视图；不启动 utils 里的本机设置恢复/计时轮询。
const fs = require('fs'), path = require('path'), vm = require('vm');
function install(c,observer) {
  if (!c.window) c.window=c;
  function load(file,start,end) {
    let source=fs.readFileSync(path.join(__dirname,'..',file),'utf8');
    if (start) {
      const i=source.indexOf(start), j=source.indexOf(end,i);
      if (i<0 || j<=i) throw Error('缺少 '+file+' 身份入口');
      source=source.slice(i,j);
    }
    if (c===globalThis) vm.runInThisContext(source,{filename:file});
    else vm.runInContext(source,c,{filename:file});
  }
  if (!c._tmPlayerFactionName) load('tm-utils.js','function _tmPlayerFaction(','function _tmCleanFactionName(');
  if (!c._relationEndpoint) load('tm-relations.js');
  if (!c.TM.Factions.relationTo) load('tm-faction-perspective.js');
  if (observer) {
    c.GM.facs.push({id:'fixture-observer',name:observer,isPlayer:true});
    c.TM.Factions.migratePerspective(c.GM,c.P);
  }
}
module.exports={install};
