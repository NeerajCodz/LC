import { test } from "node:test";
import assert from "node:assert/strict";
import { inventory } from "./inventory.mjs";
const T = 'export const FLOWER_TYPES = ["a","b"] as const;';
const C = 'export const FLOWERS = [{type:"a"}]; FLOWERS.push({type:"b"});';
test("parses literal and pushed rows and source order", () =>
  assert.deepEqual(inventory(T, C).catalog, [
    { slug: "a", source: "literal" },
    { slug: "b", source: "push" },
  ]));
test("reports all four classes of discrepancy", () =>
  assert.deepEqual(
    inventory(
      T.replace('"a"', '"a","a"'),
      C.replace('"b"', '"a"') + 'FLOWERS.push({type:"c"});',
    ).comparison,
    {
      duplicateTypes: ["a"],
      duplicateCatalog: ["a"],
      missing: ["b"],
      extra: ["c"],
    },
  ));
for (const delta of [
  "FLOWERS.pop();",
  "const a=FLOWERS;",
  'if (true) FLOWERS.push({type:"a"});',
  "FLOWERS.sort(()=>0);",
  'FLOWERS.push({...x,type:"b"});',
  "FLOWERS.push({type:x});",
  'FLOWERS.push({type:"b",["type"]:x});',
  'FLOWERS.push({type:"b",type:"a"});',
])
  test("rejects " + delta, () => assert.throws(() => inventory(T, C + delta)));
