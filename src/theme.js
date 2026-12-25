// 暖纸、暮蓝与专注沉浸模式
const brandGradient = ['#2B50EC', '#4F46E5'];
const paper = {
  light: {
    background: '#F1EFEA', card: '#FAF8F4', surfaceSecondary: '#E9E7E2',
    textPrimary: '#273044', textSecondary: '#586173', divider: '#D8D7D4',
    primary: '#384FAE', primaryStrong: '#304696', primaryTint: '#E1E5F7',
    blue: '#4864B0', onPrimary: '#FFFFFF', hairline: 'rgba(39,48,68,0.10)',
    land: '#E8E8DE', water: '#C9DFE5', park: '#D6E6D8', road: '#FAF8F4',
    travel: '#21675D', travelTint: '#D8ECE7', outline: '#767D87',
    primary2: '#6354B8', accent: '#21796E', glass: '#FAF8F4',
  },
  dark: {
    background: '#191F2B', card: '#242D3B', surfaceSecondary: '#303A49',
    textPrimary: '#E4E8EF', textSecondary: '#AFBBCB', divider: '#414D60',
    primary: '#B1C1FF', primaryStrong: '#C1CFFF', primaryTint: '#303E61',
    blue: '#98B3F6', onPrimary: '#151C28', hairline: 'rgba(228,232,239,0.12)',
    land: '#202D37', water: '#203E50', park: '#25413B', road: '#394657',
    travel: '#91D8CA', travelTint: '#203E40', outline: '#8997AD',
    primary2: '#B4A6FF', accent: '#83CEBE', glass: '#242D3B',
  },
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
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: isDark ? 0.15 : 0.08,
      shadowRadius: 6,
      elevation: 3,
    },
  };
}

export function dialInk(color, dark) {
  return dark ? mix(color, paper.dark.textPrimary, 0.54) : mix(color, paper.light.textPrimary, 0.60);
}

export function createThemeColors(isDark = false, immersive = false) {
  const t = isDark ? paper.dark : paper.light;
  const colors = {
    ...t,
    background: isDark && immersive ? '#151C28' : t.background,
    white: '#FFFFFF',
    onStatus: t.onPrimary,
    charge: '#152052',
    track: isDark ? '#39465A' : '#E1DFD9',
    travelHeat: isDark ? [t.surfaceSecondary, '#294D4F', '#326662', t.accent, t.travel] : [t.surfaceSecondary, t.travelTint, '#9ACFC3', t.accent, t.travel],
    heat: isDark ? [t.surfaceSecondary, '#35496E', '#445D8B', '#9BAFE3', '#C2CDFF'] : [t.surfaceSecondary, '#DCE2F2', '#AABDE7', '#4864B0', '#304696'],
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
    wash: [mix(t.primaryTint, t.card, 0.7), mix(t.travelTint, t.card, 0.5)],
  };
  const shadow = makeShadows(colors, isDark);
  const panel = { backgroundColor: colors.card, borderRadius: radius.lg };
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
  press: 0.968, duration: 140, breathe: 4000, dialHold: 220,
  drawerOpen: 0.86, drawerRest: 0.56,
  spring: { stiffness: 324, damping: 36, mass: 1, overshootClamping: true },
};
