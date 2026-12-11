"""Join existing immutable CPU receipts; never manufacture a new capture."""
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys

FROZEN = '6c3604f3b660f96d1cb708fa9261b44c0e8a78d5'
SNAPSHOT = 'f25e73cdada35d0ab07df4b7457a590feceb7b10'
BAS = 'tests/evidence/tickets/BAS-003/'


def git_bytes(root, commit, path):
    if not re.fullmatch(r'[0-9a-f]{40}', commit):
        raise ValueError('Expected immutable commit')
    if path.startswith('/') or '..' in Path(path).parts or '\\' in path:
        raise ValueError('Expected repository-relative source path')
    return subprocess.check_output(['git', 'show', f'{commit}:{path}'], cwd=root)


def at(document, pointer):
    if pointer == '':
        return document
    if not pointer.startswith('/'):
        raise ValueError('Expected JSON pointer')
    value = document
    for part in pointer[1:].split('/'):
        part = part.replace('~1', '/').replace('~0', '~')
        value = value[int(part)] if isinstance(value, list) else value[part]
    return value


def build_existing(root):
    sources = {}
    documents = {}

    def source(path, commit=SNAPSHOT):
        raw = git_bytes(root, commit, path)
        sources[path] = {'commit': commit, 'sha256': hashlib.sha256(raw).hexdigest()}
        return raw

    def read(path):
        if path not in documents:
            documents[path] = json.loads(source(path))
        return documents[path]

    def ref(path, pointer):
        at(read(path), pointer)
        return {'source': path, 'pointer': pointer}

    inventory = read('tests/evidence/tickets/BAS-001/inventory.json')
    reconciliation = read(BAS + 'reconciliation/coverage.json')
    index = read('tests/evidence/tickets/BAS-EPIC/baseline-index.json')
    baseline = next(x for x in index['children'] if x['issue'] == 16)
    types = source('lib/flowers/types.ts', FROZEN).decode()
    declaration = re.search(r'export const FLOWER_TYPES = \[([\s\S]*?)\] as const;', types)
    if declaration is None:
        raise ValueError('Frozen catalog declaration not recognized')
    slugs = re.findall(r'"([a-z-]+)"', declaration.group(1))
    if len(slugs) != len(set(slugs)) or set(slugs) != set(inventory['declared']):
        raise ValueError('Frozen catalog duplicate/membership mismatch')
    if set(slugs) != set(reconciliation['catalog']):
        raise ValueError('Reconciliation membership mismatch')
    if reconciliation['v1Source'] != FROZEN or baseline['captureSource'] != FROZEN:
        raise ValueError('Wrong capture source')

    catalog = {}
    for slug in sorted(slugs):
        old = reconciliation['catalog'][slug]
        ref(old['source'], old['record'])
        geometry = {name: pointer for name, pointer in old['witnesses'].items()
                    if name not in ('timedSolver', 'visual')}
        for pointer in geometry.values():
            if pointer is not None:
                ref(old['source'], pointer)
        timed = old['witnesses']['timedSolver']
        catalog[slug] = {
            'geometry': {'source': old['source'], 'record': old['record'], 'witnesses': geometry},
            'timedSolver': [] if timed is None else [ref(old['source'], timed)],
        }
    for path, expected_slugs in baseline['supplementalMotion'].items():
        path = BAS + path
        document = read(path)
        records = document if isinstance(document, list) else document['records']
        if {r['slug'] for r in records} != set(expected_slugs):
            raise ValueError('Supplemental solver membership mismatch')
        for i, record in enumerate(records):
            if record['revision'] != FROZEN:
                raise ValueError('Wrong solver capture source')
            prefix = '' if isinstance(document, list) else '/records'
            catalog[record['slug']]['timedSolver'].append(ref(path, f'{prefix}/{i}'))
    if sorted(s for s, r in catalog.items() if not r['timedSolver']) != baseline['withoutTimedSolver']:
        raise ValueError('Solver omissions mismatch')

    # Retain the fixture definitions beside data pointers. Descriptions below
    # describe these source implementations, not independent simulation replay.
    for path in ['capture.ts', 'cohorts/next-ten/capture.ts', 'cohorts/next-specimen/capture.ts',
                 'five-floral-forms/capture.ts']:
        source(BAS + path)
    behavior = {
        'borage': {
            'geometryStages': ref(BAS + 'receipt.json', '/borage/stages'),
            'motion': ref(BAS + 'receipt.json', '/borage/motion'),
            'normalizedStages': [0, .25, .5, .75, 1],
            'savedFrames': [0, 12, 22, 46],
            'motionStage': 1,
            'fixture': 'Identity plant x authored cluster transforms, constrained cage, fixed 1/60 s; gust, contact, release; seed null (no RNG override).',
            'rootVersusHeadComparison': False,
        },
        'next-ten': {
            'records': ref(BAS + 'cohorts/next-ten/measurements.json', '/specimens'),
            'restStageOrder': [1, .5, 0, 1], 'savedFrames': [0, 8, 18],
            'latePhaseProximity': 1,
            'fixture': 'Both cage tiers, independently reset at each stage; source matrices and pins; 1/60 s; wind/pulse stop after step8, proximity remains1.',
            'continuousBloomAnimation': False,
        },
        'next-specimen': {
            'records': ref(BAS + 'cohorts/next-specimen/capture.json', '/specimens'),
            'restStageOrder': [1, .5, 0, 1], 'savedFrames': [8, 18],
            'latePhaseProximity': 1,
            'fixture': 'Both cage tiers, independently reset at each stage; frame0 reset asserted but no persisted frame0 state hash; wind/pulse stop after step8, proximity remains1.',
            'continuousBloomAnimation': False,
        },
        'five-floral-forms': {
            'records': [ref(BAS + f'five-floral-forms/{s}.json', '/motion')
                        for s in ['gazania', 'salvia', 'nicotiana', 'lantana', 'echinacea']],
            'savedFrames': [0, 12, 22, 46], 'motionStage': 1,
            'fixture': 'Nonidentity plant x authored cluster transforms, constrained cages; gust, contact, release; deterministic fixture, no seed override.',
            'rootVersusHeadComparison': False,
        },
    }
    return {
        'format': 1, 'frozenSource': FROZEN, 'evidenceSnapshot': SNAPSHOT,
        'sources': dict(sorted(sources.items())), 'catalog': catalog,
        'behaviorNotes': behavior,
        'claims': {'newVisualCapture': False, 'acceptanceVerdict': False,
                   'calibratedBiology': False, 'newSolverReplay': False},
        'limitations': [
            'This is an immutable-source pointer join, not newly captured geometry or rerun simulation.',
            '84 local-geometry witnesses and 3 per-head hashes are different evidence dimensions, not 87 complete assembled meshes.',
            '61 slugs have scoped timed-solver records; 26 legacy paths lack a merged timed-solver receipt. Rose live motion is not covered.',
            'Independent stage resets are not continuous bloom animation or reversal. Nonidentity transforms do not establish rooted versus head-origin equivalence.',
            'All mechanics are authored; no measured/calibrated biology, renderer parity, or visual fidelity verdict.',
        ],
    }


def validate_existing(document, root):
    if document != build_existing(root):
        raise ValueError('Existing-evidence record differs from immutable source join')


if __name__ == '__main__':
    root = Path(__file__).resolve().parents[5]
    if sys.argv[1:] == ['--emit']:
        print(json.dumps(build_existing(root), indent=2) + '\n', end='')
    elif not sys.argv[1:]:
        document = json.loads(Path(__file__).with_name('existing-evidence.json').read_text())
        validate_existing(document, root)
        print('Immutable CPU evidence pointers verified; no new capture or acceptance claim.')
    else:
        raise SystemExit('Usage: python -B evidence.py [--emit]')
