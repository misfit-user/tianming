// 资料是拿什么编码写的：认出来，一律换成 UTF-8，往后翻检只认一种。网上抄来的史料、旧表格多是国标（GBK）或大五码，照 UTF-8 硬读就是一片乱码。
export const BLOCK = 1 << 20;   // 一回只读这么多字节
export const bytesOf = async (blob, from, to) => new Uint8Array(await blob.slice(from, to).arrayBuffer());

// 常见的字，繁简都有：换一种编码去读，读得通的，常见字就多
const COMMON = new Set('的一是不了人在有我他这个大来上国中到说们为子地出道也时年得就那要下以生会自着去之过家学可里后小心多天而能好都然没日于起还成事只作当想看文无开手用主行方又如前所本见经头面公同三已老从动两其此与由使民军王将士兵州县城官帝太皇臣朝明清宋唐江河山'
  + '東國個們為時這來說過學裡後還發當無開見經頭點問間會對長門馬車軍將縣與從兩實應曰者乃遂既於');

// 照这种编码读得通几成：常见字占汉字的份额，减去读坏了的（替代符、私用区）；latin 英文数目占几成
function fit(b, enc) {
  const text = new TextDecoder(enc).decode(b, { stream: true }), n = text.length || 1;   // 末了切断的半个字不算读坏
  let han = 0, known = 0, bad = 0, latin = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c >= 0x4E00 && c <= 0x9FFF) { han++; if (COMMON.has(text[i])) known++; }
    else if (c === 0xFFFD || (c >= 0xE000 && c <= 0xF8FF)) bad++;
    else if (c >= 32 && c < 127) latin++;
  }
  return { enc, bad: bad / n, latin: latin / n, score: (han ? known / han : 0) - bad * 20 / n };
}
const better = (list) => list.reduce((a, x) => (x.score > a.score ? x : a));

// 看开头一截字节 → 'utf-8'、'utf-16le'、'utf-16be'、'gb18030'、'big5'；不是文字 → null
export function sniff(b) {
  if (b[0] === 0xEF && b[1] === 0xBB && b[2] === 0xBF) return 'utf-8';
  if (b[0] === 0xFF && b[1] === 0xFE) return 'utf-16le';
  if (b[0] === 0xFE && b[1] === 0xFF) return 'utf-16be';
  if (b.includes(0)) {   // 夹着零的：两个字节一个字、又没写记号的，或者根本不是文字
    const two = b.subarray(0, b.length & ~1), le = fit(two, 'utf-16le'), be = fit(two, 'utf-16be'), best = le.latin > .5 ? le : be.latin > .5 ? be : better([le, be]);
    return best.score > .15 || best.latin > .5 ? best.enc : null;
  }
  let odds = 0;
  for (const c of b) if (c < 9 || (c > 13 && c < 32)) odds++;
  if (odds > b.length * .01) return null;
  const utf = fit(b, 'utf-8'), best = utf.bad ? better([utf, fit(b, 'gb18030'), fit(b, 'big5')]) : utf;
  return best.bad > .08 ? null : best.enc;
}

// 整份换成 UTF-8：读一截、换一截，不把整份摊在内存里。hear(换到几成)
export async function recode(blob, enc, hear = () => {}) {
  const dec = new TextDecoder(enc), parts = [];
  for (let at = 0; at < blob.size; at += BLOCK) {
    parts.push(new Blob([dec.decode(await bytesOf(blob, at, at + BLOCK), { stream: at + BLOCK < blob.size })]));
    hear(at / blob.size);
  }
  return new Blob(parts);
}
export const ENC_CN = { gb18030: '国标码', big5: '大五码', 'utf-16le': 'UTF-16', 'utf-16be': 'UTF-16' };
