"""Blender 헤드리스 변환기: 어떤 3D 파일이든 glb로 바꾸면서 (선택) 가공한다.
swap.mjs 는 glb/fbx/obj 등을 직접 읽지만, 아래 경우엔 이 스크립트로 먼저 가공한 glb 를 --asset 으로 넣는다.
  - 통짜 장면(여러 모델이 한 파일)을 모델 하나씩 분리하고 싶을 때  → --split
  - 텍스처가 너무 커서(수십 MB) HTML이 비대해질 때                  → --max-px 512~1024 (JPEG로 재압축)
  - 바퀴가 차체 좌표에 구워져 있어(피벗=차 중심) 굴리면 엉뚱하게 돌 때 → --wheel-pivot
사용법 (Blender 경로는 PC마다 다름; Windows 예):
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --python convert.py -- \
      --out-dir <출력폴더> [--max-px 1024] [--jpeg 80] [--split] [--wheel-pivot] <입력1> <입력2> ...
출력: 입력마다 <이름>.glb (--split 이면 <이름>_<번호>.glb 여러 개). 콘솔에 삼각형/크기/용량 요약이 INFO 줄로 나온다.
"""
import bpy, os, sys, mathutils

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
opt = {'out-dir': '.', 'max-px': 1024, 'jpeg': 80, 'split': False, 'wheel-pivot': False}
files = []
i = 0
while i < len(argv):
    a = argv[i]
    if a in ('--out-dir', '--max-px', '--jpeg'):
        k = a[2:]
        opt[k] = argv[i + 1] if k == 'out-dir' else int(argv[i + 1])
        i += 2
    elif a in ('--split', '--wheel-pivot'):
        opt[a[2:]] = True
        i += 1
    else:
        files.append(a)
        i += 1
os.makedirs(opt['out-dir'], exist_ok=True)


def load(path):
    ext = os.path.splitext(path)[1].lower()
    if ext == '.fbx':
        bpy.ops.import_scene.fbx(filepath=path)
    elif ext in ('.glb', '.gltf'):
        bpy.ops.import_scene.gltf(filepath=path)
    elif ext == '.obj':
        bpy.ops.wm.obj_import(filepath=path)
    elif ext == '.blend':
        bpy.ops.wm.open_mainfile(filepath=path)
    else:
        raise SystemExit('지원하지 않는 형식: ' + ext)


def tri_count(objs):
    return sum(len(p.vertices) - 2 for o in objs for p in o.data.polygons)


for src in files:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    load(src)
    stem = os.path.splitext(os.path.basename(src))[0].replace(' ', '_')

    for im in bpy.data.images:                       # 텍스처 축소(긴 변 기준)
        w, h = im.size
        if max(w, h) > opt['max-px']:
            k = opt['max-px'] / max(w, h)
            im.scale(max(1, int(w * k)), max(1, int(h * k)))

    meshes = sorted([o for o in bpy.data.objects if o.type == 'MESH'], key=lambda o: o.name)

    if opt['wheel-pivot']:                           # 바퀴 메시의 피벗을 바퀴 중심으로(월드 위치는 유지)
        for o in meshes:
            if 'wheel' in o.name.lower() or 'tire' in o.name.lower():
                o.data = o.data.copy()
                c = sum((mathutils.Vector(v) for v in o.bound_box), mathutils.Vector()) / 8
                mw = o.matrix_world.copy()
                o.data.transform(mathutils.Matrix.Translation(-c))
                o.matrix_world = mw @ mathutils.Matrix.Translation(c)

    kw = dict(export_format='GLB', export_image_format='JPEG', export_jpeg_quality=opt['jpeg'], export_yup=True)
    if opt['split']:
        for o in meshes:                             # 부모 변환을 굽고 분리해야 위치/크기가 보존된다
            mw = o.matrix_world.copy()
            o.parent = None
            o.matrix_world = mw
        n = 0
        for o in meshes:
            if not o.data.polygons:
                continue                             # 빈 메시 건너뜀
            n += 1
            bpy.ops.object.select_all(action='DESELECT')
            o.select_set(True)
            bpy.context.view_layer.objects.active = o
            path = os.path.join(opt['out-dir'], '%s_%d.glb' % (stem, n))
            bpy.ops.export_scene.gltf(filepath=path, use_selection=True, **kw)
            d = o.dimensions
            print('INFO', os.path.basename(path), o.name, 'tris', tri_count([o]), 'dims %.1f %.1f %.1f' % (d.x, d.y, d.z), round(os.path.getsize(path) / 1048576, 2), 'MB')
    else:
        path = os.path.join(opt['out-dir'], stem + '.glb')
        bpy.ops.export_scene.gltf(filepath=path, **kw)
        print('INFO', os.path.basename(path), 'meshes', len(meshes), 'tris', tri_count(meshes), round(os.path.getsize(path) / 1048576, 2), 'MB')
