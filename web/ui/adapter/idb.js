// 本机库的几样手脚：开库、等一个请求的回话、几张表写在一个事务里。工坊的卷宗（workshop.js）、国师的话头（workshop-talks.js）合用。
const w = window;

export function idb(name, version, upgrade) {
  return new Promise((resolve, reject) => {
    if (!w.indexedDB) { reject(new Error('本机库不可用')); return; }
    const req = w.indexedDB.open(name, version);
    req.onupgradeneeded = () => upgrade && upgrade(req.result);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('本机库打不开'));
    req.onblocked = () => reject(new Error('本机库被别的窗口占着'));
  });
}

export function reqValue(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('本机库写入失败'));
    tx.onabort = () => reject(tx.error || new Error('本机库写入中止'));
  });
}

// 要写的都在一个事务里做完：半路出了岔子、断了电，库里还是原来那样。open()：开库；fn(各张表) → 办成了交回什么
export async function writing(open, tables, fn) {
  const db = await open();
  try {
    const tx = db.transaction(tables, 'readwrite'), done = txDone(tx);
    done.catch(() => {});
    let out;
    try { out = await fn(...tables.map((t) => tx.objectStore(t))); }
    catch (err) { try { tx.abort(); } catch (_err) { /* 库自己已经作罢了 */ } throw err; }
    await done;
    return out;
  } finally { db.close(); }
}

// 编号以 head 打头、隔一个换行再接别的，这样的一段
export const under = (head) => w.IDBKeyRange.bound(head + '\n', head + '\n\uffff');
