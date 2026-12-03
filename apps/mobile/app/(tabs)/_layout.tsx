import React, { useCallback, useEffect, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Tabs, usePathname, useRouter } from 'expo-router';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Bell,
  Calendar,
  CheckSquare,
  FileText,
  Moon,
  Plus,
  Sun,
  User,
  type AppIcon,
} from '../../src/components/icons';
import {
  glassMotion,
  iconMetrics,
  radii,
  shadows,
  spacing,
  typography,
  type MacModuleType,
} from '../../src/theme/tokens';
import { useTheme } from '../../src/theme/ThemeContext';
import { LiquidGlassCard } from '../../src/components/glass/LiquidGlassCard';
import { AppLogo } from '../../src/components/brand/AppLogo';
import {
  LiquidGlassRailCapsule,
  type RailCapsuleItem,
} from '../../src/components/glass/LiquidGlassBubble';
import { QuickCaptureSheet } from '../../src/components/glass/QuickCaptureSheet';
import {
  QuickCaptureProvider,
  useQuickCapture,
} from '../../src/components/glass/QuickCaptureContext';
import {
  AccountSheetProvider,
  useAccountSheet,
} from '../../src/components/auth/AccountSheet';
import { BadgeCelebrationHost } from '../../src/features/habits';
import {
  authClient,
  getUserInitials,
  resolveActiveUserId,
} from '../../src/services/authClient';

interface NavModuleItem {
  routeName: string;
  href: '/(tabs)' | '/(tabs)/calendar' | '/(tabs)/reminders' | '/(tabs)/habits' | '/(tabs)/notes';
  matchPaths: string[];
  label: string;
  shortLabel: string;
  module: MacModuleType;
  icon?: AppIcon;
  useAppLogo?: boolean;
}

// Orden compartido (escritorio y móvil): Calendario · Recordatorios · Dashboard (AppLogo al centro) · Hábitos · Notas
const NAV_ITEMS: readonly NavModuleItem[] = [
  {
    routeName: 'calendar',
    href: '/(tabs)/calendar',
    matchPaths: ['/calendar'],
    label: 'Calendario',
    shortLabel: 'Agenda',
    module: 'calendar',
    icon: Calendar,
  },
  {
    routeName: 'reminders',
    href: '/(tabs)/reminders',
    matchPaths: ['/reminders'],
    label: 'Recordatorios',
    shortLabel: 'Avisos',
    module: 'reminders',
    icon: Bell,
  },
  {
    routeName: 'index',
    href: '/(tabs)',
    matchPaths: ['/', '/index'],
    label: 'Dashboard',
    shortLabel: 'Inicio',
    module: 'dashboard',
    useAppLogo: true,
  },
  {
    routeName: 'habits',
    href: '/(tabs)/habits',
    matchPaths: ['/habits'],
    label: 'Hábitos',
    shortLabel: 'Hábitos',
    module: 'habits',
    icon: CheckSquare,
  },
  {
    routeName: 'notes',
    href: '/(tabs)/notes',
    matchPaths: ['/notes'],
    label: 'Notas',
    shortLabel: 'Notas',
    module: 'notes',
    icon: FileText,
  },
];

function webGlassStyle(styles: Record<string, unknown>): ViewStyle | undefined {
  return Platform.OS === 'web' ? (styles as unknown as ViewStyle) : undefined;
}

