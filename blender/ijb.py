# Ismli joynamoz — "Dadangiz ismining ma'nosi" — Blender (Eevee) scene
# Build: exec in Blender UI, or run in background:
#   blender -b --factory-startup -P ijb.py -- render 0,1,2,3,4 [pct]
import bpy, bmesh, math, json, os, sys, time, urllib.request
import numpy as np
from mathutils import Vector, Matrix, Quaternion

BASE = 'https://gulziraikramova79-svg.github.io/yangi-kontent-g-oya-ishlab-chiqish/blender/'
ROOT = os.path.join(os.path.expanduser('~'), 'Videos', 'IsmliJoynamoz3D')
TEXD = os.path.join(ROOT, 'tex')
FILES = ['mat_albedo.png', 'mat_normal.png', 'marble.jpg', 'tissue_n.png', 'names.json'] + [f'name{k}.png' for k in range(5)]
FPS = 30
PI = math.pi


def fetch_all(force=False):
    os.makedirs(TEXD, exist_ok=True)
    for f in FILES:
        p = os.path.join(TEXD, f)
        if force or not os.path.exists(p):
            urllib.request.urlretrieve(BASE + f + '?v=' + str(int(time.time())), p)


# ---------------- easing / tracks ----------------
def clamp(x, a=0.0, b=1.0): return min(b, max(a, x))
def lerp(a, b, t): return a + (b - a) * t
def seg(t, a, b): return clamp((t - a) / (b - a))
def eio(u): return 4 * u ** 3 if u < 0.5 else 1 - (-2 * u + 2) ** 3 / 2
def eo(u): return 1 - (1 - u) ** 3
def elastic(u):
    if u <= 0: return 0.0
    if u >= 1: return 1.0
    return 2 ** (-10 * u) * math.sin((u * 10 - 0.75) * (2 * PI) / 3) + 1


def track(keys):
    n = len(keys)
    def tan(j):
        if j <= 0 or j >= n - 1: return [0.0] * len(keys[0][1])
        ta, pa = keys[j - 1]; tb, pb = keys[j + 1]
        return [(pb[k] - pa[k]) / (tb - ta) for k in range(len(pa))]
    def f(t):
        if t <= keys[0][0]: return list(keys[0][1])
        if t >= keys[-1][0]: return list(keys[-1][1])
        i = 0
        while t > keys[i + 1][0]: i += 1
        t0, p0 = keys[i]; t1, p1 = keys[i + 1]
        h = t1 - t0; u = (t - t0) / h
        m0 = tan(i); m1 = tan(i + 1)
        h00 = 2 * u ** 3 - 3 * u ** 2 + 1; h10 = u ** 3 - 2 * u ** 2 + u; h01 = -2 * u ** 3 + 3 * u ** 2; h11 = u ** 3 - u ** 2
        return [h00 * p0[k] + h10 * h * m0[k] + h01 * p1[k] + h11 * h * m1[k] for k in range(len(p0))]
    return f


def B(v):  # three.js (y up) -> blender (z up)
    return Vector((v[0], -v[2], v[1]))


def srgb(h):
    h = h.lstrip('#'); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(((x / 12.92) if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4) for x in c) + (1.0,)


# ---------------- mat geometry ----------------
MW, ML = 0.68, 1.10
HA = 0.17 * ML
TH = 0.010
NU, NV = 88, 150
NVERT = (NU + 1) * (NV + 1)
TIP = NV * (NU + 1) + NU // 2
NEAR_TIP = (NV - 4) * (NU + 1) + NU // 2
STACK_C = (-0.17, 0.0, 0.4125)


def halfw(y):
    y0 = ML - HA
    if y < y0: return MW / 2
    s = clamp((y - y0) / HA)
    return (MW / 2) * max(0.0, math.cos((PI / 2) * s ** 1.25)) ** 1.35


FX = np.zeros(NVERT); FY = np.zeros(NVERT); WR = np.zeros(NVERT)
for j in range(NV + 1):
    y = j / NV * ML; hw = halfw(y)
    for i in range(NU + 1):
        k = j * (NU + 1) + i; x = (i / NU - 0.5) * 2 * hw
        FX[k] = x; FY[k] = y
        WR[k] = 0.0016 * (math.sin(x * 37 + y * 11) * math.sin(y * 23 - x * 7) + 0.5 * math.sin(x * 71 + y * 53))


def bend(s, h, s0, a, R):
    if a <= 1e-4: return s, h
    d = s - s0; arc = R * a
    inside = d <= arc
    th = np.where(inside, d / R, a)
    rem = d - arc
    ns = np.where(inside, s0 + R * np.sin(th), s0 + R * math.sin(a) + rem * math.cos(a))
    nh = np.where(inside, R * (1 - np.cos(th)), R * (1 - math.cos(a)) + rem * math.sin(a))
    ns2 = ns - h * np.sin(th); nh2 = nh + h * np.cos(th)
    m = d > 0
    return np.where(m, ns2, s), np.where(m, nh2, h)


def deform(a1, a2, a3):
    x = FX.copy(); y = FY.copy(); h = WR.copy()
    if a1 > 0: y, h = bend(y, h, ML / 2, a1, TH * 0.5)
    if a2 > 0: x, h = bend(x, h, 0.0, a2, TH * 1.0)
    if a3 > 0: y, h = bend(y, h, ML / 4, a3, TH * 2.0)
    # three (x, h+0.003, ML/2-y) -> blender (x, y-ML/2, h+0.003)
    return np.stack([x, y - ML / 2, h + 0.003], 1)


# ---------------- scene helpers ----------------
def new_mat(name):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    return m, nt


def nn(nt, typ, loc=(0, 0), **kw):
    n = nt.nodes.new(typ); n.location = loc
    for k, v in kw.items(): setattr(n, k, v)
    return n


def lk(nt, a, b): nt.links.new(a, b)


def math_node(nt, op, a=None, b=None, loc=(0, 0), clamp_=False):
    n = nn(nt, 'ShaderNodeMath', loc, operation=op, use_clamp=clamp_)
    for i, v in enumerate((a, b)):
        if v is None: continue
        if isinstance(v, (int, float)): n.inputs[i].default_value = v
        else: lk(nt, v, n.inputs[i])
    return n.outputs[0]


