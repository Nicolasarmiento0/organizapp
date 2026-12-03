import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Calendar } from '../../components/icons';
import { radii, spacing } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeContext';
import { triggerHabitHaptic } from './badgeCelebration';
import { LiquidShimmerOverlay } from './animations/LiquidShimmerOverlay';
import { AnimatedStrikethroughText } from './animations/AnimatedStrikethroughText';
import { LiquidFillButton } from './animations/LiquidFillButton';
import { TeslaChargeRing } from './animations/TeslaChargeRing';
import { SpringMorphIcon } from './animations/SpringMorphIcon';
import type { EnrichedHabitItem } from './useHabitsManager';

export interface DashboardHabitMiniRowProps {
  habit: EnrichedHabitItem;
  onQuickTap: (habitId: string) => void;
  onOpenDayPicker: (habitId: string) => void;
}

export const DashboardHabitMiniRow: React.FC<DashboardHabitMiniRowProps> = ({
  habit,
  onQuickTap,
  onOpenDayPicker,
}) => {
  const { theme, isDark } = useTheme();
  const isQuant = habit.habitType === 'quantitative';
  const done = habit.completedOnActiveDate;
  const target = Math.max(1, habit.targetPerDay);
  const ratio = Math.min(1, Math.max(0, habit.activeCount / target));

  const emeraldColor = isDark ? '#3FB984' : '#059669';
  const emeraldBorder = isDark
    ? 'rgba(63, 185, 132, 0.38)'
    : 'rgba(5, 150, 105, 0.30)';

  const wasDoneRef = useRef(done);
  const prevCountRef = useRef(habit.activeCount);
  const [shimmerTick, setShimmerTick] = useState(0);
  const [stepPulseTick, setStepPulseTick] = useState(0);

  useEffect(() => {
    if (!wasDoneRef.current && done) {
      setShimmerTick((t) => t + 1);
    }
    wasDoneRef.current = done;
  }, [done]);

  useEffect(() => {
    if (isQuant && habit.activeCount > prevCountRef.current) {
      setStepPulseTick((t) => t + 1);
    }
    prevCountRef.current = habit.activeCount;
  }, [habit.activeCount, isQuant]);

  const handlePrimaryTap = () => {
    if (!isQuant && done) {
      triggerHabitHaptic('step');
    }
    onQuickTap(habit.id);
  };

  return (
    <View
      style={[
        styles.row,
        {
          backgroundColor: theme.cardElevated,
          borderColor: done ? emeraldBorder : theme.glassBorder,
        },
      ]}
    >
      <LiquidShimmerOverlay
        triggerTick={shimmerTick}
        accentColor={emeraldColor}
        borderRadius={radii.md}
      />

      {isQuant ? (
        <Pressable
          onPress={handlePrimaryTap}
          accessibilityLabel={`Sumar +1 a ${habit.title}`}
        >
          <TeslaChargeRing
            progress={ratio}
            isComplete={done}
            size={30}
            strokeWidth={2.6}
            trackColor={theme.pillBg}
            activeColor={theme.accentPrimary}
            completeColor={emeraldColor}
            stepTick={stepPulseTick}
          >
            <SpringMorphIcon
              iconName={habit.icon}
              isActive={done}
              pulseTick={stepPulseTick}
              size={13}
              inactiveColor={theme.textSecondary}
              activeColor={emeraldColor}
              strokeWidth={1.7}
            />
          </TeslaChargeRing>
        </Pressable>
      ) : (
        <LiquidFillButton
          filled={done}
          shielded={habit.shieldedOnActiveDate}
          iconName={habit.icon}
          size={28}
          borderRadius={9}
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

      <Pressable onPress={handlePrimaryTap} style={styles.titlePress}>
        {!isQuant ? (
          <AnimatedStrikethroughText
            text={habit.title}
            isStruck={done}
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
              { color: done ? emeraldColor : theme.textPrimary },
            ]}
            numberOfLines={1}
          >
            {habit.title}
          </Text>
        )}
      </Pressable>

      <Text
        style={[
          styles.metaText,
          { color: done ? emeraldColor : theme.accentPrimaryLink },
        ]}
      >
        {isQuant
          ? `${habit.activeCount}/${target}`
          : habit.weeklyProgress.weeklyGoal
            ? `${habit.weeklyProgress.completedThisWeek}/${habit.weeklyProgress.weeklyGoal} sem`
            : `${habit.computedStreak}d`}
      </Text>

      {!isQuant ? (
        <Pressable
          onPress={() => onOpenDayPicker(habit.id)}
          hitSlop={6}
          style={[
            styles.calBtn,
            { backgroundColor: theme.pillBg, borderColor: theme.glassBorder },
          ]}
          accessibilityLabel={`Elegir días de la semana para ${habit.title}`}
        >
          <Calendar size={12} color={theme.textSecondary} strokeWidth={1.9} />
        </Pressable>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 9,
    borderRadius: radii.md,
    borderWidth: 1,
    position: 'relative',
    overflow: 'hidden',
  },
  titlePress: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 13.5,
    fontWeight: '600',
    letterSpacing: -0.15,
  },
  metaText: {
    fontSize: 11.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  calBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default DashboardHabitMiniRow;
