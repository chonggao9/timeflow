import React from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView,
  StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { radius } from '../theme';

export function Btn({ label, onPress, variant = 'primary', disabled, loading }) {
  const { colors } = useTheme();
  const bg = variant === 'primary' ? colors.primary
    : variant === 'dangerFill' ? colors.err
    : variant === 'danger' ? 'transparent'
    : colors.chip;
  const fg = disabled ? colors.idle : variant === 'primary' ? colors.onPrimary
    : variant === 'dangerFill' ? colors.onError
    : variant === 'danger' ? colors.err
    : colors.ink2;
  return (
    <TouchableOpacity
      style={[
        styles.btn,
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
      {loading
        ? <ActivityIndicator size="small" color={fg} />
        : <Text style={[styles.btnText, { color: fg }]}>{label}</Text>}
    </TouchableOpacity>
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
  const { colors } = useTheme();
  return (
    <Modal visible={visible} transparent animationType={sheet ? 'slide' : 'fade'}
      onRequestClose={() => { if (!busy) onClose(); }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[styles.overlay, sheet && styles.bottom, { backgroundColor: colors.scrim }]}>
        <Pressable accessible={false} disabled={busy || !dismissOnBackdrop} style={StyleSheet.absoluteFill} onPress={onClose} />
        <View accessibilityViewIsModal style={[sheet ? styles.sheet : styles.dialog, { backgroundColor: colors.surface }]}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={sheet ? styles.sheetBody : styles.body}>
            {children}
          </ScrollView>
        </View>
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
