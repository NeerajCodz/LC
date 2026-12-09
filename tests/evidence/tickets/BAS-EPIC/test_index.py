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
