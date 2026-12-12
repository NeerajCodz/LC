import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const moduleUrl = process.env.LC_BUNDLED_SYNTHETIC_MODULE;
const pythonExecutable = process.env.LC_BUNDLED_SYNTHETIC_PYTHON ?? "python3";
assert.ok(moduleUrl, "Pass the fresh strict compiler's absolute module URL");
const preview = await import(moduleUrl);
const fixtureFile = new URL("fresh-wedge.json", import.meta.url);
const fixture = readFileSync(fixtureFile, "utf8");
const recipe = () => JSON.parse(fixture);
const sha = (b) => createHash("sha256").update(b).digest("hex");
const desc = (w) => JSON.parse(w.descriptorJson);
const rewrite = (d) => JSON.stringify(d);
const write = (r = fixture) => {
  assert.equal(typeof preview.writeBundledSyntheticScene, "function");
  return preview.writeBundledSyntheticScene(r);
};
const read = (json, bytes) => {
  assert.equal(typeof preview.readBundledSyntheticScene, "function");
  return preview.readBundledSyntheticScene(json, bytes);
};
const error = (code) => ({ name: "BundledSyntheticSceneError", code });

test("fresh nominal wedge resolves included recipe, opaque placement and a graph anchor without external source", async () => {
  const w = await write();
  const d = desc(w);
  assert.equal(w.bytes.length, 72);
  const s = await read(w.descriptorJson, w.bytes);
  assert.equal(d.definition.source, null);
  assert.equal(d.definition.graph.calibration.status, "synthetic");
  assert.equal(d.provenance.kind, "bundled-synthetic");
  assert.equal(d.instance.placementKey, '["loom/β","panel/δ"]');
  assert.deepEqual(s.getPosition(3), [1.125, 0.5, 0.1875]);
  assert.deepEqual(s.getTriangle(0), [0, 1, 2]);
  assert.deepEqual(s.getTriangle(1), [1, 3, 2]);
  assert.deepEqual(s.anchor, {
    organId: "panel/δ",
    parentOrganId: "axis/seed",
    localPosition: [0, 0, 0],
    parentPosition: [0.25, 0.5, -0.125],
  });
  assert.deepEqual(s.recipe, { spanM: 1.125, reachM: 0.5, riseM: 0.1875 });
  assert.deepEqual(s.serialize(), w);
  assert.deepEqual(
    d.provenance.members.map((m) => [m.role, m.byteOffset, m.byteLength]),
    [
      ["recipe-parameters", 0, 12],
      ["evaluated-position", 12, 48],
      ["evaluated-index", 60, 12],
    ],
  );
  for (const member of d.provenance.members) {
    assert.equal(
      member.sha256,
      sha(
        w.bytes.subarray(
          member.byteOffset,
          member.byteOffset + member.byteLength,
        ),
      ),
    );
  }
  assert.ok(Object.isFrozen(s.anchor.parentPosition));
  assert.ok(Object.isFrozen(s.getPosition(0)));
  assert.throws(() => s.getPosition(4), error("bounds"));
  assert.throws(() => s.getTriangle(2), error("bounds"));
});

test("landed CORE-001 defineEvaluation accepts the exact authored synthetic definition with null source", async () => {
  const { descriptorJson } = await write();
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (
        specifier === "@lc/core/preview" &&
        context.parentURL?.endsWith(
          "/CORE-001/evaluation-contract/contract.mts",
        )
      ) {
        return { shortCircuit: true, url: new URL("index.js", moduleUrl).href };
      }
      return next(specifier, context);
    },
  });
  try {
    const contract =
      await import("../../../../tests/evidence/tickets/CORE-001/evaluation-contract/contract.mts");
    const definition = JSON.parse(descriptorJson).definition;
    assert.deepEqual(contract.defineEvaluation(definition), definition);
    assert.throws(
      () => contract.defineEvaluation({ ...definition, source: {} }),
      /synthetic coordinates/,
    );
  } finally {
    hooks.deregister();
  }
});

