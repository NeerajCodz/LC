import copy
import unittest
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
            "specialist": lambda i: i["specialistLanes"].update(GPU="pass"),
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
        self.assertEqual(result['specialistLanes'], {'GPU': 'not-run', 'Playwright': 'not-run'})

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
