import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  View,
  type AccessibilityRole,
  type AccessibilityState,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { glassMotion, radii } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeContext';

function webStyle(styles: Record<string, unknown>): ViewStyle | undefined {
  return Platform.OS === 'web' ? (styles as unknown as ViewStyle) : undefined;
}

export interface LiquidGlassBubbleState {
  hovered: boolean;
  pressed: boolean;
}

export interface LiquidGlassBubbleProps {
  variant: 'pill' | 'cta' | 'card';
  borderRadius?: number;
  enableSpotlight?: boolean;
  spotlightSize?: number;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  surfaceStyle?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  accessibilityRole?: AccessibilityRole;
  accessibilityState?: AccessibilityState;
  children:
    | React.ReactNode
    | ((state: LiquidGlassBubbleState) => React.ReactNode);
}

/**
 * Superficie interactiva Liquid Glass para píldoras, botones CTA y tarjetas de módulos.
 * - Anima únicamente `opacity` y `transform` dentro de `useAnimatedStyle`.
 * - Las propiedades CSS Web (`backdropFilter`, `backgroundImage`, `boxShadow`) residen
 *   en capas estáticas superpuestas con `pointerEvents="none"`.
 */
export const LiquidGlassBubble: React.FC<LiquidGlassBubbleProps> = ({
  variant,
  borderRadius,
  enableSpotlight = true,
  spotlightSize,
  onPress,
  style,
  surfaceStyle,
  contentStyle,
  accessibilityLabel,
  accessibilityRole = 'button',
  accessibilityState,
  children,
}) => {
  const { theme } = useTheme();
  const reducedMotion = useReducedMotion();
  const [hovered, setHovered] = useState(false);
  const [pressed, setPressed] = useState(false);

  const hoverProgress = useSharedValue(0);
  const pressProgress = useSharedValue(0);
  const pointerX = useSharedValue(0);
  const pointerY = useSharedValue(0);
  const spotlightOpacity = useSharedValue(0);

  const resolvedRadius =
    borderRadius ?? (variant === 'card' ? radii.md : radii.pill);
  const orbSize =
    spotlightSize ?? (variant === 'card' ? 190 : variant === 'cta' ? 110 : 120);

  const handleHoverIn = useCallback(() => {
    setHovered(true);
    hoverProgress.value = withSpring(1, glassMotion.bubbleSpring);
    if (enableSpotlight) {
      spotlightOpacity.value = withTiming(1, { duration: glassMotion.fadeMs });
    }
  }, [enableSpotlight, hoverProgress, spotlightOpacity]);

  const handleHoverOut = useCallback(() => {
    setHovered(false);
    hoverProgress.value = withSpring(0, glassMotion.bubbleSpring);
    spotlightOpacity.value = withTiming(0, { duration: glassMotion.fadeMs });
  }, [hoverProgress, spotlightOpacity]);

  const handlePressIn = useCallback(() => {
    setPressed(true);
    pressProgress.value = withSpring(1, glassMotion.pressSpring);
  }, [pressProgress]);

  const handlePressOut = useCallback(() => {
    setPressed(false);
    pressProgress.value = withSpring(0, glassMotion.pressSpring);
  }, [pressProgress]);

  const handlePointerMove = useCallback(
    (event: unknown) => {
      if (Platform.OS !== 'web' || !enableSpotlight) return;
      const webEvent = event as {
        clientX?: number;
        clientY?: number;
        currentTarget?: { getBoundingClientRect?: () => DOMRect };
        nativeEvent?: { offsetX?: number; offsetY?: number };
      };
      const rect = webEvent?.currentTarget?.getBoundingClientRect?.();
      if (
        rect &&
        typeof webEvent.clientX === 'number' &&
        typeof webEvent.clientY === 'number'
      ) {
        pointerX.value = webEvent.clientX - rect.left;
        pointerY.value = webEvent.clientY - rect.top;
      } else if (
        webEvent?.nativeEvent &&
        typeof webEvent.nativeEvent.offsetX === 'number' &&
        typeof webEvent.nativeEvent.offsetY === 'number'
      ) {
        pointerX.value = webEvent.nativeEvent.offsetX;
        pointerY.value = webEvent.nativeEvent.offsetY;
      }
    },
    [enableSpotlight, pointerX, pointerY]
  );

  const containerAnimatedStyle = useAnimatedStyle(() => {
    if (reducedMotion) {
      return {
        opacity: 1 - pressProgress.value * 0.14,
      };
    }

    const hoverScaleTarget =
      variant === 'card' ? 1.015 : variant === 'cta' ? 1.035 : 1.03;
    const hoverLiftTarget = variant === 'card' ? -2 : -1;
    const pressScaleDelta =
      variant === 'card' ? 0.03 : variant === 'cta' ? 0.08 : 0.065;

    const scale =
      1 +
      hoverProgress.value * (hoverScaleTarget - 1) -
      pressProgress.value * pressScaleDelta;
    const translateY =
      hoverProgress.value * hoverLiftTarget + pressProgress.value * 0.8;

    return {
      transform: [{ translateY }, { scale }],
    };
  }, [reducedMotion, variant]);

  const glassOverlayAnimatedStyle = useAnimatedStyle(() => {
    return {
      opacity: hoverProgress.value,
    };
  });

  const spotlightAnimatedStyle = useAnimatedStyle(() => {
    return {
      opacity: spotlightOpacity.value,
      transform: [
        { translateX: pointerX.value - orbSize / 2 },
        { translateY: pointerY.value - orbSize / 2 },
      ],
    };
  }, [orbSize]);

  // Para el botón CTA (+ Nuevo), accentVolt es claro en darkMode y oscuro en lightMode.
  const isLightCtaSurface = variant === 'cta' && theme.mode === 'dark';
  const ctaSheenColor = isLightCtaSurface
    ? 'rgba(10, 11, 13, 0.10)'
    : 'rgba(255, 255, 255, 0.28)';
  const spotlightColor =
    variant === 'cta' ? ctaSheenColor : theme.glassSpotlight;

  const hoverLayerWebStyles = webStyle(
    variant === 'cta'
      ? {
          boxShadow: `inset 0 1px 1px rgba(255,255,255,0.45), 0 8px 22px ${theme.glassBubbleGlow}, 0 0 0 1px ${theme.accentVoltBorder}`,
        }
      : {
          backdropFilter:
            variant === 'card'
              ? 'blur(12px) saturate(165%)'
              : 'blur(14px) saturate(180%)',
          WebkitBackdropFilter:
            variant === 'card'
              ? 'blur(12px) saturate(165%)'
              : 'blur(14px) saturate(180%)',
          boxShadow: `inset 0 1px 1px ${theme.glassBubbleSpecular}, 0 10px 26px ${theme.glassBubbleGlow}`,
        }
  );

  const spotlightWebStyles = webStyle({
    backgroundImage: `radial-gradient(circle, ${spotlightColor} 0%, transparent 68%)`,
  });

  const pressableWebProps =
    Platform.OS === 'web'
      ? ({
          onPointerMove: handlePointerMove,
        } as Record<string, unknown>)
      : {};

  const renderedChildren =
    typeof children === 'function' ? children({ hovered, pressed }) : children;

  return (
    <Animated.View style={[containerAnimatedStyle, style]}>
      <Pressable
        onPress={onPress}
        onHoverIn={handleHoverIn}
        onHoverOut={handleHoverOut}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        accessibilityRole={accessibilityRole}
        accessibilityLabel={accessibilityLabel}
        accessibilityState={accessibilityState}
        {...pressableWebProps}
        style={[
          styles.pressableBase,
          { borderRadius: resolvedRadius },
          surfaceStyle,
          webStyle({
            cursor: 'pointer',
            userSelect: 'none',
          }),
        ]}
      >
        {/* Capa interior recortada para vidrio, brillo especular y spotlight */}
        <View
          pointerEvents="none"
          style={[styles.clippedEffectsHost, { borderRadius: resolvedRadius }]}
        >
          <Animated.View
            style={[
              styles.glassOverlay,
              {
                borderRadius: resolvedRadius,
                borderColor:
                  variant === 'cta'
                    ? theme.accentVoltBorder
                    : theme.glassBubbleBorder,
                backgroundColor:
                  variant === 'cta'
                    ? 'transparent'
                    : variant === 'pill'
                      ? theme.glassBubbleFill
                      : theme.glassLensFill,
              },
              hoverLayerWebStyles,
              glassOverlayAnimatedStyle,
            ]}
          >
            <View
              style={[
                styles.specularRimTop,
                {
                  backgroundColor:
                    variant === 'cta'
                      ? isLightCtaSurface
                        ? 'rgba(255,255,255,0.65)'
                        : 'rgba(255,255,255,0.34)'
                      : theme.glassBubbleSpecular,
                },
              ]}
            />
          </Animated.View>

          {enableSpotlight ? (
            <Animated.View
              style={[
                styles.spotlightOrb,
                {
                  width: orbSize,
                  height: orbSize,
                  borderRadius: orbSize / 2,
                },
                spotlightWebStyles,
                spotlightAnimatedStyle,
              ]}
            />
          ) : null}
        </View>

        <View style={[styles.childrenLayer, contentStyle]}>{renderedChildren}</View>
      </Pressable>
    </Animated.View>
  );
};

