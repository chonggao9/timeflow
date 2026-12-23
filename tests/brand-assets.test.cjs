const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PNG } = require('pngjs');
const { expo } = require('../app.json');
const { createThemeColors } = require('../src/theme.js');

const light = createThemeColors(false);
const dark = createThemeColors(true);
const adaptive = expo.android.adaptiveIcon;
const [, splash] = expo.plugins.find(([name]) => name === 'expo-splash-screen');

function png(file, size) {
  const image = PNG.sync.read(fs.readFileSync(path.resolve(__dirname, '..', file)));
  assert.deepEqual([image.width, image.height], [size, size], file);
  return image.data;
}

test('保留原生明暗启动背景与新版应用首屏配色，图标、启动标志与商店母版采用同一主按钮渐变', () => {
  const listing = fs.readFileSync(path.join(__dirname, '../store_assets/store_listing_preview.html'), 'utf8');
  assert.match(listing, /src="app_icon_512x512\.png"/);
  assert.match(listing, /href="app_icon_512x512\.png" download="app_icon_512x512\.png"/);
  assert.doesNotMatch(listing, /screenshot_\d|exportCanvas|exportShot/);
  assert.equal(splash.backgroundColor, '#F5F6FA');
  assert.equal(splash.dark.backgroundColor, '#090B10');
  assert.deepEqual([light.background, dark.background], ['#F1EFEA', '#191F2B']);
  assert.equal(splash.dark.image, splash.image);
  assert.equal(splash.imageWidth, 96);
  assert.equal(expo.primaryColor, light.gradient[0]);
  assert.equal(adaptive.backgroundColor, expo.primaryColor);
  assert.deepEqual(light.gradient, dark.gradient);
  for (const [file, size] of [
    [expo.icon, 1024], [adaptive.backgroundImage, 1024], [splash.image, 384],
    ['store_assets/app_icon_master_1254.png', 1254], ['store_assets/app_icon_512x512.png', 512],
  ]) {
    const data = png(file, size);
    const rgb = offset => '#' + data.toString('hex', offset, offset + 3).toUpperCase();
    assert.deepEqual([rgb(size * 2), rgb(data.length - size * 2)], light.gradient, file);
    assert.equal(data[3], file === splash.image ? 0 : 255, file);
  }
});

test('自适应图标与单色图标共用透明白色标志，图形未越出圆形安全区', () => {
  assert.equal(adaptive.foregroundImage, adaptive.monochromeImage);
  const size = 1024;
  const data = png(adaptive.foregroundImage, size);
  let visible = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    visible++;
    assert.equal(data.readUIntBE(i, 3), 0xffffff);
    const x = (i / 4) % size - size / 2;
    const y = Math.floor(i / 4 / size) - size / 2;
    assert.ok(Math.hypot(x, y) < size * 33 / 108);
  }
  assert.ok(visible > size * size * 0.04);
});
