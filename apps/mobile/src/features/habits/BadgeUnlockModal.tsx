import React, { useCallback, useEffect, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { RotateCcw, Sparkles, X } from '../../components/icons';
import { LiquidGlassCard } from '../../components/glass/LiquidGlassCard';
import { radii, shadows, spacing, typography } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeContext';
import { AnimatedBadgeMedallion } from './AnimatedBadgeMedallion';
import { BADGE_TIER_META, type HabitBadgeProgress } from './badgesEngine';
import {
  fireWebConfetti,
  subscribeBadgeCelebrations,
  triggerHabitHaptic,
  type BadgeCelebrationEvent,
} from './badgeCelebration';
import { webModalBackdropSafeStyle } from '../../utils/webSafeArea';

interface NativeParticleSpec {
  id: number;
  dx: number;
  dy: number;
  rotate: number;
  size: number;
  delay: number;
  color: string;
}

interface QueuedUnlockItem {
  badge: HabitBadgeProgress;
  isReplay: boolean;
  instanceKey: number;
}

const NATIVE_PARTICLE_ANGLES: ReadonlyArray<{
  dx: number;
  dy: number;
  rot: number;
  size: number;
  delay: number;
}> = [
  { dx: -120, dy: -165, rot: -160, size: 9, delay: 0 },
  { dx: -82, dy: -210, rot: 120, size: 7, delay: 30 },
  { dx: -38, dy: -230, rot: -90, size: 10, delay: 15 },
  { dx: 18, dy: -240, rot: 145, size: 8, delay: 40 },
  { dx: 64, dy: -205, rot: -130, size: 9, delay: 20 },
  { dx: 112, dy: -175, rot: 170, size: 8, delay: 0 },
  { dx: -140, dy: -95, rot: 95, size: 7, delay: 50 },
  { dx: 138, dy: -100, rot: -110, size: 7, delay: 45 },
  { dx: -95, dy: -135, rot: 210, size: 6, delay: 65 },
  { dx: 96, dy: -140, rot: -200, size: 6, delay: 60 },
  { dx: -48, dy: -155, rot: 150, size: 8, delay: 80 },
  { dx: 48, dy: -160, rot: -145, size: 8, delay: 75 },
];

const NativeBurstParticle: React.FC<{ spec: NativeParticleSpec }> = ({ spec }) => {
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = 0;
    progress.value = withDelay(
      spec.delay,
      withTiming(1, {
        duration: 860,
        easing: Easing.out(Easing.cubic),
      })
    );
  }, [progress, spec.delay, spec.id]);

  const animStyle = useAnimatedStyle(() => {
    const p = progress.value;
    const gravityDrop = p * p * 110;
    return {
      opacity: p < 0.72 ? 1 : Math.max(0, (1 - p) / 0.28),
      transform: [
        { translateX: spec.dx * p },
        { translateY: spec.dy * p + gravityDrop },
        { rotate: `${spec.rotate * p}deg` },
        { scale: 1 - p * 0.25 },
      ],
    };
  });

  return (
    <Animated.View
      style={[
        styles.particleDot,
        {
          width: spec.size,
          height: spec.size * 0.65,
          borderRadius: 2,
          backgroundColor: spec.color,
        },
        animStyle,
      ]}
    />
  );
};

const NativeConfettiOverlay: React.FC<{
  burst: BadgeCelebrationEvent | null;
}> = ({ burst }) => {
  const { width, height } = useWindowDimensions();
  const reducedMotion = useReducedMotion();

  if (!burst || Platform.OS === 'web' || reducedMotion) {
    return null;
  }

  const palette = burst.confettiColors;
  const specs: NativeParticleSpec[] = NATIVE_PARTICLE_ANGLES.map((cfg, i) => ({
    id: burst.id * 100 + i,
    dx: cfg.dx,
    dy: cfg.dy,
    rotate: cfg.rot,
    size: cfg.size,
    delay: cfg.delay,
    color: palette[i % palette.length] ?? '#FA6B6B',
  }));

  return (
    <View pointerEvents="none" style={styles.nativeBurstLayer}>
      <View
        style={[
          styles.nativeBurstOrigin,
          { left: width / 2, top: height * 0.56 },
        ]}
      >
        {specs.map((spec) => (
          <NativeBurstParticle key={spec.id} spec={spec} />
        ))}
      </View>
    </View>
  );
};

