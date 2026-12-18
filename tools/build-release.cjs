// @ts-check
const { execFileSync, execSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { expo } = require('../app.json');

const aab = process.argv.includes('--aab');
const windows = process.platform === 'win32';
/** @type {NodeJS.ProcessEnv} */
const env = { ...process.env, NODE_ENV: 'production' };
if (windows) {
  env.GRADLE_USER_HOME ||= 'D:\\gradle_home';
  env.ANDROID_HOME ||= 'D:\\Android\\Sdk';
  env.JAVA_HOME ||= 'D:\\Java\\jdk-17';
}
if (expo.version !== require('../package.json').version) throw new Error('Version mismatch: package.json / app.json');
if (!fs.existsSync('android/gradlew')) {
  execSync('npx expo prebuild --platform android --no-install', { env, stdio: 'inherit' });
}
const wrapper = windows ? '.\\gradlew.bat' : './gradlew';
const task = aab ? 'bundleRelease' : 'assembleRelease';
execSync(`${wrapper} -I ../tools/release.gradle :app:${task} --build-cache --max-workers=4`, {
  cwd: 'android', env, stdio: 'inherit',
});

const dir = 'android/app/build/outputs';
const source = aab ? `${dir}/bundle/release/app-release.aab` : `${dir}/apk/release/app-release.apk`;
const target = `timeflow-v${expo.version}${path.extname(source)}`;
if (!aab) {
  const sdk = env.ANDROID_HOME || env.ANDROID_SDK_ROOT;
  const config = expo.plugins.find(plugin => plugin[0] === 'expo-build-properties')?.[1];
  if (!sdk || !config || typeof config !== 'object' || !('android' in config)) {
    throw new Error('Check ANDROID_HOME and expo-build-properties in app.json');
  }
  const bin = path.join(sdk, 'build-tools', config.android.buildToolsVersion);
  const info = execFileSync(path.join(bin, windows ? 'aapt.exe' : 'aapt'), ['dump', 'badging', source], { encoding: 'utf8' });
  const expected = `package: name='${expo.android.package}' versionCode='${expo.android.versionCode}' versionName='${expo.version}'`;
  if (!info.startsWith(expected) || info.includes('application-debuggable')) throw new Error(info.split('\n')[0]);
  const java = env.JAVA_HOME ? path.join(env.JAVA_HOME, 'bin', 'java') : 'java';
  const verify = ['-jar', path.join(bin, 'lib', 'apksigner.jar'), 'verify', '--print-certs'];
  /** @param {string} file */
  const fingerprint = file => execFileSync(java, [...verify, file], { encoding: 'utf8' })
    .match(/Signer #1 certificate SHA-256 digest: (\w+)/)?.[1];
  const signer = fingerprint(source);
  if (!signer || (fs.existsSync(target) && signer !== fingerprint(target))) throw new Error('APK signer mismatch');
  console.log(expected, 'Signer SHA-256', signer);
}
fs.copyFileSync(source, target);
console.log(target, 'SHA-256', createHash('sha256').update(fs.readFileSync(target)).digest('hex'));
