import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

const FORBIDDEN_MODULES = new Set([
  "astro:env/server",
  "src/lib/ai/env.ts",
  "src/lib/ai/gemini.ts",
  "src/lib/ai/groq.ts",
  "src/lib/ai/search.ts",
  "src/lib/ai/account-data.ts",
  "src/lib/supabase.ts",
]);

const FORBIDDEN_AI_SDKS = ["@google/genai", "@google/generative-ai", "googleapis", "groq-sdk", "openai"];
const FORBIDDEN_AI_CALLS = new Set(["insert", "update", "delete", "upsert"]);
const RESOLVE_EXTENSIONS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"];

interface SpecifierReference {
  specifier: string;
  line: number;
}

interface ScriptBlock {
  code: string;
  lineOffset: number;
}

interface ClientRoot {
  file: string;
  relativeFile: string;
  lineOffset: number;
  sourceFile: ts.SourceFile;
}

interface GraphViolation {
  file: string;
  line: number;
  target: string;
}

interface RuntimeViolation {
  file: string;
  line: number;
  target: string;
}

interface PackageViolation {
  file: string;
  line: number;
  target: string;
}

function toRelative(filePath: string): string {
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

function lineOf(sourceFile: ts.SourceFile, node: ts.Node): number {
  return sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
}

function extractInlineScripts(source: string): ScriptBlock[] {
  const blocks: ScriptBlock[] = [];
  const pattern = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let match = pattern.exec(source);

  while (match !== null) {
    const attributes = match[1];
    const body = match[2];
    const isExternal = /\bsrc\s*=/i.test(attributes);
    const isJson = /type\s*=\s*["']application\/(?:ld\+)?json["']/i.test(attributes);

    if (!isExternal && !isJson) {
      const bodyStart = match.index + match[0].indexOf(">") + 1;
      const lineOffset = source.slice(0, bodyStart).split(/\r?\n/).length - 1;
      blocks.push({ code: body, lineOffset });
    }

    match = pattern.exec(source);
  }

  return blocks;
}

function isRuntimeImportDeclaration(node: ts.ImportDeclaration): boolean {
  const clause = node.importClause;

  if (!clause) {
    return true;
  }

  if (clause.phaseModifier === ts.SyntaxKind.TypeKeyword) {
    return false;
  }

  if (clause.name) {
    return true;
  }

  const bindings = clause.namedBindings;

  if (!bindings) {
    return true;
  }

  if (ts.isNamespaceImport(bindings)) {
    return true;
  }

  return bindings.elements.length === 0 || bindings.elements.some((element) => !element.isTypeOnly);
}

function isRuntimeReExport(node: ts.ExportDeclaration): boolean {
  if (!node.moduleSpecifier) {
    return false;
  }

  if (node.isTypeOnly) {
    return false;
  }

  const clause = node.exportClause;

  if (clause && ts.isNamedExports(clause)) {
    return clause.elements.length === 0 || clause.elements.some((element) => !element.isTypeOnly);
  }

  return true;
}

function collectRuntimeSpecifiers(sourceFile: ts.SourceFile): SpecifierReference[] {
  const references: SpecifierReference[] = [];

  const addSpecifier = (expression: ts.Expression): void => {
    if (!ts.isStringLiteral(expression) && !ts.isNoSubstitutionTemplateLiteral(expression)) {
      return;
    }

    references.push({
      specifier: expression.text,
      line: lineOf(sourceFile, expression),
    });
  };

  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) && isRuntimeImportDeclaration(node)) {
      addSpecifier(node.moduleSpecifier);
    } else if (ts.isExportDeclaration(node) && isRuntimeReExport(node)) {
      if (node.moduleSpecifier) {
        addSpecifier(node.moduleSpecifier);
      }
    } else if (ts.isCallExpression(node)) {
      if (node.expression.kind === ts.SyntaxKind.ImportKeyword) {
        if (node.arguments.length > 0) {
          addSpecifier(node.arguments[0]);
        }
      } else if (ts.isIdentifier(node.expression) && node.expression.text === "require") {
        if (node.arguments.length > 0) {
          addSpecifier(node.arguments[0]);
        }
      }
    }

    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return references;
}

