"""나무 경량화(잎이 삼각형 낱장으로 흩어진 고폴리 나무용).
잎 삼각형을 1/KEEP 만 남기고 GROW 배로 키워 밀도를 유지하고, 텍스처 대신 정점 색(줄기 갈색, 잎 초록 변화)으로 칠해 변형 N개를 만든다.
텍스처 UV가 불확실하거나 용량/성능이 문제일 때 쓴다.
사용법:
  blender -b --python thin_leaves.py -- --in <나무.fbx|glb> --out-dir <폴더> [--keep 10] [--grow 3.0] [--variants 3] [--name tree]
결과: <폴더>/<name>_v1.glb ... (KEEP=10, GROW=3 이면 원래 1.5만 삼각형 → 약 3천). 콘솔 TREE 줄에 삼각형 수.
잎 재질은 이름에 leaf/leaves/foliage 가 든 것, 없으면 면이 가장 많은 재질로 본다.
"""
import bpy, bmesh, random, os, re, sys, collections

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
o = {'in': None, 'out-dir': '.', 'keep': 10, 'grow': 3.0, 'variants': 3, 'name': 'tree'}
for i in range(0, len(argv) - 1, 2):
    k = argv[i][2:]
    o[k] = type(o[k])(argv[i + 1]) if o.get(k) is not None else argv[i + 1]
if not o['in']:
    raise SystemExit('--in <파일> 이 필요합니다')
os.makedirs(o['out-dir'], exist_ok=True)
lin = lambda c: tuple(x ** 2.2 for x in c)

for variant in range(1, o['variants'] + 1):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    ext = os.path.splitext(o['in'])[1].lower()
    (bpy.ops.import_scene.fbx if ext == '.fbx' else bpy.ops.import_scene.gltf)(filepath=o['in'])
    src = max((x for x in bpy.data.objects if x.type == 'MESH'), key=lambda x: len(x.data.polygons))
    mats = [m.name if m else '' for m in src.data.materials]
    cnt = collections.Counter(p.material_index for p in src.data.polygons)
    leaf = next((i for i, n in enumerate(mats) if re.search('leaf|leaves|foliage', n, re.I)), None)
    if leaf is None:
        leaf = cnt.most_common(1)[0][0]
    sb = bmesh.new()
    sb.from_mesh(src.data)
    sb.transform(src.matrix_world)
    sb.faces.ensure_lookup_table()
    zs = [v.co.z for v in sb.verts]
    z0, z1 = min(zs), max(zs)
    rnd = random.Random(variant * 7919)
    nb = bmesh.new()
    col = nb.loops.layers.float_color.new('Col')
    vmap = {}
    nt = nl = 0
    for f in sb.faces:
        if len(f.verts) != 3:
            continue
        cen = f.calc_center_median()
        h = (cen.z - z0) / max(1e-6, z1 - z0)
        if f.material_index != leaf:                   # 줄기/가지: 그대로
            vs = []
            for v in f.verts:
                if v.index not in vmap:
                    vmap[v.index] = nb.verts.new(v.co.copy())
                vs.append(vmap[v.index])
            try:
                nf = nb.faces.new(vs)
            except ValueError:
                continue
            k = 0.85 + 0.3 * rnd.random()
            c = lin((0.33 * k, 0.25 * k, 0.18 * k))
            nt += 1
        else:                                          # 잎: 솎고 키움
            if rnd.randrange(o['keep']) != 0:
                continue
            try:
                nf = nb.faces.new([nb.verts.new(cen + (v.co - cen) * o['grow']) for v in f.verts])
            except ValueError:
                continue
            g = 0.75 + 0.5 * rnd.random()
            lt = 0.85 + 0.4 * h
            c = lin((min(1, 0.26 * g * lt), min(1, 0.55 * g * lt), min(1, 0.20 * g * lt)))
            nl += 1
        nf.smooth = False
        for l in nf.loops:
            l[col] = (c[0], c[1], c[2], 1.0)
    nb.normal_update()
    me = bpy.data.meshes.new('t%d' % variant)
    nb.to_mesh(me)
    nb.free()
    sb.free()
    ob = bpy.data.objects.new('t%d' % variant, me)
    bpy.context.collection.objects.link(ob)
    mat = bpy.data.materials.new('TreeMat')
    mat.use_nodes = True
    ca = mat.node_tree.nodes.new('ShaderNodeVertexColor')
    ca.layer_name = 'Col'
    bsdf = mat.node_tree.nodes['Principled BSDF']
    mat.node_tree.links.new(ca.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.9
    me.materials.append(mat)
    for x in list(bpy.data.objects):
        if x is not ob:
            bpy.data.objects.remove(x)
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    path = os.path.join(o['out-dir'], '%s_v%d.glb' % (o['name'], variant))
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True)
    print('TREE', variant, 'trunk tris', nt, 'leaf tris', nl, round(os.path.getsize(path) / 1024), 'KB')
