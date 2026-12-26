import React from 'react';
import {
  Image,
  Platform,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import type { NotePageRecord } from '@organiza/shared/schema';
import { useTheme } from '../../theme/ThemeContext';
import {
  resolveCoverPreset,
  resolveEffectivePageIconStyle,
  type NotePageCover,
  type NotePageIconStyle,
} from './noteDocument';
import { resolveNoteIcon } from './noteIcons';

export interface NotePageIconProps {
  page?: Pick<NotePageRecord, 'icon' | 'blocksJson'> | null;
  iconStyle?: NotePageIconStyle | null;
  size?: number;
  defaultColor?: string;
  rounded?: number;
}

export const NotePageIcon: React.FC<NotePageIconProps> = ({
  page,
  iconStyle,
  size = 16,
  defaultColor,
  rounded = 5,
}) => {
  const { theme } = useTheme();
  const resolved = iconStyle ?? resolveEffectivePageIconStyle(page);
  const tint = resolved.color || defaultColor || theme.textSecondary;

  if (resolved.kind === 'image' && resolved.value) {
    return (
      <Image
        source={{ uri: resolved.value }}
        style={{
          width: size,
          height: size,
          borderRadius: rounded,
          backgroundColor: theme.pillBg,
        }}
        resizeMode="cover"
      />
    );
  }

  if (resolved.kind === 'emoji' && resolved.value) {
    return (
      <Text
        style={{
          fontSize: Math.max(12, Math.round(size * 0.92)),
          lineHeight: Math.max(15, Math.round(size * 1.1)),
          textAlign: 'center',
        }}
        numberOfLines={1}
      >
        {resolved.value}
      </Text>
    );
  }

  const IconComp = resolveNoteIcon(resolved.value);
  return <IconComp size={size} color={tint} />;
};

export interface NoteCoverSurfaceProps {
  cover?: NotePageCover | null;
  fallbackImageUrl?: string | null;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}

export const NoteCoverSurface: React.FC<NoteCoverSurfaceProps> = ({
  cover,
  fallbackImageUrl,
  style,
  children,
}) => {
  const { theme, isDark } = useTheme();

  if (cover?.type === 'image' && cover.value) {
    const posY = typeof cover.positionY === 'number' ? cover.positionY : 50;
    return (
      <View style={[styles.coverRoot, { backgroundColor: theme.cardElevated }, style]}>
        <Image
          source={{ uri: cover.value }}
          style={[
            StyleSheet.absoluteFillObject,
            Platform.OS === 'web'
              ? ({
                  objectFit: 'cover',
                  objectPosition: `50% ${posY}%`,
                } as unknown as Record<string, unknown>)
              : undefined,
          ]}
          resizeMode="cover"
        />
        {children}
      </View>
    );
  }

  if (cover?.type === 'color' && cover.value) {
    return (
      <View style={[styles.coverRoot, { backgroundColor: cover.value }, style]}>
        {children}
      </View>
    );
  }

  if (cover?.type === 'gradient') {
    const preset = resolveCoverPreset(cover.value);
    if (preset) {
      return (
        <View
          style={[
            styles.coverRoot,
            { backgroundColor: preset.primary },
            Platform.OS === 'web'
              ? ({ backgroundImage: preset.cssGradient } as unknown as ViewStyle)
              : undefined,
            style,
          ]}
        >
          {Platform.OS !== 'web' ? (
            <>
              <View
                pointerEvents="none"
                style={[
                  styles.nativeGradOrbA,
                  { backgroundColor: preset.secondary },
                ]}
              />
              {preset.accent ? (
                <View
                  pointerEvents="none"
                  style={[
                    styles.nativeGradOrbB,
                    { backgroundColor: preset.accent },
                  ]}
                />
              ) : null}
            </>
          ) : null}
          {children}
        </View>
      );
    }
  }

  if (fallbackImageUrl) {
    return (
      <View style={[styles.coverRoot, { backgroundColor: theme.cardElevated }, style]}>
        <Image
          source={{ uri: fallbackImageUrl }}
          style={StyleSheet.absoluteFillObject}
          resizeMode="cover"
        />
        {children}
      </View>
    );
  }

  return (
    <View
      style={[
        styles.coverRoot,
        {
          backgroundColor: isDark
            ? 'rgba(255, 255, 255, 0.04)'
            : 'rgba(15, 17, 21, 0.04)',
        },
        style,
      ]}
    >
      {children}
    </View>
  );
};

const styles = StyleSheet.create({
  coverRoot: {
    overflow: 'hidden',
    position: 'relative',
  },
  nativeGradOrbA: {
    position: 'absolute',
    right: -40,
    top: -30,
    width: 220,
    height: 220,
    borderRadius: 110,
    opacity: 0.48,
  },
  nativeGradOrbB: {
    position: 'absolute',
    left: -30,
    bottom: -50,
    width: 200,
    height: 160,
    borderRadius: 90,
    opacity: 0.42,
  },
});
