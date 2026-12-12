"""Validate immutable display bytes and conservative coverage; not acceptance."""
import hashlib
import importlib.util
import json
from pathlib import Path
import sys

BASE = Path(__file__).resolve().parent.parent / 'final-capture'
# Reuse the pinned bundle's PNG/CRC parser rather than create another parser.
sys.path.insert(0, str(BASE))
spec = importlib.util.spec_from_file_location('_bas003_base_verify', BASE / 'verify.py')
base_verify = importlib.util.module_from_spec(spec)
spec.loader.exec_module(base_verify)

BASE_SHA = '911a1a030abe5dc8f0658eedaa02c1b94e67f89c70eebcd73703fd4ce1634f5d'
BASE_COMMIT = '6f625d0b9738a8942c8a171ff188c22839996bbd'
# Original receipts: ID, filename, bytes, SHA256, outcome, saved-file UTC.
ORIGINALS = [
    ('lotus-initial', 'lotus-inspection-1920x1100-dpr1.png', 363329,
     'f84d762c015f77a351cc813c33cee1e66e8e013b0c5c515d8c5b6be66a878dc5',
     'partial-framing', '2026-12-09T23:04:47.4421421Z'),
    ('lotus-reloaded', 'lotus-inspection-1920x1100-dpr1-reloaded.png', 326574,
     'f19dd314ab6f30af6b5b1c502a5dd3c6dbf9be16aaa33758a3989d9b101e7b1b',
     'rendered-board', '2026-12-09T23:05:58.5474386Z'),
    ('orchid-board', 'orchid-inspection-1920x1100-dpr1.png', 298658,
     '6803f2484cd058578e7838daa369fa414d9e945f2af71aa5969e517c078d39c7',
     'rendered-board', '2026-12-09T23:06:25.9344645Z'),
    ('sunflower-board', 'sunflower-inspection-1920x1100-dpr1.png', 395052,
     '367db377aed287ff774d68390a0dc510973f601a6afb0f86bad0efcd8e27e1ea',
     'rendered-board', '2026-12-09T23:06:55.4157429Z'),
    ('hoya-blank', 'hoya-inspection-1920x1100-dpr1-blank.png', 86860,
     '6cf3c960a195272046d97cebf8881ecb2fb7683105a93bb570d1f4c5d9e28f70',
     'attempted-blank', '2026-12-09T23:07:30.3817518Z'),
    ('lily-blank', 'lily-inspection-1920x1100-dpr1-blank.png', 88565,
     '741d99ec0868e55ebe9c735153dcbace13324e0a20b339ed13022ffd60dfbbe3',
     'attempted-blank', '2026-12-09T23:08:00.1527174Z'),
    ('lily-reloaded', 'lily-inspection-1920x1100-dpr1-reloaded.png', 237530,
     '8f344b59aa8b7a341d0aa511c9b20f487072e2ae4be17716d613318650762667',
     'rendered-board', '2026-12-09T23:08:35.2735187Z'),
]
CLAIMS = {'fullCatalogVisualCoverage', 'matchedRuntimeCaptureSettings',
          'renderingBugFixed', 'speciesUnrenderable', 'playwrightPass', 'gpuPass',
          'scientificRealismPass', 'issueAcceptance', 'qaM0Signoff'}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def validate(document, folder):
    require(document['schemaVersion'] == 1, 'Unsupported schema')
    reference = document['base']
    require(reference == {'pullRequest': 600, 'mergeCommit': BASE_COMMIT,
                          'manifest': '../final-capture/manifest.json',
                          'sha256': BASE_SHA, 'immutable': True}, 'Wrong base receipt')
    base_bytes = (folder.parent / 'final-capture/manifest.json').read_bytes()
    require(digest(base_bytes) == BASE_SHA, 'Immutable base manifest changed')
    baseline = json.loads(base_bytes)
    source = document['sourceProvenance']
    require(source['reportedFrozenRevision'] == baseline['frozenSource']
            and source['laterHeadCheck']['revision'] == baseline['frozenSource']
            and source['laterHeadCheck']['attestsAtCaptureCleanWorktree'] is False,
            'Unsupported source/at-capture attestation')
    require(len(document['images']) == len(ORIGINALS), 'Missing/extra original')
    expected_files = {'images/' + row[1] for row in ORIGINALS}
    require({str(p.relative_to(folder)) for p in (folder/'images').iterdir()}
            == expected_files, 'Unlisted or missing image file')
    new_rendered, attempted = set(), set()
    for image, (id, name, size, sha, outcome, saved) in zip(document['images'], ORIGINALS):
        slug = id.split('-')[0]
        require(image['id'] == id and image['slug'] == slug
                and image['path'] == 'images/' + name, 'Wrong image identity/path')
        path = (folder / image['path']).resolve()
        require(path.is_relative_to((folder/'images').resolve()), 'Image escapes receipt')
        raw = path.read_bytes()
        require(digest(raw) == image['sha256'] == sha
                and len(raw) == image['bytes'] == size, 'Original bytes changed')
        require(base_verify.png_dimensions(raw) == image['pixels'] == [1920, 1100],
                'PNG dimensions/metadata changed')
        require(image['outcome'] == outcome and image['savedAtUTC'] == saved
                and image['retouched'] is False, 'Unsupported outcome/timestamp/edit')
        labels = [] if outcome == 'attempted-blank' else [v['label'] for v in baseline['views']]
        require(image['visibleRenderedPanels'] == labels, 'Unsupported visible coverage')
        require(bool(image['observation'].strip()), 'Missing observation')
        attempted.add(slug)
        if outcome == 'rendered-board':
            new_rendered.add(slug)
    existing = {slug for slug, row in baseline['catalog'].items()
                if row['display']['status'] == 'captured-partial'}
    blank_only = attempted - new_rendered
    coverage = document['coverage']
    for key, expected in [('existingRendered', existing), ('newRendered', new_rendered),
                          ('attemptedBlankOnly', blank_only)]:
        require(coverage[key] == sorted(expected), 'Duplicate/missing/wrong coverage: ' + key)
    require(not existing & attempted, 'Pilot counted as a new species')
    catalog = set(baseline['catalog'])
    require((existing | attempted) <= catalog, 'Unknown catalog slug')
    counts = {'totalCatalog': len(catalog), 'renderedDistinct': len(existing | new_rendered),
              'attemptedBlankOnly': len(blank_only), 'unattempted': len(catalog - existing - attempted)}
    require(coverage['counts'] == counts, 'Inflated/incomplete coverage count')
    require(set(document['claims']) == CLAIMS
            and all(value is False for value in document['claims'].values()), 'Unsupported acceptance/runtime claim')
    retry = document['laterHoyaRetry']
    require(retry['kind'] == 'operator-report-only' and retry['newImage'] is None
            and retry['newSpeciesCounted'] == 0 and retry['causeVerified'] is False,
            'Retry without a PNG cannot add evidence')
    audit = document['pngAudit']
    require(audit['displayOnly'] is True and audit['rawLinearCaptured'] is False
            and audit['originalBytesPreserved'] is True and audit['ancillaryMetadata'] == [],
            'Unsupported PNG representation')
    settings = document['settings']
    require(settings['observedInPixels'] == {
        'dimensions': [1920, 1100], 'detail': 'Specimen detail',
        'deviceTier': 'Standard detail', 'palette': 'Botanical palette',
        'panelLabels': [v['label'] for v in baseline['views']]}, 'Observed labels changed')
    require(len(settings['notInstrumented']) >= 6
            and all(isinstance(s, str) and s.strip() for s in settings['notInstrumented']),
            'Missing runtime limitations')
    require(len(document['omissions']) >= 5
            and all(isinstance(s, str) and s.strip() for s in document['omissions']),
            'Missing omission reasons')
    return {'catalog': len(catalog), 'pngFiles': len(document['images']),
            'renderedDistinct': counts['renderedDistinct'],
            'attemptedBlankOnly': counts['attemptedBlankOnly'], 'unattempted': counts['unattempted']}


if __name__ == '__main__':
    folder = Path(__file__).resolve().parent
    print(json.dumps(validate(json.loads((folder/'manifest.json').read_text()), folder), sort_keys=True))
    print('Integrity/accounting only. R2 coverage and independent acceptance remain incomplete.')