def img(path, srgb_=True):
    name = os.path.basename(path)
    im = bpy.data.images.get(name)
    if im is None: im = bpy.data.images.load(path)
    im.colorspace_settings.name = 'sRGB' if srgb_ else 'Non-Color'
    return im


def principled(nt, loc=(300, 0)):
    p = nn(nt, 'ShaderNodeBsdfPrincipled', loc)
    o = nn(nt, 'ShaderNodeOutputMaterial', (loc[0] + 350, loc[1]))
    lk(nt, p.outputs[0], o.inputs['Surface'])
    return p


def simple_mat(name, col, rough=0.5, metal=0.0, sheen=0.0, sheen_tint=None, normal_img=None, nstrength=0.2, scale=1.0, alpha=1.0):
    m, nt = new_mat(name)
    p = principled(nt)
    p.inputs['Base Color'].default_value = srgb(col) if isinstance(col, str) else col
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    if sheen:
        p.inputs['Sheen Weight'].default_value = sheen
        if sheen_tint: p.inputs['Sheen Tint'].default_value = srgb(sheen_tint)
    if normal_img:
        tc = nn(nt, 'ShaderNodeTexCoord', (-900, 0)); mp = nn(nt, 'ShaderNodeMapping', (-700, 0))
        mp.inputs['Scale'].default_value = (scale, scale, scale)
        lk(nt, tc.outputs['Object'], mp.inputs['Vector'])
        it = nn(nt, 'ShaderNodeTexImage', (-500, -200), image=img(normal_img, False))
        lk(nt, mp.outputs[0], it.inputs[0])
        nm = nn(nt, 'ShaderNodeNormalMap', (-200, -200)); nm.inputs['Strength'].default_value = nstrength
        lk(nt, it.outputs[0], nm.inputs['Color']); lk(nt, nm.outputs[0], p.inputs['Normal'])
    return m


def link_obj(o, parent=None):
    bpy.context.scene.collection.objects.link(o)
    if parent: o.parent = parent
    return o


def mesh_from_bm(name, bm, mat=None, parent=None, smooth=False):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    if smooth:
        for pl in me.polygons: pl.use_smooth = True
    o = bpy.data.objects.new(name, me)
    if mat: me.materials.append(mat)
    return link_obj(o, parent)


def box_obj(name, size, loc, mat, parent=None, bevel=0.0):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    o = mesh_from_bm(name, bm, mat, parent)
    o.location = loc
    if bevel > 0:
        md = o.modifiers.new('bev', 'BEVEL'); md.width = bevel; md.segments = 3
    return o


def plane(name, mat, parent=None):
    bm = bmesh.new()
    vs = [bm.verts.new(v) for v in ((-0.5, -0.5, 0), (0.5, -0.5, 0), (0.5, 0.5, 0), (-0.5, 0.5, 0))]
    bm.faces.new(vs)
    return mesh_from_bm(name, bm, mat, parent)


CONV = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))


def three_mtx(pos, rot, scl):
    R = Matrix.Rotation(rot[0], 4, 'X') @ Matrix.Rotation(rot[1], 4, 'Y') @ Matrix.Rotation(rot[2], 4, 'Z')
    return CONV @ Matrix.Translation(pos) @ R @ Matrix.Diagonal((scl[0], scl[1], scl[2], 1))


def torus3(name, R_, r, mat, parent, nu=32, nv=12):
    verts = []; faces = []
    for i in range(nu):
        u = i / nu * 2 * PI
        for j in range(nv):
            v = j / nv * 2 * PI
            verts.append(((R_ + r * math.cos(v)) * math.cos(u), (R_ + r * math.cos(v)) * math.sin(u), r * math.sin(v)))
    for i in range(nu):
        for j in range(nv):
            a = i * nv + j; b = ((i + 1) % nu) * nv + j; c = ((i + 1) % nu) * nv + (j + 1) % nv; d = i * nv + (j + 1) % nv
            faces.append((a, b, c, d))
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces)
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); me.materials.append(mat)
    return link_obj(bpy.data.objects.new(name, me), parent)


def empty(name, parent=None):
    o = bpy.data.objects.new(name, None)
    return link_obj(o, parent)


def arch_pts(w, h, hs, n=24):
    pts = [(-w / 2, 0.0), (-w / 2, hs)]
    def quad(p0, c, p1):
        out = []
        for i in range(1, n + 1):
            u = i / n
            out.append(((1 - u) ** 2 * p0[0] + 2 * (1 - u) * u * c[0] + u * u * p1[0], (1 - u) ** 2 * p0[1] + 2 * (1 - u) * u * c[1] + u * u * p1[1]))
        return out
    pts += quad((-w / 2, hs), (-w / 2, h * 0.94), (0.0, h))
    pts += quad((0.0, h), (w / 2, h * 0.94), (w / 2, hs))
    pts.append((w / 2, 0.0))
    return pts


def curve_shape(name, loops, depth, mat, parent=None):
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '2D'; cu.fill_mode = 'BOTH'; cu.extrude = depth
    for loop in loops:
        sp = cu.splines.new('POLY'); sp.points.add(len(loop) - 1)
        for i, (x, y) in enumerate(loop): sp.points[i].co = (x, y, 0.0, 1.0)
        sp.use_cyclic_u = True
    o = bpy.data.objects.new(name, cu)
    if mat: cu.materials.append(mat)
    return link_obj(o, parent)


# ---------------- build ----------------
S = {}


def clear():
    for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
    for c in (bpy.data.meshes, bpy.data.curves, bpy.data.materials, bpy.data.cameras, bpy.data.lights, bpy.data.node_groups):
        for d in list(c):
            if d.users == 0: c.remove(d)


