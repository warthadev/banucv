// src/react/default/settingssave.ts
type SettingsSaveSectionId = "github" | "openrouter" | "cloudmanager";

type SettingsSaveStatus = "saved" | "unchanged" | "error";

export interface SettingsSaveResult {
  sectionId: SettingsSaveSectionId;
  sectionName: string;
  status: SettingsSaveStatus;
  message: string;
}


