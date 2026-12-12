// Mosaic's look, taken from the website: the same dark background, white ink, pink for "on" and the pink-to-violet fade.

export const C = {
  bg: '#0c0b0f',
  surface: '#16151a',
  line: 'rgba(255,255,255,0.14)',
  ink: '#ffffff',
  soft: 'rgba(255,255,255,0.72)',
  faint: 'rgba(255,255,255,0.45)',
  pop: '#ff63ad',
  violet: '#8b6cff',
} as const;

// Montserrat, as on the site (loaded in src/app/_layout.tsx)
export const F = {
  regular: 'Montserrat_400Regular',
  medium: 'Montserrat_500Medium',
  semibold: 'Montserrat_600SemiBold',
  bold: 'Montserrat_700Bold',
} as const;