export interface RailCapsuleItem {
  id: string;
  isActive?: boolean;
  dividerBefore?: boolean;
  glassVariant?:
    | 'section'
    | 'pureLogo'
    | 'glassAccent'
    | 'glassPrimary'
    | 'utility';
  backgroundColor: string;
  borderColor?: string;
  borderWidth?: number;
  accessibilityRole?: AccessibilityRole;
  accessibilityLabel: string;
  onPress: () => void;
  renderIcon: (state: { hovered: boolean; isActive: boolean }) => React.ReactNode;
}

export interface LiquidGlassRailCapsuleProps {
  items: RailCapsuleItem[];
  compact?: boolean;
  shadowStyle?: StyleProp<ViewStyle>;
  capsuleStyle?: StyleProp<ViewStyle>;
}

const RAIL_PADDING = 9;
const RAIL_ITEM_SIZE = 44;
const RAIL_GAP = 9;
const RAIL_COMPACT_PADDING = 7;
const RAIL_COMPACT_ITEM_SIZE = 38;
const RAIL_COMPACT_GAP = 6;
const RAIL_DIVIDER_HEIGHT = 1;

interface RailItemButtonProps {
  item: RailCapsuleItem;
  index: number;
  itemSize: number;
  isHovered: boolean;
  onItemHoverIn: (index: number) => void;
  onItemHoverOut: (index: number) => void;
}