function DesktopIconRail({
  userName,
  userEmail,
  hasSession,
}: {
  userName?: string | null;
  userEmail?: string | null;
  hasSession: boolean;
}) {
  const { height } = useWindowDimensions();
  const isCompactRail = height < 540;
  const { theme, isDark, toggleTheme } = useTheme();
  const { openQuickCapture } = useQuickCapture();
  const { openAccountSheet } = useAccountSheet();
  const pathname = usePathname();
  const router = useRouter();
  const initials = getUserInitials(userName, userEmail);

  const navItems: RailCapsuleItem[] = NAV_ITEMS.map((item) => {
    const isActive = item.matchPaths.includes(pathname);
    const IconComp = item.icon;
    const isLogoItem = Boolean(item.useAppLogo);
    return {
      id: item.routeName,
      isActive,
      glassVariant: isLogoItem ? 'pureLogo' : 'section',
      backgroundColor: isLogoItem
        ? 'transparent'
        : isActive
          ? theme.accentPrimary
          : theme.pillBg,
      borderColor: undefined,
      borderWidth: 0,
      accessibilityRole: 'tab',
      accessibilityLabel: item.label,
      onPress: () => router.push(item.href),
      renderIcon: ({ hovered }) =>
        isLogoItem ? (
          <AppLogo
            size={isCompactRail ? 32 : 36}
            accessibilityLabel="Organiza · Ir al Dashboard"
          />
        ) : IconComp ? (
          <IconComp
            size={isCompactRail ? 18 : 20}
            color={
              isActive
                ? theme.accentPrimaryText
                : hovered
                  ? theme.textPrimary
                  : theme.textSecondary
            }
            strokeWidth={isActive ? 2.1 : iconMetrics.strokeWidth}
          />
        ) : null,
    };
  });

  const utilityItems: RailCapsuleItem[] = [
    {
      id: 'quick-capture',
      dividerBefore: true,
      glassVariant: 'glassAccent',
      backgroundColor: theme.accentVolt,
      accessibilityRole: 'button',
      accessibilityLabel: 'Captura rápida',
      onPress: () => openQuickCapture('task'),
      renderIcon: () => (
        <Plus
          size={isCompactRail ? 18 : 20}
          color={theme.accentVoltText}
          strokeWidth={2.25}
        />
      ),
    },
    {
      id: 'theme-toggle',
      glassVariant: 'section',
      backgroundColor: theme.pillBg,
      accessibilityRole: 'button',
      accessibilityLabel: isDark
        ? 'Cambiar a Titanium Light'
        : 'Cambiar a Titanium Dark',
      onPress: toggleTheme,
      renderIcon: ({ hovered }) =>
        isDark ? (
          <Sun
            size={isCompactRail ? 17 : 19}
            color={hovered ? theme.textPrimary : theme.textSecondary}
            strokeWidth={1.85}
          />
        ) : (
          <Moon
            size={isCompactRail ? 17 : 19}
            color={hovered ? theme.textPrimary : theme.textSecondary}
            strokeWidth={1.85}
          />
        ),
    },
    {
      id: 'account',
      glassVariant: hasSession ? 'glassPrimary' : 'section',
      backgroundColor: hasSession ? theme.accentPrimarySoft : theme.pillBg,
      accessibilityRole: 'button',
      accessibilityLabel: 'Cuenta y sincronización Cloud',
      onPress: openAccountSheet,
      renderIcon: ({ hovered }) =>
        hasSession ? (
          <Text
            style={[
              styles.railInitials,
              isCompactRail && { fontSize: 12 },
              { color: theme.accentPrimaryLink },
            ]}
          >
            {initials}
          </Text>
        ) : (
          <User
            size={isCompactRail ? 17 : 19}
            color={hovered ? theme.textPrimary : theme.textSecondary}
            strokeWidth={1.85}
          />
        ),
    },
  ];

  const unifiedRailItems: RailCapsuleItem[] = [...navItems, ...utilityItems];

  return (
    <View style={[styles.railColumn, { backgroundColor: theme.canvas }]}>
      {/* Cápsula vertical única Liquid Glass centrada en el costado izquierdo (secciones + divisor + utilidades) */}
      <LiquidGlassRailCapsule
        items={unifiedRailItems}
        compact={isCompactRail}
        shadowStyle={shadows.floatingDock}
      />
    </View>
  );
}

interface MobileUtilityOrbProps {
  isOpen: boolean;
  compact?: boolean;
  onPress: () => void;
}

