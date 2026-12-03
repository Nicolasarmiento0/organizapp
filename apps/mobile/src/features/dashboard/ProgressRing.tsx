import React, { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { useTheme } from '../../theme/ThemeContext';
import { subscribeBadgeCelebrations } from '../habits/badgeCelebration';
import { MicroSparksBurst } from '../habits/animations/MicroSparksBurst';
import { StreakOdometer } from '../habits/animations/StreakOdometer';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export interface ProgressRingProps {
  percentage: number;
  size?: number;
  strokeWidth?: number;
  label?: string;
  /** Racha de días al 100% para mostrar el Odómetro Digital integrado */
  streakDays?: number;
  /** Suscribirse al evento Nivel 2 ('day_perfect') para disparar Micro-Sparks + Streak Ignition */
  listenToDayPerfect?: boolean;
}

export const ProgressRing: React.FC<ProgressRingProps> = ({
  percentage,
  size = 88,
  strokeWidth = 8,
  label,
  streakDays,
  listenToDayPerfect = false,
}) => {
  const { theme, isDark } = useTheme();
  const reducedMotion = useReducedMotion();
  const clamped = Math.max(0, Math.min(100, percentage));
  const isComplete = clamped >= 100;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  const emeraldColor = isDark ? '#3FB984' : '#059669';
  const goldColor = '#D4A054';

  const [sparkTick, setSparkTick] = useState(0);
  const [ignitionTick, setIgnitionTick] = useState(0);
  const wasCompleteRef = useRef(isComplete);

  const progressSV = useSharedValue(clamped / 100);
  const ringScaleSV = useSharedValue(1);
  const goldHaloSV = useSharedValue(0);
  const emeraldHaloSV = useSharedValue(0);

  const fireIgnition = React.useCallback(() => {
    setSparkTick((t) => t + 1);
    setIgnitionTick((t) => t + 1);

    if (reducedMotion) return;

    cancelAnimation(goldHaloSV);
    cancelAnimation(emeraldHaloSV);
    goldHaloSV.value = 0;
    emeraldHaloSV.value = 0;

    goldHaloSV.value = withTiming(1, {
      duration: 620,
      easing: Easing.out(Easing.cubic),
    });
    emeraldHaloSV.value = withDelay(
      120,
      withTiming(1, {
        duration: 640,
        easing: Easing.out(Easing.cubic),
      })
    );
    ringScaleSV.value = withSequence(
      withSpring(1.1, { damping: 9, stiffness: 240 }),
      withSpring(1, { damping: 12, stiffness: 200 })
    );
  }, [emeraldHaloSV, goldHaloSV, reducedMotion, ringScaleSV]);

  // Transición suave del progreso
  useEffect(() => {
    if (reducedMotion) {
      progressSV.value = clamped / 100;
      return;
    }
    progressSV.value = withTiming(clamped / 100, {
      duration: 320,
      easing: Easing.out(Easing.cubic),
    });
  }, [clamped, progressSV, reducedMotion]);

  // Disparo automático si el porcentaje pasa a 100% en vivo
  useEffect(() => {
    if (!wasCompleteRef.current && isComplete) {
      fireIgnition();
    }
    wasCompleteRef.current = isComplete;
  }, [fireIgnition, isComplete]);

  // Escucha explícita de Nivel 2 ('day_perfect') para sincronizar con el bus global
  useEffect(() => {
    if (!listenToDayPerfect) return undefined;
    return subscribeBadgeCelebrations((event) => {
      if (event.kind === 'day_perfect') {
        fireIgnition();
      }
    });
  }, [fireIgnition, listenToDayPerfect]);

  const nativeAnimatedProps = useAnimatedProps(() => ({
    strokeDashoffset: circumference * (1 - progressSV.value),
  }));

  const ringAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: ringScaleSV.value }],
  }));

  const goldHaloStyle = useAnimatedStyle(() => ({
    opacity: goldHaloSV.value > 0 && goldHaloSV.value < 1 ? (1 - goldHaloSV.value) * 0.85 : 0,
    transform: [{ scale: 0.96 + goldHaloSV.value * 0.42 }],
  }));

  const emeraldHaloStyle = useAnimatedStyle(() => ({
    opacity:
      emeraldHaloSV.value > 0 && emeraldHaloSV.value < 1
        ? (1 - emeraldHaloSV.value) * 0.68
        : 0,
    transform: [{ scale: 0.94 + emeraldHaloSV.value * 0.56 }],
  }));

  const activeStroke = isComplete ? emeraldColor : theme.accentPrimary;
  const webDashOffset = circumference * (1 - clamped / 100);
  const webCircleTransition =
    Platform.OS === 'web'
      ? ({
          transition:
            'stroke-dashoffset 320ms cubic-bezier(0.22, 1, 0.36, 1), stroke 260ms ease',
        } as unknown as Record<string, string>)
      : undefined;

  return (
    <View style={styles.outerStack}>
      <View style={[styles.container, { width: size, height: size }]}>
        {/* Micro-Chispas Geométricas (Escena 4) al cerrar el 100% */}
        <MicroSparksBurst
          triggerTick={sparkTick}
          radius={Math.round(size * 0.62)}
        />

        {/* Destello dorado / esmeralda (Escena 6 — Streak Ignition) */}
        {!reducedMotion ? (
          <>
            <Animated.View
              pointerEvents="none"
              style={[
                styles.haloRing,
                {
                  width: size,
                  height: size,
                  borderRadius: size / 2,
                  borderColor: goldColor,
                },
                goldHaloStyle,
              ]}
            />
            <Animated.View
              pointerEvents="none"
              style={[
                styles.haloRing,
                {
                  width: size,
                  height: size,
                  borderRadius: size / 2,
                  borderColor: emeraldColor,
                },
                emeraldHaloStyle,
              ]}
            />
          </>
        ) : null}

        <Animated.View
          style={[
            styles.svgWrap,
            { width: size, height: size },
            ringAnimStyle,
          ]}
        >
          <Svg width={size} height={size}>
            <Circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              stroke={theme.pillBg}
              strokeWidth={strokeWidth}
              fill="none"
            />
            {Platform.OS === 'web' ? (
              <Circle
                cx={size / 2}
                cy={size / 2}
                r={radius}
                stroke={activeStroke}
                strokeWidth={strokeWidth}
                strokeDasharray={`${circumference} ${circumference}`}
                strokeDashoffset={webDashOffset}
                strokeLinecap="round"
                fill="none"
                rotation="-90"
                origin={`${size / 2}, ${size / 2}`}
                // @ts-expect-error CSS transition soportada por SVG DOM en react-native-web
                style={webCircleTransition}
              />
            ) : (
              <AnimatedCircle
                cx={size / 2}
                cy={size / 2}
                r={radius}
                stroke={activeStroke}
                strokeWidth={strokeWidth}
                strokeDasharray={`${circumference} ${circumference}`}
                animatedProps={nativeAnimatedProps}
                strokeLinecap="round"
                fill="none"
                rotation="-90"
                origin={`${size / 2}, ${size / 2}`}
              />
            )}
          </Svg>
          <View style={styles.centerOverlay} pointerEvents="none">
            <Text
              style={[
                styles.percentText,
                { color: isComplete ? emeraldColor : theme.textPrimary },
              ]}
            >
              {clamped}%
            </Text>
            {label ? (
              <Text style={[styles.subLabel, { color: theme.textSecondary }]}>
                {isComplete ? 'Completo' : label}
              </Text>
            ) : null}
          </View>
        </Animated.View>
      </View>

      {typeof streakDays === 'number' ? (
        <StreakOdometer
          value={streakDays}
          ignitionTick={ignitionTick}
          isDayComplete={isComplete}
          compact
        />
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  outerStack: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  svgWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  haloRing: {
    position: 'absolute',
    borderWidth: 2.2,
  },
  centerOverlay: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  percentText: {
    fontSize: 17,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.4,
  },
  subLabel: {
    fontSize: 10,
    fontWeight: '600',
  },
});

export default ProgressRing;
