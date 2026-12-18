'use strict';
// Original NewUI library and original human draft handler; no inference.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { functionSource } = require('./lib-perf-round1');
const scenario = JSON.parse(fs.readFileSync(path.join(__dirname, '../../scenarios/天启七年·九月（官方）.json')));
const book = scenario.culturalWorks.find(x => x.title === '《农政全书》');
assert(book?.author === '徐光启');
// Separately authored fictional rows with overlapping titles are legal in this collection.
const shorter = { id: 'short-title', title: '《农政》', author: '另录者', content: '另题旧册。', genre: 'wen' };
const homonym = { id: 'same-title', title: book.title, author: '同题作者', content: '另一册同题。', genre: 'wen' };
const modelAttempts = [];
const c = { GM: { turn: 1, culturalWorks: [book, shorter, homonym], playerInfo: { characterName: '朱由检' }, chars: [] },
  document: { getElementById: () => null, querySelector: () => null },
  console, toast(){}, addEventListener(){}, num: n => n, hant: s => s, bus: { emit(){} },
  callAI(){ modelAttempts.push('callAI'); throw Error('no inference'); } };
c.window = c;
vm.createContext(c);
const core = fs.readFileSync(path.join(__dirname, '../tm-player-core.js'), 'utf8');
function original(name) { return functionSource(core, name); }
const names = ['_recordPlayerActionSignal', '_workAction'];
if (!process.argv.includes('--reproduce')) names.push('_workActionProposal');
vm.runInContext(names.map(original).join('\n'), c);
function ui(file, names) {
  const src = fs.readFileSync(path.join(__dirname, '../ui', file + '.js'), 'utf8')
    .replace(/^import .*$/gm, '').replace(/^export /gm, '');
  return vm.runInContext('(()=>{' + src + '\nreturn {' + names + '};})()', c, { filename: file });
}
function h(tag, props, ...children) {
  if (!props || typeof props !== 'object' || props.tag || Array.isArray(props)) { children.unshift(props); props = {}; }
  return { tag, props, children: children.flat(Infinity).filter(x => x != null), style: {},
    classList: { add(){}, remove(){} }, addEventListener(){}, setAttribute(){}, querySelector(){return null;} };
}
Object.assign(c, { h, replaceChildren(n, ...items){ n.children = items.flat(Infinity).filter(x => x != null); } });
const O = ui('adapter/wenyuan', 'works,stats,act,known,CATS,RISK');
const { createWenyuan } = ui('screens/wenyuan', 'createWenyuan');
let opened;
const actual = createWenyuan({ root: { append(n){ opened = n; } }, game: { wenyuan: O, on(){} },
  profile: () => ({ tier: 'sovereign', ling: { suggest: '议事清册' }, wenyuan: { title: '文苑', acts: [['appreciate', '赐阅赏析'], ['echo', '命臣追和']] } }) });
const walk = n => n && typeof n === 'object' ? [n, ...(n.children || []).flatMap(walk)] : [];
const display = n => typeof n === 'string' ? n : (n?.children || []).map(display).join('');
const firstId = O.works()[0].id;
const review = () => walk(opened).find(n => n.tag === 'button.q-yapai' && display(n).startsWith('赐阅赏析'));
function show(id){ actual.show(id); assert.ok(review()); return review(); }
show(firstId).props.onclick();
assert.equal(c.GM._edictSuggestions.length, 1, 'original game records a proposal, not a literary result');
const flags = [show(firstId), show(shorter.id), show(homonym.id)].map(x => x.props.disabled);
if (process.argv.includes('--reproduce')) {
  assert.deepEqual(flags, [true, true, true]);
  console.log('REPRODUCED: one real proposal disables the original work, an overlapping title, and another author’s same-title work');
} else {
  assert.deepEqual(flags, [true, false, false]);
  show(homonym.id).props.onclick();
  assert.equal(c.GM._edictSuggestions.length, 2);
  assert.equal(show(homonym.id).props.disabled, true);
  show(homonym.id).props.onclick();
  assert.equal(c.GM._edictSuggestions.length, 2, 'same work/action is not re-drafted in the actual adapter');
  delete c.GM._edictSuggestions[0].workDraft;
  assert.equal(show(firstId).props.disabled, true, 'compatible older unique full draft text still reads back');
  const echo = id => {
    actual.show(id);
    return walk(opened).find(n => n.tag === 'button.q-yapai' && display(n).startsWith('命臣追和'));
  };
  echo(firstId).props.onclick();
  assert.equal(echo(firstId).props.disabled, true);
  assert.equal(echo(homonym.id).props.disabled, false, 'new exact source disambiguates equal echo text');
  const before = JSON.stringify(c.GM);
  c.GM = JSON.parse(before);
  assert.equal(echo(firstId).props.disabled, true);
  assert.equal(echo(homonym.id).props.disabled, false);
  const oldEcho = c.GM._edictSuggestions.at(-1);
  delete oldEcho.workDraft;
  assert.equal(echo(firstId).props.disabled, false, 'title-only old echo cannot choose a work');
  assert.equal(echo(homonym.id).props.disabled, false);
  oldEcho.workDraft = { kind: 'echo', id: homonym.id, author: '错署名', title: book.title };
  assert.equal(echo(homonym.id).props.disabled, false, 'a mismatched tag may not rebind by title');
  c.GM.culturalWorks.push({...homonym,title:'原册号重复'});
  assert.equal(O.act(homonym.id,'circulate'),false,'ambiguous source IDs must not pick an arbitrary book');
  c.GM.culturalWorks.pop();
  assert.equal(c.GM.culturalWorks.length, 3);
  assert.equal(JSON.stringify(c.GM.culturalWorks), JSON.stringify([book, shorter, homonym]), 'drafts do not edit or approve the works');

  assert.deepEqual(modelAttempts, []);
  console.log('PASS NewUI literary proposals keep distinct source works separate');
}
