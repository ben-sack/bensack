"""Export the CC0 1975 Porsche 911 (930) Turbo stand-in as a web GLB for Graphite City.

Run with Blender 5.x (the source .blend is never modified; everything happens in memory):

    Blender --background --disable-autoexec --python scripts/graphite-city/export_930_glb.py -- \
        --source <path>/911_scene.blend --out public/graphite-city/930-turbo

Source: "Free 1975 Porsche 911 (930) Turbo" by Lionsharp Studios, CC0 (see the Graphite 3D
workstream's PROVENANCE.md). Model prep follows that workstream's look-dev config
(lookdev_930.json): the same hidden objects, stray-vertex strip and straightened front wheels.

Output (glTF Y-up, metres, nose toward +Z, wheelbase centre on the ground at the origin):
    car.glb        node "body" plus "wheel_FL/FR/RL/RR" (origins at the hubs); materials are named by
                   graphite class (body, glass, chrome, trim, black, lights, lens, rim, rubber, plate);
                   no textures (the site shades by class).
    manifest.json  geometry for the vehicle model: wheelbase, track, tyre radius, hubs, extents.
"""
import argparse, hashlib, json, sys
from pathlib import Path
import bpy, bmesh
from mathutils import Vector, Matrix

p = argparse.ArgumentParser()
p.add_argument('--source', required=True)
p.add_argument('--out', required=True)
p.add_argument('--body-ratio', type=float, default=.26, help='decimation ratio for heavy body parts')
p.add_argument('--wheel-ratio', type=float, default=.3)
a = p.parse_args(sys.argv[sys.argv.index('--') + 1:])
out = Path(a.out); out.mkdir(parents=True, exist_ok=True)

WHEELBASE_M = 2.272  # 911 (930) and 993 share the 2272 mm wheelbase
MODEL = {
    'hide': ['Plane.015', 'Cylinder.006', 'Plane.005', 'Circle.000'],  # shadow plane, mast antenna, air freshener, clear-coat shell
    'strip_verts_above': {'Cylinder.002': 1.9},                        # antenna tip merged into a plastics mesh
    'unsteer': ['Circle.037', 'Circle.051', 'Circle.048'],             # source front wheels are steered ~18.5°
    'wheels': {'Circle.037': None, 'Circle.051': None, 'Circle.038': None, 'Circle.050': None},
    'attach': {'Circle.048': 'Circle.051'},                            # valve cap rides its wheel
    'ground_pivot': (0.0, -0.382, 0.117),
}
CLASS = {'paint': 'body', 'glass': 'glass', '930_chromes': 'chrome', '930_plastics': 'trim', '_black': 'black',
         '930_lights': 'lights', '930_lights_refraction': 'lens', '930_rim': 'rim', '930_tire': 'rubber', 'plate': 'plate'}
HIDDEN = {'coat', '930_stickers', '930_wunderbaum'}
TONE = {'body': .78, 'glass': .55, 'chrome': .85, 'trim': .32, 'black': .12, 'lights': .8, 'lens': .7, 'rim': .7, 'rubber': .14, 'plate': .9}

src = Path(a.source).resolve()
src_sha = hashlib.sha256(src.read_bytes()).hexdigest()
bpy.ops.wm.open_mainfile(filepath=str(src), load_ui=False)
scene = bpy.context.scene
for name in MODEL['unsteer']: scene.objects[name].rotation_euler.z = 0.0
bpy.context.view_layer.update()

# Bake modifiers and world transforms into plain meshes; drop faces of hidden materials.
# Hidden and non-mesh objects are removed only after every bake: some Mirror modifiers use
# them as their mirror centre (Cube.007 -> Circle.000, Plane.009 -> Circle.040).
dg = bpy.context.evaluated_depsgraph_get()
pivot = Vector(MODEL['ground_pivot']); s = None
originals = list(scene.objects)
keep = [o for o in originals if o.type == 'MESH' and o.name not in MODEL['hide']]
objs = {}
for o in keep:
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=False, depsgraph=dg)
    me.transform(o.matrix_world)
    n = bpy.data.objects.new(o.name + '_baked', me); scene.collection.objects.link(n)
    objs[o.name] = n
for o in originals: bpy.data.objects.remove(o, do_unlink=True)
for name, zmax in MODEL['strip_verts_above'].items():
    o = objs[name]; bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z > zmax], context='VERTS'); bm.to_mesh(o.data); bm.free()
for o in objs.values():
    bm = bmesh.new(); bm.from_mesh(o.data)
    names = [m.name if m else '' for m in o.data.materials]
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if names and names[f.material_index] in HIDDEN], context='FACES')
    bm.to_mesh(o.data); bm.free()

# Car space: wheelbase centre on the ground at the origin, metres (scale from the wheelbase).
hubs = {w: sum((objs[w].data.vertices[i].co for i in range(len(objs[w].data.vertices))), Vector()) / len(objs[w].data.vertices) for w in MODEL['wheels']}
ys = sorted({round(h.y, 3) for h in hubs.values()})
s = WHEELBASE_M / abs(ys[-1] - ys[0])
X = Matrix.Scale(s, 4) @ Matrix.Translation(-pivot)
for o in objs.values(): o.data.transform(X)