def velvet_material():
    m, nt = new_mat('Velvet')
    p = principled(nt, (900, 0))
    tc = nn(nt, 'ShaderNodeTexCoord', (-1400, 0))
    sep = nn(nt, 'ShaderNodeSeparateXYZ', (-1200, 0)); lk(nt, tc.outputs['UV'], sep.inputs[0])
    alb = nn(nt, 'ShaderNodeTexImage', (-200, 300), image=img(os.path.join(TEXD, 'mat_albedo.png')))
    lk(nt, tc.outputs['UV'], alb.inputs[0])
    nrm = nn(nt, 'ShaderNodeTexImage', (-200, -500), image=img(os.path.join(TEXD, 'mat_normal.png'), False))
    lk(nt, tc.outputs['UV'], nrm.inputs[0])
    nmap = nn(nt, 'ShaderNodeNormalMap', (100, -500)); nmap.inputs['Strength'].default_value = 1.35
    lk(nt, nrm.outputs[0], nmap.inputs['Color'])
    # name box uv
    u = sep.outputs[0]; v = sep.outputs[1]
    nx = math_node(nt, 'DIVIDE', math_node(nt, 'SUBTRACT', u, 0.17, (-1000, 100)), 0.66, (-850, 100))
    ny = math_node(nt, 'DIVIDE', math_node(nt, 'SUBTRACT', v, 0.665, (-1000, -50)), 0.15, (-850, -50))
    cmb = nn(nt, 'ShaderNodeCombineXYZ', (-700, 0)); lk(nt, nx, cmb.inputs[0]); lk(nt, ny, cmb.inputs[1])
    nm_img = nn(nt, 'ShaderNodeTexImage', (-550, 0), image=img(os.path.join(TEXD, 'name0.png'), False), extension='CLIP', name='NameTex')
    lk(nt, cmb.outputs[0], nm_img.inputs[0])
    nm_sep = nn(nt, 'ShaderNodeSeparateColor', (-300, 0)); lk(nt, nm_img.outputs['Color'], nm_sep.inputs[0])
    nmS = nm_img.outputs['Alpha']
    rev = nn(nt, 'ShaderNodeValue', (-1000, -300), name='Reveal', label='Reveal')
    gl = nn(nt, 'ShaderNodeValue', (-1000, -400), name='Glint', label='Glint')
    edge = math_node(nt, 'SUBTRACT', 1.0, math_node(nt, 'MULTIPLY', rev.outputs[0], 1.1, (-850, -300)), (-700, -300))
    edge2 = math_node(nt, 'ADD', edge, 0.02, (-550, -300))
    mr = nn(nt, 'ShaderNodeMapRange', (-350, -250), interpolation_type='SMOOTHSTEP')
    lk(nt, nx, mr.inputs['Value']); lk(nt, edge, mr.inputs['From Min']); lk(nt, edge2, mr.inputs['From Max'])
    gm = math_node(nt, 'MULTIPLY', nmS, mr.outputs['Result'], (-150, -150))
    # stitches
    sarg = math_node(nt, 'MULTIPLY', math_node(nt, 'ADD', math_node(nt, 'MULTIPLY', nx, 0.55, (-700, 300)), ny, (-550, 300)), 760.0, (-400, 300))
    stch = math_node(nt, 'ADD', math_node(nt, 'MULTIPLY', math_node(nt, 'SINE', sarg, None, (-250, 300)), 0.5, (-100, 300)), 0.5, (50, 300))
    gk = math_node(nt, 'ADD', math_node(nt, 'MULTIPLY', stch, 0.36, (200, 450)), 0.74, (350, 450))
    gold = nn(nt, 'ShaderNodeMix', (500, 450), data_type='RGBA', blend_type='MULTIPLY')
    gold.inputs['Factor'].default_value = 1.0
    gold.inputs[6].default_value = (0.80, 0.58, 0.22, 1.0)
    lk(nt, gk, gold.inputs[7])
    base = nn(nt, 'ShaderNodeMix', (700, 300), data_type='RGBA')
    lk(nt, gm, base.inputs['Factor']); lk(nt, alb.outputs['Color'], base.inputs[6]); lk(nt, gold.outputs[2], base.inputs[7])
    lk(nt, base.outputs[2], p.inputs['Base Color'])
    rgold = math_node(nt, 'ADD', math_node(nt, 'MULTIPLY', math_node(nt, 'SUBTRACT', 1.0, stch, (200, 150)), 0.16, (350, 150)), 0.30, (500, 150))
    rough = nn(nt, 'ShaderNodeMix', (700, 100)); rough.inputs[2].default_value = 0.82
    lk(nt, gm, rough.inputs['Factor']); lk(nt, rgold, rough.inputs[3]); lk(nt, rough.outputs[0], p.inputs['Roughness'])
    lk(nt, math_node(nt, 'MULTIPLY', gm, 0.92, (700, -50)), p.inputs['Metallic'])
    p.inputs['Sheen Tint'].default_value = srgb('#79b39a')
    p.inputs['Sheen Roughness'].default_value = 0.32
    lk(nt, math_node(nt, 'SUBTRACT', 1.0, gm, (700, -150)), p.inputs['Sheen Weight'])
    # embroidery relief
    hh = math_node(nt, 'ADD', math_node(nt, 'MULTIPLY', gm, math_node(nt, 'ADD', math_node(nt, 'MULTIPLY', nm_sep.outputs[0], 0.45, (0, -350)), 0.55, (150, -350)), (300, -350)),
                   math_node(nt, 'MULTIPLY', math_node(nt, 'MULTIPLY', gm, stch, (150, -450)), 0.25, (300, -450)), (450, -400))
    bump = nn(nt, 'ShaderNodeBump', (650, -400)); bump.inputs['Strength'].default_value = 0.9; bump.inputs['Distance'].default_value = 0.0025
    lk(nt, hh, bump.inputs['Height']); lk(nt, nmap.outputs[0], bump.inputs['Normal']); lk(nt, bump.outputs[0], p.inputs['Normal'])
    # glint at the stitching edge
    g1 = math_node(nt, 'DIVIDE', math_node(nt, 'SUBTRACT', math_node(nt, 'SUBTRACT', nx, edge, (-150, -650)), 0.01, (0, -650)), 0.012, (150, -650))
    g2 = math_node(nt, 'EXPONENT', math_node(nt, 'MULTIPLY', math_node(nt, 'MULTIPLY', g1, g1, (300, -650)), -1.0, (450, -650)), None, (600, -650))
    e = math_node(nt, 'MULTIPLY', math_node(nt, 'MULTIPLY', g2, nmS, (750, -650)), gl.outputs[0], (900, -650))
    p.inputs['Emission Color'].default_value = (1.0, 0.78, 0.42, 1.0)
    lk(nt, math_node(nt, 'MULTIPLY', e, 8.0, (1050, -650)), p.inputs['Emission Strength'])
    S['reveal'] = rev; S['glint'] = gl; S['nameimg'] = nm_img
    return m


