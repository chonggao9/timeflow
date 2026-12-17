// @ts-check
// App、通知与桌面任务共用语言标识，不加载界面词典。
export const languages = ['zh', 'zh-TW', 'en', 'ja-JP', 'ko-KR', 'de-DE', 'fr-FR', 'es-ES', 'pt-BR'];

/** @param {string} tag */
export function matchLanguage(tag) {
  const parts = tag.toLowerCase().split(/[-_]/);
  if (parts[0] === 'zh') {
    if (parts.includes('hans')) return 'zh';
    return parts.some(part => ['hant', 'tw', 'hk', 'mo'].includes(part)) ? 'zh-TW' : 'zh';
  }
  return languages.find(lang => lang.split('-')[0] === parts[0]) || 'en';
}

export function systemLang() {
  try {
    const localization = require('expo-localization');
    const locale = localization.getLocales?.()?.[0];
    return matchLanguage(locale?.languageTag || (locale?.languageCode
      ? [locale.languageCode, locale.languageScriptCode, locale.regionCode].filter(Boolean).join('-')
      : globalThis.navigator?.language || 'en'));
  } catch {
    return 'en';
  }
}