test("unsupported schema, derivative, fake locator, unknown scale and malformed recipe fail before acceptance", async () => {
  for (const [change, code] of [
    [
      (d) => {
        d.schema = "lc-core002-bundled-synthetic-scene/2";
      },
      "schema",
    ],
    [
      (d) => {
        d.representation = "distribution-derivative";
      },
      "schema",
    ],
    [
      (d) => {
        d.definition.source = {};
      },
      "provenance",
    ],
    [
      (d) => {
        d.definition.graph.origin = "legacy-head";
      },
      "graph",
    ],
    [
      (d) => {
        d.definition.graph.units.length = "source-unit";
      },
      "graph",
    ],
    [
      (d) => {
        d.instance.organId = "unknown";
      },
      "binding",
    ],
    [
      (d) => {
        d.instance.organId = "axis/seed";
      },
      "binding",
    ],
    [
      (d) => {
        d.recipe.spanM = 0;
      },
      "recipe",
    ],
    [
      (d) => {
        d.recipe.reachM = 1e-48;
      },
      "recipe",
    ],
    [
      (d) => {
        d.recipe.riseM = -0.25;
      },
      "recipe",
    ],
    [
      (d) => {
        d.recipe.riseM = 1e100;
      },
      "recipe",
    ],
    [
      (d) => {
        d.recipe.execute = "untrusted expression";
      },
      "recipe",
    ],
  ]) {
    const r = recipe();
    change(r);
    await assert.rejects(write(rewrite(r)), error(code), String(change));
  }
});

test("writer accepts only one recipe; altered recipe means new binary and individual changed digests", async () => {
  const prior = await write();
  const other = recipe();
  other.recipe.riseM = 0.75;
  const changed = await write(rewrite(other));
  const before = desc(prior),
    after = desc(changed);
  assert.notEqual(after.buffer.sha256, before.buffer.sha256);
  assert.notEqual(
    after.provenance.members[0].sha256,
    before.provenance.members[0].sha256,
  );
  assert.notEqual(
    after.provenance.members[1].sha256,
    before.provenance.members[1].sha256,
  );
  assert.equal(
    after.provenance.members[2].sha256,
    before.provenance.members[2].sha256,
  );
  assert.deepEqual(
    (await read(changed.descriptorJson, changed.bytes)).getPosition(3),
    [1.125, 0.5, 0.75],
  );
});

test("decoder rejects wrong lengths/offsets/digests and rehashed bytes that were not produced by included recipe", async () => {
  const w = await write();
  const broken = w.bytes.slice();
  broken[16] ^= 1;
  await assert.rejects(read(w.descriptorJson, broken), error("checksum"));
  await assert.rejects(
    read(w.descriptorJson, w.bytes.subarray(1)),
    error("layout"),
  );
  await assert.rejects(
    read(" " + w.descriptorJson, w.bytes),
    error("canonical"),
  );
  for (const [f, code] of [
    [
      (d) => {
        d.provenance.members[1].byteOffset = 8;
      },
      "layout",
    ],
    [
      (d) => {
        d.provenance.members[0].sha256 = "0".repeat(64);
      },
      "checksum",
    ],
    [
      (d) => {
        d.instance.placementKey = '["forged","panel/δ"]';
      },
      "canonical",
    ],
    [
      (d) => {
        d.mesh.bounds.max[2] = 0;
      },
      "canonical",
    ],
  ]) {
    const d = desc(w);
    f(d);
    await assert.rejects(read(rewrite(d), w.bytes), error(code));
  }
  for (const [edit, wanted] of [
    [(view) => view.setFloat32(24, 0.75, true), "recipe-mismatch"],
    [(view) => view.setFloat32(0, Number.NaN, true), "recipe"],
    [(view) => view.setUint16(70, 4, true), "recipe-mismatch"],
  ]) {
    const bytes = w.bytes.slice();
    edit(new DataView(bytes.buffer));
    const d = desc(w);
    d.buffer.sha256 = sha(bytes);
    for (const m of d.provenance.members)
      m.sha256 = sha(bytes.subarray(m.byteOffset, m.byteOffset + m.byteLength));
    await assert.rejects(read(rewrite(d), bytes), error(wanted));
  }
});

