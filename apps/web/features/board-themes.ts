import type { Preferences } from '@chess-coach/contracts';
// Flat color presets inspired by familiar Lichess boards; no textures/assets imported.
export const BOARD_THEMES = {
  sage: { name: 'Sage', light: '#e4ede6', dark: '#658879' },
  brown: { name: 'Brown', light: '#f0d9b5', dark: '#b58863' },
  blue: { name: 'Blue', light: '#dee3e6', dark: '#8ca2ad' },
  green: { name: 'Green', light: '#ffffdd', dark: '#86a666' },
  purple: { name: 'Purple', light: '#e6d9ed', dark: '#9a7caf' },
  gray: { name: 'Gray', light: '#d9d9d9', dark: '#8c8c8c' },
} satisfies Record<
  Preferences['boardTheme'],
  { name: string; light: string; dark: string }
>;
