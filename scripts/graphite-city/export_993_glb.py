"""Export the 993 Turbo (sack.sh graphite build) as a web GLB for Graphite City.

Run with Blender 5.x (the source .blend is never modified; everything happens in memory):

    Blender --background --disable-autoexec --python scripts/graphite-city/export_993_glb.py -- \
        --source <path>/993_turbo_scene.blend --out public/graphite-city/993-turbo

Source: the Graphite 3D workstream's 993 Turbo scene (993 Carrera S with the grafted Turbo wing and
engine lid; graft_993_turbo_wing.json). Model prep follows its look-dev config (lookdev_993_turbo.json):
the Carrera S engine lid ("Boot") is hidden in favour of the grafted TurboWing, and the roof antenna
mast is stripped above z 1.85 (source units). The source wheels are already straight.

Output (same contract as export_930_glb.py): glTF Y-up, metres, nose toward +Z, car left +X, origin on
the ground under the wheelbase centre; node "body" plus "wheel_FL/FR/RL/RR" (origins at the hubs);
materials named by graphite class; no textures.
"""
import argparse, sys
from pathlib import Path
import bpy
from mathutils import Vector, Matrix

sys.path.insert(0, str(Path(__file__).resolve().parent))
import glb_export_common as C

p = argparse.ArgumentParser()
p.add_argument('--source', required=True)
p.add_argument('--out', required=True)
p.add_argument('--max-tris', type=int, default=120000, help='decimate hidden-from-outside parts first, then heavy parts, above this')
a = p.parse_args(sys.argv[sys.argv.index('--') + 1:])
out = Path(a.out); out.mkdir(parents=True, exist_ok=True)

MODEL = {
    'hide': ['Boot'],                              # Carrera S lid + retractable spoiler, replaced by TurboWing
    'strip_verts_above': {'Chassis': 1.85},        # roof antenna mast; the roof crown reaches 1.85
    'wheels': ['WheelFL', 'WheelFR', 'WheelRL', 'WheelRR'],
    'inside': ['Interior', 'SteeringWheel', 'CalliperFL', 'CalliperFR', 'CalliperRL', 'CalliperRR', 'FendersChassisF', 'FendersChassisR'],
}
# Source material -> graphite class (lookdev_993_turbo.json).
CLASS = {
    'M_CarPaint_Max1': 'body', 'M_Chassis_Max1': 'black', 'M_Engine_Max1': 'black', 'M_Interior_Max1': 'black',
    'M_Glass_WindowFront_Low1': 'glass', 'M_Glass_WindowSurroundFront_Low1': 'glass',
    'M_GlassOpaque_Mirror_Max1': 'chrome', 'M_Opaque_ChromeSmooth_Max_004': 'chrome', 'M_Opaque_NickelRough_Max1': 'chrome',
    'M_Opaque_NickelSmooth_Max1': 'chrome', 'M_Badge_Max1': 'chrome',
    'M_Opaque_PlasticRoughBlack_Max1': 'trim', 'M_Opaque_PlasticSmoothBlack_Max1': 'trim',
    'M_LightBucket_Max1': 'lights',
    'M_LightGlassNormal_Clear_Low1': 'lens', 'M_LightGlassNormal_Orange_Low1': 'lens', 'M_LightGlassNormal_Red_Low1': 'lens',
    'M_Rim_Main_Max1': 'rim', 'M_RimBadge_Max1': 'rim',
    'PPorsche_911GT2_1993_Wheel1A_3D_3DWheel1A_Material1': 'rubber',
    'PPorsche_911GT2_1993_CallipersCalliperA_Zone_Material1': 'trim', 'PPorsche_911GT2_1993_CallipersCalliperBadgeA_Material1': 'trim',
    'Pphong2': 'trim',
}
HIDDEN = set()  # no sticker/helper materials in this scene

src = Path(a.source).resolve()
src_sha = C.sha256(src)
bpy.ops.wm.open_mainfile(filepath=str(src), load_ui=False)
scene = bpy.context.scene
objs = C.bake(scene, set(MODEL['hide']))
missing = [n for n in [*MODEL['wheels'], *MODEL['strip_verts_above'], *MODEL['inside']] if n not in objs]
assert not missing, missing
for name, zmax in MODEL['strip_verts_above'].items(): print('stripped', name, C.strip_verts_above(objs[name], zmax), 'verts')
for o in objs.values(): C.drop_material_faces(o, HIDDEN)

# Car space: wheelbase centre on the tyre-contact ground at the origin, metres (scale from the wheelbase).
hubs = {w: C.mesh_hub(objs[w]) for w in MODEL['wheels']}
ys = [h[0].y for h in hubs.values()]
front, rear = min(ys), max(ys)
ground = min(h[1].z for h in hubs.values())
pivot = Vector((0.0, (front + rear) / 2, ground))
s = C.WHEELBASE_M / (rear - front)
X = Matrix.Scale(s, 4) @ Matrix.Translation(-pivot)
for o in objs.values(): o.data.transform(X)

wheels = [objs.pop(w) for w in MODEL['wheels']]
parts = sorted(objs.values(), key=lambda o: -C.tris(o))
total = lambda: sum(C.tris(o) for o in [*parts, *wheels])
print('baked triangles', total())
# Over budget: halve what's seen only through glass or wheel arches first, then the heaviest body parts.
if total() > a.max_tris:
    for name in MODEL['inside']: C.decimate(objs[name], .5)
for o in parts:
    if total() <= a.max_tris: break
    if C.tris(o) > 3000: C.decimate(o, .5)
body = C.join(parts[0], parts[1:]); body.name = 'body'

meta = C.wheel_nodes(wheels)
for k, (x, y, z) in meta['hubs'].items():
    assert abs(abs(y) - C.WHEELBASE_M / 2) < 1e-3 and abs(x) > .5 and z > .25, (k, x, y, z)
mats, unmapped = C.assign_classes([body, *wheels], CLASS)
assert not unmapped, unmapped

glb = out / 'car.glb'
C.export_glb(glb, 'car993', body, wheels)
C.write_manifest(out, C.manifest(
    vehicle_id='993-turbo', display_name='Porsche 911 Turbo (993)', model='993 Turbo, sack.sh graphite build',
    exporter='scripts/graphite-city/export_993_glb.py', src_sha=src_sha, scale=s, glb=glb, body=body, wheels=wheels, meta=meta, mats=mats))
