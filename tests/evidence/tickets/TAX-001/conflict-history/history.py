"""Draft append-only synthetic identity history, not a conflict resolver."""


def require(condition, message):
    if not condition:
        raise ValueError(message)


def shape(record, fields):
    require(isinstance(record, dict) and set(record) == set(fields.split()), 'record shape')


def text(value):
    return isinstance(value, str) and bool(value.strip())


def indexed(records):
    require(isinstance(records, list), 'record list')
    result = {}
    for record in records:
        require(isinstance(record, dict) and text(record.get('id')), 'record ID')
        require(record['id'] not in result, 'duplicate ID')
        result[record['id']] = record
    return result


def validate_snapshot(data):
    shape(data, 'schema revision specimen assertions conflicts assets')
    require(data['schema'] == 'TAX-001/conflict-history-draft-1', 'draft schema')
    require(type(data['revision']) is int and data['revision'] > 0, 'revision')
    shape(data['specimen'], 'id slug')
    require(all(text(v) for v in data['specimen'].values()), 'stable identity text')
    assertions = indexed(data['assertions'])
    conflicts = indexed(data['conflicts'])
    assets = indexed(data['assets'])
    require(len(set(assertions) | set(conflicts) | set(assets) | {data['specimen']['id']}) == len(assertions)+len(conflicts)+len(assets)+1, 'cross-record ID collision')
    for assertion in assertions.values():
        shape(assertion, 'id source statement provenance')
        shape(assertion['source'], 'authority version identifier')
        require(all(text(v) for v in assertion['source'].values()), 'versioned source')
        require(text(assertion['statement']) and text(assertion['provenance']), 'assertion provenance')
    for conflict in conflicts.values():
        shape(conflict, 'id assertions status reason')
        ids = conflict['assertions']
        require(isinstance(ids, list) and all(text(i) for i in ids), 'conflict links')
        require(len(ids) >= 2 and len(ids) == len(set(ids)) and set(ids) <= set(assertions), 'distinct resolvable assertions')
        require(conflict['status'] == 'unresolved' and text(conflict['reason']), 'unresolved conflict')
    for asset in assets.values():
        shape(asset, 'id specimen specimenRevision revision')
        require(asset['specimen'] == data['specimen']['id'], 'asset specimen')
        require(type(asset['specimenRevision']) is int and 0 < asset['specimenRevision'] <= data['revision'], 'asset source revision')
        require(text(asset['revision']), 'asset revision')
    return True


def validate_revision(previous, current):
    validate_snapshot(previous)
    validate_snapshot(current)
    require(current['revision'] > previous['revision'], 'monotonic revision')
    require(current['specimen'] == previous['specimen'], 'stable specimen ID and slug')
    for field in ('assertions', 'conflicts', 'assets'):
        old, new = indexed(previous[field]), indexed(current[field])
        require(all(key in new and new[key] == value for key, value in old.items()), 'append-only '+field)
    return True
