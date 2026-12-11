import hashlib, json, pathlib, tempfile, unittest
from unittest.mock import patch
from capture import inventory, capture, BASE
class OutputTests(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory(); self.addCleanup(self.tmp.cleanup); self.root=pathlib.Path(self.tmp.name)
  (self.root/'media').mkdir(); (self.root/'chunks').mkdir()
  (self.root/'media/a.woff2').write_bytes(b'font')
  (self.root/'chunks/a.css').write_text('@font-face{src:url(../media/a.woff2)}')
  self.edges=[{'package':'font','css':'400.css','files':[{'path':'files/a.woff2','sha256':hashlib.sha256(b'font').hexdigest()}]}]
 def test_aliases_dedup_and_references(self):
  (self.root/'media/b.woff2').write_bytes(b'font')
  r=inventory(self.root,self.edges,[])
  self.assertEqual(r['unique_font_hashes'],1); self.assertEqual(len(r['fonts']),2)
  self.assertEqual(r['css_font_references'][0]['resolved'],'media/a.woff2')
 def test_missing_reference_rejected(self):
  (self.root/'media/a.woff2').unlink()
  with self.assertRaises(ValueError): inventory(self.root,self.edges,[])
 def test_escape_reference_rejected(self):
  (self.root/'chunks/a.css').write_text('@font-face{src:url(../../other.woff2)}')
  with self.assertRaises(ValueError): inventory(self.root,self.edges,[])
 def test_unknown_font_explicit(self):
  r=inventory(self.root,[],[]); self.assertEqual(r['fonts'][0]['input_matches'],[])
 def test_exact_notice_not_filename_inference(self):
  h=hashlib.sha256(b'notice').hexdigest(); ns=[{'package':'font','path':'LICENSE','sha256':h}]
  (self.root/'LICENSE').write_bytes(b'wrong')
  self.assertEqual(inventory(self.root,self.edges,ns)['notices'][0]['exact_file_matches'],[])
  (self.root/'unusual-name').write_bytes(b'notice')
  self.assertEqual(inventory(self.root,self.edges,ns)['notices'][0]['exact_file_matches'],['unusual-name'])
class ReceiptTests(unittest.TestCase):
 def test_nonzero_build_is_not_evidence(self):
  with tempfile.TemporaryDirectory() as tmp:
   root=pathlib.Path(tmp); ids=root/'ids'; code=root/'exit'; log=root/'log'
   ids.write_text(json.dumps({'baseline':BASE})); code.write_text('1'); log.write_text('')
   with patch('capture.git',side_effect=[BASE,'']):
    with self.assertRaisesRegex(ValueError,'build failed'): capture(root,ids,code,log)
 def test_wrong_source_rejected(self):
  with tempfile.TemporaryDirectory() as tmp:
   root=pathlib.Path(tmp); ids=root/'ids'; ids.write_text(json.dumps({'baseline':'wrong'}))
   with self.assertRaisesRegex(ValueError,'wrong frozen'): capture(root,ids,root/'exit',root/'log')
 def test_incomplete_build_rejected(self):
  with tempfile.TemporaryDirectory() as tmp:
   root=pathlib.Path(tmp); ids=root/'ids'; code=root/'exit'; log=root/'log'
   ids.write_text(json.dumps({'baseline':BASE})); code.write_text('0'); log.write_text('compiled only')
   with patch('capture.git',side_effect=[BASE,'']):
    with self.assertRaisesRegex(ValueError,'incomplete'): capture(root,ids,code,log)
if __name__=='__main__': unittest.main()
