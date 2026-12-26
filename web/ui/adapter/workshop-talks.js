// 国师的话头存在本机，自己一座库：一段话一份摘要（talks），正文分页（parts），图另放（pics：同一卷里同样的图只存一份）。
// 编号都以所属的那一卷打头，翻一卷的话头只读那一段。记什么、怎么分页见 workshop/agent/talks.js；这里只管一回写完，要么全成，要么原样。
import { idb, reqValue, writing, under } from './idb.js';

const w = window;
const TABLES = ['talks', 'parts', 'pics'];
const MOST = 120;   // 一卷至多留这么多段，再多就丢掉最早的
const open = () => idb('tm-guoshi-talks', 1, (db) => { for (const t of TABLES) if (!db.objectStoreNames.contains(t)) db.createObjectStore(t, { keyPath: 'id' }); });

export const available = () => !!w.indexedDB;
// 编号里打头的是起这段话的时候：按编号排，就是按先后排
export const newTalkId = (book) => book + '\n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// 记一回：换过的几页 [名, 字]、没了的几页、新添的图 [号, 图]，连同新的摘要。rev：上回记成时交回的号（头一回 0）。
// 库里的已不是那个号（别的窗口接着记过、或是删了）→ 一样也不写，回 0
export const keepTalk = (meta, { parts, gone, pics }, rev) => writing(open, TABLES, async (talks, pages, shots) => {
  const was = await reqValue(talks.get(meta.id));
  if ((was ? was.rev : 0) !== rev) return 0;
  for (const [name, text] of parts) pages.put({ id: meta.id + '\n' + name, text });
  for (const name of gone) pages.delete(meta.id + '\n' + name);
  for (const [hash, src] of pics) shots.put({ id: meta.book + '\n' + hash, src });
  talks.put(Object.assign({}, meta, { rev: rev + 1 }));
  if (!was) {
    const ids = await reqValue(talks.getAllKeys(under(meta.book)));
    if (ids.length > MOST) await toss(meta.book, ids.slice(0, ids.length - MOST), talks, pages, shots);
  }
  return rev + 1;
});

// 丢掉几段，连同别段用不着的图
async function toss(book, ids, talks, pages, shots) {
  for (const id of ids) { talks.delete(id); pages.delete(under(id)); }
  const used = new Set((await reqValue(talks.getAll(under(book)))).flatMap((m) => m.pics));
  for (const k of await reqValue(shots.getAllKeys(under(book)))) if (!used.has(k.slice(book.length + 1))) shots.delete(k);
}

// 一卷的话头，各一份摘要，近的在前
export async function talksOf(book) {
  const db = await open();
  try { return (await reqValue(db.transaction('talks', 'readonly').objectStore('talks').getAll(under(book)))).sort((a, b) => b.at - a.at); }
  finally { db.close(); }
}

// 一卷的各段说过的话（供检索的那一页）：编号 → 字
export async function saidIn(book) {
  const db = await open();
  try {
    const tx = db.transaction(['talks', 'parts'], 'readonly'), ids = await reqValue(tx.objectStore('talks').getAllKeys(under(book)));
    const pages = await Promise.all(ids.map((id) => reqValue(tx.objectStore('parts').get(id + '\nwords'))));
    return new Map(ids.map((id, i) => [id, pages[i] ? pages[i].text : '']));
  } finally { db.close(); }
}

// 另起个名。号不动：开着这一段的窗口接着记，不必分家
export const renameTalk = (id, title) => writing(open, ['talks'], async (talks) => {
  const was = await reqValue(talks.get(id));
  if (was) talks.put(Object.assign(was, { title }));
});

// 开卷页上用：各卷末了那一段的摘要，卷的编号 → 摘要（末了一段已搁下的不列）。books：眼下还在的几卷；卷已不在、又隔了一天的，顺手清掉
export async function lastTalks(books) {
  const db = await open();
  let all;
  try { all = await reqValue(db.transaction('talks', 'readonly').objectStore('talks').getAll()); }
  finally { db.close(); }
  const last = new Map();
  for (const m of all) if (!last.has(m.book) || last.get(m.book).at <= m.at) last.set(m.book, m);
  for (const [book, m] of last) {
    if (!books.has(book) && Date.now() - m.at > 864e5) await dropTalks(book);
    if (m.aside) last.delete(book);
  }
  return last;
}

// 取一段：{ meta, parts: 名 → 字, pics: 号 → 图 }；没有了 → null
export async function readTalk(id) {
  const db = await open();
  try {
    const tx = db.transaction(TABLES, 'readonly'), meta = await reqValue(tx.objectStore('talks').get(id));
    if (!meta) return null;
    const pages = await reqValue(tx.objectStore('parts').getAll(under(id))), shots = await Promise.all(meta.pics.map((p) => reqValue(tx.objectStore('pics').get(meta.book + '\n' + p))));
    return { meta, parts: new Map(pages.map((p) => [p.id.slice(id.length + 1), p.text])), pics: new Map(shots.filter(Boolean).map((s) => [s.id.slice(meta.book.length + 1), s.src])) };
  } finally { db.close(); }
}

// 丢掉一卷的几段（不说哪几段：全丢）
export const dropTalks = (book, ids = null) => writing(open, TABLES, async (talks, pages, shots) => {
  await toss(book, ids || await reqValue(talks.getAllKeys(under(book))), talks, pages, shots);
});
