import React from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView,
  StyleSheet, Text, TextInput, View,
} from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { Gradient, Touch, Sheet } from './Surface';
import { radius } from '../theme';

export function Btn({ label, onPress, variant = 'primary', disabled, loading }) {
  const { colors } = useTheme();
  const gradient = variant === 'primary' && !disabled;
  const bg = variant === 'primary' ? colors.primary
    : variant === 'dangerFill' ? colors.err
    : variant === 'danger' ? 'transparent'
    : colors.surfaceSecondary;
  const fg = gradient ? colors.white : disabled ? colors.textSecondary : variant === 'primary' ? colors.onPrimary
    : variant === 'dangerFill' ? colors.onError
    : variant === 'danger' ? colors.err
    : colors.textSecondary;
  const content = loading
    ? <ActivityIndicator size="small" color={fg} />
    : <Text style={[styles.btnText, { color: fg }]}>{label}</Text>;
  return (
    <Touch
      style={[
        styles.btn,
        { borderRadius: radius.action },
        gradient && colors.shadow.primary,
        { backgroundColor: bg, borderWidth: variant === 'danger' ? 1 : 0, borderColor: colors.err },
        disabled && { backgroundColor: colors.surfaceSecondary },
      ]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!(disabled || loading), busy: !!loading }}
      onPress={onPress}
      disabled={disabled || loading}
      activeOpacity={0.8}
    >
      {gradient ? <>
        <Gradient stops={colors.gradient} rounded={radius.action} />
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.buttonShade, borderRadius: radius.action }]} />
        {content}
      </> : content}
    </Touch>
  );
}

export function Field({ label, ...props }) {
  const { colors } = useTheme();
  return (
    <TextInput
      {...props}
      accessibilityLabel={label}
      placeholderTextColor={colors.textSecondary}
      style={[styles.input, { backgroundColor: colors.card, color: colors.textPrimary, borderColor: colors.textSecondary }]}
    />
  );
}

export function Dialog({ visible, onClose, children, sheet = false, busy = false, dismissOnBackdrop = true }) {
  const { colors, layout } = useTheme();
  const Panel = sheet ? Sheet : View;
  return (
    <Modal visible={visible} transparent animationType={'none'}
      onRequestClose={() => { if (!busy) onClose(); }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[styles.overlay, sheet && styles.bottom, { backgroundColor: colors.scrim }]}>
        <Pressable accessible={false} disabled={busy || !dismissOnBackdrop} style={StyleSheet.absoluteFill} onPress={onClose} />
        <Panel {...(sheet ? { busy: busy || !dismissOnBackdrop, onDismiss: onClose } : {})} accessibilityViewIsModal style={[sheet ? styles.sheet : styles.dialog, { backgroundColor: colors.card }]}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: layout.inset, paddingBottom: sheet ? 28 : layout.inset, gap: sheet ? 8 : layout.gap }}>
            {children}
          </ScrollView>
        </Panel>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  btn: {
    minWidth: 48, minHeight: 48, flexGrow: 1, flexShrink: 1, padding: 10,
    borderRadius: radius.md, alignItems: 'center', justifyContent: 'center',
  },
  btnText: { fontSize: 14, fontWeight: '600', textAlign: 'center' },
  input: { minHeight: 48, borderRadius: radius.sm, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8, fontSize: 14 },
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16 },
  bottom: { justifyContent: 'flex-end', padding: 0 },
  dialog: { width: '100%', maxWidth: 420, maxHeight: '85%', borderRadius: radius.lg },
  sheet: { width: '100%', borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl },
});
