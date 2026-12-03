import React, { useEffect, useId, useRef, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useTheme } from '../../../theme/ThemeContext';

export interface LiquidShimmerOverlayProps {
  /** Incrementar este contador dispara la Onda de Luz Especular + flash de borde cristal */
  triggerTick: number;
  /** Color de acento del borde y reflejo (por defecto Esmeralda en Dark/Light) */
  accentColor?: string;
  borderRadius?: number;
}

/**
 * Escena 1 — Onda de Luz Especular (Liquid Shimmer / Glass Sweep):
 * Un haz de luz diagonal sutil cruza la tarjeta de izquierda a derecha mientras
 * el borde de cristal destella brevemente en Esmeralda (#3FB984 / #059669) o Coral (#FA6B6B).
 */
export const LiquidShimmerOverlay: React.FC<LiquidShimmerOverlayProps> = ({
  triggerTick,
  accentColor,
  borderRadius = 16,
}) => {
  const { isDark } = useTheme();
  const reducedMotion = useReducedMotion();
  const gradientId = useId().replace(/:/g, '');
  const [size, setSize] = useState({ width: 320, height: 68 });
  const lastTriggerRef = useRef(triggerTick);

  const sweepX = useSharedValue(-160);
  const sweepOpacity = useSharedValue(0);
  const borderFlash = useSharedValue(0);

  const resolvedAccent = accentColor ?? (isDark ? '#3FB984' : '#059669');
  const beamWidth = Math.max(96, Math.round(size.width * 0.42));
  const beamHeight = Math.max(120, Math.round(size.height * 2.2));

  useEffect(() => {
    if (triggerTick <= 0 || triggerTick === lastTriggerRef.current) {
      return;
    }
    lastTriggerRef.current = triggerTick;

    cancelAnimation(sweepX);
    cancelAnimation(sweepOpacity);
    cancelAnimation(borderFlash);

    if (reducedMotion) {
      borderFlash.value = withSequence(
        withTiming(0.7, { duration: 130 }),
        withTiming(0, { duration: 240 })
      );
      return;
    }

    const startX = -beamWidth - 28;
    const endX = size.width + 36;

    sweepX.value = startX;
    sweepOpacity.value = withSequence(
      withTiming(1, { duration: 90, easing: Easing.out(Easing.quad) }),
      withTiming(1, { duration: 310 }),
      withTiming(0, { duration: 140, easing: Easing.in(Easing.quad) })
    );
    sweepX.value = withTiming(endX, {
      duration: 540,
      easing: Easing.inOut(Easing.cubic),
    });

    borderFlash.value = withSequence(
      withTiming(0.9, { duration: 150, easing: Easing.out(Easing.cubic) }),
      withTiming(0, { duration: 480, easing: Easing.inOut(Easing.quad) })
    );
  }, [
    beamWidth,
    borderFlash,
    reducedMotion,
    size.width,
    sweepOpacity,
    sweepX,
    triggerTick,
  ]);

  const handleLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setSize((prev) =>
        Math.abs(prev.width - width) > 2 || Math.abs(prev.height - height) > 2
          ? { width, height }
          : prev
      );
    }
  };

  const beamStyle = useAnimatedStyle(() => ({
    opacity: sweepOpacity.value,
    transform: [{ translateX: sweepX.value }, { rotate: '20deg' }],
  }));

  const borderStyle = useAnimatedStyle(() => ({
    opacity: borderFlash.value,
  }));

  return (
    <View
      pointerEvents="none"
      onLayout={handleLayout}
      style={[
        StyleSheet.absoluteFill,
        styles.clipWrap,
        { borderRadius },
      ]}
    >
      {/* Destello del borde de cristal */}
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          styles.flashBorder,
          {
            borderRadius,
            borderColor: resolvedAccent,
            backgroundColor: isDark
              ? 'rgba(63, 185, 132, 0.05)'
              : 'rgba(5, 150, 105, 0.04)',
          },
          borderStyle,
        ]}
      />

      {/* Haz especular diagonal */}
      {!reducedMotion ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.beamWrap,
            {
              width: beamWidth,
              height: beamHeight,
              top: -Math.round(size.height * 0.55),
            },
            beamStyle,
          ]}
        >
          <Svg width={beamWidth} height={beamHeight}>
            <Defs>
              <LinearGradient
                id={`liquid-sweep-${gradientId}`}
                x1="0"
                y1="0"
                x2="1"
                y2="0"
              >
                <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0" />
                <Stop
                  offset="0.35"
                  stopColor={resolvedAccent}
                  stopOpacity={isDark ? '0.20' : '0.18'}
                />
                <Stop
                  offset="0.52"
                  stopColor="#FFFFFF"
                  stopOpacity={isDark ? '0.38' : '0.78'}
                />
                <Stop
                  offset="0.72"
                  stopColor={resolvedAccent}
                  stopOpacity={isDark ? '0.18' : '0.15'}
                />
                <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
              </LinearGradient>
            </Defs>
            <Rect
              x="0"
              y="0"
              width={beamWidth}
              height={beamHeight}
              fill={`url(#liquid-sweep-${gradientId})`}
            />
          </Svg>
        </Animated.View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  clipWrap: {
    overflow: 'hidden',
    zIndex: 4,
  },
  flashBorder: {
    borderWidth: 1.5,
  },
  beamWrap: {
    position: 'absolute',
    left: 0,
  },
});

export default LiquidShimmerOverlay;
