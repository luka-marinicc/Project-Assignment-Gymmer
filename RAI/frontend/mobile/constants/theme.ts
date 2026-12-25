export const colors = {
  background: '#f2f2f2',
  sidebar: '#2b2b2b',
  card: '#413f4f',

  accent: '#00a97f',
  accentLight: '#00c896', // accent text on dark surfaces, pressed primary button
  accentText: '#007356', // accent text on light surfaces

  text: '#2b2b2b',
  textOnDark: '#f2f2f2',
  muted: '#c5c5c5', // borders, and secondary text on dark surfaces
  textMuted: '#6b6b6b', // secondary text and placeholders on light surfaces
  white: '#ffffff',

  danger: '#ef4444',
  dangerSoft: '#fef2f2',
  dangerHover: '#dc2626',
  dangerText: '#b91c1c',

  success: '#00a97f',
  successSoft: '#e6f7f2',

  warning: '#f59e0b',
  warningSoft: '#fff7ed',
  warningText: '#a84d08',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  '2xl': 32,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
} as const;

export const layout = {
  floatingTabBarHeight: 84,
  floatingTabBarMarginBottom: 16,
  floatingTabBarSafePadding: 84,
} as const;
