import React, { useRef, useState } from 'react';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { useI18n } from '../i18n/LanguageContext';
import usePresence, { exitTouchProps } from './usePresence';
import TouchModal from './TouchModal';
import {
  ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView,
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
    : colors.textPrimary;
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

const AnimatedInput = Animated.createAnimatedComponent(TextInput);

export function Field({ label, clearable, clearLabel, error, leadingIcon, ...props }) {
  const { colors, reduced } = useTheme();
  const { t } = useI18n();
  const ref = useRef(null);
  const [focused, setFocused] = useState(false);
  const border = error ? colors.err : focused ? colors.primary : colors.outline;
  const focusStyle = useAnimatedStyle(() => ({
    borderColor: reduced ? border : withTiming(border, { duration: 150 }),
  }));
  const canClear = clearable && !props.secureTextEntry && !props.multiline && props.editable !== false;
  const input = (
    <AnimatedInput
      {...props} ref={ref}
      accessibilityLabel={label}
      onFocus={event => { setFocused(true); props.onFocus?.(event); }}
      onBlur={event => { setFocused(false); props.onBlur?.(event); }}
      placeholderTextColor={colors.textSecondary}
      selectionColor={colors.primary + '40'}
      cursorColor={colors.primary}
      style={[styles.input, { backgroundColor: colors.surfaceSecondary, color: colors.textPrimary },
        leadingIcon && { paddingLeft: 38 }, canClear && !!props.value && { paddingRight: 48 }, focusStyle]}
    />
  );
  if (!clearable && !leadingIcon && error === undefined) return input;
  return <View>
    <View style={{ justifyContent: 'center' }}>
      {input}
      {leadingIcon && <View pointerEvents="none" style={{ position: 'absolute', left: 14 }}>
        <Ionicons name={leadingIcon} size={16} color={colors.textSecondary} />
      </View>}
      {canClear && !!props.value && <Touch accessibilityLabel={clearLabel || t('field_clear') + ' · ' + label}
        onPress={() => { props.onChangeText(''); ref.current?.focus(); }}
        style={{ position: 'absolute', right: 0, width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="close-circle" size={20} color={colors.textSecondary} />
      </Touch>}
    </View>
    {!!error && <FieldError message={error} />}
  </View>;
}

export function FieldError({ message }) {
  const { colors } = useTheme();
  return <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', marginTop: 4 }}>
    <Ionicons name="alert-circle-outline" size={16} color={colors.err} />
    <Text accessibilityLiveRegion="polite" style={{ flexShrink: 1, fontSize: 13, color: colors.err }}>{message}</Text>
  </View>;
}

export function Dialog({ visible, onClose, children, sheet = false, busy = false, dismissOnBackdrop = true }) {
  const { colors, layout, modalBounds, reduced } = useTheme();
  const { present, progress } = usePresence(visible, reduced, sheet ? 260 : 200, sheet ? 200 : 150);
  const drag = useSharedValue(0);
  React.useLayoutEffect(() => {
    if (visible) drag.value = 0;
  }, [visible, drag]);
  const mask = useAnimatedStyle(() => ({ opacity: progress.value * (1 - drag.value) }));
  const scale = useAnimatedStyle(() => ({
    opacity: progress.value, transform: [{ scale: 0.96 + progress.value * 0.04 }],
  }));
  const last = useRef(null);
  if (visible) last.current = children;
  if (!present) {
    last.current = null;
    return null;
  }
  const Panel = sheet ? Sheet : Animated.View;
  return (
    <TouchModal visible={present} transparent animationType={'none'}
      onRequestClose={() => { if (visible && !busy) onClose(); }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
        pointerEvents={visible ? 'auto' : 'none'} style={[styles.overlay, sheet && styles.bottom, modalBounds]}>
        <Pressable accessible={false} disabled={!visible || busy || !dismissOnBackdrop} style={StyleSheet.absoluteFill} onPress={onClose}>
          <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }, mask]} />
        </Pressable>
        <Panel {...(sheet ? { progress, drag, busy: !visible || busy || !dismissOnBackdrop, onDismiss: onClose } : {})} accessibilityViewIsModal style={[sheet ? styles.sheet : styles.dialog, { backgroundColor: colors.card }, !sheet && scale]}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: layout.inset, paddingBottom: sheet ? 30 : layout.inset, gap: sheet ? 12 : layout.gap }}>
            {last.current}
          </ScrollView>
        </Panel>
      </KeyboardAvoidingView>
      {!visible && <View style={StyleSheet.absoluteFill} {...exitTouchProps} />}
    </TouchModal>
  );
}

const styles = StyleSheet.create({
  btn: {
    minWidth: 48, minHeight: 48, flexGrow: 1, flexShrink: 1, paddingVertical: 12, paddingHorizontal: 16,
    borderRadius: radius.action, alignItems: 'center', justifyContent: 'center',
  },
  btnText: { fontSize: 14.5, fontWeight: '600', textAlign: 'center', letterSpacing: 0.1 },
  input: { minHeight: 48, borderRadius: radius.md, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 10, fontSize: 14 },
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 18 },
  bottom: { justifyContent: 'flex-end', padding: 0 },
  dialog: { width: '100%', maxWidth: 420, maxHeight: '85%', borderRadius: radius.xl },
  sheet: { width: '100%', borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet },
});
