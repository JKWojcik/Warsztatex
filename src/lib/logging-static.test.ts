import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const PAGE_EVENT_PATTERN = /^records\.[a-z0-9_]+$/;
const PAGE_OPERATION_PATTERN = /^records\.[a-z0-9_.]+$/;
const PAGE_LOGGER_METHODS = new Set(["info", "warn", "error"]);
const PAGE_FIELD_KEYS = new Set(["operation", "errorCode"]);

const PAGE_LOGGER_ALLOWLIST: Record<string, number> = {
  "src/pages/index.astro": 2,
  "src/pages/clients/index.astro": 2,
  "src/pages/clients/[id].astro": 3,
  "src/pages/clients/[id]/edit.astro": 5,
  "src/pages/clients/[id]/delete.astro": 3,
  "src/pages/vehicles/index.astro": 2,
  "src/pages/vehicles/new.astro": 1,
  "src/pages/vehicles/[id].astro": 4,
  "src/pages/vehicles/[id]/edit.astro": 7,
  "src/pages/vehicles/[id]/delete.astro": 3,
  "src/pages/services/new.astro": 2,
  "src/pages/services/[id]/edit.astro": 7,
  "src/pages/services/[id]/delete.astro": 5,
};

const EXPECTED_PAGE_LOGGER_CALLS = 46;

interface LoggingViolation {
  file: string;
  line: number;
  rule: string;
}

interface PageAnalysis {
  relativePath: string;
  loggerCalls: number;
  violations: LoggingViolation[];
}

interface ParsedPage {
  relativePath: string;
  sourceFile: ts.SourceFile;
  lineOffset: number;
}

function relativePath(filePath: string): string {
  return path.relative(ROOT, filePath).split(path.sep).join("/");
}

function listFiles(directory: string, predicate: (filePath: string) => boolean): string[] {
  if (!fs.existsSync(directory)) {
    return [];
  }

  const results: string[] = [];
  const entries = fs.readdirSync(directory, { withFileTypes: true });
  entries.sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0));

  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);

    if (entry.isDirectory()) {
      results.push(...listFiles(fullPath, predicate));
    } else if (entry.isFile() && predicate(fullPath)) {
      results.push(fullPath);
    }
  }

  return results;
}

function lineOf(sourceFile: ts.SourceFile, node: ts.Node, lineOffset: number): number {
  return sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1 + lineOffset;
}

function extractFrontmatter(source: string): { code: string; lineOffset: number } | null {
  const withoutBom = source.charCodeAt(0) === 0xfeff ? source.slice(1) : source;
  const lines = withoutBom.split(/\r?\n/);

  if (lines.at(0)?.trim() !== "---") {
    return null;
  }

  const closingIndex = lines.findIndex((line, index) => index > 0 && line.trim() === "---");

  if (closingIndex < 0) {
    throw new Error("Unterminated Astro frontmatter");
  }

  return { code: lines.slice(1, closingIndex).join("\n"), lineOffset: 1 };
}

function parsePage(relativeFile: string, source: string): ParsedPage {
  const frontmatter = extractFrontmatter(source);

  if (frontmatter === null) {
    throw new Error(`Missing Astro frontmatter in ${relativeFile}`);
  }

  return {
    relativePath: relativeFile,
    sourceFile: ts.createSourceFile(relativeFile, frontmatter.code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS),
    lineOffset: frontmatter.lineOffset,
  };
}

function readStaticString(node: ts.Expression): string | null {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return node.text;
  }

  return null;
}

function readPropertyName(name: ts.PropertyName): string | null {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNoSubstitutionTemplateLiteral(name)) {
    return name.text;
  }

  return null;
}

function isReadRecordErrorCodeFallback(node: ts.Expression): boolean {
  if (!ts.isBinaryExpression(node) || node.operatorToken.kind !== ts.SyntaxKind.QuestionQuestionToken) {
    return false;
  }

  const left = node.left;
  const right = node.right;

  if (
    !ts.isCallExpression(left) ||
    !ts.isIdentifier(left.expression) ||
    left.expression.text !== "readRecordErrorCode" ||
    left.arguments.length !== 1
  ) {
    return false;
  }

  return ts.isIdentifier(right) && right.text === "undefined";
}

function isResultErrorCode(node: ts.Expression): boolean {
  return (
    ts.isPropertyAccessExpression(node) &&
    ts.isIdentifier(node.expression) &&
    node.expression.text === "result" &&
    node.name.text === "errorCode"
  );
}

