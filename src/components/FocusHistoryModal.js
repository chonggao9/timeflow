import Page, { usePage } from './Page';
import { Touch } from './Surface';
import React, { useMemo, useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Keyboard,
  ActivityIndicator,
  useWindowDimensions,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Btn, Dialog, Field } from './Controls';
import { Highlight } from './Search';
import { HistoryFilters, HistoryEmpty, useHistoryFilters } from './insights/HistoryFilters';
import { useTheme } from '../theme/ThemeContext';
import { useI18n } from '../i18n/LanguageContext';
import { focusEditPatch, isUnnamedFocus } from '../utils/focusRules';
import { formatDuration } from '../utils/stats';
import { formatLocalTime } from '../utils/dateUtils';
import {
  FOCUS_CATEGORIES,
  UNCATEGORIZED,
  getCategoryMeta,
  normalizeCategory,
} from '../utils/focusCategories';
import { readFocusPage } from '../storage/store';
import { startOfCalendarRange } from '../utils/dateUtils';

export default function FocusHistoryModal({
  visible,
  onClose,
  historyRevision,
  onUpdateFocusSession,
  onDeleteFocusSession,
}) {
  const { colors } = useTheme();
  const { t, lang, formatDate } = useI18n();
  const { width, fontScale } = useWindowDimensions();
  const stack = width < 360 || fontScale > 1.15;
  const styles = useMemo(() => makeStyles(colors, stack), [colors, stack]);

  const insets = useSafeAreaInsets();
  const state = useHistoryFilters();
  const { range, kind } = state.filters;
  const { query } = state;
  const [editItem, setEditItem] = useState(null);
  const [draftCat, setDraftCat] = useState(null);
  const [draftName, setDraftName] = useState('');
  const [submitting, setSubmitting] = useState(null);
  const writing = useRef(false);

  const [page, setPage] = useState(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const pending = useRef(null);
  const request = useMemo(() => {
    if (!visible) return null;
    const now = Date.now();
    const search = query.trim().toLowerCase();
    const matches = row => {
      const category = getCategoryMeta(row.category, t);
      if (kind && kind !== category.key) return false;
      const name = isUnnamedFocus(row.goalName) ? t('home.unnamedFocus') : row.goalName;
      return !search || [name, category.name].some(value => value?.toLowerCase().includes(search));
    };
    return { start: Math.max(-8640000000000000, startOfCalendarRange(now, range)), now,
      matches: search || kind ? matches : undefined };
  }, [visible, historyRevision, range, query, kind, t, retry]);

  useEffect(() => {
    setPage(null);
    setFailed(false);
    if (!request) return;
    let active = true;
    const load = async cursor => {
      if (!active || pending.current) return;
      pending.current = request;
      try {
        const result = await readFocusPage({ ...request, active: () => active }, cursor);
        if (active) setPage(previous => {
          if (!result.append) return { ...result, request, load };
          if (previous?.next !== cursor) return previous;
          return { ...previous, rows: previous.rows.concat(result.rows), next: result.next };
        });
      } catch {
        if (active) setFailed(true);
      } finally {
        if (pending.current === request) pending.current = null;
      }
    };
    load();
    return () => {
      active = false;
      pending.current = null;
    };
  }, [request]);

  const current = page?.request === request ? page : null;
  const { rows: sortedRecords = [], totalCount = 0, totalSec = 0, categories } = current || {};
  const maxSec = current?.maxSec || 1;
  const distribution = useMemo(() => {
    if (!totalSec) return [];
    const map = {};
    for (const [category, seconds] of categories) {
      const meta = getCategoryMeta(category, t);
      const key = meta.key;
      if (!map[key]) {
        map[key] = {
          name: meta.name,
          color: meta.color,
          sec: 0,
        };
      }
      map[key].sec += seconds;
    }
    return Object.values(map)
      .map(item => ({
        ...item,
        // 保留真实百分比，避免多个小分类被抬高后总和超过 100%
        percent: Math.round((item.sec / totalSec) * 100),
      }))
      .sort((a, b) => b.sec - a.sec);
  }, [categories, totalSec, t]);

  const openEdit = (record) => {
    setEditItem(record);
    setDraftCat(record.category || null);
    const name = record.goalName || record.locationName;
    setDraftName(isUnnamedFocus(name) ? '' : name);
  };

  const resetEdit = () => {
    setEditItem(null);
    setDraftCat(null);
    setDraftName('');
  };

  const closeEdit = () => {
    if (!writing.current) resetEdit();
  };

  const submitEdit = async action => {
    if (!editItem || writing.current) return;
    writing.current = true;
    setSubmitting(action);
    try {
      if (action === 'delete') {
        await onDeleteFocusSession?.(editItem.id);
      } else {
        const patch = focusEditPatch(editItem, draftCat, draftName);
        if (Object.keys(patch).length) await onUpdateFocusSession?.(editItem.id, patch);
      }
      resetEdit();
    } catch {
      Alert.alert(t('home.failTitle'), t('home.failBody'));
    } finally {
      writing.current = false;
      setSubmitting(null);
    }
  };

  const handleDelete = () => {
    if (!editItem || writing.current) return;
    Alert.alert(t('home.deleteTitle'), t('home.deleteBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: () => submitEdit('delete'),
      },
    ]);
  };

  const transition = usePage(visible, () => {
    state.reset();
    onClose();
  });
  const close = transition.close;
  if (!visible) return null;

  return (
    <Page page={transition} onRequestClose={editItem ? closeEdit : close}>
      <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: insets.top, paddingBottom: insets.bottom }}>
        <HistoryFilters state={state} count={current?.totalCount} allKinds={t('history_allCategories')} title={t('focusHistory.title')} onClose={close}
          placeholder={t('history_focusSearch')}
          options={[...FOCUS_CATEGORIES, UNCATEGORIZED].map(c => ({ key: c.key, label: t(c.i18nKey) }))} />
        <FlatList keyboardShouldPersistTaps="handled" data={sortedRecords} keyExtractor={r => r.id} contentContainerStyle={{ paddingHorizontal: 16 }}
          onEndReached={() => { if (!failed && current?.next) current.load(current.next); }}
          onEndReachedThreshold={0.5}
          ListFooterComponent={failed ? <Btn label={t('error_reload')} onPress={() => setRetry(n => n + 1)} /> : null}
          ListEmptyComponent={current ? <HistoryEmpty reset={state.active ? state.reset : null} hasRecords={current.hasRecords} label={t('focusHistory.empty')} />
            : !failed ? <ActivityIndicator accessibilityLabel={t('insights_loading')} color={colors.primary} /> : null}
          ListHeaderComponent={totalCount ? (
            <>
              {/* 1. 汇总卡片 */}
              <View style={styles.summaryCard}>
                <View style={styles.sumCol}>
                  <Text style={styles.sumValue}>{totalCount}</Text>
                  <Text style={styles.sumLabel}>{t('focusHistory.count')}</Text>
                </View>
                <View style={[styles.sumCol, styles.sumColBorder]}>
                  <Text style={styles.sumValue}>{formatDuration(totalSec, lang)}</Text>
                  <Text style={styles.sumLabel}>{t('focusHistory.total')}</Text>
                </View>
                <View style={styles.sumCol}>
                  <Text style={styles.sumValue}>
                    {totalCount > 0 ? formatDuration(maxSec, lang) : '--'}
                  </Text>
                  <Text style={styles.sumLabel}>{t('focusHistory.longest')}</Text>
                </View>
              </View>

              {/* 2. 用途分布色彩条 + 图例 */}
              {distribution.length > 0 && (
                <View style={styles.distWrap}>
                  <View style={styles.distBar}>
                    {distribution.map((d, idx) => (
                      <View
                        key={'dist-bar-' + idx}
                        style={{
                          // 真实百分比保留在 percent 上；条宽给 3% 下限，避免极小分类不可见
                          width: `${Math.max(d.percent, 3)}%`,
                          backgroundColor: d.color,
                          height: '100%',
                        }}
                      />
                    ))}
                  </View>
                  <View style={styles.legendRow}>
                    {distribution.map((d, idx) => (
                      <View key={'legend-' + idx} style={styles.legendItem}>
                        <View style={[styles.legendBox, { backgroundColor: d.color }]} />
                        <Text style={styles.legendText}>
                          <Highlight text={d.name} query={query} /> {formatDuration(d.sec, lang)}
                        </Text>
                      </View>
                    ))}
                  </View>
                </View>
              )}

            </>
          ) : null}
          renderItem={({ item: r, index }) => {
            const durSec = Number(r.duration) || 0;
            // 旧数据可能存的是 'pomodoro.helpWork' 这类旧 key，先归一化再取元数据
            const catMeta = getCategoryMeta(r.category, t);
            const isPending = !r.category;
            const barWidth = Math.max(4, Math.round((durSec / maxSec) * 100));
            const name = r.goalName || r.locationName;
            const displayName = isUnnamedFocus(name) ? t('home.unnamedFocus') : name.trim();
            const curDate = formatDate(new Date(r.timestamp));
            const showDateHeader = index === 0 || formatDate(new Date(sortedRecords[index - 1].timestamp)) !== curDate;

            return (
              <View>
                {showDateHeader && (
                  <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '600', marginTop: index === 0 ? 4 : 14, marginBottom: 6 }}>
                    {curDate}
                  </Text>
                )}
                <View style={styles.recordRow}>
                  <Text style={styles.recordTime}>{formatLocalTime(r.timestamp)}</Text>
                  <Touch
                    style={[
                      styles.recordCard,
                      isPending ? styles.recordCardPending : styles.recordCardNormal,
                    ]}
                    accessibilityRole="button" onPress={() => { Keyboard.dismiss(); openEdit(r); }}
                    activeOpacity={0.7}
                  >
                    <View style={styles.recordHeader}>
                      <Ionicons name={catMeta.icon || 'pricetag-outline'} size={14} color={catMeta.color} />
                      <Text
                        style={[
                          styles.recordTitle,
                          isPending && styles.recordTitlePending,
                        ]}
                        numberOfLines={2}
                      >
                        <Highlight text={displayName} query={query} />
                        {query.trim() && catMeta.name.toLowerCase().includes(query.trim().toLowerCase()) &&
                          <> · <Highlight text={catMeta.name} query={query} /></>}
                      </Text>

                      {isPending && (
                        <View style={styles.pendingBadge}>
                          <Text style={styles.pendingBadgeText}>
                            {t('focusHistory.needCategory')}
                          </Text>
                        </View>
                      )}

                      <Text style={styles.recordDuration}>
                        {formatDuration(durSec, lang)}
                      </Text>
                    </View>

                    {/* 相对时长进度条 */}
                    <View style={styles.progressBg}>
                      <View
                        style={[
                          styles.progressBar,
                          {
                            width: `${barWidth}%`,
                            backgroundColor: catMeta.color,
                          },
                        ]}
                      />
                    </View>
                  </Touch>
                </View>
              </View>
            );
          }}
        />
        <Dialog visible={!!editItem} busy={!!submitting} onClose={closeEdit}>
          <Text style={styles.editTitle}>{t('focusHistory.editTitle')}</Text>

          {/* 选择分类 */}
          <Text style={styles.editSectionLabel}>{t('pomodoro.postCatLabel')}</Text>
          <View style={styles.catGrid}>
            {FOCUS_CATEGORIES.map(c => {
              const isCur = normalizeCategory(draftCat) === c.key;
              return (
                <Touch
                  key={'edit-cat-' + c.key}
                  style={[
                    styles.catBtn,
                    isCur && { borderColor: c.color, backgroundColor: c.color + '15' },
                  ]}
                  disabled={!!submitting} accessibilityRole="radio" accessibilityState={{ selected: isCur, disabled: !!submitting }}
                  onPress={() => setDraftCat(c.key)}
                  activeOpacity={0.7}
                >
                  <View style={[styles.catBtnDot, { backgroundColor: c.color }]} />
                  <Text style={[styles.catBtnText, isCur && { fontWeight: '600', color: colors.textPrimary }]}>
                    {t(c.i18nKey)}
                  </Text>
                  {isCur && <Ionicons name="checkmark" size={14} color={c.color} />}
                </Touch>
              );
            })}
          </View>

          {/* 备注内容 */}
          <Text style={styles.editSectionLabel}>{t('focusHistory.taskName')}</Text>
          <Field clearable label={t('focusHistory.taskName')} editable={!submitting} value={draftName} onChangeText={setDraftName}
            placeholder={t('pomodoro.taskPlaceholder')} returnKeyType="done" />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            <Btn variant="danger" label={t('common.delete')} disabled={submitting === 'save'} loading={submitting === 'delete'} onPress={handleDelete} />
            <Btn variant="ghost" label={t('common.cancel')} disabled={!!submitting} onPress={closeEdit} />
            <Btn label={t('common.save')} disabled={submitting === 'delete'} loading={submitting === 'save'} onPress={() => submitEdit('save')} />
          </View>
        </Dialog>
      </View>
    </Page>
  );
}