def build():
    fetch_all()
    clear()
    sc = bpy.context.scene
    S['names'] = json.load(open(os.path.join(TEXD, 'names.json'), encoding='utf-8'))
    # render settings
    sc.render.engine = 'BLENDER_EEVEE'
    sc.render.resolution_x, sc.render.resolution_y = 1080, 1920
    sc.render.fps = FPS
    ee = sc.eevee
    for k, v in (('taa_render_samples', 24), ('use_raytracing', True), ('use_shadows', True), ('volumetric_tile_size', '8'),
                 ('volumetric_samples', 48), ('volumetric_start', 0.05), ('volumetric_end', 9.0), ('use_volumetric_shadows', True),
                 ('shadow_ray_count', 1), ('shadow_step_count', 6), ('fast_gi_method', 'GLOBAL_ILLUMINATION')):
        try: setattr(ee, k, v)
        except Exception: pass
    try:
        ee.ray_tracing_options.resolution_scale = '2'
    except Exception: pass
    sc.render.use_motion_blur = True
    try: sc.render.motion_blur_shutter = 0.35
    except Exception: pass
    try:
        sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'
    except Exception: pass
    sc.view_settings.exposure = 0.35
    # world: warm room ambient + light haze for the window beams
    w = bpy.data.worlds.get('IJWorld') or bpy.data.worlds.new('IJWorld'); sc.world = w
    w.use_nodes = True; nt = w.node_tree; nt.nodes.clear()
    bg = nn(nt, 'ShaderNodeBackground', (0, 0)); bg.inputs['Color'].default_value = srgb('#e6dac6'); bg.inputs['Strength'].default_value = 1.1
    vol = nn(nt, 'ShaderNodeVolumePrincipled', (0, -200)); vol.inputs['Density'].default_value = 0.02; vol.inputs['Anisotropy'].default_value = 0.55
    vol.inputs['Color'].default_value = srgb('#fff1dc')
    out = nn(nt, 'ShaderNodeOutputWorld', (300, 0)); lk(nt, bg.outputs[0], out.inputs['Surface'])
    S['world_bg'] = bg; S['world_vol'] = vol

    # materials
    marble = bpy.data.materials.get('Marble')
    m, nt = new_mat('Marble'); p = principled(nt)
    tc = nn(nt, 'ShaderNodeTexCoord', (-700, 0)); mp = nn(nt, 'ShaderNodeMapping', (-500, 0)); mp.inputs['Scale'].default_value = (0.25, 0.25, 0.25)
    it = nn(nt, 'ShaderNodeTexImage', (-250, 0), image=img(os.path.join(TEXD, 'marble.jpg')))
    lk(nt, tc.outputs['Object'], mp.inputs[0]); lk(nt, mp.outputs[0], it.inputs[0]); lk(nt, it.outputs[0], p.inputs['Base Color'])
    p.inputs['Roughness'].default_value = 0.24
    floor_m = m
    plaster = simple_mat('Plaster', '#dccbb0', 0.95)
    plaster2 = simple_mat('Plaster2', '#c9b597', 0.95)
    goldm = simple_mat('GoldTrim', '#c2a061', 0.32, 0.9)
    wood = simple_mat('Wood', '#7a5a3c', 0.6)
    paper = simple_mat('BoxPaper', '#174a3b', 0.6, 0, 0.3, '#3f7a64', os.path.join(TEXD, 'tissue_n.png'), 0.15, 2.5)
    tissue = simple_mat('Tissue', '#efe4cf', 0.9, 0, 0, None, os.path.join(TEXD, 'tissue_n.png'), 0.4, 3.0)
    ribbon = simple_mat('Ribbon', '#c9a04c', 0.3, 0.55, 1.0, '#ffe2a4')
    tasselm = simple_mat('Tassel', '#cf9e40', 0.4, 0.35, 1.0, '#ffd98a')
    back = simple_mat('VelvetBack', '#2c3d35', 0.85, 0, 1.0, '#5f8f7b')
    m, nt = new_mat('Sky'); em = nn(nt, 'ShaderNodeEmission', (0, 0)); em.inputs['Color'].default_value = srgb('#fff2dc'); em.inputs['Strength'].default_value = 3.5
    o = nn(nt, 'ShaderNodeOutputMaterial', (250, 0)); lk(nt, em.outputs[0], o.inputs['Surface']); sky_m = m
    m, nt = new_mat('Dust'); em = nn(nt, 'ShaderNodeEmission', (0, 0)); em.inputs['Color'].default_value = srgb('#ffe9c4'); em.inputs['Strength'].default_value = 1.2
    o = nn(nt, 'ShaderNodeOutputMaterial', (250, 0)); lk(nt, em.outputs[0], o.inputs['Surface']); dust_m = m
    velvet = velvet_material()

    # floor
    fl = plane('Floor', floor_m); fl.scale = (14, 14, 1)

    # room: back wall + mihrab niche
    bw = plane('BackWall', plaster); bw.scale = (5.0, 3.4, 1); bw.rotation_euler = (PI / 2, 0, 0); bw.location = (0.3, 1.65, 1.7)
    niche = curve_shape('Niche', [arch_pts(0.95, 2.0, 1.45)], 0.0, plaster2)
    niche.rotation_euler = (PI / 2, 0, 0); niche.location = (0.25, 1.645, 0)
    trim = curve_shape('NicheTrim', [arch_pts(1.03, 2.06, 1.47), arch_pts(0.95, 2.0, 1.45)], 0.006, goldm)
    trim.rotation_euler = (PI / 2, 0, 0); trim.location = (0.25, 1.642, 0)
    # left wall with an arched window (three x=-1.55)
    ww, wb, wsh, wt = 0.95, 0.55, 1.95, 2.45
    hole = [(x, y + wb) for (x, y) in arch_pts(ww, wt - wb, wsh - wb)]
    outer = [(-2.2, 0), (2.2, 0), (2.2, 3.4), (-2.2, 3.4)]
    lw = curve_shape('LeftWall', [outer, hole], 0.07, plaster)
    lw.rotation_euler = (PI / 2, 0, PI / 2); lw.location = (-1.62, 0, 0)
    # window sky + mullions
    sky = plane('Sky', sky_m); sky.scale = (2.8, 1.6, 1)
    for attr in ('visible_shadow', 'visible_volume_scatter'):
        try: setattr(sky, attr, False)
        except Exception: pass
    sky.scale = (2.8, 1.6, 1); sky.rotation_euler = (0, PI / 2, 0); sky.location = (-1.95, 0, 1.5)
    box_obj('Mull1', (0.03, 0.03, 1.9), (-1.6, 0, 1.5), wood)
    box_obj('Mull2', (0.03, 0.95, 0.03), (-1.6, 0, 1.25), wood)
    box_obj('Mull3', (0.03, 0.95, 0.03), (-1.6, 0, 0.56), wood)
    # ceiling blocks stray sun over the wall
    ceil = plane('Ceiling', plaster); ceil.scale = (9, 9, 1); ceil.location = (1.5, 0, 3.4); ceil.rotation_euler = (PI, 0, 0)

    # lights: sun through the window, cool fill
    WIN_C = B((-1.55, 1.45, 0.0)); BEAM_T = B((0.05, 0.0, -0.05))
    keyp = B((-1.55 * 1.7, 1.45 * 1.7 + 0.3, 0.0))
    ld = bpy.data.lights.new('Sun', 'SUN'); ld.energy = 5.0; ld.color = srgb('#ffd6a0')[:3]; ld.angle = math.radians(1.2)
    sun = link_obj(bpy.data.objects.new('Sun', ld))
    dvec = (BEAM_T - keyp).normalized(); sun.rotation_euler = dvec.to_track_quat('-Z', 'Y').to_euler()
    lf = bpy.data.lights.new('Fill', 'AREA'); lf.energy = 60; lf.size = 2.0; lf.color = srgb('#e2ebff')[:3]
    fill = link_obj(bpy.data.objects.new('Fill', lf)); fill.location = B((2, 1.5, 2))
    fill.rotation_euler = (Vector((0, 0, 0)) - fill.location).normalized().to_track_quat('-Z', 'Y').to_euler()
    try:
        ld.volume_factor = 1.0; lf.volume_factor = 0.0
    except Exception: pass

    # soft light shafts from the window (additive, cheap)
    m, nt = new_mat('Beam')
    try: m.surface_render_method = 'BLENDED'
    except Exception: pass
    lw_ = nn(nt, 'ShaderNodeLayerWeight', (-600, 0)); lw_.inputs['Blend'].default_value = 0.5
    fac = math_node(nt, 'POWER', math_node(nt, 'SUBTRACT', 1.0, lw_.outputs['Facing'], (-400, 0)), 2.2, (-250, 0))
    tcb = nn(nt, 'ShaderNodeTexCoord', (-600, -250)); sepb = nn(nt, 'ShaderNodeSeparateXYZ', (-400, -250)); lk(nt, tcb.outputs['Generated'], sepb.inputs[0])
    along = math_node(nt, 'POWER', sepb.outputs[2], 0.7, (-100, -250))
    strength = math_node(nt, 'MULTIPLY', math_node(nt, 'MULTIPLY', fac, along, (-50, 0)), 0.14, (100, 0))
    emb = nn(nt, 'ShaderNodeEmission', (250, 0)); emb.inputs['Color'].default_value = srgb('#ffdcA0'.lower())
    lk(nt, strength, emb.inputs['Strength'])
    tr = nn(nt, 'ShaderNodeBsdfTransparent', (250, -150)); addn = nn(nt, 'ShaderNodeAddShader', (450, 0))
    lk(nt, tr.outputs[0], addn.inputs[0]); lk(nt, emb.outputs[0], addn.inputs[1])
    ob_ = nn(nt, 'ShaderNodeOutputMaterial', (650, 0)); lk(nt, addn.outputs[0], ob_.inputs['Surface'])
    beam_m = m
    WIN_C0 = B((-1.55, 1.45, 0.0)); BT0 = B((0.05, 0.0, -0.05))
    for bi, off in enumerate(((0, 0, -0.2), (0, 0.05, 0.22), (0, -0.1, 0.0))):
        st_ = WIN_C0 + B(off); dv = BT0 - WIN_C0; Lb = dv.length
        bmb = bmesh.new()
        bmesh.ops.create_cone(bmb, cap_ends=False, segments=32, radius1=0.42 + 0.06 * bi, radius2=0.20 + 0.04 * bi, depth=Lb, matrix=Matrix.Translation((0, 0, Lb / 2)))
        beam = mesh_from_bm(f'Beam{bi}', bmb, beam_m, smooth=True)
        beam.location = BT0 + B(off)
        beam.rotation_euler = (st_ - beam.location).normalized().to_track_quat('Z', 'Y').to_euler()
        for attr in ('visible_shadow',):
            try: setattr(beam, attr, False)
            except Exception: pass
    # dust motes in the beam
    rng = np.random.default_rng(7)
    ND = 260
    dirv = (BEAM_T - WIN_C); L = dirv.length; dn = dirv.normalized()
    side = dn.cross(Vector((0, 0, 1))).normalized(); up = side.cross(dn)
    base = []
    for i in range(ND):
        u = rng.random(); rr = 0.45 * math.sqrt(rng.random()); ang = rng.random() * 2 * PI
        pnt = WIN_C.lerp(BEAM_T, u) + side * (math.cos(ang) * rr * (0.5 + u)) + up * (math.sin(ang) * rr * (0.5 + u))
        base.append(pnt)
    S['dust_base'] = np.array([tuple(p) for p in base]); S['dust_seed'] = rng.random(ND)
    me = bpy.data.meshes.new('DustPts'); me.from_pydata([tuple(p) for p in base], [], []); dust = link_obj(bpy.data.objects.new('Dust', me))
    ng = bpy.data.node_groups.new('DustGN', 'GeometryNodeTree')
    ng.interface.new_socket('Geometry', in_out='INPUT', socket_type='NodeSocketGeometry')
    ng.interface.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
    gi = ng.nodes.new('NodeGroupInput'); go = ng.nodes.new('NodeGroupOutput')
    m2p = ng.nodes.new('GeometryNodeMeshToPoints'); ico = ng.nodes.new('GeometryNodeMeshIcoSphere'); ico.inputs['Radius'].default_value = 0.0009; ico.inputs['Subdivisions'].default_value = 1
    inst = ng.nodes.new('GeometryNodeInstanceOnPoints'); setm = ng.nodes.new('GeometryNodeSetMaterial'); setm.inputs['Material'].default_value = dust_m
    ng.links.new(gi.outputs[0], m2p.inputs['Mesh']); ng.links.new(m2p.outputs[0], inst.inputs['Points']); ng.links.new(ico.outputs['Mesh'], inst.inputs['Instance'])
    ng.links.new(inst.outputs[0], setm.inputs['Geometry']); ng.links.new(setm.outputs[0], go.inputs[0])
    md = dust.modifiers.new('GN', 'NODES'); md.node_group = ng
    S['dust'] = dust

    # prayer mat
    verts = deform(0, 0, 0)
    faces = []
    for j in range(NV):
        for i in range(NU):
            a = j * (NU + 1) + i; faces.append((a, a + 1, a + NU + 2, a + NU + 1))
    me = bpy.data.meshes.new('MatMesh'); me.from_pydata([tuple(v) for v in verts], [], faces)
    uvl = me.uv_layers.new(name='UVMap')
    uvs = np.zeros((len(me.loops), 2))
    vi = np.zeros(len(me.loops), dtype=np.int64); me.loops.foreach_get('vertex_index', vi)
    uvs[:, 0] = FX[vi] / MW + 0.5; uvs[:, 1] = FY[vi] / ML
    uvl.data.foreach_set('uv', uvs.ravel())
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.materials.append(velvet); me.materials.append(back)
    mat = link_obj(bpy.data.objects.new('Joynamoz', me))
    sol = mat.modifiers.new('thick', 'SOLIDIFY'); sol.thickness = 0.0035; sol.offset = -1.0; sol.material_offset = 1; sol.material_offset_rim = 1
    sol.use_even_offset = True
    S['mat'] = mat

    # tassel (strands along -Y local, attached at origin)
    bm = bmesh.new()
    def cyl(r1, r2, depth, segs, mtx):
        bmesh.ops.create_cone(bm, cap_ends=True, segments=segs, radius1=r1, radius2=r2, depth=depth, matrix=mtx)
    cyl(0.010, 0.0065, 0.018, 16, Matrix.Translation((0, -0.009, 0.006)) @ Matrix.Rotation(PI / 2, 4, 'X'))
    bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=0.0075, matrix=Matrix.Translation((0, 0, 0.006)))
    for i in range(44):
        a = i / 44 * 2 * PI; rr = 0.004 + 0.004 * ((i * 37) % 7) / 7
        mtx = Matrix.Rotation(math.cos(a) * 0.12, 4, 'Z') @ Matrix.Translation((math.cos(a) * rr, -(0.018 + 0.0375), 0.006 + math.sin(a) * rr * 0.6)) @ Matrix.Rotation(PI / 2, 4, 'X')
        cyl(0.0010, 0.0008, 0.075, 4, mtx)
    S['tassel'] = mesh_from_bm('Popuk', bm, tasselm, smooth=True)
    S['tassel'].rotation_mode = 'QUATERNION'

    # gift box (three layout converted)
    BW, BD, BH, th = 0.66, 0.42, 0.12, 0.008
    root = empty('Box'); S['box'] = root
    for nm_, (a, b_, c, x, y, z) in zip(('Bottom', 'WallF', 'WallB', 'WallR', 'WallL'),
                                        [[BW, th, BD, 0, th / 2, 0], [BW, BH, th, 0, BH / 2, BD / 2 - th / 2], [BW, BH, th, 0, BH / 2, -BD / 2 + th / 2], [th, BH, BD, BW / 2 - th / 2, BH / 2, 0], [th, BH, BD, -BW / 2 + th / 2, BH / 2, 0]]):
        box_obj(nm_, (a, c, b_), B((x, y, z)), paper, root, 0.0015)
    tis = plane('TissuePaper', tissue, root); tis.scale = (BW - 0.02, BD - 0.02, 1); tis.location = (0, 0, th + 0.001)
    lid = empty('Lid', root); S['lid'] = lid
    box_obj('LidBox', (BW + 0.014, BD + 0.014, 0.045), (0, 0, 0), paper, lid, 0.002)
    rx = box_obj('RibbonX', (BW + 0.018, 0.05, 0.047), (0, 0, 0), ribbon, lid); rz = box_obj('RibbonZ', (0.05, BD + 0.018, 0.047), (0, 0, 0), ribbon, lid)
    bow = empty('Bow', lid); bow.location = (0, 0, 0.0225); S['bow'] = bow
    for sg in (-1, 1):
        loop = torus3(f'BowLoop{sg}', 0.05, 0.013, ribbon, bow)
        loop.matrix_basis = three_mtx((sg * 0.045, 0.03, 0), (0, sg * 0.5, sg * 0.35), (1, 0.55, 0.35))
        bmt = bmesh.new(); bmesh.ops.create_cube(bmt, size=1.0); bmesh.ops.scale(bmt, vec=Vector((0.03, 0.003, 0.12)), verts=bmt.verts)
        tail = mesh_from_bm(f'BowTail{sg}', bmt, ribbon, bow)
        tail.matrix_basis = three_mtx((sg * 0.03, 0.026, 0.06), (0.2, sg * 0.45, 0), (1, 1, 1))
    bmk = bmesh.new(); bmesh.ops.create_uvsphere(bmk, u_segments=16, v_segments=12, radius=0.02)
    knot = mesh_from_bm('BowKnot', bmk, ribbon, bow, smooth=True)
    knot.scale = (1, 0.9, 0.8); knot.location = (0, 0, 0.03)
    bx = box_obj('BandX', (BW + 0.004, 0.05, BH - 0.01), (0, 0, (BH - 0.01) / 2), ribbon, root)
    bz = box_obj('BandZ', (0.05, BD + 0.004, BH - 0.01), (0, 0, (BH - 0.01) / 2), ribbon, root)
    S.update(rx=rx, rz=rz, bandX=bx, bandZ=bz, BW=BW, BD=BD, BH=BH)

    # camera
    cd = bpy.data.cameras.new('Cam'); cd.lens = 50; cd.sensor_fit = 'VERTICAL'; cd.sensor_height = 36; cd.sensor_width = 36
    cd.clip_start = 0.01; cd.clip_end = 30; cd.dof.use_dof = True
    cam = link_obj(bpy.data.objects.new('Cam', cd)); sc.camera = cam; S['cam'] = cam
    set_name(0)
    install_handler()


