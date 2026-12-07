// 复现一：撞名。过回合 AI 写外藩的人任官，走的是朝廷那条路（onAppointment），只在朝廷那棵树里按名模糊找位。
// 用法：在仓根跑 node docs/gefang-guan-20261207/repro-zhuangming.js
// 只读仓库文件，不改仓库。改完之后应当：情形一东江总兵仍是毛文龙、没人被罢；情形二孔有德落在后金自己的「汉军总兵」上。
const fs = require('fs'), path = require('path'), vm = require('vm');
const WEB = path.resolve(__dirname, '../../web');
const files = ['tm-office-system.js', 'tm-start-contracts.js', 'tm-start-world.js', 'tm-ai-change-pathutils.js', 'tm-ai-change-army.js',
  'tm-ai-change-narrative.js', 'generated/tm-ai-change-applier.bundle.js'];
function boot() {
  const events = [];
  const c = { console: { log() {}, warn() {}, error() {}, info() {} }, setTimeout, clearTimeout,
    localStorage: { getItem() { return null; }, setItem() {} }, P: { conf: {} },
    addEB(kind, text) { events.push(kind + '：' + text); }, _dbg() {}, getTSText: () => '', escHtml: String };
  c.window = c; c.globalThis = c; vm.createContext(c);
  files.forEach((f) => vm.runInContext(fs.readFileSync(path.join(WEB, f), 'utf8'), c, { filename: f }));
  c.events = events;
  return c;
}
function world() {
  return {
    turn: 5, chars: [
      { id: 'c-zyj', name: '朱由检', isPlayer: true, alive: true, officialTitle: '皇帝', faction: '明' },
      { id: 'c-mwl', name: '毛文龙', alive: true, officialTitle: '东江总兵', faction: '明' },
      { id: 'c-htj', name: '皇太极', alive: true, title: '大汗', faction: '后金' },
      { id: 'c-ksd', name: '孔有德', alive: true, faction: '后金' }
    ],
    facs: [{ name: '明', leader: '朱由检' },
      { name: '后金', leader: '皇太极', officeTree: [{ name: '汉军', positions: [{ name: '汉军总兵', holder: '', establishedCount: 1, actualHolders: [] }] }] }],
    officeTree: [{ name: '辽东', positions: [
      { name: '东江总兵', holder: '毛文龙', holderId: 'c-mwl', establishedCount: 1, actualHolders: [{ characterId: 'c-mwl', name: '毛文龙', generated: true }] }] }],
    guoku: { money: 0 }, evtLog: [], _chronicle: []
  };
}
function show(c, label, r) {
  const mw = c.GM.officeTree[0].positions[0], hj = c.GM.facs[1].officeTree[0].positions[0];
  console.log(label + ' → ' + JSON.stringify(r && { ok: r.ok, treeUpdated: r.treeUpdated, evicted: r.evicted }));
  console.log('  明 东江总兵 在任：' + ((mw.actualHolders || []).map((h) => h.name).filter(Boolean).join('、') || '（空）'));
  console.log('  后金 汉军总兵 在任：' + ((hj.actualHolders || []).map((h) => h.name).filter(Boolean).join('、') || '（空）'));
  console.log('  事件：' + c.events.join(' | '));
}
const c = boot();
c.GM = world();
show(c, '情形一 onAppointment(孔有德, 总兵)', c.onAppointment('孔有德', '总兵'));
c.events.length = 0;
c.GM = world();
show(c, '情形二 onAppointment(孔有德, 汉军总兵)', c.onAppointment('孔有德', '汉军总兵'));
