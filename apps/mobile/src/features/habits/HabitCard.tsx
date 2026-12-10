import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  Calendar,
  Flame,
  Minus,
  PauseCircle,
  Pencil,
  Plus,
  Shield,
  Target,
} from '../../components/icons';
import { iconMetrics, radii, spacing } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeContext';
import { LiquidGlassCard } from '../../components/glass/LiquidGlassCard';
import { resolveHabitIcon } from './habitIcons';
import { TeslaBatteryMeter } from './TeslaBatteryMeter';
import { triggerHabitHaptic } from './badgeCelebration';
import { LiquidShimmerOverlay } from './animations/LiquidShimmerOverlay';
import { AnimatedStrikethroughText } from './animations/AnimatedStrikethroughText';
import { TeslaChargeRing } from './animations/TeslaChargeRing';
import { SpringMorphIcon } from './animations/SpringMorphIcon';
import { LiquidFillButton } from './animations/LiquidFillButton';
import type { EnrichedHabitItem } from './useHabitsManager';

export interface HabitCardProps {
  habit: EnrichedHabitItem;
  availableShields: number;
  onToggleBinary: (habitId: string) => void;
  onOpenDayPicker?: (habitId: string) => void;
  onAdjustQuant: (habitId: string, delta: 1 | -1) => void;
  onToggleShield: (habitId: string) => void;
  onEdit: (habit: EnrichedHabitItem) => void;
}

