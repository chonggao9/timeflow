const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { withAndroidBuild } = require('../tools/android-version.cjs');
const { prepareVersions } = require('../scripts/release.js');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'timeflow-version-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const file = name => path.join(root, name);
  const read = name => fs.readFileSync(file(name), 'utf8');
  const git = (...args) => execFileSync('git', args, { cwd: root, stdio: 'pipe' });
  const version = '2.2.0';
  fs.writeFileSync(file('app.json'), JSON.stringify({ expo: { version, android: { versionCode: 39, package: 'test.app' } } }));
  fs.writeFileSync(file('package.json'), JSON.stringify({ version }));
  fs.writeFileSync(file('package-lock.json'), JSON.stringify({ version, packages: { '': { version } } }));
  fs.writeFileSync(file('release_notes.txt'), 'TimeFlow v2.2.0 Release Notes (Google Play - versionCode: 39)\r\n正文');
  git('init', '-q');
  git('add', '.');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.org', 'commit', '-qm', 'base');
  const apk = file('test.apk');
  const aab = file('test.aab');
  fs.writeFileSync(apk, 'apk');
  fs.writeFileSync(aab, 'aab');
  return { root, file, read, git, apk, aab };
}

test('本地和云端默认只递增代码，手动指定才同步修改版本名', async t => {
  const { root, read, apk, aab } = fixture(t);
  const data = ['app.json', 'package.json', 'package-lock.json'].map(n => JSON.parse(read(n)));
  const cloud = prepareVersions(data, read('release_notes.txt'));
  assert.equal(cloud.version, '2.2.0');
  assert.equal(cloud.android.versionCode, 40);
  await withAndroidBuild(root, undefined, (expo, notes) => {
    assert.equal(expo.version, '2.2.0');
    assert.equal(expo.android.versionCode, 40);
    assert.equal(read('release_notes.txt'), notes);
    assert.match(notes, /versionCode: 40\)\r\n正文$/);
    return [apk, aab];
  });
  await withAndroidBuild(root, undefined, () => [aab]);
  assert.equal(JSON.parse(read('app.json')).expo.android.versionCode, 41);
  assert.equal(JSON.parse(read('app.json')).expo.version, '2.2.0');
  await withAndroidBuild(root, '2.3.0', () => [apk]);
  assert.equal(JSON.parse(read('package.json')).version, '2.3.0');
  const lock = JSON.parse(read('package-lock.json'));
  assert.equal(lock.version, '2.3.0');
  assert.equal(lock.packages[''].version, '2.3.0');
  assert.match(read('release_notes.txt'), /v2\.3\.0 .*versionCode: 42/);
  const files = read('dist/SHA256SUMS.txt').trim().split(/\r?\n/).map(line => line.split('  ')[1]);
  assert.equal(files.length, 4);
  assert.equal(files.filter(f => f.includes('-40-')).length, 2);
  for (const f of files) assert.equal(read('dist/' + f), path.extname(f).slice(1));
});

test('审计、验签或归档失败回滚配置，保留旧包和用户改动，重试复用未交付代码', async t => {
  const { root, file, read, apk } = fixture(t);
  const names = ['app.json', 'package.json', 'package-lock.json', 'release_notes.txt'];
  const before = names.map(read);
  await assert.rejects(withAndroidBuild(root, '2.3.0', () => { throw Error('audit'); }), /audit/);
  assert.deepEqual(names.map(read), before);
  await assert.rejects(withAndroidBuild(root, undefined, () => [apk, file('missing.aab')]));
  assert.deepEqual(names.map(read), before);
  assert.deepEqual(fs.globSync('dist/**/*.apk', { cwd: root }), []);
  await withAndroidBuild(root, undefined, expo => {
    assert.equal(expo.android.versionCode, 40);
    return [apk];
  });
  const index = read('dist/SHA256SUMS.txt');
  await assert.rejects(withAndroidBuild(root, undefined, () => {
    fs.appendFileSync(file('release_notes.txt'), '用户补充');
    return [apk];
  }), /修改/);
  assert.ok(read('release_notes.txt').endsWith('用户补充'));
  assert.equal(read('dist/SHA256SUMS.txt'), index);
  assert.equal(JSON.parse(read('app.json')).expo.android.versionCode, 40);
});

test('双包归档中途出错时移除本轮已复制的文件，不提前消耗编号', async t => {
  const { root, file, read, apk, aab } = fixture(t);
  fs.mkdirSync(file('dist'));
  fs.writeFileSync(file('dist/Android.html'), '用户维护的旧页面');
  await assert.rejects(withAndroidBuild(root, undefined, () => [apk, aab]), /归档入口/);
  assert.equal(read('dist/Android.html'), '用户维护的旧页面');
  assert.ok(!fs.existsSync(file('dist/SHA256SUMS.txt')));
  assert.deepEqual(fs.globSync('dist/**/*.{apk,aab}', { cwd: root }), []);
  assert.equal(JSON.parse(read('app.json')).expo.android.versionCode, 39);
});

test('工作区共享编号与互斥锁，旧分支和归档中的高版本均不得重复占号', async t => {
  const { root, file, git, apk } = fixture(t);
  const other = file('other');
  git('worktree', 'add', '--detach', other, 'HEAD');
  fs.mkdirSync(file('dist'));
  fs.writeFileSync(file('dist/SHA256SUMS.txt'), 'a'.repeat(64) + '  2.2.0/android/archive/TimeFlow-2.2.0-44-old.apk\n');
  await withAndroidBuild(root, undefined, async expo => {
    assert.equal(expo.android.versionCode, 45);
    await assert.rejects(withAndroidBuild(other, undefined, () => [apk]), /锁|正在打包/);
    return [apk];
  });
  await withAndroidBuild(other, undefined, expo => {
    assert.equal(expo.android.versionCode, 46);
    return [apk];
  });
  await assert.rejects(withAndroidBuild(root, '2.2.invalid', () => [apk]));
});

test('未写入清单的归档也占号，超出 Android 版本代码上限时停止', async t => {
  const { root, file, read, apk } = fixture(t);
  const dir = file('dist/2.2.0/android');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'TimeFlow-2.2.0-49-build-0123456789ab.apk'), 'existing');
  await withAndroidBuild(root, undefined, expo => {
    assert.equal(expo.android.versionCode, 50);
    return [apk];
  });
  const config = JSON.parse(read('app.json'));
  config.expo.android.versionCode = 2100000000;
  fs.writeFileSync(file('app.json'), JSON.stringify(config));
  await assert.rejects(withAndroidBuild(root, undefined, () => [apk]), /versionCode 无效/);
});
