"""Public issue-body crosswalk. Evidence of references, never acceptance or signoff."""
import argparse
import hashlib
import json
import re
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PACKAGE = re.compile(r'(?<![A-Za-z0-9.])M\d+\.\d+(?=$|[^\w.]|\.(?:\s|$))')
TICKET = re.compile(r'\[([A-Z]+-(?:[A-Z0-9]+-)*[A-Z0-9]+)\]\(https://github.com/NeerajCodz/LC/issues\?')

def sha(text):
    return hashlib.sha256(text.encode()).hexdigest()

def dump(value):
    return json.dumps(value, sort_keys=True, indent=2, allow_nan=False) + '\n'

def anchor(line_no, line, values):
    # Retain only controlled tokens, not free-form prose or external links.
    return {'line': line_no, 'line_sha256': sha(line), 'values': sorted(set(values))}

def validate_ordinals(pages):
    if not pages or any(type(p.get('page')) is not int or p['page'] != i
                        for i, p in enumerate(pages, 1)):
        raise ValueError('page ordinals must be consecutive integers starting at one')

def inventory(raw, pages):
    """Sanitize a complete REST collection, including its PR exclusion accounting."""
    if not pages or pages[-1]['next_link'] or any(not p['next_link'] for p in pages[:-1]):
        raise ValueError('incomplete pagination')
    validate_ordinals(pages)
    nums = [n for p in pages for n in p['numbers']]
    if len(nums) != len(set(nums)) or nums != [r['number'] for r in raw]:
        raise ValueError('duplicate or mismatched page inventory')
    if nums != sorted(nums):
        raise ValueError('created-ascending inventory is not number ordered')
    records = []
    for row in raw:
        if 'pull_request' in row:
            continue
        body = row['body'] or ''
        if row['html_url'] != f"https://github.com/NeerajCodz/LC/issues/{row['number']}":
            raise ValueError('unexpected source')
        lines = body.splitlines()
        metadata = {}
        refs = []
        dependencies = []
        hierarchy = []
        section = sub = ''
        for n, line in enumerate(lines, 1):
            if line.startswith('## '):
                section, sub = line[3:], ''
            elif line.startswith('### '):
                sub = line[4:]
            if section == 'Metadata':
                match = re.fullmatch(r'- (ID|Lane|Milestone|Completion policy): (.+)', line)
                if match:
                    if match[1] in metadata:
                        raise ValueError('duplicate metadata')
                    metadata[match[1]] = match[2]
            if section == 'References' and '24.2' in line:
                values = PACKAGE.findall(line)
                if values:
                    refs.append(anchor(n, line, values))
            links = TICKET.findall(line)
            if section == 'Dependencies' and sub == 'Depends on' and links:
                dependencies.append(anchor(n, line, links))
            # Explicit epic links outside Dependencies are scope mentions only,
            # not inferred parentage. No prefix/title heuristics.
            epics = [x for x in links if x.endswith('-EPIC')]
            if section != 'Dependencies' and epics:
                hierarchy.append(anchor(n, line, epics))
        if not re.fullmatch(r'[A-Z]+-(?:[A-Z0-9]+-)*[A-Z0-9]+', metadata.get('ID', '')):
            raise ValueError('missing or unsupported ticket ID')
        if metadata.get('Lane') not in ('normal', 'gpu', 'playwright'):
            raise ValueError('unsupported lane')
        records.append({'number': row['number'], 'url': row['html_url'],
                        'updated_at': row['updated_at'], 'state_observed': row['state'],
                        'body_sha256': sha(body), 'metadata': metadata,
                        'package_references': refs, 'depends_on_references': dependencies,
                        'epic_scope_mentions': hierarchy})
    roadmap = next(r for r in raw if r['number'] == 174 and 'pull_request' not in r)
    # R3 inventory is authoritative only for the public issue's declared scope.
    r3 = roadmap['body'].split('- **R3**', 1)[1].split('- **R4**', 1)[0]
    packages = re.findall(r'`(M\d+\.\d+)`', r3)
    if len(packages) != len(set(packages)):
        raise ValueError('duplicate roadmap package declaration')
    declaration_lines = [anchor(i, line, PACKAGE.findall(line))
                         for i, line in enumerate(roadmap['body'].splitlines(), 1)
                         if line in r3.splitlines() and PACKAGE.search(line)]
    return {'schema': 1, 'repository': 'NeerajCodz/LC',
            'capture_kind': 'ordered REST collection, not atomic snapshot',
            'pages': pages, 'excluded_pr_numbers': [r['number'] for r in raw if 'pull_request' in r],
            'declared_packages': packages, 'declaration_anchors': declaration_lines,
            'issues': records}

