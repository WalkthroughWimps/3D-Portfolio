"""Prepare nine independently rigged Hoplet button assemblies in Blender 4.5.

Open the original Hoplet.blend, open this script in Blender's Text Editor,
and choose Run Script. Use File > Save As to save a NEW .blend file. This
script never saves or overwrites the original file.

The 3x3 array becomes nine whole, unsplit button meshes and nine armatures.
Each armature exposes top_left, top_right, bottom_left and bottom_right
properties, each ranging from -1 (pressed) through 0 (frame-1 original height)
to +1 (stretched the same additional distance above the original height).
Change the properties on an armature in Object Properties > Custom Properties,
or animate them with keyframes. The original mesh and rig are hidden, not
removed. Remove the generated collection and unhide Cube.002 and Armature to
return to the original setup. Run once per opened file.
"""
import bpy
from mathutils import Matrix, Vector

COLLECTION_NAME = 'Hoplet Prepared Buttons'
SOURCE_NAME = 'Cube.002'
RIG_NAME = 'Armature'
QUADRANTS = (
    ('top_left', 'Bone_TL', 'BTN_Press_TL'),
    ('top_right', 'Bone_TR', 'BTN_Press_TR'),
    ('bottom_left', 'Bone_BL', 'BTN_Press_BL'),
    ('bottom_right', 'Bone_BR', 'BTN_Press_BR'),
)


def find_curves(action, bone_name):
    path = 'pose.bones["%s"].location' % bone_name
    curves = {curve.array_index: curve for curve in action.fcurves if curve.data_path == path}
    if not all(index in curves for index in (0, 1, 2)):
        raise RuntimeError('Missing position animation for %s in %s.' % (bone_name, action.name))
    return curves


def array_pitch(source, depsgraph):
    """Measure the one-assembly bounds used by the original array modifiers."""
    arrays = [modifier for modifier in source.modifiers if modifier.type == 'ARRAY']
    if len(arrays) != 2 or any(modifier.count != 3 or not modifier.use_relative_offset or
                               modifier.use_constant_offset or modifier.use_object_offset
                               for modifier in arrays):
        raise RuntimeError('Expected the original two 3-count relative array modifiers.')
    visibility = [modifier.show_viewport for modifier in arrays]
    try:
        for modifier in arrays:
            modifier.show_viewport = False
        bpy.context.view_layer.update()
        evaluated = source.evaluated_get(depsgraph)
        mesh = evaluated.to_mesh()
        try:
            minimum = Vector(tuple(min(vertex.co[axis] for vertex in mesh.vertices) for axis in range(3)))
            maximum = Vector(tuple(max(vertex.co[axis] for vertex in mesh.vertices) for axis in range(3)))
        finally:
            evaluated.to_mesh_clear()
        dims = maximum - minimum
        offsets = []
        for modifier in arrays:
            relative = modifier.relative_offset_displace
            local_offset = Vector((relative.x * dims.x, relative.y * dims.y, relative.z * dims.z))
            offsets.append(source.matrix_world.to_3x3() @ local_offset)
        return offsets
    finally:
        for modifier, visible in zip(arrays, visibility):
            modifier.show_viewport = visible
        bpy.context.view_layer.update()


def make_quadrant_drivers(rig, controls):
    for property_name, bone_name, curves in controls:
        bone = rig.pose.bones.get(bone_name)
        if not bone:
            raise RuntimeError('The copied armature is missing %s.' % bone_name)
        rig[property_name] = 0.0
        rig.id_properties_ui(property_name).update(min=-1.0, max=1.0, soft_min=-1.0, soft_max=1.0,
            description='-1 pressed; 0 original; +1 extra-tall player position')
        for axis in range(3):
            at_rest = curves[axis].evaluate(1.0)
            at_press = curves[axis].evaluate(4.0)
            driver = bone.driver_add('location', axis).driver
            driver.type = 'SCRIPTED'
            variable = driver.variables.new()
            variable.name = 'height'
            variable.type = 'SINGLE_PROP'
            variable.targets[0].id = rig
            variable.targets[0].data_path = '["%s"]' % property_name
            driver.expression = '%.12g + height * %.12g' % (at_rest, at_rest - at_press)


def main():
    source = bpy.data.objects.get(SOURCE_NAME)
    original_rig = bpy.data.objects.get(RIG_NAME)
    if not source or source.type != 'MESH' or not original_rig or original_rig.type != 'ARMATURE':
        raise RuntimeError('Open the original Hoplet.blend with Cube.002 and Armature.')
    if bpy.data.collections.get(COLLECTION_NAME):
        raise RuntimeError('Prepared buttons already exist; undo or remove the collection before rerunning.')
    controls = []
    for prop, bone, name in QUADRANTS:
        action = bpy.data.actions.get(name)
        if not action:
            raise RuntimeError('Missing original action ' + name)
        controls.append((prop, bone, find_curves(action, bone)))
    previous_frame = bpy.context.scene.frame_current
    bpy.context.scene.frame_set(1)
    bpy.context.view_layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    offsets = array_pitch(source, depsgraph)
    source_world, rig_world = source.matrix_world.copy(), original_rig.matrix_world.copy()
    collection = bpy.data.collections.new(COLLECTION_NAME)
    bpy.context.scene.collection.children.link(collection)
    for row in range(3):
        for col in range(3):
            number = row * 3 + col + 1
            translation = Matrix.Translation(offsets[0] * col + offsets[1] * row)
            rig = original_rig.copy()
            rig.data = original_rig.data.copy()
            rig.animation_data_clear()
            rig.name = 'Hoplet_Rig_%02d' % number
            collection.objects.link(rig)
            rig.matrix_world = translation @ rig_world
            mesh = source.copy()
            mesh.data = source.data.copy()
            mesh.animation_data_clear()
            mesh.name = 'Hoplet_Button_%02d' % number
            collection.objects.link(mesh)
            mesh.parent = rig
            mesh.matrix_parent_inverse = source.matrix_parent_inverse.copy()
            mesh.matrix_world = translation @ source_world
            for modifier in list(mesh.modifiers):
                if modifier.type == 'ARRAY':
                    mesh.modifiers.remove(modifier)
                elif modifier.type == 'ARMATURE':
                    modifier.object = rig
            mesh['hoplet_row'] = row + 1
            mesh['hoplet_column'] = col + 1
            make_quadrant_drivers(rig, controls)
    source.hide_set(True)
    source.hide_render = True
    original_rig.hide_set(True)
    original_rig.hide_render = True
    bpy.context.scene.frame_set(previous_frame)
    bpy.context.view_layer.update()
    print('HOPLET_PREPARED assemblies=9 armatures=9 quadrant_controls=36')
    print('Save As a new .blend file; the original array and armature remain hidden and intact.')


if __name__ == '__main__':
    main()
