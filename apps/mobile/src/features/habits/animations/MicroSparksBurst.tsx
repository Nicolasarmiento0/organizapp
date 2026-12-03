import React, { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { DAY_PERFECT_SPARK_COLORS } from '../badgeCelebration';

export interface MicroSparksBurstProps {
  /** Incrementar para disparar las 8 chispas radiales en 450 ms */
  triggerTick: number;
  /** Radio máximo de expansión desde el centro */
  radius?: number;
  colors?: readonly string[];
}

interface SparkConfig {
  angleDeg: number;
  distFactor: number;
  size: number;
  isDiamond: boolean;
  delayMs: number;
  colorIndex: number;
}

const SPARKS: readonly SparkConfig[] = [
  { angleDeg: 0, distFactor: 1.0, size: 6, isDiamond: true, delayMs: 0, colorIndex: 0 },
  { angleDeg: 45, distFactor: 0.92, size: 5, isDiamond: false, delayMs: 25, colorIndex: 1 },
  { angleDeg: 90, distFactor: 1.04, size: 6, isDiamond: true, delayMs: 10, colorIndex: 2 },
  { angleDeg: 135, distFactor: 0.9, size: 5, isDiamond: false, delayMs: 35, colorIndex: 3 },
  { angleDeg: 180, distFactor: 1.0, size: 6, isDiamond: true, delayMs: 0, colorIndex: 0 },
  { angleDeg: 225, distFactor: 0.94, size: 5, isDiamond: false, delayMs: 20, colorIndex: 1 },
  { angleDeg: 270, distFactor: 1.04, size: 6, isDiamond: true, delayMs: 15, colorIndex: 2 },
  { angleDeg: 315, distFactor: 0.9, size: 5, isDiamond: false, delayMs: 30, colorIndex: 3 },
];

const SingleSpark: React.FC<{
  cfg: SparkConfig;
  triggerTick: number;
  radius: number;
  color: string;
}> = ({ cfg, triggerTick, radius, color }) => {
  const progress = useSharedValue(0);
  const lastTickRef = useRef(triggerTick);

  useEffect(() => {
    if (triggerTick <= 0 || triggerTick === lastTickRef.current) return;
    lastTickRef.current = triggerTick;

    cancelAnimation(progress);
    progress.value = 0;
    progress.value = withDelay(
      cfg.delayMs,
      withTiming(1, {
        duration: 450,
        easing: Easing.out(Easing.cubic),
      })
    );
  }, [cfg.delayMs, progress, triggerTick]);

  const rad = (cfg.angleDeg * Math.PI) / 180;
  const maxDist = radius * cfg.distFactor;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const animStyle = useAnimatedStyle(() => {
    const p = progress.value;
    if (p <= 0.001 || p >= 0.999) {
      return {
        opacity: 0,
        transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 0.2 }],
      };
    }
    const dist = radius * 0.28 + maxDist * p;
    const opacity = p < 0.25 ? p / 0.25 : Math.max(0, 1 - (p - 0.25) / 0.75);
    const scale = p < 0.2 ? 0.5 + (p / 0.2) * 0.7 : Math.max(0, 1.2 * (1 - (p - 0.2) / 0.8));

    return {
      opacity,
      transform: [
        { translateX: cos * dist },
        { translateY: sin * dist },
        { rotate: cfg.isDiamond ? '45deg' : '0deg' },
        { scale },
      ],
    };
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.sparkDot,
        {
          width: cfg.size,
          height: cfg.size,
          borderRadius: cfg.isDiamond ? 1.5 : cfg.size / 2,
          backgroundColor: color,
        },
        animStyle,
      ]}
    />
  );
};

/**
 * Escena 4 — Partículas Geométricas Minimalistas (Micro-Sparks / Orbital Dots):
 * 8 destellos geométricos radiales en Dorado, Esmeralda y Coral que se expanden
 * y contraen con alta precisión en 450 ms al cerrar el 100% de los hábitos del día.
 */
export const MicroSparksBurst: React.FC<MicroSparksBurstProps> = ({
  triggerTick,
  radius = 52,
  colors = DAY_PERFECT_SPARK_COLORS,
}) => {
  const reducedMotion = useReducedMotion();

  if (reducedMotion) {
    return null;
  }

  return (
    <View pointerEvents="none" style={styles.origin}>
      {SPARKS.map((cfg, idx) => (
        <SingleSpark
          key={idx}
          cfg={cfg}
          triggerTick={triggerTick}
          radius={radius}
          color={colors[cfg.colorIndex % colors.length] ?? '#D4A054'}
        />
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  origin: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  sparkDot: {
    position: 'absolute',
  },
});

export default MicroSparksBurst;
