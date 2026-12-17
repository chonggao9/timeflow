const assert = require('node:assert/strict');
const test = require('node:test');
const { loadWithAdapters } = require('./fixtures/load-with-adapters.cjs');
const { translations, translate } = require('../src/i18n/translations.js');
const { languages, matchLanguage } = require('../src/i18n/languages.js');
const { LANG_KEY } = require('../src/storage/preferenceKeys.js');
const { buildCsv } = require('../src/backup/csv.js');
const { formatDuration } = require('../src/utils/stats.js');
const { buildTrendBuckets } = require('../src/utils/trendBuckets.js');

const placeholders = text => (text.match(/\{\w+\}/g) || []).sort();

test('九种语言的词条、占位符、清空确认词和隐私章节完整', () => {
  assert.deepEqual(languages, ['zh', 'zh-TW', 'en', 'ja-JP', 'ko-KR', 'de-DE', 'fr-FR', 'es-ES', 'pt-BR']);
  assert.deepEqual(Object.keys(translations).sort(), [...languages].sort());
  const keys = Object.keys(translations.en).sort();
  for (const lang of languages) {
    const dict = translations[lang];
    assert.deepEqual(Object.keys(dict).sort(), keys, lang);
    for (const key of keys) {
      assert.ok(dict[key].trim(), lang + ' ' + key);
      assert.deepEqual(placeholders(dict[key]), placeholders(translations.en[key]), lang + ' ' + key);
    }
    assert.ok(dict['clear.inputHint'].includes(dict['clear.word']));
    for (let i = 1; i <= 9; i++) {
      assert.ok(dict['privacy_heading' + i] && dict['privacy_body' + i]);
    }
    assert.ok(buildCsv({}, { lang }).includes(dict.csv_checkins));
    assert.equal(formatDuration(3660, lang), translate(lang, 'duration_mixed', { h: 1, m: 1 }));
    const week = buildTrendBuckets([], 'week', new Date(2026, 11, 16), lang);
    assert.equal(week[2].label, dict['home.today']);
  }
});

test('系统语言按文字和地区匹配，未知语言回退英文', () => {
  for (const [tag, expected] of Object.entries({
    'zh-Hant': 'zh-TW', 'zh_HK': 'zh-TW', 'zh-MO': 'zh-TW', 'zh-Hans-TW': 'zh',
    'zh-CN': 'zh', 'ja': 'ja-JP', 'ko': 'ko-KR', 'de-AT': 'de-DE', 'fr-CA': 'fr-FR',
    'es-MX': 'es-ES', 'pt-PT': 'pt-BR', 'en-GB': 'en', 'it-IT': 'en',
  })) assert.equal(matchLanguage(tag), expected, tag);
});

test('法语和巴西葡萄牙语的零计数使用单数，德语和西班牙语使用复数', () => {
  for (const lang of ['fr-FR', 'pt-BR', 'de-DE', 'es-ES']) {
    const key = 'history.stops';
    const zeroKey = ['fr-FR', 'pt-BR'].includes(lang) ? key + '_one' : key;
    assert.equal(translate(lang, key, { n: 0 }), translations[lang][zeroKey].replace('{n}', '0'));
  }
});

test('手动选择写入原偏好键，恢复跟随系统后移除偏好并刷新小组件', async () => {
  let saved = 'zh-TW';
  let refreshes = 0;
  let mounted = false;
  const state = [];
  let index;
  const { LanguageProvider } = loadWithAdapters('src/i18n/LanguageContext.js', {
    react: {
      createContext: () => ({}), useEffect: fn => { if (!mounted) fn(); },
      useCallback: fn => fn,
      useState(initial) {
        const i = index++;
        if (!(i in state)) state[i] = typeof initial === 'function' ? initial() : initial;
        return [state[i], value => { state[i] = value; }];
      },
    },
    'react/jsx-runtime': { jsx: (_, props) => props.value },
    'react-native': { AppState: { addEventListener() {} } },
    '@react-native-async-storage/async-storage': {
      getItem: async key => key === LANG_KEY ? saved : null,
      setItem: async (key, value) => { assert.equal(key, LANG_KEY); saved = value; },
      removeItem: async key => { assert.equal(key, LANG_KEY); saved = null; },
    },
    './languages': { languages, systemLang: () => 'fr-FR' },
    './translations': { translate },
    '../storage/preferenceKeys': { LANG_KEY },
    '../utils/widgetRefresh': { refreshAllWidgets: async () => { refreshes++; } },
  });
  const render = () => { index = 0; return LanguageProvider({}); };
  render();
  mounted = true;
  await Promise.resolve();
  const value = render();
  assert.equal(value.lang, 'zh-TW');
  assert.equal(value.isSystem, false);
  for (const lang of languages) {
    await value.setLang(lang);
    assert.equal(saved, lang);
    assert.equal(state[0], lang);
  }
  await value.setLang('system');
  assert.equal(saved, null);
  assert.deepEqual(state, ['fr-FR', true]);
  assert.equal(refreshes, languages.length + 1);
});

test('桌面组件、番茄结束和暂停提醒使用同一语言偏好，未保存时跟随系统', async () => {
  let saved;
  const config = loadWithAdapters('src/i18n/languages.js', {
    'expo-localization': { getLocales: () => [{ languageTag: 'zh-Hant-HK' }] },
  });
  const storage = { getItem: async key => key === LANG_KEY ? saved : null };
  const widget = loadWithAdapters('widget/widgetStrings.js', {
    '@react-native-async-storage/async-storage': storage,
    '../src/i18n/languages': config,
    '../src/storage/preferenceKeys': { LANG_KEY },
  });
  const notifications = loadWithAdapters('src/pomodoro/notifications.js', {
    '@react-native-async-storage/async-storage': storage,
    '../i18n/languages': config,
    '../storage/preferenceKeys': { LANG_KEY },
    'expo-notifications': {
      setNotificationHandler() {}, setNotificationChannelAsync: async () => {}, AndroidImportance: {},
      scheduleNotificationAsync: async ({ content }) => content,
    },
  });
  assert.equal(await widget.getWidgetLang(), 'zh-TW');
  const titles = new Set();
  const pauses = new Set();
  for (const lang of languages) {
    saved = lang;
    assert.equal(await widget.getWidgetLang(), lang);
    const strings = widget.makeStrings(lang);
    assert.deepEqual(Object.keys(strings).sort(), Object.keys(widget.makeStrings('en')).sort());
    assert.equal(strings.weekdays.length, 7);
    for (const key of ['endsAt', 'nthWithEnd', 'timesCount', 'justChecked', 'checkedCount']) {
      assert.deepEqual(placeholders(strings[key]), placeholders(widget.makeStrings('en')[key]));
    }
    const state = { running: true, mode: 'focus', endAt: Date.now() + 60000 };
    const end = await notifications.scheduleEndNotification(state);
    assert.ok(end.title && end.body);
    if (lang.includes('-')) assert.equal(end.title, widget.makeNotifTexts(strings, 'focus').title);
    titles.add(end.title);
    pauses.add((await notifications.schedulePauseReminder()).title);
  }
  assert.equal(titles.size, languages.length);
  assert.equal(pauses.size, languages.length);
});
