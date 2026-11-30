import React, { useEffect, useId, useRef } from 'react';
import {
  Image,
  Platform,
  StyleSheet,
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
}) => {
  const { theme } = useTheme();
  const reducedMotion = useReducedMotion();
  const gradientId = useId().replace(/:/g, '');
  const tierMeta = BADGE_TIER_META[badge.tier];
  const wasUnlockedRef = useRef(badge.unlocked);
  const lastReplayTickRef = useRef(replayTick);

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

  // Bucle de levitación suave para insignias desbloqueadas
  useEffect(() => {
    if (!badge.unlocked || !enableFloat || reducedMotion) {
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
          withTiming(-4.5, {
            duration: 1300,
            easing: Easing.inOut(Easing.sin),
          }),
          withTiming(0, {
            duration: 1300,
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
  }, [badge.unlocked, celebrate, enableFloat, floatYSV, index, reducedMotion]);

  // Destello diagonal estilo shimmer cada pocos segundos
  useEffect(() => {
    const startX = -size * 1.25;
    const endX = size * 1.35;

    if (!badge.unlocked || !showShimmer || reducedMotion) {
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
  }, [badge.unlocked, celebrate, index, reducedMotion, replayTick, shimmerXSV, showShimmer, size]);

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

  const lockedWebFilterStyle: ImageStyle | undefined =
    !badge.unlocked && Platform.OS === 'web'
      ? ({ filter: 'grayscale(1) contrast(0.9)' } as unknown as ImageStyle)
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
            backgroundColor: badge.unlocked
              ? tierMeta.surfaceTint
              : theme.pillBg,
            borderColor: badge.unlocked
              ? tierMeta.borderColor
              : theme.glassBorder,
            shadowColor: badge.unlocked ? tierMeta.glowColor : 'transparent',
            shadowOpacity: badge.unlocked ? 0.55 : 0,
            shadowRadius: badge.unlocked ? Math.round(size * 0.24) : 0,
            shadowOffset: { width: 0, height: 4 },
          },
        ]}
      >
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
                    stopOpacity="0.68"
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
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  outerWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  medallionFrame: {
    borderWidth: 1,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    position: 'relative',
  },
  shimmerBeam: {
    position: 'absolute',
    left: 0,
  },
});

export default AnimatedBadgeMedallion;
