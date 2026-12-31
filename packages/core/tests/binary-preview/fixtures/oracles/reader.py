"""Independent standard-library reader for the draft fixture subset only."""
import hashlib
import json
import math
import struct
import sys


def require(condition, field):
    if not condition:
        raise ValueError('invalid ' + field)


def fields(value, expected, label):
    require(isinstance(value, dict) and set(value) == set(expected.split()), label)


def integer(value):
    # JSON has numbers, not separate integer/float token types. Match Node's
    # parsed-number semantics; check the bound before conversion or iteration.
    return (type(value) in (int, float) and abs(value) <= 9007199254740991
            and math.isfinite(value) and value == math.trunc(value))


def read_snapshot(d, payload):
    fields(d, 'schema representation definitionId organId instanceId sourceContract coordinates algorithm buffer vertexCount attributes indices topology lifecycle bounds', 'descriptor fields')
    require(d['schema'] == 'lc-core002-draft-mesh/1', 'schema (unsupported; no implicit migration)')
    require(d['representation'] == 'synthetic-evaluated-snapshot', 'representation')
    for name in ['definitionId', 'organId', 'instanceId']:
        value = d[name]
        require(isinstance(value, str) and bool(value) and all(c in 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-' for c in value), name)
    fields(d['sourceContract'], 'pr sha', 'sourceContract')
    require(integer(d['sourceContract']['pr']) and d['sourceContract']['pr'] == 581 and d['sourceContract']['sha'] == 'e65e89348d022281d7c821a9030f7ca08f14e9ef', 'sourceContract pin')
    c = d['coordinates']
    fields(c, 'handedness up front units unitBasis matrixStorage sourceToLocal', 'coordinates')
    expected = dict(handedness='right', up='+Y', front='+Z', units='m', unitBasis='synthetic-test-input-not-measured', matrixStorage='column-major')
    for key, value in expected.items():
        require(c[key] == value, 'coordinates.' + key)
    matrix = c['sourceToLocal']
    require(isinstance(matrix, list) and all(type(x) in (int, float) for x in matrix) and matrix == [1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1], 'source transform (only identity supported in fixture)')
    a = d['algorithm']
    fields(a, 'id version dependencies', 'algorithm')
    require(a['id'] == 'synthetic-triangle' and integer(a['version']) and a['version'] == 1 and a['dependencies'] == [], 'algorithm provenance')
    b = d['buffer']
    fields(b, 'byteLength byteOrder sha256', 'buffer')
    require(isinstance(payload, bytes) and 0 < len(payload) <= 1048576, 'buffer size')
    require(integer(b['byteLength']) and b['byteLength'] == len(payload) and b['byteOrder'] == 'little', 'buffer length/byteOrder')
    digest = hashlib.sha256(payload).hexdigest()
    require(b['sha256'] == digest, 'buffer checksum')
    count = d['vertexCount']
    require(integer(count) and 3 <= count <= 10000, 'vertexCount')
    fields(d['attributes'], 'position normal uv', 'attributes')
    t = d['topology']
    fields(t, 'primitive winding degeneratePolicy', 'topology')
    require(t['primitive'] == 'triangles' and t['winding'] == 'CCW' and t['degeneratePolicy'] in ['reject', 'allow'], 'topology')
    fields(d['lifecycle'], 'kind topologyStable', 'lifecycle')
    require(d['lifecycle']['kind'] == 'static' and d['lifecycle']['topologyStable'] is True, 'lifecycle (morph/cache unsupported)')
    fields(d['bounds'], 'min max', 'bounds')
    used = set()

    def decode(view, kind, components, expected_count, label):
        fields(view, 'type components byteOffset byteStride count', label + ' fields')
        require(view['type'] == kind and integer(view['components']) and view['components'] == components, label + ' type/components')
        n = view['count']
        require(integer(n) and 0 < n <= 30000 and (expected_count is None or n == expected_count), label + ' count')
        n = int(n)
        size, code = (4, 'f') if kind == 'float32' else (2, 'H')
        offset, stride = view['byteOffset'], view['byteStride']
        require(integer(offset) and offset >= 0 and offset % size == 0, label + '.byteOffset')
        require(integer(stride) and stride >= 0 and stride % size == 0, label + '.byteStride')
        require(stride >= components*size and offset + (n-1)*stride + components*size <= len(payload), label + ' layout')
        offset, stride = int(offset), int(stride)
        rows = []
        for i in range(n):
            start = offset + i*stride
            span = set(range(start, start + size*components))
            require(not used.intersection(span), label + ' overlap')
            used.update(span)
            row = list(struct.unpack_from('<' + code*components, payload, start))
            require(all(math.isfinite(x) for x in row), label + ' nonfinite')
            rows.append(row)
        return rows

    positions = decode(d['attributes']['position'], 'float32', 3, count, 'position')
    normals = decode(d['attributes']['normal'], 'float32', 3, count, 'normal')
    uv = decode(d['attributes']['uv'], 'float32', 2, count, 'uv')
    indices = [x[0] for x in decode(d['indices'], 'uint16', 1, None, 'indices')]
    require(len(used) == len(payload), 'undeclared buffer bytes')
    require(len(indices) % 3 == 0 and all(i < count for i in indices), 'indices range/count')
    require(all(abs(math.sqrt(sum(x*x for x in n))-1) <= 1e-6 for n in normals), 'normal length')
    low = [min(p[k] for p in positions) for k in range(3)]
    high = [max(p[k] for p in positions) for k in range(3)]
    require(d['bounds']['min'] == low and d['bounds']['max'] == high and all(type(x) in (int, float) for side in [d['bounds']['min'], d['bounds']['max']] for x in side), 'bounds')
    degenerates = 0
    for start in range(0, len(indices), 3):
        ids = indices[start:start+3]
        p, q, r = (positions[i] for i in ids)
        u, v = [q[k]-p[k] for k in range(3)], [r[k]-p[k] for k in range(3)]
        cross = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]]
        if math.sqrt(sum(x*x for x in cross)) <= 1e-12:
            degenerates += 1
            require(t['degeneratePolicy'] == 'allow', 'undeclared degeneracy')
        else:
            require(all(sum(cross[k]*normals[i][k] for k in range(3)) > 0 for i in ids), 'normal/winding')
    return dict(schema=d['schema'], definitionId=d['definitionId'], organId=d['organId'], instanceId=d['instanceId'], vertexCount=count, indexCount=len(indices), coordinates=c, payloadSha256=digest, positions=positions, normals=normals, uv=uv, indices=indices, degenerateTriangles=degenerates)


if __name__ == '__main__':
    try:
        # Match JSON.parse for every numeric token, including large integer
        # bounds and signed zero. Field validators still reject booleans,
        # overflow and unsafe layout/count values before indexing.
        data = json.load(sys.stdin, parse_int=float, parse_float=float)
        result = read_snapshot(data['descriptor'], bytes.fromhex(data['payload']))
        print(json.dumps({'snapshot': result}, allow_nan=False))
    except (ValueError, KeyError, TypeError, OverflowError) as error:
        print(json.dumps({'error': str(error)}))
        sys.exit(1)