const makeStyles = (colors, stack) =>
  StyleSheet.create({
    summaryCard: {
      flexDirection: stack ? 'column' : 'row',
      paddingHorizontal: stack ? 12 : 0,
      gap: stack ? 8 : 0,
      backgroundColor: colors.card,
      borderWidth: 0.5,
      borderColor: colors.hairline,
      borderRadius: 18,
      paddingVertical: 12,
      marginBottom: 14,
    },
    sumCol: {
      ...(stack ? { flexDirection: 'row-reverse', justifyContent: 'space-between', gap: 8 } : { flex: 1, justifyContent: 'center' }),
      alignItems: 'center',
    },
    sumColBorder: stack ? {} : {
      borderLeftWidth: 1,
      borderRightWidth: 1,
      borderColor: colors.hairline,
    },
    sumValue: {
      flexShrink: 1,
      textAlign: stack ? 'right' : 'center',
      fontSize: 16,
      fontWeight: '600',
      color: colors.textPrimary,
      lineHeight: 22,
    },
    sumLabel: {
      flexShrink: 1,
      textAlign: stack ? 'left' : 'center',
      fontSize: 11,
      color: colors.textSecondary,
      marginTop: 2,
    },
    distWrap: {
      marginBottom: 12,
    },
    distBar: {
      flexDirection: 'row',
      height: 10,
      borderRadius: 5,
      overflow: 'hidden',
      gap: 2,
    },
    legendRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 12,
      marginTop: 8,
    },
    legendItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    legendBox: {
      width: 8,
      height: 8,
      borderRadius: 2,
    },
    legendText: {
      fontSize: 12,
      color: colors.textSecondary,
      fontWeight: '500',
    },
    recordRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 8,
      marginBottom: 8,
    },
    recordTime: {
      minWidth: 48,
      textAlign: 'right',
      paddingTop: 14,
      fontSize: 13,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    recordCard: {
      flex: 1,
      borderRadius: 14,
      paddingVertical: 9,
      paddingHorizontal: 12,
    },
    recordCardNormal: {
      backgroundColor: colors.card,
      borderWidth: 0.5,
      borderColor: colors.hairline,
    },
    recordCardPending: {
      backgroundColor: colors.surfaceSecondary,
      borderWidth: 1,
      borderColor: colors.divider,
      borderStyle: 'dashed',
    },
    recordHeader: {
      flexWrap: 'wrap',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      minHeight: 24,
    },
    recordTitle: {
      minWidth: 100,
      flexGrow: 1,
      flexShrink: 1,
      fontSize: 14,
      fontWeight: '500',
      color: colors.textPrimary,
    },
    recordTitlePending: {
      fontStyle: 'italic',
      color: colors.textSecondary,
    },
    pendingBadge: {
      backgroundColor: colors.primaryTint,
      borderRadius: 8,
      paddingHorizontal: 7,
      paddingVertical: 2,
    },
    pendingBadgeText: {
      fontSize: 11,
      fontWeight: '600',
      color: colors.primaryStrong,
    },
    recordDuration: {
      fontSize: 14,
      fontWeight: '600',
      color: colors.textPrimary,
    },
    progressBg: {
      height: 5,
      borderRadius: 3,
      backgroundColor: colors.surfaceSecondary,
      marginTop: 6,
      overflow: 'hidden',
    },
    progressBar: {
      height: 5,
      borderRadius: 3,
    },
    editTitle: {
      fontSize: 16,
      fontWeight: '600',
      color: colors.textPrimary,
      marginBottom: 14,
      textAlign: 'center',
    },
    editSectionLabel: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.textSecondary,
      marginBottom: 8,
    },
    catGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginBottom: 14,
    },
    catBtn: {
      width: '48%',
      minHeight: 48,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.hairline,
      backgroundColor: colors.surfaceSecondary,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 10,
      gap: 6,
    },
    catBtnDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
    },
    catBtnText: {
      flex: 1,
      fontSize: 13,
      fontWeight: '600',
      color: colors.textSecondary,
    },
  });
