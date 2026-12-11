"""Selected frozen source-use evidence. No network, execution or rights inference."""
import argparse
import hashlib
import json
import pathlib
import posixpath
import re
import subprocess

FROZEN = '6c3604f3b660f96d1cb708fa9261b44c0e8a78d5'
DOC = 'docs/botanical-references.md'
DOSSIER = 'docs/research/borage.md'
CATALOG = 'lib/flowers/catalog.ts'
ROSE = 'components/flowers/rose/Rose.tsx'
STRUCTURE = 'components/flowers/rose/roseStructure.ts'
BORAGE = 'components/flowers/borage/Borage.tsx'
GEOMETRY = 'components/flowers/borage/borageGeometry.ts'
LEAF = 'components/flowers/borage/borageLeaf.ts'
FOLIAGE = 'components/flowers/borage/BorageFoliage.tsx'
# These six implementation modules, and only their direct declarations, are scanned.
IMPORT_SOURCES = (ROSE, STRUCTURE, BORAGE, GEOMETRY, LEAF, FOLIAGE)
ROWS = (
    ('rose-reference', 'rose', 'external-botanical-citation',
     'repository-cites-genus-level-description',
     ((DOC, '| Rose           |'),),
     ('citation-not-a-redistribution-grant', 'external-content-not-fetched')),
    ('rose-identity', 'rose', 'taxonomy-identifier',
     'ornamental-concept-taxonomic-identity-unresolved',
     ((DOC, 'Existing study mappings are exact-name candidates'),
      (CATALOG, 'latin: "Rosa × hybrida"')),
     ('display-label-not-an-exact-taxon-resolution',)),
    ('rose-parameters', 'rose', 'authored-procedural-parameter',
     'procedural-structure-values-not-measurement-or-ownership-evidence',
     ((DOC, 'The collection uses authored procedural geometry'),
      (STRUCTURE, 'export const roseStructure'), (STRUCTURE, 'stemLength: 2.15')),
     ('repository-authorship-description-not-contributor-grant', 'no-physical-calibration-established')),
    ('borage-reference', 'borage', 'external-botanical-citation',
     'dossier-cites-traits-and-external-taxonomic-sources',
     ((DOSSIER, '- [Kew Plants of the World Online]'),
      (DOSSIER, '- Floristic treatments reviewed for this study')),
     ('citation-not-a-redistribution-grant', 'external-content-not-fetched',
      'named-floras-without-direct-links-retained-as-attribution-gap')),
    ('borage-identity', 'borage', 'taxonomy-identifier',
     'repository-recorded-wfo-and-ipni-identifiers',
     ((DOSSIER, 'Evidence reviewed 30 November 2026.'),
      (DOSSIER, '- [Kew Plants of the World Online]'),
      (CATALOG, 'latin: "Borago officinalis"')),
     ('not-independent-taxonomic-validation', 'dataset-license-not-established-by-identifier')),
    ('borage-parameters', 'borage', 'authored-procedural-parameter',
     'dossier-explicitly-separates-construction-from-measurements',
     ((DOSSIER, '- **Hispid stem and arching scorpioid cyme**'),
      (DOSSIER, '- Stiffness, damping, petal compliance'),
      (BORAGE, 'stemLength: 1.72'), (GEOMETRY, 'export function borageCymeAxis'),
      (LEAF, 'export const BORAGE_LEAF:'), (FOLIAGE, 'const pigment: BladePigment')),
     ('parameter-not-a-measured-constant', 'procedural-description-not-proof-of-originality')),
    ('rose-attribution', 'rose', 'unknown-attribution-or-permission',
     'contributor-authorization-and-downstream-definition-terms-not-determined-here',
     ((ROSE, 'export function Rose('), (STRUCTURE, 'export const roseStructure')),
     ('git-presence-not-ownership', 'no-downstream-grant-in-this-receipt')),
    ('borage-attribution', 'borage', 'unknown-attribution-or-permission',
     'contributor-authorization-and-downstream-definition-terms-not-determined-here',
     ((BORAGE, 'export function Borage('), (GEOMETRY, 'export function borageCymeAxis')),
     ('git-presence-not-ownership', 'no-downstream-grant-in-this-receipt')),
)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def safe_path(path):
    if (not isinstance(path, str) or not path or '\\' in path or '\x00' in path
            or ':' in path or path.startswith('/') or
            any(p in ('', '.', '..') for p in path.split('/'))):
        raise ValueError('unsafe repository-relative path')
    return path


def git(repo, *args):
    return subprocess.check_output(['git', '-C', str(repo), *args], stderr=subprocess.PIPE)


def read(repo, path):
    path = safe_path(path)
    entry = git(repo, 'ls-tree', FROZEN, '--', path).decode().strip()
    if not entry.startswith('100644 blob ') or entry.split('\t')[-1] != path:
        raise ValueError('source is not an ordinary frozen file: ' + path)
    blob = entry.split()[2]
    data = git(repo, 'cat-file', 'blob', blob)
    return data, blob


