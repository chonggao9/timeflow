// TimeFlow 皮肤配置文件：单一配置源。
// 顺序保证统一语义 Token：primary, primary2, primaryStrong, primaryTint, background, card, textPrimary, textSecondary, divider, accent, onPrimary。

export const DEFAULT_SKIN = 'apple';

export const SKINS = {
  apple: {
    id: 'apple', nameKey: 'theme_skinApple', colorPreview: '#3B63FB',
    light: {
      background: '#F5F6FA', card: '#FFFFFF', surfaceSecondary: '#EEF1F7',
      hairline: 'rgba(15,23,42,0.075)', divider: '#DFE4EF', glass: 'rgba(255,255,255,0.92)',
      textPrimary: '#0F172A', textSecondary: '#526077',
      blue: '#3B63FB', primary2: '#6366F1', primaryTint: '#E8EDFF',
      primary: '#294ACA', primaryStrong: '#243EAC', onPrimary: '#FFFFFF', accent: '#10B981',
      land: '#E8EEF5', water: '#CBDDF2', park: '#D6EBDD', road: '#FFFFFF',
    },
    dark: {
      background: '#090B10', card: '#131620', surfaceSecondary: '#1B2030',
      hairline: 'rgba(255,255,255,0.08)', divider: '#303646', glass: 'rgba(24,28,40,0.94)',
      textPrimary: '#F8FAFC', textSecondary: '#9AA6BC',
      blue: '#5B82FF', primary2: '#818CF8', primaryTint: '#202D52',
      primary: '#A1B8FF', primaryStrong: '#B3C6FF', onPrimary: '#090B10', accent: '#34D399',
      land: '#111824', water: '#0B2239', park: '#0F2922', road: '#1F2B3D',
    },
    immersive: { background: '#070911', card: '#111524', surfaceSecondary: '#171D2F', glass: 'rgba(20,25,40,0.92)' },
  },
  coral: {
    id: 'coral',
    nameKey: 'theme.skinCoral',
    colorPreview: '#BC383D',
    light: {
      primary: '#BC383D',
      primary2: '#EE6350',
      primaryStrong: '#A72F34',
      primaryTint: '#FFE4DC',
      background: '#FFF5EC',
      card: '#FFFCF8',
      textPrimary: '#2B1D1A',
      textSecondary: '#705C54',
      divider: '#F3DFD2',
      accent: '#FFA63D',
      onPrimary: '#FFFFFF',
    },
    dark: {
      primary: '#FF7A6E',
      primary2: '#FF9A6B',
      primaryStrong: '#FF7A6E',
      primaryTint: '#3D2420',
      background: '#1A1210',
      card: '#271B18',
      textPrimary: '#FBEFE8',
      textSecondary: '#CDB8AD',
      divider: '#3A2924',
      accent: '#FFC15E',
      onPrimary: '#2A1210',
    },
  },
  lagoon: {
    id: 'lagoon',
    nameKey: 'theme.skinLagoon',
    colorPreview: '#08716D',
    light: {
      primary: '#08716D',
      primary2: '#1FA394',
      primaryStrong: '#086461',
      primaryTint: '#D9F2EE',
      background: '#EEF9F6',
      card: '#FBFFFE',
      textPrimary: '#12302F',
      textSecondary: '#496560',
      divider: '#D3EAE5',
      accent: '#FF8A5B',
      onPrimary: '#FFFFFF',
    },
    dark: {
      primary: '#3FD0C6',
      primary2: '#62E0A8',
      primaryStrong: '#3FD0C6',
      primaryTint: '#12342F',
      background: '#0B1819',
      card: '#12262A',
      textPrimary: '#E6F7F4',
      textSecondary: '#9BBDBA',
      divider: '#1E3A3C',
      accent: '#FF9D78',
      onPrimary: '#06201F',
    },
  },
  lavender: {
    id: 'lavender',
    nameKey: 'theme.skinLavender',
    colorPreview: '#7251C3',
    light: {
      primary: '#7251C3',
      primary2: '#9A6BDF',
      primaryStrong: '#6240B0',
      primaryTint: '#ECE5FC',
      background: '#F7F3FF',
      card: '#FFFFFF',
      textPrimary: '#251F38',
      textSecondary: '#645A7B',
      divider: '#E6DEF7',
      accent: '#FF7FA8',
      onPrimary: '#FFFFFF',
    },
    dark: {
      primary: '#B49CFF',
      primary2: '#D0A4FF',
      primaryStrong: '#B49CFF',
      primaryTint: '#2E2650',
      background: '#130F20',
      card: '#1E1A2E',
      textPrimary: '#EEEAFA',
      textSecondary: '#A9A1C4',
      divider: '#322B4A',
      accent: '#FF9BBE',
      onPrimary: '#1B1233',
    },
  },
};

export const SKIN_LIST = Object.values(SKINS);

/**
 * 根据皮肤 ID 与深浅色获取统一的核心语义 Token
 */
export function getSkinTokens(skinId, isDark) {
  const conf = SKINS[skinId] || SKINS[DEFAULT_SKIN];
  return isDark ? conf.dark : conf.light;
}
