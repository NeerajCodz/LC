import assert from 'node:assert/strict';
import test from 'node:test';
import {
  appendIdentityRevision,
  createIdentitySnapshot,
  findSourceAssertions,
  readIdentitySnapshot,
  validateIdentityTransition,
} from '../src/index.ts';

// Invented records only. They assert no species identification or source rights.
const specimen = { id: 'study:example', slug: 'example-study' };
const sourceA = { authority: 'example-source', version: 'release-one', identifier: 'local-one' };
const assertionA = {
  id: 'assertion:one', source: sourceA,
  statement: 'Invented historical treatment one.', provenance: 'fixture://one',
};
const assertionB = {
  id: 'assertion:two',
  source: { authority: 'another-source', version: 'release-two', identifier: 'local-two' },
  statement: 'Invented incompatible treatment two.', provenance: 'fixture://two',
};
const conflict = {
  id: 'conflict:one-two', assertions: ['assertion:one', 'assertion:two'],
  status: 'unresolved', reason: 'Neither treatment is chosen by this library.',
};
const asset = { id: 'artifact:old', specimen: specimen.id, specimenRevision: 1, revision: 'build-one' };
const first = { revision: 1, specimen, assertions: [assertionA], conflicts: [], assets: [asset] };
const second = { revision: 2, specimen, assertions: [assertionA, assertionB], conflicts: [conflict], assets: [asset] };
const emptyAdditions = () => ({ assertions: [], conflicts: [], assets: [] });
const copy = (value) => structuredClone(value);

// Break caught: deriving a taxon/default assertion from the product slug.
test('creates an explicit unresolved identity without deriving taxonomy from a slug', () => {
  assert.deepEqual(createIdentitySnapshot(specimen), {
    revision: 1, specimen, assertions: [], conflicts: [], assets: [],
  });
});

test('reads both source treatments and leaves their conflict unresolved', () => {
  assert.deepEqual(readIdentitySnapshot(second), second);
});

test('appends a revision without changing historical assertions or artifact origin', () => {
  const input = copy(first);
  const additions = { assertions: [copy(assertionB)], conflicts: [copy(conflict)], assets: [] };
  const next = appendIdentityRevision(input, additions);
  assert.deepEqual(next, second);
  assert.deepEqual(input, first);
  assert.deepEqual(next.assets, [asset]);
  assert.equal(next.assets[0].specimenRevision, 1);
});

test('a third revision retains an earlier unresolved conflict and all prior references', () => {
  const next = appendIdentityRevision(second, emptyAdditions());
  assert.deepEqual(next, { ...second, revision: 3 });
});

test('snapshots are detached and deeply immutable, including nested sources and links', () => {
  const input = copy(second);
  const saved = readIdentitySnapshot(input);
  input.specimen.slug = 'changed';
  input.assertions[0].source.version = 'changed';
  input.conflicts[0].assertions.reverse();
  input.assets[0].specimenRevision = 2;
  assert.deepEqual(saved, second);
  for (const record of [saved, saved.specimen, saved.assertions, saved.assertions[0],
    saved.assertions[0].source, saved.conflicts, saved.conflicts[0], saved.conflicts[0].assertions,
    saved.assets, saved.assets[0]]) assert.equal(Object.isFrozen(record), true);
  assert.throws(() => { saved.specimen.slug = 'renamed'; }, TypeError);
  assert.throws(() => { saved.conflicts[0].assertions.push('other'); }, TypeError);
});

test('appended input objects cannot mutate the resulting revision later', () => {
  const additions = { assertions: [copy(assertionB)], conflicts: [copy(conflict)], assets: [] };
  const saved = appendIdentityRevision(first, additions);
  additions.assertions[0].source.version = 'changed';
  additions.conflicts[0].reason = 'changed';
  assert.deepEqual(saved, second);
});

test('validates append-only transitions by ID even when record order changes', () => {
  const reordered = copy(second);
  reordered.assertions.reverse();
  assert.deepEqual(validateIdentityTransition(first, reordered), reordered);
});

test('looks up exact authority, release and source identifier without merging treatments', () => {
  const otherRelease = copy(assertionA);
  otherRelease.id = 'assertion:later';
  otherRelease.source.version = 'release-later';
  const next = appendIdentityRevision(second, { assertions: [otherRelease], conflicts: [], assets: [] });
  assert.deepEqual(findSourceAssertions(next, sourceA), [assertionA]);
  assert.deepEqual(findSourceAssertions(next, otherRelease.source), [otherRelease]);
  assert.deepEqual(findSourceAssertions(next, { ...sourceA, identifier: 'missing' }), []);
});

