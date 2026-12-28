// 繁简通认：拿简体去找繁体写的，找得着，倒过来也一样。各处的检索、工坊里比书名章名、国师翻资料都用这一份。
// 一对一的取自 OpenCC（vendor/opencc/s2t.js）；一简多繁的另一个、刻本里的异体，补在 MORE：每组头一个是简体。
import { CHARS, KEEP } from '../../vendor/opencc/s2t.js';

const MORE = '干乾榦 发髮 历曆厤 台檯 里裡 复複 钟鐘 系係繫 谷穀 志誌 制製 并併竝 布佈 周週 升昇陞 托託 为為 众眾 说説 卫衞 户戸 启啟 强彊 姜薑 仆僕 斗鬪鬭 面麵 冲沖 卷捲 朱硃 松鬆 向嚮曏 舍捨 赞讚 恤卹 克剋 才纔 回迴廻囘 着著 吴呉 清淸 青靑 真眞 教敎 即卽 既旣 产産 录録 阅閲 锐鋭 绝絶 缘縁 勋勛 镇鎭 颜顔 隶隷 剑劒 叙敍 墙墻 宁甯 岁歳 岩嵒 庙庿 庵菴 弦絃 携擕 敕勅勑 昆崑崐 杆桿 梁樑 棋碁棊 歌謌 浚濬 注註 溪谿 烟菸 炮砲礮 皋臯皐 线綫 绣綉 胡鬍 艳艷 苏甦 获穫 证証 谥謚 迹蹟 辞辤 郎郞 鉴鑒 闲閑 雁鴈 雕鵰彫 霸覇 饥饑 馆舘 鸡鷄 慎愼 绿緑 于扵 凌淩 汇彙滙 尽儘 当噹 暗闇 曲麯 欲慾 沈瀋 签簽 累纍 致緻 蒙濛矇懞 表錶 赃臟 脏臟 胄冑 须鬚 卜蔔 合閤 吊弔 哄鬨 困睏 念唸 愈癒瘉 戚慼 扣釦 折摺 搜蒐 札劄 核覈 沾霑 遍徧 仿倣 侄姪 偷媮 兔兎 冤寃 凄淒 剿勦 劫刼 匆怱 参叅 喧諠 图圗 垂埀 堤隄 寇冦 实寔 寨砦 岛嶋 崖厓 帆颿 廉亷 总縂 怪恠 愧媿 慨嘅 懒嬾 戮勠 抬擡 挽輓 捍扞 效効 救捄 昂昻 暖煖 朵朶 柏栢 查査 梅楳 榜牓 概槪 泛氾汎 法灋 淳湻 潜濳 澂澄 焰燄 熙煕 猿猨 珍珎 略畧 疏疎 眺覜 睹覩 碗盌 祀禩 稚穉 窑窰 窗窓牎 罪辠 羁覊 翻飜 耀燿 膳饍 蒂蔕 踊踴 辉煇 遁遯 野埜 钩鈎 阔濶 阴隂 颓頽 飘飃 骂駡 鹅鵞 仙僊 仇讎讐 农辳 厩廏 叹歎 奸姦 妇媍 娘孃 婿壻 学斈 宝寳 归皈 御禦 戏戯 插揷 旗旂 杂襍 杯盃 枪鎗 楫檝 欢懽 毁燬 污汙 溯泝 炉鑪 炼鍊 疆畺 盐塩 睿叡 砖甎 粗麤 绵緜 脉衇 衔啣 袜韈 褒襃 逃迯 锁鎻 饭飰';
const home = new Map(), kin = new Map();   // 繁体、异体 → 简体；简体 → 它的各种写法
const join = (plain, c) => { if (!home.has(c)) home.set(c, plain); if (!kin.has(plain)) kin.set(plain, [plain]); kin.get(plain).push(c); };
const pairs = [...CHARS];
for (let i = 0; i + 1 < pairs.length; i += 2) join(pairs[i], pairs[i + 1]);
for (const g of MORE.split(' ')) { const [plain, ...rest] = [...g]; for (const c of rest) join(plain, c); }
const both = new Set([...KEEP].concat(MORE.split(' ').map((g) => g[0])));   // 简体这么写、繁体书里也这么写的（后、里、云）：看不出繁简

export const isFan = (c) => home.has(c);
export const isJian = (c) => kin.has(c) && !both.has(c);
// 一个字的各种写法
export const kinds = (c) => kin.get(home.get(c) || c) || [c];
// 都写成简体，比名字用
export const plainly = (s) => { let out = ''; for (const c of s) out += home.get(c) || c; return out; };
// 寻字用：小写、写成简体，长短不变（寻着的字照位置点朱）。整卷的字一口气比，先扫一眼有没有要换的
const SWAP = new Uint16Array(65536);
for (const [c, plain] of home) if (c.length === 1 && plain.length === 1) SWAP[c.charCodeAt(0)] = plain.charCodeAt(0);
export function fold(text) {
  const s = text.toLowerCase();
  let out = '', from = 0;
  for (let i = 0; i < s.length; i++) { const to = SWAP[s.charCodeAt(i)]; if (to) { out += s.slice(from, i) + String.fromCharCode(to); from = i + 1; } }
  return from ? out + s.slice(from) : s;
}
// 检索：空格隔开的几个词都要有，先后不拘；什么也没写就都算。const hit = seeker(写的字); hit(这一条的几段字…)
export const wordsOf = (text) => fold(String(text || '').trim()).split(/\s+/).filter(Boolean);
export function seeker(text) {
  const words = wordsOf(text);
  if (!words.length) return () => true;
  return (...parts) => { const hay = fold(parts.filter(Boolean).join('\n')); return words.every((w) => hay.includes(w)); };
}