function MobileUtilityOrb({
  isOpen,
  compact = false,
  onPress,
}: MobileUtilityOrbProps) {
  const { theme, isDark } = useTheme();
  const reducedMotion = useReducedMotion();
  const openProgress = useSharedValue(isOpen ? 1 : 0);
  const pressedScale = useSharedValue(0);

  useEffect(() => {
    openProgress.value = reducedMotion
      ? withTiming(isOpen ? 1 : 0, { duration: 120 })
      : withSpring(isOpen ? 1 : 0, glassMotion.bubbleSpring);
  }, [isOpen, openProgress, reducedMotion]);

  const orbMotionStyle = useAnimatedStyle(() => {
    const scale = 1 - pressedScale.value * 0.08;
    return {
      transform: [{ scale }],
    };
  });

  const iconRotateStyle = useAnimatedStyle(() => {
    return {
      transform: [{ rotate: `${openProgress.value * 45}deg` }],
    };
  });

  const orbBg = isOpen
    ? isDark
      ? 'rgba(250, 107, 107, 0.84)'
      : 'rgba(250, 107, 107, 0.88)'
    : isDark
      ? 'rgba(22, 25, 32, 0.68)'
      : 'rgba(255, 255, 255, 0.72)';

  const orbBorder = isOpen
    ? 'rgba(255, 255, 255, 0.56)'
    : isDark
      ? 'rgba(255, 255, 255, 0.20)'
      : 'rgba(255, 255, 255, 0.90)';

  const orbWebGlass = webGlassStyle(
    isOpen
      ? {
          backdropFilter: 'blur(22px) saturate(210%)',
          WebkitBackdropFilter: 'blur(22px) saturate(210%)',
          backgroundImage:
            'linear-gradient(155deg, rgba(255,255,255,0.44) 0%, rgba(255,255,255,0.10) 50%, rgba(255,255,255,0.02) 100%)',
          boxShadow:
            'inset 0 1.5px 1.5px rgba(255,255,255,0.62), 0 10px 24px rgba(250, 107, 107, 0.36)',
          cursor: 'pointer',
          userSelect: 'none',
        }
      : {
          backdropFilter: 'blur(26px) saturate(200%)',
          WebkitBackdropFilter: 'blur(26px) saturate(200%)',
          backgroundImage: isDark
            ? 'linear-gradient(160deg, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0.04) 55%, rgba(255,255,255,0.01) 100%)'
            : 'linear-gradient(160deg, rgba(255,255,255,0.92) 0%, rgba(255,255,255,0.52) 55%, rgba(255,255,255,0.30) 100%)',
          boxShadow: isDark
            ? 'inset 0 1.5px 1.5px rgba(255,255,255,0.24), inset 0 -1px 2px rgba(0,0,0,0.35), 0 12px 28px rgba(0,0,0,0.42)'
            : 'inset 0 1.5px 1.5px rgba(255,255,255,0.98), inset 0 -1px 2px rgba(15,17,21,0.06), 0 12px 28px rgba(15,17,21,0.12)',
          cursor: 'pointer',
          userSelect: 'none',
        }
  );

  return (
    <Animated.View style={orbMotionStyle}>
      <Pressable
        onPress={onPress}
        onPressIn={() => {
          pressedScale.value = withSpring(1, glassMotion.pressSpring);
        }}
        onPressOut={() => {
          pressedScale.value = withSpring(0, glassMotion.pressSpring);
        }}
        accessibilityRole="button"
        accessibilityLabel={
          isOpen ? 'Cerrar utilidades rápidas' : 'Abrir utilidades rápidas'
        }
        accessibilityState={{ expanded: isOpen }}
        style={[
          styles.mobileUtilityOrb,
          compact && styles.mobileUtilityOrbCompact,
          shadows.floatingDock,
          {
            backgroundColor: orbBg,
            borderColor: orbBorder,
          },
          orbWebGlass,
        ]}
      >
        <View
          pointerEvents="none"
          style={[
            styles.mobileOrbSpecularArc,
            {
              backgroundColor: isOpen
                ? 'rgba(255,255,255,0.62)'
                : isDark
                  ? 'rgba(255,255,255,0.28)'
                  : 'rgba(255,255,255,0.96)',
            },
          ]}
        />
        <Animated.View style={iconRotateStyle}>
          <Plus
            size={22}
            color={isOpen ? theme.accentPrimaryText : theme.textPrimary}
            strokeWidth={2.2}
          />
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

interface MobileUtilityPopoverProps {
  isOpen: boolean;
  onClose: () => void;
  dockBottom: number;
  userName?: string | null;
  userEmail?: string | null;
  hasSession: boolean;
}

function MobileUtilityPopover({
  isOpen,
  onClose,
  dockBottom,
  userName,
  userEmail,
  hasSession,
}: MobileUtilityPopoverProps) {
  const { theme, isDark, toggleTheme } = useTheme();
  const { openQuickCapture } = useQuickCapture();
  const { openAccountSheet } = useAccountSheet();
  const reducedMotion = useReducedMotion();
  const progress = useSharedValue(isOpen ? 1 : 0);

  const initials = getUserInitials(userName, userEmail);
  const firstName = userName?.trim().split(/\s+/)[0] || null;

  useEffect(() => {
    progress.value = reducedMotion
      ? withTiming(isOpen ? 1 : 0, { duration: 140 })
      : isOpen
        ? withSpring(1, glassMotion.bubbleSpring)
        : withTiming(0, { duration: glassMotion.fadeMs });
  }, [isOpen, progress, reducedMotion]);

  useEffect(() => {
    if (Platform.OS !== 'web' || !isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const scrimAnimatedStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
  }));

  const menuAnimatedStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [
      { translateY: (1 - progress.value) * 14 },
      { scale: 0.92 + progress.value * 0.08 },
    ],
  }));

  const popoverWebGlass = webGlassStyle({
    backdropFilter: 'blur(28px) saturate(210%)',
    WebkitBackdropFilter: 'blur(28px) saturate(210%)',
    backgroundImage: isDark
      ? 'linear-gradient(170deg, rgba(255,255,255,0.12) 0%, rgba(255,255,255,0.03) 50%, rgba(255,255,255,0.01) 100%)'
      : 'linear-gradient(170deg, rgba(255,255,255,0.90) 0%, rgba(255,255,255,0.60) 54%, rgba(255,255,255,0.42) 100%)',
    boxShadow: isDark
      ? 'inset 0 1.5px 1.5px rgba(255,255,255,0.22), inset 0 -1px 2px rgba(0,0,0,0.38), 0 18px 42px rgba(0,0,0,0.50)'
      : 'inset 0 1.5px 1.5px rgba(255,255,255,0.98), inset 0 -1px 2px rgba(15,17,21,0.06), 0 18px 42px rgba(15,17,21,0.14)',
  });

  const clearMiniOrbWeb = webGlassStyle({
    backdropFilter: 'blur(14px) saturate(190%)',
    WebkitBackdropFilter: 'blur(14px) saturate(190%)',
    backgroundImage: isDark
      ? 'linear-gradient(160deg, rgba(255,255,255,0.18) 0%, rgba(255,255,255,0.04) 55%, transparent 100%)'
      : 'linear-gradient(160deg, rgba(255,255,255,0.94) 0%, rgba(255,255,255,0.50) 55%, rgba(255,255,255,0.28) 100%)',
  });

  const accentMiniOrbWeb = webGlassStyle(
    isDark
      ? {
          backdropFilter: 'blur(16px) saturate(200%)',
          WebkitBackdropFilter: 'blur(16px) saturate(200%)',
          backgroundImage:
            'linear-gradient(155deg, rgba(255,255,255,0.96) 0%, rgba(235,239,245,0.80) 58%, rgba(220,226,236,0.72) 100%)',
        }
      : {
          backdropFilter: 'blur(16px) saturate(200%)',
          WebkitBackdropFilter: 'blur(16px) saturate(200%)',
          backgroundImage:
            'linear-gradient(155deg, rgba(255,255,255,0.30) 0%, rgba(255,255,255,0.06) 48%, rgba(0,0,0,0.12) 100%)',
        }
  );

  const primaryMiniOrbWeb = webGlassStyle({
    backdropFilter: 'blur(16px) saturate(200%)',
    WebkitBackdropFilter: 'blur(16px) saturate(200%)',
    backgroundImage: isDark
      ? 'linear-gradient(155deg, rgba(255,255,255,0.24) 0%, rgba(250,107,107,0.14) 55%, rgba(250,107,107,0.06) 100%)'
      : 'linear-gradient(155deg, rgba(255,255,255,0.86) 0%, rgba(250,107,107,0.16) 58%, rgba(250,107,107,0.08) 100%)',
  });

  return (
    <>
      {/* Fondo invisible para cerrar el menú al tocar fuera del dock */}
      <Animated.View
        pointerEvents={isOpen ? 'auto' : 'none'}
        style={[
          styles.mobilePopoverScrim,
          {
            bottom: dockBottom + 70,
            backgroundColor: isDark
              ? 'rgba(0, 0, 0, 0.22)'
              : 'rgba(15, 17, 21, 0.08)',
          },
          scrimAnimatedStyle,
        ]}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel="Cerrar menú de utilidades"
        />
      </Animated.View>

      {/* Mini-cápsula Liquid Glass desplegable alineada sobre el orbe */}
      <View
        pointerEvents="box-none"
        accessibilityElementsHidden={!isOpen}
        importantForAccessibility={isOpen ? 'yes' : 'no-hide-descendants'}
        style={[
          styles.mobilePopoverAnchor,
          { bottom: dockBottom + 74 },
        ]}
      >
        <View pointerEvents="box-none" style={styles.mobilePopoverBounds}>
          <Animated.View
            pointerEvents={isOpen ? 'auto' : 'none'}
            style={[
              styles.mobilePopoverCard,
              shadows.floatingDock,
              {
                backgroundColor: isDark
                  ? 'rgba(20, 23, 30, 0.78)'
                  : 'rgba(255, 255, 255, 0.76)',
                borderColor: isDark
                  ? 'rgba(255, 255, 255, 0.18)'
                  : 'rgba(255, 255, 255, 0.90)',
              },
              popoverWebGlass,
              menuAnimatedStyle,
            ]}
          >
            {/* 1. Cuenta */}
            <Pressable
              onPress={() => {
                onClose();
                openAccountSheet();
              }}
              accessibilityRole="button"
              accessibilityLabel="Cuenta y sincronización Cloud"
              style={({ pressed }) => [
                styles.mobilePopoverRow,
                pressed && {
                  backgroundColor: theme.hoverBg,
                  transform: [{ scale: 0.98 }],
                },
                webGlassStyle({ cursor: 'pointer', userSelect: 'none' }),
              ]}
            >
              <View style={styles.mobilePopoverLabelCol}>
                <Text
                  style={[
                    styles.mobilePopoverTitle,
                    { color: theme.textPrimary },
                  ]}
                  numberOfLines={1}
                >
                  {hasSession ? firstName || 'Mi cuenta' : 'Iniciar sesión'}
                </Text>
                <Text
                  style={[
                    styles.mobilePopoverSub,
                    { color: theme.textSecondary },
                  ]}
                  numberOfLines={1}
                >
                  {hasSession ? 'Cuenta y nube' : 'Sincronizar datos'}
                </Text>
              </View>

              <View
                style={[
                  styles.mobilePopoverMiniOrb,
                  hasSession
                    ? {
                        backgroundColor: isDark
                          ? 'rgba(250, 107, 107, 0.22)'
                          : 'rgba(250, 107, 107, 0.15)',
                        borderColor: isDark
                          ? 'rgba(250, 107, 107, 0.48)'
                          : 'rgba(250, 107, 107, 0.36)',
                      }
                    : {
                        backgroundColor: isDark
                          ? 'rgba(255, 255, 255, 0.10)'
                          : 'rgba(255, 255, 255, 0.68)',
                        borderColor: isDark
                          ? 'rgba(255, 255, 255, 0.18)'
                          : 'rgba(255, 255, 255, 0.90)',
                      },
                  hasSession ? primaryMiniOrbWeb : clearMiniOrbWeb,
                ]}
              >
                {hasSession ? (
                  <Text
                    style={[
                      styles.mobilePopoverInitials,
                      { color: theme.accentPrimaryLink },
                    ]}
                  >
                    {initials}
                  </Text>
                ) : (
                  <User size={17} color={theme.textPrimary} strokeWidth={1.9} />
                )}
              </View>
            </Pressable>

            <View
              style={[
                styles.mobilePopoverDivider,
                {
                  backgroundColor: isDark
                    ? 'rgba(255, 255, 255, 0.10)'
                    : 'rgba(15, 17, 21, 0.08)',
                },
              ]}
            />

            {/* 2. Tema */}
            <Pressable
              onPress={toggleTheme}
              accessibilityRole="button"
              accessibilityLabel={
                isDark
                  ? 'Cambiar a Titanium Light'
                  : 'Cambiar a Titanium Dark'
              }
              style={({ pressed }) => [
                styles.mobilePopoverRow,
                pressed && {
                  backgroundColor: theme.hoverBg,
                  transform: [{ scale: 0.98 }],
                },
                webGlassStyle({ cursor: 'pointer', userSelect: 'none' }),
              ]}
            >
              <View style={styles.mobilePopoverLabelCol}>
                <Text
                  style={[
                    styles.mobilePopoverTitle,
                    { color: theme.textPrimary },
                  ]}
                  numberOfLines={1}
                >
                  {isDark ? 'Modo claro' : 'Modo oscuro'}
                </Text>
                <Text
                  style={[
                    styles.mobilePopoverSub,
                    { color: theme.textSecondary },
                  ]}
                  numberOfLines={1}
                >
                  {isDark ? 'Titanium Light' : 'Titanium Dark'}
                </Text>
              </View>

              <View
                style={[
                  styles.mobilePopoverMiniOrb,
                  {
                    backgroundColor: isDark
                      ? 'rgba(255, 255, 255, 0.10)'
                      : 'rgba(255, 255, 255, 0.68)',
                    borderColor: isDark
                      ? 'rgba(255, 255, 255, 0.18)'
                      : 'rgba(255, 255, 255, 0.90)',
                  },
                  clearMiniOrbWeb,
                ]}
              >
                {isDark ? (
                  <Sun size={17} color={theme.textPrimary} strokeWidth={1.9} />
                ) : (
                  <Moon size={17} color={theme.textPrimary} strokeWidth={1.9} />
                )}
              </View>
            </Pressable>

            <View
              style={[
                styles.mobilePopoverDivider,
                {
                  backgroundColor: isDark
                    ? 'rgba(255, 255, 255, 0.10)'
                    : 'rgba(15, 17, 21, 0.08)',
                },
              ]}
            />

            {/* 3. Captura rápida (más cerca del pulgar) */}
            <Pressable
              onPress={() => {
                onClose();
                openQuickCapture('task');
              }}
              accessibilityRole="button"
              accessibilityLabel="Captura rápida"
              style={({ pressed }) => [
                styles.mobilePopoverRow,
                pressed && {
                  backgroundColor: theme.hoverBg,
                  transform: [{ scale: 0.98 }],
                },
                webGlassStyle({ cursor: 'pointer', userSelect: 'none' }),
              ]}
            >
              <View style={styles.mobilePopoverLabelCol}>
                <Text
                  style={[
                    styles.mobilePopoverTitle,
                    { color: theme.textPrimary },
                  ]}
                  numberOfLines={1}
                >
                  Captura rápida
                </Text>
                <Text
                  style={[
                    styles.mobilePopoverSub,
                    { color: theme.textSecondary },
                  ]}
                  numberOfLines={1}
                >
                  Tarea, evento o nota
                </Text>
              </View>

              <View
                style={[
                  styles.mobilePopoverMiniOrb,
                  {
                    backgroundColor: isDark
                      ? 'rgba(245, 247, 250, 0.86)'
                      : 'rgba(17, 19, 24, 0.84)',
                    borderColor: isDark
                      ? 'rgba(255, 255, 255, 0.72)'
                      : 'rgba(255, 255, 255, 0.30)',
                  },
                  accentMiniOrbWeb,
                ]}
              >
                <Plus
                  size={18}
                  color={theme.accentVoltText}
                  strokeWidth={2.3}
                />
              </View>
            </Pressable>
          </Animated.View>
        </View>
      </View>
    </>
  );
}

