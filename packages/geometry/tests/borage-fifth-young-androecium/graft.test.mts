import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBorageFifthYoungIncludedCorolla } from "../../src/borage/fifth-young-included-corolla/index.mjs";
import { buildBorageSixthYoungPads } from "../../src/borage/sixth-young-pads/index.mjs";
import {
  buildBorageFifthYoungAndroecium,
  graftFifthYoungAndroecium,
} from "../../src/borage/fifth-young-androecium/index.mjs";

const original = buildBorageSixthYoungPads();
type Parent = typeof original;
type Result = ReturnType<typeof buildBorageFifthYoungAndroecium>;
const base = "borage-original/cluster/5/";
const added = base + "young-androecium/";
const wall = base + "young-corolla/return";
const band = wall + "/f/band/";
const starts = [0, 10, 20, 30, 39];
function triple(mesh: Parent, f: number) {
  return Array.from(mesh.index.subarray(3 * f, 3 * f + 3));
}
function verify(old: Parent, m: Result) {
  const v0 = old.vertexIds.length,
    f0 = old.faceIds.length;
  const {
    vertexIds,
    vertexOwners,
    faceIds,
    faceOwners,
    index,
    position,
    referencePosition,
    fifthYoungAndroecium,
    ...earlier
  } = m;
  assert.equal(
    fifthYoungAndroecium.sourceClusterId,
    old.youngBudFifth.sourceClusterId,
  );
  assert.equal(fifthYoungAndroecium.stamens.length, 5);
  assert.deepEqual([v0, f0], [46477, 92950]);
  const pads = m.sixthYoungPads.pads;
  assert.equal(pads.length, 5);
  for (const pad of pads) {
    assert.ok(pad.crest >= 46232 && pad.crest < v0);
    assert.equal(vertexOwners[pad.crest], pad.owner);
    assert.equal(faceOwners.filter((o) => o === pad.owner).length, 102);
  }
  for (const k of Object.keys(earlier) as (keyof typeof earlier)[])
    assert.deepEqual(earlier[k], old[k], k);
  assert.deepEqual(
    [
      m.youngBudFifth.floor.center,
      m.sixthYoungBud.proofFloor.center,
      m.thirdGynoecium.stigma.tip,
      m.fourthGynoecium.stigma.tip,
    ],
    [25352, 25929, 19656, 21073],
  );
  assert.equal(
    faceIds[m.upperCyme.firstFace],
    "borage-preview/stalk/0/f/upper-original/1/0/a",
  );
  assert.ok(
    index instanceof Uint16Array &&
      referencePosition instanceof Float64Array &&
      position instanceof Float32Array,
  );
  assert.equal(index.length, 3 * (f0 + 1030));
  assert.equal(position.length, 3 * (v0 + 515));
  assert.deepEqual(
    referencePosition.subarray(0, v0 * 3),
    old.referencePosition,
  );
  assert.deepEqual(position.subarray(0, v0 * 3), old.position);
  assert.deepEqual(position, Float32Array.from(referencePosition));
  assert.ok(
    referencePosition.every(
      (x, j) => Number.isFinite(x) && Math.abs(position[j] - x) <= 3e-8,
    ),
  );
  assert.deepEqual(vertexIds.slice(0, v0), old.vertexIds);
  assert.deepEqual(vertexOwners.slice(0, v0), old.vertexOwners);
  for (const [ids, owners, n] of [
    [vertexIds, vertexOwners, v0 + 515],
    [faceIds, faceOwners, f0 + 1030],
  ] as const) {
    assert.equal(ids.length, n);
    assert.equal(owners.length, n);
    assert.equal(new Set(ids).size, n);
  }
  const slots = new Set<number>(),
    claimed = new Set<number>(),
    roots = new Set<number>();
  for (const [k, j] of starts.entries()) {
    const { rim, stalk, head, tip } = fifthYoungAndroecium.stamens[k],
      owner = added + k + "/";
    const pin = (r: number, s: number) =>
      old.vertexIds.indexOf(wall + "/v/row/" + r + "/" + (j + s));
    assert.deepEqual(rim, [
      pin(7, 0),
      pin(7, 1),
      pin(7, 2),
      pin(6, 2),
      pin(6, 1),
      pin(6, 0),
    ]);
    assert.deepEqual(
      stalk.map((x) => x.length),
      [6, 6, 6],
    );
    assert.deepEqual(
      head.map((x) => x.length),
      [12, 12, 12, 12, 12, 12, 12],
    );
    for (const i of rim) roots.add(i);
    for (const [name, list] of [
      ["stalk", stalk.flat()],
      ["paired-head", [...head.flat(), tip]],
    ] as const)
      for (const i of list) {
        assert.ok(i >= v0 && vertexIds[i].startsWith(owner + name + "/v/"));
        assert.equal(vertexOwners[i], owner + name);
        claimed.add(i);
      }
    for (let n = 0; n < 4; n++) {
      const f = old.faceIds.indexOf(band + "6/" + (2 * j + n));
      assert.ok(f >= 0 && !faceIds.includes(old.faceIds[f]));
      assert.equal(faceOwners[f], owner + "stalk");
      assert.equal(faceIds[f], owner + "stalk/f/0/" + n);
      slots.add(f);
    }
  }
  assert.deepEqual([slots.size, roots.size, claimed.size], [20, 30, 515]);
  for (const [f, id] of faceIds.entries()) {
    if (f >= f0 || slots.has(f)) {
      assert.ok(
        faceOwners[f].startsWith(added) && id.startsWith(faceOwners[f] + "/f/"),
      );
      const k = Number(faceOwners[f].slice(added.length, added.length + 1));
      for (const i of triple(m, f))
        assert.ok(
          i < v0
            ? fifthYoungAndroecium.stamens[k].rim.includes(i)
            : vertexOwners[i].startsWith(added + k + "/"),
        );
    } else {
      assert.equal(id, old.faceIds[f]);
      assert.equal(faceOwners[f], old.faceOwners[f]);
      for (let i = 3 * f; i < 3 * f + 3; i++)
        assert.equal(index[i], old.index[i]);
    }
  }
}
test("twenty named slots, all earlier owners and both actual proof floors survive; casts and identities repeat", () => {
  const copy = structuredClone(original);
  const m = graftFifthYoungAndroecium(copy);
  assert.deepEqual(copy, original);
  assert.equal(m.upperCyme.firstFace, 47608);
  verify(original, m);
  assert.deepEqual(m, buildBorageFifthYoungAndroecium());
});
test("root cuts follow stable IDs and their reverse mates, not an ordinal range", () => {
  const x = structuredClone(original);
  for (const [a, b] of [
    [x.upperCyme.firstFace, x.faceIds.indexOf(band + "6/78")],
    [x.faceIds.indexOf(band + "7/1"), x.faceIds.indexOf(band + "6/40")],
    [
      x.faceIds.indexOf(x.sixthYoungPads.pads[0].owner + "/f/crest/3"),
      x.faceIds.indexOf(band + "6/60"),
    ],
  ]) {
    const qa = triple(x, a),
      qb = triple(x, b);
    x.index.set(qb, a * 3);
    x.index.set(qa, b * 3);
    for (const q of [x.faceIds, x.faceOwners]) [q[a], q[b]] = [q[b], q[a]];
    if (x.upperCyme.firstFace === a) x.upperCyme.firstFace = b;
  }
  verify(x, graftFifthYoungAndroecium(x));
});
test("mutations in real triangles, chamber, ancestry and points fail before any graft", () => {
  const q = original.faceIds.indexOf(band + "6/0"),
    mate = original.faceIds.indexOf(band + "7/1"),
    i = original.index[q * 3];
  const edits: ((x: Parent) => void)[] = [
    (m) => {
      m.faceIds[q] += "/stale";
    },
    (m) => {
      m.faceOwners[q] = base + "receptacle/lining";
    },
    (m) => {
      const [a, b, c] = triple(m, q);
      m.index.set([a, c, b], q * 3);
    },
    (m) => {
      m.index[3 * mate] = m.youngBudFifth.floor.center;
    },
    (m) => {
      m.index.set(triple(m, mate), 3 * 2);
    },
    (m) => {
      m.faceIds[10] = m.faceIds[mate];
    },
    (m) => {
      m.vertexIds[i] += "/stale";
    },
    (m) => {
      m.fifthIncludedCorolla.inner[7][0] = m.fifthIncludedCorolla.inner[8][0];
    },
    (m) => {
      m.upperCyme.branches[0].tip.kind = "mature";
    },
    (m) => {
      m.upperCyme.firstFace++;
    },
    (m) => {
      m.youngBudFifth.floor.center = m.sixthYoungBud.proofFloor.center;
    },
    (m) => {
      m.vertexOwners[m.sixthYoungBud.proofFloor.center] =
        base + "young-corolla";
    },
    (m) => {
      m.index[3 * q] = m.sixthYoungBud.corolla.aperture[0];
    },
    (m) => {
      m.faceOwners[0] += "/stale";
    },
    (m) => {
      m.position[3 * i] = NaN;
    },
    (m) => {
      new Uint32Array(m.position.buffer)[3 * i] ^= 1;
    },
    (m) => {
      m.index = m.index.slice(0, -3);
    },
  ];
  for (const v of [
    i,
    original.youngBudFifth.floor.center,
    original.sixthYoungBud.proofFloor.center,
    original.fourthGynoecium.stigma.tip,
  ])
    edits.push((m) => {
      const j = 3 * v;
      new BigUint64Array(m.referencePosition.buffer)[j] ^= 1n;
      assert.notEqual(m.referencePosition[j], original.referencePosition[j]);
      assert.equal(Math.fround(m.referencePosition[j]), original.position[j]);
    });
  for (const edit of edits) {
    const m = structuredClone(original);
    edit(m);
    assert.throws(
      () => graftFifthYoungAndroecium(m),
      /fifth|rounding/i,
      edit.toString(),
    );
  }
});
test("refuses stale six-bud geometry or substituted sixth pad bits, identity or metadata", () => {
  const historical = buildBorageFifthYoungIncludedCorolla();
  assert.throws(
    () => graftFifthYoungAndroecium(historical as Parent),
    /fifth.*layout/,
  );
  assert.throws(
    () =>
      graftFifthYoungAndroecium({
        ...historical,
        sixthYoungPads: original.sixthYoungPads,
      }),
    /fifth.*source size/,
  );
  const expected = original.sixthYoungPads.pads[0];
  for (const [mutate, why] of [
    [
      (m: Parent) => {
        m.sixthYoungPads.pads[0].rim[0] = m.youngBudFifth.floor.center;
      },
      /fifth.*source lineage/,
    ],
    [
      (m: Parent) => {
        const p = expected.crest * 3;
        new BigUint64Array(m.referencePosition.buffer)[p] ^= 1n;
        assert.equal(Math.fround(m.referencePosition[p]), m.position[p]);
      },
      /fifth.*point pin/,
    ],
    [
      (m: Parent) => {
        const f = m.faceIds.indexOf(expected.owner + "/f/crest/3");
        m.faceIds[f] += "/stale";
      },
      /fifth.*face ID or owner/,
    ],
  ] as const) {
    const m = structuredClone(original);
    mutate(m);
    assert.throws(() => graftFifthYoungAndroecium(m), why);
  }
});
test("rejects a repeated role, a re-opened port and 0xffff overflow", () => {
  assert.throws(
    () => graftFifthYoungAndroecium(buildBorageFifthYoungAndroecium()),
    /fifth/i,
  );
  const p = {
    ...original,
    ports: { ...original.ports, fifth: original.youngBudFifth.floor },
  };
  assert.throws(() => graftFifthYoungAndroecium(p), /fifth/i);
  const m = { ...original, vertexIds: Array<string>(65536 - 515).fill("bad") };
  assert.throws(() => graftFifthYoungAndroecium(m), /Uint16/);
});
