const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { parseSync, traverse } = require('@babel/core');

function checkLayout(source) {
  const issues = [];
  const ast = parseSync(source, { configFile: false, babelrc: false, parserOpts: { plugins: ['jsx'] } });
  traverse(ast, {
    JSXElement({ node }) {
      const { name, attributes } = node.openingElement;
      const attr = key => attributes.find(a => a.name?.name === key);
      const children = node.children.filter(c => c.type === 'JSXElement');
      const line = node.loc.start.line;
      if (name.name === 'Modal') {
        const root = children[0];
        const translucent = attr('statusBarTranslucent');
        if ((!translucent || translucent.value?.expression?.value === false) && root &&
          (root.openingElement.name.name === 'PrivacyAgreement' ||
          /paddingTop:\s*insets\.top/.test(source.slice(root.start, root.openingElement.end)))) {
          issues.push('重复预留状态栏空间 L' + line);
        }
      }
      if (name.name === 'ScrollView' && !attr('horizontal')) {
        const style = attr('contentContainerStyle')?.value?.expression;
        if (style?.properties?.some(p => p.key?.name === 'flexGrow' && p.value?.value > 0) &&
          !style.properties.some(p => p.key?.name === 'flexDirection' && p.value?.value === 'row') &&
          children.some(c => c.openingElement.name.name === 'Btn')) {
          issues.push('按钮会填满纵向剩余空间 L' + line);
        }
      }
    },
  });
  return issues;
}

test('全屏弹层避免重复安全区，纵向滚动容器避免直接拉伸共享按钮', () => {
  assert.equal(checkLayout('<Modal><View style={{ paddingTop: insets.top }} /></Modal>').length, 1);
  assert.equal(checkLayout('<ScrollView contentContainerStyle={{ flexGrow: 1 }}><Btn /></ScrollView>').length, 1);
  const issues = [];
  for (const file of fs.globSync(['App.js', 'src/**/*.js'])) {
    const source = fs.readFileSync(file, 'utf8');
    if (/<(Modal|ScrollView)\b/.test(source)) {
      issues.push(...checkLayout(source).map(issue => file + ' ' + issue));
    }
  }
  assert.deepEqual(issues, []);
});

test('行程详情由外层处理安全区，统计标题和历史操作区允许换行', () => {
  const targets = {
    'TripDetailView': ['cardHeaderRow'],
    'FocusHistoryModal': ['recordHeader'],
    'insights/TravelHistoryModal': ['tripHead', 'tripMeta'],
    'insights/FocusInsights': ['cardHeader', 'chartHeader', 'catDistHeader', 'catDistRight'],
    'insights/TravelInsights': ['cardHeader', 'chartHeader', 'routeHeaderLeft'],
  };
  for (const [component, rows] of Object.entries(targets)) {
    const source = fs.readFileSync('src/components/' + component + '.js', 'utf8');
    if (component === 'TripDetailView') assert.doesNotMatch(source, /insets\.top/);
    const ast = parseSync(source, { configFile: false, babelrc: false, parserOpts: { plugins: ['jsx'] } });
    const wrapping = new Set();
    traverse(ast, {
      ObjectProperty({ node }) {
        if (node.value.properties?.some(p => p.key?.name === 'flexWrap' && p.value?.value === 'wrap')) {
          wrapping.add(node.key.name);
        }
      },
    });
    for (const row of rows) assert.ok(wrapping.has(row), component + ' ' + row);
  }
});
