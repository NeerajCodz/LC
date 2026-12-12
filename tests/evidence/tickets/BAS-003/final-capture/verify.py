"""Verify this immutable receipt's integrity, not biological/visual acceptance."""
import hashlib
import json
import math
from pathlib import Path
import re
import struct
import subprocess
import zlib
from evidence import FROZEN, git_bytes, validate_existing

ORIGINALS = {
    'rose': ('700e9f1a2ff640321d1aedb4007f6a60ccb8e8e35c3544f503cbe103370fe2ff', 329580),
    'borage': ('41efffce53fe78679cb70b0c5eaadcba94314963c0ab31566e50c9977f587636', 376900),
}
VIEWS = [('Front · full', 0, 1, False), ('Side · full', math.pi/2, 1, False),
         ('45° · full', math.pi/4, 1, False), ('Macro · full', 0, 1, True),
         ('Front · bud', 0, 0, False), ('Front · half', 0, .5, False),
         ('Side · bud', math.pi/2, 0, False)]
STDOUT_SHA = 'c39933f9201966e2b52ffa7f1a4a791bb378f3c7de0019e4205482a4e2ea21e9'


def require(condition, message):
    if not condition:
        raise ValueError(message)


def local(folder, path):
    require(isinstance(path, str) and path and not Path(path).is_absolute()
            and '..' not in Path(path).parts and '\\' not in path, 'Invalid local path')
    target = (folder / path).resolve()
    require(target.is_relative_to(folder.resolve()), 'Path escapes receipt')
    return target


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def png_dimensions(raw):
    require(raw[:8] == b'\x89PNG\r\n\x1a\n', 'Not a PNG')
    offset, kinds, dimensions = 8, [], None
    while offset < len(raw):
        require(offset + 12 <= len(raw), 'Truncated PNG')
        size = struct.unpack('>I', raw[offset:offset+4])[0]
        end = offset + size + 12
        require(end <= len(raw), 'Truncated PNG chunk')
        kind, payload = raw[offset+4:offset+8], raw[offset+8:end-4]
        crc = struct.unpack('>I', raw[end-4:end])[0]
        require(zlib.crc32(kind+payload) & 0xffffffff == crc, 'PNG CRC mismatch')
        kinds.append(kind)
        if kind == b'IHDR':
            require(len(kinds) == 1 and size == 13, 'Invalid PNG header')
            w, h, depth, color, compression, filtering, interlace = struct.unpack('>IIBBBBB', payload)
            require((depth, color, compression, filtering, interlace) == (8, 6, 0, 0, 0), 'Unexpected PNG format')
            dimensions = [w, h]
        if kind == b'IEND':
            require(size == 0 and end == len(raw), 'Trailing PNG content')
        offset = end
    require(dimensions and kinds[-1] == b'IEND' and set(kinds) == {b'IHDR', b'IDAT', b'IEND'}, 'Unexpected PNG chunks')
    return dimensions


def verify_hosted(document, folder, root):
    hosted = document['hostedSuite']
    require(hosted['sourceCommit'] == FROZEN and hosted['command'] == 'pnpm test', 'Wrong hosted command/source')
    directory = local(folder, hosted['directory'])
    names = ['run.json','source.SHA256SUMS','bootstrap.log','bootstrap.exit','install.log','install.exit',
             'test.stdout','test.stderr','test.start','test.end','test.exit','source-integrity.log']
    require({p.name for p in directory.iterdir()} == set(names + ['SHA256SUMS']), 'Unexpected hosted files')
    hashes = {}
    for line in (directory/'SHA256SUMS').read_text().splitlines():
        sha, name = line.split('  ', 1)
        require(name not in hashes and name in names, 'Duplicate/unexpected receipt hash')
        hashes[name] = sha
        require(digest(local(directory, name).read_bytes()) == sha, 'Hosted receipt hash mismatch: '+name)
    require(set(hashes) == set(names), 'Missing hosted receipt hash')
    run = json.loads((directory/'run.json').read_text())
    require(run['sourceCommit'] == FROZEN and run['command'] == 'pnpm test'
            and run['packageScript'] == 'tsx --test tests/*.test.ts', 'Wrong run definition')
    require(run['node'] == 'v24.22.3' and run['packageManager'] == 'pnpm@10.28.2', 'Wrong test toolchain')
    require(run['runURL'] == hosted['runURL'] and int(run['runAttempt']) == hosted['attempt']
            and run['workflowHead'] == hosted['workflowHead'], 'Run provenance mismatch')
    tree = subprocess.check_output(['git', 'ls-tree', '-r', '--name-only', FROZEN], cwd=root).decode().splitlines()
    tests = sorted(p for p in tree if re.fullmatch(r'tests/[^/]+\.test\.ts', p))
    require(run['testFiles'] == tests and len(tests) == hosted['testFiles'], 'Frozen test list mismatch')
    source_hashes = {}
    for line in (directory/'source.SHA256SUMS').read_text().splitlines():
        sha, path = line.split('  ', 1)
        require(path not in source_hashes, 'Duplicate source hash')
        source_hashes[path] = sha
        require(digest(git_bytes(root, FROZEN, path)) == sha, 'Frozen source hash mismatch: '+path)
    require(set(source_hashes) == set(tests + ['package.json','pnpm-lock.yaml','scripts/patch-fiber.mjs']), 'Source fingerprint set mismatch')
    for name in ['bootstrap.exit','install.exit','test.exit']:
        require((directory/name).read_text().strip() == '0', 'Nonzero hosted exit: '+name)
    require((directory/'test.stderr').read_bytes() == b'', 'Unexpected stderr')
    stdout = (directory/'test.stdout').read_bytes()
    require(digest(stdout) == hosted['stdoutSHA256'] == STDOUT_SHA, 'Hosted stdout changed')
    for key, value in [('tests',906),('pass',906),('fail',0),('cancelled',0),('skipped',0),('todo',0)]:
        require(hosted[key] == value and re.search(rf'^ℹ {key} {value}$', stdout.decode(), re.M), 'Hosted result mismatch: '+key)
    require((directory/'test.start').read_text().strip() == hosted['startedAtUTC']
            and (directory/'test.end').read_text().strip() == hosted['endedAtUTC'], 'Hosted timestamps mismatch')


