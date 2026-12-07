// 复现二：死人占位。旧式开局里外藩的官死了，死亡落账只清朝廷那棵树（GM.officeTree），外藩自己那棵树上还挂着他。
// 用法：在仓根跑 node docs/gefang-guan-20261207/repro-sirenzhanwei.js
// 只读仓库文件，不改仓库。改完之后应当：读模型里皇太极不再在任，后金汗位空出。
const fs = require('fs'), path = require('path'), vm = require('vm');
const WEB = path.resolve(__dirname, '../../web');
const files = ['tm-office-system.js', 'tm-start-contracts.js', 'tm-start-world.js', 'tm-ai-change-pathutils.js', 'tm-ai-change-army.js',
  'tm-ai-change-narrative.js', 'generated/tm-ai-change-applier.bundle.js', 'tm-dynamic-systems.js', 'tm-ai-apply-deaths.js', 'tm-office-holder-state.js'];
function world() {
  return {
    turn: 5, chars: [
      { id: 'c-zyj', name: '朱由检', isPlayer: true, alive: true, officialTitle: '皇帝', faction: '明' },
      { id: 'c-mwl', name: '毛文龙', alive: true, officialTitle: '东江总兵', faction: '明' },
      { id: 'c-htj', name: '皇太极', alive: true, officialTitle: '后金汗', faction: '后金' }
    ],
    facs: [{ id: 'f-ming', name: '明', leader: '朱由检' },
      { id: 'f-hj', name: '后金', leader: '皇太极', officeTree: [{ name: '汗廷', positions: [{ id: 'p-hjh', name: '后金汗', holder: '皇太极', holderId: 'c-htj', establishedCount: 1, actualHolders: [{ characterId: 'c-htj', name: '皇太极', generated: true }] }] }] }],
    officeTree: [{ name: '辽东', positions: [
      { name: '东江总兵', holder: '毛文龙', holderId: 'c-mwl', establishedCount: 1, actualHolders: [{ characterId: 'c-mwl', name: '毛文龙', generated: true }] }] }],
    guoku: { money: 0 }, evtLog: [], _chronicle: [], currentIssues: [], armies: [], activeWars: []
  };
}
const c = { console: { log() {}, warn() {}, error() {}, info() {} }, setTimeout, clearTimeout,
  localStorage: { getItem() { return null; }, setItem() {} }, P: { conf: {}, playerInfo: { characterName: '朱由检', factionName: '明' } },
  addEB() {}, _dbg() {}, getTSText: () => '', escHtml: String };
c.window = c; c.globalThis = c; c.GM = world(); vm.createContext(c);
files.forEach((f) => vm.runInContext(fs.readFileSync(path.join(WEB, f), 'utf8'), c, { filename: f }));
vm.runInContext('function _fuzzyFindChar(n){return (GM.chars||[]).find(function(c){return c.name===n;})||null;} function findCharByName(n){return _fuzzyFindChar(n);}', c);
const hs = c.TM.OfficeHolderState;
const seats = (who) => hs.positions(c.GM, {}).filter((r) => hs.read(c.GM, r.pos).characters.some((h) => h.char && h.char.name === who)).map((r) => r.organizationId + ':' + r.pos.name);
console.log('死前 毛文龙在任：' + (seats('毛文龙').join('、') || '无') + '｜皇太极在任：' + (seats('皇太极').join('、') || '无'));
c.applyCharacterDeaths({ character_deaths: [{ name: '毛文龙', reason: '病故' }, { name: '皇太极', reason: '病故' }] });
console.log('死了的：' + c.GM.chars.filter((ch) => ch.alive === false).map((ch) => ch.name).join('、'));
console.log('死后 毛文龙在任：' + (seats('毛文龙').join('、') || '无') + '｜皇太极在任：' + (seats('皇太极').join('、') || '无'));
