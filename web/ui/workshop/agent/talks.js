// 国师席 · 话头存取：席上这一段话——说过什么、等你取舍的折子、笺上没发的字——随手记进本机；关了程序、换了卷，再翻开还照原样摆着。
// 一样一页（怎么写成页见 model/talk.js，每页装什么见 desk.js）：说过的一轮一页 r0、r1……，国师记着的 mind，杂样 desk，图册 pics，
// 草稿 draft，附着的资料一份一页 f…，另有供检索的字 words。换过的页才重写。存取都不惊动模型，也不动稿子一个字。
import { available, newTalkId, keepTalk, talksOf, saidIn, readTalk, renameTalk, dropTalks } from '../../adapter/workshop-talks.js';
import { secrets } from '../../adapter/workshop-agent.js';
import { createShots, pack, unpack, scrub, shotsIn, gistOf } from '../model/talk.js';

const PAUSE = 700;   // 隔这么久记一回：接连的几样并作一回
const PAGES = ['mind', 'desk', 'pics', 'draft'];
const ALL = ['rows', 'files', ...PAGES];

// 正说着的一段话存到哪儿了：rev 库里那一份的号；aside 搁下了（另起了话头，下回翻开这一卷不摆它）；
// pages 各页眼下的字，uses 各页用着哪几张图，kept 库里已有的图；dead 不要了，别再往库里写
const fresh = (book) => ({ id: newTalkId(book), book, rev: 0, made: Date.now(), aside: false, pages: new Map(), uses: new Map(), kept: new Set(), shots: createShots(), gist: null, sig: '', dead: false });
const signature = ({ at: _at, rev: _rev, ...meta }) => JSON.stringify(meta);

