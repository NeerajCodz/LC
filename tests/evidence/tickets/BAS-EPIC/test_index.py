import copy
import subprocess
import sys
import unittest
from unittest.mock import patch
from index import build, validate


class ReceiptTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.index = build()

    def test_tampering_rejected(self):
        mutations = {
            "duplicate": lambda i: i["children"].append(i["children"][0]),
            "missing": lambda i: i["children"].pop(),
            "source": lambda i: i["children"][0].update(captureSource=i["snapshotMainCommit"]),
            "digest": lambda i: i["children"][0]["artifactsSHA256"].update({"README.md": "0"*64}),
            "aggregate": lambda i: i.update(verdict="pass"),
            "missing artifact": lambda i: i["children"][0]["artifactsSHA256"].pop("capture.txt"),
            "promote partial": lambda i: i["children"][2].update(evidence="merged-receipt"),
            "omit CPU coverage gap": lambda i: i["children"][2].update(withoutMergedCpuSample=["unknown-specimen"]),
            "rights digest": lambda i: i["children"][3].update(privateArchiveDigestAsReported="0"*64),
            "suppress failed CLI": lambda i: i["children"][4]["recordedRuns"].pop(0),
        }
        for name, mutate in mutations.items():
            with self.subTest(name=name):
                index = copy.deepcopy(self.index)
                mutate(index)
                with self.assertRaises(ValueError):
                    validate(index)

class ModernEvidenceTests(unittest.TestCase):
    def test_new_snapshot_separates_coverage(self):
        import index
        current = index.build(snapshot='0bca0c4f29aa1e0f7bb47ce6a0d6e534fe3e4ff9')
        child = current['children'][2]
        self.assertEqual(child['coverageCounts']['visual'], 0)
        self.assertEqual(child['coverageCounts']['timedSolver'], 51)
        self.assertEqual(len(child['supplementalMotion']), 2)
        self.assertEqual(current['children'][4]['hostedCommands']['benchmark']['exit'], 0)
        self.assertTrue(any(r.get('exitCode', r.get('exit', 0)) != 0 for r in current['children'][4]['recordedRuns']))

    def test_safe_checksum_paths(self):
        from index import artifact_path
        self.assertEqual(artifact_path('hosted/SHA256SUMS', '../equivalence/a.json'), 'equivalence/a.json')
        for value in ('../../outside', '/etc/passwd', '../../../etc/passwd'):
            with self.assertRaises(ValueError):
                artifact_path('hosted/SHA256SUMS', value)

    def test_rejects_motion_receipt_mutations(self):
        import index
        import json
        raw = json.loads(index.git('show', '0bca0c4f29aa1e0f7bb47ce6a0d6e534fe3e4ff9:tests/evidence/tickets/BAS-003/motion-cohorts/rare-five/checkpoints.json'))
        mutations = {
            'missing pair': lambda d: d.pop(),
            'duplicate pair': lambda d: d.append(d[0]),
            'wrong source': lambda d: d[0].update(revision='0'*40),
            'wrong source digest': lambda d: d[0]['sha256'].update({'lib/three/petalDynamics.ts':'0'*64}),
            'missing checkpoint': lambda d: d[0]['checkpoints'].pop(),
            'bad state hash': lambda d: d[0]['checkpoints'][0].update(positionsSHA256='broken'),
        }
        for name, mutate in mutations.items():
            with self.subTest(name=name):
                altered = copy.deepcopy(raw)
                mutate(altered)
                with self.assertRaises(ValueError):
                    index.motion_cases(altered, index.MOTION_SLUGS['rare-five'])

    def test_malformed_witness_pointers(self):
        from index import pointer
        self.assertEqual(pointer({'a':[{'value':3}]}, '/a/0/value'), 3)
        for path in ('a', '/a/9', '/a/no', '/a/-1', '/a/00', '/missing'):
            with self.subTest(path=path), self.assertRaises(ValueError):
                pointer({'a': [1]}, path)

    def test_hosted_missing_log_and_nonzero_exit_rejected(self):
        import index
        root = index.ROOT + 'BAS-005/'
        commit = '0bca0c4f29aa1e0f7bb47ce6a0d6e534fe3e4ff9'
        names = index.git('ls-tree','-r','--name-only',commit,'--',root).decode().splitlines()
        contents = {n[len(root):]:index.git('show',f'{commit}:{n}') for n in names}
        for name in ('hosted/benchmark.exit', 'hosted/behavior.exit'):
            with self.subTest(name=name), self.assertRaises(ValueError):
                index.hosted_commands(lambda p: b'1\n' if p == name else contents[p], contents)
        hashes = dict.fromkeys(contents)
        del hashes['hosted/behavior.stdout']
        with self.assertRaises(ValueError):
            index.hosted_commands(contents.__getitem__, hashes)

