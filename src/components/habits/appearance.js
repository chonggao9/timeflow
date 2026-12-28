// @ts-check
import { habitIcons } from '../../utils/habits.js';

/** @param {import('../../types').Plan} h */
export function habitIcon(h) {
  return h.habitIcon || (h.unit==='minutes' ? 'timer-outline' : h.unit==='times' ? 'repeat' : 'leaf-outline');
}

/** @param {import('../../types').Plan} h @param {ReturnType<typeof import('../../theme').createThemeColors>} colors */
export function habitTone(h,colors) {
  const fallback=habitIcons.indexOf(h.habitIcon || '');
  const index=h.habitColor ?? (fallback>=0?fallback%6:h.unit==='times'?1:h.unit==='minutes'?0:3);
  return [
    [colors.primaryStrong,colors.primaryTint], [colors.info,colors.infoBg],
    [colors.warn,colors.warnBg], [colors.travel,colors.travelTint],
    [colors.primary2,colors.primaryTint], [colors.err,colors.errBg],
  ][index];
}