const RailItemButton: React.FC<RailItemButtonProps> = ({
  item,
  index,
  itemSize,
  isHovered,
  onItemHoverIn,
  onItemHoverOut,
}) => {
  const { theme, isDark } = useTheme();
  const reducedMotion = useReducedMotion();
  const isPressed = useSharedValue(0);
  const iconHover = useSharedValue(0);

  const variant = item.glassVariant ?? 'utility';
  const isPureLogo = variant === 'pureLogo';
  const isGlassButton =
    variant === 'section' ||
    variant === 'glassAccent' ||
    variant === 'glassPrimary';

  useEffect(() => {
    iconHover.value = withSpring(isHovered ? 1 : 0, glassMotion.bubbleSpring);
  }, [isHovered, iconHover]);

  const iconAnimatedStyle = useAnimatedStyle(() => {
    if (reducedMotion) {
      return {
        opacity: 1 - isPressed.value * 0.16,
      };
    }
    const scale = 1 + iconHover.value * 0.09 - isPressed.value * 0.1;
    return {
      transform: [{ scale }],
    };
  }, [reducedMotion]);

  const activeGlossAnimatedStyle = useAnimatedStyle(() => {
    return {
      opacity: item.isActive ? 0.72 + iconHover.value * 0.28 : 0,
    };
  }, [item.isActive]);

  const glassSurface = useMemo(() => {
    if (variant === 'glassAccent') {
      return {
        bg: isDark ? 'rgba(245, 247, 250, 0.86)' : 'rgba(17, 19, 24, 0.84)',
        border: isDark ? 'rgba(255, 255, 255, 0.72)' : 'rgba(255, 255, 255, 0.30)',
        specularArc: isDark
          ? 'rgba(255, 255, 255, 0.96)'
          : 'rgba(255, 255, 255, 0.44)',
        web: webStyle(
          isDark
            ? {
                backdropFilter: 'blur(18px) saturate(200%)',
                WebkitBackdropFilter: 'blur(18px) saturate(200%)',
                backgroundImage:
                  'linear-gradient(155deg, rgba(255,255,255,0.96) 0%, rgba(235,239,245,0.80) 56%, rgba(220,226,236,0.72) 100%)',
                boxShadow:
                  'inset 0 1.5px 1.5px rgba(255,255,255,0.98), inset 0 -1px 2px rgba(15,17,21,0.12), 0 6px 18px rgba(245,247,250,0.20)',
              }
            : {
                backdropFilter: 'blur(18px) saturate(200%)',
                WebkitBackdropFilter: 'blur(18px) saturate(200%)',
                backgroundImage:
                  'linear-gradient(155deg, rgba(255,255,255,0.32) 0%, rgba(255,255,255,0.06) 48%, rgba(0,0,0,0.10) 100%)',
                boxShadow:
                  'inset 0 1.5px 1.5px rgba(255,255,255,0.40), inset 0 -1px 2px rgba(0,0,0,0.35), 0 6px 16px rgba(15,17,21,0.22)',
              }
        ),
      };
    }

    if (variant === 'glassPrimary') {
      return {
        bg: isDark ? 'rgba(250, 107, 107, 0.22)' : 'rgba(250, 107, 107, 0.15)',
        border: isDark
          ? 'rgba(250, 107, 107, 0.48)'
          : 'rgba(250, 107, 107, 0.36)',
        specularArc: isDark
          ? 'rgba(255, 220, 220, 0.50)'
          : 'rgba(255, 255, 255, 0.92)',
        web: webStyle(
          isDark
            ? {
                backdropFilter: 'blur(16px) saturate(200%)',
                WebkitBackdropFilter: 'blur(16px) saturate(200%)',
                backgroundImage:
                  'linear-gradient(155deg, rgba(255,255,255,0.24) 0%, rgba(250,107,107,0.14) 55%, rgba(250,107,107,0.06) 100%)',
                boxShadow:
                  'inset 0 1px 1.5px rgba(255,255,255,0.34), inset 0 -1px 1px rgba(0,0,0,0.28), 0 4px 14px rgba(250,107,107,0.18)',
              }
            : {
                backdropFilter: 'blur(16px) saturate(200%)',
                WebkitBackdropFilter: 'blur(16px) saturate(200%)',
                backgroundImage:
                  'linear-gradient(155deg, rgba(255,255,255,0.86) 0%, rgba(250,107,107,0.16) 58%, rgba(250,107,107,0.08) 100%)',
                boxShadow:
                  'inset 0 1px 1.5px rgba(255,255,255,0.92), inset 0 -1px 1px rgba(250,107,107,0.10), 0 4px 12px rgba(250,107,107,0.12)',
              }
        ),
      };
    }

    if (variant === 'section') {
      return {
        bg: item.isActive
          ? isDark
            ? 'rgba(250, 107, 107, 0.78)'
            : 'rgba(250, 107, 107, 0.84)'
          : isDark
            ? 'rgba(255, 255, 255, 0.09)'
            : 'rgba(255, 255, 255, 0.62)',
        border: item.isActive
          ? 'rgba(255, 255, 255, 0.56)'
          : isDark
            ? 'rgba(255, 255, 255, 0.18)'
            : 'rgba(255, 255, 255, 0.88)',
        specularArc: item.isActive
          ? 'rgba(255, 255, 255, 0.62)'
          : isDark
            ? 'rgba(255, 255, 255, 0.26)'
            : 'rgba(255, 255, 255, 0.95)',
        web: webStyle(
          item.isActive
            ? {
                backdropFilter: 'blur(18px) saturate(210%)',
                WebkitBackdropFilter: 'blur(18px) saturate(210%)',
                backgroundImage:
                  'linear-gradient(155deg, rgba(255,255,255,0.48) 0%, rgba(255,255,255,0.10) 48%, rgba(255,255,255,0.02) 100%)',
                boxShadow:
                  'inset 0 1.5px 1.5px rgba(255,255,255,0.62), inset 0 -1px 2px rgba(160,30,30,0.22), 0 8px 20px rgba(250, 107, 107, 0.34)',
              }
            : {
                backdropFilter: 'blur(16px) saturate(190%)',
                WebkitBackdropFilter: 'blur(16px) saturate(190%)',
                backgroundImage: isDark
                  ? 'linear-gradient(160deg, rgba(255,255,255,0.18) 0%, rgba(255,255,255,0.04) 55%, rgba(255,255,255,0.01) 100%)'
                  : 'linear-gradient(160deg, rgba(255,255,255,0.92) 0%, rgba(255,255,255,0.48) 55%, rgba(255,255,255,0.28) 100%)',
                boxShadow: isDark
                  ? 'inset 0 1px 1px rgba(255,255,255,0.24), inset 0 -1px 1px rgba(0,0,0,0.32), 0 4px 12px rgba(0,0,0,0.28)'
                  : 'inset 0 1px 1.5px rgba(255,255,255,0.95), inset 0 -1px 1px rgba(15,17,21,0.06), 0 4px 12px rgba(15,17,21,0.08)',
              }
        ),
      };
    }

    return null;
  }, [isDark, item.isActive, variant]);

  return (
    <Pressable
      onPress={item.onPress}
      onHoverIn={() => onItemHoverIn(index)}
      onHoverOut={() => onItemHoverOut(index)}
      onPressIn={() => {
        isPressed.value = withSpring(1, glassMotion.pressSpring);
      }}
      onPressOut={() => {
        isPressed.value = withSpring(0, glassMotion.pressSpring);
      }}
      accessibilityRole={item.accessibilityRole ?? 'button'}
      accessibilityLabel={item.accessibilityLabel}
      accessibilityState={
        item.accessibilityRole === 'tab'
          ? { selected: Boolean(item.isActive) }
          : undefined
      }
      style={[
        styles.railCircleBtn,
        {
          width: itemSize,
          height: itemSize,
          borderRadius: itemSize / 2,
        },
        isPureLogo
          ? {
              backgroundColor: 'transparent',
              borderColor: 'transparent',
              borderWidth: 0,
              overflow: 'visible',
            }
          : isGlassButton && glassSurface
            ? {
                backgroundColor: glassSurface.bg,
                borderColor: glassSurface.border,
                borderWidth: 1,
              }
            : {
                backgroundColor: item.backgroundColor,
                borderColor: item.borderColor ?? 'transparent',
                borderWidth: item.borderWidth ?? 0,
              },
        glassSurface?.web,
        webStyle({
          cursor: 'pointer',
          userSelect: 'none',
        }),
      ]}
    >
      {!isPureLogo && isGlassButton && glassSurface ? (
        <View
          pointerEvents="none"
          style={[
            styles.buttonSpecularArc,
            {
              backgroundColor: glassSurface.specularArc,
            },
          ]}
        />
      ) : null}

      {!isPureLogo && item.isActive ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.activeCoralGlaze,
            { borderRadius: itemSize / 2 },
            webStyle({
              backgroundImage:
                'linear-gradient(160deg, rgba(255,255,255,0.44) 0%, rgba(255,255,255,0.05) 55%, transparent 100%)',
              boxShadow: `inset 0 1px 1px rgba(255,255,255,0.52), 0 0 16px ${theme.accentPrimaryBorder}`,
            }),
            activeGlossAnimatedStyle,
          ]}
        />
      ) : null}

      <Animated.View style={[styles.railIconWrap, iconAnimatedStyle]}>
        {item.renderIcon({ hovered: isHovered, isActive: Boolean(item.isActive) })}
      </Animated.View>
    </Pressable>
  );
};