export const HabitCard: React.FC<HabitCardProps> = ({
  habit,
  availableShields,
  onToggleBinary,
  onOpenDayPicker,
  onAdjustQuant,
  onToggleShield,
  onEdit,
}) => {
  const { theme, isDark } = useTheme();
  const IconComp = resolveHabitIcon(habit.icon);
  const isQuant = habit.habitType === 'quantitative';
  const isDone = habit.completedOnActiveDate;
  const isShielded = habit.shieldedOnActiveDate;
  const isPaused = habit.isPausedOnActiveDate;
  const isRestDay = !habit.isScheduledOnActiveDate && !isPaused;
  const target = Math.max(1, habit.targetPerDay);
  const quantRatio = Math.min(1, Math.max(0, habit.activeCount / target));

  // Paleta confirmada: Titanium + Coral (#FA6B6B) + Esmeralda (#3FB984 / #059669)
  const emeraldColor = isDark ? '#3FB984' : '#059669';
  const emeraldBorder = isDark
    ? 'rgba(63, 185, 132, 0.36)'
    : 'rgba(5, 150, 105, 0.30)';

  const wasDoneRef = useRef(isDone);
  const prevCountRef = useRef(habit.activeCount);
  const [shimmerTick, setShimmerTick] = useState(0);
  const [stepPulseTick, setStepPulseTick] = useState(0);

  // Dispara Escena 1 (Onda de Luz Especular) al pasar a completado
  useEffect(() => {
    if (!wasDoneRef.current && isDone) {
      setShimmerTick((t) => t + 1);
    }
    wasDoneRef.current = isDone;
  }, [isDone]);

  // Dispara pulso elástico en el anillo/ícono al sumar +1 en cuantitativos
  useEffect(() => {
    if (isQuant && habit.activeCount > prevCountRef.current) {
      setStepPulseTick((t) => t + 1);
    }
    prevCountRef.current = habit.activeCount;
  }, [habit.activeCount, isQuant]);

  const canUseShield =
    !isPaused &&
    habit.isScheduledOnActiveDate &&
    !isDone &&
    (isShielded || availableShields > 0);

  const handlePrimaryTap = () => {
    if (isQuant) {
      onAdjustQuant(habit.id, 1);
    } else {
      if (isDone) {
        triggerHabitHaptic('step');
      }
      onToggleBinary(habit.id);
    }
  };

  return (
    <View style={styles.cardShell}>
      <LiquidGlassCard
        noPadding
        style={[
          styles.card,
          isDone && {
            borderColor: emeraldBorder,
          },
        ]}
        contentStyle={[
          styles.row,
          (isPaused || isRestDay) && !isDone && { opacity: 0.72 },
        ]}
      >
        {/* Escena 1: Onda de Luz Especular (Liquid Shimmer / Glass Sweep) */}
        <LiquidShimmerOverlay
          triggerTick={shimmerTick}
          accentColor={emeraldColor}
          borderRadius={radii.md}
        />

        {/* Control Izquierdo: Anillo de Energía (Escena 2) o Llenado Líquido + Morph (Escena 5 + 3) */}
        {isQuant ? (
          <Pressable
            onPress={handlePrimaryTap}
            style={styles.ringBtn}
            accessibilityLabel={`Sumar +1 a ${habit.title}`}
          >
            <TeslaChargeRing
              progress={quantRatio}
              isComplete={isDone}
              size={40}
              strokeWidth={3.2}
              trackColor={theme.pillBg}
              activeColor={theme.accentPrimary}
              completeColor={emeraldColor}
              stepTick={stepPulseTick}
            >
              <SpringMorphIcon
                iconName={habit.icon}
                isActive={isDone}
                pulseTick={stepPulseTick}
                size={16}
                inactiveColor={theme.textPrimary}
                activeColor={emeraldColor}
                strokeWidth={iconMetrics.strokeWidth}
              />
            </TeslaChargeRing>
          </Pressable>
        ) : (
          <LiquidFillButton
            filled={isDone}
            shielded={isShielded}
            iconName={habit.icon}
            size={36}
            borderRadius={11}
            fillColor={emeraldColor}
            shieldBgColor={theme.accentPrimarySoft}
            shieldBorderColor={theme.accentPrimaryBorder}
            shieldIconColor={theme.accentPrimaryLink}
            idleBgColor={theme.inputBg}
            idleBorderColor={theme.glassBorderStrong}
            idleIconColor={theme.textSecondary}
            filledIconColor="#FFFFFF"
            onPress={handlePrimaryTap}
            accessibilityLabel={`Marcar ${habit.title}`}
          />
        )}

        {/* Centro: Título con tachado fluido + Racha discreta + Batería Tesla / Estado */}
        <Pressable onPress={handlePrimaryTap} style={styles.body}>
          <View style={styles.titleLine}>
            {!isQuant ? (
              <AnimatedStrikethroughText
                text={habit.title}
                isStruck={isDone}
                activeColor={theme.textPrimary}
                struckColor={theme.textMuted}
                strikeLineColor={emeraldColor}
                style={styles.title}
                numberOfLines={1}
              />
            ) : (
              <Text
                style={[
                  styles.title,
                  { color: isDone ? emeraldColor : theme.textPrimary },
                ]}
                numberOfLines={1}
              >
                {habit.title}
              </Text>
            )}

            <View style={[styles.streakPill, { backgroundColor: theme.pillBg }]}>
              <Flame size={11} color={theme.accentPrimaryLink} strokeWidth={2.1} />
              <Text
                style={[styles.streakText, { color: theme.textSecondary }]}
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                {habit.computedStreak}d · Récord {habit.computedBestStreak}d
              </Text>
            </View>

            {habit.weeklyProgress.weeklyGoal ? (
              <Pressable
                onPress={() => {
                  if (!isQuant && onOpenDayPicker) {
                    onOpenDayPicker(habit.id);
                  }
                }}
                style={[
                  styles.streakPill,
                  {
                    backgroundColor: habit.weeklyProgress.goalMet
                      ? isDark
                        ? 'rgba(63, 185, 132, 0.16)'
                        : 'rgba(5, 150, 105, 0.12)'
                      : theme.pillBg,
                  },
                ]}
              >
                <Target
                  size={11}
                  color={
                    habit.weeklyProgress.goalMet
                      ? emeraldColor
                      : theme.textSecondary
                  }
                  strokeWidth={2}
                />
                <Text
                  style={[
                    styles.streakText,
                    {
                      color: habit.weeklyProgress.goalMet
                        ? emeraldColor
                        : theme.textSecondary,
                    },
                  ]}
                  numberOfLines={1}
                  ellipsizeMode="tail"
                >
                  Sem {habit.weeklyProgress.completedThisWeek}/
                  {habit.weeklyProgress.weeklyGoal} · {habit.weeklyProgress.weekPoints} pts
                </Text>
              </Pressable>
            ) : null}
          </View>

          {isShielded ? (
            <View style={styles.statusRow}>
              <View
                style={[
                  styles.statusBadge,
                  {
                    backgroundColor: theme.accentPrimarySoft,
                    borderColor: theme.accentPrimaryBorder,
                  },
                ]}
              >
                <Shield size={11} color={theme.accentPrimaryLink} strokeWidth={2.1} />
                <Text
                  style={[styles.statusBadgeText, { color: theme.accentPrimaryLink }]}
                  numberOfLines={1}
                  ellipsizeMode="tail"
                >
                  Escudo de Descanso activo (racha protegida)
                </Text>
              </View>
            </View>
          ) : isPaused ? (
            <View style={styles.statusRow}>
              <View
                style={[
                  styles.statusBadge,
                  {
                    backgroundColor: theme.warningSoft,
                    borderColor: theme.glassBorder,
                  },
                ]}
              >
                <PauseCircle size={11} color={theme.warning} strokeWidth={2} />
                <Text
                  style={[styles.statusBadgeText, { color: theme.warning }]}
                  numberOfLines={1}
                  ellipsizeMode="tail"
                >
                  En pausa {habit.pausedUntil ? `hasta ${habit.pausedUntil}` : ''}
                </Text>
              </View>
            </View>
          ) : isRestDay ? (
            <Text style={[styles.metaText, { color: theme.textMuted }]}>
              Día libre programado · racha intacta
            </Text>
          ) : isQuant ? (
            <TeslaBatteryMeter
              current={habit.activeCount}
              target={target}
              unit={habit.unit}
              isComplete={isDone}
            />
          ) : habit.reminderTime ? (
            <View style={styles.binaryMetaRow}>
              <IconComp size={12} color={theme.textMuted} strokeWidth={1.8} />
              <Text style={[styles.metaText, { color: theme.textSecondary }]}>
                Sugerido {habit.reminderTime}
              </Text>
            </View>
          ) : null}
        </Pressable>

        {/* Controles Derechos: -/+1, Selector semanal, Escudo de Descanso y Editar */}
        <View style={styles.rightControls}>
          {isQuant && !isPaused && !isShielded ? (
            <View style={styles.quantSteps}>
              <Pressable
                onPress={() => {
                  triggerHabitHaptic('step');
                  onAdjustQuant(habit.id, -1);
                }}
                style={[
                  styles.stepBtn,
                  {
                    backgroundColor: theme.pillBg,
                    borderColor: theme.glassBorder,
                  },
                ]}
                accessibilityLabel={`Restar 1 a ${habit.title}`}
              >
                <Minus size={13} color={theme.textSecondary} strokeWidth={2.2} />
              </Pressable>
              <Pressable
                onPress={() => onAdjustQuant(habit.id, 1)}
                style={[
                  styles.stepPlusBtn,
                  {
                    backgroundColor: isDone
                      ? isDark
                        ? 'rgba(63, 185, 132, 0.16)'
                        : 'rgba(5, 150, 105, 0.12)'
                      : theme.accentPrimarySoft,
                    borderColor: isDone
                      ? emeraldBorder
                      : theme.accentPrimaryBorder,
                  },
                ]}
                accessibilityLabel={`Sumar 1 a ${habit.title}`}
              >
                <Plus
                  size={12}
                  color={isDone ? emeraldColor : theme.accentPrimaryLink}
                  strokeWidth={2.3}
                />
                <Text
                  style={[
                    styles.stepPlusText,
                    { color: isDone ? emeraldColor : theme.accentPrimaryLink },
                  ]}
                >
                  1
                </Text>
              </Pressable>
            </View>
          ) : null}

          {!isQuant && onOpenDayPicker ? (
            <Pressable
              onPress={() => onOpenDayPicker(habit.id)}
              hitSlop={6}
              style={[
                styles.iconActionBtn,
                {
                  backgroundColor: theme.pillBg,
                  borderColor: theme.glassBorder,
                },
              ]}
              accessibilityLabel={`Registrar otros días de la semana para ${habit.title}`}
            >
              <Calendar size={14} color={theme.textSecondary} strokeWidth={1.9} />
            </Pressable>
          ) : null}

          {(canUseShield || isShielded) && (
            <Pressable
              onPress={() => {
                triggerHabitHaptic('step');
                onToggleShield(habit.id);
              }}
              style={[
                styles.iconActionBtn,
                {
                  backgroundColor: isShielded
                    ? theme.accentPrimary
                    : theme.pillBg,
                  borderColor: isShielded
                    ? theme.accentPrimary
                    : theme.glassBorder,
                },
              ]}
              accessibilityLabel={
                isShielded ? 'Quitar Escudo de Descanso' : 'Usar Escudo de Descanso'
              }
            >
              <Shield
                size={14}
                color={isShielded ? theme.accentPrimaryText : theme.textSecondary}
                strokeWidth={2}
              />
            </Pressable>
          )}

          <Pressable
            onPress={() => onEdit(habit)}
            hitSlop={8}
            style={[
              styles.iconActionBtn,
              {
                backgroundColor: theme.pillBg,
                borderColor: 'transparent',
              },
            ]}
            accessibilityLabel={`Editar ${habit.title}`}
          >
            <Pencil size={14} color={theme.textSecondary} strokeWidth={1.9} />
          </Pressable>
        </View>
      </LiquidGlassCard>
    </View>
  );
};

