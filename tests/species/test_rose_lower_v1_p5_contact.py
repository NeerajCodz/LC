"""Assembly and evidence controls for the complete serial partition."""
from copy import deepcopy
import unittest

from scripts.rose_lower_v1 import serial_contact as sc


class Evidence(unittest.TestCase):
    def test_classification_twin_or_hidden_partition_rejected(self):
        a = {(1, 2):"edge", (1, "P1:1782:0"):"vertex", (3, 4):"apart"}
        b = {(1, 2):"edge", (2, "P5:7736:0"):"apart", (1, 5):"apart"}
        order = {v:i for i, v in enumerate((1, 2, 3, "P1:1782:0", 5, "P5:7736:0"))}
        expected = [(1, 2, "edge"), (1, "P1:1782:0", "vertex"),
                    (1, 5, "apart"), (2, "P5:7736:0", "apart")]
        pin = sc.pairs_hash(expected)
        sc.project((a,b), order, pin)
        with self.assertRaisesRegex(ValueError, "shared classification"):
            sc.project((a,{**b,(1,2):"apart"}), order, pin)
        with self.assertRaisesRegex(ValueError, "cumulative self"):
            sc.project((a,{**b,(1,2):"edge",(3,5):"apart"}), order, pin)
        with self.assertRaisesRegex(ValueError, "cumulative self"):
            sc.project((a,{(1,2):"edge",(1,5):"apart"}), order, pin)

    def test_both_intruders_rejected_in_every_mode(self):
        d, sites = sc.j.prepare()
        m = sc.j.restage(d, sites)
        for pos in (m.exact, m.rounded):
            controls = sc.j.intrusions(m, pos)
            for mode in ("sweep", "bvh"):
                sc.reject_corruptions(m, pos, controls, mode)

    def test_cycle_witness_drift_rejected(self):
        old = dict(candidatesSHA256="contact", contacts=["point"],
                   relation="crossing", cycle=[1, 118, [1, 0]], alteredChecked=0)
        changed = deepcopy(old)
        changed["cycle"][2][0] = 0
        with self.assertRaisesRegex(ValueError, "external witnesses"):
            sc.unchanged((sc.j.STEM, "other"), old, changed)
        changed = deepcopy(old)
        changed["contacts"] = []
        with self.assertRaisesRegex(ValueError, "external witnesses"):
            sc.unchanged((sc.j.STEM, "other"), old, changed)

    def test_p5_classification_not_only_counts(self):
        s = sc.j.STEM
        base = {(s, s+":prickle5"):dict(segment=34, cycle=[34,0], candidatesSHA256="stale")}
        with self.assertRaisesRegex(ValueError, "cut candidates"):
            sc.require_contacts(base, "P5", ())