export const BadgeCelebrationHost: React.FC = () => {
  const { theme, isDark } = useTheme();
  const [queue, setQueue] = useState<QueuedUnlockItem[]>([]);
  const [nativeBurst, setNativeBurst] = useState<BadgeCelebrationEvent | null>(
    null
  );
  const [modalReplayTick, setModalReplayTick] = useState(0);

  useEffect(() => {
    let burstTimer: ReturnType<typeof setTimeout> | null = null;

    const triggerNativeOverlay = (event: BadgeCelebrationEvent) => {
      if (Platform.OS === 'web') return;
      setNativeBurst(event);
      if (burstTimer) clearTimeout(burstTimer);
      burstTimer = setTimeout(() => {
        setNativeBurst(null);
      }, 1050);
    };

    const unsubscribe = subscribeBadgeCelebrations((event) => {
      // Nivel 3 exclusivo: confeti nativo y modal solo al desbloquear insignia
      if (event.kind === 'unlock' && event.newlyUnlocked.length > 0) {
        triggerNativeOverlay(event);

        setQueue((prev) => {
          if (event.isReplay) {
            const items: QueuedUnlockItem[] = event.newlyUnlocked.map(
              (badge, idx) => ({
                badge,
                isReplay: true,
                instanceKey: event.id * 100 + idx,
              })
            );
            return [...items, ...prev.filter((item) => !item.isReplay)];
          }

          const seen = new Set(prev.map((item) => item.badge.id));
          const additions: QueuedUnlockItem[] = event.newlyUnlocked
            .filter((b) => !seen.has(b.id))
            .map((badge, idx) => ({
              badge,
              isReplay: false,
              instanceKey: event.id * 100 + idx,
            }));
          return additions.length > 0 ? [...prev, ...additions] : prev;
        });
      }
    });

    return () => {
      unsubscribe();
      if (burstTimer) clearTimeout(burstTimer);
    };
  }, []);

  const activeItem = queue[0] ?? null;
  const activeBadge = activeItem?.badge ?? null;

  useEffect(() => {
    if (activeItem) {
      setModalReplayTick((prev) => prev + 1);
    }
  }, [activeItem?.instanceKey]);

  const handleDismiss = useCallback(() => {
    setQueue((prev) => prev.slice(1));
  }, []);

  const handleReplayInModal = useCallback(() => {
    if (!activeBadge) return;
    const colors = BADGE_TIER_META[activeBadge.tier].confettiColors;
    setModalReplayTick((prev) => prev + 1);
    triggerHabitHaptic('unlock');
    void fireWebConfetti('unlock', colors);
    if (Platform.OS !== 'web') {
      setNativeBurst({
        id: Date.now(),
        kind: 'unlock',
        newlyUnlocked: [activeBadge],
        confettiColors: colors,
        isReplay: true,
      });
    }
  }, [activeBadge]);

  const activeTierMeta = activeBadge ? BADGE_TIER_META[activeBadge.tier] : null;
  const tierAccentText = activeTierMeta
    ? activeBadge?.tier === 'platinum' && !isDark
      ? theme.textPrimary
      : activeTierMeta.accentColor
    : theme.accentPrimaryLink;

  return (
    <>
      <NativeConfettiOverlay burst={nativeBurst} />

      <Modal
        visible={Boolean(activeItem)}
        transparent
        animationType="fade"
        onRequestClose={handleDismiss}
      >
        {activeItem && activeBadge && activeTierMeta ? (
          <Pressable
            style={[styles.backdrop, webModalBackdropSafeStyle]}
            onPress={handleDismiss}
          >
            <Pressable
              style={styles.sheetWrap}
              onPress={(e) => e.stopPropagation()}
            >
              <LiquidGlassCard
                variant="floating"
                intensity={90}
                style={[styles.card, shadows.floatingDock]}
                contentStyle={styles.cardContent}
              >
                <Pressable
                  onPress={handleDismiss}
                  hitSlop={10}
                  style={styles.closeBtn}
                  accessibilityLabel="Cerrar celebración de insignia"
                >
                  <X size={18} color={theme.textSecondary} strokeWidth={2} />
                </Pressable>

                <View
                  style={[
                    styles.eyebrowPill,
                    {
                      backgroundColor: activeTierMeta.surfaceTint,
                      borderColor: activeTierMeta.borderColor,
                    },
                  ]}
                >
                  <Sparkles size={12} color={tierAccentText} strokeWidth={2} />
                  <Text
                    style={[styles.eyebrowText, { color: tierAccentText }]}
                  >
                    {activeItem.isReplay
                      ? 'INSIGNIA LOGRADA'
                      : 'INSIGNIA DESBLOQUEADA'}{' '}
                    · {activeTierMeta.label.toUpperCase()}
                  </Text>
                </View>

                <Pressable
                  onPress={handleReplayInModal}
                  style={styles.medallionHero}
                  accessibilityLabel="Repetir animación de insignia"
                >
                  <AnimatedBadgeMedallion
                    key={`${activeBadge.id}-${modalReplayTick}`}
                    badge={activeBadge}
                    size={104}
                    celebrate
                    replayTick={modalReplayTick}
                    enableFloat
                    showShimmer
                    showShortTag
                  />
                </Pressable>

                <Text style={[styles.badgeTitle, { color: theme.textPrimary }]}>
                  {activeBadge.title}
                </Text>

                <View
                  style={[
                    styles.conditionPill,
                    {
                      backgroundColor: theme.pillBg,
                      borderColor: theme.glassBorder,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.conditionText,
                      { color: theme.textSecondary },
                    ]}
                  >
                    {activeBadge.conditionLabel}
                  </Text>
                </View>

                <Text
                  style={[styles.badgeDesc, { color: theme.textSecondary }]}
                >
                  “{activeBadge.motivationalPhrase}”
                </Text>

                <View style={styles.actionsStack}>
                  <Pressable
                    onPress={handleReplayInModal}
                    style={({ pressed }) => [
                      styles.replayBtn,
                      {
                        backgroundColor: theme.pillBg,
                        borderColor: theme.glassBorderStrong,
                      },
                      pressed && { opacity: 0.8 },
                    ]}
                  >
                    <RotateCcw
                      size={14}
                      color={theme.textPrimary}
                      strokeWidth={2}
                    />
                    <Text
                      style={[styles.replayText, { color: theme.textPrimary }]}
                    >
                      Repetir animación
                    </Text>
                  </Pressable>

                  <Pressable
                    onPress={handleDismiss}
                    style={({ pressed }) => [
                      styles.ctaBtn,
                      { backgroundColor: theme.accentPrimary },
                      pressed && { opacity: 0.88 },
                    ]}
                  >
                    <Text
                      style={[styles.ctaText, { color: theme.accentPrimaryText }]}
                    >
                      {queue.length > 1
                        ? `Siguiente (${queue.length - 1} más)`
                        : '¡Genial!'}
                    </Text>
                  </Pressable>
                </View>
              </LiquidGlassCard>
            </Pressable>
          </Pressable>
        ) : null}
      </Modal>
    </>
  );
};

const styles = StyleSheet.create({
  nativeBurstLayer: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 200,
  },
  nativeBurstOrigin: {
    position: 'absolute',
    width: 1,
    height: 1,
  },
  particleDot: {
    position: 'absolute',
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.56)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  sheetWrap: {
    width: '100%',
    maxWidth: 380,
  },
  card: {
    borderRadius: radii.xl,
  },
  cardContent: {
    alignItems: 'center',
    paddingTop: spacing.xl,
    paddingBottom: spacing.lg,
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
  },
  closeBtn: {
    position: 'absolute',
    top: spacing.md,
    right: spacing.md,
    padding: 4,
  },
  eyebrowPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  eyebrowText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  medallionHero: {
    marginVertical: spacing.sm,
  },
  badgeTitle: {
    fontSize: 22,
    textAlign: 'center',
    ...typography.cardTitle,
  },
  conditionPill: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  conditionText: {
    fontSize: 11,
    fontWeight: '600',
  },
  badgeDesc: {
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
    maxWidth: 300,
    marginBottom: spacing.xs,
  },
  actionsStack: {
    width: '100%',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  replayBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  replayText: {
    fontSize: 13,
    fontWeight: '600',
  },
  ctaBtn: {
    width: '100%',
    paddingVertical: 12,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaText: {
    fontSize: 14,
    fontWeight: '700',
  },
});

export default BadgeCelebrationHost;