test("the private decoder snapshots exact caller bytes before hashes and returns detached copies", async () => {
  const w = await write();
  const caller = Uint8Array.from([255, ...w.bytes, 255]);
  const reading = read(w.descriptorJson, caller.subarray(1, -1));
  caller.fill(0);
  const s = await reading;
  s.serialize().bytes.fill(1);
  assert.deepEqual(s.serialize(), w);
});

test("payload/member hashes are independent of authored instance label but bindings are not", async () => {
  const first = await write();
  const revised = recipe();
  revised.definition.definitionId = "contract/a-distinct-label";
  revised.definition.definitionVersion = "different";
  revised.instance.instanceId = "loom/other";
  const second = await write(rewrite(revised));
  assert.deepEqual(second.bytes, first.bytes);
  assert.deepEqual(desc(second).provenance, desc(first).provenance);
  assert.notEqual(
    desc(second).instance.placementKey,
    desc(first).instance.placementKey,
  );
  assert.notEqual(second.descriptorJson, first.descriptorJson);
});

test("a valid unknown-scale CORE-001 graph cannot be laundered into synthetic metres", async () => {
  const input = recipe();
  const graph = input.definition.graph;
  graph.origin = "legacy-head";
  graph.units.length = "source-unit";
  graph.calibration = {
    status: "unknown",
    sourceReference: "An uncalibrated example deliberately not supplied",
    metersPerSourceUnit: null,
    dimensionalReference: null,
    uncertaintyMeters: null,
    legacyToSI: null,
  };
  // CORE-001 can represent the lack of calibration; this proof intentionally cannot.
  const core = await import(new URL("index.js", moduleUrl));
  assert.equal(core.parseOrganGraph(graph).calibration.status, "unknown");
  await assert.rejects(write(rewrite(input)), error("graph"));
});

test("canonical descriptor length uses the same escaped UTF-16 limit for writers and readers", async () => {
  const textFor = (id) => {
    const fresh = recipe();
    fresh.instance.instanceId = id;
    return rewrite(fresh);
  };
  const rejected = textFor("b".repeat(7450));
  assert.ok(rejected.length < 16_384);
  let returned;
  await assert.rejects(async () => {
    returned = await write(rejected);
  }, error("schema"));
  assert.equal(
    returned,
    undefined,
    "oversize must not resolve to a partially usable artifact",
  );

  // Exact canonical boundary, measured after both the direct and tuple-encoded
  // instance keys are rendered. No independent limit is imposed on the ID.
  const exact = [
    "b".repeat(7064),
    "b".repeat(7000) + "\\".repeat(21) + "λ",
    "🔸".repeat(3532),
  ];
  for (const id of exact) {
    const valid = await write(textFor(id));
    assert.equal(valid.descriptorJson.length, 16_384);
    const roundTripped = await read(valid.descriptorJson, valid.bytes);
    assert.deepEqual(roundTripped.serialize(), valid);
    assert.equal(desc(valid).instance.instanceId, id);
    await assert.rejects(write(textFor(id + "b")), error("schema"));
    await assert.rejects(
      read(valid.descriptorJson + " ", valid.bytes),
      error("schema"),
    );
    const witness = spawnSync(
      pythonExecutable,
      [
        "-B",
        "-c",
        [
          "import hashlib,json,sys",
          "raw=sys.stdin.buffer.read()",
          "text=raw.decode('utf-8')",
          "d=json.loads(text)",
          "key=json.loads(d['instance']['placementKey'])",
          "assert key == [d['instance']['instanceId'],d['instance']['organId']]",
          "print(json.dumps({'codeUnits':len(text.encode('utf-16-le'))//2, 'utf8Bytes':len(raw), 'sha256':hashlib.sha256(raw).hexdigest()}))",
        ].join("\n"),
      ],
      { input: valid.descriptorJson, encoding: "utf8" },
    );
    if (witness.error) throw witness.error;
    assert.equal(witness.status, 0, witness.stderr);
    assert.deepEqual(JSON.parse(witness.stdout), {
      codeUnits: 16_384,
      utf8Bytes: Buffer.byteLength(valid.descriptorJson),
      sha256: sha(valid.descriptorJson),
    });
  }
  const smaller = await write(textFor("b".repeat(7000)));
  assert.deepEqual(
    (await read(smaller.descriptorJson, smaller.bytes)).serialize(),
    smaller,
  );
});

