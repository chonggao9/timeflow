// 清空确认（设计稿 danger：居中弹窗，输入「清空」才激活红色按钮）。
// 执行链路由父级 onConfirm 完成：safe 备份 → clearAll → toast。
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useI18n } from '../../i18n/LanguageContext';
import { useTheme } from '../../theme/ThemeContext';
import { Btn, Dialog, Field } from '../Controls';
import { SafeNote } from './Buttons';

export default function ClearConfirmModal({ visible, totalCount, busy, onClose, onConfirm }) {
  const { colors } = useTheme();
  const { t } = useI18n();
  const [input, setInput] = useState('');

  useEffect(() => { if (visible) setInput(''); }, [visible]);

  const word = t('clear.word');
  const armed = input.trim() === word;

  return (
    <Dialog visible={visible} busy={busy} onClose={onClose}>
      <Text style={[styles.title, { color: colors.textPrimary }]}>{t('clear.title')}</Text>
      <Text style={[styles.body, { color: colors.textSecondary }]}>{t('clear.body', { n: totalCount })}</Text>
      <SafeNote text={t('today_clear')} />
      <SafeNote text={t('route_keep')} />
      <SafeNote text={t('clear.safeNote')} />
      <Field label={t('clear.inputHint')}
        value={input}
        onChangeText={setInput}
        placeholder={t('clear.inputHint')}
        autoCapitalize="none"
        autoCorrect={false}
        editable={!busy}
      />
      <View style={styles.btnRow}>
        <Btn variant="ghost" label={t('common.cancel')} onPress={onClose} disabled={busy} />
        <Btn variant="dangerFill" label={t('clear.confirm')} onPress={onConfirm} disabled={!armed} loading={busy} />
      </View>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 16, fontWeight: '600', textAlign: 'center' },
  body: { fontSize: 13, lineHeight: 19, textAlign: 'center' },
  btnRow: { flexDirection: 'row', gap: 10 },
});
