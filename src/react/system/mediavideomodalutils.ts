// src/react/system/mediavideomodalutils.ts
import { getActiveBase } from '@config/api';

const safeDecodeFilename = (name: string): string => {
  if (!name) return name;
  let current = name;
  for (let i = 0; i < 3; i++) {
    try {
      if (!current.includes('%')) break;
      const decoded = decodeURIComponent(current);
      if (!decoded || decoded === current) break;
      current = decoded;
    } catch {
      break;
    }
  }
  return current;
};

const extractNameFromUrl = (url: string): string => {
  if (!url) return '';
  try {
    const parsed = new URL(url, window.location.href);
    const base = parsed.pathname.split('/').filter(Boolean).pop() || '';
    return safeDecodeFilename(base);
  } catch {
    return '';
  }
};

const cleanFilename = (name: string): string => {
  const decoded = safeDecodeFilename(name);
  const trimmed = decoded.replace(/[\r\n]+/g, ' ').trim();
  return trimmed || 'download';
};

const resolveDownloadFilename = (item: { name?: string; url: string }): string => {
  const fromItem = safeDecodeFilename(item.name || '');
  if (fromItem && fromItem.trim()) return cleanFilename(fromItem);
  const fromUrl = extractNameFromUrl(item.url);
  if (fromUrl && fromUrl.trim()) return cleanFilename(fromUrl);
  return 'download';
};

export const resolveHfSignedUrl = async (
  url: string,
  token?: string,
  signal?: AbortSignal
): Promise<string | null> => {
  const headers: HeadersInit = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(url, {
    method: 'HEAD',
    headers,
    signal,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.url && res.url !== url ? res.url : null;
};

const fetchToBlobWithName = async (
  url: string,
  token: string | undefined,
  filename: string,
  signal?: AbortSignal
): Promise<void> => {
  const headers: HeadersInit = {};
  if (token) headers.Authorization = `Bearer ${token}`;

  let sourceUrl = url;
  if (token || url.includes('huggingface.co') || url.includes('hf.co')) {
    try {
      const signed = await resolveHfSignedUrl(url, token, signal);
      if (signed) sourceUrl = signed;
    } catch {
      void 0;
    }
  }

  const res = await fetch(sourceUrl, { headers, signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);

  const rawBlob = await res.blob();
  const mime = res.headers.get('content-type') || rawBlob.type || 'application/octet-stream';
  const blob = rawBlob.type === mime ? rawBlob : new Blob([rawBlob], { type: mime });

  const objectUrl = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = cleanFilename(filename);
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  } finally {
    setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
  }
};


const clickDownloadLink = (href: string, filename: string) => {
  const a = document.createElement('a');
  a.href = href;
  a.download = cleanFilename(filename);
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
};

const isHfDownloadUrl = (url: string): boolean => {
  try {
    const host = new URL(url, window.location.href).hostname.toLowerCase();
    return host === 'huggingface.co' || host === 'hf.co';
  } catch {
    return false;
  }
};

export const downloadMediaWithName = async (
  item: { name?: string; url: string },
  token?: string,
  signal?: AbortSignal
): Promise<void> => {
  const filename = resolveDownloadFilename(item);
  const API_BASE = getActiveBase();
  try {
    if (isHfDownloadUrl(item.url)) {
      const res = await fetch(`${API_BASE}/proxy/download-link`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: item.url, token: token || '', filename }),
        signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (!data?.path) throw new Error('NO_PATH');
      clickDownloadLink(`${API_BASE}${data.path}`, filename);
      return;
    }
    if (!token) {
      const params = new URLSearchParams();
      params.set('url', item.url);
      params.set('filename', filename);
      clickDownloadLink(`${API_BASE}/proxy/download?${params.toString()}`, filename);
      return;
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') throw err;
    console.warn('[download] direct download gagal, fallback blob:', err);
  }
  await fetchToBlobWithName(item.url, token, filename, signal);
};

export const createStreamLink = async (url: string, name: string | undefined, token: string): Promise<string> => {
  const API_BASE = getActiveBase();
  const res = await fetch(`${API_BASE}/proxy/stream-link`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url, token, filename: name || '' }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  if (!data?.path) throw new Error('NO_PATH');
  return `${API_BASE}${data.path}`;
};
