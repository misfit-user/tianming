// 剧本工坊 · 开局契约与开局仪典的桥。总览（ui/workshop/views/glance.js）只经这里碰内核：
// - 开局契约 TM.StartContracts（tm-start-contracts.js：只读源数据，不读写 GM/P）认主角、算是不是一方之主；
//   游戏页里内核早已装上，开发页按需装这一支脚本。
// - 开局仪典的数据 _tmOpeningCeremonyData（内核在时）给「试读」：与开新局时演的同一份。
const w = window;
const WEB = new URL('../../', import.meta.url);
const C = () => w.TM && w.TM.StartContracts;

function inject(file) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = new URL(file, WEB).href;
    s.async = false;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('开局契约的脚本没载入：' + file));
    document.head.append(s);
  });
}

let ready = null;
export function ensure() {
  if (C()) return Promise.resolve(true);
  if (!ready) {
    ready = inject('tm-start-contracts.js')
      .then(() => { if (!C()) throw new Error('开局契约没载入'); return true; })
      .catch((err) => { ready = null; throw err; });
  }
  return ready;
}
export const loaded = () => !!C();
// 原生开局（nativeStart）照原生契约核；旧式单主角入口照 inspectLegacy（inspect 自会分流）
export const inspect = (sc) => C().inspect(sc);
export const isAlive = (c) => C().isAlive(c);

// 立像：剧本里写的相对路径（assets/…、scenarios/…）按网站根认——开发页在 ui/dev/ 下，照页面认会落空
export function portrait(src) {
  const s = typeof src === 'string' ? src.trim() : '';
  if (!s) return '';
  if (/^(?:https?:|blob:|data:image\/)/i.test(s)) return s;
  if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return '';
  try { return new URL(s.replace(/^\.\//, ''), WEB).href; } catch (_err) { return ''; }
}

// 开局仪典要演的：卷名、时代、开场白、主角（名、头衔、立绘、小传）、开局戏眼。
// 内核在时照内核取；开发页没有内核，只有卷名、开场白与玩家档案里的主角名（full: false，试读处注明从简）
export function opening(sc) {
  if (typeof w._tmOpeningCeremonyData === 'function') {
    try { return Object.assign({ full: true }, w._tmOpeningCeremonyData(sc)); }
    catch (err) { console.warn('[workshop] 开局仪典的数据取不出', err); }
  }
  const pi = (sc && sc.playerInfo) || {};
  const name = String(pi.characterName || '');
  return { full: false, name: String((sc && sc.name) || ''), era: String((sc && sc.era) || ''), opening: String((sc && sc.opening) || ''),
    player: { name, clean: name, title: '', portrait: '', bio: '' }, eyes: [] };
}
