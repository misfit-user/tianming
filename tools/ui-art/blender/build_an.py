"""启幕与选卷底下那张画案：正俯着看的一幅，朝日自左上的窗格斜进来。Cycles 渲成两张图，直接进 git：
  an.webp        案子：花梨心板、大边嵌银丝，左下端砚与墨，右下笔山搁两支笔，两头还有水盂、印泥，几瓣落梅
  an-guang.webp  光：只有窗格与竹影的浓淡，半透明，界面里盖在案、卷、纸的最上头

用法：blender -b --factory-startup -P build_an.py -- [输出目录] [高=1440] [采样=88] [只=案|光]
  · 米制，案面 z=0，x 往右、y 往画的上边。画幅二十一比九，窗再窄都按高铺满、只裁两头；
    中间十六比九那一框里，上一成、下一成六不被卷子盖住，器物都搁在这两条里
  · 没有外来贴图：木纹照锯开的料现算（年轮、节疤、棕眼），石、瓷、竹、笔毫都是材质节点
  · 1440 高、88 次采样，四核约七八分钟
"""
import math
import os
import sys
import tempfile

import bpy
import bmesh
import numpy as np
from mathutils import Euler, Matrix, Vector

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OPT = dict(a.split('=', 1) for a in ARGS if '=' in a)
OUT_DIR = next((a for a in ARGS if '=' not in a), os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'web', 'ui', 'img')))
TALL, SAMPLES, ONLY = int(OPT.get('高', 1440)), int(OPT.get('采样', 88)), OPT.get('只', '')

VIEW_H = 0.815                       # 画面上下收进多少米
ASPECT = 21 / 9
VIEW_W = VIEW_H * ASPECT
DEEP, RAIL = 0.818, 0.066            # 案深、大边宽
CORE = DEEP - 2 * RAIL
WIN_Y = 1.6                          # 窗离案心多远
WIN = (-2.75, -0.55, 0.45, 2.3)      # 窗口：左、右、下、上
SUN = Vector((0.55, -0.75, -0.55)).normalized()

scene = None


# ---------------- 搭架子的几样 ----------------
def link(ob):
    scene.collection.objects.link(ob)
    return ob


def mesh(name, verts, faces, mat=None, smooth=False):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    me.update()
    if smooth:
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    if mat:
        me.materials.append(mat)
    return link(bpy.data.objects.new(name, me))


def box(name, x0, x1, y0, y1, z0, z1, mat=None, bevel=0.0, seg=4):
    v = [(x, y, z) for z in (z0, z1) for y in (y0, y1) for x in (x0, x1)]
    ob = mesh(name, v, [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)], mat, bevel > 0)
    if bevel:
        m = ob.modifiers.new('b', 'BEVEL')
        m.width, m.segments, m.limit_method = bevel, seg, 'NONE'
    return ob


def place(ob, x, y, rot=0.0):
    ob.location, ob.rotation_euler = (x, y, 0), (0, 0, rot)
    return ob


def lathe(name, prof, mat, seg=96):
    """旋转成形，prof 自下而上 [(半径, 高)…]"""
    v = [(max(r, 1e-5) * math.cos(math.tau * i / seg), max(r, 1e-5) * math.sin(math.tau * i / seg), z) for r, z in prof for i in range(seg)]
    f = [(j * seg + i, j * seg + (i + 1) % seg, (j + 1) * seg + (i + 1) % seg, (j + 1) * seg + i) for j in range(len(prof) - 1) for i in range(seg)]
    return mesh(name, v, f, mat, True)


def rounded(pts, n=5):
    """折线磨圆（Catmull-Rom）"""
    p, out = [Vector((*q, 0)) for q in pts], []
    for i in range(len(p) - 1):
        a, b, c, d = p[max(0, i - 1)], p[i], p[i + 1], p[min(len(p) - 1, i + 2)]
        for j in range(n):
            t = j / n
            q = 0.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)
            out.append((max(0, q.x), q.y))
    return out + [tuple(p[-1].xy)]


def relief(name, w, d, fn, mat, nx=220, ny=160):
    """高低面：fn(x, y) → 高"""
    x, y = np.meshgrid(np.linspace(-w / 2, w / 2, nx), np.linspace(-d / 2, d / 2, ny))
    i = np.arange(nx * ny).reshape(ny, nx)
    return mesh(name, np.stack([x, y, fn(x, y)], -1).reshape(-1, 3).tolist(),
                np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4).tolist(), mat, True)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def round_rect(x, y, w, d, r):
    """圆角方的有符号距离，里头为负"""
    qx, qy = np.abs(x) - w / 2 + r, np.abs(y) - d / 2 + r
    return np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r