interface FloatingLiquidGlassDockProps extends BottomTabBarProps {
  isUtilityMenuOpen: boolean;
  onToggleUtilityMenu: () => void;
  onCloseUtilityMenu: () => void;
}

function FloatingLiquidGlassDock({
  state,
  navigation,
  isUtilityMenuOpen,
  onToggleUtilityMenu,
  onCloseUtilityMenu,
}: FloatingLiquidGlassDockProps) {
  const { theme, isDark } = useTheme();
  const { width } = useWindowDimensions();
  const isCompactPhone = width < 390;
  const insets = useSafeAreaInsets();
  const dockBottom = Math.max(insets.bottom, Platform.OS === 'ios' ? 16 : 12);

  return (
    <View
      style={[
        styles.dockWrapper,
        { bottom: dockBottom },
      ]}
      pointerEvents="box-none"
    >
      <View style={styles.dockRow} pointerEvents="box-none">
        <LiquidGlassCard
          variant="floating"
          intensity={82}
          noPadding
          style={styles.dockCard}
          contentStyle={[
            styles.dockContent,
            isCompactPhone && styles.dockContentCompact,
          ]}
        >
          {NAV_ITEMS.map((item) => {
            const routeIndex = state.routes.findIndex((r) => r.name === item.routeName);
            const isFocused = state.index === routeIndex;
            const isCenterDashboard = Boolean(item.useAppLogo);
            const IconComponent = item.icon;

            const handlePress = () => {
              if (isUtilityMenuOpen) {
                onCloseUtilityMenu();
              }
              const route = state.routes[routeIndex];
              if (!route) return;
              const event = navigation.emit({
                type: 'tabPress',
                target: route.key,
                canPreventDefault: true,
              });
              if (!isFocused && !event.defaultPrevented) {
                navigation.navigate(route.name);
              }
            };

            const sectionGlassBg = isFocused
              ? isDark
                ? 'rgba(250, 107, 107, 0.78)'
                : 'rgba(250, 107, 107, 0.84)'
              : isDark
                ? 'rgba(255, 255, 255, 0.10)'
                : 'rgba(255, 255, 255, 0.64)';

            const sectionGlassBorder = isFocused
              ? 'rgba(255, 255, 255, 0.56)'
              : isDark
                ? 'rgba(255, 255, 255, 0.18)'
                : 'rgba(255, 255, 255, 0.88)';

            const sectionWebGlass = !isCenterDashboard
              ? webGlassStyle(
                  isFocused
                    ? {
                        backdropFilter: 'blur(16px) saturate(210%)',
                        WebkitBackdropFilter: 'blur(16px) saturate(210%)',
                        backgroundImage:
                          'linear-gradient(155deg, rgba(255,255,255,0.46) 0%, rgba(255,255,255,0.10) 50%, rgba(255,255,255,0.02) 100%)',
                        boxShadow:
                          'inset 0 1px 1.5px rgba(255,255,255,0.62), 0 6px 16px rgba(250, 107, 107, 0.32)',
                      }
                    : {
                        backdropFilter: 'blur(14px) saturate(185%)',
                        WebkitBackdropFilter: 'blur(14px) saturate(185%)',
                        backgroundImage: isDark
                          ? 'linear-gradient(160deg, rgba(255,255,255,0.18) 0%, rgba(255,255,255,0.04) 55%, transparent 100%)'
                          : 'linear-gradient(160deg, rgba(255,255,255,0.92) 0%, rgba(255,255,255,0.48) 55%, rgba(255,255,255,0.28) 100%)',
                        boxShadow: isDark
                          ? 'inset 0 1px 1px rgba(255,255,255,0.22), 0 3px 10px rgba(0,0,0,0.26)'
                          : 'inset 0 1px 1px rgba(255,255,255,0.95), 0 3px 10px rgba(15,17,21,0.07)',
                      }
                )
              : undefined;

            return (
              <Pressable
                key={item.routeName}
                onPress={handlePress}
                style={({ pressed }) => [
                  styles.tabButton,
                  pressed && { transform: [{ scale: 0.94 }] },
                ]}
                accessibilityRole="tab"
                accessibilityLabel={item.label}
                accessibilityState={{ selected: isFocused }}
              >
                {isCenterDashboard ? (
                  /* Logo PNG puro sin borde ni fondo */
                  <View
                    style={[
                      styles.pureLogoSlot,
                      isCompactPhone && styles.pureLogoSlotCompact,
                    ]}
                  >
                    <AppLogo
                      size={isCompactPhone ? 28 : 30}
                      accessibilityLabel="Organiza · Ir al Dashboard"
                    />
                  </View>
                ) : (
                  <View
                    style={[
                      styles.iconSquircle,
                      isCompactPhone && styles.iconSquircleCompact,
                      {
                        backgroundColor: sectionGlassBg,
                        borderColor: sectionGlassBorder,
                      },
                      sectionWebGlass,
                    ]}
                  >
                    <View
                      pointerEvents="none"
                      style={[
                        styles.dockSpecularArc,
                        {
                          backgroundColor: isFocused
                            ? 'rgba(255,255,255,0.60)'
                            : isDark
                              ? 'rgba(255,255,255,0.24)'
                              : 'rgba(255,255,255,0.95)',
                        },
                      ]}
                    />
                    {IconComponent ? (
                      <IconComponent
                        size={isCompactPhone ? 17 : 18}
                        color={
                          isFocused
                            ? theme.accentPrimaryText
                            : theme.textSecondary
                        }
                        strokeWidth={iconMetrics.strokeWidth}
                      />
                    ) : null}
                  </View>
                )}
                <Text
                  style={[
                    styles.tabLabel,
                    isCompactPhone && styles.tabLabelCompact,
                    { color: isFocused ? theme.textPrimary : theme.textSecondary },
                    (isFocused || isCenterDashboard) && { fontWeight: '700' },
                  ]}
                  numberOfLines={1}
                >
                  {item.shortLabel}
                </Text>
              </Pressable>
            );
          })}
        </LiquidGlassCard>

        {/* Orbe Liquid Glass desacoplado al costado derecho del dock para +, Tema y Cuenta */}
        <MobileUtilityOrb
          isOpen={isUtilityMenuOpen}
          compact={isCompactPhone}
          onPress={onToggleUtilityMenu}
        />
      </View>
    </View>
  );
}

