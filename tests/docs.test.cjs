const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const documents = fs.globSync(['*.md', 'docs/**/*.md', 'store_assets/**/*.md', 'prototypes/**/*.md'], { cwd: root });

test('文档中的相对链接可达，不依赖开发者本机路径', () => {
  const errors = [];
  for (const file of documents) {
    const markdown = read(file).replace(/^```[\s\S]*?^```/gm, '');
    for (const [, href] of markdown.matchAll(/\]\(([^)\s]+)\)/g)) {
      if (/^(https?:|mailto:|#)/i.test(href)) continue;
      const target = decodeURIComponent(href.split(/[?#]/)[0]);
      const resolved = path.resolve(root, path.dirname(file), target);
      if (/^(file:|[a-z]:|[\\/])/i.test(target) ||
          !resolved.startsWith(root + path.sep) || !fs.existsSync(resolved)) {
        errors.push(file + ' → ' + href);
      }
    }
  }
  assert.deepEqual(errors, []);
});

test('Claude 入口只引用共享规则', () => {
  assert.equal(read('CLAUDE.md').trim(), '@AGENTS.md');
  assert.ok(read('AGENTS.md').trim());
});

test('商店当前修订的双语预览、合订稿和发布说明与独立字段一致', () => {
  const text = file => read(file).replace(/\r\n/g, '\n').trim();
  const preview = text('store_assets/index.html');
  const revision = preview.match(/(\d+\.\d+\.\d+)-Store-\d+/);
  assert.ok(revision, '预览缺少物料修订号');
  const base = 'store_assets/' + revision[1];
  for (const file of ['store_assets/README.md', base + '/README.md']) {
    assert.ok(text(file).includes(revision[0]), file);
  }
  const releases = ['zh-CN', 'en-US'].map(lang => {
    const field = name => text(base + '/' + lang + '/text/' + name + '.txt');
    const fields = ['title', 'short', 'full'].map(field);
    for (const value of fields) assert.ok(value && preview.includes(value), lang + ' 预览文案');
    assert.equal(field('listing'), fields.join('\n\n'), lang + ' 合订稿');
    return '<' + lang + '>\n' + field('release-notes') + '\n</' + lang + '>';
  }).join('\n');
  assert.equal(text(base + '/Google-Play.txt'), releases);
  if (JSON.parse(read('app.json')).expo.version === revision[1]) {
    assert.ok(text('release_notes.txt').endsWith(releases), '项目发布说明与商店记录不符');
  }
});

test('主规则中的 npm run 命令均指向已声明的脚本', () => {
  const { scripts } = JSON.parse(read('package.json'));
  const commands = [...read('AGENTS.md').matchAll(/\bnpm run ([\w:.-]+)/g)];
  assert.ok(commands.length > 0, '未找到主规则中的 npm run 命令');
  for (const [, name] of commands) {
    assert.ok(Object.hasOwn(scripts, name), 'package.json 缺少脚本 ' + name);
  }
});

test('决策编号唯一且不复用已撤档编号', () => {
  const retired = read('docs/decisions/README.md').match(/已撤档编号（不复用） ([\d、]+)/)[1].split('、');
  const owners = new Map(retired.map(id => [Number(id), '已撤档']));
  assert.equal(owners.size, retired.length);
  for (const file of documents) {
    for (const [, id] of read(file).matchAll(/^## 决策 (\d+)\b/gm)) {
      const number = Number(id);
      assert.ok(!owners.has(number), id + ' 重复于 ' + owners.get(number) + ' 和 ' + file);
      owners.set(number, file);
    }
  }
  assert.ok(owners.size > retired.length, '未找到决策标题，请检查编号格式');
});

test('发布说明的版本和 Android 版本代码与 Expo 配置一致', () => {
  const { version, android } = JSON.parse(read('app.json')).expo;
  const notes = read('release_notes.txt');
  const header = notes.match(/^TimeFlow v(\S+) Release Notes \(Google Play - versionCode: (\d+)\)\r?$/m);
  assert.ok(header, '缺少发布说明版本行');
  assert.equal(header[1], version);
  assert.equal(Number(header[2]), android.versionCode);
  for (const [, label] of notes.matchAll(/^v(\S+) (?:更新说明|What's New)/gm)) {
    assert.equal(label, version);
  }
});
