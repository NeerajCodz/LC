import copy
import unittest
from identity import validate, revise_identity
from fixtures import fixture

class IdentityDraftTests(unittest.TestCase):
    def test_distinct_records_and_explicit_unknown(self):
        self.assertTrue(validate(fixture()))
    def test_revision_preserves_slug_and_id(self):
        before = fixture()
        after = revise_identity(before, 'concept:synthetic-accepted', 2)
        self.assertEqual(after['specimen']['id'], before['specimen']['id'])
        self.assertEqual(after['specimen']['slug'], 'rose')
        self.assertEqual(after['specimen']['taxon'], 'concept:synthetic-accepted')
        self.assertIsNone(before['specimen']['taxon'])
    def test_negative_cases(self):
        mutations = {
            'alias collision': lambda x: x['aliases'].append({'alias':'rose','specimen':'other'}),
            'record collision': lambda x: x['asset'].update(id=x['specimen']['id']),
            'slug is not taxon': lambda x: x['specimen'].update(taxon='rose'),
            'unknown value invented': lambda x: x['traits'][0].update(value=0),
            'measurement without reference': lambda x: x['traits'][1].update(references=[]),
            'measurement without calibration': lambda x: x['traits'][1].pop('calibration'),
            'E2 image as measurement': lambda x: x['references'][0].update(grade='E2'),
            'source backed without reference': lambda x: x['traits'][2].update(references=[]),
            'unresolved accepted name': lambda x: x['concepts'][0].update(acceptedName='Rosa gallica'),
            'unknown schema': lambda x: x.update(schema='TAX-001/99'),
            'renderer state': lambda x: x['concepts'][0].update(renderer='three'),
            'global state nested': lambda x: x['concepts'][1]['source'].update(camera={}),
            'target advertised download': lambda x: x['target'].update(downloadable=True),
            'unbounded variant': lambda x: x['variant'].update(bounds=[2,1]),
            'cultivar inferred from slug': lambda x: x['specimen'].update(cultivar={'name':'rose','references':[]}),
            'dangling asset': lambda x: x['asset'].update(specimen='missing'),
            'dangling individual observation': lambda x: x['individual'].update(observation='missing'),
            'unknown reference': lambda x: x['traits'][2].update(references=['missing']),
            'duplicate reference': lambda x: x['references'].append(copy.deepcopy(x['references'][0])),
        }
        for label, mutation in mutations.items():
            with self.subTest(label=label):
                data=fixture(); mutation(data)
                with self.assertRaises(ValueError): validate(data)
    def test_taxonomy_values_reject_nested_state(self):
        for field, value in [('acceptedName', {'renderer':'three'}), ('synonyms', [{'renderer':'three'}]), ('synonyms', ['']), ('reason', {'camera':'global'})]:
            with self.subTest(field=field, value=value):
                data=fixture()
                data['concepts'][1 if field!='reason' else 0][field]=value
                with self.assertRaises(ValueError): validate(data)
    def test_cultivar_requires_identification_reference_not_inspiration(self):
        for grade in ['E0','E2','E3','E4']:
            with self.subTest(grade=grade):
                data=fixture()
                data['references'].append({'id':'ref:designation','grade':grade,'locator':'fixture://designation','permission':'synthetic'})
                data['specimen']['cultivar']={'name':'synthetic designation','references':['ref:designation']}
                with self.assertRaises(ValueError): validate(data)
        data=fixture()
        data['specimen']['cultivar']={'name':'synthetic designation','references':['ref:description']}
        self.assertTrue(validate(data))
    def test_measured_values_must_be_finite_numbers(self):
        for value in [float('nan'), float('inf'), -float('inf'), True, '0.01', {'renderer':'three'}]:
            with self.subTest(value=value):
                data=fixture(); data['traits'][1]['value']=value
                with self.assertRaises(ValueError): validate(data)
        for value in [0, -0.01, 0.01]:
            data=fixture(); data['traits'][1]['value']=value
            self.assertTrue(validate(data))
    def test_revision_rejects_rollback_and_unknown_concept(self):
        for concept, revision in [('missing',2), ('concept:synthetic-accepted',1)]:
            with self.assertRaises(ValueError): revise_identity(fixture(),concept,revision)

if __name__ == '__main__': unittest.main(verbosity=2)
