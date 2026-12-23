// 剧本工坊 · 草字：写在格子里、还没进稿子的几个字——笺上的话、检索的词、没写完的数、原文框里改着的。
// Ctrl+Z 撤什么：进了稿子的归稿子撤（model/doc.js）；没进的，哪一格写的归哪一格撤，撤完了再轮到稿子。
// 浏览器自己的撤字不分格子：在空笺上按一下，撤的是主案上先前写过的那一格，光标也跟着跳走。所以不用它，各格自己记。
const RUN = 1000;   // 同一样手脚隔不到这么久（毫秒），算一步
const MOST = 200;   // 一格至多记这么多步
const STEADY = /^(insertText|insertCompositionText|delete\w+)$/;   // 接连着做、并得成一步的；粘贴、换行一下一步

// 写字的格子（勾、标尺不算）
const isText = (t) => !!t && (t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && t.selectionStart != null));

// 替人写几个字：第 from 到第 to 个换成 text。与人打的走同一条路，也记一步，撤得回来
export function typeIn(f, text, from = 0, to = f.value.length) {
  f.dispatchEvent(new Event('beforeinput', { bubbles: true }));
  f.setRangeText(text, from, to, 'end');
  f.dispatchEvent(new Event('input', { bubbles: true }));
}

// rev()：稿子到第几版——一笔写下去版数变了，就是进了稿子
export function createScratch(rev) {
  const books = new WeakMap();   // 格子 → { past, next（一步步的样子 { v, a, b }）, now（记到的字）, how, at（上一下怎么写的、几时）, spelling（正拼着字） }
  const look = (f) => ({ v: f.value, a: f.selectionStart, b: f.selectionEnd });
  let was = null, seen = 0;   // 动笔前的样子，那时稿子到第几版

  const before = (e) => { was = isText(e.target) ? look(e.target) : null; seen = rev(); };
  const after = (e) => {
    const f = e.target, from = was;
    was = null;
    if (!from || f.value === from.v) return;
    if (rev() !== seen) { books.delete(f); return; }
    let b = books.get(f);
    if (!b || b.now !== from.v) books.set(f, b = { past: [], next: [] });   // 头一回写，或是字从外头换过：从这里记起
    const at = Date.now();
    if (!b.spelling && !(e.inputType === b.how && STEADY.test(b.how) && at - b.at < RUN)) b.past = b.past.slice(1 - MOST).concat(from);
    Object.assign(b, { next: [], now: f.value, how: e.inputType, at, spelling: !!e.isComposing });
  };
  const spelt = (e) => { const b = books.get(e.target); if (b) b.spelling = false; };
  window.addEventListener('beforeinput', before, true);
  window.addEventListener('input', after);   // 等那一格自己写完了再看
  window.addEventListener('compositionend', spelt, true);

  return {
    isText,
    // 这一格有草字可撤（again：重做）就动一步；没有 → false
    back(f, again = false) {
      const b = books.get(f), from = b && b.now === f.value ? b[again ? 'next' : 'past'] : [];
      if (!from.length) return false;
      const s = from.pop();
      b[again ? 'past' : 'next'].push(look(f));
      f.value = s.v;
      f.setSelectionRange(s.a, s.b);
      Object.assign(b, { now: f.value, how: '' });
      f.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    },
    dispose() {
      window.removeEventListener('beforeinput', before, true);
      window.removeEventListener('input', after);
      window.removeEventListener('compositionend', spelt, true);
    }
  };
}