/**
 * Cápsula vertical del Rail lateral con burbuja Liquid Glass deslizante compartida.
 * Soporta separadores de vidrio opcionales (`dividerBefore`) entre grupos (secciones + utilidades).
 * Al mover el cursor entre botones, una sola burbuja translúcida se desliza con resorte
 * y micro-estiramiento elástico (`squish & stretch`) sin parpadear.
 */
export const LiquidGlassRailCapsule: React.FC<LiquidGlassRailCapsuleProps> = ({
  items,
  compact = false,
  shadowStyle,
  capsuleStyle,
}) => {
  const { theme, isDark } = useTheme();
  const reducedMotion = useReducedMotion();
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const hoveredIndexRef = useRef<number | null>(null);
  const prevIndexRef = useRef<number | null>(null);

  const railPadding = compact ? RAIL_COMPACT_PADDING : RAIL_PADDING;
  const itemSize = compact ? RAIL_COMPACT_ITEM_SIZE : RAIL_ITEM_SIZE;
  const railGap = compact ? RAIL_COMPACT_GAP : RAIL_GAP;

  const itemYOffsets = useMemo(() => {
    const offsets: number[] = [];
    let cursorY = railPadding;
    items.forEach((item, idx) => {
      if (idx > 0) {
        cursorY += railGap;
        if (item.dividerBefore) {
          cursorY += RAIL_DIVIDER_HEIGHT + railGap;
        }
      }
      offsets.push(cursorY);
      cursorY += itemSize;
    });
    return offsets;
  }, [items, itemSize, railGap, railPadding]);

  const bubbleY = useSharedValue(railPadding);
  const bubbleOpacity = useSharedValue(0);
  const bubbleScaleX = useSharedValue(0.86);
  const bubbleScaleY = useSharedValue(0.86);

  const handleItemHoverIn = useCallback(
    (index: number) => {
      const targetItem = items[index];
      const prev = prevIndexRef.current;
      hoveredIndexRef.current = index;
      setHoveredIndex(index);

      // Para el logo puro (sin borde ni fondo), ocultar la burbuja compartida
      if (targetItem?.glassVariant === 'pureLogo') {
        bubbleOpacity.value = withTiming(0, { duration: glassMotion.fadeMs });
        prevIndexRef.current = index;
        return;
      }

      const targetY = itemYOffsets[index] ?? railPadding;
      const cameFromHidden =
        prev === null || items[prev]?.glassVariant === 'pureLogo';

      bubbleY.value = cameFromHidden
        ? targetY
        : withSpring(targetY, glassMotion.glideSpring);
      bubbleOpacity.value = withTiming(1, { duration: glassMotion.fadeMs });

      if (reducedMotion) {
        bubbleScaleX.value = 1;
        bubbleScaleY.value = 1;
      } else if (!cameFromHidden && prev !== index) {
        // Pulso líquido elástico al cambiar entre botones adyacentes
        bubbleScaleY.value = withSequence(
          withTiming(1.16, { duration: 90 }),
          withSpring(1.06, glassMotion.bubbleSpring)
        );
        bubbleScaleX.value = withSequence(
          withTiming(0.93, { duration: 90 }),
          withSpring(1.06, glassMotion.bubbleSpring)
        );
      } else {
        bubbleScaleX.value = withSpring(1.06, glassMotion.bubbleSpring);
        bubbleScaleY.value = withSpring(1.06, glassMotion.bubbleSpring);
      }

      prevIndexRef.current = index;
    },
    [
      bubbleOpacity,
      bubbleScaleX,
      bubbleScaleY,
      bubbleY,
      itemYOffsets,
      items,
      railPadding,
      reducedMotion,
    ]
  );

  const clearHover = useCallback(() => {
    hoveredIndexRef.current = null;
    prevIndexRef.current = null;
    setHoveredIndex(null);
    bubbleOpacity.value = withTiming(0, { duration: glassMotion.fadeMs });
    if (!reducedMotion) {
      bubbleScaleX.value = withSpring(0.85, glassMotion.bubbleSpring);
      bubbleScaleY.value = withSpring(0.85, glassMotion.bubbleSpring);
    }
  }, [bubbleOpacity, bubbleScaleX, bubbleScaleY, reducedMotion]);

  const handleItemHoverOut = useCallback(
    (index: number) => {
      // En Web, `onPointerLeave` en la cápsula limpia cuando el puntero sale del rail.
      // En nativo o si no hay pointerLeave, sólo limpiamos si sigue siendo el mismo índice.
      if (Platform.OS !== 'web' && hoveredIndexRef.current === index) {
        clearHover();
      }
    },
    [clearHover]
  );

  const glidingBubbleStyle = useAnimatedStyle(() => {
    return {
      opacity: bubbleOpacity.value,
      transform: [
        { translateY: bubbleY.value },
        { scaleX: bubbleScaleX.value },
        { scaleY: bubbleScaleY.value },
      ],
    };
  });

  const capsuleWebProps =
    Platform.OS === 'web'
      ? ({
          onPointerLeave: clearHover,
        } as Record<string, unknown>)
      : {};

  return (
    <View
      {...capsuleWebProps}
      style={[
        styles.railCapsule,
        {
          padding: railPadding,
          gap: railGap,
          backgroundColor: isDark
            ? 'rgba(22, 25, 32, 0.58)'
            : 'rgba(255, 255, 255, 0.56)',
          borderColor: isDark
            ? 'rgba(255, 255, 255, 0.16)'
            : 'rgba(255, 255, 255, 0.85)',
        },
        webStyle({
          backdropFilter: 'blur(26px) saturate(200%)',
          WebkitBackdropFilter: 'blur(26px) saturate(200%)',
          backgroundImage: isDark
            ? 'linear-gradient(175deg, rgba(255,255,255,0.11) 0%, rgba(255,255,255,0.03) 48%, rgba(255,255,255,0.01) 100%)'
            : 'linear-gradient(175deg, rgba(255,255,255,0.82) 0%, rgba(255,255,255,0.44) 52%, rgba(255,255,255,0.28) 100%)',
          boxShadow: isDark
            ? 'inset 0 1px 1.5px rgba(255,255,255,0.22), inset 0 -1px 2px rgba(0,0,0,0.35), 0 14px 36px rgba(0,0,0,0.42)'
            : 'inset 0 1.5px 1.5px rgba(255,255,255,0.95), inset 0 -1px 2px rgba(15,17,21,0.06), 0 14px 36px rgba(15,17,21,0.10)',
        }),
        shadowStyle,
        capsuleStyle,
      ]}
    >
      {/* Burbuja Liquid Glass compartida */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.glidingBubble,
          {
            left: railPadding,
            width: itemSize,
            height: itemSize,
            borderRadius: itemSize / 2,
            backgroundColor: theme.glassBubbleFillStrong,
            borderColor: theme.glassBubbleBorder,
          },
          webStyle({
            backdropFilter: 'blur(16px) saturate(190%)',
            WebkitBackdropFilter: 'blur(16px) saturate(190%)',
            backgroundImage: `radial-gradient(circle at 32% 24%, ${theme.glassBubbleSpecular} 0%, ${theme.glassBubbleFill} 48%, transparent 100%)`,
            boxShadow: `inset 0 1px 1.5px ${theme.glassBubbleSpecular}, inset 0 -1px 2px ${theme.glassBubbleGlow}, 0 6px 18px ${theme.glassBubbleGlow}`,
          }),
          glidingBubbleStyle,
        ]}
      >
        <View
          style={[
            styles.glidingBubbleArc,
            { backgroundColor: theme.glassBubbleSpecular },
          ]}
        />
      </Animated.View>

      {items.map((item, idx) => (
        <React.Fragment key={item.id}>
          {idx > 0 && item.dividerBefore ? (
            <View
              pointerEvents="none"
              style={[
                styles.railDivider,
                {
                  backgroundColor: isDark
                    ? 'rgba(255, 255, 255, 0.16)'
                    : 'rgba(15, 17, 21, 0.12)',
                },
              ]}
            />
          ) : null}
          <RailItemButton
            item={item}
            index={idx}
            itemSize={itemSize}
            isHovered={hoveredIndex === idx}
            onItemHoverIn={handleItemHoverIn}
            onItemHoverOut={handleItemHoverOut}
          />
        </React.Fragment>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  pressableBase: {
    position: 'relative',
    minWidth: 0,
    maxWidth: '100%',
    overflow: 'hidden',
  },
  clippedEffectsHost: {
    ...StyleSheet.absoluteFillObject,
    overflow: 'hidden',
    zIndex: 1,
  },
  childrenLayer: {
    position: 'relative',
    zIndex: 2,
    minWidth: 0,
    maxWidth: '100%',
  },
  glassOverlay: {
    ...StyleSheet.absoluteFillObject,
    borderWidth: 1,
  },
  specularRimTop: {
    position: 'absolute',
    top: 0,
    left: 6,
    right: 6,
    height: 1.25,
    borderRadius: 999,
  },
  spotlightOrb: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
  railCapsule: {
    position: 'relative',
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
  },
  railDivider: {
    width: 24,
    height: RAIL_DIVIDER_HEIGHT,
    borderRadius: 999,
    zIndex: 2,
  },
  glidingBubble: {
    position: 'absolute',
    top: 0,
    borderWidth: 1,
    zIndex: 1,
    overflow: 'hidden',
  },
  glidingBubbleArc: {
    position: 'absolute',
    top: 1.5,
    left: 9,
    right: 9,
    height: 1.5,
    borderRadius: 999,
    opacity: 0.75,
  },
  railCircleBtn: {
    width: RAIL_ITEM_SIZE,
    height: RAIL_ITEM_SIZE,
    flexShrink: 0,
    borderRadius: RAIL_ITEM_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
    overflow: 'hidden',
  },
  buttonSpecularArc: {
    position: 'absolute',
    top: 1.5,
    left: 10,
    right: 10,
    height: 1.5,
    borderRadius: 999,
    opacity: 0.8,
    zIndex: 1,
  },
  activeCoralGlaze: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: RAIL_ITEM_SIZE / 2,
  },
  railIconWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
});

export default LiquidGlassBubble;
