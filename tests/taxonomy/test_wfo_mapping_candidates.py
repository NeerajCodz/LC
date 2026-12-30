"""Proof boundaries for a source-qualified WFO candidate report."""
from __future__ import annotations

from contextlib import ExitStack, contextmanager, redirect_stdout
from copy import deepcopy
import hashlib
from io import BytesIO, StringIO
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from zipfile import BadZipFile, ZipFile

from scripts import flower_inventory as inventory

TAXON = "ID\tparentID\tnameID\textinct\n"
NAME = "ID\tscientificName\trank\n"
SYNONYM = "ID\ttaxonID\tnameID\taccordingToID\treferenceID\tlink\n"
TAXA = "root\t\tn0\tfalse\na\troot\tn1\tfalse\nb\troot\tn2\tfalse\n"
NAMES = "n0\tAngiosperms\tclade\nn1\tSyntheticus one\tspecies\nn2\tSyntheticus two\tspecies\nn3\tSyntheticus old\tspecies\n"
SOURCE = {"title":"Synthetic WFO fixture","version":"synthetic-v1","record":"https://example.org/wfo-fixture", "doi":"synthetic", "license":"CC0-1.0","angiospermRoot":"root"}
DIGEST = "0" * 64


def archive(taxa=TAXA,names=NAMES,synonyms=""):
    stream=BytesIO()
    with ZipFile(stream,"w") as z:
        z.writestr("taxon.tsv",TAXON+taxa)
        z.writestr("name.tsv",NAME+names)
        z.writestr("synonym.tsv",SYNONYM+synonyms)
    return ZipFile(stream)


def study(slug,name):
    return {"slug":slug,"name":slug,"scientificName":name}


def report(z,catalog):
    taxa=inventory.read_taxa(z)
    return inventory.build_mapping_report(z,taxa,inventory.classify(taxa,"root"),catalog,SOURCE,
        {"archiveSha256":DIGEST,"catalogSha256":DIGEST,"documentSha256":DIGEST})


