import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  appendIdentityRevision,
  findSourceAssertions,
  readIdentitySnapshot,
  validateIdentityTransition,
} from '../../src/index.ts';

// Read the reviewed plan fixture in place from its Git object. Do not copy its
// validator or fixture into the implementation package, or follow a moving ref.
const commit = '8e143fbc5531ed5df3953d2fdfc14bc9f54ef710';
const path = 'tests/evidence/tickets/TAX-001/conflict-history/synthetic-history.json';
const cwd = fileURLToPath(new URL('../../../../', import.meta.url));
const fixture = JSON.parse(execFileSync('git', ['show', `${commit}:${path}`], { cwd, encoding: 'utf8' }));
assert.equal(fixture.synthetic, true);

function fromPlan(snapshot) {
  assert.equal(snapshot.schema, 'TAX-001/conflict-history-draft-1');
  const input = { ...snapshot };
  delete input.schema;
  return input;
}

const [before, after] = fixture.snapshots.map(fromPlan);

test('the pinned synthetic fixture consumes the implementation without schema promotion', () => {
  assert.deepEqual(readIdentitySnapshot(before), before);
  assert.deepEqual(validateIdentityTransition(before, after), after);
});

test('append constructs the independently pinned later snapshot with its historical artifact', () => {
  const additions = Object.fromEntries(['assertions', 'conflicts', 'assets'].map(field => {
    const existing = new Set(before[field].map(record => record.id));
    return [field, after[field].filter(record => !existing.has(record.id))];
  }));
  assert.deepEqual(appendIdentityRevision(before, additions), after);
  for (const entry of after.assertions) assert.deepEqual(findSourceAssertions(after, entry.source), [entry]);
});
