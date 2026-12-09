"""Executable draft fixture contract only; not the taxonomy package/API."""
import copy
import math


def require(condition, message):
    if not condition:
        raise ValueError(message)


def shape(record, fields):
    require(isinstance(record, dict) and set(record) == set(fields.split()), 'record fields')


def unique(records):
    ids = [r['id'] for r in records]
    require(all(isinstance(i, str) and i for i in ids), 'nonempty IDs')
    require(len(ids) == len(set(ids)), 'ID collision')
    return set(ids)


def nonempty_text(value):
    return isinstance(value, str) and bool(value.strip())


def validate(data):
    shape(data, 'schema concepts specimen variant individual asset target aliases references traits')
    require(data['schema'] == 'TAX-001/draft-1', 'schema version')
    concepts = unique(data['concepts'])
    for c in data['concepts']:
        shape(c, 'id status acceptedName source synonyms reason')
        require(c['status'] in ('accepted','unresolved','conflicted'), 'concept status')
        require(isinstance(c['synonyms'], list) and all(nonempty_text(n) for n in c['synonyms']), 'string synonyms')
        require(c['reason'] is None or nonempty_text(c['reason']), 'text reason')
        if c['status'] == 'accepted':
            require(nonempty_text(c['acceptedName']), 'accepted name')
            shape(c['source'], 'backbone version identifier')
            require(all(isinstance(v,str) and v for v in c['source'].values()), 'versioned source identity')
        else:
            require(c['acceptedName'] is None and c['source'] is None and nonempty_text(c['reason']), 'explicit unresolved concept')
    specimen=data['specimen']
    shape(specimen,'id slug revision taxon cultivar')
    require(isinstance(specimen['slug'],str) and bool(specimen['slug']), 'stable slug')
    require(type(specimen['revision']) is int and specimen['revision'] > 0,'revision')
    require(specimen['taxon'] is None or specimen['taxon'] in concepts,'concept reference')
    records=[specimen,data['variant'],data['individual'],data['asset'],data['target']]
    unique(data['concepts']+records+data['references'])
    refs={r['id']:r for r in data['references']}
    for r in refs.values():
        shape(r,'id grade locator permission')
        require(r['grade'] in ('E0','E1','E2','E3','E4') and bool(r['locator']) and bool(r['permission']),'reference provenance')
    if specimen['cultivar'] is not None:
        shape(specimen['cultivar'],'name references')
        require(nonempty_text(specimen['cultivar']['name']) and bool(specimen['cultivar']['references']),'cultivar evidence')
        require(all(r in refs for r in specimen['cultivar']['references']),'cultivar reference')
        # This draft permits explicit descriptive identification, not inspiration
        # or calibration-only sources as designation evidence. Content review remains required.
        require(all(refs[r]['grade']=='E1' for r in specimen['cultivar']['references']), 'cultivar identification grade')
    variant=data['variant']; shape(variant,'id specimen trait bounds units')
    require(variant['specimen']==specimen['id'], 'variant parent')
    bounds=variant['bounds']
    require(isinstance(bounds,list) and len(bounds)==2 and all(type(n) in (int,float) and math.isfinite(n) for n in bounds) and bounds[0]<=bounds[1] and bool(variant['units']),'bounded variation')
    individual=data['individual']; shape(individual,'id specimen observation')
    require(individual['specimen']==specimen['id'] and individual['observation'] in refs,'individual observation')
    asset=data['asset']; shape(asset,'id specimen specimenRevision revision digest')
    require(asset['specimen']==specimen['id'] and type(asset['specimenRevision']) is int and 0<asset['specimenRevision']<=specimen['revision'],'asset provenance')
    require(isinstance(asset['digest'],str) and len(asset['digest'])==64 and all(c in '0123456789abcdef' for c in asset['digest']) and bool(asset['revision']),'asset revision integrity')
    target=data['target']; shape(target,'id concept implemented downloadable')
    require(target['concept'] in concepts and target['implemented'] is False and target['downloadable'] is False,'target-only fixture')
    aliases={specimen['slug']:specimen['id']}
    for alias in data['aliases']:
        shape(alias,'alias specimen')
        require(isinstance(alias['alias'],str) and bool(alias['alias']) and alias['alias'] not in aliases and alias['alias'] not in concepts and alias['specimen']==specimen['id'],'alias collision')
        aliases[alias['alias']]=alias['specimen']
    for trait in data['traits']:
        status=trait['status']
        require(status in ('unknown','authored','inferred','source-backed','measured'),'trait status')
        shape(trait,'name status value units uncertainty references'+(' calibration conditions' if status=='measured' else ''))
        require(all(r in refs for r in trait['references']),'trait references resolve')
        if status=='unknown':
            require(trait['value'] is None and trait['units'] is None and trait['uncertainty'] is None,'unknown without invented values')
        else:
            require(trait['value'] is not None,'known value')
        if status in ('measured','source-backed'):
            require(bool(trait['references']) and all(refs[r]['grade']!='E0' for r in trait['references']),'supporting reference')
        if status=='measured':
            require(type(trait['value']) in (int,float) and math.isfinite(trait['value']), 'finite numeric measurement')
            require(all(refs[r]['grade'] in ('E3','E4') for r in trait['references']),'calibrated measurement grade')
            require(bool(trait['calibration']) and bool(trait['conditions']) and bool(trait['units']),'measurement protocol')
            require(type(trait['uncertainty']) in (int,float) and math.isfinite(trait['uncertainty']) and trait['uncertainty']>=0,'measurement uncertainty')
    return True


def revise_identity(data, concept, revision):
    validate(data)
    require(type(revision) is int and revision>data['specimen']['revision'],'monotonic revision')
    result=copy.deepcopy(data)
    result['specimen']['taxon']=concept
    result['specimen']['revision']=revision
    validate(result)
    return result
