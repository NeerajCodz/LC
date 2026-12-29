import {
  closeSync,
  lstatSync,
  openSync,
  opendirSync,
  readFileSync,
  writeFileSync,
  type BigIntStats,
} from "node:fs";
import { dirname, isAbsolute, join, parse, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type {
  LocalReleaseIdentity,
  LocalReleasePointer,
} from "./local-release-transaction.js";

const markerName = ".registry-release-pointer";
const markerVersion = "lc-registry-release-pointer:v1\n";
const databaseName = "release-pointer.sqlite";
const applicationId = 0x4c435250; // LCRP
const schemaVersion = 1;
const tableSql = `CREATE TABLE release_pointer (
  singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
  sha256 TEXT,
  byte_length INTEGER,
  CHECK (
    (sha256 IS NULL AND byte_length IS NULL) OR
    (sha256 IS NOT NULL AND byte_length IS NOT NULL AND
      length(sha256) = 64 AND length(CAST(sha256 AS BLOB)) = 64 AND
      sha256 NOT GLOB '*[^0-9a-f]*' AND
      byte_length BETWEEN 1 AND ${Number.MAX_SAFE_INTEGER})
  )
) STRICT`;

function requireRoot(input: string): string {
  const windows = process.platform === "win32";
  if (typeof input !== "string" || !isAbsolute(input) || input.includes("\0")) {
    throw new TypeError(
      "Local release pointer root must be an absolute local path",
    );
  }
  const anchor = parse(input).root;
  const root = resolve(input);
  const segments = input.slice(anchor.length).split(windows ? /[\\/]/ : "/");
  if (
    root === parse(root).root ||
    (windows && !/^[a-z]:[\\/]$/i.test(anchor)) ||
    segments.some(
      (part) =>
        part === "." ||
        part === ".." ||
        (windows && (/[:<>"|?*]/.test(part) || /[. ]$/.test(part))),
    )
  ) {
    throw new TypeError(
      "Local release pointer root must be a dedicated local directory without path aliases",
    );
  }
  for (let path = root; ; path = dirname(path)) {
    if (!lstatSync(path).isDirectory()) {
      throw new Error(`Not a real local release pointer directory: ${path}`);
    }
    if (path === dirname(path)) break;
  }
  return root;
}

function privateFile(path: string): BigIntStats | undefined {
  const stats = lstatSync(path, { bigint: true, throwIfNoEntry: false });
  if (stats && (!stats.isFile() || stats.nlink !== 1n)) {
    throw new Error(
      `Not a private regular local release pointer file: ${path}`,
    );
  }
  return stats;
}

function markerFor(file: BigIntStats): string {
  return `${markerVersion}${file.dev}:${file.ino}\n`;
}

function validDigest(value: unknown): value is string {
  return (
    typeof value === "string" && value.length === 64 && !/[^0-9a-f]/.test(value)
  );
}

function validLength(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function requireIdentity(sha256: unknown, byteLength: unknown): void {
  if (!validDigest(sha256) || !validLength(byteLength)) {
    throw new TypeError(
      "Local release pointer identity requires a lowercase SHA-256 digest and a positive safe byte length",
    );
  }
}

function readIdentity(
  row: Record<string, unknown> | undefined,
): LocalReleaseIdentity | null {
  if (row?.singleton === 1) {
    const { sha256, byte_length: byteLength } = row;
    if (sha256 === null && byteLength === null) return null;
    if (validDigest(sha256) && validLength(byteLength))
      return { sha256, byteLength };
  }
  throw new Error("Invalid local release pointer row");
}

function immediate<T>(database: DatabaseSync, action: () => T): T {
  database.exec("BEGIN IMMEDIATE");
  try {
    const result = action();
    database.exec("COMMIT");
    return result;
  } catch (error) {
    if (database.isTransaction) database.exec("ROLLBACK");
    throw error;
  }
}

/**
 * Open the candidate-only pointer in a caller-owned, existing local directory.
 * First provision requires an empty directory. Reopen requires its versioned
 * marker and original database file; an interrupted provision is not adopted.
 * The caller must control the directory and ancestors, serialize provisioning,
 * and close each handle. Filesystem replacement by other writers is out of scope.
 */
export function openLocalReleasePointer(options: {
  root: string;
}): LocalReleasePointer & { close(): void } {
  const root = requireRoot(options.root);
  const markerPath = join(root, markerName);
  const databasePath = join(root, databaseName);
  const marker = privateFile(markerPath);
  if (!marker) {
    const directory = opendirSync(root, { bufferSize: 1 });
    try {
      if (directory.readSync()) {
        throw new Error(`Local release pointer root is not empty: ${root}`);
      }
    } finally {
      directory.closeSync();
    }
    closeSync(openSync(databasePath, "wx", 0o600));
  }
  const file = privateFile(databasePath);
  if (!file)
    throw new Error(`Missing local release pointer database: ${databasePath}`);
  const expectedMarker = markerFor(file);
  if (
    marker &&
    (marker.size !== BigInt(expectedMarker.length) ||
      readFileSync(markerPath, "utf8") !== expectedMarker)
  ) {
    throw new Error(
      `Unrecognized local release pointer marker or replaced database: ${root}`,
    );
  }
  // DELETE rollback journals are owned SQLite files, including hot journals
  // after a process crash. Never open a WAL layout or follow sidecar links.
  privateFile(`${databasePath}-journal`);
  if (
    privateFile(`${databasePath}-wal`) ||
    privateFile(`${databasePath}-shm`)
  ) {
    throw new Error("Unsupported local release pointer journal mode");
  }

  const database = new DatabaseSync(databasePath, { timeout: 1000 });
  try {
    if (
      database.prepare("PRAGMA journal_mode").get()?.journal_mode !== "delete"
    ) {
      throw new Error("Unsupported local release pointer journal mode");
    }
    database.exec("PRAGMA trusted_schema = OFF; PRAGMA synchronous = FULL");
    if (!marker) {
      immediate(database, () => {
        database.exec(`
          PRAGMA application_id = ${applicationId};
          PRAGMA user_version = ${schemaVersion};
          ${tableSql};
          INSERT INTO release_pointer VALUES (1, NULL, NULL);
        `);
      });
    }
    if (
      database.prepare("PRAGMA application_id").get()?.application_id !==
        applicationId ||
      database.prepare("PRAGMA user_version").get()?.user_version !==
        schemaVersion
    ) {
      throw new Error(
        "Unrecognized local release pointer database or schema version",
      );
    }
    const schema = database
      .prepare("SELECT sql FROM sqlite_schema LIMIT 2")
      .all();
    if (schema.length !== 1 || schema[0]?.sql !== tableSql) {
      throw new Error("Invalid local release pointer schema");
    }
    const read = database.prepare(
      "SELECT singleton, sha256, byte_length FROM release_pointer LIMIT 2",
    );
    const rows = read.all();
    if (rows.length !== 1) throw new Error("Invalid local release pointer row");
    readIdentity(rows[0]);
    const swap = database.prepare(`
      UPDATE release_pointer SET sha256 = ?, byte_length = ?
      WHERE singleton = 1 AND sha256 IS ? AND byte_length IS ?
    `);
    if (!marker) {
      writeFileSync(markerPath, expectedMarker, {
        flag: "wx",
        mode: 0o600,
        flush: true,
      });
    }

    return {
      async read() {
        return readIdentity(read.get());
      },
      async compareAndSwap(expected, next) {
        const { sha256, byteLength } = next;
        const expectedSha256 = expected === null ? null : expected.sha256;
        const expectedLength = expected === null ? null : expected.byteLength;
        requireIdentity(sha256, byteLength);
        if (expected !== null) requireIdentity(expectedSha256, expectedLength);
        return immediate(
          database,
          () =>
            swap.run(sha256, byteLength, expectedSha256, expectedLength)
              .changes === 1,
        );
      },
      close() {
        if (database.isOpen) database.close();
      },
    };
  } catch (error) {
    database.close();
    throw error;
  }
}