function TabsShellContent() {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 860;
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const { theme } = useTheme();
  const { isOpen, initialMode, closeQuickCapture } = useQuickCapture();
  const { data: session } = authClient.useSession();
  const activeUserId = resolveActiveUserId(session?.user?.id);
  const [utilityMenuOpen, setUtilityMenuOpen] = useState(false);

  const dockBottom = Math.max(insets.bottom, Platform.OS === 'ios' ? 16 : 12);

  useEffect(() => {
    setUtilityMenuOpen(false);
  }, [pathname, isDesktop]);

  const handleToggleUtilityMenu = useCallback(() => {
    setUtilityMenuOpen((prev) => !prev);
  }, []);

  const handleCloseUtilityMenu = useCallback(() => {
    setUtilityMenuOpen(false);
  }, []);

  return (
    <View
      style={[
        styles.shellContainer,
        {
          backgroundColor: theme.canvas,
          flexDirection: isDesktop ? 'row' : 'column',
        },
      ]}
    >
      {isDesktop ? (
        <DesktopIconRail
          userName={session?.user?.name}
          userEmail={session?.user?.email}
          hasSession={Boolean(session?.user)}
        />
      ) : null}

      <View style={styles.mainStage}>
        <Tabs
          screenOptions={{
            headerShown: false,
            sceneStyle: { backgroundColor: theme.canvas },
          }}
          tabBar={(props) =>
            isDesktop ? null : (
              <FloatingLiquidGlassDock
                {...props}
                isUtilityMenuOpen={utilityMenuOpen}
                onToggleUtilityMenu={handleToggleUtilityMenu}
                onCloseUtilityMenu={handleCloseUtilityMenu}
              />
            )
          }
        >
          <Tabs.Screen name="index" options={{ title: 'Dashboard' }} />
          <Tabs.Screen name="calendar" options={{ title: 'Calendario' }} />
          <Tabs.Screen name="reminders" options={{ title: 'Recordatorios' }} />
          <Tabs.Screen name="habits" options={{ title: 'Hábitos' }} />
          <Tabs.Screen name="notes" options={{ title: 'Notas' }} />
        </Tabs>
      </View>

      {!isDesktop ? (
        <MobileUtilityPopover
          isOpen={utilityMenuOpen}
          onClose={handleCloseUtilityMenu}
          dockBottom={dockBottom}
          userName={session?.user?.name}
          userEmail={session?.user?.email}
          hasSession={Boolean(session?.user)}
        />
      ) : null}

      <QuickCaptureSheet
        visible={isOpen}
        onClose={closeQuickCapture}
        userId={activeUserId}
        initialMode={initialMode}
      />
      <BadgeCelebrationHost />
    </View>
  );
}

