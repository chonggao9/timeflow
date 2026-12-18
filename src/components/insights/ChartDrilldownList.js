import { Touch } from '../Surface';
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme/ThemeContext';
import { useI18n } from '../../i18n/LanguageContext';
import { isPlaceholderName } from '../../utils/stats';
import { formatLocalTime } from '../../utils/dateUtils';
import { getCategoryMeta } from '../../utils/focusCategories';
import ModeIcon from '../ModeIcon';
import { shadow, typography } from '../../theme';

export default function ChartDrilldownList({
  title,              // e.g. "10月30日 明细"
  items = [],         // 记录列表
  type = 'focus',     // 'focus' | 'travel'
  onClose,
  onPressItem,
}) {
  const { colors } = useTheme();
  const { t } = useI18n();

  return (
    <View style={[styles.container, { backgroundColor: colors.card, borderColor: colors.hairline }]}>
      <View style={styles.header}>
        <View style={styles.titleArea}>
          <Text style={[styles.title, { color: colors.textPrimary }]}>{title || t('insights.drilldownTitle')}</Text>
          {items.length > 0 && <Text style={[styles.countBadge, { color: colors.primary, backgroundColor: colors.primaryTint }]}>
            {items.length}
          </Text>}
        </View>
        <Touch style={styles.close} accessibilityRole="button" accessibilityLabel={t('common_close')} onPress={onClose}>
          <Ionicons name={items.length ? 'close-circle' : 'close'} size={items.length ? 20 : 18} color={colors.textSecondary} />
        </Touch>
      </View>

      {items.length === 0 ? (
        <Text style={[styles.emptyText, { color: colors.textSecondary }]}>{t('insights.drilldownEmpty')}</Text>
      ) : <View style={styles.list}>
        {items.map((item, idx) => {
          if (type === 'focus') {
            const cat = getCategoryMeta(item.category, t);
            const timeStr = formatLocalTime(item.timestamp);
            const durationMin = Math.round((item.duration || 0) / 60);
            const isPartial = Boolean(item.partial);

            return (
              <View
                key={item.id ? `focus-${item.id}` : `focus-idx-${idx}`}
                style={[
                  styles.itemRow,
                  idx < items.length - 1 && { borderBottomWidth: 1, borderBottomColor: colors.hairline },
                ]}
              >
                <View style={styles.itemLeft}>
                  <View style={[styles.catIconWrap, { backgroundColor: cat.color ? `${cat.color}20` : 'rgba(52, 199, 89, 0.15)' }]}>
                    <Text style={styles.catEmoji}>{cat.emoji || '🍅'}</Text>
                  </View>
                  <View style={styles.itemMeta}>
                    <View style={styles.itemHeaderLine}>
                      <Text style={[styles.itemTitle, { color: colors.textPrimary }]} numberOfLines={1}>
                        {item.goalName || t('home.unnamedFocus')}
                      </Text>
                      {isPartial && (
                        <View style={[styles.partialTag, { backgroundColor: colors.warnBg }]}>
                          <Text style={[styles.partialTagText, { color: colors.warn }]}>
                            {t('insights_partial')}
                          </Text>
                        </View>
                      )}
                    </View>
                    <Text style={[styles.itemSub, { color: colors.textSecondary }]}>
                      {timeStr} · {cat.name}
                    </Text>
                  </View>
                </View>
                <Text style={[styles.durationText, { color: colors.textPrimary }]}>
                  {durationMin} {t('common.minutes')}
                </Text>
              </View>
            );
          }

          // travel
          const timeStr = formatLocalTime(item.timestamp);
          const name = item.locationName && !isPlaceholderName(item.locationName)
            ? item.locationName
            : t('common.unnamed');

          return (
            <Touch
              key={item.id ? `trv-${item.id}` : `trv-idx-${idx}`}
              style={[
                styles.itemRow,
                idx < items.length - 1 && { borderBottomWidth: 1, borderBottomColor: colors.hairline },
              ]}
              accessibilityRole="button"
              onPress={() => onPressItem(item)}
              activeOpacity={0.7}
            >
              <View style={styles.itemLeft}>
                <View style={[styles.modeWrap, { backgroundColor: colors.surfaceSecondary }]}>
                  <ModeIcon mode={item.mode || 'walk'} size={18} color={colors.primary} />
                </View>
                <View style={styles.itemMeta}>
                  <Text style={[styles.itemTitle, { color: colors.textPrimary }]} numberOfLines={1}>
                    {name}
                  </Text>
                  <Text style={[styles.itemSub, { color: colors.textSecondary }]}>
                    {timeStr}
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.textSecondary} />
            </Touch>
          );
        })}
      </View>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 14,
    marginVertical: 10,
    ...shadow.card,
  },
  close: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  titleArea: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    flexShrink: 1,
    ...typography.section,
  },
  countBadge: {
    fontSize: 11,
    fontWeight: '500',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 10,
  },
  emptyText: {
    fontSize: 13,
    paddingVertical: 12,
    textAlign: 'center',
  },
  list: {
    gap: 2,
  },
  itemRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 9,
  },
  itemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 12,
    gap: 10,
  },
  catIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeWrap: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catEmoji: {
    fontSize: 15,
  },
  itemMeta: {
    flex: 1,
    gap: 2,
  },
  itemHeaderLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  itemTitle: {
    fontSize: 13,
    fontWeight: '500',
    flexShrink: 1,
  },
  partialTag: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  partialTagText: {
    fontSize: 11,
    fontWeight: '500',
  },
  itemSub: {
    fontSize: 11,
  },
  durationText: {
    fontSize: 13,
    fontWeight: '500',
  },
});
