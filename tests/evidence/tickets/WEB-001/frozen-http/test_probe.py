"""Helper validation controls, not synthetic substitutes for live captures."""
import copy
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import unittest
from unittest import mock

from probe import check_matrix, check_row, checked_local_path, parse_html, stop_server_group, verify

RECEIPT = Path(__file__).with_name('receipt.json')

FLOWERS=[{'type':'rose','name':'Rose'},{'type':'borage','name':'Borage'}]
def hop(path,status=200,**kw):
    return dict(path=path,status=status,location=None,content_type='text/html',titles=['Project LC — Living Colors'],refresh=[],digests=[],noindex=False,**kw)
def rows(flowers=FLOWERS):
    result=[]
    for f in flowers:
        c=f'/flower/{f["type"]}/'; n=c[:-1]; title=[f'{f["name"]} — Project LC']; last=hop(c); last['titles']=title
        direct=hop(n,308); direct['location']=c; direct['titles']=[]
        legacy=hop(f'/?flower={f["type"]}'); legacy['refresh']=[n]; legacy['digests']=[f'NEXT_REDIRECT;replace;{n};308;']
        result += [dict(kind='canonical',slug=f['type'],hops=[last]),dict(kind='slash',slug=f['type'],hops=[direct,last]),dict(kind='legacy',slug=f['type'],hops=[legacy,direct,last])]
    return result

