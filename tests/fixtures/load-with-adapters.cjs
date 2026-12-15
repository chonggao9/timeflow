const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const ROOT = path.resolve(__dirname, '../..');

function loadWithAdapters(file, adapters) {
  const filename = path.join(ROOT, file);
  const source = fs.readFileSync(filename, 'utf8');
  const { outputText } = ts.transpileModule(source, {
    fileName: filename,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  });
  const exports = {};
  new Function('exports', 'require', outputText)(exports, (id) => {
    assert.ok(Object.hasOwn(adapters, id), file + ' 缺少测试依赖 ' + id);
    return adapters[id];
  });
  return exports;
}

module.exports = { loadWithAdapters };
