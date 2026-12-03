import React, { useEffect, useId, useRef, useState } from 'react';
import {
  AppState,
  Image,
  Platform,
  StyleSheet,
  Text,
  View,
  type ImageStyle,
} from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useTheme } from '../../theme/ThemeContext';
import { resolveBadgeAsset } from './badgeAssets';
import { BADGE_TIER_META, type HabitBadgeProgress } from './badgesEngine';

export interface AnimatedBadgeMedallionProps {
  badge: HabitBadgeProgress;
  size?: number;
  index?: number;
  celebrate?: boolean;
  replayTick?: number;
  enableFloat?: boolean;
  showShimmer?: boolean;
  /** Muestra una micro-etiqueta del hito (ej. 21d, 365d, 500+, 3K) en la esquina */
  showShortTag?: boolean;
}

const BOUNCE_SPRING = { damping: 10, stiffness: 220, mass: 0.72 };

export const AnimatedBadgeMedallion: React.FC<AnimatedBadgeMedallionProps> = ({
  badge,
  size = 52,
  index = 0,
  celebrate = false,
  replayTick = 0,
  enableFloat = true,
  showShimmer = true,
  showShortTag = false,
}) => {
  const { theme, isDark } = useTheme();
  const reducedMotion = useReducedMotion();
  const gradientId = useId().replace(/:/g, '');
  const tierMeta = BADGE_TIER_META[badge.tier];
  const wasUnlockedRef = useRef(badge.unlocked);
  const lastReplayTickRef = useRef(replayTick);
  const [isAppActive, setIsAppActive] = useState(true);

  useEffect(() => {
    if (Platform.OS === 'web') return undefined;
    const sub = AppState.addEventListener('change', (state) => {
      setIsAppActive(state === 'active');
    });
    return () => sub.remove();
  }, []);

  const scaleSV = useSharedValue(celebrate ? 0.62 : 1);
  const tiltSV = useSharedValue(celebrate ? -6 : 0);
  const floatYSV = useSharedValue(0);
  const shimmerXSV = useSharedValue(-size * 1.25);

  // Entrada con rebote al desbloquear, al mostrar celebración o al presionar
  useEffect(() => {
    const justUnlocked = !wasUnlockedRef.current && badge.unlocked;
    wasUnlockedRef.current = badge.unlocked;
    const justReplayed =
      replayTick > 0 && replayTick !== lastReplayTickRef.current;
    lastReplayTickRef.current = replayTick;

    if (reducedMotion) {
      scaleSV.value = 1;
      tiltSV.value = 0;
      return;
    }

    if (celebrate || justUnlocked || justReplayed) {
      scaleSV.value = 0.62;
      tiltSV.value = -6;
      scaleSV.value = withSpring(1, BOUNCE_SPRING);
      tiltSV.value = withSpring(0, { damping: 12, stiffness: 180, mass: 0.8 });
    } else if (badge.unlocked) {
      scaleSV.value = 0.92;
      scaleSV.value = withDelay(
        (index % 8) * 35,
        withSpring(1, { damping: 14, stiffness: 240, mass: 0.7 })
      );
      tiltSV.value = 0;
    } else {
      scaleSV.value = 1;
      tiltSV.value = 0;
    }
  }, [badge.unlocked, celebrate, index, reducedMotion, replayTick, scaleSV, tiltSV]);

  // Bucle de levitación suave para insignias desbloqueadas (se pausa en segundo plano)
  useEffect(() => {
    if (!badge.unlocked || !enableFloat || reducedMotion || !isAppActive) {
      cancelAnimation(floatYSV);
      floatYSV.value = 0;
      return;
    }

    const phaseDelay = celebrate ? 220 : (index % 6) * 260;
    floatYSV.value = 0;
    floatYSV.value = withDelay(
      phaseDelay,
      withRepeat(
        withSequence(
          withTiming(-4.2, {
            duration: 1350,
            easing: Easing.inOut(Easing.sin),
          }),
          withTiming(0, {
            duration: 1350,
            easing: Easing.inOut(Easing.sin),
          })
        ),
        -1,
        false
      )
    );

    return () => {
      cancelAnimation(floatYSV);
    };
  }, [
    badge.unlocked,
    celebrate,
    enableFloat,
    floatYSV,
    index,
    isAppActive,
    reducedMotion,
  ]);

  // Destello diagonal estilo shimmer cada pocos segundos
  useEffect(() => {
    const startX = -size * 1.25;
    const endX = size * 1.35;

    if (!badge.unlocked || !showShimmer || reducedMotion || !isAppActive) {
      cancelAnimation(shimmerXSV);
      shimmerXSV.value = startX;
      return;
    }

    const shimmerDelay = celebrate || replayTick > 0 ? 120 : (index % 6) * 450;
    shimmerXSV.value = startX;
    shimmerXSV.value = withDelay(
      shimmerDelay,
      withRepeat(
        withSequence(
          withTiming(startX, { duration: 0 }),
          withTiming(endX, {
            duration: 1050,
            easing: Easing.inOut(Easing.quad),
          }),
          withTiming(endX, { duration: 2950 })
        ),
        -1,
        false
      )
    );

    return () => {
      cancelAnimation(shimmerXSV);
    };
  }, [
    badge.unlocked,
    celebrate,
    index,
    isAppActive,
    reducedMotion,
    replayTick,
    shimmerXSV,
    showShimmer,
    size,
  ]);

  const containerAnimatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: floatYSV.value },
      { scale: scaleSV.value },
      { rotate: `${tiltSV.value}deg` },
    ],
  }));

  const shimmerAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shimmerXSV.value }, { rotate: '24deg' }],
  }));

  const radius = Math.round(size * 0.28);
  const iconSize = Math.round(size * 0.8);
  const shimmerWidth = Math.max(24, Math.round(size * 0.7));
  const shimmerHeight = Math.round(size * 1.9);
  const isPrestigeTier = badge.tier === 'diamond' || badge.tier === 'platinum';

  const lockedWebFilterStyle: ImageStyle | undefined =
    !badge.unlocked && Platform.OS === 'web'
      ? ({ filter: 'grayscale(1) contrast(0.88)' } as unknown as ImageStyle)
      : undefined;

  return (
    <Animated.View style={[styles.outerWrap, containerAnimatedStyle]}>
      <View
        style={[
          styles.medallionFrame,
          {
            width: size,
            height: size,
            borderRadius: radius,
            borderWidth: badge.unlocked && isPrestigeTier ? 1.5 : 1,
            backgroundColor: badge.unlocked
              ? tierMeta.surfaceTint
              : theme.pillBg,
            borderColor: badge.unlocked
              ? tierMeta.borderColor
              : theme.glassBorder,
            shadowColor: badge.unlocked ? tierMeta.glowColor : 'transparent',
            shadowOpacity: badge.unlocked ? (isPrestigeTier ? 0.7 : 0.52) : 0,
            shadowRadius: badge.unlocked ? Math.round(size * 0.26) : 0,
            shadowOffset: { width: 0, height: 4 },
          },
        ]}
      >
        {/* Halo interior sutil para tiers Maestro (Platino) y Leyenda (Diamante) */}
        {badge.unlocked && isPrestigeTier ? (
          <View
            pointerEvents="none"
            style={[
              styles.prestigeInnerRim,
              {
                borderRadius: Math.max(4, radius - 3),
                borderColor: tierMeta.ringColor,
              },
            ]}
          />
        ) : null}

        <Image
          source={resolveBadgeAsset(badge.icon)}
          resizeMode="contain"
          style={[
            {
              width: iconSize,
              height: iconSize,
              opacity: badge.unlocked ? 1 : 0.34,
            },
            lockedWebFilterStyle,
          ]}
        />

        {badge.unlocked && showShimmer && !reducedMotion ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.shimmerBeam,
              {
                width: shimmerWidth,
                height: shimmerHeight,
                top: -Math.round(size * 0.45),
              },
              shimmerAnimatedStyle,
            ]}
          >
            <Svg width={shimmerWidth} height={shimmerHeight}>
              <Defs>
                <LinearGradient
                  id={`shimmer-${gradientId}`}
                  x1="0"
                  y1="0"
                  x2="1"
                  y2="0"
                >
                  <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0" />
                  <Stop
                    offset="0.5"
                    stopColor={tierMeta.shimmerColor}
                    stopOpacity="0.72"
                  />
                  <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
                </LinearGradient>
              </Defs>
              <Rect
                x="0"
                y="0"
                width={shimmerWidth}
                height={shimmerHeight}
                fill={`url(#shimmer-${gradientId})`}
              />
            </Svg>
          </Animated.View>
        ) : null}
      </View>

      {showShortTag && badge.shortTag ? (
        <View
          pointerEvents="none"
          style={[
            styles.tagBadge,
            {
              backgroundColor: badge.unlocked
                ? isDark
                  ? '#181B22'
                  : '#FFFFFF'
                : theme.cardElevated,
              borderColor: badge.unlocked
                ? tierMeta.borderColor
                : theme.glassBorder,
            },
          ]}
        >
          <Text
            style={[
              styles.tagText,
              {
                color: badge.unlocked
                  ? badge.tier === 'platinum' && !isDark
                    ? theme.textPrimary
                    : tierMeta.accentColor
                  : theme.textMuted,
              },
            ]}
          >
            {badge.shortTag}
          </Text>
        </View>
      ) : null}
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  outerWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  medallionFrame: {
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    position: 'relative',
  },
  prestigeInnerRim: {
    position: 'absolute',
    top: 2.5,
    right: 2.5,
    bottom: 2.5,
    left: 2.5,
    borderWidth: 0.75,
    opacity: 0.55,
  },
  shimmerBeam: {
    position: 'absolute',
    left: 0,
  },
  tagBadge: {
    position: 'absolute',
    bottom: -4,
    right: -4,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 7,
    borderWidth: 1,
  },
  tagText: {
    fontSize: 8.5,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
});

export default AnimatedBadgeMedallion;
