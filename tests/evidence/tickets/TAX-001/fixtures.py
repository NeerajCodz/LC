"""Synthetic contract examples, not observed plants or verified taxonomy."""
def fixture():
    return {
        'schema':'TAX-001/draft-1',
        'concepts':[
            {'id':'concept:unresolved','status':'unresolved','acceptedName':None,'source':None,'synonyms':[], 'reason':'Stable Rose slug does not establish a taxon.'},
            {'id':'concept:synthetic-accepted','status':'accepted','acceptedName':'Synthetic test concept','source':{'backbone':'fixture-only','version':'1','identifier':'synthetic:1'},'synonyms':['Synthetic test alias'],'reason':None},
        ],
        'specimen':{'id':'specimen:fixture-rose','slug':'rose','revision':1,'taxon':None,'cultivar':None},
        'variant':{'id':'variant:1','specimen':'specimen:fixture-rose','trait':'authored-rotation','bounds':[-0.1,0.1],'units':'rad'},
        'individual':{'id':'individual:synthetic','specimen':'specimen:fixture-rose','observation':'ref:calibrated'},
        'asset':{'id':'asset:synthetic','specimen':'specimen:fixture-rose','specimenRevision':1,'revision':'build-1','digest':'0'*64},
        'target':{'id':'target:synthetic','concept':'concept:synthetic-accepted','implemented':False,'downloadable':False},
        'aliases':[{'alias':'old-fixture-rose','specimen':'specimen:fixture-rose'}],
        'references':[
            {'id':'ref:calibrated','grade':'E3','locator':'fixture://synthetic-calibration','permission':'synthetic; no captured material'},
            {'id':'ref:description','grade':'E1','locator':'fixture://synthetic-description','permission':'synthetic; no third-party material'},
        ],
        'traits':[
            {'name':'thickness','status':'unknown','value':None,'units':None,'uncertainty':None,'references':[]},
            {'name':'synthetic-length','status':'measured','value':0.01,'units':'m','uncertainty':0.001,'references':['ref:calibrated'],'calibration':'synthetic ruler','conditions':'synthetic fixed conditions'},
            {'name':'synthetic-arrangement','status':'source-backed','value':'synthetic-whorl','units':None,'uncertainty':None,'references':['ref:description']},
            {'name':'synthetic-inference','status':'inferred','value':'conditional','units':None,'uncertainty':None,'references':[]},
            {'name':'synthetic-choice','status':'authored','value':5,'units':'count','uncertainty':None,'references':[]},
        ],
    }
