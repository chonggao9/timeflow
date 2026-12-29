// @ts-check
const { execFileSync, execSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { parseArgs } = require('node:util');
const { withAndroidBuild } = require('./android-version.cjs');

const windows = process.platform === 'win32';
/** @type {NodeJS.ProcessEnv} */
const env = { ...process.env, NODE_ENV: 'production' };
if (windows) {
  env.GRADLE_USER_HOME ||= 'D:\\gradle_home';
  env.ANDROID_HOME ||= 'D:\\Android\\Sdk';
  env.JAVA_HOME ||= 'D:\\Java\\jdk-17';
}
const jdk = name => env.JAVA_HOME ? path.join(env.JAVA_HOME, 'bin', name) : name;
const run = (file, args) => execFileSync(file, args, { env, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });

/** @param {typeof import('../app.json').expo} expo @param {string} source */
function verifyApk(expo, source) {
  const sdk = env.ANDROID_HOME || env.ANDROID_SDK_ROOT;
  const config = expo.plugins.find(plugin => plugin[0] === 'expo-build-properties')?.[1];
  if (!sdk || !config || typeof config !== 'object' || !('android' in config)) {
    throw new Error('Check ANDROID_HOME and expo-build-properties in app.json');
  }
  const bin = path.join(sdk, 'build-tools', config.android.buildToolsVersion);
  const info = run(path.join(bin, windows ? 'aapt.exe' : 'aapt'), ['dump', 'badging', source]);
  const expected = "package: name='" + expo.android.package + "' versionCode='" + expo.android.versionCode + "' versionName='" + expo.version + "'";
  if (!info.startsWith(expected) || info.includes('application-debuggable')) throw new Error('APK 包名、版本或调试标志不符');
  const verify = ['-jar', path.join(bin, 'lib', 'apksigner.jar'), 'verify', '--print-certs'];
  const fingerprint = file => run(jdk('java'), [...verify, file]).match(/Signer #1 certificate SHA-256 digest: (\w+)/)?.[1];
  const signer = fingerprint(source);
  const previous = 'timeflow-v' + expo.version + '.apk';
  if (!signer || (fs.existsSync(previous) && signer !== fingerprint(previous))) throw new Error('APK signer mismatch');
  return signer.toLowerCase();
}

/** @param {typeof import('../app.json').expo} expo @param {string} source */
function verifyAab(expo, source) {
  const bundletool = args => env.BUNDLETOOL_JAR
    ? run(jdk('java'), ['-jar', env.BUNDLETOOL_JAR, ...args])
    : run('bundletool', args);
  const bundle = '--bundle=' + source;
  bundletool(['validate', bundle]);
  const manifest = bundletool(['dump', 'manifest', bundle]);
  const tag = manifest.match(/<manifest\b[^>]*>/)?.[0] || '';
  if (!tag.includes('package="' + expo.android.package + '"') ||
      !tag.includes('android:versionCode="' + expo.android.versionCode + '"') ||
      !tag.includes('android:versionName="' + expo.version + '"') ||
      manifest.includes('android:debuggable="true"')) throw new Error('AAB 包名、版本或调试标志不符');
  const check = run(jdk('jarsigner'), ['-J-Duser.language=en', '-verify', source]);
  console.log(check.trim());
  if (!/^jar verified\./m.test(check) || check.includes('unsigned entries')) throw new Error('AAB 验签失败');
  const cert = run(jdk('keytool'), ['-J-Duser.language=en', '-printcert', '-jarfile', source]);
  const signer = cert.match(/SHA256:\s*([\da-f:]+)/i)?.[1].replaceAll(':', '').toLowerCase();
  if (signer?.length !== 64) throw new Error('无法确认 AAB 签名');
  return signer;
}

async function main() {
  const { values } = parseArgs({ options: {
    aab: { type: 'boolean' }, both: { type: 'boolean' }, version: { type: 'string' },
  } });
  if (values.aab && values.both) throw new Error('--aab 与 --both 不能同时使用');
  const apk = !values.aab;
  const aab = values.aab || values.both;
  const result = await withAndroidBuild(process.cwd(), values.version, expo => {
    console.log('TimeFlow', expo.version, 'versionCode', expo.android.versionCode);
    execSync('npm run audit', { stdio: 'inherit' });
    if (!fs.existsSync('android/gradlew')) {
      execSync('npx expo prebuild --platform android --no-install', { env, stdio: 'inherit' });
    }
    const wrapper = windows ? '.\\gradlew.bat' : './gradlew';
    const tasks = [apk && ':app:assembleRelease', aab && ':app:bundleRelease'].filter(Boolean).join(' ');
    execSync(wrapper + ' -I ../tools/release.gradle ' + tasks + ' --build-cache --max-workers=4', {
      cwd: 'android', env, stdio: 'inherit',
    });
    const dir = 'android/app/build/outputs/';
    const sources = [];
    let signer;
    if (apk) {
      const file = dir + 'apk/release/app-release.apk';
      signer = verifyApk(expo, file);
      sources.push(file);
    }
    if (aab) {
      const file = dir + 'bundle/release/app-release.aab';
      const aabSigner = verifyAab(expo, file);
      if (signer && signer !== aabSigner) throw new Error('APK 和 AAB 签名不一致');
      sources.push(file);
    }
    return sources;
  });
  for (const file of result.files) console.log('已归档', file);
}

module.exports = { verifyApk, verifyAab };
if (require.main === module) main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
