import { execFile } from "node:child_process";
import {
  closeSync,
  lstatSync,
  openSync,
  opendirSync,
  readFileSync,
  readSync,
  writeFileSync,
  type BigIntStats,
} from "node:fs";
import { dirname, isAbsolute, join, parse, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { promisify } from "node:util";
import type {
  LocalReleaseIdentity,
  LocalReleasePointer,
} from "./local-release-transaction.js";

const markerName = ".registry-release-pointer";
const markerVersion = "lc-registry-release-pointer:v1\n";
const databaseName = "release-pointer.sqlite";
const applicationId = 0x4c435250; // LCRP
const schemaVersion = 1;
const readerWorkerArgument = "--local-release-pointer-reader";
const sqliteReadOnlyRollback = 776; // SQLITE_READONLY_ROLLBACK
const execFileAsync = promisify(execFile);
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

function requireRollbackStorage(databasePath: string, readOnly: boolean): void {
  // DELETE rollback journals are owned SQLite files, including hot journals
  // after a process crash. Never open a WAL layout or follow sidecar links.
  privateFile(`${databasePath}-journal`);
  if (
    privateFile(`${databasePath}-wal`) ||
    privateFile(`${databasePath}-shm`)
  ) {
    throw new Error("Unsupported local release pointer journal mode");
  }
  if (!readOnly) return;

  // A read-only SQLite connection can still create WAL sidecars. Reject a
  // WAL header before SQLite accesses the database. Bytes 18 and 19 are
  // SQLite's file write and read versions; both are 1 in rollback mode.
  const fd = openSync(databasePath, "r");
  try {
    const versions = Buffer.allocUnsafe(2);
    if (
      readSync(fd, versions, 0, versions.length, 18) !== versions.length ||
      versions[0] !== 1 ||
      versions[1] !== 1
    ) {
      throw new Error("Unsupported local release pointer journal mode");
    }
  } finally {
    closeSync(fd);
  }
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
  return openPointer(options.root, false);
}

type LocalReleasePointerReader = {
  read(signal?: AbortSignal): Promise<LocalReleaseIdentity | null>;
  close(): void;
};

type ReaderWorkerResult =
  LocalReleaseIdentity | null | { failure: "storage" | "recovery" };

async function readInWorker(
  root: string,
  signal?: AbortSignal,
): Promise<LocalReleaseIdentity | null> {
  signal?.throwIfAborted();
  // Closing a raw file descriptor on POSIX can release SQLite locks held by
  // other handles in the same process. Isolate the preflight and SQLite read.
  let stdout: string;
  try {
    ({ stdout } = await execFileAsync(
      process.execPath,
      [import.meta.filename, readerWorkerArgument, root],
      {
        cwd: dirname(process.execPath),
        encoding: "utf8",
        // Do not inherit loaders, module search paths or coverage settings.
        env: {
          NODE_ENV: "production",
          SystemRoot:
            process.platform === "win32" ? process.env.SystemRoot : undefined,
        },
        killSignal: "SIGKILL",
        maxBuffer: 4096,
        signal,
        timeout: 5000,
        windowsHide: true,
      },
    ));
  } catch {
    signal?.throwIfAborted();
    throw new Error("Could not run the local release pointer reader");
  }
  signal?.throwIfAborted();
  const result = JSON.parse(stdout) as ReaderWorkerResult;
  if (result && "failure" in result) {
    throw new Error(
      result.failure === "recovery"
        ? "Local release pointer requires writer journal recovery"
        : "Cannot read existing local release pointer storage",
    );
  }
  return result;
}

/**
 * Read an existing marked pointer in a caller-controlled directory without
 * provisioning or recovering it. SQLite's lock and journal checks allow
 * harmless cold journals; a hot journal requiring recovery must be handled
 * by a writer before it can be read. Do not replace the database while the
 * handle is open or change filesystem layout or journal mode during an open
 * or read. Both operations validate and read the pointer in a fresh process.
 */
export async function openLocalReleasePointerReader(options: {
  root: string;
}): Promise<LocalReleasePointerReader> {
  const { root } = options;
  await readInWorker(root);

  let closed = false;
  return {
    async read(signal) {
      if (closed) throw new Error("Local release pointer reader is closed");
      return readInWorker(root, signal);
    },
    close() {
      closed = true;
    },
  };
}

function openPointer(
  input: string,
  readOnly: true,
): LocalReleaseIdentity | null;
function openPointer(
  input: string,
  readOnly: false,
): LocalReleasePointer & { close(): void };
function openPointer(
  input: string,
  readOnly: boolean,
): LocalReleaseIdentity | null | (LocalReleasePointer & { close(): void }) {
  const root = requireRoot(input);
  const markerPath = join(root, markerName);
  const databasePath = join(root, databaseName);
  const marker = privateFile(markerPath);
  if (!marker) {
    if (readOnly)
      throw new Error(`Missing local release pointer marker: ${markerPath}`);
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
  requireRollbackStorage(databasePath, readOnly);

  const database = new DatabaseSync(databasePath, { readOnly, timeout: 1000 });
  try {
    database.exec("PRAGMA trusted_schema = OFF");
    if (
      database.prepare("PRAGMA journal_mode").get()?.journal_mode !== "delete"
    ) {
      throw new Error("Unsupported local release pointer journal mode");
    }
    if (!readOnly) database.exec("PRAGMA synchronous = FULL");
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
    const identity = readIdentity(rows[0]);
    if (readOnly) {
      database.close();
      return identity;
    }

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
    if (database.isOpen) database.close();
    throw error;
  }
}

if (
  import.meta.main &&
  process.argv.length === 4 &&
  process.argv[2] === readerWorkerArgument
) {
  let result: ReaderWorkerResult;
  try {
    result = openPointer(process.argv[3]!, true);
  } catch (error) {
    result = {
      failure:
        error instanceof Error &&
        "errcode" in error &&
        error.errcode === sqliteReadOnlyRollback
          ? "recovery"
          : "storage",
    };
  }
  process.stdout.write(JSON.stringify(result));
}
