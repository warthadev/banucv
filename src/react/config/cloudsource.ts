// src/react/config/cloudsource.ts
export type CloudSourceType = 'telegram' | 'hf_dataset';
import type { HFRepo } from './huggingface';
export type { HFFile, HFRepo,  } from './huggingface';

export interface CloudSource {
  id: string;
  type: CloudSourceType;
  name: string;
  platform: string;
  icon: string;
  status: 'online' | 'offline' | 'loading';
  description?: string;
  
  sessionString?: string;
  phoneNumber?: string;
  unreadCount?: number;
  
  datasetId?: string;
  datasetPath?: string;
  fileCount?: number;
  totalSize?: number;
  lastSync?: Date;
  hfToken?: string;
  hfView?: 'repos' | 'files';
  currentRepo?: string;
  currentRepoType?: 'dataset' | 'model' | 'space' | '';
  currentPath?: string;
}


export const generateSourceId = (): string => {
  return `source_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
};

export const getSourceIcon = (type: CloudSourceType): string => {
  return type === 'telegram' ? '☁️' : '📁';
};

export const getPlatformLabel = (type: CloudSourceType): string => {
  return type === 'telegram' ? 'Telegram Account' : 'Hugging Face';
};

export const getSourceStatusColor = (status: CloudSource['status']): string => {
  switch (status) {
    case 'online': return '#22c55e';
    case 'offline': return '#6b7280';
    case 'loading': return '#f59e0b';
    default: return '#6b7280';
  }
};

export const getRepoTypeColor = (type: HFRepo['type']): string => {
  switch (type) {
    case 'dataset': return '#1565c0';
    case 'model': return '#7b1fa2';
    case 'space': return '#2e7d32';
    default: return '#6b7280';
  }
};

export const getRepoTypeLabel = (type: HFRepo['type']): string => {
  switch (type) {
    case 'dataset': return 'Dataset';
    case 'model': return 'Model';
    case 'space': return 'Space';
    default: return 'Unknown';
  }
};

