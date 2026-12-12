"""Deterministic synthetic triangle, not a botanical measurement or master asset."""
import hashlib
import json
from pathlib import Path
import struct

ROOT = Path(__file__).resolve().parent
rows = [(0, 0, 0, 0, 0, 1, 0, 0), (1, 0, 0, 0, 0, 1, 1, 0), (0, 1, 0, 0, 0, 1, 0, 1)]
payload = b''.join(struct.pack('<8f', *row) for row in rows) + struct.pack('<3H', 0, 1, 2)
descriptor = {
    'schema': 'lc-core002-draft-mesh/1',
    'representation': 'synthetic-evaluated-snapshot',
    'definitionId': 'synthetic-example', 'organId': 'o-21', 'instanceId': 'fixture-instance-1',
    'sourceContract': {'pr': 581, 'sha': 'e65e89348d022281d7c821a9030f7ca08f14e9ef'},
    'coordinates': {'handedness': 'right', 'up': '+Y', 'front': '+Z', 'units': 'm',
                    'unitBasis': 'synthetic-test-input-not-measured', 'matrixStorage': 'column-major',
                    'sourceToLocal': [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]},
    'algorithm': {'id': 'synthetic-triangle', 'version': 1, 'dependencies': []},
    'buffer': {'byteLength': len(payload), 'byteOrder': 'little', 'sha256': hashlib.sha256(payload).hexdigest()},
    'vertexCount': 3,
    'attributes': {
        'position': {'type': 'float32', 'components': 3, 'byteOffset': 0, 'byteStride': 32, 'count': 3},
        'normal': {'type': 'float32', 'components': 3, 'byteOffset': 12, 'byteStride': 32, 'count': 3},
        'uv': {'type': 'float32', 'components': 2, 'byteOffset': 24, 'byteStride': 32, 'count': 3}},
    'indices': {'type': 'uint16', 'components': 1, 'byteOffset': 96, 'byteStride': 2, 'count': 3},
    'topology': {'primitive': 'triangles', 'winding': 'CCW', 'degeneratePolicy': 'reject'},
    'lifecycle': {'kind': 'static', 'topologyStable': True},
    'bounds': {'min': [0, 0, 0], 'max': [1, 1, 0]}}
ROOT.joinpath('mesh.bin').write_bytes(payload)
ROOT.joinpath('binary-layout-fixture.json').write_text(json.dumps(descriptor, indent=2) + '\n')
