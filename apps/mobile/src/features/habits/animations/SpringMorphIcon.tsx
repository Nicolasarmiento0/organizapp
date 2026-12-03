import React, { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { resolveHabitIconPair } from '../habitIcons';

export interface SpringMorphIconProps {
  iconName?: string | null;
  isActive: boolean;
  /** Incrementar en cada toque cuantitativo para disparar rebote táctil */
  pulseTick?: number;
  size?: number;
  inactiveColor: string;
  activeColor: string;
  strokeWidth?: number;
}

const MORPH_SPRING = { damping: 10, stiffness: 200 };

/**
 * Escena 3 — Morfismo de Ícono + Resorte Elástico (Spring Icon Morph):
 * Al activarse, el ícono del hábito rebota elásticamente (damping: 10, stiffness: 200),
 * gira suavemente (-12° -> 0°) y transiciona de contorno fino (Linear) a relleno brillante (BoldDuotone).
 */
export const SpringMorphIcon: React.FC<SpringMorphIconProps> = ({
  iconName,
  isActive,
  pulseTick = 0,
  size = 16,
  inactiveColor,
  activeColor,
  strokeWidth = 1.75,
}) => {
  const reducedMotion = useReducedMotion();
  const { linear: LinearIcon, filled: FilledIcon } = resolveHabitIconPair(iconName);

  const wasActiveRef = useRef(isActive);
  const lastPulseRef = useRef(pulseTick);

  const morphSV = useSharedValue(isActive ? 1 : 0);
  const scaleSV = useSharedValue(1);
  const rotateSV = useSharedValue(0);

  useEffect(() => {
    const justActivated = !wasActiveRef.current && isActive;
    wasActiveRef.current = isActive;

    if (reducedMotion) {
      morphSV.value = isActive ? 1 : 0;
      scaleSV.value = 1;
      rotateSV.value = 0;
      return;
    }

    morphSV.value = withTiming(isActive ? 1 : 0, {
      duration: 210,
      easing: Easing.out(Easing.cubic),
    });

    if (justActivated) {
      rotateSV.value = -12;
      rotateSV.value = withSpring(0, MORPH_SPRING);
      scaleSV.value = withSequence(
        withSpring(1.22, { damping: 9, stiffness: 260 }),
        withSpring(1, MORPH_SPRING)
      );
    }
  }, [isActive, morphSV, reducedMotion, rotateSV, scaleSV]);

  useEffect(() => {
    if (pulseTick <= 0 || pulseTick === lastPulseRef.current || reducedMotion) {
      return;
    }
    lastPulseRef.current = pulseTick;
    rotateSV.value = -10;
    rotateSV.value = withSpring(0, MORPH_SPRING);
    scaleSV.value = withSequence(
      withSpring(1.18, { damping: 10, stiffness: 280 }),
      withSpring(1, MORPH_SPRING)
    );
  }, [pulseTick, reducedMotion, rotateSV, scaleSV]);

  const wrapperAnimStyle = useAnimatedStyle(() => ({
    transform: [
      { scale: scaleSV.value },
      { rotate: `${rotateSV.value}deg` },
    ],
  }));

  const outlineStyle = useAnimatedStyle(() => ({
    opacity: 1 - morphSV.value,
  }));

  const filledStyle = useAnimatedStyle(() => ({
    opacity: morphSV.value,
  }));

  return (
    <Animated.View
      style={[
        styles.box,
        { width: size + 2, height: size + 2 },
        wrapperAnimStyle,
      ]}
    >
      <Animated.View style={[styles.layer, outlineStyle]}>
        <LinearIcon
          size={size}
          color={inactiveColor}
          strokeWidth={strokeWidth}
        />
      </Animated.View>
      <Animated.View style={[styles.layer, filledStyle]}>
        <FilledIcon size={size} color={activeColor} />
      </Animated.View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  box: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  layer: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default SpringMorphIcon;