class ProbeTests(unittest.TestCase):
    def test_extracts_only_semantic_html_markers(self):
        x=parse_html('<title>A &amp; B</title><template data-dgst="NEXT_HTTP_ERROR_FALLBACK;404"></template><meta name="robots" content="noindex"><meta id="__next-page-redirect" http-equiv="refresh" content="0;url=/flower/rose">')
        self.assertEqual(x,dict(titles=['A & B'],refresh=['/flower/rose'],digests=['NEXT_HTTP_ERROR_FALLBACK;404'],noindex=True))
    def test_refuses_ordinary_meta_refresh(self):
        body = ('<title>Project LC — Living Colors</title>'
                '<template data-dgst="BAILOUT_TO_CLIENT_SIDE_RENDERING"></template>')
        shell = hop('/?flower=__unknown__')
        shell.update(parse_html(body))
        check_row(dict(kind='control', slug=None, hops=[shell]), FLOWERS)
        with self.assertRaises(ValueError):
            parse_html(body + '<meta http-equiv="ReFrEsH" content="0;url=/flower/rose">')

    def test_whitespace_does_not_hide_robots_noindex(self):
        canonical = rows()[0]
        canonical['hops'][0].update(parse_html(
            '<title>Rose — Project LC</title><meta name="robots" content="nofollow, \tNoInDeX \t">'
        ))
        self.assertTrue(canonical['hops'][0]['noindex'])
        with self.assertRaises(ValueError):
            check_row(canonical, FLOWERS)

    def test_never_follows_an_external_or_ambiguous_target(self):
        for path in ['https://example.com/', '//example.com/', '/\\example.com/', '/flower/rose/#fragment', '/x\nHeader:value']:
            with self.assertRaises(ValueError):checked_local_path(path)
        self.assertEqual(checked_local_path('/flower/rose/'), '/flower/rose/')

    def test_unknown_control_or_non_html_identity_fails(self):
        bad=rows()[0];bad['hops'][0]['content_type']='application/json'
        with self.assertRaises(ValueError):check_row(bad,FLOWERS)
        with self.assertRaises(ValueError):check_row(dict(kind='control',slug=None,hops=[hop('/invented/')]),FLOWERS)

    def test_positive_catalog_matrix(self):
        check_matrix(rows(),FLOWERS,controls=False)
    def test_missing_and_duplicate_identity_rejected(self):
        for bad in [rows()[:-1],rows()+[rows()[0]]]:
            with self.assertRaises(ValueError):check_matrix(bad,FLOWERS,controls=False)
    def test_wrong_title_cannot_pass_by_status(self):
        x=rows()[0];x['hops'][-1]['titles']=['Borage — Project LC']
        with self.assertRaises(ValueError):check_row(x,FLOWERS)
    def test_legacy_200_requires_real_redirect_markers(self):
        for field in ('refresh','digests'):
            x=rows()[2];x['hops'][0][field]=[]
            with self.assertRaises(ValueError):check_row(x,FLOWERS)
    def test_wrong_redirects_and_extra_hops_rejected(self):
        for mutation in ('external','wrong-flower','loop','extra-hop'):
            x=rows()[2]
            if mutation=='external':x['hops'][0]['refresh']=['https://example.com']
            elif mutation=='wrong-flower':x['hops'][1]['location']='/flower/borage/'
            elif mutation=='loop':x['hops'][1]['location']='/flower/rose'
            else:x['hops'].append(copy.deepcopy(x['hops'][-1]))
            with self.assertRaises(ValueError):check_row(x,FLOWERS)
    def test_streamed_inspection_exclusion_not_200_success(self):
        x=dict(kind='control',slug=None,hops=[hop('/dev/inspection/')]);x['hops'][0]['digests']=['NEXT_HTTP_ERROR_FALLBACK;404'];x['hops'][0]['noindex']=True
        check_row(x,FLOWERS)
        for field,value in [('digests',[]),('noindex',False)]:
            bad=copy.deepcopy(x);bad['hops'][0][field]=value
            with self.assertRaises(ValueError):check_row(bad,FLOWERS)
    def test_gallery_bailout_is_recorded_not_silenced(self):
        x=dict(kind='control',slug=None,hops=[hop('/')])
        with self.assertRaises(ValueError):check_row(x,FLOWERS)
        x['hops'][0]['digests']=['BAILOUT_TO_CLIENT_SIDE_RENDERING']
        check_row(x,FLOWERS)

    def test_array_query_and_unknown_cannot_redirect(self):
        for path in ['/?flower=rose&flower=borage','/?flower=__unknown__']:
            x=dict(kind='control',slug=None,hops=[hop(path)])
            x['hops'][0]['digests']=['BAILOUT_TO_CLIENT_SIDE_RENDERING']
            check_row(x,FLOWERS);x['hops'][0]['refresh']=['/flower/rose']
            with self.assertRaises(ValueError):check_row(x,FLOWERS)

    def test_verify_rejects_an_internally_consistent_invalid_slug(self):
        receipt = json.loads(RECEIPT.read_text(encoding='utf-8'))
        verify(receipt)
        flower = receipt['catalog'][0]
        original_slug = flower['type']
        flower['type'] = 'bad/slug'
        replacement = {row['kind']: row for row in rows([flower])}
        receipt['rows'] = [
            replacement[row['kind']] if row['slug'] == original_slug else row
            for row in receipt['rows']
        ]
        with self.assertRaises(ValueError):
            verify(receipt)

    @unittest.skipUnless(sys.version_info >= (3, 10), 'requires EncodingWarning')
    def test_cli_verifies_utf8_receipt_without_a_utf8_default(self):
        env = dict(os.environ, LC_ALL='C', PYTHONCOERCECLOCALE='0')
        # The C locale disables implicit UTF-8 on POSIX. EncodingWarning catches
        # implicit defaults even on hosts whose system encoding is always UTF-8.
        result = subprocess.run(
            [sys.executable, '-B', '-S', '-X', 'utf8=0', '-X', 'warn_default_encoding',
             '-W', 'error::EncodingWarning', str(RECEIPT.with_name('probe.py')),
             '--verify', str(RECEIPT)],
            env=env, capture_output=True, timeout=5,
        )
        self.assertEqual(result.returncode, 0, result.stderr.decode('utf-8', errors='replace'))

    def test_stop_waits_for_owned_group_with_or_without_a_live_leader(self):
        for leader_exited in (False, True):
            with self.subTest(leader_exited=leader_exited):
                proc = mock.Mock(pid=12345)
                terminating = False
                checks_before_release = 1
                released = False

                def killpg(pgid, sig):
                    nonlocal terminating, checks_before_release, released
                    self.assertEqual(pgid, proc.pid)
                    if released:
                        raise ProcessLookupError
                    if sig == signal.SIGTERM:
                        terminating = True
                        return
                    self.assertEqual(sig, 0)
                    if terminating:
                        if checks_before_release:
                            checks_before_release -= 1
                        else:
                            released = True
                            raise ProcessLookupError

                proc.poll.side_effect = lambda: 0 if leader_exited or terminating else None
                # Model a pipe-holding member that outlives the launcher and
                # releases the pipe after TERM, independent of the host reaper.
                posix_sigkill = getattr(signal, 'SIGKILL', 9)
                with mock.patch.object(signal, 'SIGKILL', posix_sigkill, create=True):
                    with mock.patch('probe.os.killpg', side_effect=killpg, create=True):
                        stop_server_group(proc)
                self.assertTrue(released, 'returned while the group still held its pipe')

if __name__=='__main__':unittest.main()
