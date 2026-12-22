// Apple 浅色、深色与专注沉浸模式
const brandGradient = ['#2B50EC', '#4F46E5'];
const palette = {
  light: {
    background: '#F5F6FA', card: '#FFFFFF', surfaceSecondary: '#EEF1F7',
    hairline: 'rgba(15,23,42,0.058)', divider: '#DFE4EF', glass: 'rgba(255,255,255,0.88)',
    textPrimary: '#0F172A', textSecondary: '#526077',
    blue: brandGradient[0], primary2: brandGradient[1], primaryTint: '#E8EDFF',
    primary: '#294ACA', primaryStrong: '#243EAC', onPrimary: '#FFFFFF', accent: '#10B981',
    land: '#E8EEF5', water: '#CBDDF2', park: '#D6EBDD', road: '#FFFFFF',
  },
  dark: {
    background: '#090B10', card: '#131620', surfaceSecondary: '#1B2030',
    hairline: 'rgba(255,255,255,0.068)', divider: '#2B3142', glass: 'rgba(19,22,32,0.9)',
    textPrimary: '#F8FAFC', textSecondary: '#9AA6BC',
    blue: '#5B82FF', primary2: '#818CF8', primaryTint: '#202D52',
    primary: '#A1B8FF', primaryStrong: '#B3C6FF', onPrimary: '#090B10', accent: '#34D399',
    land: '#111824', water: '#0B2239', park: '#0F2922', road: '#1F2B3D',
  },
  immersive: { background: '#070911', card: '#111524', surfaceSecondary: '#171D2F', glass: 'rgba(20,25,40,0.92)' },
};

function hexToRgb(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map(x => {
    const h = Math.round(Math.max(0, Math.min(255, x))).toString(16);
    return h.length === 1 ? '0' + h : h;
  }).join('').toUpperCase();
}

function mix(hexA, hexB, weight = 0.5) {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  return rgbToHex(
    r1 * weight + r2 * (1 - weight),
    g1 * weight + g2 * (1 - weight),
    b1 * weight + b2 * (1 - weight)
  );
}

function makeShadows(colors, isDark = false) {
  const baseColor = isDark ? '#000000' : colors.textPrimary;
  const priColor = colors.primary;
  return {
    sm: {
      shadowColor: baseColor,
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: isDark ? 0.28 : 0.05,
      shadowRadius: 4,
      elevation: 2,
    },
    md: {
      shadowColor: baseColor,
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: isDark ? 0.32 : 0.06,
      shadowRadius: 6,
      elevation: 3,
    },
    card: {
      shadowColor: baseColor,
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: isDark ? 0.28 : 0.038,
      shadowRadius: 12,
      elevation: 2,
    },
    lg: {
      shadowColor: baseColor,
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: isDark ? 0.4 : 0.08,
      shadowRadius: 12,
      elevation: 5,
    },
    float: {
      shadowColor: baseColor,
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: isDark ? 0.45 : 0.12,
      shadowRadius: 16,
      elevation: 8,
    },
    primary: {
      shadowColor: priColor,
      shadowOffset: { width: 0, height: 10 },
      shadowOpacity: isDark ? 0.45 : 0.32,
      shadowRadius: 14,
      elevation: 6,
    },
  };
}

export function createThemeColors(isDark = false, immersive = false) {
  const t = isDark && immersive ? { ...palette.dark, ...palette.immersive } : isDark ? palette.dark : palette.light;
  const colors = {
    ...t,
    white: '#FFFFFF',
    heat: isDark ? ['#1B2030', '#243660', '#30477F', '#A1B8FF', '#C2CDFF'] : ['#EEF1F7', '#DFE6FF', '#ABBCFF', '#3655CA', '#203B9B'],
    scrim: isDark ? 'rgba(0,0,0,0.7)' : 'rgba(15,20,25,0.36)',
    onError: isDark ? '#2A1210' : '#FFFFFF',
    success: isDark ? '#5CC08F' : '#207148',
    successBg: isDark ? '#1E3227' : '#E5F4EA',
    warn: isDark ? '#E0A94E' : '#895309',
    warnBg: isDark ? '#33291A' : '#FCF1D9',
    err: isDark ? '#F27D72' : '#B02D32',
    errBg: isDark ? '#3A2320' : '#FDE7E4',
    info: isDark ? '#7FA8DC' : '#315E99',
    infoBg: isDark ? '#22303F' : '#E7EFFB',
    feedback: t.textPrimary, onFeedback: t.background,
    feedbackAction: isDark ? '#243EAC' : '#A1B8FF',
    buttonShade: 'rgba(0,0,30,0.04)',
    gradient: brandGradient,
    wash: [mix(brandGradient[0], t.card, 0.1), mix('#10B981', t.card, 0.08)],
  };
  const shadow = makeShadows(colors, isDark);
  const panel = {
    ...shadow.card, backgroundColor: colors.card, borderRadius: radius.lg,
    borderWidth: 0.5, borderTopWidth: isDark ? 1 : 0.5, borderColor: colors.hairline,
  };
  return { ...colors, panel, shadow };
}

const compact = { inset: 12, gap: 10 };
const standard = { inset: 16, gap: 12 };
const spacious = { inset: 18, gap: 14 };

/** @param {number} width 可用窗口宽度（dp） */
export function layoutForWidth(width) {
  return width < 360 ? compact : width < 400 ? standard : spacious;
}

export const typography = /** @type {const} */ ({
  pageTitle: { fontSize: 22, fontWeight: '600' },
  heading: { fontSize: 16, fontWeight: '600' },
  section: { fontSize: 15, fontWeight: '600' },
  row: { fontSize: 14, fontWeight: '500' },
  label: { fontSize: 12, fontWeight: '500' },
});

export const radius = {
  sheet: 26, ticket: 22, stage: 22, tile: 16, action: 16,
  full: 999,
  xl: 22,
  lg: 20,
  md: 14,
  sm: 12,
  xs: 8,
};

export const motion = {
  press: 0.968, duration: 140, breathe: 2400, sheetOffset: 180, dialHold: 220,
  drawerOpen: 0.86, drawerRest: 0.56,
  spring: { stiffness: 324, damping: 36, mass: 1, overshootClamping: true },
};

export const shadow = makeShadows(palette.light);
