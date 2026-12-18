"""Export the 993 Turbo (sack.sh graphite build) as a web GLB for Graphite City.

Run with Blender 5.x (the source .blend is never modified; everything happens in memory):

    Blender --background --disable-autoexec --python scripts/graphite-city/export_993_glb.py -- \
        --source <path>/993_turbo_scene.blend --out public/graphite-city/993-turbo

Source: the Graphite 3D workstream's 993 Turbo scene (993 Carrera S with the grafted Turbo wing and
engine lid; graft_993_turbo_wing.json). Model prep follows its look-dev config (lookdev_993_turbo.json)
except for the engine lid: the look-dev config hides the Carrera lid ("Boot") whole, but the grafted
Turbo lid is narrower and shorter than the Chassis aperture Boot closes, which left an open band into
the engine bay at the sides and bottom. Here Boot keeps its painted lid skin (its retractable spoiler,
badge and engine parts are dropped) and is clipped under the Turbo pedestal so the "Turbo" script sits
fully on it; an assertion checks the aperture is closed from the City's rear viewpoints. The roof
antenna mast is stripped above z 1.85 (source units). The source wheels are already straight.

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
    'hide': [],
    # Carrera S engine lid: keep the paint skin that closes the aperture; drop the retractable spoiler (all above
    # z 1.0), the badge and engine bits; clip the skin where it hides the grafted Turbo pedestal (it covered the
    # foot of the pedestal and the lower ~13 mm of the "Turbo" script), following the pedestal's shape.
    'trim': {'Boot': {'keep_materials': {'M_CarPaint_Max1'}, 'keep_below_z': 1.0, 'clip_in_front_of': 'TurboWing',
                      # the pedestal's rear face (x +-0.581, y 2.643..2.797, z 0.996..1.225) and the script on it
                      'clip_parts_in': {'x': (-0.6, 0.6), 'y': (2.6, 2.81), 'z': (0.99, 1.23)}}},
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
    # Licence plate objects (graphite-3d blender/add_plate.py), present only in the plate scene.
    'M_Plate': 'plate', 'M_PlateInk': 'black', 'M_PlateScript': 'trim',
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
for name, rule in MODEL['trim'].items():
    rule = {**rule, 'clip_in_front_of': objs[rule['clip_in_front_of']]} if 'clip_in_front_of' in rule else rule
    print('trimmed', name, C.trim_parts(objs[name], **rule))

# The engine-lid aperture must be closed: from the chase camera, the rear 3/4 (both sides) and a level rear view,
# every ray across the aperture (Chassis opening x +-0.70, z 0.93..1.25 at y 2.75) must first hit paint
# (or pass over the car into the sky: a hole would show the engine bay).
def assert_lid_closed(objs):
    m = 1 / C.WHEELBASE_M * 3.182  # metres -> source units (wheelbase 3.182)
    origins = [(0, 6.4 * m, 2.0 * m), (6.4 * m * .574, 6.4 * m * .819, 2.0 * m), (-6.4 * m * .574, 6.4 * m * .819, 2.0 * m), (0, 9.0, 1.05)]
    targets = [(-0.66 + 1.32 * i / 22, 2.75, 0.95 + 0.27 * j / 9) for i in range(23) for j in range(10)]
    bad = [h for h in C.first_hits(objs, origins, targets) if h[2] not in ('M_CarPaint_Max1', None)]
    assert not bad, f'engine-lid aperture open: {len(bad)} rays first hit {sorted({str(h[2]) for h in bad})}, e.g. {bad[:3]}'
    print('lid aperture closed:', len(origins) * len(targets), 'rays hit paint or sky')
assert_lid_closed([o for n, o in objs.items() if n not in MODEL['wheels']])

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
