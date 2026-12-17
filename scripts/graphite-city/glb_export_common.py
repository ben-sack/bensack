"""Shared Blender helpers for the Graphite City car GLB exporters (run inside Blender 5.x).

Contract (see docs/handoffs/graphite-city.md, "Car mesh"): metres, glTF Y-up, nose +Z, car-left +X,
origin on the ground under the wheelbase centre; one "body" node plus wheel_FL/FR/RL/RR pivoting at
their hubs; materials named by graphite class; no textures.

export_930_glb.py predates this module and keeps its own copy so its recorded export stays reproducible.
"""
import hashlib, json
from pathlib import Path
import bpy, bmesh
from mathutils import Vector, Matrix

WHEELBASE_M = 2.272  # 911 (930) and 993 share the 2272 mm wheelbase
CLASS_TONE = {'body': .78, 'glass': .55, 'chrome': .85, 'trim': .32, 'black': .12, 'lights': .8, 'lens': .7, 'rim': .7, 'rubber': .14, 'plate': .9}
AXES = 'glTF Y-up, metres; nose toward +Z, car left toward +X; origin = ground under the wheelbase centre'


def sha256(path): return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def bake(scene, hide):
    """Bake modifiers and world transforms of every visible mesh into new objects, then delete the originals.
    Deleting only after every bake keeps Mirror modifiers that use hidden objects as their centre intact."""
    dg = bpy.context.evaluated_depsgraph_get()
    originals = list(scene.objects)
    objs = {}
    for o in originals:
        if o.type != 'MESH' or o.name in hide: continue
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=False, depsgraph=dg)
        me.transform(o.matrix_world)
        n = bpy.data.objects.new(o.name + '_baked', me); scene.collection.objects.link(n)
        objs[o.name] = n
    for o in originals: bpy.data.objects.remove(o, do_unlink=True)
    return objs


def strip_verts_above(o, zmax):
    bm = bmesh.new(); bm.from_mesh(o.data)
    gone = [v for v in bm.verts if v.co.z > zmax]
    bmesh.ops.delete(bm, geom=gone, context='VERTS'); bm.to_mesh(o.data); bm.free()
    return len(gone)


def drop_material_faces(o, hidden):
    names = [m.name if m else '' for m in o.data.materials]
    if not names or not (set(names) & hidden): return
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if names[f.material_index] in hidden], context='FACES')
    bm.to_mesh(o.data); bm.free()


def mesh_hub(o):
    vs = [v.co for v in o.data.vertices]
    lo = Vector((min(v.x for v in vs), min(v.y for v in vs), min(v.z for v in vs)))
    hi = Vector((max(v.x for v in vs), max(v.y for v in vs), max(v.z for v in vs)))
    return (lo + hi) / 2, lo, hi


def tris(o): return sum(len(p.vertices) - 2 for p in o.data.polygons)


def decimate(o, ratio):
    if ratio >= 1: return
    m = o.modifiers.new('dec', 'DECIMATE'); m.ratio = ratio; m.use_collapse_triangulate = True
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    o.modifiers.clear(); old = o.data; o.data = me; bpy.data.meshes.remove(old)


def join(target, others):
    if not others: return target
    bpy.ops.object.select_all(action='DESELECT')
    for o in [target, *others]: o.select_set(True)
    bpy.context.view_layer.objects.active = target
    bpy.ops.object.join()
    return target


def wheel_nodes(wheels):
    """Move each wheel's origin to its hub (bounding-box centre) and name it by corner (Blender car space: nose -Y, left +X)."""
    meta = {'hubs': {}, 'tyreWidth': {}}
    for o in wheels:
        hub, lo, hi = mesh_hub(o)
        o.data.transform(Matrix.Translation(-hub)); o.location = hub
        o.name = 'wheel_' + ('F' if hub.y < 0 else 'R') + ('L' if hub.x > 0 else 'R')
        meta['hubs'][o.name] = [round(hub.x, 4), round(hub.y, 4), round(hub.z, 4)]
        meta.setdefault('tyreRadius', round((hi.z - lo.z) / 2, 4))
        meta['tyreWidth'][o.name] = round(hi.x - lo.x, 4)
    assert sorted(meta['hubs']) == ['wheel_FL', 'wheel_FR', 'wheel_RL', 'wheel_RR'], meta['hubs']
    return meta


def assign_classes(objects, class_map, default='trim'):
    mats, unmapped = {}, set()
    def cls_mat(c):
        if c not in mats:
            m = bpy.data.materials.new(c); m.use_nodes = True
            t = CLASS_TONE[c]; m.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value = (t, t, t, 1)
            mats[c] = m
        return mats[c]
    for o in objects:
        for i, slot in enumerate(o.material_slots):
            name = slot.material.name if slot.material else ''
            if name not in class_map: unmapped.add(name)
            o.material_slots[i].material = cls_mat(class_map.get(name, default))
        for poly in o.data.polygons: poly.use_smooth = True
    return mats, sorted(unmapped)


def export_glb(path, root_name, body, wheels):
    scene = bpy.context.scene
    root = bpy.data.objects.new(root_name, None); scene.collection.objects.link(root)
    for o in [body, *wheels]: o.parent = root
    bpy.ops.object.select_all(action='DESELECT')
    for o in [root, body, *wheels]: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(path), export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
                              export_texcoords=False, export_normals=True, export_materials='EXPORT', export_image_format='NONE',
                              export_animations=False, export_cameras=False, export_lights=False)


def manifest(*, vehicle_id, display_name, model, exporter, src_sha, scale, glb, body, wheels, meta, mats, extra=None):
    vs = [body.matrix_world @ v.co for v in body.data.vertices]
    h = meta['hubs']
    m = {
        'schemaVersion': 1, 'kind': 'graphite-city-vehicle', 'vehicleId': vehicle_id, 'displayName': display_name,
        'source': {'model': model, 'blendSha256': src_sha, 'exporter': exporter, 'blender': bpy.app.version_string},
        'axes': AXES, 'scaleFromSource': round(scale, 6), 'triangles': sum(tris(o) for o in [body, *wheels]),
        # Converted to glTF axes (x, z, -y).
        'hubs': {k: [v[0], v[2], -v[1]] for k, v in h.items()},
        'wheelbase': round(abs(h['wheel_FL'][1] - h['wheel_RL'][1]), 4),
        'trackFront': round(abs(h['wheel_FL'][0] - h['wheel_FR'][0]), 4), 'trackRear': round(abs(h['wheel_RL'][0] - h['wheel_RR'][0]), 4),
        'tyreRadius': meta['tyreRadius'],
        'extents': {'length': round(max(v.y for v in vs) - min(v.y for v in vs), 3), 'width': round(max(v.x for v in vs) - min(v.x for v in vs), 3),
                    'height': round(max(v.z for v in vs), 3), 'front': round(-min(v.y for v in vs), 3), 'rear': round(max(v.y for v in vs), 3)},
        'materials': sorted(mats), 'sha256': sha256(glb),
    }
    if extra: m.update(extra)
    return m


def write_manifest(out, m):
    (Path(out) / 'manifest.json').write_text(json.dumps(m, indent=1) + '\n')
    print('EXPORTED', json.dumps(m))