function resolveLocalSpecifier(specifier: string, fromFile: string): string | null {
  let basePath: string;

  if (specifier.startsWith("@/")) {
    basePath = path.join(ROOT, "src", specifier.slice(2));
  } else if (specifier.startsWith("./") || specifier.startsWith("../")) {
    basePath = path.resolve(path.dirname(fromFile), specifier);
  } else {
    return null;
  }

  const candidates = [
    basePath,
    ...RESOLVE_EXTENSIONS.map((extension) => `${basePath}${extension}`),
    ...RESOLVE_EXTENSIONS.map((extension) => path.join(basePath, `index${extension}`)),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  }

  return null;
}

function collectClientRoots(): ClientRoot[] {
  const roots: ClientRoot[] = [];
  const tsxFiles = listFiles(
    path.join(ROOT, "src"),
    (filePath) => filePath.endsWith(".tsx") && !filePath.endsWith(".test.tsx"),
  );

  for (const filePath of tsxFiles) {
    const source = fs.readFileSync(filePath, "utf8");
    roots.push({
      file: filePath,
      relativeFile: toRelative(filePath),
      lineOffset: 0,
      sourceFile: ts.createSourceFile(filePath, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX),
    });
  }

  const astroFiles = listFiles(path.join(ROOT, "src"), (filePath) => filePath.endsWith(".astro"));

  for (const filePath of astroFiles) {
    const source = fs.readFileSync(filePath, "utf8");
    const scripts = extractInlineScripts(source);

    scripts.forEach((script, index) => {
      roots.push({
        file: filePath,
        relativeFile: toRelative(filePath),
        lineOffset: script.lineOffset,
        sourceFile: ts.createSourceFile(
          `${filePath}#script-${index}`,
          script.code,
          ts.ScriptTarget.Latest,
          true,
          ts.ScriptKind.TS,
        ),
      });
    });
  }

  return roots;
}

function scriptKindFor(filePath: string): ts.ScriptKind {
  return filePath.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
}

function analyzeClientModule(module: ClientRoot, visited: Set<string>, violations: GraphViolation[]): void {
  for (const reference of collectRuntimeSpecifiers(module.sourceFile)) {
    const line = reference.line + module.lineOffset;

    if (reference.specifier === "astro:env/server") {
      violations.push({ file: module.relativeFile, line, target: reference.specifier });
      continue;
    }

    const resolved = resolveLocalSpecifier(reference.specifier, module.file);

    if (resolved === null) {
      continue;
    }

    const resolvedRelative = toRelative(resolved);

    if (FORBIDDEN_MODULES.has(resolvedRelative)) {
      violations.push({ file: module.relativeFile, line, target: reference.specifier });
      continue;
    }

    if (resolved.endsWith(".astro") || visited.has(resolved)) {
      continue;
    }

    visited.add(resolved);
    const source = fs.readFileSync(resolved, "utf8");
    analyzeClientModule(
      {
        file: resolved,
        relativeFile: resolvedRelative,
        lineOffset: 0,
        sourceFile: ts.createSourceFile(resolved, source, ts.ScriptTarget.Latest, true, scriptKindFor(resolved)),
      },
      visited,
      violations,
    );
  }
}

function collectAiRuntimeFiles(): string[] {
  const libraryFiles = listFiles(
    path.join(ROOT, "src/lib/ai"),
    (filePath) => filePath.endsWith(".ts") && !filePath.endsWith(".test.ts"),
  );
  const routeFiles = listFiles(path.join(ROOT, "src/pages/api/ai"), (filePath) => filePath.endsWith(".ts"));

  return [...libraryFiles, ...routeFiles];
}

