import React, { useEffect, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type TextStyle,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

export interface AnimatedStrikethroughTextProps {
  text: string;
  isStruck: boolean;
  activeColor: string;
  struckColor: string;
  strikeLineColor?: string;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
}

/**
 * Texto con línea de tachado animada fluida (0% -> 100% de izquierda a derecha),
 * diseñada para acompañar a la Onda de Luz Especular al completar un hábito.
 */
export const AnimatedStrikethroughText: React.FC<
  AnimatedStrikethroughTextProps
> = ({
  text,
  isStruck,
  activeColor,
  struckColor,
  strikeLineColor,
  style,
  numberOfLines = 1,
}) => {
  const reducedMotion = useReducedMotion();
  const [measuredWidth, setMeasuredWidth] = useState(0);
  const progress = useSharedValue(isStruck ? 1 : 0);

  useEffect(() => {
    if (reducedMotion) {
      progress.value = isStruck ? 1 : 0;
      return;
    }
    progress.value = withTiming(isStruck ? 1 : 0, {
      duration: isStruck ? 290 : 180,
      easing: Easing.out(Easing.cubic),
    });
  }, [isStruck, progress, reducedMotion]);

  const handleTextLayout = (event: LayoutChangeEvent) => {
    const w = Math.ceil(event.nativeEvent.layout.width);
    if (w > 0 && Math.abs(w - measuredWidth) > 1) {
      setMeasuredWidth(w);
    }
  };

  const lineAnimatedStyle = useAnimatedStyle(() => ({
    width: measuredWidth * progress.value,
    opacity: progress.value > 0.02 ? 0.92 : 0,
  }));

  return (
    <View style={styles.wrap}>
      <Text
        onLayout={handleTextLayout}
        style={[
          style,
          { color: isStruck ? struckColor : activeColor },
        ]}
        numberOfLines={numberOfLines}
      >
        {text}
      </Text>
      {measuredWidth > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.strikeLine,
            { backgroundColor: strikeLineColor ?? struckColor },
            lineAnimatedStyle,
          ]}
        />
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    position: 'relative',
    alignSelf: 'flex-start',
    maxWidth: '100%',
    justifyContent: 'center',
  },
  strikeLine: {
    position: 'absolute',
    left: 0,
    top: '52%',
    height: 1.5,
    borderRadius: 1,
  },
});

export default AnimatedStrikethroughText;
