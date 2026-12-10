import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Backspace, Lock, X } from '../../components/icons';
import { LiquidGlassCard } from '../../components/glass/LiquidGlassCard';
import {
  fontFamilies,
  iconMetrics,
  radii,
  shadows,
  spacing,
  typography,
} from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeContext';
import { resolveNoteIcon } from './noteIcons';
import { NOTE_PIN_LENGTH, verifyNotePin } from './notePinLock';
import {
  webModalBackdropSafeStyle,
  webVerticalScrollStyle,
} from '../../utils/webSafeArea';

const KEYPAD_ROWS: ReadonlyArray<ReadonlyArray<string>> = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['clear', '0', 'backspace'],
];

function triggerPinHaptic(kind: 'tap' | 'success' | 'error'): void {
  if (Platform.OS === 'web') return;
  try {
    if (kind === 'tap') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } else if (kind === 'success') {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } else {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    }
  } catch {
    // Ignorar en plataformas sin motor háptico
  }
}

interface NotePinKeypadCoreProps {
  resetKey?: string | number | boolean;
  keyboardActive?: boolean;
  compact?: boolean;
  onSuccess: () => void;
  onEscape?: () => void;
}

const NotePinKeypadCore: React.FC<NotePinKeypadCoreProps> = ({
  resetKey,
  keyboardActive = true,
  compact = false,
  onSuccess,
  onEscape,
}) => {
  const { theme, isDark } = useTheme();
  const reducedMotion = useReducedMotion();
  const [digits, setDigits] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(false);

  const shakeX = useSharedValue(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearPendingTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => {
    clearPendingTimer();
    setDigits('');
    setErrorMsg(null);
    setIsChecking(false);
    return clearPendingTimer;
  }, [resetKey, clearPendingTimer]);

  const runErrorShake = useCallback(() => {
    if (reducedMotion) return;
    shakeX.value = withSequence(
      withTiming(-10, { duration: 45 }),
      withTiming(10, { duration: 55 }),
      withTiming(-8, { duration: 50 }),
      withTiming(8, { duration: 50 }),
      withTiming(-4, { duration: 40 }),
      withTiming(0, { duration: 40 })
    );
  }, [reducedMotion, shakeX]);

  const dotsAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeX.value }],
  }));

  const handleDigitPress = useCallback(
    (digit: string) => {
      if (isChecking) return;
      if (digits.length >= NOTE_PIN_LENGTH) return;

      const next = `${digits}${digit}`;
      setDigits(next);
      if (errorMsg) setErrorMsg(null);
      triggerPinHaptic('tap');

      if (next.length === NOTE_PIN_LENGTH) {
        setIsChecking(true);
        if (verifyNotePin(next)) {
          triggerPinHaptic('success');
          clearPendingTimer();
          timerRef.current = setTimeout(() => {
            timerRef.current = null;
            setDigits('');
            setIsChecking(false);
            onSuccess();
          }, 90);
        } else {
          triggerPinHaptic('error');
          setErrorMsg('PIN incorrecto. Intenta nuevamente.');
          runErrorShake();
          clearPendingTimer();
          timerRef.current = setTimeout(() => {
            timerRef.current = null;
            setDigits('');
            setIsChecking(false);
          }, 420);
        }
      }
    },
    [clearPendingTimer, digits, errorMsg, isChecking, onSuccess, runErrorShake]
  );

  const handleBackspace = useCallback(() => {
    if (isChecking) return;
    setDigits((prev) => prev.slice(0, -1));
    if (errorMsg) setErrorMsg(null);
  }, [errorMsg, isChecking]);

  const handleClear = useCallback(() => {
    if (isChecking) return;
    setDigits('');
    setErrorMsg(null);
  }, [isChecking]);

  // Soporte completo de teclado físico en Web (0-9, Backspace, Escape)
  useEffect(() => {
    if (
      !keyboardActive ||
      Platform.OS !== 'web' ||
      typeof window === 'undefined'
    ) {
      return undefined;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase();
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        target?.isContentEditable
      ) {
        return;
      }

      if (/^[0-9]$/.test(event.key)) {
        event.preventDefault();
        handleDigitPress(event.key);
      } else if (event.key === 'Backspace') {
        event.preventDefault();
        handleBackspace();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        if (digits.length > 0) {
          handleClear();
        } else if (onEscape) {
          onEscape();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    digits.length,
    handleBackspace,
    handleClear,
    handleDigitPress,
    keyboardActive,
    onEscape,
  ]);

  const keySize = compact ? 54 : 62;
  const hasError = Boolean(errorMsg);

  return (
    <View style={styles.keypadWrap}>
      {/* 4 indicadores visuales del PIN */}
      <Animated.View style={[styles.dotsRow, dotsAnimatedStyle]}>
        {Array.from({ length: NOTE_PIN_LENGTH }).map((_, index) => {
          const filled = index < digits.length;
          return (
            <View
              key={`pin_dot_${index}`}
              style={[
                styles.pinDotSlot,
                {
                  borderColor: hasError
                    ? theme.danger
                    : filled
                      ? theme.accentPrimary
                      : theme.glassBorderStrong,
                  backgroundColor: hasError
                    ? theme.dangerSoft
                    : filled
                      ? theme.accentPrimarySoft
                      : theme.inputBg,
                },
              ]}
            >
              <View
                style={[
                  styles.pinDotInner,
                  {
                    backgroundColor: hasError
                      ? theme.danger
                      : theme.accentPrimary,
                    opacity: filled ? 1 : 0,
                    transform: [{ scale: filled ? 1 : 0.4 }],
                  },
                ]}
              />
            </View>
          );
        })}
      </Animated.View>

      {/* Mensaje de error o pista */}
      <View style={styles.statusSlot}>
        {errorMsg ? (
          <Text style={[styles.errorText, { color: theme.danger }]}>
            {errorMsg}
          </Text>
        ) : (
          <Text style={[styles.hintText, { color: theme.textMuted }]}>
            {Platform.OS === 'web'
              ? 'Escribe con tu teclado o toca los números'
              : 'Ingresa tu código de 4 dígitos'}
          </Text>
        )}
      </View>

      {/* Teclado numérico táctil 3x4 */}
      <View style={[styles.grid, compact && styles.gridCompact]}>
        {KEYPAD_ROWS.map((row, rowIdx) => (
          <View
            key={`pin_row_${rowIdx}`}
            style={[styles.gridRow, compact && styles.gridRowCompact]}
          >
            {row.map((cell) => {
              if (cell === 'clear') {
                const disabled = digits.length === 0 || isChecking;
                return (
                  <Pressable
                    key="pin_clear"
                    onPress={handleClear}
                    disabled={disabled}
                    accessibilityRole="button"
                    accessibilityLabel="Limpiar PIN"
                    style={({ pressed }) => [
                      styles.actionKey,
                      {
                        width: keySize,
                        height: keySize,
                        borderRadius: keySize / 2,
                        opacity: disabled ? 0.35 : pressed ? 0.72 : 1,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.clearKeyText,
                        { color: theme.textSecondary },
                      ]}
                    >
                      Borrar
                    </Text>
                  </Pressable>
                );
              }

              if (cell === 'backspace') {
                const disabled = digits.length === 0 || isChecking;
                return (
                  <Pressable
                    key="pin_backspace"
                    onPress={handleBackspace}
                    disabled={disabled}
                    accessibilityRole="button"
                    accessibilityLabel="Borrar último dígito"
                    style={({ pressed }) => [
                      styles.actionKey,
                      {
                        width: keySize,
                        height: keySize,
                        borderRadius: keySize / 2,
                        opacity: disabled ? 0.35 : pressed ? 0.72 : 1,
                      },
                    ]}
                  >
                    <Backspace
                      size={21}
                      color={theme.textSecondary}
                      strokeWidth={1.9}
                    />
                  </Pressable>
                );
              }

              return (
                <Pressable
                  key={`pin_num_${cell}`}
                  onPress={() => handleDigitPress(cell)}
                  disabled={isChecking}
                  accessibilityRole="button"
                  accessibilityLabel={`Dígito ${cell}`}
                  style={({ pressed }) => [
                    styles.digitKey,
                    {
                      width: keySize,
                      height: keySize,
                      borderRadius: keySize / 2,
                      backgroundColor: pressed
                        ? theme.accentPrimarySoft
                        : isDark
                          ? 'rgba(255, 255, 255, 0.07)'
                          : 'rgba(255, 255, 255, 0.85)',
                      borderColor: pressed
                        ? theme.accentPrimaryBorder
                        : theme.glassBorder,
                      transform: [{ scale: pressed ? 0.93 : 1 }],
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.digitText,
                      compact && styles.digitTextCompact,
                      { color: theme.textPrimary },
                    ]}
                  >
                    {cell}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
};

export interface NotePinLockViewProps {
  pageId: string;
  title: string;
  iconName?: string | null;
  keyboardActive?: boolean;
  onUnlock: () => void;
}

/**
 * Pantalla de bloqueo por PIN mostrada en lugar del contenido de una nota protegida.
 */
export const NotePinLockView: React.FC<NotePinLockViewProps> = ({
  pageId,
  title,
  iconName,
  keyboardActive = true,
  onUnlock,
}) => {
  const { theme } = useTheme();
  const { width, height } = useWindowDimensions();
  const isCompact = width < 400 || height < 720;
  const PageIcon = resolveNoteIcon(iconName);

  return (
    <View style={styles.inlineContainer}>
      <View
        style={[
          styles.lockBadgeCircle,
          {
            backgroundColor: theme.accentPrimarySoft,
            borderColor: theme.accentPrimaryBorder,
          },
        ]}
      >
        <Lock size={28} color={theme.accentPrimaryLink} />
      </View>

      <View
        style={[
          styles.pageBadgePill,
          {
            backgroundColor: theme.pillBg,
            borderColor: theme.glassBorder,
          },
        ]}
      >
        <PageIcon size={14} color={theme.accentPrimaryLink} />
        <Text
          style={[styles.pageBadgeTitle, { color: theme.textPrimary }]}
          numberOfLines={1}
        >
          {title}
        </Text>
      </View>

      <Text style={[styles.lockTitle, { color: theme.textPrimary }]}>
        Nota protegida con PIN
      </Text>
      <Text style={[styles.lockSubtitle, { color: theme.textSecondary }]}>
        Ingresa el PIN de 4 dígitos para ver y editar este documento.
      </Text>

      <NotePinKeypadCore
        resetKey={pageId}
        keyboardActive={keyboardActive}
        compact={isCompact}
        onSuccess={onUnlock}
      />
    </View>
  );
};

export interface NotePinModalProps {
  visible: boolean;
  title: string;
  subtitle: string;
  onVerified: () => void;
  onClose: () => void;
}

/**
 * Modal de confirmación de PIN (ej. para quitar la protección con PIN de una nota).
 */
export const NotePinModal: React.FC<NotePinModalProps> = ({
  visible,
  title,
  subtitle,
  onVerified,
  onClose,
}) => {
  const { theme, isDark } = useTheme();
  const { width, height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isCompact = width < 400 || windowHeight < 700;

  const topPad = Math.max(insets.top + 8, spacing.md);
  const bottomPad = Math.max(insets.bottom + 8, spacing.lg);
  const availableHeight = Math.max(320, windowHeight - topPad - bottomPad - 12);
  const sheetMaxHeight = Math.min(
    Math.round(windowHeight * 0.9),
    availableHeight
  );
  const scrollMaxHeight = Math.max(220, sheetMaxHeight - 84);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View
        style={[
          styles.modalBackdrop,
          {
            paddingTop: topPad,
            paddingBottom: bottomPad,
            backgroundColor: isDark
              ? 'rgba(5, 7, 10, 0.76)'
              : 'rgba(15, 17, 21, 0.34)',
          },
          webModalBackdropSafeStyle,
        ]}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <LiquidGlassCard
          variant="floating"
          intensity={88}
          style={[styles.modalCard, { maxHeight: sheetMaxHeight }]}
          contentStyle={styles.modalCardContent}
        >
          <View style={styles.modalHeader}>
            <View style={styles.modalHeaderLeft}>
              <View
                style={[
                  styles.modalLockIconBox,
                  {
                    backgroundColor: theme.accentPrimarySoft,
                    borderColor: theme.accentPrimaryBorder,
                  },
                ]}
              >
                <Lock size={16} color={theme.accentPrimaryLink} />
              </View>
              <View style={styles.modalHeaderTexts}>
                <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
                  {title}
                </Text>
                <Text
                  style={[styles.modalSubtitle, { color: theme.textSecondary }]}
                  numberOfLines={2}
                >
                  {subtitle}
                </Text>
              </View>
            </View>

            <Pressable
              onPress={onClose}
              style={[styles.modalCloseBtn, { backgroundColor: theme.pillBg }]}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Cerrar"
            >
              <X
                size={17}
                color={theme.textSecondary}
                strokeWidth={iconMetrics.strokeWidth}
              />
            </Pressable>
          </View>

          <ScrollView
            style={[
              styles.modalScroll,
              { maxHeight: scrollMaxHeight },
              webVerticalScrollStyle,
            ]}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.modalScrollContent}
          >
            <NotePinKeypadCore
              resetKey={visible ? 'open' : 'closed'}
              keyboardActive={visible}
              compact={isCompact}
              onSuccess={() => {
                onVerified();
                onClose();
              }}
              onEscape={onClose}
            />
          </ScrollView>
        </LiquidGlassCard>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  inlineContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xxl,
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
  },
  lockBadgeCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  pageBadgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: radii.pill,
    borderWidth: 1,
    maxWidth: '90%',
  },
  pageBadgeTitle: {
    fontSize: 12.5,
    fontFamily: fontFamilies.bodySemiBold,
    fontWeight: '600',
    flexShrink: 1,
  },
  lockTitle: {
    fontSize: 20,
    marginTop: 4,
    textAlign: 'center',
    ...typography.cardTitle,
  },
  lockSubtitle: {
    fontSize: 13,
    textAlign: 'center',
    maxWidth: 320,
    lineHeight: 19,
  },
  keypadWrap: {
    alignItems: 'center',
    marginTop: spacing.md,
    width: '100%',
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  pinDotSlot: {
    width: 44,
    height: 48,
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinDotInner: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  statusSlot: {
    minHeight: 24,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: spacing.sm,
    marginBottom: spacing.md,
  },
  errorText: {
    fontSize: 12.5,
    fontWeight: '700',
    textAlign: 'center',
  },
  hintText: {
    fontSize: 12,
    textAlign: 'center',
  },
  grid: {
    gap: 12,
  },
  gridCompact: {
    gap: 10,
  },
  gridRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
  },
  gridRowCompact: {
    gap: 14,
  },
  digitKey: {
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  digitText: {
    fontSize: 22,
    fontFamily: fontFamilies.displaySemiBold,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  digitTextCompact: {
    fontSize: 20,
  },
  actionKey: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearKeyText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  modalBackdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  modalCard: {
    width: '100%',
    maxWidth: 390,
    borderRadius: radii.xl,
    ...shadows.modal,
  },
  modalCardContent: {
    padding: spacing.lg,
    gap: spacing.sm,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
    flexShrink: 0,
  },
  modalHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flex: 1,
    minWidth: 0,
  },
  modalLockIconBox: {
    width: 34,
    height: 34,
    borderRadius: radii.squircle,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalHeaderTexts: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  modalTitle: {
    fontSize: 15.5,
    ...typography.cardTitle,
  },
  modalSubtitle: {
    fontSize: 12,
    lineHeight: 16,
  },
  modalCloseBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalScroll: {
    flexShrink: 1,
    minHeight: 0,
  },
  modalScrollContent: {
    alignItems: 'center',
    paddingBottom: 4,
  },
});

export default NotePinLockView;