export default function TabsLayout() {
  return (
    <AccountSheetProvider>
      <QuickCaptureProvider>
        <TabsShellContent />
      </QuickCaptureProvider>
    </AccountSheetProvider>
  );
}

const styles = StyleSheet.create({
  shellContainer: {
    flex: 1,
  },
  mainStage: {
    flex: 1,
  },
  railColumn: {
    width: 84,
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  railInitials: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  dockWrapper: {
    position: 'absolute',
    left: spacing.sm,
    right: spacing.sm,
    bottom: Platform.OS === 'ios' ? 24 : 14,
    alignItems: 'center',
  },
  dockRow: {
    width: '100%',
    maxWidth: 500,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dockCard: {
    flex: 1,
    minWidth: 0,
    borderRadius: radii.xl,
  },
  dockContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.sm,
    paddingVertical: 8,
    gap: 2,
  },
  dockContentCompact: {
    paddingHorizontal: 6,
    paddingVertical: 7,
    gap: 1,
  },
  tabButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  iconSquircle: {
    width: 38,
    height: 32,
    borderRadius: 12,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  iconSquircleCompact: {
    width: 34,
    height: 30,
    borderRadius: 11,
  },
  dockSpecularArc: {
    position: 'absolute',
    top: 1,
    left: 8,
    right: 8,
    height: 1.25,
    borderRadius: 999,
    opacity: 0.8,
  },
  pureLogoSlot: {
    width: 38,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
    borderWidth: 0,
    overflow: 'visible',
  },
  pureLogoSlotCompact: {
    width: 34,
    height: 30,
  },
  tabLabel: {
    fontSize: 10,
    fontWeight: '500',
    letterSpacing: -0.1,
  },
  tabLabelCompact: {
    fontSize: 9.5,
  },
  mobileUtilityOrb: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  mobileUtilityOrbCompact: {
    width: 52,
    height: 52,
    borderRadius: 26,
  },
  mobileOrbSpecularArc: {
    position: 'absolute',
    top: 2,
    left: 14,
    right: 14,
    height: 1.5,
    borderRadius: 999,
    opacity: 0.85,
  },
  mobilePopoverScrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 40,
  },
  mobilePopoverAnchor: {
    position: 'absolute',
    left: spacing.sm,
    right: spacing.sm,
    alignItems: 'center',
    zIndex: 50,
  },
  mobilePopoverBounds: {
    width: '100%',
    maxWidth: 500,
    alignItems: 'flex-end',
  },
  mobilePopoverCard: {
    minWidth: 214,
    maxWidth: 248,
    borderRadius: 24,
    borderCurve: 'continuous',
    borderWidth: 1,
    padding: 8,
    gap: 2,
    overflow: 'hidden',
  },
  mobilePopoverRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 8,
    paddingLeft: 12,
    paddingRight: 8,
    borderRadius: 16,
  },
  mobilePopoverLabelCol: {
    flex: 1,
    gap: 1,
  },
  mobilePopoverTitle: {
    fontSize: 13.5,
    ...typography.bodySemiBold,
  },
  mobilePopoverSub: {
    fontSize: 11,
    ...typography.caption,
  },
  mobilePopoverDivider: {
    height: 1,
    marginHorizontal: 10,
  },
  mobilePopoverMiniOrb: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  mobilePopoverInitials: {
    fontSize: 12.5,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
});
