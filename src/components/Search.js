import React from 'react';
import { Text } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { useI18n } from '../i18n/LanguageContext';
import { Field } from './Controls';

export function SearchField({ placeholder, value, onChangeText }) {
  const { t } = useI18n();
  return <Field clearable clearLabel={t('search_clear')} label={placeholder} placeholder={placeholder}
    returnKeyType="search" value={value} onChangeText={onChangeText} />;
}

export function Highlight({ text, query }) {
  const { colors } = useTheme();
  const term = query.trim();
  if (!term || !text) return text;
  const literal = term.replace(/[.*+?^{}()|[\]\\$]/g, '\\$&');
  return text.split(new RegExp('(' + literal + ')', 'giu')).map((part, i) => i % 2
    ? <Text key={i} style={{ color: colors.primaryStrong, backgroundColor: colors.primaryTint, fontWeight: '700' }}>{part}</Text>
    : part);
}