def build(source):
    if source['schema'] != 1 or source['repository'] != 'NeerajCodz/LC':
        raise ValueError('wrong source schema/repository')
    validate_ordinals(source['pages'])
    rows = source['issues']
    by_id = {}
    numbers = set()
    for row in rows:
        key = row['metadata']['ID']
        if key in by_id or row['number'] in numbers:
            raise ValueError('ambiguous ticket identity')
        by_id[key] = row
        numbers.add(row['number'])
        if row['metadata']['Lane'] not in ('normal', 'gpu', 'playwright'):
            raise ValueError('unknown lane')
    page_numbers = [n for p in source['pages'] for n in p['numbers']]
    excluded = source['excluded_pr_numbers']
    if (not source['pages'] or source['pages'][-1]['next_link']
        or any(not p['next_link'] for p in source['pages'][:-1])
        or len(page_numbers) != len(set(page_numbers))
        or len(excluded) != len(set(excluded))
        or set(excluded) & numbers
        or set(page_numbers) != numbers | set(excluded)):
        raise ValueError('inconsistent inventory coverage')
    declared = source['declared_packages']
    if len(declared) != len(set(declared)) or not all(PACKAGE.fullmatch(x) for x in declared):
        raise ValueError('ambiguous package declarations')
    coverage = {key: {'normal': [], 'gpu': [], 'playwright': []} for key in declared}
    unresolved = []
    deps = []
    scopes = []
    for row in rows:
        key, lane = row['metadata']['ID'], row['metadata']['Lane']
        links = {x for a in row['package_references'] for x in a['values']}
        if not links:
            unresolved.append({'ticket': key, 'reason': 'no parsed explicit 24.2 reference'})
        for package in sorted(links):
            if package not in coverage:
                raise ValueError('reference to undeclared work package')
            coverage[package][lane].append({'ticket': key, 'number': row['number'],
                                           'completion_policy': row['metadata'].get('Completion policy'),
                                           'reference_lines': [a['line'] for a in row['package_references'] if package in a['values']]})
        for field, dest in [('depends_on_references', deps), ('epic_scope_mentions', scopes)]:
            for a in row[field]:
                for target in a['values']:
                    dest.append({'source': key, 'target': target, 'line': a['line'],
                                 'target_number': by_id[target]['number'] if target in by_id else None})
                    if target not in by_id:
                        unresolved.append({'ticket': key, 'reason': 'unresolved explicit target', 'target': target})
    missing = [k for k, lanes in coverage.items() if not any(lanes.values())]
    return {'schema': 1, 'status': 'draft-reference-crosswalk-not-acceptance',
            'source_sha256': sha(dump(source)),
            'counts': {'issues': len(rows), 'excluded_prs': len(excluded), 'packages': len(declared),
                       'lanes': dict(sorted(Counter(r['metadata']['Lane'] for r in rows).items()))},
            'package_references': coverage, 'packages_without_explicit_reference': missing,
            'declared_dependency_edges': deps, 'epic_scope_mentions_not_parent_edges': scopes,
            'unresolved': unresolved,
            'evidence_review': 'not performed; issue closure is not proof',
            'limits': ['Reference presence does not establish deliverable/exit-intent equivalence.',
                       'No original untracked plan comparison, gate review, release review or specialist signoff.',
                       'No inherited mappings through epics, no title/prefix inference; unparsed syntax remains a gap.',
                       'Body observations are mutable and span a paginated collection, not a transaction.']}

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--raw-dir', type=Path)
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    source_path = ROOT / 'public-source.json'
    if args.raw_dir:
        source = inventory(json.loads((args.raw_dir / 'issues.json').read_text()),
                           json.loads((args.raw_dir / 'pages.json').read_text()))
        source_path.write_text(dump(source))
    source = json.loads(source_path.read_text())
    output = dump(build(source))
    target = ROOT / 'roadmap-coverage.json'
    if args.check:
        if target.read_text() != output:
            raise SystemExit('crosswalk drift')
    else:
        target.write_text(output)
    print(json.dumps(build(source)['counts'], sort_keys=True))