def validate_manifest(document, folder, root):
    require(document['schemaVersion'] == 1 and document['frozenSource'] == FROZEN, 'Wrong frozen source')
    existing_path = local(folder, document['existingEvidence']['path'])
    raw = existing_path.read_bytes()
    require(digest(raw) == document['existingEvidence']['sha256'], 'CPU index hash mismatch')
    existing = json.loads(raw)
    validate_existing(existing, root)
    require(set(document['catalog']) == set(existing['catalog']), 'Catalog missing/extra slug')
    for path, sha in document['sourceDefinitions'].items():
        require(digest(git_bytes(root, FROZEN, path)) == sha, 'Visual fixture source mismatch: '+path)
    expected_views = [{'label':n, 'angleRadians':a, 'bloomInput':b, 'macro':m, 'quality':'ultra' if m else 'high'} for n,a,b,m in VIEWS]
    require(document['views'] == expected_views, 'Incorrect captured view/stage definitions')
    images = {}
    require(len(document['images']) == len(ORIGINALS), 'Missing/extra image')
    for image in document['images']:
        slug = image['slug']
        require(slug in ORIGINALS and image['id'] not in images, 'Duplicate/unknown image')
        data = local(folder, image['path']).read_bytes()
        expected_sha, size = ORIGINALS[slug]
        require(digest(data) == image['sha256'] == expected_sha and len(data) == image['bytes'] == size, 'Image hash/size mismatch')
        require(png_dimensions(data) == image['pixels'] == [1920,1100], 'Image dimensions mismatch')
        require(image['sourceRevision'] == FROZEN and image['fixture'] == '/dev/inspection/', 'Wrong image fixture')
        require(image['visibleCoverage'] == [v[0] for v in VIEWS], 'Missing/extra image coverage')
        require(image['displayOnly'] is True and image['retouched'] is False, 'Wrong image claim')
        images[image['id']] = slug
    for omission in document['omissions'].values():
        require(bool(omission['reason'].strip()) and bool(omission['withheld'].strip()), 'Omission needs reason and withheld claim')
    references = []
    for slug, row in document['catalog'].items():
        require(row['cpuPointer'] == '/catalog/'+slug, 'Wrong CPU species pointer')
        display = row['display']
        require(display['omissionCodes'] and all(k in document['omissions'] for k in display['omissionCodes']), 'Missing omission')
        if slug in ORIGINALS:
            require(display['status'] == 'captured-partial' and display['imageIds'] == [slug+'-inspection'], 'Pilot display record mismatch')
        else:
            require(display['status'] == 'unattempted' and not display['imageIds']
                    and 'not-attempted-this-session' in display['omissionCodes'], 'Unsupported visual claim')
        for image_id in display['imageIds']:
            require(images.get(image_id) == slug, 'Cross-species image reference')
            references.append(image_id)
    require(len(references) == len(images) and set(references) == set(images), 'Unreferenced/duplicate image')
    claims = document['claims']
    require(claims['normalLaneDisplayReceipts'] == len(images)
            and all(v is False for k,v in claims.items() if k != 'normalLaneDisplayReceipts'), 'Acceptance/quality overclaim')
    verify_hosted(document, folder, root)
    return {'catalog':len(existing['catalog']), 'images':len(images), 'cpuTests':document['hostedSuite']['tests']}


if __name__ == '__main__':
    folder = Path(__file__).resolve().parent
    result = validate_manifest(json.loads((folder/'manifest.json').read_text()), folder, folder.parents[4])
    print(json.dumps(result, sort_keys=True))
    print('Integrity and accounting verified. Independent acceptance review remains separate.')