function collectAiRuntimeViolationsFromSource(relativeFile: string, source: string): RuntimeViolation[] {
  const sourceFile = ts.createSourceFile(relativeFile, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const violations: RuntimeViolation[] = [];

  const push = (node: ts.Node, target: string): void => {
    violations.push({ file: relativeFile, line: lineOf(sourceFile, node), target });
  };

  const visit = (node: ts.Node): void => {
    if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "console") {
      push(node, `console.${node.name.text}`);
    } else if (
      ts.isElementAccessExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "console"
    ) {
      push(node, "console.[]");
    }

    if (ts.isCallExpression(node)) {
      const callee = node.expression;

      if (ts.isPropertyAccessExpression(callee) && FORBIDDEN_AI_CALLS.has(callee.name.text)) {
        push(node, `.${callee.name.text}`);
      } else if (
        ts.isElementAccessExpression(callee) &&
        ts.isStringLiteral(callee.argumentExpression) &&
        FORBIDDEN_AI_CALLS.has(callee.argumentExpression.text)
      ) {
        push(node, `.${callee.argumentExpression.text}`);
      }
    }

    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return violations;
}

function collectAiRuntimeViolations(filePath: string): RuntimeViolation[] {
  return collectAiRuntimeViolationsFromSource(toRelative(filePath), fs.readFileSync(filePath, "utf8"));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function findDependencyViolations(): PackageViolation[] {
  const packagePath = path.join(ROOT, "package.json");
  const packageText = fs.readFileSync(packagePath, "utf8");
  const parsed: unknown = JSON.parse(packageText);
  const violations: PackageViolation[] = [];
  const lines = packageText.split(/\r?\n/);

  if (!isRecord(parsed)) {
    return violations;
  }

  const dependencySections = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"];

  for (const section of dependencySections) {
    const sectionValue = parsed[section];

    if (!isRecord(sectionValue)) {
      continue;
    }

    for (const dependency of FORBIDDEN_AI_SDKS) {
      if (!(dependency in sectionValue)) {
        continue;
      }

      const line = lines.findIndex((lineText) => lineText.includes(`"${dependency}"`)) + 1;
      violations.push({ file: "package.json", line: line > 0 ? line : 1, target: dependency });
    }
  }

  return violations;
}

function formatViolation(violation: { file: string; line: number; target: string }): string {
  return `${violation.file}:${violation.line} -> ${violation.target}`;
}

describe("client import graph guardrails", () => {
  it("keeps client roots from reaching server-only modules", () => {
    const roots = collectClientRoots();
    expect(roots.length).toBeGreaterThan(0);
    expect(roots.some((root) => root.relativeFile.endsWith(".tsx"))).toBe(true);

    const visited = new Set<string>(
      roots.filter((root) => root.relativeFile.endsWith(".tsx")).map((root) => root.file),
    );
    const violations: GraphViolation[] = [];

    for (const root of roots) {
      analyzeClientModule(root, visited, violations);
    }

    expect(violations.map(formatViolation)).toEqual([]);
  });

  it("collects runtime imports, re-exports, dynamic imports and require while skipping type-only imports", () => {
    const source = [
      'import type { Secret } from "astro:env/server";',
      'import { type Hidden, visible } from "@/lib/ai/config";',
      'export { thing } from "./reexport";',
      'export type { OnlyType } from "./types";',
      'const lazy = import("@/lib/ai/env");',
      'const legacy = require("../lib/supabase");',
    ].join("\n");
    const sourceFile = ts.createSourceFile("probe.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

    expect(collectRuntimeSpecifiers(sourceFile)).toEqual([
      { specifier: "@/lib/ai/config", line: 2 },
      { specifier: "./reexport", line: 3 },
      { specifier: "@/lib/ai/env", line: 5 },
      { specifier: "../lib/supabase", line: 6 },
    ]);
  });
});

describe("AI runtime logging, persistence and dependency guardrails", () => {
  it("does not use console or mutate records in AI runtime sources", () => {
    const files = collectAiRuntimeFiles();
    expect(files.length).toBeGreaterThan(0);

    const violations = files.flatMap((filePath) => collectAiRuntimeViolations(filePath));

    expect(violations.map(formatViolation)).toEqual([]);
  });

  it("rejects console calls and record mutations in AI runtime source", () => {
    const source = [
      'console.warn("leak");',
      'supabase.from("clients").insert({ full_name: "x" });',
      "table.update({ x: 1 });",
      "table.delete();",
      "table.upsert({ x: 1 });",
    ].join("\n");
    const violations = collectAiRuntimeViolationsFromSource("src/lib/ai/synthetic.ts", source);

    expect(violations.map(formatViolation)).toEqual([
      "src/lib/ai/synthetic.ts:1 -> console.warn",
      "src/lib/ai/synthetic.ts:2 -> .insert",
      "src/lib/ai/synthetic.ts:3 -> .update",
      "src/lib/ai/synthetic.ts:4 -> .delete",
      "src/lib/ai/synthetic.ts:5 -> .upsert",
    ]);
  });

  it("does not depend on provider SDK packages", () => {
    const violations = findDependencyViolations();

    expect(violations.map(formatViolation)).toEqual([]);
  });
});
