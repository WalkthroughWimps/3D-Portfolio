"""Export the user's shape-key study as a standalone tester asset."""
import bpy
import sys
import re
from mathutils import Vector

# The study animation is a reference. The tester drives the shapes itself.
for obj in bpy.data.objects:
    obj.animation_data_clear()
    if obj.type == 'MESH' and re.match(r'^\d{3}_', obj.name):
        # The study was saved mid-animation, with many keys scaled to zero.
        obj.scale = (1, 1, 1)
    if obj.type == 'MESH' and obj.data.shape_keys:
        obj.data.shape_keys.animation_data_clear()
        for shape in obj.data.shape_keys.key_blocks:
            shape.value = 0

# The study's key group is wider than the body. Fit the source keys to the
# keyboard in this export only; keep the source .blend untouched.
keys = [o for o in bpy.data.objects if o.type == 'MESH' and re.match(r'^\d{3}_', o.name)]
group = bpy.data.objects.get('piano_keys')
keyboard = bpy.data.objects.get('piano_keyboard')
def world_x_bounds(objects):
    values = [(o.matrix_world @ Vector(corner)).x for o in objects for corner in o.bound_box]
    return min(values), max(values)
if group and keyboard and keys:
    bpy.context.view_layer.update()
    lo, hi = world_x_bounds(keys)
    target_lo, target_hi = world_x_bounds([keyboard])
    group.scale.x *= (target_hi - target_lo) / (hi - lo)
    bpy.context.view_layer.update()
    lo, hi = world_x_bounds(keys)
    offset = (target_lo + target_hi - lo - hi) / 2
    group.location += group.parent.matrix_world.inverted().to_3x3() @ Vector((offset, 0, 0))

bpy.ops.export_scene.gltf(
    filepath=sys.argv[-1],
    export_format='GLB', export_animations=False, export_morph=True,
)
