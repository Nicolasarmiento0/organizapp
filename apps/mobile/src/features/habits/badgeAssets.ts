import type { ImageSourcePropType } from 'react-native';
import type { HabitBadgeIconName } from './badgesEngine';

export const BADGE_3D_ASSETS: Record<HabitBadgeIconName, ImageSourcePropType> = {
  Sparkles: require('../../../assets/images/badges/sparkles.png'),
  CheckCircle2: require('../../../assets/images/badges/check.png'),
  Flame: require('../../../assets/images/badges/flame.png'),
  Zap: require('../../../assets/images/badges/zap.png'),
  Trophy: require('../../../assets/images/badges/trophy.png'),
  Target: require('../../../assets/images/badges/target.png'),
  TrendingUp: require('../../../assets/images/badges/trending.png'),
  Shield: require('../../../assets/images/badges/shield.png'),
  Award: require('../../../assets/images/badges/award.png'),
  Crown: require('../../../assets/images/badges/crown.png'),
  Star: require('../../../assets/images/badges/star.png'),
  Calendar: require('../../../assets/images/badges/calendar.png'),
  Diamond: require('../../../assets/images/badges/diamond.png'),
  Rocket: require('../../../assets/images/badges/rocket.png'),
  Laurel: require('../../../assets/images/badges/laurel.png'),
  MindShield: require('../../../assets/images/badges/mind_shield.png'),
  MasterMedal: require('../../../assets/images/badges/master_medal.png'),
  EternalFlame: require('../../../assets/images/badges/eternal_flame.png'),
};

export function resolveBadgeAsset(
  icon: HabitBadgeIconName
): ImageSourcePropType {
  return BADGE_3D_ASSETS[icon] ?? BADGE_3D_ASSETS.Trophy;
}
