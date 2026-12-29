import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const receipt = JSON.parse(
  readFileSync(new URL("./signoff.json", import.meta.url), "utf8"),
);
const issueBase = "https://github.com/NeerajCodz/LC/issues/";
const exitIssues = {
  "CLI-001": 38,
  "CLI-002": 39,
  "CLI-003": 40,
  "CLI-004": 41,
  "CLI-005": 42,
  "CLI-006": 43,
  "REG-001": 160,
  "REG-002": 161,
  "REG-003": 162,
  "REG-004": 163,
  "REG-005": 164,
  "SDK-001": 185,
  "SDK-002": 186,
};
const directIds = ["CLI-006", "REG-004", "SDK-002"];
const hasText = (value) => typeof value === "string" && /\S/u.test(value);

test("QA-M9 records each AC4 exit exactly once without claiming completion", () => {
  const { exits } = receipt;
  assert.deepEqual(
    exits.map(({ id }) => id).sort(),
    Object.keys(exitIssues),
  );

  for (const exit of exits) {
    const { id, issue, issueState, disposition, observed, missing, evidence } =
      exit;
    assert.equal(issue, exitIssues[id], `${id} must identify its tracker issue`);
    assert.equal(issueState, "OPEN", `${id} was open in this receipt`);
    assert.ok(
      disposition === "partial" || disposition === "not-established",
      `${id} is not a completed exit`,
    );
    assert.ok(hasText(observed), `${id} must say what was observed`);
    assert.ok(
      Array.isArray(missing) && missing.length > 0 && missing.every(hasText),
      `${id} must list the missing proof`,
    );
    assert.ok(
      Array.isArray(evidence) && evidence.includes(`${issueBase}${issue}`),
      `${id} must cite its tracker issue`,
    );
    for (const url of evidence) {
      assert.equal(typeof url, "string", `${id} evidence must be URL strings`);
      assert.equal(
        new URL(url).protocol,
        "https:",
        `${id} evidence must use HTTPS`,
      );
    }
  }
});

test("QA-M9 keeps the missing milestone entry distinct from its direct prerequisites", () => {
  const { entry, directPrerequisites } = receipt;
  assert.equal(entry.id, "QA-M8");
  assert.equal(entry.issue, 158);
  assert.equal(entry.issueState, "OPEN");
  assert.equal(entry.disposition, "not-established");

  assert.deepEqual(
    directPrerequisites.map(({ id }) => id).sort(),
    directIds,
  );
  for (const { id, issue, disposition } of directPrerequisites) {
    assert.equal(issue, exitIssues[id], `${id} must reference its tracker issue`);
    assert.equal(disposition, "not-met", `${id} cannot satisfy the gate`);
  }
});

test("QA-M9 is an explicit no-go and unlocks no scope", () => {
  const { schema, gateId, issue, issueState, sourceRevision, decision } = receipt;
  assert.equal(schema, "lc-qa-m9-signoff/1");
  assert.equal(gateId, "QA-M9");
  assert.equal(issue, 159);
  assert.equal(issueState, "OPEN");
  assert.match(sourceRevision, /^[0-9a-f]{40}$/u);
  assert.equal(decision.verdict, "NO-GO");
  assert.deepEqual(decision.unlocked, []);
  assert.ok(hasText(decision.reason), "the no-go must explain what blocks it");
});