def quality(samples=12, rt=True, vol=True, mb=False, pct=100):
    sc = bpy.context.scene; ee = sc.eevee
    sc.render.resolution_percentage = pct
    ee.taa_render_samples = samples
    try: ee.use_raytracing = bool(rt)
    except Exception: pass
    try:
        ee.ray_tracing_method = 'SCREEN'; ee.ray_tracing_options.resolution_scale = '2'
    except Exception: pass
    sc.render.use_motion_blur = bool(mb)
    try: ee.volumetric_tile_size = '16'; ee.volumetric_samples = 24
    except Exception: pass
    vn = S['world_vol']; w = sc.world
    out = [n for n in w.node_tree.nodes if n.type == 'OUTPUT_WORLD'][0]
    for l in list(out.inputs['Volume'].links): w.node_tree.links.remove(l)
    for o in bpy.data.objects:
        if o.name.startswith('Beam'): o.hide_render = not vol


def set_name(k):
    S['k'] = k
    S['nameimg'].image = img(os.path.join(TEXD, f'name{k}.png'), False)
    n = S['names'][k]
    sc = bpy.context.scene
    sc.frame_start = 1; sc.frame_end = int(math.ceil(n['dur'] * FPS))
    sc['ij_name'] = k


HIDE = Vector((0, 0, -60))


