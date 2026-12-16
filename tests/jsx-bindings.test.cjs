const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { transformSync } = require('@babel/core');

function unboundTags(source) {
  const errors = [];
  transformSync(source, {
    configFile: false, babelrc: false, code: false, parserOpts: { plugins: ['jsx'] },
    plugins: [() => ({
      visitor: {
        JSXOpeningElement(path) {
          let tag = path.node.name;
          while (tag.type === 'JSXMemberExpression') tag = tag.object;
          if (tag.type === 'JSXIdentifier' && /^[A-Z]/.test(tag.name) && !path.scope.hasBinding(tag.name)) {
            errors.push(tag.name + ' at line ' + tag.loc.start.line);
          }
        },
      },
    })],
  });
  return errors;
}

test('JSX component references must resolve in scope', () => {
  assert.deepEqual(unboundTags('const Screen = () => <Modal />'), ['Modal at line 1']);
  assert.deepEqual(unboundTags('const Screen = ({ Box }) => <Box.Item />'), []);
  for (const file of fs.globSync(['App.js', 'src/**/*.js'])) {
    const source = fs.readFileSync(file, 'utf8');
    if (/<[A-Z]/.test(source)) assert.deepEqual(unboundTags(source), [], file);
  }
});