test("independent Python fixture rejects rehashed negative zero and wrong JSON primitive types alongside Node", async () => {
  const folder = mkdtempSync(join(tmpdir(), "lc-wedge-py-negative-"));
  try {
    const jsonPath = join(folder, "wedge.json");
    const bytesPath = join(folder, "wedge.bin");
    const authorPath = join(folder, "author.json");
    const oracle = fileURLToPath(new URL("oracle.py", import.meta.url));
    const run = (json, bytes) => {
      writeFileSync(jsonPath, json);
      writeFileSync(bytesPath, bytes);
      const witness = spawnSync(
        pythonExecutable,
        ["-B", oracle, jsonPath, bytesPath, authorPath],
        { encoding: "utf8" },
      );
      if (witness.error) throw witness.error;
      return witness;
    };
    writeFileSync(authorPath, fixture);
    const original = await write();
    for (const [name, edit, code] of [
      [
        "rehashed evaluated -0",
        (d, b) => {
          const v = new DataView(b.buffer);
          v.setFloat32(12, -0, true);
          assert.equal(v.getUint32(12, true), 0x80000000);
          d.buffer.sha256 = sha(b);
          const member = d.provenance.members[1];
          member.sha256 = sha(
            b.subarray(
              member.byteOffset,
              member.byteOffset + member.byteLength,
            ),
          );
        },
        "recipe-mismatch",
      ],
      [
        "true is not count 1",
        (d) => {
          d.provenance.members[0].count = true;
        },
        "layout",
      ],
      [
        "true is not version 1",
        (d) => {
          d.provenance.recipe.version = true;
        },
        "canonical",
      ],
      [
        "0 is not measured:false",
        (d) => {
          d.mesh.measured = 0;
        },
        "canonical",
      ],
      [
        "extra top-level field",
        (d) => {
          d.extra = null;
        },
        "schema",
      ],
    ]) {
      const d = desc(original);
      const b = original.bytes.slice();
      edit(d, b);
      const json = rewrite(d);
      await assert.rejects(read(json, b), error(code), name);
      const negative = run(json, b);
      assert.equal(
        negative.status,
        1,
        `Python must reject ${name}: ${negative.stderr}`,
      );
      assert.match(negative.stderr, /FAILED \(failures=1\)/);
    }
    const authoredRise = (value) => {
      const text = fixture.replace('"riseM": 0.1875', `"riseM": ${value}`);
      assert.notEqual(text, fixture);
      return text;
    };
    const signedAuthor = authoredRise("-0.0");
    const positiveAuthor = authoredRise("1e-50");
    const negativeAuthor = authoredRise("-1e-50");
    assert.ok(Object.is(JSON.parse(signedAuthor).recipe.riseM, -0));
    assert.equal(JSON.parse(positiveAuthor).recipe.riseM, 1e-50);
    assert.equal(JSON.parse(negativeAuthor).recipe.riseM, -1e-50);
    const normal = await write(signedAuthor);
    for (const author of [signedAuthor, positiveAuthor]) {
      writeFileSync(authorPath, author);
      const artifact = await write(author);
      assert.deepEqual(artifact, normal);
      assert.equal(new DataView(artifact.bytes.buffer).getUint32(8, true), 0);
      assert.ok(
        Object.is(
          (await read(artifact.descriptorJson, artifact.bytes)).recipe.riseM,
          0,
        ),
      );
      const accepted = run(artifact.descriptorJson, artifact.bytes);
      assert.equal(accepted.status, 0, accepted.stderr);
    }
    await assert.rejects(write(negativeAuthor), error("recipe"));
    writeFileSync(authorPath, negativeAuthor);
    const negative = run(normal.descriptorJson, normal.bytes);
    assert.equal(
      negative.status,
      1,
      "Python must reject a negative authored rise before f32 underflow",
    );
    assert.match(negative.stderr, /FAILED \(failures=1\)/);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