def apply_state(k, t):
    n = S['names'][k]; R = n['runs']; nr = len(R)
    T4 = R[nr - 3][0]; r1s = R[1][0]; r3s = R[nr - 4][0]; r3e = R[nr - 4][1]; r5s = R[nr - 2][0]; D = n['dur']
    # mat folds + lift into the box
    a1 = PI * eio(seg(t, T4 - 0.25, T4 + 0.1)); a2 = PI * eio(seg(t, T4 + 0.1, T4 + 0.42)); a3 = PI * eio(seg(t, T4 + 0.42, T4 + 0.72))
    v = deform(a1, a2, a3)
    me = S['mat'].data; me.vertices.foreach_set('co', v.ravel()); me.update()
    up_ = eio(seg(t, T4 + 0.74, T4 + 0.98)); down = eio(seg(t, T4 + 1.0, T4 + 1.24))
    mp3 = [0.0, 0.0, 0.0]
    if t > T4 + 0.74:
        tg = (0.0 - STACK_C[0], 0.009 - STACK_C[1], 0.0 - STACK_C[2])
        mp3 = [lerp(0, tg[0], up_), 0.3 * up_ * (1 - down) + tg[1] * down, lerp(0, tg[2], up_)]
    mat = S['mat']
    mat.location = B(mp3) if t <= T4 + 1.52 else HIDE
    S['reveal'].outputs[0].default_value = eio(seg(t, r1s - 0.1, r3e - 0.4))
    S['glint'].outputs[0].default_value = seg(t, r1s - 0.1, r1s + 0.1) * (1 - seg(t, r3e - 0.45, r3e - 0.2))
    # tassel at the arch tip
    tip = Vector(v[TIP]); nb = Vector(v[NEAR_TIP])
    d = (tip - nb).normalized()
    g = clamp((tip.z - 0.02) / 0.06)
    d = d.lerp(Vector((0, 0, -1)), g).normalized()
    if d.z < 0 and tip.z < 0.03:
        d.z = 0; d.normalize()
    ts = S['tassel']
    if t <= T4 + 1.52:
        ts.location = B(mp3) + tip + Vector((0, 0, 0.001))
        q = Vector((0, -1, 0)).rotation_difference(d)
        ts.rotation_quaternion = Quaternion((0, 0, 1), math.sin(t * 2.3) * 0.05) @ q
    else:
        ts.location = HIDE
    # gift box
    box = S['box']; box.scale = (0.8, 0.8, 0.8)
    if t > T4 + 0.3:
        box.location = B((0, 0, lerp(-1.4, 0, eo(seg(t, T4 + 0.3, T4 + 0.78)))))
    else:
        box.location = HIDE
    lidDown = eio(seg(t, T4 + 1.22, T4 + 1.52))
    lid = S['lid']
    if t > T4 + 1.2:
        lid.location = B((0, lerp(0.75, S['BH'] + 0.0225, lidDown), 0)); lid.rotation_euler = (lerp(-0.18, 0, lidDown), 0, 0)
    else:
        lid.location = (0, 0, -40)
    t1 = eio(seg(t, T4 + 1.5, T4 + 1.72)); t2 = eio(seg(t, T4 + 1.62, T4 + 1.85))
    BW, BD = S['BW'], S['BD']
    for o, tt, ax in ((S['rx'], t1, 'x'), (S['bandX'], t1, 'x'), (S['rz'], t2, 'y'), (S['bandZ'], t2, 'y')):
        if tt <= 0.01:
            o.scale = (0, 0, 0); continue
        if ax == 'x':
            o.scale = (max(0.001, tt), 1, 1); o.location.x = -(BW / 2) * (1 - tt)
        else:
            o.scale = (1, max(0.001, tt), 1); o.location.y = (BD / 2) * (1 - tt)
    bw = elastic(seg(t, T4 + 1.8, T4 + 2.4))
    S['bow'].scale = (bw, bw, bw) if bw > 0.01 else (0, 0, 0)
    # dust drift
    base = S['dust_base']; sd = S['dust_seed']; tt = 100 + k * 10 + t
    off = np.stack([np.sin(tt * 0.4 + sd * 40) * 0.03, -(np.cos(tt * 0.35 + sd * 23) * 0.03), np.mod(tt * 0.012 + sd, 1.0) * 0.06 - 0.03], 1)
    dm = S['dust'].data; dm.vertices.foreach_set('co', (base + off).ravel()); dm.update()
    # camera
    cam = track([[0, [0.34, 0.58, 0.66]], [R[0][1], [0.2, 0.34, 0.28]], [r1s + 0.5, [0.09, 0.21, 0.03]], [r3s + 1.2, [0.03, 0.17, -0.06]],
                 [r3e, [0.10, 0.40, 0.30]], [T4 + 0.25, [0.08, 1.32, 1.2]], [T4 + 1.7, [0.42, 1.12, 1.7]], [r5s + 0.6, [0.5, 1.3, 1.95]], [D, [-0.42, 1.34, 1.95]]])(t)
    look = track([[0, [0, 0.02, -0.12]], [R[0][1], [0, 0, -0.26]], [r1s + 0.5, [0, 0, -0.29]], [r3s + 1.2, [-0.02, 0, -0.29]],
                  [r3e, [0, 0.02, -0.2]], [T4 + 0.25, [0, 0.05, 0.05]], [T4 + 1.7, [0, 0.0, 0]], [r5s + 0.6, [0, -0.3, 0]], [D, [0, -0.3, 0]]])(t)
    fp = [0, 0, -0.29] if t < r3e else [0, 0.08, 0]
    ap = track([[0, [0.005]], [r1s, [0.012]], [r3e - 0.2, [0.014]], [r3e + 0.3, [0.004]], [D, [0.005]]])(t)[0]
    set_cam(B(cam), B(look), B(fp), ap)


