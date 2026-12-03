import React, { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { Check, Shield } from '../../../components/icons';
import { SpringMorphIcon } from './SpringMorphIcon';

export interface LiquidFillButtonProps {
  filled: boolean;
  shielded?: boolean;
  iconName?: string | null;
  size?: number;
  borderRadius?: number;
  fillColor: string;
  shieldBgColor: string;
  shieldBorderColor: string;
  shieldIconColor: string;
  idleBgColor: string;
  idleBorderColor: string;
  idleIconColor: string;
  filledIconColor?: string;
  onPress: () => void;
  accessibilityLabel: string;
}

/**
 * Escena 5 + Escena 3 combinadas — Llenado Líquido (Liquid Fill / Wave Progress) + Squircle Pop:
 * Al completar un hábito binario, una onda sinusoidal líquida sube desde abajo hasta cubrir
 * el contenedor squircle mientras el ícono del hábito rebota (-12° -> 0°), pasa de contorno fino
 * a relleno blanco brillante y el squircle hace un pop elástico (1 -> 1.18 -> 1).
 */
export const LiquidFillButton: React.FC<LiquidFillButtonProps> = ({
  filled,
  shielded = false,
  iconName,
  size = 36,
  borderRadius = 11,
  fillColor,
  shieldBgColor,
  shieldBorderColor,
  shieldIconColor,
  idleBgColor,
  idleBorderColor,
  idleIconColor,
  filledIconColor = '#FFFFFF',
  onPress,
  accessibilityLabel,
}) => {
  const reducedMotion = useReducedMotion();
  const wasFilledRef = useRef(filled);

  const fillProgress = useSharedValue(filled ? 1 : 0);
  const waveShiftX = useSharedValue(0);
  const squircleScale = useSharedValue(1);

  useEffect(() => {
    const justFilled = !wasFilledRef.current && filled;
    wasFilledRef.current = filled;

    if (reducedMotion) {
      fillProgress.value = filled ? 1 : 0;
      squircleScale.value = 1;
      return;
    }

    if (justFilled) {
      waveShiftX.value = 0;
      waveShiftX.value = withTiming(-size, {
        duration: 460,
        easing: Easing.inOut(Easing.sin),
      });
      fillProgress.value = withTiming(1, {
        duration: 380,
        easing: Easing.out(Easing.cubic),
      });
      squircleScale.value = withSequence(
        withSpring(1.18, { damping: 10, stiffness: 250 }),
        withSpring(1, { damping: 12, stiffness: 200 })
      );
    } else {
      fillProgress.value = withTiming(filled ? 1 : 0, {
        duration: 240,
        easing: Easing.out(Easing.quad),
      });
      squircleScale.value = withSpring(1, { damping: 14, stiffness: 240 });
    }
  }, [filled, fillProgress, reducedMotion, size, squircleScale, waveShiftX]);

  const outerAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: squircleScale.value }],
  }));

  const waveHeight = size + 16;
  const waveWidth = size * 2.2;

  const liquidLayerStyle = useAnimatedStyle(() => {
    // Cuando fillProgress = 0 -> oculto debajo del botón; cuando = 1 -> cubre 100% el contenedor
    const translateY = (1 - fillProgress.value) * (size + 8) - 8;
    return {
      opacity: fillProgress.value > 0.01 ? 1 : 0,
      transform: [{ translateY }, { translateX: waveShiftX.value }],
    };
  });

  // Curva sinusoidal doble para la cresta líquida
  const wavePath = `M 0 8 Q ${size * 0.28} 1, ${size * 0.55} 8 T ${size * 1.1} 8 T ${size * 1.65} 8 T ${waveWidth} 8 L ${waveWidth} ${waveHeight} L 0 ${waveHeight} Z`;

  return (
    <Animated.View style={outerAnimStyle}>
      <Pressable
        onPress={onPress}
        accessibilityLabel={accessibilityLabel}
        style={[
          styles.squircle,
          {
            width: size,
            height: size,
            borderRadius,
            backgroundColor: shielded ? shieldBgColor : idleBgColor,
            borderColor: filled
              ? fillColor
              : shielded
                ? shieldBorderColor
                : idleBorderColor,
          },
        ]}
      >
        {/* Capa de llenado líquido ascendente con ola sinusoidal */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.liquidContainer,
            {
              width: waveWidth,
              height: waveHeight,
            },
            liquidLayerStyle,
          ]}
        >
          <Svg width={waveWidth} height={waveHeight}>
            <Path d={wavePath} fill={fillColor} />
          </Svg>
        </Animated.View>

        {/* Contenido central: Escudo o Morfismo de Ícono + mini Check */}
        <View style={styles.iconCenter} pointerEvents="none">
          {shielded ? (
            <Shield size={16} color={shieldIconColor} strokeWidth={2.1} />
          ) : iconName ? (
            <SpringMorphIcon
              iconName={iconName}
              isActive={filled}
              size={Math.round(size * 0.48)}
              inactiveColor={idleIconColor}
              activeColor={filledIconColor}
              strokeWidth={1.8}
            />
          ) : filled ? (
            <Check size={16} color={filledIconColor} strokeWidth={2.7} />
          ) : null}
        </View>
      </Pressable>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  squircle: {
    borderWidth: 1.6,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    position: 'relative',
  },
  liquidContainer: {
    position: 'absolute',
    left: 0,
    top: 0,
  },
  iconCenter: {
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
});

export default LiquidFillButton;
