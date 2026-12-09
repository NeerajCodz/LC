import importlib.util
from pathlib import Path
import tempfile
import json
import unittest

spec = importlib.util.spec_from_file_location('capture', Path(__file__).with_name('capture.py'))
c = importlib.util.module_from_spec(spec)
spec.loader.exec_module(c)

class CaptureTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.manifest = self.root / '.next/server/page.js.nft.json'
        self.manifest.parent.mkdir(parents=True)
        self.pkg = self.root / 'node_modules/example'
        self.pkg.mkdir(parents=True)
        (self.pkg / 'package.json').write_text(json.dumps({'name':'example','version':'1.0.0','license':'MIT'}))
        (self.pkg / 'index.js').write_text('export {}')
        (self.pkg / 'LICENSE').write_text('synthetic notice')
        self.manifest.write_text(json.dumps({'version':1,'files':['../../node_modules/example/index.js']}))
    def test_capture_real_identity_and_separate_notice(self):
        r=c.inspect_trace(self.root,self.manifest)
        self.assertEqual(r['files'][0]['package']['name'],'example')
        self.assertEqual(r['files'][0]['package']['version'],'1.0.0')
        self.assertEqual(r['files'][0]['path'],'node_modules/example/index.js')
        self.assertEqual(r['files'][0]['package']['notices'][0]['path'],'node_modules/example/LICENSE')
        self.assertEqual(r['notice_named_trace_files'],[])
    def test_directory_reference_not_recursive_file_claim(self):
        self.manifest.write_text(json.dumps({'version':1,'files':['../../node_modules/example']}))
        r=c.inspect_trace(self.root,self.manifest)
        self.assertEqual(r['files'][0]['kind'],'directory-reference')
        self.assertNotIn('sha256',r['files'][0])
        self.assertEqual(r['files'][0]['package']['version'],'1.0.0')
    def test_missing_file_rejected(self):
        (self.pkg/'index.js').unlink()
        with self.assertRaises(ValueError): c.inspect_trace(self.root,self.manifest)
    def test_escape_rejected(self):
        self.manifest.write_text(json.dumps({'version':1,'files':['../../../outside']}))
        with self.assertRaises(ValueError): c.inspect_trace(self.root,self.manifest)
    def test_duplicate_reference_rejected(self):
        self.manifest.write_text(json.dumps({'version':1,'files':['../../node_modules/example/index.js']*2}))
        with self.assertRaises(ValueError): c.inspect_trace(self.root,self.manifest)
    def test_missing_version_unresolved(self):
        (self.pkg/'package.json').write_text('{"name":"example"}')
        r=c.inspect_trace(self.root,self.manifest)
        self.assertEqual(r['files'][0]['package']['version'],None)
        self.assertEqual(r['files'][0]['package']['metadata_status'],'incomplete')
    def test_changed_package_or_file_rejected_by_replay(self):
        r=c.inspect_trace(self.root,self.manifest)
        (self.pkg/'package.json').write_text('{"name":"example","version":"9.0.0"}')
        with self.assertRaises(ValueError): c.compare(r,c.inspect_trace(self.root,self.manifest))
        (self.pkg/'index.js').write_text('changed')
        with self.assertRaises(ValueError): c.compare(r,c.inspect_trace(self.root,self.manifest))
    def test_missing_notice_recorded_not_cleared(self):
        (self.pkg/'LICENSE').unlink()
        r=c.inspect_trace(self.root,self.manifest)
        self.assertEqual(r['files'][0]['package']['notices'],[])
        self.assertEqual(r['claim'],'build-traced runtime dependency')
    def test_symlink_outside_rejected(self):
        (self.pkg/'index.js').unlink()
        (self.pkg/'index.js').symlink_to('/etc/hosts')
        with self.assertRaises(ValueError): c.inspect_trace(self.root,self.manifest)
if __name__=='__main__': unittest.main()