def decimate(o, ratio):
    if ratio >= 1 or len(o.data.polygons) < 1500: return
    m = o.modifiers.new('dec', 'DECIMATE'); m.ratio = ratio; m.use_collapse_triangulate = True
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    o.modifiers.clear(); old = o.data; o.data = me; bpy.data.meshes.remove(old)

def join(target, others):
    bpy.ops.object.select_all(action='DESELECT')
    for o in [target, *others]: o.select_set(True)
    bpy.context.view_layer.objects.active = target
    bpy.ops.object.join()
    return target

for child, owner in MODEL['attach'].items(): join(objs[owner], [objs.pop(child)])
wheels = {w: objs.pop(w) for w in MODEL['wheels']}
heavy = sorted(objs.values(), key=lambda o: -len(o.data.polygons))
for o in heavy:
    n = len(o.data.polygons)
    decimate(o, a.body_ratio if n > 20000 else .5 if n > 3000 else 1)
body = join(heavy[0], heavy[1:]); body.name = 'body'

meta = {'hubs': {}}
for w, o in wheels.items():
    decimate(o, a.wheel_ratio)
    vs = [v.co for v in o.data.vertices]
    lo = Vector((min(v.x for v in vs), min(v.y for v in vs), min(v.z for v in vs))); hi = Vector((max(v.x for v in vs), max(v.y for v in vs), max(v.z for v in vs)))
    hub = (lo + hi) / 2
    o.data.transform(Matrix.Translation(-hub)); o.location = hub
    # Blender car space: nose -Y, car's left +X.
    o.name = 'wheel_' + ('F' if hub.y < 0 else 'R') + ('L' if hub.x > 0 else 'R')
    meta['hubs'][o.name] = [round(hub.x, 4), round(hub.y, 4), round(hub.z, 4)]
    meta.setdefault('tyreRadius', round((hi.z - lo.z) / 2, 4))
    meta.setdefault('tyreWidth', {})[o.name] = round(hi.x - lo.x, 4)

# Graphite classes replace the source materials (no textures are exported).
mats = {}
def cls_mat(c):
    if c not in mats:
        m = bpy.data.materials.new(c); m.use_nodes = True
        b = m.node_tree.nodes.get('Principled BSDF'); t = TONE[c]; b.inputs['Base Color'].default_value = (t, t, t, 1)
        mats[c] = m
    return mats[c]
for o in [body, *wheels.values()]:
    for i, slot in enumerate(o.material_slots):
        src_name = slot.material.name if slot.material else ''
        o.material_slots[i].material = cls_mat(CLASS.get(src_name, 'trim'))
    for poly in o.data.polygons: poly.use_smooth = True

root = bpy.data.objects.new('car930', None); scene.collection.objects.link(root)
for o in [body, *wheels.values()]: o.parent = root
bpy.ops.object.select_all(action='DESELECT')
for o in [root, body, *wheels.values()]: o.select_set(True)
glb = out / 'car.glb'
bpy.ops.export_scene.gltf(filepath=str(glb), export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
                          export_texcoords=False, export_normals=True, export_materials='EXPORT', export_image_format='NONE',
                          export_animations=False, export_cameras=False, export_lights=False)

vs = [body.matrix_world @ v.co for v in body.data.vertices]
tris = sum(len(p.vertices) - 2 for o in [body, *wheels.values()] for p in o.data.polygons)
h = meta['hubs']
manifest = {
    'schemaVersion': 1, 'kind': 'graphite-city-vehicle', 'vehicleId': '930-turbo', 'displayName': 'Porsche 911 Turbo (930), stand-in',
    'source': {'model': 'Free 1975 Porsche 911 (930) Turbo by Lionsharp Studios, CC0', 'blendSha256': src_sha,
               'exporter': 'scripts/graphite-city/export_930_glb.py', 'blender': bpy.app.version_string},
    'axes': 'glTF Y-up, metres; nose toward +Z, car left toward +X; origin = ground under the wheelbase centre',
    'scaleFromSource': round(s, 6), 'triangles': tris,
    # Converted to glTF axes (x, z, -y).
    'hubs': {k: [v[0], v[2], -v[1]] for k, v in h.items()},
    'wheelbase': round(abs(h['wheel_FL'][1] - h['wheel_RL'][1]), 4),
    'trackFront': round(abs(h['wheel_FL'][0] - h['wheel_FR'][0]), 4), 'trackRear': round(abs(h['wheel_RL'][0] - h['wheel_RR'][0]), 4),
    'tyreRadius': meta['tyreRadius'],
    'extents': {'length': round(max(v.y for v in vs) - min(v.y for v in vs), 3), 'width': round(max(v.x for v in vs) - min(v.x for v in vs), 3),
                'height': round(max(v.z for v in vs), 3), 'front': round(-min(v.y for v in vs), 3), 'rear': round(max(v.y for v in vs), 3)},
    'materials': sorted(mats), 'sha256': hashlib.sha256(glb.read_bytes()).hexdigest(),
}
(out / 'manifest.json').write_text(json.dumps(manifest, indent=1) + '\n')
print('EXPORTED', json.dumps(manifest))
