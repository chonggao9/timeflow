import React from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView,
  StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { Gradient, Touch, Sheet } from './Surface';
import { radius } from '../theme';

export function Btn({ label, onPress, variant = 'primary', disabled, loading }) {
  const { colors } = useTheme();
  const Button = colors.apple ? Touch : TouchableOpacity;
  const gradient = colors.apple && variant === 'primary' && !disabled;
  const bg = variant === 'primary' ? colors.primary
    : variant === 'dangerFill' ? colors.err
    : variant === 'danger' ? 'transparent'
    : colors.chip;
  const fg = gradient ? colors.white : disabled ? colors.idle : variant === 'primary' ? colors.onPrimary
    : variant === 'dangerFill' ? colors.onError
    : variant === 'danger' ? colors.err
    : colors.ink2;
  const content = loading
    ? <ActivityIndicator size="small" color={fg} />
    : <Text style={[styles.btnText, { color: fg }]}>{label}</Text>;
  return (
    <Button
      style={[
        styles.btn,
        colors.apple && { borderRadius: radius.action },
        gradient && colors.shadow.primary,
        { backgroundColor: bg, borderWidth: variant === 'danger' ? 1 : 0, borderColor: colors.err },
        disabled && { backgroundColor: colors.idleBg },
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
    </Button>
  );
}

export function Field({ label, ...props }) {
  const { colors } = useTheme();
  return (
    <TextInput
      {...props}
      accessibilityLabel={label}
      placeholderTextColor={colors.ink2}
      style={[styles.input, { backgroundColor: colors.surface, color: colors.ink, borderColor: colors.ink2 }]}
    />
  );
}

export function Dialog({ visible, onClose, children, sheet = false, busy = false, dismissOnBackdrop = true }) {
  const { colors, reduced } = useTheme();
  const Panel = colors.apple && sheet ? Sheet : View;
  return (
    <Modal visible={visible} transparent animationType={colors.apple || reduced ? 'none' : sheet ? 'slide' : 'fade'}
      onRequestClose={() => { if (!busy) onClose(); }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[styles.overlay, sheet && styles.bottom, { backgroundColor: colors.scrim }]}>
        <Pressable accessible={false} disabled={busy || !dismissOnBackdrop} style={StyleSheet.absoluteFill} onPress={onClose} />
        <Panel {...(colors.apple && sheet ? { busy: busy || !dismissOnBackdrop, onDismiss: onClose } : {})} accessibilityViewIsModal style={[sheet ? styles.sheet : styles.dialog, { backgroundColor: colors.surface }]}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={sheet ? [styles.sheetBody, colors.apple && { gap: 8 }] : styles.body}>
            {children}
          </ScrollView>
        </Panel>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  btn: {
    minWidth: 48, minHeight: 56, flexGrow: 1, flexShrink: 1, padding: 10,
    borderRadius: radius.md, alignItems: 'center', justifyContent: 'center',
  },
  btnText: { fontSize: 15, fontWeight: '700', textAlign: 'center' },
  input: { minHeight: 48, borderRadius: radius.sm, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16 },
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16 },
  bottom: { justifyContent: 'flex-end', padding: 0 },
  dialog: { width: '100%', maxWidth: 480, maxHeight: '100%', borderRadius: radius.lg },
  body: { padding: 16, gap: 12 },
  sheet: { width: '100%', maxHeight: '90%', borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl },
  sheetBody: { padding: 20, paddingBottom: 32 },
});
