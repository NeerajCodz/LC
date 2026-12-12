"""Bounded tests for curated, not inferred, container attribution."""
import copy
import importlib.util
import json
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("attribution", ROOT / "validate.py")
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class AttributionTests(unittest.TestCase):
    def setUp(self):
        self.source = json.loads((ROOT.parent / "public-source.json").read_text())
        self.manifest = json.loads((ROOT / "attribution.json").read_text())

    def test_single_scoped_association_does_not_change_direct_coverage(self):
        before = copy.deepcopy(self.source)
        self.assertEqual(module.validate(self.source, self.manifest),
                         [("MAT-003", "M3.2", "container-explicit")])
        self.assertEqual(self.source, before)
        by_id = {r["metadata"]["ID"]: r for r in self.source["issues"]}
        self.assertEqual(by_id["MAT-003"]["package_references"], [])
        self.assertEqual([r["ticket"] for r in self.manifest["unresolved"]],
                         ["GEO-003", "GEO-004"])

    def test_duplicate_or_conflicting_attributions_fail(self):
        for package in ("M3.2", "M2.1"):
            x = copy.deepcopy(self.manifest)
            extra = copy.deepcopy(x["attributions"][0])
            extra["package"] = package
            x["attributions"].append(extra)
            with self.subTest(package=package), self.assertRaises(ValueError):
                module.validate(self.source, x)

    def test_stale_source_or_unreviewed_anchor_fails(self):
        for field, value in (
            ("body_sha256", "0" * 64),
            ("number", 83),
            ("url", "https://example.invalid/107"),
        ):
            x = copy.deepcopy(self.manifest)
            x["attributions"][0]["container"][field] = value
            with self.subTest(field=field), self.assertRaises(ValueError):
                module.validate(self.source, x)
        for field, value in (("text", "Parent includes MAT-003."),
                             ("line_sha256", "0"*64), ("role", "parent-link")):
            x = copy.deepcopy(self.manifest)
            x["attributions"][0]["anchors"][0][field] = value
            with self.subTest(field=field), self.assertRaises(ValueError):
                module.validate(self.source, x)

    def test_no_implicit_inheritance_or_lane_collision(self):
        mutations = [
            lambda x: x["attributions"][0].update(kind="direct"),
            lambda x: x["attributions"][0].update(package="M99.1"),
            lambda x: x["attributions"][0].update(anchors=[]),
            lambda x: x["attributions"][0].update(basis="parent-only"),
        ]
        for mutate in mutations:
            x=copy.deepcopy(self.manifest)
            mutate(x)
            with self.subTest(mutate=mutate), self.assertRaises(ValueError):
                module.validate(self.source,x)
        for field, value in (("Completion policy", "required"), ("Lane", "gpu")):
            x=copy.deepcopy(self.source)
            row=next(r for r in x["issues"] if r["number"]==107)
            row["metadata"][field]=value
            with self.subTest(field=field), self.assertRaises(ValueError):
                module.validate(x,self.manifest)

    def test_ambiguity_and_double_counting_fail(self):
        source=copy.deepcopy(self.source)
        row=next(r for r in source["issues"] if r["number"]==107)
        row["package_references"][0]["values"].append("M2.1")
        with self.assertRaises(ValueError):
            module.validate(source,self.manifest)
        source=copy.deepcopy(self.source)
        child=next(r for r in source["issues"] if r["number"]==106)
        child["package_references"]=[{"values":["M3.2"]}]
        with self.assertRaises(ValueError):
            module.validate(source,self.manifest)
        x=copy.deepcopy(self.manifest)
        x["unresolved"][0]["ticket"]="MAT-003"
        with self.assertRaises(ValueError):
            module.validate(self.source,x)

    def test_raw_revalidation_rejects_missing_duplicate_and_changed_bodies(self):
        x = copy.deepcopy(self.manifest)
        x["unresolved"] = []
        item = x["attributions"][0]
        lines = [""] * 28
        for a in item["anchors"]:
            lines[a["line"] - 1] = a["text"]
        body = "\n".join(lines)
        # Synthetic raw input exercises verification, not real-source recapture.
        item["leaf"]["body_sha256"] = module.sha("synthetic leaf")
        item["container"]["body_sha256"] = module.sha(body)
        rows = [{"number": 106, "body": "synthetic leaf"},
                {"number": 107, "body": body}]
        module.verify_raw(x, rows)
        for bad in (rows[:1], rows + [rows[0]],
                    [rows[0], {"number": 107, "body": body + "changed"}]):
            with self.assertRaises(ValueError):
                module.verify_raw(x, bad)
        item["anchors"][0]["line"] = 23
        with self.assertRaises(ValueError):
            module.verify_raw(x, rows)


if __name__ == "__main__":
    unittest.main()
