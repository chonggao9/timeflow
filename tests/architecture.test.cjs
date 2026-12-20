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
    if (entry.isDirectory()) {
      if (['android', 'ios', 'node_modules'].includes(entry.name)) return [];
      return runtimeSources(file);
    }
    return SOURCE_EXTENSIONS.includes(path.extname(file)) && !file.endsWith('.d.ts') ? [file] : [];
  });
}

function runtimeFiles() {
  return new Set([
    path.join(ROOT, 'App.js'),
    path.join(ROOT, 'index.js'),
    ...['src', 'modules'].flatMap((dir) => runtimeSources(path.join(ROOT, dir))),
  ]);
}

function runtimeImports(file, files, includeLazy = true) {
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
    } else if (includeLazy && ts.isCallExpression(node) && (
      node.expression.kind === ts.SyntaxKind.ImportKeyword
      || (ts.isIdentifier(node.expression) && node.expression.text === 'require')
    )) {
      specifier = node.arguments[0];
    }

    if (specifier && ts.isStringLiteralLike(specifier)) {
      if (specifier.text.startsWith('.')) {
        const base = path.resolve(path.dirname(file), specifier.text);
        const target = [base, ...SOURCE_EXTENSIONS.map((ext) => base + ext),
          ...SOURCE_EXTENSIONS.map((ext) => path.join(base, 'index' + ext))]
          .find((candidate) => files.has(candidate));
        if (target) dependencies.add(target);
      } else {
        dependencies.add(specifier.text);
      }
    }
    ts.forEachChild(node, visit);
  }

  visit(source);
  return dependencies;
}

test('App 的运行时模块依赖无循环', () => {
  const files = runtimeFiles();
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
    for (const dependency of dependencies.get(file)) {
      if (dependencies.has(dependency)) visit(dependency);
    }
    visiting.delete(file);
    visited.add(file);
  }

  for (const file of files) visit(file);
});

test('SQLite 原生包只由仓储持有', () => {
  const files = runtimeFiles();
  const owners = [...files].filter((file) => [...runtimeImports(file, files)]
    .some((dependency) => dependency === 'expo-sqlite' || dependency.startsWith('expo-sqlite/')));
  assert.deepEqual(owners, [path.join(ROOT, 'src/storage/store.js')]);
});

test('业务代码通过 store 访问 SQLite 仓储，开关和回退实现只在入口装配', () => {
  const files = runtimeFiles();
  const storage = path.join(ROOT, 'src/storage');
  const entry = path.join(storage, 'store.js');
  const publicFiles = new Set(['store.js', 'preferenceKeys.js', 'profile.js']);
  for (const file of files) {
    if (file === entry) continue;
    for (const dependency of runtimeImports(file, files)) {
      if (path.dirname(dependency) !== storage) continue;
      const name = path.basename(dependency);
      if (path.dirname(file) !== storage) assert.ok(publicFiles.has(name), file + ' → ' + name);
      assert.ok(!['repositoryFlags.js', 'legacyRepositories.js'].includes(name), file + ' → ' + name);
    }
  }
});

test('共享偏好键有唯一来源且备份白名单兼容既有文件', () => {
  const owner = path.join(ROOT, 'src/storage/preferenceKeys.js');
  const sharedKeys = Object.values(require(owner));
  const distinctKeys = new Set(sharedKeys);
  assert.equal(distinctKeys.size, sharedKeys.length);
  assert.deepEqual(require('../src/backup/format.js').PREF_KEYS, [
    'timeflow_profile', 'timeflow_lang', 'timeflow_theme', 'timeflow_skin', 'timeflow_mode',
  ]);

  const files = runtimeSources(path.join(ROOT, 'src'));
  for (const file of files) {
    if (file === owner) continue;
    const source = ts.createSourceFile(
      file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, false,
      file.endsWith('.js') ? ts.ScriptKind.JSX : undefined,
    );
    function visit(node) {
      if (ts.isStringLiteralLike(node) && distinctKeys.has(node.text)) {
        assert.fail(path.relative(ROOT, file) + ' 重复声明了偏好键 ' + node.text);
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
});