def anchor(text, needle, path):
    if text.count(needle) != 1:
        raise ValueError('missing or ambiguous anchor: ' + path)
    pos = text.index(needle)
    start = text.count('\n', 0, pos) + 1
    # Anchor whole lines; source text is not duplicated in the public receipt.
    end = text.count('\n', 0, pos + len(needle)) + 1
    lines = text.splitlines(keepends=True)
    chunk = ''.join(lines[start - 1:end]).encode()
    return {'path': safe_path(path), 'startLine': start, 'endLine': end,
            'sha256': sha(chunk),
            'url': f'https://github.com/NeerajCodz/LC/blob/{FROZEN}/{path}#L{start}-L{end}'}


def resolve_import(repo, origin, value):
    base = (value[2:] if value.startswith('@/') else
            posixpath.normpath(posixpath.join(posixpath.dirname(origin), value)))
    safe_path(base)
    candidates = [base] if pathlib.PurePosixPath(base).suffix else [
        base + '.ts', base + '.tsx', base + '/index.ts', base + '/index.tsx']
    found = []
    for path in candidates:
        entry = git(repo, 'ls-tree', FROZEN, '--', path).decode().strip()
        if entry:
            if not entry.startswith('100644 blob '):
                raise ValueError('declared input is not an ordinary file')
            found.append(path)
    if len(found) != 1:
        raise ValueError('missing or ambiguous declared input: ' + origin + ':' + value)
    return found[0]


def capture(repo):
    if git(repo, 'rev-parse', FROZEN + '^{commit}').decode().strip() != FROZEN:
        raise ValueError('frozen source unavailable')
    sources = {}

    def source(path):
        data, blob = read(repo, path)
        sources[path] = {'path': path, 'gitBlob': blob, 'sha256': sha(data), 'bytes': len(data)}
        return data.decode('utf-8')

    uses = []
    for row_id, pilot, kind, determination, specs, limits in ROWS:
        anchors = []
        citations = set()
        for path, needle in specs:
            text = source(path)
            a = anchor(text, needle, path)
            anchors.append(a)
            selected = ''.join(text.splitlines(keepends=True)[a['startLine']-1:a['endLine']])
            # Reference locators are observations from repository prose, not fetched pages.
            if kind in ('external-botanical-citation', 'taxonomy-identifier'):
                citations.update(re.findall(r'https://[^\s)]+', selected))
        uses.append({'id': row_id, 'pilot': pilot, 'kind': kind,
                     'determination': determination, 'anchors': anchors,
                     'citedExternalLocators': sorted(citations),
                     'ownership': 'unverified', 'redistribution': 'unresolved-not-granted',
                     'limits': list(limits)})

    imports = []
    for origin in IMPORT_SOURCES:
        text = source(origin)
        declarations = list(re.finditer(r'^import\b[^;]*;', text, flags=re.M))
        if len(declarations) != len(re.findall(r'^import\b', text, flags=re.M)):
            raise ValueError('unrecognized import declaration')
        for match in declarations:
            statement = match.group()
            quoted = re.search(r'(?:from\s+)?["\']([^"\']+)["\']\s*;$', statement)
            if not quoted:
                raise ValueError('unsupported import declaration')
            value = quoted.group(1)
            local = value.startswith(('./', '../', '@/'))
            target = resolve_import(repo, origin, value) if local else None
            if target:
                source(target)
            imports.append({'from': origin, 'specifier': value, 'target': target,
                            'kind': 'local-declaration' if local else 'external-package-declaration',
                            'typeOnlyDeclaration': statement.startswith('import type '),
                            'anchor': anchor(text, statement, origin)})
    return {'schema': 'lc-dec004-pilot-reference-use-v1', 'sourceRevision': FROZEN,
            'scope': 'selected-pilot-documents-and-direct-import-declarations',
            'sources': [sources[k] for k in sorted(sources)], 'uses': uses,
            'declaredImports': imports,
            'limitations': [
                'Selected declarations include type imports; this is not a runtime or transitive dependency graph.',
                'No external botanical page, image, license or permission was fetched or validated.',
                'No copied or embedded material determination is made by this limited inspection.',
                'No measured anatomy, calibrated mechanics, visual evidence, originality or ownership is established.',
                'Existing MIT choice applies only where LC-owned code is independently supported; no asset grant is added.',
                'Unresolved rights remain unresolved; this receipt does not close DEC-004 or authorize distribution.'
            ]}


def verify(repo, receipt):
    if receipt != capture(repo):
        raise ValueError('receipt does not match frozen evidence and limited dispositions')
    return True


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--repo', type=pathlib.Path, default=pathlib.Path(__file__).resolve().parents[5])
    parser.add_argument('--check', type=pathlib.Path)
    args = parser.parse_args()
    if args.check:
        verify(args.repo, json.loads(args.check.read_text()))
        print('Frozen pilot reference-use receipt matches.')
    else:
        print(json.dumps(capture(args.repo), indent=2, ensure_ascii=False))


if __name__ == '__main__':
    main()
