import copy
import unittest
from unittest.mock import patch
import reconcile as r


class Receipts(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.good = r.build()

    def rejected(self, mutate):
        bad = copy.deepcopy(self.good)
        mutate(bad)
        with self.assertRaises(ValueError):
            r.verify(bad,self.good)

    def test_identity(self):
        for field in ("blob","sha256"):
            self.rejected(lambda x:x["sources"][r.INVENTORY].update({field:"0"*64}))

    def test_unsupported_adapter(self):
        with self.assertRaisesRegex(ValueError,"unsupported"):
            list(r.entries("guess-from-filename",{}))

    def test_rows(self):
        self.rejected(lambda x:x["catalog"].pop("rose"))
        self.rejected(lambda x:x["catalog"].update(fake=x["catalog"]["rose"]))

    def test_missing_source(self):
        actual=r.source_paths()
        with patch.object(r,"source_paths",return_value=[p for p in actual if "legacy-pendants" not in p]):
            with self.assertRaisesRegex(ValueError,"missing specimen"):
                r.build()

    def test_conflicting_slug(self):
        actual=r.source_paths()
        with patch.object(r,"source_paths",return_value=actual+[actual[-1]]):
            with self.assertRaisesRegex(ValueError,"conflicting"):
                r.build()

    def test_no_promotions(self):
        for slug,dim,source in (("morning-glory",r.T,r.P),("rose",r.V,r.G)):
            self.rejected(lambda x:x["catalog"][slug]["witnesses"].update(
                {dim:x["catalog"][slug]["witnesses"][source]}))

    def test_named_witnesses(self):
        rows=self.good["catalog"]
        self.assertIsNone(rows["rose"]["witnesses"][r.T])
        self.assertIsNotNone(rows["borage"]["witnesses"][r.T])
        self.assertTrue(rows["orchid"]["record"].endswith("/orchid"))
        self.assertEqual(self.good["sources"][rows["morning-glory"]["source"]]["identityAnchor"],r.ANCHOR)
        self.assertTrue(all(v["witnesses"][r.V] is None for v in rows.values()))


if __name__=="__main__":
    unittest.main()

