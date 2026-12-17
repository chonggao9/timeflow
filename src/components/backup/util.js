import { translate } from '../../i18n/translations';
import { STALE_MS } from '../../backup/state';
import { DAY_MS, formatLocalTime } from '../../utils/dateUtils';

export function formatSize(bytes) {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// 今天 → 「今天 10:15」；昨天 → 「昨天 21:14」；更早 → 「10月9日 21:14」（en: Today/Yesterday/Oct 9）
export function formatTime(ts, lang) {
  if (!ts) return '';
  const d = new Date(ts);
  const time = formatLocalTime(d);
  const now = new Date();
  const startOf = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const dayDiff = Math.round((startOf(now) - startOf(d)) / DAY_MS);
  if (dayDiff === 0) return `${translate(lang, 'home.today')} ${time}`;
  if (dayDiff === 1) return `${translate(lang, 'date_yesterday')} ${time}`;
  return d.toLocaleString(lang, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
}

export function staleDays(lastSuccessAt) {
  return Math.max(1, Math.floor((Date.now() - lastSuccessAt) / DAY_MS));
}

// 语义色 tone → { fg, bg }（用 theme token，不写死色值）
export function toneColors(colors, tone) {
  switch (tone) {
    case 'ok': return { fg: colors.ok, bg: colors.okBg };
    case 'warn': return { fg: colors.warn, bg: colors.warnBg };
    case 'err': return { fg: colors.err, bg: colors.errBg };
    default: return { fg: colors.idle, bg: colors.idleBg };
  }
}

const STATUS_ICON = {
  checking: 'time-outline',
  unknown: 'help-circle-outline',
  changed: 'alert-circle-outline',
  ok: 'shield-checkmark',
  stale: 'time',
  failed: 'alert-circle',
  empty: 'shield-outline',
};
const STATUS_TONE = { checking: 'idle', unknown: 'idle', changed: 'warn', ok: 'ok', stale: 'warn', failed: 'err', empty: 'idle' };

/**
 * 四态状态卡取数（「我的」页状态卡与数据页 hero 共用）。
 * state 来自 useBackupState()（含派生 uiStatus）。
 * 返回 { tone, icon, title, sub, action: null|'quick'|'create'|'retry' }
 */
export function statusInfo(state, t, lang) {
  const ui = state?.uiStatus || 'empty';
  const icon = STATUS_ICON[ui];
  const tone = STATUS_TONE[ui];
  if (ui === 'checking' || ui === 'unknown') {
    return {
      tone, icon, title: t('dataBackup.statusOkTitle'),
      sub: t(ui === 'checking' ? 'backup_checking' : 'backup_unknown'),
      action: ui === 'unknown' ? 'quick' : null,
    };
  }
  if (ui === 'ok' || ui === 'stale' || ui === 'changed') {
    const sub = t('dataBackup.lastSub', {
      time: formatTime(state.versionAt || state.lastSuccessAt, lang),
      n: state.lastCounts?.records ?? 0,
    });
    if (ui === 'changed') {
      return { tone, icon, title: t('backup_changed'), sub, action: 'quick' };
    }
    if (ui === 'ok') {
      const title = state.cloud === 'current' ? t('dataBackup.chipCloudOk') : t('dataBackup.chipLocalOk');
      const note = !state.cloudEnabled ? t('backup_localOnly') : state.uploading ? t('backup_uploading')
        : state.cloud === 'failed' ? t('dataBackup.chipCloudFail')
        : state.cloud === 'current' ? t('backup_uploadedAt', { time: formatTime(state.lastCloudAt, lang) })
        : t('backup_cloudPending');
      return { tone, icon, title, sub: sub + '\n' + note, action: state.retryUpload ? 'upload' : null };
    }
    return {
      tone, icon,
      title: t('dataBackup.statusStaleTitle', { n: staleDays(state.lastSuccessAt) }),
      sub, action: 'quick',
    };
  }
  if (ui === 'failed') {
    const code = state?.lastError?.code;
    const sub = code === 'NO_SPACE' ? t('dataBackup.errNoSpace') : t('dataBackup.errWriteFail');
    return { tone, icon, title: t('dataBackup.statusFailedTitle'), sub, action: 'retry' };
  }
  return {
    tone, icon,
    title: t('dataBackup.statusEmptyTitle'),
    sub: t('dataBackup.statusEmptySub'),
    action: 'create',
  };
}

// kind → 标签文案 key / 色调
export function kindMeta(kind) {
  if (kind === 'safe') return { labelKey: 'dataBackup.tagSafe', tone: 'warn' };
  if (kind === 'manual') return { labelKey: 'dataBackup.tagManual', tone: 'brown' };
  return { labelKey: 'dataBackup.tagAuto', tone: 'blue' };
}

export { STALE_MS };
