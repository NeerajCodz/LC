import copy
import json
import unittest
from pathlib import Path
from crosswalk import build, dump, inventory, PACKAGE

ROOT = Path(__file__).resolve().parent

class CrosswalkTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.source = json.loads((ROOT / 'public-source.json').read_text())

    def mutate(self, function):
        value = copy.deepcopy(self.source)
        function(value)
        with self.assertRaises(ValueError):
            build(value)

    def test_frozen_snapshot(self):
        result = build(self.source)
        self.assertEqual(dump(result), (ROOT / 'roadmap-coverage.json').read_text())
        self.assertEqual(result['counts']['issues'], 535)
        self.assertEqual(result['counts']['packages'], 42)
        self.assertEqual(result['counts']['lanes'], {'normal': 491, 'gpu': 20, 'playwright': 24})
        self.assertEqual(result['evidence_review'], 'not performed; issue closure is not proof')

    def test_known_direct_references_not_inherited(self):
        out = build(self.source)
        for wp, ticket in [('M0.1', 'BAS-001'), ('M1.1', 'CORE-001'), ('M1.3', 'TAX-001')]:
            self.assertIn(ticket, [r['ticket'] for r in out['package_references'][wp]['normal']])
        # No scope mention turns into an executable dependency.
        dep = {(r['source'], r['target']) for r in out['declared_dependency_edges']}
        self.assertNotIn(('ROADMAP-001', 'CORE-EPIC'), dep)
        self.assertIn(('CORE-001', 'DEC-001'), dep)
        for key in ('CAP-001', 'CAP-EPIC'):
            self.assertIn(key, [r['ticket'] for r in out['package_references']['M3.1']['normal']])

    def test_closure_not_acceptance(self):
        altered = copy.deepcopy(self.source)
        for row in altered['issues']:
            row['state_observed'] = 'closed'
        a, b = build(self.source), build(altered)
        a.pop('source_sha256'); b.pop('source_sha256')
        self.assertEqual(a, b)

    def test_missing_mappings_remain_missing(self):
        altered = copy.deepcopy(self.source)
        for row in altered['issues']:
            row['package_references'] = []
        out = build(altered)
        self.assertEqual(len(out['packages_without_explicit_reference']), 42)
        self.assertEqual(len(out['unresolved']), len(altered['issues']))

    def test_duplicate_and_undeclared_rejected(self):
        self.mutate(lambda x: x['issues'].append(copy.deepcopy(x['issues'][0])))
        self.mutate(lambda x: x['issues'][1]['metadata'].update(ID=x['issues'][0]['metadata']['ID']))
        self.mutate(lambda x: x['declared_packages'].append(x['declared_packages'][0]))
        self.mutate(lambda x: x['issues'][0]['package_references'][0]['values'].append('M99.1'))

    def test_pagination_and_lane_guards(self):
        self.mutate(lambda x: x['pages'][-1].update(next_link=True))
        self.mutate(lambda x: x['pages'][0].update(next_link=False))
        self.mutate(lambda x: x['pages'][1]['numbers'].append(x['pages'][0]['numbers'][0]))
        self.mutate(lambda x: x['excluded_pr_numbers'].append(x['issues'][0]['number']))
        self.mutate(lambda x: x['issues'][0]['metadata'].update(Lane='normal+gpu'))

    def test_offline_page_ordinals(self):
        for ordinal in (99, 1, 0, -1, 2.0, True, '2'):
            with self.subTest(ordinal=ordinal):
                self.mutate(lambda x: x['pages'][1].update(page=ordinal))
        self.mutate(lambda x: x['pages'].reverse())

    def test_package_reference_punctuation(self):
        for text in ('M3.1.', '`M3.1`.', 'M3.1. Next sentence', 'M3.1, M3.2.'):
            with self.subTest(text=text):
                self.assertIn('M3.1', PACKAGE.findall(text))
        for text in ('M3.1.2', 'M3.1..', 'M3.1.a', 'M3.1a'):
            with self.subTest(text=text):
                self.assertEqual([], PACKAGE.findall(text))

    def test_raw_sanitization(self):
        body = ('## Metadata\n- ID: ROADMAP-001\n- Lane: normal\n- Milestone: M0\n'
                '- Completion policy: container\n## Outputs and requirements\n'
                '- **R3**\n  - M0: `M0.1` a package.\n- **R4** later\n'
                '## References\n- §24.2: `M0.1`.\n'
                '## Tracking\nUnrelated external content must not be retained.\n')
        row = {'number':174,'html_url':'https://github.com/NeerajCodz/LC/issues/174',
               'body':body,'updated_at':'2026-12-09T00:00:00Z','state':'open'}
        pages = [{'page':1,'numbers':[174],'next_link':False}]
        result = inventory([row], pages)
        self.assertNotIn('Unrelated external content', dump(result))
        self.assertEqual(result['issues'][0]['package_references'][0]['values'], ['M0.1'])
        with self.assertRaises(ValueError):
            inventory([row,row], [{'page':1,'numbers':[174,174],'next_link':False}])
        with self.assertRaises(ValueError):
            inventory([row], [{'page':1,'numbers':[174],'next_link':True}])

if __name__ == '__main__':
    unittest.main()