function validateLoggerCall(
  call: ts.CallExpression,
  method: string,
  page: ParsedPage,
  violations: LoggingViolation[],
): void {
  const push = (rule: string): void => {
    violations.push({
      file: page.relativePath,
      line: lineOf(page.sourceFile, call, page.lineOffset),
      rule,
    });
  };

  if (!PAGE_LOGGER_METHODS.has(method)) {
    push("logger method must be info, warn or error");
  }

  if (call.arguments.length !== 2) {
    push("logger call must pass an event and one fields object");
    return;
  }

  const eventArg = call.arguments[0];
  const fieldsArg = call.arguments[1];
  const event = readStaticString(eventArg);

  if (event === null || !PAGE_EVENT_PATTERN.test(event)) {
    push("logger event must be a static records.* literal");
  }

  if (!ts.isObjectLiteralExpression(fieldsArg)) {
    push("logger fields must be an inline object literal");
    return;
  }

  let hasOperation = false;
  let hasErrorCode = false;

  for (const property of fieldsArg.properties) {
    if (ts.isSpreadAssignment(property)) {
      push("logger fields must not use spread");
      continue;
    }

    if (!ts.isPropertyAssignment(property)) {
      push("logger fields must use property assignments");
      continue;
    }

    const key = readPropertyName(property.name);

    if (key === null || !PAGE_FIELD_KEYS.has(key)) {
      push("logger fields may only contain operation and errorCode");
      continue;
    }

    if (key === "operation") {
      if (hasOperation) {
        push("logger fields must not duplicate operation");
      }
      hasOperation = true;
      const operation = readStaticString(property.initializer);

      if (operation === null || !PAGE_OPERATION_PATTERN.test(operation)) {
        push("logger operation must be a static records.* literal");
      }
    } else {
      if (hasErrorCode) {
        push("logger fields must not duplicate errorCode");
      }
      hasErrorCode = true;

      if (!isReadRecordErrorCodeFallback(property.initializer) && !isResultErrorCode(property.initializer)) {
        push("logger errorCode must be readRecordErrorCode(...) ?? undefined or result.errorCode");
      }
    }
  }

  if (!hasOperation) {
    push("logger fields must include operation");
  }
}

function analyzePage(page: ParsedPage): PageAnalysis {
  const violations: LoggingViolation[] = [];
  let loggerCalls = 0;

  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node)) {
      const callee = node.expression;

      if (
        ts.isPropertyAccessExpression(callee) &&
        ts.isIdentifier(callee.expression) &&
        callee.expression.text === "logger"
      ) {
        loggerCalls += 1;
        validateLoggerCall(node, callee.name.text, page, violations);
      }
    }

    if (ts.isIdentifier(node) && node.text === "serializeError") {
      violations.push({
        file: page.relativePath,
        line: lineOf(page.sourceFile, node, page.lineOffset),
        rule: "serializeError is forbidden in page logging",
      });
    }

    if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
      if (ts.isIdentifier(node.expression) && node.expression.text === "console") {
        violations.push({
          file: page.relativePath,
          line: lineOf(page.sourceFile, node, page.lineOffset),
          rule: "console.* is forbidden in pages",
        });
      }
    }

    ts.forEachChild(node, visit);
  };

  visit(page.sourceFile);

  return { relativePath: page.relativePath, loggerCalls, violations };
}

function analyzePageFiles(): PageAnalysis[] {
  const pageFiles = listFiles(path.join(ROOT, "src/pages"), (filePath) => filePath.endsWith(".astro"));

  return pageFiles.map((filePath) => {
    const relativeFile = relativePath(filePath);
    return analyzePage(parsePage(relativeFile, fs.readFileSync(filePath, "utf8")));
  });
}

function collectTsLoggingViolations(relativeFile: string, source: string): LoggingViolation[] {
  const sourceFile = ts.createSourceFile(relativeFile, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const violations: LoggingViolation[] = [];

  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node) && node.text === "serializeError") {
      violations.push({
        file: relativeFile,
        line: lineOf(sourceFile, node, 0),
        rule: "serializeError is forbidden in audited sources",
      });
    }

    if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
      if (ts.isIdentifier(node.expression) && node.expression.text === "console") {
        violations.push({
          file: relativeFile,
          line: lineOf(sourceFile, node, 0),
          rule: "console.* is forbidden in audited sources",
        });
      }
    }

    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return violations;
}

