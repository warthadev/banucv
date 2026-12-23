// src/lib/utils.ts
export const sanitizeText = (text: string | undefined | null): string => {
  if (!text) return '';
  const element = document.createElement('div');
  element.textContent = text;
  return element.textContent || '';
};

export const formatBytes = (bytes?: number | null, fallback = ''): string => {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return fallback;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), sizes.length - 1);
  const value = bytes / Math.pow(1024, i);
  const fixed = i <= 1 ? value.toFixed(0) : value.toFixed(1);
  return `${fixed} ${sizes[i]}`;
};


export const formatDuration = (seconds?: number): string => {
  if (!seconds || seconds <= 0) return '';
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
};

type TimestampWithToDate = { toDate: () => Date };

const isTimestampWithToDate = (value: unknown): value is TimestampWithToDate =>
  typeof value === 'object' && value !== null && 'toDate' in value && typeof value.toDate === 'function';

const toDate = (value: unknown): Date => {
  if (value instanceof Date) return value;
  if (isTimestampWithToDate(value)) return value.toDate();
  if (typeof value === 'string' || typeof value === 'number') return new Date(value);
  return new Date(Number.NaN);
};

export const formatTimestamp = (timestamp: unknown): string => {
  if (!timestamp) return 'Never';
  try {
    const date = toDate(timestamp);
    return date.toLocaleString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      timeZoneName: 'short'
    });
  } catch {
    return 'Invalid date';
  }
};

export const formatDateOnly = (timestamp: unknown): string => {
  if (!timestamp) return 'Unknown';
  try {
    const date = toDate(timestamp);
    return date.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  } catch {
    return 'Unknown';
  }
};