// o：{ st, mind()、desk(left)、pics()、draft() 那几页眼下是什么（没有的，null）, files(left) → [[名, 一份]], worth(left) 有没有可记的,
//      standing() 停在哪一步, trouble(话) 存不下了, saved(摘要) 记下了一回 }。left：另起了话头，笺上没发的字随新话头走，不算这一段的
export function createTalks(o) {
  const { st } = o;
  const want = new Set();
  let timer = 0, line = Promise.resolve(), ill = false;

  // 写成一页，记下它用着的图。钥匙抹去；草稿是剧本的正文，照原样
  function write(talk, name, v) {
    const used = new Set(), text = pack(v, talk.shots, used);
    talk.uses.set(name, used);
    return name === 'draft' ? text : scrub(text, secrets());
  }
  const page = (talk, name) => { const v = o[name](talk.aside); return v ? write(talk, name, v) : null; };

  // 眼下的样子当场写成字：等着进库的工夫，席上又变了也不相干
  function collect(talk, kinds) {
    const pages = new Map(), gone = [];
    if (kinds.has('rows') || kinds.has('tail')) {
      for (let i = kinds.has('rows') ? 0 : Math.max(0, st.rows.length - 2); i < st.rows.length; i++) pages.set('r' + i, write(talk, 'r' + i, st.rows[i]));
      if (kinds.has('rows')) pages.set('words', write(talk, 'words', (talk.gist = gistOf(st.rows)).words));
    }
    for (const name of PAGES) {
      if (!kinds.has(name) || (name === 'draft' && st.owed && st.owed.draft)) continue;   // 草稿还没重做出来：库里那一页留着
      const text = page(talk, name);
      if (text) pages.set(name, text); else gone.push(name);
    }
    if (kinds.has('files')) {
      const files = new Map(o.files(talk.aside));
      for (const [name, x] of files) pages.set('f' + name, write(talk, 'f' + name, x));
      for (const name of talk.pages.keys()) if (name[0] === 'f' && !files.has(name.slice(1))) gone.push(name);
    }
    for (const name of gone) talk.uses.delete(name);
    const { turns, landed, said } = talk.gist;
    return { pages, gone, meta: Object.assign({ v: 1, id: talk.id, book: talk.book, title: scrub(st.title, secrets()), made: talk.made, aside: talk.aside, turns, landed, said }, o.standing(), { pics: [...new Set([...talk.uses.values()].flatMap((s) => [...s]))].sort() }) };
  }
  async function put(talk, { pages, gone, meta }) {
    if (talk.dead) return;
    const now = new Map(talk.pages), sig = signature(meta), shots = (list) => list.map((k) => [k, talk.shots.get(k)]).filter(([, src]) => src);
    for (const [name, text] of pages) now.set(name, text);
    for (const name of gone) now.delete(name);
    const parts = [...pages].filter(([name, text]) => talk.pages.get(name) !== text), dead = gone.filter((name) => talk.pages.has(name));
    if (!parts.length && !dead.length && sig === talk.sig) return;
    meta.at = Date.now();
    let rev = await keepTalk(meta, { parts, gone: dead, pics: shots(meta.pics.filter((k) => !talk.kept.has(k))) }, talk.rev);
    if (!rev) {   // 别的窗口接着这一段说过、或把它删了：这里的另立一段，两边各记各的
      meta.id = talk.id = newTalkId(talk.book);
      rev = await keepTalk(meta, { parts: [...now], gone: [], pics: shots(meta.pics) }, 0);
    }
    Object.assign(talk, { rev, sig: signature(meta), pages: now, kept: new Set(meta.pics) });
    o.saved(meta);
  }

  // 写库的事一件接一件。没写成的说一回就够；往后每回照旧再试
  const queue = (job, bad) => line = line.then(job).then(() => { ill = false; }, (err) => {
    console.warn('[workshop] ' + bad, err);
    if (!ill) o.trouble(bad + '：' + String((err && err.message) || err));
    ill = true;
  });
  // 记一回：有了改动，过一会儿记（kinds：改了哪几样，不说就都看一遍；tail：末了一问一答）；now 当场就记
  function soon(...kinds) {
    if (!available() || !st.doc || st.mute || st.waking) return;
    for (const k of kinds.length ? kinds : ALL) want.add(k);
    if (!timer) timer = setTimeout(now, PAUSE);
  }
  function calm() { clearTimeout(timer); timer = 0; }
  function now() {
    calm();
    if (!want.size || st.waking) return line;   // 正翻着的，等它摆好了再记
    const talk = st.talk || (o.worth() ? st.talk = fresh(st.book) : null), kinds = new Set(talk && !talk.gist ? ALL : want);
    want.clear();
    if (!talk) return line;
    if (!o.worth(talk.aside)) {   // 一句没说，笺上的字也抹了：不留空的
      st.talk = null;
      return line = line.then(() => talk.rev && !talk.dead && dropTalks(talk.book, [talk.id])).catch(() => {});
    }
    const job = collect(talk, kinds);
    return queue(() => put(talk, job), '这段话没存下来');
  }

  // 取一段 → { talk, meta, rows, 各页……, files 名 → 一份 }；没有了 → null
  async function read(id) {
    await line;
    const got = await readTalk(id);
    if (!got || got.meta.v !== 1) return null;
    const { meta, parts, pics } = got, shots = createShots(pics), open = (name) => (parts.has(name) ? unpack(parts.get(name), shots) : null), rows = [];
    while (parts.has('r' + rows.length)) rows.push(open('r' + rows.length));
    const talk = Object.assign(fresh(meta.book), { id, rev: meta.rev, made: meta.made, pages: parts, uses: new Map([...parts].map(([k, text]) => [k, shotsIn(text)])), kept: new Set(pics.keys()), shots, gist: gistOf(rows), sig: signature(meta) });
    return Object.assign({ talk, meta, rows, files: new Map([...parts.keys()].filter((k) => k[0] === 'f').map((k) => [k.slice(1), open(k)])) }, Object.fromEntries(PAGES.map((name) => [name, open(name)])));
  }

  return {
    soon, now, read,
    well: () => available() && !ill,   // 存得住
    // 旧话：这一卷说过的一段段，近的在前。words：各段说过什么
    async olds() { await now(); return available() ? (await talksOf(st.book)).filter((m) => m.turns).map((m) => Object.assign(m, { said: m.said || m.at })).sort((a, b) => b.said - a.said) : []; },
    words: async () => new Map([...await saidIn(st.book)].map(([id, text]) => [id, text && JSON.parse(text)])),
    rename(id, title) {
      if (st.talk && st.talk.id === id) { st.title = title; soon('desk'); return now(); }
      return queue(() => renameTalk(id, scrub(title, secrets())), '名没改上');
    },
    drop(id) {
      const book = st.book;
      if (st.talk && st.talk.id === id) st.talk = null;   // 往后写的，另是一段
      return queue(() => dropTalks(book, [id]), '没删掉');
    },
    // 放下这一段（换卷、另起话头）
    leave(aside = false) {
      if (!st.talk && available() && st.doc && !st.mute && !st.waking) st.talk = fresh(st.book);
      if (st.talk) st.talk.aside = aside;
      soon();
      const done = now();
      st.talk = null;
      return done;
    },
    // 这一卷不要了：手头的也别再往库里写（库里的随卷删，见 adapter/workshop.js）
    forget() {
      st.mute = true;
      calm();
      want.clear();
      if (st.talk) st.talk.dead = true;
      return line;
    },
    // 这一卷末了说的那一段；已搁下的（另起了话头，还没说什么）→ null
    async last(book) { await line; const m = available() && (await talksOf(book))[0]; return m && !m.aside ? read(m.id) : null; }
  };
}
