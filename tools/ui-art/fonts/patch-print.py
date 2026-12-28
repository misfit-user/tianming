"""刻本字（TM-Qiji，齐伋体）补字。原字体把几个字画成了别的字：写「制」印「製」、「岳」印「嶽」、「准」印「準」、「种」印「種」、
「累」印「纍」、「途」「涂」印「塗」、「宏」印「弘」、「朴」印「樸」，于是节制、岳飞、种师道、批准、仕途统统印错。
这里从同一套字的别的字上取下偏旁，拼出正字，压成一小份 woff2 直接写进样式 web/ui/kit/fonts-print.css：
与 fonts.css 同一字族、排在它后头，这几个字码就轮到它。

用法：python tools/ui-art/fonts/patch-print.py [--src 刻本字分片目录，缺省 web/ui/assets/fonts/TM-Qiji]
依赖：fonttools、brotli。
"""
import argparse
import base64
import glob
import io
import os

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
OUT = os.path.join(ROOT, 'web', 'ui', 'kit', 'fonts-print.css')

# 要补的字：[(取自哪个字, 哪几条轮廓, 摆进的方框：左 下 右 上)…]。轮廓里头的飞白、空洞随它一道取
RECIPE = {
    '制': [('猘', (1, 2, 3, 4, 6, 7), (128, -62, 770, 640))],
    '岳': [('兵', (0, 1, 2), (110, 226, 832, 690)), ('岔', (5,), (226, -92, 716, 214))],
    '种': [('種', (10,), (66, -30, 442, 622)), ('仲', (0, 1, 2), (446, -88, 808, 645))],
    '准': [('冲', (3, 9), (118, 104, 318, 570)), ('惟', (0, 1, 5), (356, -66, 822, 634))],
    '累': [('胃', (0, 1), (232, 392, 732, 706)), ('絮', (5, 7, 8, 11, 12), (158, -90, 796, 404))],
    '途': [('逐', (0, 2, 5), (150, -44, 846, 640)), ('徐', (0, 5, 9, 10), (344, 92, 806, 686))],
    '涂': [('沫', (6, 7, 8), (132, -30, 346, 616)), ('徐', (0, 5, 9, 10), (350, -84, 838, 656))],
    '宏': [('安', (0,), (170, 400, 780, 694)), ('右', (0, 3), (110, -84, 812, 470)), ('公', (10,), (384, -62, 790, 236))],
    '朴': [('杜', (0, 8, 10), (96, -60, 498, 610)), ('訃', (0,), (556, -67, 795, 628))],
}


def load(src):
    out = {}
    for f in sorted(glob.glob(os.path.join(src, '*.woff2'))):
        t = TTFont(f)
        gs, cm = t.getGlyphSet(), t.getBestCmap()
        for cp, g in cm.items():
            out[chr(cp)] = (gs, g)
    if not out:
        raise SystemExit('没找到字体分片：' + src)
    return out


def contours(font, ch):
    gs, name = font[ch]
    pen = DecomposingRecordingPen(gs)
    gs[name].draw(pen)
    out, cur = [], []
    for op in pen.value:
        cur.append(op)
        if op[0] in ('closePath', 'endPath'):
            out.append(cur)
            cur = []
    return out


def bounds(cs):
    pen = BoundsPen(None)
    for c in cs:
        for op, args in c:
            getattr(pen, op)(*args)
    return pen.bounds


def turn(c):   # 走向：外框与空洞相反
    pts = [p for _op, args in c for p in args if p]
    return sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(pts, pts[1:] + pts[:1])) > 0


def part(font, ch, picks):
    cs = contours(font, ch)
    out = [cs[i] for i in picks]
    for i in picks:
        a = bounds([cs[i]])
        for j, c in enumerate(cs):
            b = bounds([c])
            if j in picks or not b or turn(c) == turn(cs[i]):
                continue
            if b[0] >= a[0] and b[1] >= a[1] and b[2] <= a[2] and b[3] <= a[3] and c not in out:
                out.append(c)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--src', default=os.path.join(ROOT, 'web', 'ui', 'assets', 'fonts', 'TM-Qiji'))
    ap.add_argument('--out', default=OUT)
    args = ap.parse_args()
    font = load(args.src)
    glyphs = {'.notdef': TTGlyphPen(None).glyph()}
    for ch, parts in RECIPE.items():
        pen = TTGlyphPen(None)
        for src, picks, (x0, y0, x1, y1) in parts:
            cs = part(font, src, picks)
            a = bounds(cs)
            kx, ky = (x1 - x0) / (a[2] - a[0]), (y1 - y0) / (a[3] - a[1])
            to = TransformPen(pen, (kx, 0, 0, ky, x0 - a[0] * kx, y0 - a[1] * ky))
            for c in cs:
                for op, pts in c:
                    getattr(to, op)(*pts)
        glyphs['uni%04X' % ord(ch)] = pen.glyph()
    names = list(glyphs)
    fb = FontBuilder(1000, isTTF=True)   # 字身、升降与原字体一样，排在一起不错行
    fb.setupGlyphOrder(names)
    fb.setupCharacterMap({ord(ch): 'uni%04X' % ord(ch) for ch in RECIPE})
    fb.setupGlyf(glyphs)
    fb.setupHorizontalMetrics({n: (800, fb.font['glyf'][n].xMin if n != '.notdef' else 0) for n in names})
    fb.setupHorizontalHeader(ascent=778, descent=-286, lineGap=90)
    fb.setupOS2(sTypoAscender=800, sTypoDescender=-200, sTypoLineGap=90, usWinAscent=778, usWinDescent=286, fsSelection=0x80, version=4)
    fb.setupNameTable({'familyName': 'TM-Qiji', 'styleName': 'Regular', 'copyright': 'Copyright (c) 2020, Lingdong Huang. SIL Open Font License 1.1'})
    fb.setupPost(keepGlyphNames=False)
    fb.font['head'].created = fb.font['head'].modified = 3408739200   # 定在 2012 年元旦：同样的字，写出来一字不差
    fb.font.recalcTimestamp = False
    fb.font.flavor = 'woff2'
    buf = io.BytesIO()
    fb.save(buf)
    data = base64.b64encode(buf.getvalue()).decode()
    span = ', '.join('U+%04X' % cp for cp in sorted(ord(c) for c in RECIPE))
    css = ('/* 由 tools/ui-art/fonts/patch-print.py 生成，别手改。刻本字补字：' + ''.join(RECIPE) + '（原字体把它们印成别的字）。排在 fonts.css 之后。SIL OFL 1.1 */\n'
           "@font-face { font-family: 'TM-Qiji'; src: url('data:font/woff2;base64," + data + "') format('woff2'); font-display: block; unicode-range: " + span + '; }\n')
    with open(args.out, 'w', encoding='utf-8', newline='\n') as f:
        f.write(css)
    print('%d 字，%d 字节 → %s' % (len(RECIPE), len(css), os.path.relpath(args.out, ROOT)))


if __name__ == '__main__':
    main()
