import React, { useEffect, useRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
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

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export interface TeslaChargeRingProps {
  /** Progreso normalizado 0..1 */
  progress: number;
  isComplete: boolean;
  size?: number;
  strokeWidth?: number;
  trackColor: string;
  activeColor: string;
  completeColor: string;
  /** Incrementar para forzar un pulso de carga en cada paso */
  stepTick?: number;
  children?: React.ReactNode;
}

/**
 * Escena 2 — Anillo de Energía con Pulso (Tesla Charge Ring):
 * Trazo SVG que se llena suavemente en 300 ms. Al llegar al 100%,
 * emite dos ondas concéntricas (ripples) que se expanden y desvanecen en Esmeralda.
 */
export const TeslaChargeRing: React.FC<TeslaChargeRingProps> = ({
  progress,
  isComplete,
  size = 40,
  strokeWidth = 3.2,
  trackColor,
  activeColor,
  completeColor,
  stepTick = 0,
  children,
}) => {
  const reducedMotion = useReducedMotion();
  const clamped = Math.min(1, Math.max(0, progress));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  const wasCompleteRef = useRef(isComplete);
  const progressSV = useSharedValue(clamped);
  const ringScaleSV = useSharedValue(1);
  const ripple1 = useSharedValue(0);
  const ripple2 = useSharedValue(0);

  // Animación del trazo en 300 ms
  useEffect(() => {
    if (reducedMotion) {
      progressSV.value = clamped;
      return;
    }
    progressSV.value = withTiming(clamped, {
      duration: 300,
      easing: Easing.out(Easing.cubic),
    });
  }, [clamped, progressSV, reducedMotion]);

  // Pulso sutil de carga en cada paso
  useEffect(() => {
    if (stepTick <= 0 || reducedMotion) return;
    ringScaleSV.value = withSequence(
      withSpring(1.09, { damping: 12, stiffness: 320 }),
      withSpring(1, { damping: 14, stiffness: 260 })
    );
  }, [reducedMotion, ringScaleSV, stepTick]);

  // Dos ondas concéntricas (ripples) al alcanzar exactamente el 100%
  useEffect(() => {
    const justCompleted = !wasCompleteRef.current && isComplete;
    wasCompleteRef.current = isComplete;

    if (!justCompleted || reducedMotion) return;

    cancelAnimation(ripple1);
    cancelAnimation(ripple2);
    ripple1.value = 0;
    ripple2.value = 0;

    ripple1.value = withTiming(1, {
      duration: 520,
      easing: Easing.out(Easing.cubic),
    });
    ripple2.value = withDelay(
      115,
      withTiming(1, {
        duration: 560,
        easing: Easing.out(Easing.cubic),
      })
    );

    ringScaleSV.value = withSequence(
      withSpring(1.16, { damping: 9, stiffness: 240 }),
      withSpring(1, { damping: 12, stiffness: 210 })
    );
  }, [isComplete, reducedMotion, ringScaleSV, ripple1, ripple2]);

  const nativeAnimatedProps = useAnimatedProps(() => ({
    strokeDashoffset: circumference * (1 - progressSV.value),
  }));

  const containerScaleStyle = useAnimatedStyle(() => ({
    transform: [{ scale: ringScaleSV.value }],
  }));

  const ripple1Style = useAnimatedStyle(() => ({
    opacity: ripple1.value > 0 && ripple1.value < 1 ? (1 - ripple1.value) * 0.72 : 0,
    transform: [{ scale: 0.94 + ripple1.value * 0.72 }],
  }));

  const ripple2Style = useAnimatedStyle(() => ({
    opacity: ripple2.value > 0 && ripple2.value < 1 ? (1 - ripple2.value) * 0.56 : 0,
    transform: [{ scale: 0.92 + ripple2.value * 0.94 }],
  }));

  const strokeColor = isComplete ? completeColor : activeColor;
  const webDashOffset = circumference * (1 - clamped);
  const webCircleTransition =
    Platform.OS === 'web'
      ? ({
          transition:
            'stroke-dashoffset 300ms cubic-bezier(0.22, 1, 0.36, 1), stroke 260ms ease',
        } as unknown as Record<string, string>)
      : undefined;

  return (
    <View style={[styles.wrap, { width: size, height: size }]}>
      {/* Ondas concéntricas de carga completa (100%) */}
      {!reducedMotion ? (
        <>
          <Animated.View
            pointerEvents="none"
            style={[
              styles.rippleRing,
              {
                width: size,
                height: size,
                borderRadius: size / 2,
                borderColor: completeColor,
              },
              ripple1Style,
            ]}
          />
          <Animated.View
            pointerEvents="none"
            style={[
              styles.rippleRing,
              {
                width: size,
                height: size,
                borderRadius: size / 2,
                borderColor: completeColor,
              },
              ripple2Style,
            ]}
          />
        </>
      ) : null}

      <Animated.View
        style={[
          styles.svgBox,
          { width: size, height: size },
          containerScaleStyle,
        ]}
      >
        <Svg width={size} height={size}>
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={trackColor}
            strokeWidth={strokeWidth}
            fill="none"
          />
          {Platform.OS === 'web' ? (
            <Circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              stroke={strokeColor}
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
              stroke={strokeColor}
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
          {children}
        </View>
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  svgBox: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerOverlay: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rippleRing: {
    position: 'absolute',
    borderWidth: 1.8,
  },
});

export default TeslaChargeRing;