class MappingTests(unittest.TestCase):
    def test_short_or_extra_records_and_bad_extinct_are_rejected(self):
        invalid=[
            TAXA + "c\troot\tn3\n",
            TAXA + "c\troot\tn3\tfalse\textra\n",
            TAXA + "c\troot\tn3\tunknown\n",
        ]
        for taxa in invalid:
            with self.subTest(taxa=taxa), archive(taxa=taxa) as z:
                with self.assertRaisesRegex(ValueError,"Malformed taxon.tsv|Invalid extinct"):
                    inventory.read_taxa(z)

    def test_duplicate_or_unexpected_header_is_rejected(self):
        for header in ("ID\tparentID\tnameID\textinct\tID\n", "ID\tparentID\tnameID\textinct\tother\n"):
            with self.subTest(header=header):
                buf=BytesIO()
                with ZipFile(buf,"w") as z:
                    z.writestr("taxon.tsv",header)
                with ZipFile(buf) as z, self.assertRaisesRegex(ValueError,"Unexpected taxon.tsv schema"):
                    list(inventory.rows(z,"taxon.tsv",{"ID","parentID","nameID","extinct"}))

    def test_pinned_reader_requires_actual_publisher_header(self):
        with archive() as z, self.assertRaisesRegex(ValueError,"Unexpected taxon.tsv schema"):
            inventory.read_taxa(z,pinned=True)

    def test_duplicate_names_conflict_and_accepted_candidates_keep_all_ids(self):
        names=NAMES.replace("Syntheticus two","Syntheticus one")
        with archive(names=names) as z:
            result=report(z,[study("lc-a","Syntheticus one"),study("lc-b","Syntheticus absent")])
        self.assertEqual(result["schema"],"lc-wfo-mapping-candidates/1")
        self.assertEqual(result["source"]["version"],"synthetic-v1")
        self.assertEqual(result["source"]["license"],"CC0-1.0")
        self.assertEqual(result["inputs"]["archiveSha256"],DIGEST)
        first,second=result["studies"]
        self.assertEqual(first["status"],"conflicting-candidates")
        self.assertEqual([c["taxonId"] for c in first["candidates"]],["a","b"])
        self.assertEqual([c["matchedNameId"] for c in first["candidates"]],["n1","n2"])
        self.assertEqual(second["status"],"unresolved")
        self.assertTrue(all(row["identityAssertion"] is None for row in result["studies"]))

    def test_same_target_keeps_all_studies_and_reports_no_winner(self):
        with archive() as z:
            result=report(z,[study("lc-z","Syntheticus one"),study("lc-a","Syntheticus one")])
        self.assertEqual(result["sharedTargets"],[{"taxonId":"a","studySlugs":["lc-a","lc-z"]}])
        self.assertEqual([row["slug"] for row in result["studies"]],["lc-a","lc-z"])
        self.assertEqual({row["status"] for row in result["studies"]},{"shared-target-candidate"})

    def test_synonym_chain_preserves_name_link_target_and_reference_without_winner(self):
        with archive(synonyms="s1\ta\tn3\tstated-by\tref-a\t\n") as z:
            row=report(z,[study("lc-s","Syntheticus old")])["studies"][0]
        self.assertEqual(row["status"],"synonym-candidate")
        self.assertIsNone(row["identityAssertion"])
        c,=row["candidates"]
        self.assertEqual((c["kind"],c["taxonId"],c["acceptedNameId"],c["matchedNameId"]),("synonym","a","n1","n3"))
        self.assertEqual(c["synonym"],{"id":"s1","accordingToId":"stated-by","referenceId":"ref-a"})

    def test_synonym_and_accepted_support_remain_distinct_and_order_independent(self):
        names=NAMES+"n4\tSyntheticus one\tspecies\n"
        syn=("s1\tb\tn4\t\t\t\n","s2\ta\tn4\t\t\t\n")
        with archive(names=names,synonyms="".join(syn)) as z:
            a=report(z,[study("first","Syntheticus one"),study("second","Syntheticus absent")])
        with archive(names=names,synonyms="".join(reversed(syn))) as z:
            b=report(z,[study("second","Syntheticus absent"),study("first","Syntheticus one")])
        self.assertEqual(a,b)
        row=a["studies"][0]
        self.assertEqual(row["status"],"conflicting-candidates")
        self.assertEqual({c["kind"] for c in row["candidates"]},{"accepted-name","synonym"})
        self.assertEqual(len(row["candidates"]),3)

    def test_corrupt_synonym_links_and_duplicate_ids_fail_even_when_irrelevant(self):
        for links,message in [
            ("bad\tz\tn3\t\t\t\n","Missing accepted taxon"),
            ("bad\ta\tn8\t\t\t\n","Missing synonym name"),
            ("s\ta\tn3\t\t\t\ns\tb\tn3\t\t\t\n","Duplicate synonym ID"),
            ("bad\ta\tn3\t\t\n","Malformed synonym.tsv"),
        ]:
            with self.subTest(message=message), archive(synonyms=links) as z:
                with self.assertRaisesRegex(ValueError,message):
                    report(z,[study("unrelated","Other species")])

    def test_frozen_cross_source_treatments_stay_separate_from_review_candidates(self):
        fixture=Path(__file__).resolve().parents[2]/"packages/taxonomy/tests/fixtures/source-qualified-records.json"
        frozen=json.loads(fixture.read_text())["examples"]
        tuberose=next(x["envelope"] for x in frozen if x["label"]=="Tuberose")
        before=deepcopy(tuberose)
        with archive() as z:
            result=report(z,[study("tuberose","Syntheticus one")])
        row=result["studies"][0]
        self.assertEqual(row["status"],"accepted-name-candidate")
        self.assertIsNone(row["identityAssertion"])
        self.assertEqual(tuberose,before)
        self.assertEqual(tuberose["identity"]["status"],"conflicted")
        self.assertEqual({t["source"]["authority"] for t in tuberose["treatments"]},{"WFO","POWO"})
        self.assertNotIn(tuberose["history"]["specimen"]["id"],json.dumps(result))

    def test_duplicate_catalog_slugs_are_rejected_not_last_wins(self):
        with archive() as z, self.assertRaisesRegex(ValueError,"Duplicate catalog slug"):
            report(z,[study("same","Syntheticus one"),study("same","Syntheticus two")])



