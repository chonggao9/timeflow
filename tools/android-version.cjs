// @ts-check
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');

const header = /^TimeFlow v(\S+) Release Notes \(Google Play - versionCode: (\d+)\)(?=\r?$)/m;
const configFiles = ['app.json', 'package.json', 'package-lock.json', 'release_notes.txt'];
const read = file => fs.readFileSync(file, 'utf8');
const digest = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');

class VersionError extends Error {}

/** @param {any[]} data @param {string} notes @param {string} [requested] @param {number} [used] */
function prepareVersions([app, pkg, lock], notes, requested, used = 0) {
  const { expo } = app;
  const version = requested ?? expo.version;
  const current = expo.android.versionCode;
  const code = Math.max(current, used) + 1;
  if (!/^\d+\.\d+\.\d+$/.test(version) || !Number.isSafeInteger(current) ||
      current < 1 || !Number.isSafeInteger(code) || code > 2100000000) {
    throw new VersionError('版本名或 Android versionCode 无效');
  }
  const line = notes.match(header);
  if (!line || ![expo.version, version].includes(line[1]) || ![current, code].includes(Number(line[2]))) {
    throw new VersionError('请核对 release_notes.txt 的版本行');
  }
  expo.version = pkg.version = lock.version = lock.packages[''].version = version;
  expo.android.versionCode = code;
  return expo;
}

/** @param {string} root */
function worktrees(root) {
  const repo = fs.existsSync(path.join(root, '.git')) ? root : process.env.TIMEFLOW_MAIN_WORKTREE;
  if (!repo) return [root];
  if (!fs.existsSync(path.join(repo, '.git'))) throw new VersionError('TIMEFLOW_MAIN_WORKTREE 未指向 Git 工作区');
  const output = execFileSync('git', ['worktree', 'list', '--porcelain', '-z'], { cwd: repo, encoding: 'utf8' });
  return output.split('\0').filter(s => s.startsWith('worktree ')).map(s => s.slice(9));
}

/** @param {string[]} roots @param {string} packageName */
function highestUsed(roots, packageName) {
  let used = 0;
  for (const root of roots) {
    const config = path.join(root, 'app.json');
    if (!fs.existsSync(config)) continue;
    const android = JSON.parse(read(config)).expo?.android;
    if (!android || android.package !== packageName) continue;
    used = Math.max(used, android.versionCode);
    for (const name of ['docs/releases/SHA256SUMS.txt', 'dist/SHA256SUMS.txt']) {
      const file = path.join(root, name);
      if (!fs.existsSync(file)) continue;
      for (const [, code] of read(file).matchAll(/\/TimeFlow-\d+\.\d+\.\d+-(\d+)-/g)) {
        used = Math.max(used, Number(code));
      }
    }
    // 已拷贝但清单尚未写入的包也占用编号，避免中断后重用。
    const dist = path.join(root, 'dist');
    if (!fs.existsSync(dist)) continue;
    for (const version of fs.readdirSync(dist).filter(v => /^\d+\.\d+\.\d+$/.test(v))) {
      const dir = path.join(dist, version, 'android');
      for (const folder of [dir, path.join(dir, 'archive')]) {
        if (!fs.existsSync(folder)) continue;
        for (const file of fs.readdirSync(folder)) {
          const match = file.match(/^TimeFlow-\d+\.\d+\.\d+-(\d+)-.*\.(apk|aab)$/);
          if (match) used = Math.max(used, Number(match[1]));
        }
      }
    }
  }
  return used;
}

/**
 * 本地与云端共用一次加锁和一次分配。回调只返回已验签的产物。
 * @param {string} root
 * @param {string | undefined} requested
 * @param {(expo: typeof import('../app.json').expo, notes: string) => string[] | Promise<string[]>} build
 */
