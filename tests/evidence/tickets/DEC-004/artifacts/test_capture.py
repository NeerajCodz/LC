import copy, importlib.util, json, pathlib, unittest
HERE=pathlib.Path(__file__).resolve().parent

def validate(d):
 assert d['baseline']=='6c3604f3b660f96d1cb708fa9261b44c0e8a78d5'
 assert len(d['files'])==18 and len({r['path'] for r in d['files']})==18
 for r in d['files']:
  assert len(r['git_blob'])==40 and len(r['sha256'])==64
  assert r['release']=='unresolved' and r['ownership'].startswith('unverified')
 assert len(d['packages'])==5
 for r in d['packages']:
  assert r['release'].startswith('unresolved')
  for n in r['notice_files']: assert len(n['sha256'])==64
 assert len(d['font_edges'])==4
 for e in d['font_edges']:
  assert e['files'] and all(len(f['sha256'])==64 for f in e['files'])

class Receipts(unittest.TestCase):
 def setUp(self): self.d=json.loads((HERE/'identifiers.json').read_text())
 def test_valid(self): validate(self.d)
 def test_cleared_ownership_rejected(self):
  self.d['files'][0]['ownership']='owner-authored'
  with self.assertRaises(AssertionError): validate(self.d)
 def test_cleared_release_rejected(self):
  self.d['packages'][0]['release']='cleared'
  with self.assertRaises(AssertionError): validate(self.d)
 def test_duplicate_path_rejected(self):
  self.d['files'][0]=copy.deepcopy(self.d['files'][1])
  with self.assertRaises(AssertionError): validate(self.d)
 def test_missing_font_edge_rejected(self):
  self.d['font_edges'][0]['files']=[]
  with self.assertRaises(AssertionError): validate(self.d)
if __name__=='__main__': unittest.main()
