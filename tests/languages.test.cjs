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

test('九种语言的通知说明包含暂停十分钟和出行提醒', () => {
  for (const lang of languages) {
    const text = translate(lang, 'pomodoro.permDialogDesc');
    assert.match(text, /10/, lang);
    assert.match(text, /行程|出行|trip|移動|여행|이동|Fahrt|trajet|viaje|viagem/i, lang);
  }
});

test('九种语言的本机备份摘要仅显示时间和条数，云端状态仍可见', () => {
  const { statusInfo, formatTime } = loadWithAdapters('src/components/backup/util.js', {
    '../../i18n/translations': { translate }, '../../utils/dateUtils': require('../src/utils/dateUtils.js'),
  });
  const state = { uiStatus: 'ok', versionAt: Date.now(), lastCounts: { records: 6 } };
  for (const lang of languages) {
    const t = (key, params) => translate(lang, key, params);
    const summary = t('dataBackup.lastSub', { time: formatTime(state.versionAt, lang), n: 6 });
    const local = statusInfo({ ...state, cloudEnabled: false }, t, lang);
    assert.equal(local.title, t('dataBackup.chipLocalOk'));
    assert.equal(local.sub, summary, lang);
    const failed = statusInfo({ ...state, cloudEnabled: true, cloud: 'failed', retryUpload: true }, t, lang);
    assert.equal(failed.sub, summary + '\n' + t('dataBackup.chipCloudFail'));
    assert.equal(failed.action, 'upload');
  }
});

test('行程摘要、地图与票据按数量使用单复数', () => {
  for (const [key, noun] of [['home.statCheckins', 'check-in'], ['home.statTrips', 'trip'],
    ['map.stops', 'stop'], ['receipt.stops', 'stop']]) {
    for (const n of [0, 1, 2]) {
      assert.equal(translate('en', key, { n }), n + ' ' + noun + (n === 1 ? '' : 's'));
    }
  }
  assert.equal(translate('zh', 'home.statTrips', { n: 1 }), '1 段行程');
  assert.equal(translate('de-DE', 'home.statTrips', { n: 1 }), '1 Tour');
});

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

test('九语隐私政策给出实际清空路径，网页与应用内备份、权限及删除说明一致', () => {
  const html = require('node:fs').readFileSync(require.resolve('../privacy.html'), 'utf8');
  const text = html.replace(/<[^>]*>/g, '').replaceAll('&amp;', '&');
  for (const lang of languages) {
    const dict = translations[lang];
    const path = [dict['dataBackup.navTitle'], dict.backup_more, dict['dataBackup.clearAll']].join(' → ');
    assert.ok(dict.privacy_body6.includes(path), lang);
    assert.ok(dict.privacy_body6.includes(dict['dataBackup.versionsTitle']), lang);
    assert.match(dict.privacy_notice, /JSON/, lang);
    assert.match(dict.privacy_notice, /WebDAV/, lang);
    assert.match(dict.privacy_body3, /HTTPS/, lang);
    assert.match(dict.privacy_body5, /Android 12L/, lang);
  }
  for (const lang of ['zh', 'en']) {
    assert.ok(html.includes(lang === 'zh' ? 'id="delete"' : 'id="delete-en"'));
    for (const key of ['privacy_date', 'privacy_body3', 'privacy_body5', 'privacy_body6']) {
      for (const line of translations[lang][key].split('\n')) {
        assert.ok(text.includes(line), lang + ' ' + key);
      }
    }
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

test('手动选择写入原偏好键，恢复跟随系统后移除偏好', async () => {
  let saved = 'zh-TW';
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
});

test('番茄结束和暂停提醒使用同一语言偏好，未保存时跟随系统', async () => {
  let saved;
  const config = loadWithAdapters('src/i18n/languages.js', {
    'expo-localization': { getLocales: () => [{ languageTag: 'zh-Hant-HK' }] },
  });
  const storage = { getItem: async key => key === LANG_KEY ? saved : null };
  const notifications = loadWithAdapters('src/pomodoro/notifications.js', {
    '@react-native-async-storage/async-storage': storage,
    '../i18n/languages': config,
    '../storage/preferenceKeys': { LANG_KEY },
    'expo-notifications': {
      SchedulableTriggerInputTypes: { DATE: 'date' }, setNotificationHandler() {}, setNotificationChannelAsync: async () => {}, AndroidImportance: {},
      scheduleNotificationAsync: async ({ content }) => content,
    },
  });
  const titles = new Set();
  const pauses = new Set();
  for (const lang of languages) {
    saved = lang;
    const state = { running: true, mode: 'focus', endAt: Date.now() + 60000 };
    const end = await notifications.scheduleEndNotification(state);
    assert.ok(end.title && end.body);
    titles.add(end.title);
    pauses.add((await notifications.schedulePauseReminder()).title);
  }
  assert.equal(titles.size, languages.length);
  assert.equal(pauses.size, languages.length);
});

test('重建通知模块后能精准移除遗留暂停提醒', async () => {
  const pending = new Map([['trip', {}]]);
  const load = () => loadWithAdapters('src/pomodoro/notifications.js', {
    '@react-native-async-storage/async-storage': { getItem: async () => null },
    '../i18n/languages': {}, '../storage/preferenceKeys': {},
    'expo-notifications': {
      SchedulableTriggerInputTypes: { DATE: 'date' }, setNotificationHandler() {}, setNotificationChannelAsync: async () => {},
      scheduleNotificationAsync: async request => { pending.set('one', request); return 'one'; },
      getAllScheduledNotificationsAsync: async () => [...pending].map(([identifier, request]) => ({ identifier, ...request })),
      cancelScheduledNotificationAsync: async id => pending.delete(id),
    },
  });
  await load().schedulePauseReminder(10, { title: 'Pause', body: 'Test' });
  assert.ok(pending.has('one'));
  await load().clearScheduledPauses();
  assert.deepEqual([...pending.keys()], ['trip']);
});