const malformed = [
  ['nonrecord snapshot', () => null],
  ['unknown root renderer state', x => { x.renderer = {}; }],
  ['empty stable ID', x => { x.specimen.id = ''; }],
  ['blank stable slug', x => { x.specimen.slug = ' '; }],
  ['nested slug object', x => { x.specimen.slug = { renderer: 'three' }; }],
  ['extra specimen identity field', x => { x.specimen.taxonId = 'guessed'; }],
  ['boolean revision', x => { x.revision = true; }],
  ['zero revision', x => { x.revision = 0; }],
  ['negative revision', x => { x.revision = -1; }],
  ['fractional revision', x => { x.revision = 1.5; }],
  ['nonfinite revision', x => { x.revision = Infinity; }],
  ['unsafe revision', x => { x.revision = Number.MAX_SAFE_INTEGER + 1; }],
  ['assertions must be a list', x => { x.assertions = {}; }],
  ['null assertion record', x => { x.assertions[0] = null; }],
  ['duplicate assertion ID', x => { x.assertions.push(copy(x.assertions[0])); }],
  ['ID collides with specimen', x => { x.assertions[0].id = specimen.id; }],
  ['asset ID collides with assertion', x => { x.assets[0].id = assertionA.id; }],
  ['conflict ID collides with asset', x => { x.conflicts[0].id = asset.id; }],
  ['blank source authority', x => { x.assertions[0].source.authority = ' '; }],
  ['missing source version', x => { delete x.assertions[0].source.version; }],
  ['empty source version', x => { x.assertions[0].source.version = ''; }],
  ['missing source-local ID', x => { delete x.assertions[0].source.identifier; }],
  ['nested source renderer state', x => { x.assertions[0].source.renderer = 'three'; }],
  ['source name cannot carry object state', x => { x.assertions[0].source.authority = { renderer: 'three' }; }],
  ['statement cannot carry object state', x => { x.assertions[0].statement = {}; }],
  ['empty provenance', x => { x.assertions[0].provenance = ''; }],
  ['blank conflict reason', x => { x.conflicts[0].reason = ' '; }],
  ['too few conflict links', x => { x.conflicts[0].assertions = [assertionA.id]; }],
  ['duplicate conflict link', x => { x.conflicts[0].assertions = [assertionA.id, assertionA.id]; }],
  ['dangling conflict link', x => { x.conflicts[0].assertions[1] = 'not-there'; }],
  ['resolved status is not supported', x => { x.conflicts[0].status = 'resolved'; }],
  ['automatic winner is not supported', x => { x.conflicts[0].winner = assertionA.id; }],
  ['foreign asset specimen', x => { x.assets[0].specimen = 'foreign'; }],
  ['future asset origin', x => { x.assets[0].specimenRevision = 3; }],
  ['invalid asset origin', x => { x.assets[0].specimenRevision = 0; }],
  ['blank artifact revision', x => { x.assets[0].revision = ''; }],
  ['array holes', x => { delete x.assertions[0]; }],
];
for (const [name, mutate] of malformed) {
  test(`rejects ${name}`, () => {
    const candidate = copy(second);
    const replacement = mutate(candidate);
    assert.throws(() => readIdentitySnapshot(replacement === undefined ? candidate : replacement), TypeError);
  });
}

const rewrites = [
  ['stable specimen ID change', x => { x.specimen.id = 'new-study'; x.assets[0].specimen = 'new-study'; }],
  ['stable slug rename', x => { x.specimen.slug = 'new-slug'; }],
  ['historical assertion removal', x => { x.assertions.shift(); x.conflicts = []; }],
  ['historical statement overwrite', x => { x.assertions[0].statement = 'changed'; }],
  ['historical source revision overwrite', x => { x.assertions[0].source.version = 'changed'; }],
  ['historical source provenance overwrite', x => { x.assertions[0].provenance = 'changed'; }],
  ['prior artifact removal', x => { x.assets = []; }],
  ['prior artifact origin rewrite', x => { x.assets[0].specimenRevision = 2; }],
  ['prior artifact revision rewrite', x => { x.assets[0].revision = 'changed'; }],
  ['unresolved conflict removal', x => { x.conflicts = []; }],
  ['unresolved conflict reason rewrite', x => { x.conflicts[0].reason = 'changed'; }],
  ['unchanged revision', x => { x.revision = 2; }],
  ['revision rollback', x => { x.revision = 1; }],
];
for (const [name, mutate] of rewrites) {
  test(`rejects ${name} during a transition`, () => {
    const current = copy(second);
    current.revision = 3;
    mutate(current);
    assert.throws(() => validateIdentityTransition(second, current), TypeError);
  });
}

test('rejects an invalid previous snapshot instead of laundering it during append', () => {
  const previous = copy(first);
  delete previous.assertions[0].source.version;
  assert.throws(() => appendIdentityRevision(previous, emptyAdditions()), TypeError);
});

test('rejects duplicate additions without modifying the old snapshot', () => {
  assert.throws(() => appendIdentityRevision(first, { assertions: [assertionA], conflicts: [], assets: [] }), TypeError);
  assert.deepEqual(first.assertions, [assertionA]);
});

test('rejects undeclared append fields and malformed source lookups', () => {
  assert.throws(() => appendIdentityRevision(first, { ...emptyAdditions(), specimen: { id: 'new' } }), TypeError);
  assert.throws(() => findSourceAssertions(second, { authority: sourceA.authority }), TypeError);
});

test('refuses to increment an exhausted safe-integer revision', () => {
  assert.throws(() => appendIdentityRevision({ ...first, revision: Number.MAX_SAFE_INTEGER }, emptyAdditions()), TypeError);
});

test('record IDs are ordinary keys, not object prototype lookups', () => {
  const special = copy(first);
  special.assertions[0].id = '__proto__';
  assert.deepEqual(readIdentitySnapshot(special).assertions.map(x => x.id), ['__proto__']);
});

test('rejects inherited fields and accessors without invoking them', () => {
  const inherited = Object.create(first);
  assert.throws(() => readIdentitySnapshot(inherited), TypeError);
  let invoked = false;
  const accessor = copy(first);
  Object.defineProperty(accessor.specimen, 'id', { enumerable: true, get() { invoked = true; return specimen.id; } });
  assert.throws(() => readIdentitySnapshot(accessor), TypeError);
  assert.equal(invoked, false);
});
