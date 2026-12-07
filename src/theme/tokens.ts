import { Platform } from 'react-native';

export const Colors = {
  // Warm off-white & neutral surfaces
  background: '#FAF8F5',
  surface: '#FFFFFF',
  surfaceMuted: '#F2EFE9',
  surfaceWarm: '#F7F3EC',

  // Deep charcoal typography
  text: '#1C2321',
  textSecondary: '#5A6562',
  textMuted: '#7F8A86',
  textOnPrimary: '#FFFFFF',

  // Forest-green primary
  primary: '#1B5E3F',
  primaryPressed: '#144730',
  primarySoft: '#E8F3ED',
  primaryBorder: '#B7DBC7',

  // Restrained warm terracotta/amber accent
  accent: '#C86D3B',
  accentSoft: '#FDF2EB',
  accentBorder: '#F2CEB8',

  // Borders & hairlines
  border: '#E4DFD7',
  borderStrong: '#CFC8BC',

  // Semantic statuses
  success: '#1E7A4C',
  successSoft: '#E7F5EE',
  warning: '#B76E1E',
  warningSoft: '#FDF5E7',
  error: '#C0392B',
  errorSoft: '#FDECEA',
  info: '#246A8E',
  infoSoft: '#EAF4FA',

  overlay: 'rgba(28, 35, 33, 0.45)',
} as const;

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const Radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  pill: 999,
} as const;

export const Typography = {
  display: { fontSize: 26, lineHeight: 33, fontWeight: '700' as const, letterSpacing: -0.4 },
  h1: { fontSize: 22, lineHeight: 28, fontWeight: '700' as const, letterSpacing: -0.3 },
  h2: { fontSize: 18, lineHeight: 24, fontWeight: '700' as const, letterSpacing: -0.2 },
  h3: { fontSize: 16, lineHeight: 22, fontWeight: '600' as const },
  body: { fontSize: 15, lineHeight: 22, fontWeight: '400' as const },
  bodyMedium: { fontSize: 15, lineHeight: 22, fontWeight: '500' as const },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '400' as const },
  label: { fontSize: 12, lineHeight: 16, fontWeight: '600' as const, letterSpacing: 0.25 },
  mono: { fontSize: 13, lineHeight: 18, fontWeight: '600' as const },
} as const;

/**
 * Restrained tactile elevation — crisp hairlines first, minimal warm shadows only on floating sheets/controls.
 */
export const Elevation = {
  none: {},
  subtle: Platform.select({
    ios: {
      shadowColor: '#1C2321',
      shadowOpacity: 0.04,
      shadowRadius: 6,
      shadowOffset: { width: 0, height: 2 },
    },
    android: { elevation: 1 },
    default: {},
  }),
  floating: Platform.select({
    ios: {
      shadowColor: '#1C2321',
      shadowOpacity: 0.1,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 4 },
    },
    android: { elevation: 4 },
    default: {},
  }),
} as const;

export const DimensionsTokens = {
  touchTargetMin: 44,
  buttonHeight: 48,
  compactButtonHeight: 40,
  inputHeight: 48,
  tabBarHeight: Platform.OS === 'ios' ? 84 : 64,
  cardRadius: Radius.lg,
} as const;

export const MotionTokens = {
  durations: {
    fast: 140,
    normal: 220,
    deliberate: 320,
    skeletonPulse: 800,
  },
  staggerMs: 40,
  maxStaggerIndex: 6,
  springs: {
    press: { damping: 18, stiffness: 320, mass: 0.6 },
    sheet: { damping: 24, stiffness: 260, mass: 0.8 },
    toggle: { damping: 16, stiffness: 280, mass: 0.5 },
  },
} as const;
