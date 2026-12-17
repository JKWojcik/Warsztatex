import { expect, vi, type MockInstance } from "vitest";

const ENVELOPE_KEYS = new Set(["ts", "level", "event", "requestId", "cfRay", "userId"]);

type ConsoleMethod = "info" | "warn" | "error";

interface RawConsoleRecord {
  id: number;
  method: ConsoleMethod;
  line: string;
}

export interface CapturedLogEntry {
  id: number;
  method: ConsoleMethod;
  ts: unknown;
  level: string;
  event: string;
  requestId: string | null;
  cfRay: string | null;
  userId: string | null;
  fields: Record<string, unknown>;
  raw: Record<string, unknown>;
}

export interface LogCapture {
  entries(): CapturedLogEntry[];
  lines(): string[];
  events(): string[];
  entriesFor(event: string): CapturedLogEntry[];
  single(event: string): CapturedLogEntry;
  expectEvents(expected: readonly string[]): void;
  expectExactFields(entry: CapturedLogEntry, expected: Record<string, unknown>): void;
  expectNoForbiddenKeys(forbidden: readonly string[]): void;
  expectNoMarkers(markers: readonly string[]): void;
  expectEmpty(): void;
  restore(): void;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringifyConsoleArgument(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }

  if (typeof value === "undefined") {
    return "undefined";
  }

  if (value instanceof Error) {
    return `${value.name}: ${value.message}`;
  }

  const serialized: unknown = JSON.stringify(value);

  return typeof serialized === "string" ? serialized : "[unserializable]";
}

function parseEntry(record: RawConsoleRecord): CapturedLogEntry {
  const parsed: unknown = JSON.parse(record.line);

  if (!isRecord(parsed)) {
    throw new Error("Expected a JSON object log entry");
  }

  const fields: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(parsed)) {
    if (!ENVELOPE_KEYS.has(key)) {
      fields[key] = value;
    }
  }

  return {
    id: record.id,
    method: record.method,
    ts: parsed.ts,
    level: typeof parsed.level === "string" ? parsed.level : "",
    event: typeof parsed.event === "string" ? parsed.event : "",
    requestId: typeof parsed.requestId === "string" ? parsed.requestId : null,
    cfRay: typeof parsed.cfRay === "string" ? parsed.cfRay : null,
    userId: typeof parsed.userId === "string" ? parsed.userId : null,
    fields,
    raw: parsed,
  };
}

function collectKeys(value: unknown, keys: Set<string>): void {
  if (Array.isArray(value)) {
    for (const item of value) {
      collectKeys(item, keys);
    }

    return;
  }

  if (!isRecord(value)) {
    return;
  }

  for (const [key, child] of Object.entries(value)) {
    keys.add(key);
    collectKeys(child, keys);
  }
}

export function installLogCapture(): LogCapture {
  const records: RawConsoleRecord[] = [];
  let nextId = 0;

  function capture(method: ConsoleMethod, args: unknown[]): void {
    records.push({
      id: nextId,
      method,
      line: args.map((arg) => stringifyConsoleArgument(arg)).join(" "),
    });
    nextId += 1;
  }

  const infoSpy: MockInstance<typeof console.info> = vi
    .spyOn(console, "info")
    .mockImplementation((...args: unknown[]) => {
      capture("info", args);
    });
  const warnSpy: MockInstance<typeof console.warn> = vi
    .spyOn(console, "warn")
    .mockImplementation((...args: unknown[]) => {
      capture("warn", args);
    });
  const errorSpy: MockInstance<typeof console.error> = vi
    .spyOn(console, "error")
    .mockImplementation((...args: unknown[]) => {
      capture("error", args);
    });

  function entries(): CapturedLogEntry[] {
    return records.map((record) => parseEntry(record));
  }

  return {
    entries,
    lines() {
      return records.map((record) => record.line);
    },
    events() {
      return entries().map((entry) => entry.event);
    },
    entriesFor(event) {
      return entries().filter((entry) => entry.event === event);
    },
    single(event) {
      const matching = entries().filter((entry) => entry.event === event);

      if (matching.length !== 1) {
        throw new Error(`Expected exactly one log event ${event}, found ${matching.length}`);
      }

      return matching[0];
    },
    expectEvents(expected) {
      expect(entries().map((entry) => entry.event)).toEqual([...expected]);
    },
    expectExactFields(entry, expected) {
      expect(entry.fields).toEqual(expected);
    },
    expectNoForbiddenKeys(forbidden) {
      for (const entry of entries()) {
        const keys = new Set<string>();
        collectKeys(entry.raw, keys);
        const found = [...keys].filter((key) => forbidden.includes(key));
        expect(found).toEqual([]);
      }
    },
    expectNoMarkers(markers) {
      for (const line of records.map((record) => record.line)) {
        for (const marker of markers) {
          expect(line).not.toContain(marker);
        }
      }
    },
    expectEmpty() {
      expect(records).toEqual([]);
    },
    restore() {
      infoSpy.mockRestore();
      warnSpy.mockRestore();
      errorSpy.mockRestore();
    },
  };
}
