import React, { useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ViewStyle,
} from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import {
  Bell,
  Calendar,
  CheckSquare,
  FileText,
  Home,
  Moon,
  Sun,
  User,
  type AppIcon,
} from '../icons';
import { AppLogo } from '../brand/AppLogo';
import { useAccountSheet } from '../auth/AccountSheet';
import { getUserInitials } from '../../services/authClient';
import { useTheme } from '../../theme/ThemeContext';
import { fontFamilies, iconMetrics, radii } from '../../theme/tokens';

interface TopNavItem {
  routeName: string;
  href:
    | '/(tabs)'
    | '/(tabs)/calendar'
    | '/(tabs)/reminders'
    | '/(tabs)/habits'
    | '/(tabs)/notes';
  matchPaths: string[];
  label: string;
  icon: AppIcon;
}

const TOP_NAV_ITEMS: readonly TopNavItem[] = [
  {
    routeName: 'index',
    href: '/(tabs)',
    matchPaths: ['/', '/index'],
    label: 'Inicio',
    icon: Home,
  },
  {
    routeName: 'calendar',
    href: '/(tabs)/calendar',
    matchPaths: ['/calendar'],
    label: 'Calendario',
    icon: Calendar,
  },
  {
    routeName: 'reminders',
    href: '/(tabs)/reminders',
    matchPaths: ['/reminders'],
    label: 'Recordatorios',
    icon: Bell,
  },
  {
    routeName: 'habits',
    href: '/(tabs)/habits',
    matchPaths: ['/habits'],
    label: 'Hábitos',
    icon: CheckSquare,
  },
  {
    routeName: 'notes',
    href: '/(tabs)/notes',
    matchPaths: ['/notes'],
    label: 'Notas',
    icon: FileText,
  },
];

function webOnly(style: Record<string, unknown>): ViewStyle | undefined {
  return Platform.OS === 'web' ? (style as unknown as ViewStyle) : undefined;
}

export interface WebTopNavbarProps {
  userName?: string | null;
  userEmail?: string | null;
  hasSession: boolean;
}

/**
 * Barra superior de navegación para Web escritorio (estilo NutriApp, sin botón de ojo):
 * - Izquierda: Logo + marca "Organiza"
 * - Centro: Navegación horizontal con cápsula activa pill (Inicio · Calendario · Recordatorios · Hábitos · Notas)
 * - Derecha: Botón circular de tema (Sol/Luna) + avatar circular de cuenta (iniciales / perfil)
 */
