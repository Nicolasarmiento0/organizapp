import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Flame } from '../../../components/icons';
import { radii } from '../../../theme/tokens';
import { useTheme } from '../../../theme/ThemeContext';

export interface StreakOdometerProps {
  /** Valor numérico de la racha actual (días) */
  value: number;
  /** Incrementar cuando se completa el 100% del día para disparar el destello de ignición */
  ignitionTick?: number;
  /** Si el día actual ya está al 100%, resalta con acento dorado/esmeralda */
  isDayComplete?: boolean;
  compact?: boolean;
}

/**
 * Escena 6 — Odómetro Digital de Racha (Streak Ignition):
 * Al subir el contador de racha (🔥 X días), el número anterior se desliza hacia arriba
 * y el nuevo entra suavemente desde abajo, acompañado de un destello dorado/esmeralda.
 */
export const StreakOdometer: React.FC<StreakOdometerProps> = ({
  value,
  ignitionTick = 0,
  isDayComplete = false,
  compact = false,
}) => {
  const { theme, isDark } = useTheme();
  const reducedMotion = useReducedMotion();

  const [displayValue, setDisplayValue] = useState(value);
  const [outgoingValue, setOutgoingValue] = useState<number | null>(null);
  const prevValueRef = useRef(value);
  const lastIgnitionRef = useRef(ignitionTick);

  const digitHeight = compact ? 16 : 18;
  const rollSV = useSharedValue(1);
  const directionRef = useRef<1 | -1>(1);
  const flameScaleSV = useSharedValue(1);
  const flameRotateSV = useSharedValue(0);
  const glowSV = useSharedValue(0);

  useEffect(() => {
    if (value === prevValueRef.current) return;
    const prev = prevValueRef.current;
    prevValueRef.current = value;
    directionRef.current = value >= prev ? 1 : -1;

    if (reducedMotion) {
      setDisplayValue(value);
      setOutgoingValue(null);
      rollSV.value = 1;
      return;
    }

    setOutgoingValue(prev);
    setDisplayValue(value);
    rollSV.value = 0;
    rollSV.value = withSpring(1, { damping: 14, stiffness: 210, mass: 0.72 });

    if (value > prev) {
      flameScaleSV.value = withSequence(
        withSpring(1.34, { damping: 8, stiffness: 260 }),
        withSpring(1, { damping: 12, stiffness: 200 })
      );
      flameRotateSV.value = withSequence(
        withTiming(-12, { duration: 90 }),
        withSpring(0, { damping: 10, stiffness: 190 })
      );
    }
  }, [flameRotateSV, flameScaleSV, reducedMotion, rollSV, value]);

  useEffect(() => {
    if (ignitionTick <= 0 || ignitionTick === lastIgnitionRef.current) return;
    lastIgnitionRef.current = ignitionTick;

    if (reducedMotion) return;

    glowSV.value = withSequence(
      withTiming(1, { duration: 180, easing: Easing.out(Easing.cubic) }),
      withTiming(0, { duration: 760, easing: Easing.inOut(Easing.quad) })
    );
    flameScaleSV.value = withSequence(
      withSpring(1.36, { damping: 8, stiffness: 260 }),
      withSpring(1, { damping: 12, stiffness: 200 })
    );
    flameRotateSV.value = withSequence(
      withTiming(-14, { duration: 100 }),
      withSpring(0, { damping: 10, stiffness: 180 })
    );
  }, [flameRotateSV, flameScaleSV, glowSV, ignitionTick, reducedMotion]);

  const dir = directionRef.current;

  const incomingStyle = useAnimatedStyle(() => ({
    opacity: rollSV.value,
    transform: [{ translateY: (1 - rollSV.value) * digitHeight * dir }],
  }));

  const outgoingStyle = useAnimatedStyle(() => ({
    opacity: Math.max(0, 1 - rollSV.value * 1.15),
    transform: [{ translateY: -rollSV.value * digitHeight * dir }],
  }));

  const flameStyle = useAnimatedStyle(() => ({
    transform: [
      { scale: flameScaleSV.value },
      { rotate: `${flameRotateSV.value}deg` },
    ],
  }));

  const haloStyle = useAnimatedStyle(() => ({
    opacity: glowSV.value,
  }));

  const goldColor = '#D4A054';
  const emeraldColor = isDark ? '#3FB984' : '#059669';
  const pillBg = isDayComplete
    ? isDark
      ? 'rgba(212, 160, 84, 0.16)'
      : 'rgba(212, 160, 84, 0.15)'
    : theme.pillBg;
  const pillBorder = isDayComplete
    ? 'rgba(212, 160, 84, 0.44)'
    : theme.glassBorder;
  const accentText = isDayComplete
    ? isDark
      ? '#F7D08A'
      : '#B45309'
    : theme.textPrimary;

  const unitLabel = displayValue === 1 ? 'día' : 'días';
  const digitsStr = String(displayValue);
  const slotMinWidth = Math.max(11, digitsStr.length * (compact ? 8 : 9));

  return (
    <View
      style={[
        styles.pill,
        compact && styles.pillCompact,
        {
          backgroundColor: pillBg,
          borderColor: pillBorder,
        },
      ]}
    >
      {/* Destello dorado/esmeralda de ignición */}
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          styles.ignitionHalo,
          {
            borderColor: goldColor,
            backgroundColor: isDark
              ? 'rgba(63, 185, 132, 0.18)'
              : 'rgba(212, 160, 84, 0.22)',
          },
          haloStyle,
        ]}
      />

      <Animated.View style={flameStyle}>
        <Flame
          size={compact ? 12 : 13}
          color={isDayComplete ? goldColor : theme.accentPrimaryLink}
          strokeWidth={2.2}
        />
      </Animated.View>

      <View
        style={[
          styles.digitWindow,
          { height: digitHeight, minWidth: slotMinWidth },
        ]}
      >
        {outgoingValue !== null ? (
          <Animated.Text
            style={[
              styles.digitText,
              compact && styles.digitTextCompact,
              { color: accentText, lineHeight: digitHeight },
              styles.absoluteDigit,
              outgoingStyle,
            ]}
          >
            {outgoingValue}
          </Animated.Text>
        ) : null}

        <Animated.Text
          style={[
            styles.digitText,
            compact && styles.digitTextCompact,
            { color: accentText, lineHeight: digitHeight },
            incomingStyle,
          ]}
        >
          {displayValue}
        </Animated.Text>
      </View>

      <Text
        style={[
          styles.unitText,
          compact && styles.unitTextCompact,
          { color: isDayComplete ? emeraldColor : theme.textSecondary },
        ]}
      >
        {unitLabel}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radii.pill,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  pillCompact: {
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    gap: 3,
  },
  ignitionHalo: {
    borderRadius: radii.pill,
    borderWidth: 1.5,
  },
  digitWindow: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  absoluteDigit: {
    position: 'absolute',
  },
  digitText: {
    fontSize: 12.5,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  digitTextCompact: {
    fontSize: 11.5,
  },
  unitText: {
    fontSize: 11,
    fontWeight: '600',
  },
  unitTextCompact: {
    fontSize: 10.5,
  },
});

export default StreakOdometer;