function auditedTsFiles(): string[] {
  const apiFiles = listFiles(path.join(ROOT, "src/pages/api"), (filePath) => {
    const relativeFile = relativePath(filePath);
    return filePath.endsWith(".ts") && !relativeFile.startsWith("src/pages/api/auth/");
  });
  const aiFiles = listFiles(
    path.join(ROOT, "src/lib/ai"),
    (filePath) => filePath.endsWith(".ts") && !filePath.endsWith(".test.ts"),
  );
  const recordFiles = listFiles(path.join(ROOT, "src/lib"), (filePath) => {
    const name = path.basename(filePath);
    return name === "records.ts" || (name.startsWith("record-") && name.endsWith(".ts") && !name.endsWith(".test.ts"));
  });

  return [...apiFiles, ...aiFiles, ...recordFiles];
}

function formatViolation(violation: LoggingViolation): string {
  return `${violation.file}:${violation.line} -> ${violation.rule}`;
}

describe("page logger static guard", () => {
  it("allowlists every page logger call with exact counts", () => {
    const analyses = analyzePageFiles();
    const actualCounts: Record<string, number> = {};

    for (const analysis of analyses) {
      if (analysis.loggerCalls > 0) {
        actualCounts[analysis.relativePath] = analysis.loggerCalls;
      }
    }

    expect(actualCounts).toEqual(PAGE_LOGGER_ALLOWLIST);
    expect(Object.values(actualCounts).reduce((total, count) => total + count, 0)).toBe(EXPECTED_PAGE_LOGGER_CALLS);
    expect(analyses.map((analysis) => analysis.relativePath)).toContain("src/pages/index.astro");
  });

  it("validates every page logger call event and field shape", () => {
    const analyses = analyzePageFiles();
    const violations = analyses.flatMap((analysis) => analysis.violations);

    expect(violations.map(formatViolation)).toEqual([]);
    expect(analyses.reduce((total, analysis) => total + analysis.loggerCalls, 0)).toBe(EXPECTED_PAGE_LOGGER_CALLS);
  });

  it("accepts only static records events, safe operations and approved errorCode expressions", () => {
    const validSource = [
      "---",
      'logger.warn("records.invalid_form", { operation: "records.client.create" });',
      'logger.error("records.client_failed", { operation: "records.client.create", errorCode: readRecordErrorCode(error) ?? undefined });',
      'logger.error("records.vehicle_update_failed", { operation: "records.vehicle.update", errorCode: result.errorCode });',
      "---",
    ].join("\n");

    expect(analyzePage(parsePage("src/pages/synthetic.astro", validSource))).toMatchObject({
      loggerCalls: 3,
      violations: [],
    });
  });

  it("rejects non-static events, spreads, serializeError, console and unsafe errorCode values", () => {
    const invalidSource = [
      "---",
      'logger.warn(eventName, { operation: "records.client.create" });',
      'logger.error("records.client_failed", { ...fields });',
      'logger.error("records.client_failed", { operation: "records.client.create", errorCode: serializeError(error) });',
      'logger.error("records.client_failed", { operation: "records.client.create", errorCode: error.code });',
      'console.error("leak");',
      "---",
    ].join("\n");

    const analysis = analyzePage(parsePage("src/pages/synthetic.astro", invalidSource));
    const rules = analysis.violations.map((violation) => violation.rule);

    expect(analysis.loggerCalls).toBe(4);
    expect(rules).toContain("logger event must be a static records.* literal");
    expect(rules).toContain("logger fields must not use spread");
    expect(rules).toContain("logger fields must include operation");
    expect(rules).toContain("logger errorCode must be readRecordErrorCode(...) ?? undefined or result.errorCode");
    expect(rules).toContain("serializeError is forbidden in page logging");
    expect(rules).toContain("console.* is forbidden in pages");
    expect(analysis.violations.every((violation) => violation.file === "src/pages/synthetic.astro")).toBe(true);
  });
});

describe("audited TypeScript source logging guard", () => {
  it("has no console or serializeError usage in API, AI and record sources", () => {
    const files = auditedTsFiles();
    const violations = files.flatMap((filePath) =>
      collectTsLoggingViolations(relativePath(filePath), fs.readFileSync(filePath, "utf8")),
    );

    expect(files.length).toBeGreaterThan(0);
    expect(files.some((filePath) => filePath.endsWith(".test.ts"))).toBe(false);
    expect(violations.map(formatViolation)).toEqual([]);
  });

  it("rejects console calls and serializeError usage", () => {
    const source = ['console.warn("leak");', "serializeError(error);"].join("\n");
    const violations = collectTsLoggingViolations("src/synthetic.ts", source);

    expect(violations.map((violation) => violation.rule)).toEqual([
      "console.* is forbidden in audited sources",
      "serializeError is forbidden in audited sources",
    ]);
  });
});