const styles = StyleSheet.create({
  cardShell: {
    position: 'relative',
  },
  card: {
    borderRadius: radii.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: 13,
    gap: spacing.md,
    position: 'relative',
    overflow: 'hidden',
  },
  ringBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  body: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  titleLine: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.xs,
    minWidth: 0,
  },
  title: {
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.2,
    flexShrink: 1,
    minWidth: 0,
  },
  streakPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: radii.pill,
    maxWidth: '100%',
    flexShrink: 1,
    overflow: 'hidden',
  },
  streakText: {
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
    minWidth: 0,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 0,
    maxWidth: '100%',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    maxWidth: '100%',
    flexShrink: 1,
    overflow: 'hidden',
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    flexShrink: 1,
    minWidth: 0,
  },
  binaryMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minWidth: 0,
  },
  metaText: {
    fontSize: 12,
    fontWeight: '500',
    flexShrink: 1,
    minWidth: 0,
  },
  rightControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  quantSteps: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
  },
  stepBtn: {
    width: 28,
    height: 28,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  stepPlusBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 1,
    height: 28,
    paddingHorizontal: 8,
    borderRadius: 9,
    borderWidth: 1,
    flexShrink: 0,
  },
  stepPlusText: {
    fontSize: 12,
    fontWeight: '700',
  },
  iconActionBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
});

export default HabitCard;