def set_cam(pos, look, fp, ap):
    c = S['cam']
    f = (look - pos).normalized()
    vert = clamp((abs(f.z) - 0.82) / 0.14)
    up = Vector((0, 0, 1)).lerp(Vector((0, 1, 0)), vert).normalized()
    r = f.cross(up).normalized(); u = r.cross(f)
    M = Matrix(((r.x, u.x, -f.x), (r.y, u.y, -f.y), (r.z, u.z, -f.z)))
    c.matrix_world = Matrix.Translation(pos) @ M.to_4x4()
    c.data.dof.focus_distance = (pos - fp).length
    c.data.dof.aperture_fstop = clamp(0.05 / max(ap, 1e-4), 3.2, 11.0)


def on_frame(scene, depsgraph=None):
    if 'k' not in S: return
    t = (scene.frame_current + scene.frame_subframe - 1) / FPS
    apply_state(S['k'], max(0.0, t))


def install_handler():
    hs = bpy.app.handlers.frame_change_pre
    for h in list(hs):
        if getattr(h, '__name__', '') == 'on_frame': hs.remove(h)
    hs.append(on_frame)


def preview(k, t):
    if S.get('k') != k: set_name(k)
    sc = bpy.context.scene
    sc.frame_set(1 + int(round(t * FPS)))


