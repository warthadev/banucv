// src/lib/global.ts
export const TEXT_SIZE = {
  small: 'var(--global-text-small)',
  medium: 'var(--global-text-medium)',
  large: 'var(--global-text-large)',
  xlarge: 'var(--global-text-xlarge)',
  display: 'var(--global-text-display)',
} as const;

export const ICON_SIZE = {
  small: 14,
  medium: 16,
  large: 20,
  icon22: 22,
  xlarge: 24,
  display: 32,
} as const;

export const RADIUS = {
  small: 'var(--global-radius-small)',
  medium: 'var(--global-radius-medium)',
  large: 'var(--global-radius-large)',
  xlarge: 'var(--global-radius-xlarge)',
  pill: 'var(--global-radius-pill)',
  circle: 'var(--global-radius-circle)',
} as const;

export const MOTION = {
  fast: 0.12,
  medium: 0.18,
  slow: 0.28,
  ease: [0.4, 0, 0.2, 1] as const,
} as const;

export { sanitizeText, formatBytes, formatDuration } from '@lib/utils';
export { buildFolderTree } from '@lib/foldertree';
export type { FolderTreeNode } from '@lib/foldertree';