class DurableVisualTests(unittest.TestCase):
    snapshot = '5334a3d40f11d7391186a3b6de82b4c2f92ddcbe'
    pilot = '6f625d0b9738a8942c8a171ff188c22839996bbd'

    @classmethod
    def setUpClass(cls):
        import hashlib
        import index
        import json
        cls.read = staticmethod(lambda path: index.git(
            'show', f'{cls.snapshot}:{index.ROOT}BAS-003/{path}'))
        names = index.git('ls-tree', '-r', '--name-only', cls.snapshot, '--',
                          index.ROOT + 'BAS-003/').decode().splitlines()
        cls.hashes = {p: hashlib.sha256(cls.read(p)).hexdigest()
                      for p in (n.removeprefix(index.ROOT + 'BAS-003/') for n in names)
                      if p.startswith(('final-capture/', 'visual-addendum/'))}
        cls.catalog = set(json.loads(cls.read('final-capture/manifest.json'))['catalog'])

    def test_pinned_index_separates_hosted_visually_rendered_and_unattempted(self):
        import index
        self.assertEqual(index.SNAPSHOT, self.snapshot)
        result = build()
        bas003 = result['children'][2]
        self.assertEqual(bas003['evidence'], 'partial-merged-receipt')
        self.assertEqual(bas003['coverageCounts']['timedSolver'], 61)
        self.assertEqual(bas003['coverageCounts']['visual'], 6)
        visual = bas003['visualCoverage']
        self.assertEqual(visual['rendered'], ['borage', 'lily', 'lotus', 'orchid', 'rose', 'sunflower'])
        self.assertEqual(visual['attemptedBlankOnly'], ['hoya'])
        self.assertEqual(set(visual['unattempted']), self.catalog - (
            set(visual['rendered']) | {'hoya'}))
        self.assertEqual(len(visual['unattempted']), 80)
        self.assertEqual(len(visual['imageAttempts']), 9)
        self.assertEqual({r['outcome'] for r in visual['imageAttempts'] if r['slug'] == 'lily'},
                         {'attempted-blank', 'rendered-board'})
        self.assertEqual({r['outcome'] for r in visual['imageAttempts'] if r['slug'] == 'lotus'},
                         {'partial-framing', 'rendered-board'})
        self.assertIsNone(visual['laterHoyaRetry']['newImage'])
        hosted = bas003['hostedFrozenCpuSuite']
        self.assertEqual((hosted['command'], hosted['tests'], hosted['pass'], hosted['exit']),
                         ('pnpm test', 906, 906, 0))
        self.assertEqual((hosted['attempt'], hosted['job']), (1, 148735687681))
        original = {tuple(r['command']): (r['status'], r['exit'])
                    for r in result['children'][1]['recordedRuns']['matrix.json']}
        self.assertEqual(original[('pnpm', 'test')], ('fail', 1))
        self.assertEqual(original[('pnpm', 'flowers:check')], ('blocked', 1))
        self.assertEqual({name: lane['status'] for name, lane in result['specialistLanes'].items()},
                         {'GPU': 'not-run', 'Playwright': 'not-run'})

    def test_pilot_snapshot_is_two_rendered_and_no_addendum(self):
        child = build(snapshot=self.pilot)['children'][2]
        self.assertEqual(child['coverageCounts']['visual'], 2)
        self.assertEqual(child['visualCoverage']['rendered'], ['borage', 'rose'])
        self.assertEqual(child['visualCoverage']['attemptedBlankOnly'], [])
        self.assertEqual(len(child['visualCoverage']['unattempted']), 85)

    def test_rejects_invalid_published_manifest_fields(self):
        import index
        import json
        pilot = 'final-capture/manifest.json'
        addendum = 'visual-addendum/manifest.json'
        mutations = [
            (pilot, lambda d: d.update(frozenSource='0'*40)),
            (pilot, lambda d: d['catalog']['rose']['display'].update(imageIds=['borage-inspection'])),
            (pilot, lambda d: d['images'][0].update(path='../reconciliation/coverage.json')),
            (pilot, lambda d: d['images'][0].update(sha256='0'*64)),
            (pilot, lambda d: d['hostedSuite'].update(tests=907)),
            (pilot, lambda d: d['hostedSuite'].update(command='pnpm run test:browser')),
            (addendum, lambda d: d['base'].update(sha256='0'*64)),
            (addendum, lambda d: d['images'][4].update(outcome='rendered-board')),
            (addendum, lambda d: d['coverage']['counts'].update(unattempted=79)),
            (addendum, lambda d: d['laterHoyaRetry'].update(newImage='invented.png')),
            (addendum, lambda d: d['claims'].update(issueAcceptance=True)),
        ]
        for path, mutate in mutations:
            with self.subTest(path=path), self.assertRaises(ValueError):
                document = json.loads(self.read(path))
                mutate(document)
                def read(name):
                    return json.dumps(document).encode() if name == path else self.read(name)
                index.visual_receipts(read, self.hashes, self.catalog)

    def test_rejects_incomplete_or_failed_hosted_cpu_receipt(self):
        import index
        import json
        hosted = json.loads(self.read('final-capture/manifest.json'))['hostedSuite']
        output = 'final-capture/hosted/test.stdout'
        with self.assertRaisesRegex(ValueError, 'Missing hosted CPU artifact'):
            index.hosted_cpu_suite(self.read, {p: h for p, h in self.hashes.items() if p != output}, hosted)
        exit_path = 'final-capture/hosted/test.exit'
        with self.assertRaisesRegex(ValueError, 'Nonzero hosted CPU exit'):
            index.hosted_cpu_suite(lambda p: b'1\n' if p == exit_path else self.read(p),
                                   self.hashes, hosted)


class HistoricalLaneTraceabilityTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.index = build()

    def test_exact_issue_pointers_without_signoff_or_applicability_claim(self):
        from index import HERE

        root = 'https://github.com/NeerajCodz/LC/issues/'

        def ref(ticket, issue):
            return {'id': ticket, 'issue': issue, 'url': root + str(issue)}

        expected = {
            'GPU': {'owners': [ref('GPU-001', 84), ref('GPU-002', 85), ref('GPU-003', 86)],
                    'gate': ref('GPU-G0', 100), 'status': 'not-run',
                    'statusScope': 'indexed evidence only'},
            'Playwright': {'owners': [ref('PW-001', 119), ref('PW-002', 120), ref('PW-003', 121)],
                           'gate': ref('PW-G0', 138), 'status': 'not-run',
                           'statusScope': 'indexed evidence only'},
        }
        self.assertEqual(self.index.get('normalGate'), ref('QA-M0', 147))
        self.assertEqual(self.index['specialistLanes'], expected)
        self.assertNotIn('verdict', self.index)
        self.assertNotIn('prerequisites', self.index)
        readme = (HERE / 'README.md').read_text()
        for number in (84, 85, 86, 100, 119, 120, 121, 138, 147):
            self.assertIn(f']({root}{number})', readme)

    def test_workload_and_public_audit_pointers_resolve_to_pinned_receipts(self):
        from index import HERE
        origin = 'https://github.com/NeerajCodz/LC/blob/'
        audit = (origin + '4a136680de2451bcb3a043b9ccb6924dcb216b9a'
                 '/tests/evidence/tickets/BAS-004/README.md')
        coverage = (origin + '5cac1c0dd630837a4a16dae8b92820b515f5b29e'
                    '/tests/evidence/tickets/BAS-005/README.md#L13-L22')
        self.assertEqual(self.index['children'][3].get('publicAuditSummary'), audit)
        self.assertEqual(self.index['children'][4].get('workloadCoverage'), coverage)
        readme = (HERE / 'README.md').read_text()
        for target in (audit, coverage):
            self.assertIn(f']({target})', readme)

    def test_stale_or_promoted_lane_metadata_and_wrong_links_rejected(self):
        self.assertIsNotNone(self.index.get('normalGate'))
        mutations = {
            'wrong normal gate link': lambda i: i['normalGate'].update(url='https://github.com/NeerajCodz/LC/issues/146'),
            'wrong or cross-lane gate': lambda i: i['specialistLanes']['GPU'].update(
                gate=i['specialistLanes']['Playwright']['gate']),
            'wrong owner': lambda i: i['specialistLanes']['Playwright']['owners'][0].update(issue=84),
            'missing owner': lambda i: i['specialistLanes']['GPU']['owners'].pop(),
            'false pass': lambda i: i['specialistLanes']['GPU'].update(status='pass'),
            'globalized unknown': lambda i: i['specialistLanes']['Playwright'].update(statusScope='all runs'),
            'hard dependency': lambda i: i['normalGate'].update(prerequisites=['GPU-G0']),
            'stale evidence pin': lambda i: i.update(snapshotMainCommit=DurableVisualTests.pilot),
            'wrong workload range': lambda i: i['children'][4].update(
                workloadCoverage=i['children'][4]['workloadCoverage'].replace('#L13-L22', '#L1-L2')),
            'private archive link': lambda i: i['children'][3].update(publicAuditSummary='file:///private/audit.json'),
        }
        for name, mutate in mutations.items():
            with self.subTest(name=name):
                index = copy.deepcopy(self.index)
                mutate(index)
                with self.assertRaises(ValueError):
                    validate(index)

    def test_specialist_artifacts_at_snapshot_require_explicit_reconciliation(self):
        import index
        actual_git = index.git
        for path in ('tests/evidence/tickets/GPU-001/adapter.json',
                     'tests/evidence/gates/PW-G0/signoff.json'):
            with self.subTest(path=path):
                def git_with_specialist_evidence(*args):
                    if args[0] == 'ls-tree' and path.rsplit('/', 1)[0] + '/' in args[1:]:
                        return (path + '\n').encode()
                    return actual_git(*args)

                with patch.object(index, 'git', side_effect=git_with_specialist_evidence):
                    with self.assertRaisesRegex(ValueError, 'Specialist evidence requires explicit reconciliation'):
                        build()

    def test_changed_public_readme_requires_pointer_review(self):
        import index
        actual_git = index.git
        for ticket in ('BAS-004', 'BAS-005'):
            with self.subTest(ticket=ticket):
                path = f':{index.ROOT}{ticket}/README.md'

                def git_with_changed_readme(*args):
                    raw = actual_git(*args)
                    if args[0] == 'show' and args[1].endswith(path):
                        return raw + b'\n'
                    return raw

                with patch.object(index, 'git', side_effect=git_with_changed_readme):
                    with self.assertRaisesRegex(ValueError, f'Reviewed README pointer is stale: .*{ticket}/'):
                        build()

    def test_emit_matches_checked_in_bytes_and_is_repeatable(self):
        from index import HERE
        command = [sys.executable, '-B', str(HERE / 'index.py'), '--emit']
        expected = (HERE / 'baseline-index.json').read_bytes()
        for _ in range(2):
            self.assertTrue(subprocess.check_output(command) == expected,
                            'Regenerated index differs from checked-in bytes')