def render_names(ks, pct=100, samples=None):
    sc = bpy.context.scene
    sc.render.resolution_percentage = pct
    if samples: sc.eevee.taa_render_samples = samples
    outd = os.path.join(ROOT, 'render'); os.makedirs(outd, exist_ok=True)
    for k in ks:
        set_name(k)
        try: sc.render.image_settings.media_type = 'VIDEO'
        except Exception: pass
        sc.render.image_settings.file_format = 'FFMPEG'
        ff = sc.render.ffmpeg
        ff.format = 'MPEG4'; ff.codec = 'H264'
        try: ff.constant_rate_factor = 'HIGH'
        except Exception: pass
        ff.ffmpeg_preset = 'GOOD'; ff.gopsize = 30
        ff.audio_codec = 'NONE'
        sc.render.filepath = os.path.join(outd, f'n{k}_')
        t0 = time.time()
        print(f'IJ_START {k} frames {sc.frame_end}', flush=True)
        bpy.ops.render.render(animation=True)
        print(f'IJ_DONE {k} {time.time() - t0:.1f}s', flush=True)


def test_frame(k, t, path, pct=100, samples=None):
    sc = bpy.context.scene
    sc.render.resolution_percentage = pct
    if samples: sc.eevee.taa_render_samples = samples
    preview(k, t)
    sc.render.image_settings.file_format = 'JPEG'; sc.render.image_settings.quality = 90
    try: sc.render.image_settings.media_type = 'IMAGE'
    except Exception: pass
    sc.render.filepath = path
    t0 = time.time(); bpy.ops.render.render(write_still=True)
    return time.time() - t0


if __name__ == '__main__' and '--' in sys.argv:
    args = sys.argv[sys.argv.index('--') + 1:]
    build()
    if args and args[0] == 'render':
        ks = [int(x) for x in args[1].split(',')]
        pct = int(args[2]) if len(args) > 2 else 100
        render_names(ks, pct)
    elif args and args[0] == 'bench':
        k, f0, f1 = int(args[1]), int(args[2]), int(args[3])
        q = [int(x) for x in args[4].split(',')] if len(args) > 4 else [12, 1, 1, 0]
        set_name(k); quality(q[0], q[1], q[2], q[3] if len(q) > 3 else 0, q[4] if len(q) > 4 else 100)
        sc = bpy.context.scene; sc.frame_start = f0; sc.frame_end = f1
        S['k'] = k
        outd = os.path.join(ROOT, 'bench'); os.makedirs(outd, exist_ok=True)
        try: sc.render.image_settings.media_type = 'IMAGE'
        except Exception: pass
        sc.render.image_settings.file_format = 'JPEG'; sc.render.image_settings.quality = 90
        sc.render.filepath = os.path.join(outd, f'n{k}_')
        tb = [time.time()]
        def post(scene, *a):
            tb.append(time.time()); print(f'IJ_FRAME {scene.frame_current} {tb[-1] - tb[-2]:.2f}s', flush=True)
        bpy.app.handlers.render_post.append(post)
        # make sure the handler offsets frames from the clip start (frame 1)
        sc.frame_start = f0
        bpy.ops.render.render(animation=True)
    elif args and args[0] == 'test':
        outd = os.path.join(ROOT, 'test'); os.makedirs(outd, exist_ok=True)
        for it in args[1:]:
            parts = it.split(':'); k, t = parts[0], parts[1]
            q = [int(x) for x in parts[2:]] if len(parts) > 2 else [12, 1, 1, 0]
            quality(q[0], q[1], q[2], q[3] if len(q) > 3 else 0, q[4] if len(q) > 4 else 100)
            dt = test_frame(int(k), float(t), os.path.join(outd, f'n{k}_{t}_' + '_'.join(map(str, q)) + '.jpg'))
            print(f'IJ_TEST {it} {dt:.2f}s', flush=True)
