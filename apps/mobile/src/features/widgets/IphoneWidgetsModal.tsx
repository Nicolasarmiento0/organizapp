import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Calendar,
  Check,
  CheckSquare,
  Copy,
  FileText,
  Plus,
  Sparkles,
  Trash2,
  X,
} from '../../components/icons';
import { LiquidGlassCard } from '../../components/glass/LiquidGlassCard';
import { API_BASE_URL } from '../../services/authClient';
import {
  createWidgetToken,
  listWidgetTokens,
  revokeWidgetToken,
  type WidgetTokenSummary,
} from '../../services/widgetApi';
import { copyTextToClipboard } from '../../utils/clipboard';
import {
  iconMetrics,
  radii,
  shadows,
  spacing,
  typography,
} from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeContext';
import {
  buildCalendarMonthScriptableCode,
  buildHabitsScriptableCode,
  DEFAULT_HABIT_SHORTCUT_NAME,
  DEFAULT_NOTE_SHORTCUT_NAME,
} from './scriptableTemplates';
import { webModalBackdropSafeStyle } from '../../utils/webSafeArea';

export interface IphoneWidgetsModalProps {
  visible: boolean;
  onClose: () => void;
}

function resolveBrowserTimezone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && tz.includes('/')) return tz;
  } catch {
    // fallback
  }
  return 'America/Santiago';
}