class CandidateCliBoundaries(unittest.TestCase):
    @staticmethod
    def pinned_bytes(taxa=TAXA, names=NAMES, synonyms=""):
        tables = {
            "taxon.tsv": (TAXON, taxa),
            "name.tsv": (NAME, names),
            "synonym.tsv": (SYNONYM, synonyms),
        }
        stream = BytesIO()
        with ZipFile(stream, "w") as zipped:
            for filename, (header, text) in tables.items():
                baseline = tuple(header.strip().split("\t"))
                pinned = inventory.PINNED_HEADERS[filename]
                zipped.writestr(filename, "\t".join(pinned) + "\n" + "".join(
                    "\t".join(r.get(column, "") for column in pinned) + "\n"
                    for r in [dict(zip(baseline, line.split("\t"), strict=True)) for line in text.splitlines()]
                ))
        return stream.getvalue()

    def provision(self, root, archive_bytes, *, write_archive=True, checksum_override=None, source_changes=None, catalog=None):
        paths = {
            "source": root / "data/taxonomy/source.json",
            "zip": root / "dist/taxonomy/fixture.zip",
            "catalog": root / "dist/taxonomy/catalog.json",
            "document": root / "docs/FLOWERS.md",
            "audit": root / "data/taxonomy/inventory.json",
            "sidecar": root / "dist/taxonomy/wfo-mapping-candidates.json",
        }
        for path in paths.values():
            path.parent.mkdir(parents=True, exist_ok=True)
        source = {**SOURCE, "archive": "fixture.zip", "bytes": len(archive_bytes),
                  "md5": checksum_override or hashlib.md5(archive_bytes).hexdigest()}
        paths["source"].write_text(json.dumps({**source, **(source_changes or {})}))
        if write_archive:
            paths["zip"].write_bytes(archive_bytes)
        paths["catalog"].write_text(json.dumps([study("first", "Syntheticus one")] if catalog is None else catalog))
        for name in ("document", "audit", "sidecar"):
            paths[name].write_bytes(f"previous-{name}\n".encode())
        return paths

    @contextmanager
    def cli_scope(self, root, paths, fixture, *, source_pin_override=None, archive_pin_override=None):
        with ExitStack() as stack:
            stack.enter_context(patch.object(inventory, "ROOT", root))
            stack.enter_context(patch.object(
                inventory, "PINNED_SOURCE_SHA256",
                source_pin_override or hashlib.sha256(paths["source"].read_bytes()).hexdigest(), create=True,
            ))
            stack.enter_context(patch.object(
                inventory, "PINNED_ARCHIVE_SHA256",
                archive_pin_override or hashlib.sha256(fixture).hexdigest(), create=True,
            ))
            yield

    def assert_fails_without_replacing(
        self, fixture, argv, expected, exp_type=ValueError, *,
        source_pin_override=None, archive_pin_override=None, **opts,
    ):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            paths = self.provision(root, fixture, **opts)
            with self.cli_scope(root, paths, fixture, source_pin_override=source_pin_override,
                                archive_pin_override=archive_pin_override), patch.object(
                sys, "argv", ["flower_inventory.py", *argv],
            ):
                with self.assertRaisesRegex(exp_type, expected):
                    inventory.main()
            for name in ("document", "audit", "sidecar"):
                self.assertEqual(paths[name].read_bytes(), f"previous-{name}\n".encode())

    def test_missing_and_bad_checksum_do_not_replace_outputs(self):
        fixture = self.pinned_bytes()
        self.assert_fails_without_replacing(fixture, ["--mapping-report"], "Archive unavailable", write_archive=False)
        self.assert_fails_without_replacing(fixture, [], "Unverified archive", checksum_override="0" * 32)

    def test_verified_transport_does_not_make_a_broken_zip_valid(self):
        self.assert_fails_without_replacing(b"truncated synthetic zip", [], "not a zip file", BadZipFile)

    def test_missing_parent_leaves_trackable_outputs_intact(self):
        fixture = self.pinned_bytes(taxa=TAXA.replace("a\troot", "a\tunknown"))
        self.assert_fails_without_replacing(fixture, [], "Missing parent unknown")

    def test_stale_inventory_blocks_sidecar_write(self):
        self.assert_fails_without_replacing(self.pinned_bytes(), ["--mapping-report"], "Stale generated inventory")

    def test_ambiguous_and_unresolved_sidecar_does_not_change_existing_outputs(self):
        payload = self.pinned_bytes(names=NAMES.replace("Syntheticus two", "Syntheticus one"))
        with TemporaryDirectory() as directory:
            root = Path(directory)
            paths = self.provision(root, payload)
            with self.cli_scope(root, paths, payload), redirect_stdout(StringIO()):
                with patch.object(sys, "argv", ["flower_inventory.py"]):
                    inventory.main()
                before = {name: paths[name].read_bytes() for name in ("document", "audit")}
                with patch.object(sys, "argv", ["flower_inventory.py", "--mapping-report"]):
                    inventory.main()
            self.assertEqual({name: paths[name].read_bytes() for name in before}, before)
            result = json.loads(paths["sidecar"].read_text())
            self.assertEqual(result["studies"][0]["status"], "conflicting-candidates")
            self.assertIsNone(result["studies"][0]["identityAssertion"])

    def test_default_missing_archive_stops_before_network(self):
        with patch("urllib.request.urlopen", side_effect=AssertionError("unexpected network")):
            self.assert_fails_without_replacing(self.pinned_bytes(), [], "Archive unavailable", write_archive=False)

    def test_source_pin_and_claims_are_required_in_every_mode(self):
        for mode in ([], ["--check"], ["--mapping-report"], ["--target-index"]):
            with self.subTest(mode=mode):
                self.assert_fails_without_replacing(
                    self.pinned_bytes(), mode, "Unverified WFO source manifest", source_pin_override="0" * 64,
                )
                for claims in ({"authority": "unverified"}, {"license": "unverified-input-claim"}):
                    self.assert_fails_without_replacing(
                        self.pinned_bytes(), mode, "Unverified WFO source authority or license",
                        source_changes=claims,
                    )

    def test_strong_archive_pin_is_checked_even_if_size_and_md5_pass(self):
        self.assert_fails_without_replacing(
            self.pinned_bytes(), [], "Unverified archive", archive_pin_override="0" * 64,
        )

    def test_all_modes_reject_duplicate_slugs_and_unused_duplicate_names(self):
        duplicates = [study("same", "Syntheticus one"), study("same", "Syntheticus two")]
        for mode in ([], ["--check"], ["--mapping-report"], ["--target-index"]):
            with self.subTest(mode=mode):
                self.assert_fails_without_replacing(
                    self.pinned_bytes(), mode, "Duplicate catalog slug", catalog=duplicates,
                )
                self.assert_fails_without_replacing(
                    self.pinned_bytes(names=NAMES+"n3\tSyntheticus duplicate\tspecies\n"),
                    mode, "Duplicate name ID",
                )
                self.assert_fails_without_replacing(
                    self.pinned_bytes(taxa=TAXA.replace("b\troot\tn2", "b\troot\tnx")),
                    mode, "Missing names for accepted usages",
                )

    def test_all_modes_reject_broken_synonym_routes_and_schema(self):
        fixture = self.pinned_bytes()
        wrong_header = BytesIO()
        with ZipFile(BytesIO(fixture)) as before, ZipFile(wrong_header, "w") as after:
            for name in before.namelist():
                payload = before.read(name)
                if name == "synonym.tsv":
                    payload = payload.replace(b"taxonID", b"invalid")
                after.writestr(name, payload)
        for mode in ([], ["--check"], ["--mapping-report"], ["--target-index"]):
            for pay, error in (
                (wrong_header.getvalue(), "Unexpected synonym.tsv schema"),
                (self.pinned_bytes(synonyms="s\trare-missing\tn3\t\t\t\n"), "Missing accepted taxon"),
                (self.pinned_bytes(synonyms="s\ta\tmissing-name\t\t\t\n"), "Missing synonym name"),
            ):
                with self.subTest(mode=mode, error=error):
                    self.assert_fails_without_replacing(pay, mode, error)

    def test_all_modes_reject_whitespace_only_required_source_fields(self):
        for mode in ([], ["--check"], ["--mapping-report"], ["--target-index"]):
            for fixture, error in (
                (self.pinned_bytes(taxa=TAXA.replace("b\troot\tn2", " \troot\tn2")),
                 "Missing accepted taxon or name ID"),
                (self.pinned_bytes(taxa=TAXA.replace("b\troot\tn2", "b\troot\t ")),
                 "Missing accepted taxon or name ID"),
                (self.pinned_bytes(names=NAMES + " \tSyntheticus unused\tspecies\n"),
                 "Missing name identifier"),
                (self.pinned_bytes(names=NAMES.replace("Syntheticus one", " \u2003 ")),
                 "Missing scientific name or rank"),
                (self.pinned_bytes(names=NAMES + "n4\t \u2003 \tspecies\n"),
                 "Missing name identifier"),
                (self.pinned_bytes(names=NAMES.replace("Syntheticus old\tspecies", "Syntheticus old\t ")),
                 "Missing name identifier"),
                (self.pinned_bytes(synonyms=" \ta\tn3\t\t\t\n"),
                 "Missing synonym ID"),
            ):
                with self.subTest(mode=mode, error=error):
                    self.assert_fails_without_replacing(fixture, mode, error)

    def test_nonempty_exact_source_spelling_and_ids_are_not_normalized(self):
        names = NAMES.replace("n1\tSyntheticus one", " n1 \t Syntheticus one ")
        names += "n4\tSyntheticus unused\t unenumerated rank \n"
        taxa = TAXA.replace("a\troot\tn1", " a \troot\t n1 ")
        with archive(taxa=taxa, names=names, synonyms=" s \t a \tn3\t\t\t\n") as z:
            result = report(z, [study("first", "Syntheticus one"), study("second", "Syntheticus old")])
        accepted = result["studies"][0]["candidates"][0]
        self.assertEqual(accepted["taxonId"], " a ")
        self.assertEqual(accepted["acceptedNameId"], " n1 ")
        self.assertEqual(accepted["acceptedName"], " Syntheticus one ")
        self.assertEqual(result["studies"][1]["candidates"][0]["synonym"]["id"], " s ")

    def test_check_and_report_reject_crlf_only_changes_as_stale_bytes(self):
        payload = self.pinned_bytes()
        for name in ("document", "audit"):
            for mode in ("--check", "--mapping-report", "--target-index"):
                with self.subTest(name=name, mode=mode), TemporaryDirectory() as directory:
                    root = Path(directory)
                    paths = self.provision(root, payload)
                    with self.cli_scope(root, paths, payload), redirect_stdout(StringIO()):
                        with patch.object(sys, "argv", ["flower_inventory.py"]):
                            inventory.main()
                        canonical = paths[name].read_bytes()
                        paths[name].write_bytes(canonical.replace(b"\n", b"\r\n"))
                        with patch.object(sys, "argv", ["flower_inventory.py", mode]):
                            with self.assertRaisesRegex(ValueError, "Stale generated inventory"):
                                inventory.main()
                    self.assertEqual(paths["sidecar"].read_bytes(), b"previous-sidecar\n")
                    self.assertNotEqual(paths[name].read_bytes(), canonical)

    def test_target_index_keeps_legacy_outputs_fixed_and_source_targets_open_ended(self):
        # Only the second verified archive adds an accepted descendant of
        # a species and an out-of-scope item. Neither alters the authored list.
        fixtures = (
            self.pinned_bytes(synonyms="s\tb\tn3\t\t\t\n"),
            self.pinned_bytes(
                taxa=TAXA + "plant\t\tn4\tfalse\nnon-flowering\tplant\tn5\tfalse\nnew\ta\tn6\ttrue\n",
                names=NAMES + "n4\tPlantae\tkingdom\nn5\tSyntheticus needle\tspecies\nn6\tSyntheticus one var. new\tvariety\n",
                synonyms="s\tb\tn3\t\t\t\n",
            ),
        )
        results = []
        catalogs = []
        for fixture_index, fixture in enumerate(fixtures):
            with TemporaryDirectory() as directory:
                root = Path(directory)
                catalog = [study("first", "Syntheticus one"), study("second", "Syntheticus old")]
                paths = self.provision(root, fixture, catalog=catalog)
                path = root / "dist/taxonomy/wfo-target-index.json"
                with self.cli_scope(root, paths, fixture), redirect_stdout(StringIO()):
                    for mode in ([], ["--mapping-report"]):
                        with patch.object(sys, "argv", ["flower_inventory.py", *mode]):
                            inventory.main()
                    self.assertFalse(path.exists(), "legacy modes must not emit an index")
                    before = {name: paths[name].read_bytes() for name in ("catalog", "document", "audit", "sidecar", "source")}
                    with patch.object(sys, "argv", ["flower_inventory.py", "--target-index"]):
                        inventory.main()
                        first = path.read_bytes()
                        inventory.main()
                    self.assertEqual(path.read_bytes(), first)
                    self.assertEqual({name: paths[name].read_bytes() for name in before}, before)
                self.assertTrue(first.isascii() and first.endswith(b"\n"))
                decoded = json.loads(first)
                self.assertEqual(set(decoded), {"schema", "source", "count", "membershipSha256", "targets"})
                self.assertEqual(decoded["schema"], "lc-tax003-target-index/1")
                audit = json.loads(before["audit"])
                self.assertEqual(decoded["source"], {
                    "authority": "WFO",
                    "version": "synthetic-v1",
                    "archiveSha256": hashlib.sha256(fixture).hexdigest(),
                    "documentSha256": hashlib.sha256(before["document"]).hexdigest(),
                })
                ids = [target["taxonId"] for target in decoded["targets"]]
                ranks = [target["rank"] for target in decoded["targets"]]
                self.assertEqual(ids, ["a", "b"] if fixture_index == 0 else ["a", "b", "new"])
                self.assertEqual(ranks, ["species", "species"] if fixture_index == 0 else ["species", "species", "variety"])
                self.assertEqual(decoded["count"], len(ids))
                self.assertEqual(decoded["count"], audit["inventoryTaxa"])
                member_bytes = b"a\tspecies\nb\tspecies\n" + (b"new\tvariety\n" if fixture_index else b"")
                self.assertEqual(decoded["membershipSha256"], hashlib.sha256(member_bytes).hexdigest())
                for row in json.loads(before["sidecar"])["studies"]:
                    self.assertLessEqual(set(row["candidateTaxonIds"]), set(ids))
                    self.assertIsNone(row["identityAssertion"])
                self.assertNotIn("first", first.decode())
                self.assertNotIn("second", first.decode())
                results.append(first)
                catalogs.append(before["catalog"])
        self.assertNotEqual(*results)
        self.assertEqual(*catalogs)

    def test_target_membership_keeps_ordinal_identity_and_exact_rank_bytes(self):
        Taxon = inventory.Taxon
        taxa = {
            "root": Taxon("root", "", "n0", "Angiosperms", "clade"),
            "Z": Taxon("Z", "root", "n1", "Syntheticus one", "species"),
            "z": Taxon("z", "Z", "n2", "Syntheticus infraspecific", " formé "),
            "É": Taxon("É", "root", "n3", "Syntheticus two", "species"),
        }
        audit = {"inventoryTaxa": 3, "archiveSha256": DIGEST, "documentSha256": DIGEST}
        def build(nodes):
            return inventory.build_target_index(nodes, inventory.classify(nodes, "root"), SOURCE, audit)
        result = build(taxa)
        self.assertEqual(result, build(dict(reversed(list(taxa.items())))))
        self.assertEqual(result["targets"], [
            {"taxonId": "Z", "rank": "species"},
            {"taxonId": "z", "rank": " formé "},
            {"taxonId": "É", "rank": "species"},
        ])
        exact = "Z\tspecies\nz\t formé \nÉ\tspecies\n".encode("utf-8")
        self.assertEqual(result["membershipSha256"], hashlib.sha256(exact).hexdigest())
        for rank in ("bad\trank", "bad\nrank", "bad\rrank"):
            with self.subTest(rank=rank), self.assertRaisesRegex(ValueError, "membership delimiter"):
                build({**taxa, "z": Taxon("z", "Z", "n2", "Syntheticus infraspecific", rank)})

    def test_target_index_fails_closed_before_replacing_previous_index(self):
        base = self.pinned_bytes()
        for fixture, options, error in (
            (base, {"write_archive": False}, "Archive unavailable"),
            (base, {"archive_pin_override": "0" * 64}, "Unverified archive"),
            (base, {"source_pin_override": "0" * 64}, "Unverified WFO source manifest"),
            (base, {"source_changes": {"license": "unknown"}}, "Unverified WFO source authority or license"),
            (self.pinned_bytes(synonyms="s\tbad-target\tn3\t\t\t\n"), {}, "Missing accepted taxon"),
            (base, {}, "Stale generated inventory"),
        ):
            with self.subTest(error=error), TemporaryDirectory() as directory:
                root = Path(directory)
                fixture_options = options.copy()
                pins = {key: fixture_options.pop(key) for key in list(fixture_options) if key.endswith("_pin_override")}
                paths = self.provision(root, fixture, **fixture_options)
                previous = {name: paths[name].read_bytes() for name in ("catalog", "document", "audit", "sidecar", "source")}
                index = root / "dist/taxonomy/wfo-target-index.json"
                index.write_bytes(b"previous-target-index\n")
                with self.cli_scope(root, paths, fixture, **pins), patch.object(
                    sys, "argv", ["flower_inventory.py", "--target-index"],
                ), patch("urllib.request.urlopen", side_effect=AssertionError("No network permitted")):
                    with self.assertRaisesRegex(ValueError, error):
                        inventory.main()
                self.assertEqual(index.read_bytes(), b"previous-target-index\n")
                self.assertEqual({name: paths[name].read_bytes() for name in previous}, previous)

    def test_legacy_generation_never_chooses_one_of_two_studies_for_same_target(self):
        payload = self.pinned_bytes()
        catalog = [study("first", "Syntheticus one"), study("second", "Syntheticus one")]
        with TemporaryDirectory() as directory:
            root = Path(directory)
            paths = self.provision(root, payload, catalog=catalog)
            with self.cli_scope(root, paths, payload), patch.object(sys, "argv", ["flower_inventory.py"]), redirect_stdout(StringIO()):
                inventory.main()
            doc = paths["document"].read_text()
            self.assertIn("multiple authored studies share candidate `a`", doc)
            self.assertIn("first", doc)
            self.assertIn("second", doc)
            self.assertNotIn("authored study: `first`", doc)
            self.assertNotIn("authored study: `second`", doc)
            self.assertEqual(json.loads(paths["audit"].read_text())["matchedAuthoredStudies"], 0)

    def test_second_output_rename_failure_restores_first_and_preserves_second(self):
        payload = self.pinned_bytes()
        replace = Path.replace
        for document_exists in (True, False):
            with self.subTest(document_exists=document_exists), TemporaryDirectory() as directory:
                root = Path(directory)
                paths = self.provision(root, payload)
                if not document_exists:
                    paths["document"].unlink()
                def fail_second(staged, target):
                    if target == paths["audit"]:
                        raise OSError("simulated second rename failure")
                    return replace(staged, target)
                with self.cli_scope(root, paths, payload), patch.object(sys, "argv", ["flower_inventory.py"]):
                    with patch.object(Path, "replace", fail_second), self.assertRaisesRegex(OSError, "simulated second rename failure"):
                        inventory.main()
                self.assertEqual(paths["audit"].read_bytes(), b"previous-audit\n")
                if document_exists:
                    self.assertEqual(paths["document"].read_bytes(), b"previous-document\n")
                else:
                    self.assertFalse(paths["document"].exists())
                self.assertEqual(paths["sidecar"].read_bytes(), b"previous-sidecar\n")
                self.assertFalse(any(root.rglob("*.tmp")))
