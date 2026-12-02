"""Inspect and adapt the saved piano shape study to a copy of the current model.

Run with Blender in background, opening assets/.blend/toy-piano.blend and
passing the study .blend plus an output path after `--`. The inputs are read-only.
"""
import bpy
import sys
from mathutils import Vector
from mathutils.kdtree import KDTree

args = sys.argv[sys.argv.index('--') + 1:]
study_path, output_path = args[:2]
names = {
    'piano_backboard': 'SK_backboard', 'piano_backing': 'SK_backing',
    'piano_fronting': 'SK_fronting', 'piano_keyboard': 'SK_keyboard',
    'piano_keysFronting': 'SK_keysFronting', 'piano_midrail': 'SK_midrail',
    'piano_midrail.001': 'SK_midrail.001', 'piano_top': 'SK_top',
    'pedal_box': 'SK_bottom',
}
with bpy.data.libraries.load(study_path, link=False) as (source, target):
    selected = tuple(name for name in names if name in source.objects)
    target.objects = list(selected)
for source_name, obj in zip(selected, target.objects):
    if not obj or not obj.data.shape_keys:
        continue
    dest = bpy.data.objects.get(names[source_name])
    if not dest:
        print('MISSING', source_name, names[source_name], flush=True)
        continue
    basis = obj.data.shape_keys.key_blocks[0]
    original_keys = list(obj.data.shape_keys.key_blocks)[1:3]
    if len(original_keys) < 2:
        continue
    # The older study's basis is narrow; the current model is already wide.
    # Compare vertices in their expanded position, then reverse the old deltas.
    expanded = [basis.data[i].co + sum((key.data[i].co - basis.data[i].co for key in original_keys), Vector())
                for i in range(len(basis.data))]
    current = [v.co.copy() for v in dest.data.vertices]
    def bounds(points):
        return [(min(v[i] for v in points), max(v[i] for v in points)) for i in range(3)]
    old_bounds, new_bounds = bounds(expanded), bounds(current)
    def norm(point, axes):
        return Vector(tuple((point[i] - axes[i][0]) / max(axes[i][1] - axes[i][0], 1e-8) for i in range(3)))
    tree = KDTree(len(expanded))
    for i, point in enumerate(expanded):
        tree.insert(norm(point, old_bounds), i)
    tree.balance()
    if not dest.data.shape_keys:
        dest.shape_key_add(name='Basis')
    x_scale = (new_bounds[0][1] - new_bounds[0][0]) / max(old_bounds[0][1] - old_bounds[0][0], 1e-8)
    for source_key, label in zip(original_keys, ('Right contraction', 'Left contraction')):
        shape = dest.shape_key_add(name=label)
        for i, point in enumerate(current):
            _, nearest, _ = tree.find(norm(point, new_bounds))
            delta = source_key.data[nearest].co - basis.data[nearest].co
            shape.data[i].co.x = point.x - delta.x * x_scale
    print('ADAPTED', source_name, '->', dest.name, len(current), flush=True)

# Imported study objects are not part of the user's current model.
for obj in target.objects:
    if obj:
        bpy.data.objects.remove(obj, do_unlink=True)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=output_path)
if len(args) > 2:
    # Match the production export: helper boxes and alternate tablets in the
    # Blender file are outside the piano hierarchy and must not be rendered.
    bpy.ops.object.select_all(action='DESELECT')
    root = bpy.data.objects['Wooden Piano for Kids.001']
    for obj in bpy.context.scene.objects:
        ancestor = obj
        while ancestor and ancestor != root:
            ancestor = ancestor.parent
        if ancestor == root:
            obj.select_set(True)
    bpy.ops.export_scene.gltf(filepath=args[2], export_format='GLB', use_selection=True, export_animations=False, export_morph=True)
