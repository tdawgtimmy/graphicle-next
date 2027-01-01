/**
 * Checks the mechanical rules in docs/agents/stories.md.
 *
 * Usage: node scripts/check-stories.mjs <directory>
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import ts from "typescript";

const HIDDEN_TAGS = ["!dev", "!autodocs", "!manifest"];

const root = process.argv[2] ?? ".";
const files = readdirSync(root, { recursive: true })
  .filter((file) => file.endsWith(".stories.tsx"))
  .sort();

const problems = [];

for (const file of files) {
  const filePath = path.join(root, file);
  const source = ts.createSourceFile(
    filePath,
    readFileSync(filePath, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  );
  const isTest = file.endsWith(".test.stories.tsx");

  const report = (node, message) => {
    const { line } = source.getLineAndCharacterOfPosition(node.getStart());
    problems.push(`${filePath}:${line + 1} ${message}`);
  };

  if (isTest) {
    const text = source.getFullText();
    for (const tag of HIDDEN_TAGS) {
      if (!text.includes(`"${tag}"`)) {
        report(source, `test story file is missing the "${tag}" tag`);
      }
    }
    continue;
  }

  // A written page sits beside its stories and holds their explanations.
  const pagePath = filePath.replace(/\.stories\.tsx$/, ".mdx");
  const page = existsSync(pagePath) ? readFileSync(pagePath, "utf8") : null;
  let exportIndex = 0;

  if (source.getFullText().includes("@summary")) {
    report(source, "@summary is printed on the docs page: remove it");
  }

  const visit = (node) => {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "expect"
    ) {
      report(node, "assertion in a documentation story: move to a test story");
    }
    ts.forEachChild(node, visit);
  };
  visit(source);

  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    const isExported = statement.modifiers?.some(
      (modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword
    );
    if (!isExported) continue;

    const [declaration] = statement.declarationList.declarations;
    const name = declaration.name.getText();
    const isPrimary = exportIndex++ === 0;
    if (page === null) {
      if (ts.getJSDocCommentsAndTags(statement).length === 0) {
        report(statement, `${name} has no JSDoc explanation`);
      }
    } else {
      const isShown =
        new RegExp(`of=\\{\\w+\\.${name}\\}`).test(page) ||
        (isPrimary && page.includes("<Primary"));
      if (!isShown) {
        report(statement, `${name} is not shown on ${path.basename(pagePath)}`);
      }
    }

    const title = declaration.initializer
      ?.getText()
      .match(/^\s{2}name:\s*["'`](.*)["'`],?$/m)?.[1];
    if (title && /\bshould\b|^when\b/i.test(title)) {
      report(statement, `${name} is named like a test: "${title}"`);
    }
  }
}

for (const problem of problems) console.log(problem);
console.log(`${problems.length} problem(s) in ${files.length} story file(s)`);
process.exitCode = problems.length > 0 ? 1 : 0;
