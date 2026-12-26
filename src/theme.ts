import { PERIOD_COLOURS, type PeriodColour } from './types';

export const colors = {
  primary: '#0F766E',
  primaryLight: '#5EEAD4',
  primaryDark: '#115E59',
  background: '#F8FAFC',
  surface: '#FFFFFF',
  surfaceSecondary: '#F1F5F9',
  text: '#1E293B',
  textSecondary: '#64748B',
  textTertiary: '#94A3B8',
  accent: '#EF7B5C',
  accentLight: '#FEE8E2',
  success: '#10B981',
  successLight: '#D1FAE5',
  danger: '#EF4444',
  dangerLight: '#FEE2E2',
  border: '#E2E8F0',
  white: '#FFFFFF',
};

/** Per-period colours (Pro), Tailwind 500 shades. */
export const periodColours: Record<PeriodColour, string> = {
  red: '#EF4444',
  orange: '#F97316',
  amber: '#F59E0B',
  green: '#22C55E',
  blue: '#3B82F6',
  indigo: '#6366F1',
  purple: '#A855F7',
  pink: '#EC4899',
};

export const PERIOD_COLOUR_NAMES: Record<PeriodColour, string> = {
  red: 'Red',
  orange: 'Orange',
  amber: 'Amber',
  green: 'Green',
  blue: 'Blue',
  indigo: 'Indigo',
  purple: 'Purple',
  pink: 'Pink',
};

/** The swatch colour for a stored colour id, or undefined for none or an unknown id. */
export function periodColourValue(colour: string | undefined): string | undefined {
  return colour !== undefined && (PERIOD_COLOURS as readonly string[]).includes(colour)
    ? periodColours[colour as PeriodColour]
    : undefined;
}

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
};

export const borderRadius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
};

export const fontSize = {
  xs: 12,
  sm: 14,
  md: 16,
  lg: 18,
  xl: 24,
  xxl: 32,
  giant: 48,
};
