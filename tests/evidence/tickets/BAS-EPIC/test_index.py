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
            "omit CPU coverage gap": lambda i: i["children"][2]["withoutMergedCpuSample"].pop(),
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