# ---------------- 料 ----------------
def stuff(name, color, rough=0.5, metal=0.0, coat=0.0, coat_rough=0.1, sub=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    for k, v in (('Base Color', (*color, 1)), ('Roughness', rough), ('Metallic', metal), ('Coat Weight', coat), ('Coat Roughness', coat_rough)):
        b.inputs[k].default_value = v
    if sub:
        b.inputs['Subsurface Weight'].default_value, b.inputs['Subsurface Radius'].default_value, b.inputs['Subsurface Scale'].default_value = sub[0], sub[1:], 1.0
    return m, b


def ramp(m, stops):
    r = m.node_tree.nodes.new('ShaderNodeValToRGB')
    for e, (at, c) in zip(r.color_ramp.elements, stops):
        e.position, e.color = at, (*c, 1)
    return r


def noise(m, scale, detail, stretch=None, distort=0.0):
    n, l = m.node_tree.nodes, m.node_tree.links
    co, t = n.new('ShaderNodeTexCoord'), n.new('ShaderNodeTexNoise')
    t.inputs['Scale'].default_value, t.inputs['Detail'].default_value, t.inputs['Distortion'].default_value = scale, detail, distort
    out = co.outputs['Object']
    if stretch:
        mp = n.new('ShaderNodeMapping')
        mp.inputs['Scale'].default_value = stretch
        l.new(out, mp.inputs['Vector'])
        out = mp.outputs['Vector']
    l.new(out, t.inputs['Vector'])
    return t


def bump(m, b, src, strength, dist):
    p = m.node_tree.nodes.new('ShaderNodeBump')
    p.inputs['Strength'].default_value, p.inputs['Distance'].default_value = strength, dist
    m.node_tree.links.new(src, p.inputs['Height'])
    m.node_tree.links.new(p.outputs['Normal'], b.inputs['Normal'])


def mottled(name, c1, c2, scale, rough, lo=0.35, hi=0.65, **kw):
    """两色相混的料：石、瓷、竹"""
    m, b = stuff(name, c1, rough, **kw)
    r = ramp(m, ((lo, c1), (hi, c2)))
    m.node_tree.links.new(noise(m, scale, 8).outputs['Fac'], r.inputs['Fac'])
    m.node_tree.links.new(r.outputs['Color'], b.inputs['Base Color'])
    return m, b


# ---------------- 木头：照锯开的料算 ----------------
WOOD = ((0.0, (0.010, 0.0032, 0.0026)), (0.22, (0.034, 0.0105, 0.0070)), (0.45, (0.082, 0.0270, 0.0150)), (0.68, (0.150, 0.0560, 0.0290)), (1.0, (0.255, 0.1130, 0.0560)))


def grain(rng, shape, sx, sy):
    """一片拉长的噪声（频域里糊开），均值 0、方差 1"""
    fx, fy = np.fft.rfftfreq(shape[1]), np.fft.fftfreq(shape[0])[:, None]
    n = np.fft.irfft2(np.fft.rfft2(rng.standard_normal(shape).astype(np.float32)) * np.exp(-2 * np.pi ** 2 * ((sx * fx) ** 2 + (sy * fy) ** 2)), s=shape)
    return (n - n.mean()) / n.std()


def board(rng, w, h, px, pith, depth, tilt, knots=()):
    """一块板的 底色、糙、高。px 每米像素；pith 树心线在板上的高低，depth 板面离树心多深，tilt 斜切多少；knots [(x, y, 大小, 力度)] 节疤"""
    shape = H, W = int(h * px), int(w * px)
    x, y = (np.arange(W) / px - w / 2)[None, :], (np.arange(H) / px - h / 2)[:, None]
    slow, mid = grain(rng, shape, 0.34 * px, 0.05 * px), grain(rng, shape, 0.09 * px, 0.012 * px)       # 树干一路的扭摆
    r = np.sqrt((y - pith + 0.016 * slow + 0.0022 * mid) ** 2 + (depth + tilt * x + 0.012 * grain(rng, shape, 0.5 * px, 0.2 * px)) ** 2)
    for kx, ky, s, f in knots:
        r = r + f * np.exp(-(((x - kx) / (s * 2.1)) ** 2 + ((y - ky + 0.004 * mid) / s) ** 2) * 1.6)
    k = r * 150 + 1.5 * np.sin(r * 61 + 1.3) + 0.9 * np.sin(r * 143) + 0.10 * mid                        # 年轮疏密不匀
    f = k - np.floor(k)
    late = smooth(0.30, 0.93, f) * (1 - smooth(0.93, 1.0, f))                                             # 晚材一道深线：慢慢深下去，陡然收住
    fibre, fine = grain(rng, shape, 0.030 * px, 0.35), grain(rng, shape, 0.010 * px, 0.28)
    pore = smooth(1.55, 2.7, grain(rng, shape, 0.0042 * px, 0.30)) * (0.45 + 0.55 * late)                 # 棕眼：顺纹的短细沟
    t = np.clip(0.56 - 0.23 * late - 0.05 * np.sin(r * 47 + 0.7) + 0.050 * fibre + 0.032 * fine + 0.050 * grain(rng, shape, 0.16 * px, 0.045 * px), 0, 1)
    col = np.stack([np.interp(t, [s[0] for s in WOOD], [s[1][c] for s in WOOD]) for c in range(3)], -1) * (1 - 0.72 * pore[..., None])
    return col, np.clip(0.40 + 0.10 * late + 0.22 * pore + 0.02 * fibre, 0.1, 1), np.clip(0.6 + 0.03 * fibre - 0.10 * late - 0.55 * pore, 0, 1)


def wooden(name, maps, w, h, cy, tint=1.0):
    """木料：三张图按物体的 x、y 铺，cy 是这块板的中线"""
    m, b = stuff(name, (0, 0, 0), coat=0.35, coat_rough=0.22)
    n, l = m.node_tree.nodes, m.node_tree.links
    co, mp = n.new('ShaderNodeTexCoord'), n.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value, mp.inputs['Location'].default_value = (1 / w, 1 / h, 1), (0.5, 0.5 - cy / h, 0)
    l.new(co.outputs['Object'], mp.inputs['Vector'])
    out = []
    for i, a in enumerate(maps):
        im = bpy.data.images.new(f'{name}{i}', a.shape[1], a.shape[0], float_buffer=True, is_data=i > 0)
        if i == 0:
            im.colorspace_settings.name = 'Linear Rec.709'
        px = np.ones((*a.shape[:2], 4), np.float32)
        px[..., :3] = a if a.ndim == 3 else a[..., None]
        im.pixels.foreach_set(px.ravel())
        im.pack()
        t = n.new('ShaderNodeTexImage')
        t.image, t.interpolation = im, 'Cubic'
        l.new(mp.outputs['Vector'], t.inputs['Vector'])
        out.append(t.outputs['Color'])
    mul = n.new('ShaderNodeMix')
    mul.data_type, mul.blend_type = 'RGBA', 'MULTIPLY'
    mul.inputs['Factor'].default_value, mul.inputs['B'].default_value = 1, (tint, tint, tint, 1)
    l.new(out[0], mul.inputs['A'])
    l.new(mul.outputs['Result'], b.inputs['Base Color'])
    l.new(out[1], b.inputs['Roughness'])
    bump(m, b, out[2], 0.55, 0.0005)
    return m


def desk():
    rng, w, px, gap = np.random.default_rng(11), VIEW_W + 0.12, min(2400, TALL / VIEW_H * 1.35), 0.0007
    core = wooden('xinban', board(rng, w, CORE, px, 0.075, 0.048, 0.040, [(-0.52, 0.235, 0.026, 0.03), (0.33, 0.22, 0.02, -0.026), (0.60, -0.235, 0.024, 0.03), (-0.20, -0.255, 0.018, -0.024)]), w, CORE, 0)
    far = wooden('dabian1', board(rng, w, RAIL, px, 0.16, 0.07, 0.02), w, RAIL, DEEP / 2 - RAIL / 2, 0.82)
    near = wooden('dabian2', board(rng, w, RAIL, px, -0.13, 0.06, 0.025), w, RAIL, -DEEP / 2 + RAIL / 2, 0.82)
    silver, _ = stuff('yinsi', (0.62, 0.50, 0.33), 0.34, 1.0)
    box('xinban', -w / 2, w / 2, -CORE / 2 + gap, CORE / 2 - gap, -0.03, 0, core, 0.0009, 3)
    for s, m in ((1, far), (-1, near)):
        y0, y1 = sorted((s * (CORE / 2 + gap), s * DEEP / 2))
        rail = box('dabian', -w / 2, w / 2, y0, y1, -0.045, 0.0, m)
        bm = bmesh.new()                                                                                   # 外沿一道圆，里沿只倒一丝棱
        bm.from_mesh(rail.data)
        edge = lambda y: [e for e in bm.edges if all(abs(v.co.y - y) < 1e-6 and abs(v.co.z) < 1e-6 for v in e.verts)]
        outer, inner = edge(s * DEEP / 2), edge(s * (CORE / 2 + gap))
        bmesh.ops.bevel(bm, geom=outer, offset=0.013, segments=10, affect='EDGES', profile=0.6)
        bmesh.ops.bevel(bm, geom=inner, offset=0.0009, segments=3, affect='EDGES')
        bm.to_mesh(rail.data)
        bm.free()
        for p in rail.data.polygons:
            p.use_smooth = 0.01 < p.normal.z < 0.999
        for off, wide in ((0.016, 0.0020), (0.0215, 0.0008)):
            y = s * (CORE / 2 + off)
            box('yinsi', -w / 2, w / 2, y - wide / 2, y + wide / 2, -0.001, 0.00012, silver)
    box('di', -4, 4, -4, 4, -0.80, -0.79, stuff('di', (0.012, 0.010, 0.009), 0.6)[0])


# ---------------- 窗：灯笼锦的格子，外头几枝斜竹 ----------------
def window():
    wall, _ = stuff('qiang', (0.35, 0.30, 0.24), 0.9)
    x0, x1, z0, z1 = WIN
    for a in ((-6, x0, -1, 4), (x1, 5, -1, 4), (x0, x1, -1, z0), (x0, x1, z1, 4)):
        box('qiang', a[0], a[1], WIN_Y, WIN_Y + 0.03, a[2], a[3], wall)
    bar = lambda a, b, c, d: box('ling', a, b, WIN_Y, WIN_Y + 0.018, c, d, wall)
    leaves, frame, t, ch = 4, 0.036, 0.0075, 0.315                                                          # 几扇、边梃多宽、棂条一半粗、一格多高
    wide = (x1 - x0) / leaves
    for i in range(leaves):
        a, b = x0 + i * wide, x0 + (i + 1) * wide
        for x in (a, b):
            bar(x - frame / 2, x + frame / 2, z0, z1)
        a, b = a + frame / 2, b - frame / 2
        cw = (b - a) / 2
        for c in range(2):
            for r in range(int((z1 - z0) / ch) + 1):
                cx, cz, hw, hh = a + cw * (c + 0.5), z0 + ch * (r + 0.5), cw * 0.345, ch * 0.345
                bar(cx - hw - t, cx + hw + t, cz + hh - t, cz + hh + t)
                bar(cx - hw - t, cx + hw + t, cz - hh - t, cz - hh + t)
                bar(cx - hw - t, cx - hw + t, cz - hh, cz + hh)
                bar(cx + hw - t, cx + hw + t, cz - hh, cz + hh)
                bar(cx + hw, min(b, cx + cw - hw), cz - t, cz + t)                                          # 灯笼之间一截短棂
                if c == 0:
                    bar(a, cx - hw, cz - t, cz + t)
                bar(cx - t, cx + t, cz + hh, cz + ch - hh)
    r, v, f = np.random.default_rng(5), [], []

    def leaf(p, d, up, long, half):
        s, n = d.cross(up).normalized() * half, len(v)
        for t, k in ((0, 0.12), (0.18, 0.75), (0.42, 1.0), (0.72, 0.62), (1, 0.0)):
            c = p + d * (long * t) + Vector((0, 0, -0.22 * long * t * t))
            v.extend([c - s * k, c + s * k])
        f.extend((n + 2 * i, n + 2 * i + 1, n + 2 * i + 3, n + 2 * i + 2) for i in range(4))

    for _ in range(13):                                                                                    # 一枝自上斜垂下来，两侧三五片一簇
        x, z, ang = r.uniform(x0 - 0.6, x1 + 0.1), r.uniform(1.5, 3.0), r.uniform(-0.5, 0.5) - math.pi / 2 + 0.35
        p, step = Vector((x, WIN_Y + 0.55 + r.uniform(-0.25, 0.35), z)), Vector((math.cos(ang), 0, math.sin(ang))) * 0.085
        for _k in range(int(r.integers(8, 15))):
            q = p + step
            step = (step + Vector((r.normal(0, .012), 0, r.normal(0, .008)))).normalized() * 0.085
            s, n = (q - p).normalized().cross(Vector((0, 1, 0))).normalized() * 0.0022, len(v)
            v.extend([p - s, p + s, q + s, q - s])
            f.append((n, n + 1, n + 2, n + 3))
            p = q
            for _l in range(int(r.integers(2, 5))):
                a = math.atan2(step.z, step.x) + r.normal(0, 0.62)
                leaf(p, Vector((math.cos(a), r.normal(0, .25), math.sin(a))).normalized(), Vector((r.normal(0, .5), 1, r.normal(0, .5))).normalized(), r.uniform(0.09, 0.17), r.uniform(0.008, 0.0135))
    mesh('zhu', v, f, wall)


# ---------------- 光与镜头 ----------------
def light():
    sun = bpy.data.lights.new('ri', 'SUN')
    sun.energy, sun.angle, sun.color = 6.0, math.radians(0.42), (1.0, 0.83, 0.60)
    link(bpy.data.objects.new('ri', sun)).rotation_euler = SUN.to_track_quat('-Z', 'Y').to_euler()
    sky = bpy.data.lights.new('tian', 'AREA')
    sky.shape, sky.size, sky.size_y, sky.energy, sky.color, sky.specular_factor = 'RECTANGLE', 2.2, 1.6, 30, (0.80, 0.90, 1.0), 0.45
    ob = link(bpy.data.objects.new('tian', sky))
    ob.location = (-1.5, WIN_Y - 0.05, 1.35)
    ob.rotation_euler = (Vector((0.1, 0, 0)) - ob.location).to_track_quat('-Z', 'Y').to_euler()
    # 屋里的散光只照得亮，照不出影子来：镜面里看见的是暗着的梁架
    scene.world = bpy.data.worlds.new('w')
    scene.world.use_nodes = True
    n, l = scene.world.node_tree.nodes, scene.world.node_tree.links
    path, dim = n.new('ShaderNodeLightPath'), n.new('ShaderNodeMapRange')
    dim.inputs['To Min'].default_value, dim.inputs['To Max'].default_value = 0.9, 0.144
    n['Background'].inputs['Color'].default_value = (1.0, 0.86, 0.70, 1)
    l.new(path.outputs['Is Glossy Ray'], dim.inputs['Value'])
    l.new(dim.outputs['Result'], n['Background'].inputs['Strength'])


def camera():
    """自正上方看，往里略斜八度，器物才见得着一点侧面"""
    tilt, dist, cam = math.radians(8), 4.2, bpy.data.cameras.new('jing')
    ob = link(bpy.data.objects.new('jing', cam))
    ob.location, ob.rotation_euler = (0, -dist * math.sin(tilt) - 0.007, dist * math.cos(tilt)), (tilt, 0, 0)
    cam.sensor_fit, cam.angle = 'VERTICAL', 2 * math.atan(VIEW_H / 2 * math.cos(tilt) / dist)
    scene.camera = ob


# ---------------- 案上的几样 ----------------
def at(px, py):
    """十六比九那一框里的像素（1080 高，左上为原点）→ 案上的米"""
    return (px - 960) * VIEW_H / 1080, (540 - py) * VIEW_H / 1080


def things():
    inkstone(*at(176, 984), math.radians(-4))
    ink_stick(*at(322, 1000), math.radians(62))
    brushes(*at(1640, 976), math.radians(4))
    dropper(*at(-150, 955))
    paste_box(*at(2016, 966))
    petals()


def inkstone(x, y, rot):
    """端砚：墨堂自浅处斜下去，左头汪着一池墨，浅头一粒石眼"""
    w, d, tall, turn = 0.156, 0.100, 0.022, Euler((0, 0, rot)).to_matrix()
    stone, b = mottled('duan', (0.034, 0.020, 0.023), (0.060, 0.040, 0.043), 26, 0.36, 0.3, 0.75, coat=0.18, coat_rough=0.28)
    bump(stone, b, noise(stone, 520, 6).outputs['Fac'], 0.18, 0.0002)

    def face(X, Y):
        out, inn = round_rect(X, Y, w, d, 0.012), round_rect(X, Y, w - 0.022, d - 0.022, 0.009)
        top = tall - 0.0030 * smooth(-0.0035, 0.0, out) ** 1.6 - 0.0007 * smooth(0.0010, 0.0022, inn) * smooth(0.0062, 0.0050, inn)   # 外沿倒圆，边上起一道线
        pool = smooth(0.004, -0.012, X + 0.035 + 5.5 * Y * Y)                                              # 池口是一弯月牙
        return np.where(out > 0, -0.004, top - (0.0030 + 0.0040 * smooth(0.047, -0.046, X) ** 1.4 + 0.0085 * pool) * smooth(0.0008, -0.0040, inn))

    place(relief('yan', w + 0.004, d + 0.004, face, stone, 460, 300), x, y, rot)
    ink, b = stuff('mo_shui', (0.0018, 0.0018, 0.0022), 0.035, coat=1.0, coat_rough=0.02)
    bump(ink, b, noise(ink, 22, 1).outputs['Fac'], 0.05, 0.0005)
    place(relief('mochi', w - 0.024, d - 0.024, lambda X, Y: np.full_like(X, tall - 0.0086), ink, 4, 4), x, y, rot)
    # 刚研过，墨堂上薄薄一层湿：越近池越黑，边上淡开
    wet, b = stuff('mo_shi', (0.0035, 0.0033, 0.0038), 0.16, coat=0.8, coat_rough=0.06)
    n, l = wet.node_tree.nodes, wet.node_tree.links
    co, xyz, wave, side, both = n.new('ShaderNodeTexCoord'), n.new('ShaderNodeSeparateXYZ'), n.new('ShaderNodeMath'), n.new('ShaderNodeMath'), n.new('ShaderNodeMath')
    l.new(co.outputs['Object'], xyz.inputs['Vector'])
    wave.operation, side.operation, both.operation = 'MULTIPLY_ADD', 'ABSOLUTE', 'MULTIPLY'
    wave.inputs[1].default_value = 0.030
    l.new(noise(wet, 40, 3).outputs['Fac'], wave.inputs[0])
    l.new(xyz.outputs['X'], wave.inputs[2])
    l.new(xyz.outputs['Y'], side.inputs[0])
    for i, (src, a, z) in enumerate(((wave, 0.060, 0.008), (side, 0.038, 0.026))):
        m = n.new('ShaderNodeMapRange')
        m.interpolation_type = 'SMOOTHSTEP'
        m.inputs['From Min'].default_value, m.inputs['From Max'].default_value = a, z
        l.new(src.outputs['Value'], m.inputs['Value'])
        l.new(m.outputs['Result'], both.inputs[i])
    l.new(both.outputs['Value'], b.inputs['Alpha'])
    place(relief('moshi', w - 0.026, d - 0.026, lambda X, Y: face(X, Y) + 0.00012, wet, 260, 170), x, y, rot)
    for r, c, dz in ((0.0036, (0.21, 0.20, 0.085), 0.0002), (0.0024, (0.115, 0.125, 0.055), 0.00026), (0.0009, (0.018, 0.016, 0.010), 0.00032)):
        eye = lathe('shiyan', [(0, 0), (r, 0)], stuff('shiyan', c, 0.35, coat=0.2, coat_rough=0.2)[0], 40)
        eye.location = Vector((x, y, float(face(np.array(0.054), np.array(0.023))) + dz)) + turn @ Vector((0.054, 0.023, 0))


def ink_stick(x, y, rot):
    ink, b = stuff('mo_ding', (0.0065, 0.006, 0.0065), 0.36, coat=0.25, coat_rough=0.25)
    bump(ink, b, noise(ink, 90, 6).outputs['Fac'], 0.12, 0.0003)
    place(box('moding', -0.041, 0.041, -0.0105, 0.0105, 0, 0.0098, ink, 0.0014), x, y, rot)
    gold, _ = stuff('jin', (0.62, 0.42, 0.16), 0.36, 1.0)
    for a in ((-0.034, 0.036, -0.0082, -0.0077), (-0.034, 0.036, 0.0077, 0.0082), (-0.0345, -0.034, -0.0082, 0.0082), (0.036, 0.0365, -0.0082, 0.0082)):
        place(box('jinxian', *a, 0.0092, 0.00985, gold), x, y, rot)
    for cx in (-0.018, 0.0, 0.018):
        place(lathe('jinri', [(0, 0.0099), (0.0052, 0.0099)], gold, 40), x + cx * math.cos(rot), y + cx * math.sin(rot))


def brushes(x, y, rot):
    """青白玉的五峰笔山，搁两支笔：一支蘸墨，一支蘸朱"""
    M = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(rot, 4, 'Z')
    jade, _ = mottled('bishan', (0.48, 0.55, 0.44), (0.60, 0.64, 0.53), 22, 0.16, 0.35, 0.7, coat=0.8, coat_rough=0.05, sub=(0.6, 0.006, 0.007, 0.005))
    long, wide = 0.114, 0.029
    peaks = ((-0.046, 0.020, 0.011), (-0.025, 0.030, 0.0095), (0.0, 0.041, 0.0108), (0.025, 0.031, 0.0095), (0.046, 0.021, 0.011))

    def ridge(X, Y):
        end = np.sqrt(np.clip(1 - (np.abs(Y) / (long / 2)) ** 6, 0, 1))
        half = wide / 2 * end
        u = np.clip(np.abs(X) / np.maximum(half, 1e-5), 0, 1)
        top = 0.010 + sum((h - 0.010) * np.exp(-((Y - c) / w) ** 2) for c, h, w in peaks)
        return np.where(np.abs(X) >= half, -0.004, top * (1 - u ** 2.6) ** 0.62 * (0.35 + 0.65 * end))

    relief('bishan', wide + 0.002, long + 0.002, ridge, jade, 90, 360).matrix_world = M @ Matrix.Translation((0.030, 0, 0))
    for i, (dy, tip, turn) in enumerate(((0.0127, (0.0035, 0.0032, 0.0035), 0.035), (-0.0125, (0.22, 0.018, 0.012), -0.045))):
        brush(M @ Matrix.Translation((0.030, dy, 0.0245)) @ Matrix.Rotation(turn, 4, 'Z') @ Matrix.Rotation(math.radians(-1.8), 4, 'Y') @ Matrix.Translation((-0.100, 0, 0)), tip, i)


def brush(M, tip, i):
    """一支笔，笔锋朝 -x，原点在笔斗与笔管相接处"""
    def along(name, prof, mat):
        lathe(name, rounded(prof), mat, 40).matrix_world = M @ Matrix.Rotation(math.pi / 2, 4, 'Y')

    R = 0.0047
    cane, _ = mottled(f'zhu{i}', (0.36, 0.205, 0.085), (0.13, 0.055, 0.022), 5.5 if i else 7, 0.30, 0.52, 0.66, coat=0.5, coat_rough=0.12)
    along('biguan', [(0, 0.0), (R, 0.0), (R, 0.004), (R, 0.055), (R * 1.03, 0.057), (R * 1.03, 0.058), (R * 0.99, 0.060), (R * 0.98, 0.120), (R * 1.02, 0.122), (R * 1.02, 0.123), (R * 0.97, 0.125), (R * 0.96, 0.196), (0, 0.196)], cane)
    horn, _ = stuff(f'jiao{i}', (0.018, 0.010, 0.007), 0.16, coat=0.7, coat_rough=0.08)
    along('bidou', [(0, -0.020), (0.0052, -0.020), (0.0060, -0.018), (0.0062, -0.012), (0.0056, -0.004), (0.0050, 0.0), (0.0050, 0.003), (0, 0.003)], horn)
    along('biwei', [(0, 0.194), (0.0048, 0.194), (0.0050, 0.197), (0.0042, 0.206), (0.0026, 0.211), (0, 0.212)], horn)
    hair, b = stuff(f'hao{i}', (0.62, 0.52, 0.36), 0.75)
    n, l = hair.node_tree.nodes, hair.node_tree.links
    co, xyz, near, add = n.new('ShaderNodeTexCoord'), n.new('ShaderNodeSeparateXYZ'), n.new('ShaderNodeMapRange'), n.new('ShaderNodeMath')
    strand, dye = noise(hair, 1, 3, (900, 900, 24)), ramp(hair, ((0.42, tip), (0.74, (0.60, 0.49, 0.33))))
    near.inputs['From Min'].default_value, near.inputs['From Max'].default_value = -0.062, -0.020
    add.operation, add.use_clamp, add.inputs[1].default_value = 'MULTIPLY_ADD', True, 0.30
    l.new(co.outputs['Object'], xyz.inputs['Vector'])
    l.new(xyz.outputs['Z'], near.inputs['Value'])
    l.new(strand.outputs['Fac'], add.inputs[0])
    l.new(near.outputs['Result'], add.inputs[2])
    l.new(add.outputs['Value'], dye.inputs['Fac'])
    l.new(dye.outputs['Color'], b.inputs['Base Color'])
    bump(hair, b, strand.outputs['Fac'], 0.6, 0.0005)
    along('bihao', [(0, -0.064), (0.0006, -0.062), (0.0017, -0.056), (0.0035, -0.047), (0.0053, -0.036), (0.0060, -0.028), (0.0056, -0.021), (0.0050, -0.019), (0, -0.019)], hair)


def paste_box(x, y):
    """青白瓷的印泥盒，盖子搁在旁边（只有很宽的窗看得见）"""
    glaze, _ = stuff('qingbai', (0.60, 0.68, 0.64), 0.10, coat=0.9, coat_rough=0.03, sub=(0.25, 0.004, 0.005, 0.005))
    place(lathe('yinhe', rounded([(0, 0.002), (0.026, 0.002), (0.028, 0.0), (0.031, 0.003), (0.0385, 0.012), (0.0400, 0.020), (0.0392, 0.0235), (0.0378, 0.0245), (0.0364, 0.0235), (0.0360, 0.018), (0.034, 0.014), (0, 0.013)]), glaze), x, y)
    red, b = mottled('yinni', (0.30, 0.018, 0.010), (0.42, 0.034, 0.016), 90, 0.62)
    bump(red, b, noise(red, 160, 6).outputs['Fac'], 0.9, 0.0012)
    place(lathe('yinni', rounded([(0.0358, 0.0165), (0.034, 0.0195), (0.026, 0.0222), (0.012, 0.0236), (0, 0.0238)], 6), red), x, y)
    place(lathe('yingai', rounded([(0.0398, 0.0), (0.0404, 0.006), (0.0385, 0.011), (0.030, 0.0158), (0.016, 0.0182), (0.010, 0.0186), (0.0088, 0.0205), (0.0098, 0.0232), (0.0080, 0.0256), (0.0035, 0.0265), (0, 0.0266)]), glaze), x + 0.094, y - 0.02)


def dropper(x, y):
    """豆青的水盂，汪着半盂水"""
    glaze, _ = stuff('douqing', (0.19, 0.31, 0.25), 0.10, coat=0.9, coat_rough=0.03, sub=(0.2, 0.004, 0.006, 0.005))
    place(lathe('shuiyu', rounded([(0, 0.0), (0.022, 0.0), (0.026, 0.002), (0.035, 0.012), (0.0385, 0.024), (0.034, 0.036), (0.022, 0.043), (0.0165, 0.0445), (0.0160, 0.0475), (0.0145, 0.0480), (0.0135, 0.0465), (0.0135, 0.043), (0.020, 0.038), (0.030, 0.028), (0, 0.022)]), glaze), x, y)
    place(lathe('shui', [(0.031, 0.0335), (0, 0.0335)], stuff('shui', (0.012, 0.020, 0.018), 0.02, coat=1.0, coat_rough=0.01)[0]), x, y)


def petals():
    """落梅：三朵整的，十几瓣散的"""
    rng = np.random.default_rng(3)
    pink, b = stuff('meiban', (0.80, 0.47, 0.47), 0.55, sub=(0.35, 0.003, 0.0016, 0.0014))
    n, l = pink.node_tree.nodes, pink.node_tree.links
    co, xyz, dye = n.new('ShaderNodeTexCoord'), n.new('ShaderNodeSeparateXYZ'), ramp(pink, ((0.0, (0.52, 0.10, 0.13)), (0.75, (0.86, 0.60, 0.58))))
    l.new(co.outputs['UV'], xyz.inputs['Vector'])
    l.new(xyz.outputs['X'], dye.inputs['Fac'])
    l.new(dye.outputs['Color'], b.inputs['Base Color'])
    stamen, _ = stuff('meirui', (0.72, 0.42, 0.08), 0.5)

    def petal(M, size, cup, seed):
        a, c = np.random.default_rng(seed).uniform(-1, 1, 2)
        v, uv, nu, nv = [], [], 14, 17
        for i in range(nu):
            u = i / (nu - 1)                                                                               # 自蒂到梢
            half = math.sin(math.pi * min(1, u ** 0.72 * 0.93 + 0.02)) ** 0.8 * 0.56
            for j in range(nv):
                t = j / (nv - 1) * 2 - 1
                v.append(M @ (Vector((u * (1 - 0.055 * (1 - abs(t)) ** 3 * (u > 0.8) * (u - 0.8) * 5), half * t, cup * (u * u * 0.32 + (t * half) ** 2 * 1.1) + 0.03 * a * math.sin(3 * t + c * 2) * u + 0.012)) * size))
                uv.append(u)
        ob = mesh('ban', v, [(i * nv + j, i * nv + j + 1, (i + 1) * nv + j + 1, (i + 1) * nv + j) for i in range(nu - 1) for j in range(nv - 1)], pink, True)
        lay = ob.data.uv_layers.new(name='uv')
        for lp in ob.data.loops:
            lay.data[lp.index].uv = (uv[lp.vertex_index], 0.5)
        ob.modifiers.new('s', 'SOLIDIFY').thickness = 0.00012

    for px, py, rot, size in ((655, 52, 0.4, 0.0125), (520, 1012, 1.9, 0.0118), (-240, 300, 0.9, 0.0125)):
        seed, r = abs(px) + 7, np.random.default_rng(abs(px) + 7)
        T = Matrix.Translation((*at(px, py), 0.0006)) @ Matrix.Rotation(rot, 4, 'Z')
        for i in range(5):
            petal(T @ Matrix.Rotation(math.tau * i / 5, 4, 'Z') @ Matrix.Translation((0.0012, 0, 0.0003 * (i % 2))) @ Matrix.Rotation(-0.10, 4, 'Y'), size, 0.9, seed + i)
        for _ in range(22):
            a, q, h = r.uniform(0, math.tau), r.uniform(0.0008, 0.0042), r.uniform(0.0025, 0.0045)
            o = lathe('rui', [(0.0002, 0), (0.0002, h), (0.0005, h + 0.0002), (0.0005, h + 0.0008), (0, h + 0.001)], stamen, 8)
            o.matrix_world = T @ Matrix.Translation((q * math.cos(a), q * math.sin(a), 0.0008)) @ Euler((r.normal(0, .3), r.normal(0, .3), 0)).to_matrix().to_4x4()
    for px, py in ((590, 88), (742, 34), (930, 72), (318, 58), (150, 40), (1330, 1012), (545, 1046), (1500, 60), (1780, 1050), (20, 700), (2150, 260), (2240, 820), (-330, 560), (-90, 90)):
        M = Matrix.Translation((*at(px + rng.normal(0, 6), py + rng.normal(0, 4)), 0.0004)) @ Matrix.Rotation(rng.uniform(0, math.tau), 4, 'Z') @ Matrix.Rotation(rng.normal(0, 0.10), 4, 'X')
        petal(M, rng.uniform(0.0112, 0.0140), rng.uniform(0.7, 1.5), int(rng.integers(1e6)))


# ---------------- 渲 ----------------
def shoot(path, tall, samples, fmt):
    r, c = scene.render, scene.cycles
    r.engine = 'CYCLES'
    c.samples, c.adaptive_threshold, c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transmission_bounces, c.sample_clamp_indirect = samples, 0.02, 6, 3, 3, 6, 4
    c.use_denoising, c.denoiser, c.denoising_input_passes = True, 'OPENIMAGEDENOISE', 'RGB_ALBEDO_NORMAL'
    c.caustics_reflective = c.caustics_refractive = False
    r.resolution_x, r.resolution_y, r.resolution_percentage = round(tall * ASPECT), tall, 100
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    r.image_settings.file_format, r.image_settings.color_mode = fmt, 'RGB'
    if fmt == 'WEBP':
        r.image_settings.quality = 82
    r.filepath = path
    bpy.ops.render.render(write_still=True)


def fresh():
    global scene
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    window()
    light()
    camera()


def an():
    fresh()
    desk()
    things()
    shoot(os.path.join(OUT_DIR, 'an.webp'), TALL, SAMPLES, 'WEBP')


def guang():
    """光影另出一张：案子撤了，铺一张白的。亮处添一层暖，暗处压一层褐，明暗交界处什么也不盖"""
    fresh()
    box('bai', -2, 2, -2, 2, -0.01, 0.012, stuff('bai', (0.8, 0.8, 0.8), 1.0)[0])
    raw = os.path.join(tempfile.mkdtemp(), 'guang.exr')
    shoot(raw, 324, 256, 'OPEN_EXR')
    im = bpy.data.images.load(raw)
    w, h = im.size
    a = np.empty(w * h * im.channels, np.float32)
    im.pixels.foreach_get(a)
    a = a.reshape(h, w, im.channels)[..., :3].mean(-1)
    k = np.exp(-np.arange(-4, 5) ** 2 / 2)                                                                 # 渲染的细噪磨掉：影子本来就是软的，磨过了文件才小
    for ax in (0, 1):
        a = np.apply_along_axis(lambda v: np.convolve(np.pad(v, 4, 'edge'), k / k.sum(), 'valid'), ax, a)
    lo, hi = np.percentile(a, [3, 97])
    lit = np.clip((a - lo) / (hi - lo), 0, 1)
    px = np.empty((h, w, 4), np.float32)
    px[..., :3] = np.where((lit > 0.5)[..., None], np.array((255, 236, 196)) / 255, np.array((26, 12, 4)) / 255)
    px[..., 3] = np.round((0.12 * np.clip(lit * 2 - 1, 0, 1) + 0.17 * np.clip(1 - lit * 2, 0, 1)) * 127.5) / 127.5
    out = bpy.data.images.new('out', w, h, alpha=True)
    out.pixels.foreach_set(px.ravel())
    out.filepath_raw, out.file_format = os.path.join(OUT_DIR, 'an-guang.webp'), 'WEBP'
    out.save(quality=70)


if ONLY != '光':
    an()
if ONLY != '案':
    guang()