export const WebTopNavbar: React.FC<WebTopNavbarProps> = ({
  userName,
  userEmail,
  hasSession,
}) => {
  const { theme, isDark, toggleTheme } = useTheme();
  const { openAccountSheet } = useAccountSheet();
  const { width } = useWindowDimensions();
  const pathname = usePathname();
  const router = useRouter();
  const initials = getUserInitials(userName, userEmail);
  const isCompactDesktop = width < 1040;

  const [hoveredNav, setHoveredNav] = useState<string | null>(null);
  const [hoveredUtil, setHoveredUtil] = useState<'theme' | 'account' | null>(null);

  const navBg = isDark
    ? 'rgba(13, 15, 20, 0.88)'
    : 'rgba(250, 251, 253, 0.88)';
  const activePillBg = isDark
    ? 'rgba(255, 255, 255, 0.11)'
    : 'rgba(15, 17, 21, 0.075)';
  const activePillBorder = isDark
    ? 'rgba(255, 255, 255, 0.18)'
    : 'rgba(15, 17, 21, 0.12)';
  const hoverPillBg = isDark
    ? 'rgba(255, 255, 255, 0.06)'
    : 'rgba(15, 17, 21, 0.04)';
  const utilBtnBg = isDark
    ? 'rgba(255, 255, 255, 0.08)'
    : 'rgba(15, 17, 21, 0.05)';
  const utilBtnHoverBg = isDark
    ? 'rgba(255, 255, 255, 0.14)'
    : 'rgba(15, 17, 21, 0.09)';
  const utilBtnBorder = isDark
    ? 'rgba(255, 255, 255, 0.14)'
    : 'rgba(15, 17, 21, 0.10)';

  return (
    <View
      style={[
        styles.barOuter,
        {
          backgroundColor: navBg,
          borderBottomColor: theme.divider,
        },
        webOnly({
          backdropFilter: 'blur(18px) saturate(180%)',
          WebkitBackdropFilter: 'blur(18px) saturate(180%)',
          position: 'relative',
          zIndex: 40,
        }),
      ]}
    >
      <View
        style={[
          styles.barInner,
          isCompactDesktop && styles.barInnerCompact,
        ]}
      >
        {/* Izquierda: Logo + Nombre */}
        <Pressable
          onPress={() => router.push('/(tabs)')}
          style={({ pressed }) => [
            styles.brandBtn,
            pressed && { opacity: 0.84 },
            webOnly({ cursor: 'pointer', userSelect: 'none' }),
          ]}
          accessibilityRole="button"
          accessibilityLabel="Organiza · Ir a Inicio"
        >
          <AppLogo size={32} accessibilityLabel="Organiza" />
          <Text
            style={[styles.brandName, { color: theme.textPrimary }]}
            numberOfLines={1}
          >
            Organiza
          </Text>
        </Pressable>

        {/* Centro: Tabs horizontales */}
        <View
          style={[
            styles.navLinksRow,
            isCompactDesktop && styles.navLinksRowCompact,
          ]}
          accessibilityRole="tablist"
        >
          {TOP_NAV_ITEMS.map((item) => {
            const isActive = item.matchPaths.includes(pathname);
            const isHovered = hoveredNav === item.routeName;
            const IconComp = item.icon;

            return (
              <Pressable
                key={item.routeName}
                onPress={() => {
                  if (!isActive) {
                    router.push(item.href);
                  }
                }}
                onHoverIn={() => setHoveredNav(item.routeName)}
                onHoverOut={() =>
                  setHoveredNav((prev) => (prev === item.routeName ? null : prev))
                }
                accessibilityRole="tab"
                accessibilityLabel={item.label}
                accessibilityState={{ selected: isActive }}
                style={({ pressed }) => [
                  styles.navItem,
                  isCompactDesktop && styles.navItemCompact,
                  {
                    backgroundColor: isActive
                      ? activePillBg
                      : isHovered
                        ? hoverPillBg
                        : 'transparent',
                    borderColor: isActive ? activePillBorder : 'transparent',
                  },
                  pressed && { transform: [{ scale: 0.97 }] },
                  webOnly({
                    cursor: 'pointer',
                    userSelect: 'none',
                    transition:
                      'background-color 140ms ease, border-color 140ms ease, color 140ms ease',
                  }),
                ]}
              >
                <IconComp
                  size={16}
                  color={
                    isActive || isHovered
                      ? theme.textPrimary
                      : theme.textSecondary
                  }
                  strokeWidth={isActive ? 2.1 : iconMetrics.strokeWidth}
                />
                <Text
                  style={[
                    styles.navLabel,
                    {
                      color:
                        isActive || isHovered
                          ? theme.textPrimary
                          : theme.textSecondary,
                      fontFamily: isActive
                        ? fontFamilies.bodySemiBold
                        : fontFamilies.bodyMedium,
                    },
                  ]}
                  numberOfLines={1}
                >
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Derecha: Tema + Perfil/Iniciales (sin botón de ojo) */}
        <View style={styles.utilsRow}>
          <Pressable
            onPress={toggleTheme}
            onHoverIn={() => setHoveredUtil('theme')}
            onHoverOut={() =>
              setHoveredUtil((prev) => (prev === 'theme' ? null : prev))
            }
            accessibilityRole="button"
            accessibilityLabel={
              isDark
                ? 'Cambiar a modo claro'
                : 'Cambiar a modo oscuro'
            }
            style={({ pressed }) => [
              styles.utilCircle,
              {
                backgroundColor:
                  hoveredUtil === 'theme' ? utilBtnHoverBg : utilBtnBg,
                borderColor: utilBtnBorder,
              },
              pressed && { transform: [{ scale: 0.94 }] },
              webOnly({
                cursor: 'pointer',
                userSelect: 'none',
                transition: 'background-color 140ms ease, border-color 140ms ease',
              }),
            ]}
          >
            {isDark ? (
              <Sun
                size={17}
                color={
                  hoveredUtil === 'theme'
                    ? theme.textPrimary
                    : theme.textSecondary
                }
                strokeWidth={1.85}
              />
            ) : (
              <Moon
                size={17}
                color={
                  hoveredUtil === 'theme'
                    ? theme.textPrimary
                    : theme.textSecondary
                }
                strokeWidth={1.85}
              />
            )}
          </Pressable>

          <Pressable
            onPress={openAccountSheet}
            onHoverIn={() => setHoveredUtil('account')}
            onHoverOut={() =>
              setHoveredUtil((prev) => (prev === 'account' ? null : prev))
            }
            accessibilityRole="button"
            accessibilityLabel="Cuenta y sincronización Cloud"
            style={({ pressed }) => [
              styles.utilCircle,
              {
                backgroundColor:
                  hoveredUtil === 'account' ? utilBtnHoverBg : utilBtnBg,
                borderColor: hasSession
                  ? isDark
                    ? 'rgba(255, 255, 255, 0.22)'
                    : 'rgba(15, 17, 21, 0.18)'
                  : utilBtnBorder,
              },
              pressed && { transform: [{ scale: 0.94 }] },
              webOnly({
                cursor: 'pointer',
                userSelect: 'none',
                transition: 'background-color 140ms ease, border-color 140ms ease',
              }),
            ]}
          >
            {hasSession ? (
              <Text
                style={[styles.initialsText, { color: theme.textPrimary }]}
                numberOfLines={1}
              >
                {initials}
              </Text>
            ) : (
              <User
                size={17}
                color={
                  hoveredUtil === 'account'
                    ? theme.textPrimary
                    : theme.textSecondary
                }
                strokeWidth={1.85}
              />
            )}
          </Pressable>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  barOuter: {
    width: '100%',
    height: 60,
    borderBottomWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  barInner: {
    width: '100%',
    maxWidth: 1320,
    height: '100%',
    paddingHorizontal: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
  },
  barInnerCompact: {
    paddingHorizontal: 16,
    gap: 10,
  },
  brandBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flexShrink: 0,
  },
  brandName: {
    fontSize: 17,
    fontFamily: fontFamilies.bodyBold,
    fontWeight: '700',
    letterSpacing: -0.35,
  },
  navLinksRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    flexShrink: 1,
    minWidth: 0,
  },
  navLinksRowCompact: {
    gap: 2,
  },
  navItem: {
    height: 38,
    paddingHorizontal: 15,
    borderRadius: radii.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    flexShrink: 0,
  },
  navItemCompact: {
    paddingHorizontal: 11,
    gap: 6,
  },
  navLabel: {
    fontSize: 13.5,
    letterSpacing: -0.1,
  },
  utilsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  utilCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  initialsText: {
    fontSize: 12.5,
    fontFamily: fontFamilies.bodyBold,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
});

export default WebTopNavbar;