async function withAndroidBuild(root, requested, build) {
  const trees = worktrees(root);
  const dist = path.join(trees[0], 'dist');
  fs.mkdirSync(dist, { recursive: true });
  const lock = path.join(dist, '.android-build.lock');
  try {
    fs.writeFileSync(lock, String(process.pid), { flag: 'wx' });
  } catch (e) {
    if (e.code === 'EEXIST') throw new VersionError('其他工作区正在打包，请检查构建锁 ' + lock);
    throw e;
  }

  /** @type {{file: string, before: string | null, after: string}[]} */
  const changes = [];
  /** @type {string[]} */
  const copied = [];
  function update(file, before, after) {
    if (before === after) return;
    if (before !== null && read(file) !== before) throw new VersionError(file + ' 已被修改');
    fs.writeFileSync(file, after, { flag: before === null ? 'wx' : 'w' });
    changes.push({ file, before, after });
  }
  try {
    const paths = configFiles.map(name => path.join(root, name));
    const originals = paths.map(read);
    const data = originals.slice(0, 3).map(s => JSON.parse(s));
    const [app, pkg, npmLock] = data;
    if ([pkg.version, npmLock.version, npmLock.packages[''].version].some(v => v !== app.expo.version)) {
      throw new VersionError('app.json、package.json 与 package-lock.json 版本不一致');
    }
    const used = highestUsed([...new Set([...trees, root])], app.expo.android.package);
    const expo = prepareVersions(data, originals[3], requested, used);
    const { version, android: { versionCode } } = expo;
    const notes = originals[3].replace(header, 'TimeFlow v' + version + ' Release Notes (Google Play - versionCode: ' + versionCode + ')');
    const updated = data.map((v, i) => i && !requested ? originals[i] : JSON.stringify(v, null, 2) + '\n');
    updated.push(notes);
    paths.forEach((file, i) => update(file, originals[i], updated[i]));
    const sources = await build(expo, notes);
    if (paths.some((file, i) => read(file) !== updated[i])) throw new VersionError('构建期间版本或说明被修改');
    if (!sources.length) throw new VersionError('没有可交付的安装包');
    const artifacts = sources.map(source => {
      const hash = digest(source);
      const filename = 'TimeFlow-' + version + '-' + versionCode + '-build-' + hash.slice(0, 12) + path.extname(source);
      return { source, hash, relative: version + '/android/' + filename };
    });
    for (const { source, relative, hash } of artifacts) {
      const target = path.join(dist, relative);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(source, target, fs.constants.COPYFILE_EXCL);
      copied.push(target);
      if (digest(target) !== hash) throw new VersionError('归档校验失败');
    }
    const sums = artifacts.map(a => a.hash + '  ' + a.relative + '\n').join('');
    for (const dir of [dist, path.join(root, 'docs/releases')]) {
      if (!fs.existsSync(dir)) continue;
      const file = path.join(dir, 'SHA256SUMS.txt');
      const old = fs.existsSync(file) ? read(file) : null;
      update(file, old, sums + (old || ''));
    }
    const index = path.join(dist, 'Android.html');
    const old = fs.existsSync(index) ? read(index) : null;
    const page = old || '<!doctype html><meta charset="utf-8"><header>TimeFlow Android</header>';
    if (!page.includes('</header>')) throw new VersionError('请检查 dist/Android.html 的归档入口');
    const links = artifacts.map(a => '<a download href="' + a.relative + '">' + path.basename(a.relative) + '</a>').join('<br>');
    const entry = '<article>新构建 · 实测与发布状态待核对<br>' + links + '</article>';
    update(index, old, page.replace('</header>', '</header>\n' + entry));
    if (paths.some((file, i) => read(file) !== updated[i])) throw new VersionError('构建期间版本或说明被修改');
    return { expo, notes, files: copied };
  } catch (e) {
    for (const file of copied) fs.unlinkSync(file);
    for (const { file, before, after } of changes.reverse()) {
      if (fs.existsSync(file) && read(file) === after) {
        if (before === null) fs.unlinkSync(file);
        else fs.writeFileSync(file, before);
      }
    }
    throw e;
  } finally {
    fs.unlinkSync(lock);
  }
}

module.exports = { prepareVersions, withAndroidBuild, VersionError };
