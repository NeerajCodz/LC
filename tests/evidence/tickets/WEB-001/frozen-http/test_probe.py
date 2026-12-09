"""Helper validation controls, not synthetic substitutes for live captures."""
import copy
import unittest
from probe import BASELINE, parse_html, check_row, check_matrix, checked_local_path

FLOWERS=[{'type':'rose','name':'Rose'},{'type':'borage','name':'Borage'}]
def hop(path,status=200,**kw):
    return dict(path=path,status=status,location=None,content_type='text/html',titles=['Project LC — Living Colors'],refresh=[],digests=[],noindex=False,**kw)
def rows():
    result=[]
    for f in FLOWERS:
        c=f'/flower/{f["type"]}/'; n=c[:-1]; title=[f'{f["name"]} — Project LC']; last=hop(c); last['titles']=title
        direct=hop(n,308); direct['location']=c; direct['titles']=[]
        legacy=hop(f'/?flower={f["type"]}'); legacy['refresh']=[n]; legacy['digests']=[f'NEXT_REDIRECT;replace;{n};308;']
        result += [dict(kind='canonical',slug=f['type'],hops=[last]),dict(kind='slash',slug=f['type'],hops=[direct,last]),dict(kind='legacy',slug=f['type'],hops=[legacy,direct,last])]
    return result

class ProbeTests(unittest.TestCase):
    def test_extracts_only_semantic_html_markers(self):
        x=parse_html('<title>A &amp; B</title><template data-dgst="NEXT_HTTP_ERROR_FALLBACK;404"></template><meta name="robots" content="noindex"><meta id="__next-page-redirect" http-equiv="refresh" content="0;url=/flower/rose">')
        self.assertEqual(x,dict(titles=['A & B'],refresh=['/flower/rose'],digests=['NEXT_HTTP_ERROR_FALLBACK;404'],noindex=True))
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

if __name__=='__main__':unittest.main()
