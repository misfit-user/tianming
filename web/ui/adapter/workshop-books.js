// 案头资料存在本机，自己一座库：一份一张目录卡（books：叫什么、多长、章目在哪……），正文另放（bodies：一律是 UTF-8 的一份文件，多大都躺在盘上，用到哪截读哪截）。
// 编号以所属的那一卷打头。附上的时候抄一份进来，原文件后来改了、挪了都不相干；卷删了，它的资料跟着删。怎么收、怎么摆见 workshop/agent/shelf.js。
import { idb, reqValue, writing, under } from './idb.js';

const TABLES = ['books', 'bodies'];
const open = () => idb('tm-guoshi-books', 1, (db) => { for (const t of TABLES) if (!db.objectStoreNames.contains(t)) db.createObjectStore(t, { keyPath: 'id' }); });
const idOf = (book, name) => book + '\n' + name;

export const available = () => !!window.indexedDB;

// 一卷的资料，各一张目录卡，先附的在前
export async function booksOf(book) {
  const db = await open();
  try { return (await reqValue(db.transaction('books', 'readonly').objectStore('books').getAll(under(book)))).sort((a, b) => a.at - b.at || a.n - b.n); }
  finally { db.close(); }
}

// 一份的正文 → Blob（还在盘上，没读进来）；没有了 → null
export async function bodyOf(book, name) {
  const db = await open();
  try { const r = await reqValue(db.transaction('bodies', 'readonly').objectStore('bodies').get(idOf(book, name))); return r ? r.body : null; }
  finally { db.close(); }
}

// 收下几份：[[目录卡, 正文]]，同名的换新
export const keepBooks = (book, list) => writing(open, TABLES, (cards, bodies) => {
  for (const [card, body] of list) { const id = idOf(book, card.name); cards.put(Object.assign({}, card, { id, book })); bodies.put({ id, body }); }
});

// 撤下几份（不说哪几份：这一卷的全撤）
export const dropBooks = (book, names = null) => writing(open, TABLES, (cards, bodies) => {
  for (const key of names ? names.map((n) => idOf(book, n)) : [under(book)]) { cards.delete(key); bodies.delete(key); }
});

// 卷已不在、资料又隔了一天的，清掉。books：眼下还在的几卷
export async function sweepBooks(books) {
  const db = await open(), gone = [];
  try {
    const cards = db.transaction('books', 'readonly').objectStore('books'), ids = await reqValue(cards.getAllKeys());
    for (const book of new Set(ids.map((id) => id.slice(0, id.indexOf('\n'))))) {
      if (!books.has(book) && (await reqValue(cards.getAll(under(book)))).every((c) => Date.now() - c.at > 864e5)) gone.push(book);
    }
  } finally { db.close(); }
  for (const book of gone) await dropBooks(book);
}
