import {
  Activity,
  ActivityOutline,
  BookOpen,
  BookOpenOutline,
  Brain,
  BrainOutline,
  Coffee,
  CoffeeOutline,
  Droplets,
  DropletsOutline,
  Dumbbell,
  DumbbellOutline,
  Flame,
  FlameOutline,
  Heart,
  HeartOutline,
  Moon,
  MoonOutline,
  Sparkles,
  SparklesOutline,
  Target,
  TargetOutline,
  Zap,
  ZapOutline,
  type AppIcon,
} from '../../components/icons';

export interface HabitIconOption {
  name: string;
  label: string;
  icon: AppIcon;
  outlineIcon: AppIcon;
}

export interface HabitIconPair {
  filled: AppIcon;
  linear: AppIcon;
}

export const HABIT_ICON_OPTIONS: readonly HabitIconOption[] = [
  { name: 'Flame', label: 'Fuego', icon: Flame, outlineIcon: FlameOutline },
  { name: 'Zap', label: 'Energía', icon: Zap, outlineIcon: ZapOutline },
  { name: 'Droplets', label: 'Agua', icon: Droplets, outlineIcon: DropletsOutline },
  { name: 'BookOpen', label: 'Lectura', icon: BookOpen, outlineIcon: BookOpenOutline },
  { name: 'Activity', label: 'Cardio', icon: Activity, outlineIcon: ActivityOutline },
  { name: 'Dumbbell', label: 'Fuerza', icon: Dumbbell, outlineIcon: DumbbellOutline },
  { name: 'Moon', label: 'Sueño', icon: Moon, outlineIcon: MoonOutline },
  { name: 'Brain', label: 'Mente', icon: Brain, outlineIcon: BrainOutline },
  { name: 'Heart', label: 'Salud', icon: Heart, outlineIcon: HeartOutline },
  { name: 'Coffee', label: 'Rutina', icon: Coffee, outlineIcon: CoffeeOutline },
  { name: 'Sparkles', label: 'Enfoque', icon: Sparkles, outlineIcon: SparklesOutline },
  { name: 'Target', label: 'Meta', icon: Target, outlineIcon: TargetOutline },
];

const OPTION_MAP = new Map<string, HabitIconOption>(
  HABIT_ICON_OPTIONS.map((opt) => [opt.name, opt])
);

export function resolveHabitIcon(name?: string | null): AppIcon {
  if (!name) return Sparkles;
  return OPTION_MAP.get(name)?.icon ?? Sparkles;
}

export function resolveHabitIconPair(name?: string | null): HabitIconPair {
  const found = name ? OPTION_MAP.get(name) : undefined;
  return {
    filled: found?.icon ?? Sparkles,
    linear: found?.outlineIcon ?? SparklesOutline,
  };
}
