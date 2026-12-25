import type { EditableEmail, EmailWording, StudioSettings } from '@studio/shared';
import { callApi } from './api.ts';

export interface SettingsAnswer {
  settings: StudioSettings;
  /** How each email reads when nobody has changed it. */
  usualEmails: Record<EditableEmail, EmailWording>;
}

interface Amount {
  files: number;
  bytes: number;
}

export interface StorageAnswer {
  evidence: Amount;
  teaching: Amount;
  databaseBytes: number;
  largest: (Amount & { id: string; name: string })[];
}

export const getStorage = () => callApi<StorageAnswer>('GET', '/settings/storage');
export const getSettings = () => callApi<SettingsAnswer>('GET', '/settings');
export const saveSettings = (settings: StudioSettings) => callApi('PUT', '/settings', settings);

export const EMAIL_NAMES: Record<EditableEmail, string> = {
  invitation: 'Invitation',
  password_reset: 'New password',
  new_feedback: 'New feedback',
  revision_requested: 'A change is asked for',
  evidence_verified: 'Evidence verified',
};
