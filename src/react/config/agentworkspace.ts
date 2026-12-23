// src/react/config/agentworkspace.ts
import { AI_AGENT_API_BASE } from "./api";
import { getAuth } from "./firebase";


export interface HostActionPreview {
  confirmationRequired: true;
  actionId: string;
  action: Record<string, string>;
  expiresAt: number;
}

const apiRequest = async <T>(path: string, expectedUid: string, init: RequestInit = {}): Promise<T> => {
  const auth = await getAuth();
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in to access this workspace");
  if (user.uid !== expectedUid) throw new Error("The signed-in account changed before this workspace request");
  const idToken = await user.getIdToken(true);
  if (auth.currentUser?.uid !== expectedUid) throw new Error("The signed-in account changed before this workspace request");
  const response = await fetch(`${AI_AGENT_API_BASE}/agent/workspace${path}`, {
    ...init,
    headers: {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(init.headers || {}),
      Authorization: `Bearer ${idToken}`,
    },
    cache: "no-store",
  });
  const result = await response.json().catch(() => null) as unknown;
  if (!response.ok) {
    const record = typeof result === "object" && result !== null ? result as Record<string, unknown> : {};
    const detail = record.detail;
    const message = typeof detail === "string" ? detail : `Workspace request failed (${response.status})`;
    throw new Error(message);
  }
  return result as T;
};


export const confirmHostAction = (actionId: string, uid: string) =>
  apiRequest<{ success: boolean; message?: string; exitCode?: number; output?: string }>("/host-actions/confirm", uid, {
    method: "POST",
    body: JSON.stringify({ action_id: actionId }),
  });
