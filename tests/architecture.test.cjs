const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

const ROOT = path.resolve(__dirname, '..');
const SOURCE_EXTENSIONS = ['.js', '.jsx', '.ts', '.tsx'];

function runtimeSources(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) return runtimeSources(file);
    return SOURCE_EXTENSIONS.includes(path.extname(file)) && !file.endsWith('.d.ts') ? [file] : [];
  });
}

function runtimeImports(file, files) {
  const source = ts.createSourceFile(
    file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, false,
    file.endsWith('.js') ? ts.ScriptKind.JSX : undefined,
  );
  const dependencies = new Set();

  function visit(node) {
    let specifier;
    if (ts.isImportDeclaration(node) && !node.importClause?.isTypeOnly) {
      specifier = node.moduleSpecifier;
    } else if (ts.isExportDeclaration(node) && !node.isTypeOnly) {
      specifier = node.moduleSpecifier;
    } else if (ts.isCallExpression(node) && (
      node.expression.kind === ts.SyntaxKind.ImportKeyword
      || (ts.isIdentifier(node.expression) && node.expression.text === 'require')
    )) {
      specifier = node.arguments[0];
    }

    if (specifier && ts.isStringLiteralLike(specifier) && specifier.text.startsWith('.')) {
      const base = path.resolve(path.dirname(file), specifier.text);
      const target = [base, ...SOURCE_EXTENSIONS.map((ext) => base + ext),
        ...SOURCE_EXTENSIONS.map((ext) => path.join(base, 'index' + ext))]
        .find((candidate) => files.has(candidate));
      if (target) dependencies.add(target);
    }
    ts.forEachChild(node, visit);
  }

  visit(source);
  return dependencies;
}

test('App 和 Widget 的运行时模块依赖无循环', () => {
  const files = new Set([
    path.join(ROOT, 'App.js'),
    path.join(ROOT, 'index.js'),
    ...['src', 'widget', 'modules'].flatMap((dir) => runtimeSources(path.join(ROOT, dir))),
  ]);
  const dependencies = new Map([...files].map((file) => [file, runtimeImports(file, files)]));
  const visiting = new Set();
  const visited = new Set();

  function visit(file) {
    if (visiting.has(file)) {
      const stack = [...visiting];
      const cycle = [...stack.slice(stack.indexOf(file)), file];
      assert.fail(cycle.map((item) => path.relative(ROOT, item)).join(' → '));
    }
    if (visited.has(file)) return;
    visiting.add(file);
    for (const dependency of dependencies.get(file)) visit(dependency);
    visiting.delete(file);
    visited.add(file);
  }

  for (const file of files) visit(file);
});
