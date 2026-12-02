"""Attach study morph deltas to a copy of the live Music GLB.

The live GLB remains the base, including its hierarchy, pose, materials and UVs.
Only POSITION morph attributes are copied from the adapted model. Vertices are
matched by local position because Blender may split vertices differently at UV
and normal seams; ambiguous or missing matches abort the export.
"""
import json
import math
import struct
import sys


def load(path):
    data = open(path, 'rb').read()
    magic, version, total = struct.unpack_from('<4sII', data)
    assert magic == b'glTF' and version == 2 and total == len(data)
    n, kind = struct.unpack_from('<I4s', data, 12)
    assert kind == b'JSON'
    model = json.loads(data[20:20 + n])
    offset = 20 + n
    length, kind = struct.unpack_from('<I4s', data, offset)
    assert kind == b'BIN\0'
    return model, bytearray(data[offset + 8:offset + 8 + length])


def vectors(model, binary, accessor_index):
    accessor = model['accessors'][accessor_index]
    assert accessor['componentType'] == 5126 and accessor['type'] == 'VEC3'
    points = [(0., 0., 0.)] * accessor['count']
    if 'bufferView' in accessor:
        view = model['bufferViews'][accessor['bufferView']]
        start = view.get('byteOffset', 0) + accessor.get('byteOffset', 0)
        stride = view.get('byteStride', 12)
        points = [struct.unpack_from('<3f', binary, start + i * stride) for i in range(accessor['count'])]
    if 'sparse' in accessor:
        sparse = accessor['sparse']
        indices, values = sparse['indices'], sparse['values']
        iv = model['bufferViews'][indices['bufferView']]
        vv = model['bufferViews'][values['bufferView']]
        ip = iv.get('byteOffset', 0) + indices.get('byteOffset', 0)
        vp = vv.get('byteOffset', 0) + values.get('byteOffset', 0)
        fmt = {5121: '<B', 5123: '<H', 5125: '<I'}[indices['componentType']]
        step = struct.calcsize(fmt)
        for i in range(sparse['count']):
            index = struct.unpack_from(fmt, binary, ip + i * step)[0]
            points[index] = struct.unpack_from('<3f', binary, vp + i * 12)
    return points


def write_vectors(model, binary, points):
    while len(binary) % 4:
        binary.append(0)
    offset = len(binary)
    for point in points:
        binary.extend(struct.pack('<3f', *point))
    view = len(model['bufferViews'])
    model['bufferViews'].append({'buffer': 0, 'byteOffset': offset, 'byteLength': len(points) * 12})
    accessor = len(model['accessors'])
    model['accessors'].append({'bufferView': view, 'componentType': 5126, 'count': len(points), 'type': 'VEC3'})
    return accessor


live, live_bin = load(sys.argv[1])
study, study_bin = load(sys.argv[2])
live_nodes = {n.get('name'): n for n in live['nodes'] if 'mesh' in n}
copied = []
for node in study['nodes']:
    if 'mesh' not in node or node.get('name') not in live_nodes:
        continue
    source_mesh = study['meshes'][node['mesh']]
    if not any(p.get('targets') for p in source_mesh['primitives']):
        continue
    destination = live['meshes'][live_nodes[node['name']]['mesh']]
    lookup = {}
    for primitive in source_mesh['primitives']:
        positions = vectors(study, study_bin, primitive['attributes']['POSITION'])
        targets = [vectors(study, study_bin, target['POSITION']) for target in primitive['targets']]
        for index, point in enumerate(positions):
            key = tuple(round(v, 6) for v in point)
            deltas = tuple(target[index] for target in targets)
            if key in lookup:
                assert all(math.dist(a, b) < 1e-5 for a, b in zip(lookup[key], deltas)), f'ambiguous morph {node["name"]}'
            lookup[key] = deltas
    for primitive in destination['primitives']:
        positions = vectors(live, live_bin, primitive['attributes']['POSITION'])
        values = []
        for point in positions:
            key = tuple(round(v, 6) for v in point)
            if key not in lookup:
                raise ValueError(f'No matching vertex for {node["name"]}: {key}')
            values.append(lookup[key])
        primitive['targets'] = [{'POSITION': write_vectors(live, live_bin, [value[i] for value in values])} for i in range(2)]
    destination['weights'] = [0, 0]
    destination.setdefault('extras', {})['targetNames'] = ['Right contraction', 'Left contraction']
    copied.append(node['name'])
live['buffers'][0]['byteLength'] = len(live_bin)
payload = json.dumps(live, separators=(',', ':')).encode()
payload += b' ' * (-len(payload) % 4)
live_bin.extend(b'\0' * (-len(live_bin) % 4))
total = 12 + 8 + len(payload) + 8 + len(live_bin)
with open(sys.argv[3], 'wb') as out:
    out.write(struct.pack('<4sII', b'glTF', 2, total))
    out.write(struct.pack('<I4s', len(payload), b'JSON'))
    out.write(payload)
    out.write(struct.pack('<I4s', len(live_bin), b'BIN\0'))
    out.write(live_bin)
print('Adapted live parts:', ', '.join(copied))
