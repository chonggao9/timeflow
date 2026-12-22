#!/usr/bin/env node
/**
 * TimeFlow 一键发版脚本
 *
 * 流程：升版本号 → EAS 构建 Android APK → 下载 → 发布 GitHub Release + 上传 APK
 *
 * 用法：
 *   npm run release                   # 自动 patch+1（1.0.11 → 1.0.12）
 *   npm run release -- --version 1.1.0    # 指定版本号
 *   npm run release -- --commit --push    # 同时提交并推送版本文件和说明
 *
 * 需要环境变量：
 *   EXPO_TOKEN  EAS 访问令牌（构建用；expo.dev/settings/access-tokens）
 *   GH_TOKEN    GitHub classic token（repo 权限；github.com/settings/tokens）
 *
 * ANDROID_SIGNER_SHA256 指定预期签名证书摘要。先准备匹配目标版本的 release_notes.txt。
 * 前置要求：本地已登录/可调 EAS（eas CLI 在 PATH）；构建走 eas.json 的 preview profile（APK）。
 */
const { execSync, execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const REPO = 'chonggao9/timeflow';

const args = process.argv.slice(2);
const val = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const versionArg = val('--version');
const notesArg = val('--notes');
const notesFileArg = val('--notes-file');
const doCommit = args.includes('--commit');
const doPush = args.includes('--push');

// 从本机 .env / .env.local（git-ignored）加载令牌：避免把密钥明文贴进聊天/会话记录。
// 用 dotenv.parse 解析：正确处理 inline `#` 注释、export 前缀、引号、空值（普通正则做不到）。
// 覆盖 .env（优先）+ .env.local（优先于 .env）；优先级：已有环境变量(非空) > .env.local > .env。
// 必须在读取 EXPO_TOKEN/GH_TOKEN 之前执行。
const dotenv = require('dotenv');

function loadEnvFile(file) {
  try { return dotenv.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { return {}; } // 文件不存在/不可读 → 视为无，避免未捕获错误栈
}
const fileEnv = { ...loadEnvFile(path.join(ROOT, '.env')), ...loadEnvFile(path.join(ROOT, '.env.local')) };

function resolveEnv(key) {
  const v = process.env[key];
  if (v !== undefined && v !== '') return v; // 已有有效值(空串视为未设) → 优先，文件仅兜底
  return fileEnv[key];
}
const EXPO_TOKEN = resolveEnv('EXPO_TOKEN');
const GH_TOKEN = resolveEnv('GH_TOKEN');

function fail(msg) { console.error('\n[release] ✗ ' + msg); process.exit(1); }
function step(msg) { console.log('\n[release] ▶ ' + msg); }

async function gh(url, opts = {}) {
  const res = await fetch(url, {
    ...opts,
    headers: {
      ...(opts.headers || {}),
      Authorization: `Bearer ${GH_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return j;
}

class ReleaseError extends Error {}

function check(ok, message) {
  if (!ok) throw new ReleaseError(message);
}

function prepareVersions([app, pkg, lock], notes, requested) {
  const { expo } = app;
  const [major, minor, patch] = expo.version.split('.').map(Number);
  const version = requested ?? [major, minor, patch + 1].join('.');
  const code = expo.android.versionCode + 1;
  check(/^\d+\.\d+\.\d+$/.test(version) && Number.isSafeInteger(code), '版本无效');
  const header = notes.match(/^TimeFlow v(\S+) Release Notes \(Google Play - versionCode: (\d+)\)\r?$/m);
  check(header?.[1] === version && Number(header[2]) === code, '请先准备对应版本及 versionCode 的 release_notes.txt');
  expo.version = pkg.version = lock.version = lock.packages[''].version = version;
  expo.android.versionCode = code;
  return expo;
}

function artifactUrl(builds, version) {
  const b = builds?.[0];
  check(Array.isArray(builds) && builds.length === 1 && b?.id && b.status === 'FINISHED' &&
    b.platform === 'ANDROID' && b.appVersion === version, 'EAS 构建结果不匹配');
  const url = new URL(b.artifacts.applicationArchiveUrl || b.artifacts.buildUrl);
  check(url.protocol === 'https:' && !url.username && !url.password, '构建地址无效');
  return url;
}

function verifyApk(file, expo, signer) {
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
  const config = expo.plugins.find(plugin => plugin[0] === 'expo-build-properties')[1];
  const bin = path.join(sdk, 'build-tools', config.android.buildToolsVersion);
  const options = { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] };
  const info = execFileSync(path.join(bin, process.platform === 'win32' ? 'aapt.exe' : 'aapt'), ['dump', 'badging', file], options);
  const expected = "package: name='" + expo.android.package + "' versionCode='" + expo.android.versionCode + "' versionName='" + expo.version + "'";
  check(info.startsWith(expected), 'APK 包名或版本不符');
  const certs = execFileSync('java', ['-jar', path.join(bin, 'lib', 'apksigner.jar'), 'verify', '--print-certs', file], options);
  verifySigner(certs, signer);
}

function verifySigner(certs, signer) {
  const hashes = [...certs.matchAll(/^Signer #\d+ certificate SHA-256 digest: ([a-f0-9]+)\r?$/gmi)];
  check(hashes.length === 1 && hashes[0][1].toLowerCase() === signer, 'APK 签名不符');
}

async function publish(version, body, name, bytes, api = gh) {
  const base = 'https://api.github.com/repos/' + REPO + '/releases';
  const headers = { 'Content-Type': 'application/json' };
  const tag = 'v' + version;
  const release = await api(base, {
    method: 'POST', headers, body: JSON.stringify({ tag_name: tag, name: tag, body, draft: true }),
  });
  check(release.draft && Number.isSafeInteger(release.id), '创建草稿失败');
  const upload = 'https://uploads.github.com/repos/' + REPO + '/releases/' + release.id + '/assets';
  const asset = await api(upload + '?name=' + encodeURIComponent(name), {
    method: 'POST', headers: { 'Content-Type': 'application/vnd.android.package-archive' }, body: bytes,
  });
  check(asset.name === name && asset.state === 'uploaded' && asset.size === bytes.length, '上传不完整，保留草稿');
  const result = await api(base + '/' + release.id, { method: 'PATCH', headers, body: JSON.stringify({ draft: false }) });
  check(result.draft === false, '未确认公开状态');
}

async function main() {
  const signer = resolveEnv('ANDROID_SIGNER_SHA256')?.replaceAll(':', '').toLowerCase();
  check(EXPO_TOKEN && GH_TOKEN && /^[a-f0-9]{64}$/.test(signer || ''), '缺少令牌或预期签名');
  check(process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT, '未设置 Android SDK 路径');
  check(!doPush || doCommit, '--push 需配合 --commit');
  for (const flag of ['--version', '--notes', '--notes-file']) {
    check(!args.includes(flag) || (val(flag)?.trim() && !val(flag).startsWith('--')), '参数缺失');
  }
  const files = ['app.json', 'package.json', 'package-lock.json'];
  const paths = files.map(file => path.join(ROOT, file));
  const originals = paths.map(file => fs.readFileSync(file, 'utf8'));
  const data = originals.map(source => JSON.parse(source));
  const notes = fs.readFileSync(path.join(ROOT, 'release_notes.txt'), 'utf8');
  const body = notesArg || (notesFileArg ? fs.readFileSync(notesFileArg, 'utf8') : notes);
  check(body.trim(), '发布说明为空');
  const expo = prepareVersions(data, notes, versionArg);
  const name = 'timeflow-v' + expo.version + '.apk';
  const dest = path.join(ROOT, name);
  check(!fs.existsSync(dest), '目标 APK 已存在');
  const run = cmd => execSync(cmd, { cwd: ROOT, stdio: 'inherit' });
  if (doCommit) run('git diff --quiet HEAD -- app.json package.json package-lock.json');
  const updated = data.map(value => JSON.stringify(value, null, 2) + '\n');
  let bytes;
  try {
    paths.forEach((file, i) => fs.writeFileSync(file, updated[i]));
    step('运行完整审计');
    run('npm run audit');
    step('构建 Android APK');
    const output = execSync('eas build --platform android --profile preview --non-interactive --wait --json', {
      cwd: ROOT, env: { ...process.env, EXPO_TOKEN }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'],
    });
    const response = await fetch(artifactUrl(JSON.parse(output), expo.version));
    check(response.ok, '下载失败');
    bytes = Buffer.from(await response.arrayBuffer());
    const temporary = dest + '.partial';
    fs.writeFileSync(temporary, bytes, { flag: 'wx' });
    try {
      verifyApk(temporary, expo, signer);
      fs.copyFileSync(temporary, dest, fs.constants.COPYFILE_EXCL);
    } finally {
      fs.unlinkSync(temporary);
    }
    check(paths.every((file, i) => fs.readFileSync(file, 'utf8') === updated[i]) &&
      fs.readFileSync(path.join(ROOT, 'release_notes.txt'), 'utf8') === notes, '构建期间版本或说明被修改');
  } catch (error) {
    paths.forEach((file, i) => {
      if (fs.readFileSync(file, 'utf8') === updated[i]) fs.writeFileSync(file, originals[i]);
    });
    throw error;
  }
  if (doCommit) run('git commit --only -m "release v' + expo.version + '" -- app.json package.json package-lock.json release_notes.txt');
  if (doPush) run('git push');
  step('创建草稿并上传已验证的 APK');
  await publish(expo.version, body, name, bytes);
  step('发布完成');
}

module.exports = { prepareVersions, artifactUrl, verifySigner, publish };
if (require.main === module) main().catch(error => {
  fail(error instanceof ReleaseError ? error.message : '操作失败，请检查构建环境、版本文件及草稿状态');
});