function formatShortTimestamp(ms: number | null): string {
  if (!ms) return 'Sin uso aún';
  try {
    return new Date(ms).toLocaleDateString('es-ES', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return 'Reciente';
  }
}

export const IphoneWidgetsModal: React.FC<IphoneWidgetsModalProps> = ({
  visible,
  onClose,
}) => {
  const { theme, isDark } = useTheme();
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const [tokens, setTokens] = useState<WidgetTokenSummary[]>([]);
  const [loadingTokens, setLoadingTokens] = useState(false);
  const [creatingToken, setCreatingToken] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [tokenLabel, setTokenLabel] = useState('iPhone');
  const [freshToken, setFreshToken] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [copiedFeedback, setCopiedFeedback] = useState<string | null>(null);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const timezone = useMemo(() => resolveBrowserTimezone(), []);
  const cleanApiBase = useMemo(() => API_BASE_URL.replace(/\/+$/, ''), []);

  const showCopied = useCallback((msg: string) => {
    if (feedbackTimerRef.current) {
      clearTimeout(feedbackTimerRef.current);
    }
    setCopiedFeedback(msg);
    feedbackTimerRef.current = setTimeout(() => {
      setCopiedFeedback(null);
      feedbackTimerRef.current = null;
    }, 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const refreshTokens = useCallback(async () => {
    setLoadingTokens(true);
    setErrorText(null);
    const res = await listWidgetTokens();
    setTokens(res.tokens);
    if (res.error) {
      setErrorText(res.error);
    }
    setLoadingTokens(false);
  }, []);

  useEffect(() => {
    if (visible) {
      void refreshTokens();
    }
  }, [visible, refreshTokens]);

  const handleCreateToken = async () => {
    if (creatingToken) return;
    setCreatingToken(true);
    setErrorText(null);
    const res = await createWidgetToken(tokenLabel.trim() || 'iPhone Widgets');
    if (res.error || !res.token || !res.record) {
      setErrorText(res.error || 'No se pudo generar el token.');
    } else {
      setFreshToken(res.token);
      setTokens((prev) => [res.record!, ...prev]);
      showCopied('Token generado e inyectado en los scripts');
    }
    setCreatingToken(false);
  };

  const handleRevokeToken = async (tokenId: string) => {
    if (revokingId) return;
    setRevokingId(tokenId);
    setErrorText(null);
    const res = await revokeWidgetToken(tokenId);
    if (res.ok) {
      setTokens((prev) => prev.filter((t) => t.id !== tokenId));
      showCopied('Token revocado');
    } else {
      setErrorText(res.error || 'No se pudo revocar el token.');
    }
    setRevokingId(null);
  };

  const handleCopyText = async (value: string, successLabel: string) => {
    const ok = await copyTextToClipboard(value);
    showCopied(ok ? successLabel : 'No se pudo copiar al portapapeles');
  };

  const handleCopyCalendarScript = () => {
    const code = buildCalendarMonthScriptableCode({
      apiBaseUrl: cleanApiBase,
      widgetToken: freshToken || 'PEGA_AQUI_TU_WIDGET_TOKEN',
      timezone,
    });
    void handleCopyText(
      code,
      freshToken
        ? 'Script Calendario Mensual copiado (con tu token)'
        : 'Script copiado (recuerda pegar tu token)'
    );
  };

  const handleCopyHabitsScript = () => {
    const code = buildHabitsScriptableCode({
      apiBaseUrl: cleanApiBase,
      widgetToken: freshToken || 'PEGA_AQUI_TU_WIDGET_TOKEN',
      shortcutName: DEFAULT_HABIT_SHORTCUT_NAME,
      timezone,
    });
    void handleCopyText(
      code,
      freshToken
        ? 'Script Hábitos Hoy copiado (con tu token)'
        : 'Script copiado (recuerda pegar tu token)'
    );
  };

  const topBackdropPad = Math.max(insets.top + 8, spacing.md);
  const bottomBackdropPad = Math.max(
    insets.bottom + 8,
    Platform.OS === 'ios' ? spacing.xl : spacing.lg
  );
  const availableViewportHeight = Math.max(
    320,
    windowHeight - topBackdropPad - bottomBackdropPad - 12
  );
  const maxModalHeight = Math.min(
    Math.round(windowHeight * 0.88),
    availableViewportHeight
  );
  const headerAndBannerReserve =
    (copiedFeedback ? 48 : 0) + (errorText ? 48 : 0) + 108;
  const scrollMaxHeight = Math.max(180, maxModalHeight - headerAndBannerReserve);

  const authHeaderValue = `Bearer ${freshToken || 'PEGA_AQUI_TU_WIDGET_TOKEN'}`;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        enabled={Platform.OS !== 'web'}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={[
          styles.backdrop,
          {
            paddingTop: topBackdropPad,
            paddingBottom: bottomBackdropPad,
            backgroundColor: isDark
              ? 'rgba(5, 7, 10, 0.78)'
              : 'rgba(15, 17, 21, 0.34)',
          },
          webModalBackdropSafeStyle,
        ]}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <LiquidGlassCard
          variant="floating"
          intensity={88}
          style={[styles.sheetContainer, { maxHeight: maxModalHeight }]}
          contentStyle={styles.sheetContent}
        >
          {/* Header */}
          <View style={styles.headerRow}>
            <View style={styles.headerTitleGroup}>
              <View
                style={[
                  styles.headerBadge,
                  {
                    backgroundColor: theme.accentPrimarySoft,
                    borderColor: theme.accentPrimaryBorder,
                  },
                ]}
              >
                <Sparkles
                  size={16}
                  color={theme.accentPrimaryLink}
                  strokeWidth={2}
                />
              </View>
              <View style={styles.headerTextCol}>
                <Text style={[styles.headerTitle, { color: theme.textPrimary }]}>
                  Widgets iPhone ($0 USD)
                </Text>
                <Text style={[styles.headerSub, { color: theme.textSecondary }]}>
                  Scriptable + Atajos de iOS conectados a D1
                </Text>
              </View>
            </View>
            <Pressable
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: theme.pillBg }]}
              hitSlop={10}
            >
              <X
                size={17}
                color={theme.textSecondary}
                strokeWidth={iconMetrics.strokeWidth}
              />
            </Pressable>
          </View>

          {copiedFeedback ? (
            <View
              style={[
                styles.feedbackBanner,
                {
                  backgroundColor: theme.successSoft,
                  borderColor: theme.glassBorder,
                },
              ]}
            >
              <Check size={14} color={theme.success} strokeWidth={2.5} />
              <Text style={[styles.feedbackText, { color: theme.success }]}>
                {copiedFeedback}
              </Text>
            </View>
          ) : null}

          {errorText ? (
            <View
              style={[
                styles.feedbackBanner,
                {
                  backgroundColor: theme.dangerSoft,
                  borderColor: theme.glassBorder,
                },
              ]}
            >
              <Text style={[styles.feedbackText, { color: theme.danger }]}>
                {errorText}
              </Text>
            </View>
          ) : null}

          <ScrollView
            style={[styles.scrollView, { maxHeight: scrollMaxHeight }]}
            showsVerticalScrollIndicator
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.scrollBody}
          >
            {/* PASO 1: Token personal de larga duración */}
            <View
              style={[
                styles.sectionCard,
                {
                  backgroundColor: theme.cardElevated,
                  borderColor: theme.glassBorder,
                },
              ]}
            >
              <Text style={[styles.sectionKicker, { color: theme.accentPrimaryLink }]}>
                PASO 1 · TOKEN DE ACCESO
              </Text>
              <Text style={[styles.sectionDesc, { color: theme.textSecondary }]}>
                Genera un token exclusivo para tus widgets. No expira al cerrar sesión en web y puedes revocarlo cuando quieras.
              </Text>

              <View style={styles.tokenCreateRow}>
                <TextInput
                  value={tokenLabel}
                  onChangeText={setTokenLabel}
                  placeholder="Nombre (ej. iPhone de Nico)"
                  placeholderTextColor={theme.textMuted}
                  style={[
                    styles.tokenInput,
                    {
                      backgroundColor: theme.inputBg,
                      borderColor: theme.glassBorder,
                      color: theme.textPrimary,
                    },
                  ]}
                />
                <Pressable
                  onPress={() => void handleCreateToken()}
                  disabled={creatingToken}
                  style={({ pressed }) => [
                    styles.primaryBtn,
                    { backgroundColor: theme.accentPrimary },
                    (pressed || creatingToken) && { opacity: 0.8 },
                  ]}
                >
                  {creatingToken ? (
                    <ActivityIndicator size="small" color={theme.accentPrimaryText} />
                  ) : (
                    <>
                      <Plus
                        size={14}
                        color={theme.accentPrimaryText}
                        strokeWidth={2.4}
                      />
                      <Text
                        style={[
                          styles.primaryBtnText,
                          { color: theme.accentPrimaryText },
                        ]}
                        numberOfLines={1}
                        ellipsizeMode="tail"
                      >
                        Generar
                      </Text>
                    </>
                  )}
                </Pressable>
              </View>

              {freshToken ? (
                <View
                  style={[
                    styles.freshTokenBox,
                    {
                      backgroundColor: theme.accentPrimarySoft,
                      borderColor: theme.accentPrimaryBorder,
                    },
                  ]}
                >
                  <View style={styles.freshTokenHeader}>
                    <Text
                      style={[
                        styles.freshTokenTitle,
                        { color: theme.accentPrimaryLink },
                      ]}
                    >
                      Token listo (ya inyectado en los scripts de abajo)
                    </Text>
                    <Pressable
                      onPress={() =>
                        void handleCopyText(freshToken, 'Token copiado')
                      }
                      style={[
                        styles.smallCopyBtn,
                        { backgroundColor: theme.card },
                      ]}
                    >
                      <Copy
                        size={12}
                        color={theme.accentPrimaryLink}
                        strokeWidth={2}
                      />
                      <Text
                        style={[
                          styles.smallCopyText,
                          { color: theme.accentPrimaryLink },
                        ]}
                        numberOfLines={1}
                        ellipsizeMode="tail"
                      >
                        Copiar
                      </Text>
                    </Pressable>
                  </View>
                  <Text
                    style={[styles.monoSnippet, { color: theme.textPrimary }]}
                    selectable
                    numberOfLines={2}
                  >
                    {freshToken}
                  </Text>
                </View>
              ) : null}

              {/* Lista de tokens activos */}
              {loadingTokens ? (
                <ActivityIndicator size="small" color={theme.textSecondary} />
              ) : tokens.length > 0 ? (
                <View style={styles.tokensList}>
                  {tokens.map((item) => (
                    <View
                      key={item.id}
                      style={[
                        styles.tokenItemRow,
                        {
                          backgroundColor: theme.inputBg,
                          borderColor: theme.glassBorder,
                        },
                      ]}
                    >
                      <View style={styles.tokenItemInfo}>
                        <Text
                          style={[
                            styles.tokenItemName,
                            { color: theme.textPrimary },
                          ]}
                          numberOfLines={1}
                        >
                          {item.name}{' '}
                          <Text style={{ color: theme.textMuted }}>
                            ({item.tokenPrefix}…)
                          </Text>
                        </Text>
                        <Text
                          style={[
                            styles.tokenItemMeta,
                            { color: theme.textSecondary },
                          ]}
                        >
                          Último uso: {formatShortTimestamp(item.lastUsedAt)}
                        </Text>
                      </View>
                      <Pressable
                        onPress={() => void handleRevokeToken(item.id)}
                        disabled={revokingId === item.id}
                        hitSlop={8}
                        style={[
                          styles.revokeBtn,
                          { backgroundColor: theme.dangerSoft },
                        ]}
                        accessibilityLabel={`Revocar token ${item.name}`}
                      >
                        <Trash2 size={13} color={theme.danger} strokeWidth={2} />
                      </Pressable>
                    </View>
                  ))}
                </View>
              ) : (
                <Text style={[styles.emptyHint, { color: theme.textMuted }]}>
                  Aún no has creado un token de widgets. Toca “Generar” arriba.
                </Text>
              )}
            </View>

            {/* PASO 2: Scripts de Scriptable */}
            <View
              style={[
                styles.sectionCard,
                {
                  backgroundColor: theme.cardElevated,
                  borderColor: theme.glassBorder,
                },
              ]}
            >
              <Text style={[styles.sectionKicker, { color: theme.accentPrimaryLink }]}>
                PASO 2 · SCRIPTABLE (CALENDARIO Y HÁBITOS)
              </Text>
              <Text style={[styles.sectionDesc, { color: theme.textSecondary }]}>
                Instala la app gratuita <Text style={{ fontWeight: '700' }}>Scriptable</Text> en tu iPhone, crea un script nuevo por cada widget y pega el código copiado aquí.
              </Text>

              {/* Widget 1: Calendario Mensual */}
              <View
                style={[
                  styles.widgetItemCard,
                  {
                    backgroundColor: theme.inputBg,
                    borderColor: theme.glassBorder,
                  },
                ]}
              >
                <View style={styles.widgetItemTop}>
                  <Calendar size={16} color={theme.accentPrimaryLink} strokeWidth={2} />
                  <View style={styles.widgetItemTextCol}>
                    <Text style={[styles.widgetItemTitle, { color: theme.textPrimary }]}>
                      1. Vista Mensual Calendario
                    </Text>
                    <Text style={[styles.widgetItemSub, { color: theme.textSecondary }]}>
                      Grilla mensual 6×7 + turnos, Universidad (cierres) y recordatorios · Recomendado: Grande
                    </Text>
                  </View>
                </View>
                <Pressable
                  onPress={handleCopyCalendarScript}
                  style={({ pressed }) => [
                    styles.copyActionBtn,
                    {
                      backgroundColor: theme.card,
                      borderColor: theme.glassBorderStrong,
                    },
                    pressed && { opacity: 0.82 },
                  ]}
                >
                  <Copy size={13} color={theme.textPrimary} strokeWidth={2} />
                  <Text
                    style={[styles.copyActionText, { color: theme.textPrimary }]}
                    numberOfLines={1}
                    ellipsizeMode="tail"
                  >
                    Copiar script Calendario Mensual
                  </Text>
                </Pressable>
              </View>

              {/* Widget 3: Hábitos de Hoy */}
              <View
                style={[
                  styles.widgetItemCard,
                  {
                    backgroundColor: theme.inputBg,
                    borderColor: theme.glassBorder,
                  },
                ]}
              >
                <View style={styles.widgetItemTop}>
                  <CheckSquare size={16} color="#059669" strokeWidth={2} />
                  <View style={styles.widgetItemTextCol}>
                    <Text style={[styles.widgetItemTitle, { color: theme.textPrimary }]}>
                      3. Hábitos de Hoy (1 toque)
                    </Text>
                    <Text style={[styles.widgetItemSub, { color: theme.textSecondary }]}>
                      Barra de progreso, rachas y toque directo al Atajo “{DEFAULT_HABIT_SHORTCUT_NAME}” · Recomendado: Mediano
                    </Text>
                  </View>
                </View>
                <Pressable
                  onPress={handleCopyHabitsScript}
                  style={({ pressed }) => [
                    styles.copyActionBtn,
                    {
                      backgroundColor: theme.card,
                      borderColor: theme.glassBorderStrong,
                    },
                    pressed && { opacity: 0.82 },
                  ]}
                >
                  <Copy size={13} color={theme.textPrimary} strokeWidth={2} />
                  <Text
                    style={[styles.copyActionText, { color: theme.textPrimary }]}
                    numberOfLines={1}
                    ellipsizeMode="tail"
                  >
                    Copiar script Hábitos Hoy
                  </Text>
                </Pressable>
              </View>
            </View>

            {/* PASO 3: Atajos de iOS (Nueva Nota + Marcar Hábito) */}
            <View
              style={[
                styles.sectionCard,
                {
                  backgroundColor: theme.cardElevated,
                  borderColor: theme.glassBorder,
                },
              ]}
            >
              <Text style={[styles.sectionKicker, { color: theme.accentPrimaryLink }]}>
                PASO 3 · ATAJOS DE iOS (SHORTCUTS)
              </Text>
              <Text style={[styles.sectionDesc, { color: theme.textSecondary }]}>
                En la app <Text style={{ fontWeight: '700' }}>Atajos</Text> del iPhone crea estos 2 atajos y agrégalos como widgets en tu Pantalla de Inicio o Pantalla de Bloqueo.
              </Text>

              {/* Header Authorization copiable */}
              <View
                style={[
                  styles.endpointRow,
                  {
                    backgroundColor: theme.inputBg,
                    borderColor: theme.glassBorder,
                  },
                ]}
              >
                <View style={styles.endpointTextCol}>
                  <Text style={[styles.endpointLabel, { color: theme.textMuted }]}>
                    HEADER Authorization (para ambos atajos)
                  </Text>
                  <Text
                    style={[styles.monoSnippet, { color: theme.textPrimary }]}
                    numberOfLines={1}
                  >
                    {authHeaderValue}
                  </Text>
                </View>
                <Pressable
                  onPress={() =>
                    void handleCopyText(authHeaderValue, 'Header Authorization copiado')
                  }
                  style={[styles.smallCopyBtn, { backgroundColor: theme.card }]}
                >
                  <Copy size={12} color={theme.textPrimary} strokeWidth={2} />
                  <Text
                    style={[styles.smallCopyText, { color: theme.textPrimary }]}
                    numberOfLines={1}
                    ellipsizeMode="tail"
                  >
                    Copiar
                  </Text>
                </Pressable>
              </View>

              {/* Atajo Nueva Nota */}
              <View
                style={[
                  styles.widgetItemCard,
                  {
                    backgroundColor: theme.inputBg,
                    borderColor: theme.glassBorder,
                  },
                ]}
              >
                <View style={styles.widgetItemTop}>
                  <FileText size={16} color={theme.accentPrimaryLink} strokeWidth={2} />
                  <View style={styles.widgetItemTextCol}>
                    <Text style={[styles.widgetItemTitle, { color: theme.textPrimary }]}>
                      2. Atajo “{DEFAULT_NOTE_SHORTCUT_NAME}”
                    </Text>
                    <Text style={[styles.widgetItemSub, { color: theme.textSecondary }]}>
                      1) Solicitar entrada (Texto) · 2) Obtener contenido de URL (POST JSON con clave “text”) · 3) Mostrar notificación con “message”.
                    </Text>
                  </View>
                </View>
                <Pressable
                  onPress={() =>
                    void handleCopyText(
                      `${cleanApiBase}/api/widgets/notes`,
                      'URL Nueva Nota copiada'
                    )
                  }
                  style={[
                    styles.copyActionBtn,
                    {
                      backgroundColor: theme.card,
                      borderColor: theme.glassBorderStrong,
                    },
                  ]}
                >
                  <Copy size={13} color={theme.textPrimary} strokeWidth={2} />
                  <Text
                    style={[styles.copyActionText, { color: theme.textPrimary }]}
                    numberOfLines={1}
                    ellipsizeMode="tail"
                  >
                    Copiar URL POST /api/widgets/notes
                  </Text>
                </Pressable>
              </View>

              {/* Atajo Marcar Hábito */}
              <View
                style={[
                  styles.widgetItemCard,
                  {
                    backgroundColor: theme.inputBg,
                    borderColor: theme.glassBorder,
                  },
                ]}
              >
                <View style={styles.widgetItemTop}>
                  <CheckSquare size={16} color="#059669" strokeWidth={2} />
                  <View style={styles.widgetItemTextCol}>
                    <Text style={[styles.widgetItemTitle, { color: theme.textPrimary }]}>
                      3b. Atajo “{DEFAULT_HABIT_SHORTCUT_NAME}”
                    </Text>
                    <Text style={[styles.widgetItemSub, { color: theme.textSecondary }]}>
                      Si recibe entrada (desde Scriptable) envía POST con “habitId”; si se abre directo, lista los hábitos con GET y envía “habitTitle”.
                    </Text>
                  </View>
                </View>
                <View style={styles.dualCopyRow}>
                  <Pressable
                    onPress={() =>
                      void handleCopyText(
                        `${cleanApiBase}/api/widgets/habits/today?tz=${encodeURIComponent(timezone)}`,
                        'URL GET hábitos copiada'
                      )
                    }
                    style={[
                      styles.copyActionBtn,
                      styles.flexBtn,
                      {
                        backgroundColor: theme.card,
                        borderColor: theme.glassBorderStrong,
                      },
                    ]}
                  >
                    <Copy size={12} color={theme.textPrimary} strokeWidth={2} />
                    <Text
                      style={[styles.copyActionText, { color: theme.textPrimary }]}
                      numberOfLines={1}
                      ellipsizeMode="tail"
                    >
                      Copiar GET hoy
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() =>
                      void handleCopyText(
                        `${cleanApiBase}/api/widgets/habits/toggle`,
                        'URL POST toggle copiada'
                      )
                    }
                    style={[
                      styles.copyActionBtn,
                      styles.flexBtn,
                      {
                        backgroundColor: theme.card,
                        borderColor: theme.glassBorderStrong,
                      },
                    ]}
                  >
                    <Copy size={12} color={theme.textPrimary} strokeWidth={2} />
                    <Text
                      style={[styles.copyActionText, { color: theme.textPrimary }]}
                      numberOfLines={1}
                      ellipsizeMode="tail"
                    >
                      Copiar POST marcar
                    </Text>
                  </Pressable>
                </View>
              </View>
            </View>
          </ScrollView>
        </LiquidGlassCard>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: Platform.OS === 'web' ? 'center' : 'flex-end',
    paddingHorizontal: spacing.md,
  },
  sheetContainer: {
    width: '100%',
    maxWidth: 540,
    maxHeight: '88%',
    alignSelf: 'center',
    borderRadius: radii.xl,
    ...shadows.modal,
  },
  sheetContent: {
    padding: spacing.lg,
    gap: spacing.sm,
  },
  scrollView: {
    flexShrink: 1,
    minHeight: 0,
    ...(Platform.OS === 'web'
      ? ({
          overflowX: 'hidden',
          overflowY: 'auto',
          maxWidth: '100%',
          WebkitOverflowScrolling: 'touch',
          touchAction: 'pan-y',
          overscrollBehaviorY: 'contain',
        } as unknown as ViewStyle)
      : null),
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  headerTitleGroup: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minWidth: 0,
  },
  headerBadge: {
    width: 34,
    height: 34,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  headerTextCol: {
    flex: 1,
    minWidth: 0,
  },
  headerTitle: {
    fontSize: 16,
    ...typography.cardTitle,
  },
  headerSub: {
    fontSize: 12,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  feedbackBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
  },
  feedbackText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
  },
  scrollBody: {
    gap: spacing.md,
    paddingBottom: spacing.xl,
  },
  sectionCard: {
    borderWidth: 1,
    borderRadius: radii.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  sectionKicker: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  sectionDesc: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  tokenCreateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  tokenInput: {
    flex: 1,
    minWidth: 0,
    height: 38,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: 11,
    fontSize: Platform.OS === 'web' ? 16 : 13,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 38,
    paddingHorizontal: 14,
    borderRadius: radii.md,
    flexShrink: 0,
    minWidth: 0,
    maxWidth: '100%',
    overflow: 'hidden',
  },
  primaryBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    flexShrink: 1,
    minWidth: 0,
  },
  freshTokenBox: {
    borderWidth: 1,
    borderRadius: radii.md,
    padding: 10,
    gap: 6,
  },
  freshTokenHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  freshTokenTitle: {
    flex: 1,
    minWidth: 0,
    fontSize: 11.5,
    fontWeight: '700',
  },
  monoSnippet: {
    fontSize: 11,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  tokensList: {
    gap: 6,
  },
  tokenItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  tokenItemInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  tokenItemName: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  tokenItemMeta: {
    fontSize: 11,
  },
  revokeBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  emptyHint: {
    fontSize: 11.5,
  },
  widgetItemCard: {
    borderWidth: 1,
    borderRadius: radii.md,
    padding: 10,
    gap: 8,
  },
  widgetItemTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  widgetItemTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  widgetItemTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  widgetItemSub: {
    fontSize: 11.5,
    lineHeight: 16,
  },
  copyActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: 11,
    paddingVertical: 8,
    minWidth: 0,
    maxWidth: '100%',
    overflow: 'hidden',
  },
  copyActionText: {
    fontSize: 12,
    fontWeight: '600',
    flexShrink: 1,
    minWidth: 0,
  },
  dualCopyRow: {
    flexDirection: 'row',
    gap: 8,
  },
  flexBtn: {
    flex: 1,
    minWidth: 0,
  },
  endpointRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: radii.md,
    padding: 9,
  },
  endpointTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  endpointLabel: {
    fontSize: 9.5,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  smallCopyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: radii.pill,
    flexShrink: 0,
    minWidth: 0,
    maxWidth: '100%',
    overflow: 'hidden',
  },
  smallCopyText: {
    fontSize: 11,
    fontWeight: '700',
    flexShrink: 1,
    minWidth: 0,
  },
});

export default IphoneWidgetsModal;
