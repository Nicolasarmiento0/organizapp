import React from 'react';
import { Platform, View, type ViewStyle } from 'react-native';
import {
  SafeAreaView as NativeSafeAreaView,
  type Edge,
  type Edges,
  type SafeAreaViewProps,
} from 'react-native-safe-area-context';

export const IS_WEB = Platform.OS === 'web';

const WEB_DISABLED_EDGES: Readonly<Record<Edge, 'off'>> = {
  top: 'off',
  right: 'off',
  bottom: 'off',
  left: 'off',
};

/**
 * Edges para SafeAreaView: en Web se apagan explícitamente (`'off'`) porque
 * `SafeAreaView.web.js` trata `edges={[]}` como `undefined -> 'additive'` y
 * concatena `insets.top` al string CSS `env(...)`, invalidando el padding.
 */
export const WEB_TAB_SAFE_EDGES: Edges = IS_WEB
  ? WEB_DISABLED_EDGES
  : ['top', 'left', 'right'];

export const WEB_FULL_SAFE_EDGES: Edges = IS_WEB
  ? WEB_DISABLED_EDGES
  : ['top', 'bottom', 'left', 'right'];

/**
 * En Web/PWA renderiza un `View` puro para que `paddingTop: 'env(safe-area-inset-top, 0px)'`
 * llegue intacto al DOM sin pasar por `SafeAreaView.web.js`.
 * En iOS/Android nativo renderiza `SafeAreaView` intacto.
 */
export const PlatformSafeAreaView: React.FC<SafeAreaViewProps> = ({
  edges,
  mode,
  style,
  children,
  ...rest
}) => {
  if (IS_WEB) {
    return React.createElement(View, { style, ...rest }, children);
  }
  return React.createElement(
    NativeSafeAreaView,
    { edges, mode, style, ...rest },
    children
  );
};

/**
 * Safe Areas por CSS para contenedores raíz de pantallas con dock inferior.
 */
export const webScreenSafeAreaStyle: ViewStyle | undefined = IS_WEB
  ? ({
      paddingTop: 'env(safe-area-inset-top, 0px)',
      paddingLeft: 'env(safe-area-inset-left, 0px)',
      paddingRight: 'env(safe-area-inset-right, 0px)',
      width: '100%',
      maxWidth: '100%',
      minHeight: 0,
      overflow: 'hidden',
    } as unknown as ViewStyle)
  : undefined;

/**
 * Safe Areas completas por CSS para pantallas sin dock inferior (ej. Login).
 */
export const webFullScreenSafeAreaStyle: ViewStyle | undefined = IS_WEB
  ? ({
      paddingTop: 'env(safe-area-inset-top, 0px)',
      paddingBottom: 'env(safe-area-inset-bottom, 0px)',
      paddingLeft: 'env(safe-area-inset-left, 0px)',
      paddingRight: 'env(safe-area-inset-right, 0px)',
      width: '100%',
      maxWidth: '100%',
      minHeight: 0,
      overflow: 'hidden',
    } as unknown as ViewStyle)
  : undefined;

/**
 * Recorte horizontal explícito para ScrollView verticales en Web.
 */
export const webVerticalScrollStyle: ViewStyle | undefined = IS_WEB
  ? ({
      overflowX: 'hidden',
      maxWidth: '100%',
    } as unknown as ViewStyle)
  : undefined;

/**
 * Despeje inferior para ScrollView en móvil Web sobre el dock flotante fijo.
 */
export const webMobileDockScrollPaddingStyle: ViewStyle | undefined = IS_WEB
  ? ({
      paddingBottom: 'calc(124px + env(safe-area-inset-bottom, 0px))',
    } as unknown as ViewStyle)
  : undefined;

/**
 * Padding seguro de backdrop para modales en Web/PWA (evita solapar Dynamic Island / Home Indicator).
 */
export const webModalBackdropSafeStyle: ViewStyle | undefined = IS_WEB
  ? ({
      paddingTop: 'max(20px, env(safe-area-inset-top, 0px))',
      paddingBottom: 'max(20px, env(safe-area-inset-bottom, 0px))',
      paddingLeft: 'max(16px, env(safe-area-inset-left, 0px))',
      paddingRight: 'max(16px, env(safe-area-inset-right, 0px))',
    } as unknown as ViewStyle)
  : undefined;

/**
 * Helper tipado para aplicar estilos CSS exclusivos de Web sin contaminar nativo.
 */
export function webOnlyStyle(
  style: Record<string, unknown>
): ViewStyle | undefined {
  return IS_WEB ? (style as unknown as ViewStyle) : undefined;
}
