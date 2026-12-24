// src/lib/telegramdirect.ts

const STORAGE_KEY = 'tg-direct-v1';
const CHUNK_SIZE = 512 * 1024;
const WINDOW_SIZE = 4 * 1024 * 1024;
const MAX_CACHED_CHUNKS = 160;

interface StoredDirect {
  apiId: number;
  apiHash: string;
  phone?: string;
  session: string;
}

interface TgDocument {
  size?: number | { toJSNumber?: () => number };
  mimeType?: string;
}

interface TgMessage {
  id: number;
  media?: { document?: TgDocument };
}

interface TgDialog {
  id?: { toString: () => string };
  inputEntity: unknown;
}

interface TgClient {
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
  checkAuthorization: () => Promise<boolean>;
  start: (params: {
    phoneNumber: string;
    phoneCode: () => Promise<string>;
    password: () => Promise<string>;
    onError: (err: Error) => Promise<boolean>;
  }) => Promise<void>;
  session: { save: () => string };
  getDialogs: (params: { limit: number }) => Promise<TgDialog[]>;
  getEntity: (entity: unknown) => Promise<unknown>;
  getMessages: (entity: unknown, params: { ids: number }) => Promise<Array<TgMessage | undefined>>;
  iterDownload: (params: {
    file: unknown;
    offset: unknown;
    limit: number;
    requestSize: number;
    chunkSize: number;
  }) => AsyncIterable<Uint8Array>;
}

interface TgModule {
  TelegramClient: new (
    session: unknown,
    apiId: number,
    apiHash: string,
    options: Record<string, unknown>,
  ) => TgClient;
  sessions: { StringSession: new (session?: string) => unknown };
  utils: { parseID: (id: string) => unknown };
}

interface FileEntry {
  chatId: string;
  messageId: number;
  size: number;
  mime: string;
  media: unknown;
  chunks: Map<number, Uint8Array>;
  inflight: Map<number, Promise<Uint8Array>>;
}

export interface TelegramStreamRef {
  chatId: string;
  messageId: number;
}

let gramPromise: Promise<TgModule> | null = null;
let clientPromise: Promise<TgClient> | null = null;
let activeClient: TgClient | null = null;
let dialogsPromise: Promise<Map<string, unknown>> | null = null;
let swListenerInstalled = false;
const registry = new Map<string, FileEntry>();

export const parseTelegramStreamUrl = (url: string): TelegramStreamRef | null => {
  const match = /\/telegram\/stream\/(-?\d+)\/(\d+)/.exec(url || '');
  if (!match) return null;
  return { chatId: match[1], messageId: Number(match[2]) };
};

const loadStored = (): StoredDirect | null => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredDirect>;
    if (!parsed.apiId || !parsed.apiHash || !parsed.session) return null;
    return parsed as StoredDirect;
  } catch {
    return null;
  }
};

export const hasStoredDirect = (): boolean => loadStored() !== null;

const saveStored = (stored: StoredDirect) => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
};

export const directErrorMessage = (err: unknown): string => {
  const withMessage = err as { errorMessage?: string; message?: string } | null;
  return withMessage?.errorMessage || withMessage?.message || 'Telegram direct gagal';
};

const loadGram = (): Promise<TgModule> => {
  if (!gramPromise) {
    gramPromise = (async () => {
      const bufferModule = await import('buffer');
      const globals = globalThis as { Buffer?: unknown; global?: unknown };
      if (!globals.Buffer) globals.Buffer = bufferModule.Buffer;
      if (!globals.global) globals.global = globalThis;
      return import('telegram');
    })().then((mod) => {
      const candidate = mod as unknown as TgModule & { default?: TgModule };
      const resolved = candidate.TelegramClient ? candidate : candidate.default;
      if (!resolved?.TelegramClient) throw new Error('GramJS tidak termuat');
      return resolved;
    });
  }
  return gramPromise;
};

const createClient = async (stored: StoredDirect): Promise<TgClient> => {
  const gram = await loadGram();
  const client = new gram.TelegramClient(
    new gram.sessions.StringSession(stored.session),
    stored.apiId,
    stored.apiHash,
    { connectionRetries: 5, useWSS: true },
  );
  await client.connect();
  return client;
};

const getClient = (): Promise<TgClient> => {
  if (activeClient) return Promise.resolve(activeClient);
  if (!clientPromise) {
    clientPromise = (async () => {
      const stored = loadStored();
      if (!stored) throw new Error('Sesi Telegram direct belum ada');
      const client = await createClient(stored);
      const authorized = await client.checkAuthorization();
      if (!authorized) throw new Error('Sesi Telegram direct tidak aktif');
      activeClient = client;
      return client;
    })().catch((err) => {
      clientPromise = null;
      throw err;
    });
  }
  return clientPromise;
};

export const loginDirect = async (
  input: { apiId: number; apiHash: string; phone: string },
  askCode: () => Promise<string>,
  askPassword: () => Promise<string>,
): Promise<void> => {
  const gram = await loadGram();
  const client = new gram.TelegramClient(
    new gram.sessions.StringSession(''),
    input.apiId,
    input.apiHash,
    { connectionRetries: 5, useWSS: true },
  );
  await client.connect();
  try {
    await client.start({
      phoneNumber: input.phone,
      phoneCode: askCode,
      password: askPassword,
      onError: async () => true,
    });
  } catch (err) {
    await client.disconnect().catch(() => void 0);
    throw err;
  }
  const session = client.session.save();
  if (!session) {
    await client.disconnect().catch(() => void 0);
    throw new Error('Sesi Telegram direct kosong');
  }
  saveStored({ apiId: input.apiId, apiHash: input.apiHash, phone: input.phone, session });
  activeClient = client;
  clientPromise = Promise.resolve(client);
  dialogsPromise = null;
};

export const disconnectDirect = async (): Promise<void> => {
  localStorage.removeItem(STORAGE_KEY);
  registry.clear();
  dialogsPromise = null;
  clientPromise = null;
  const client = activeClient;
  activeClient = null;
  if (client) await client.disconnect().catch(() => void 0);
};

const resolveEntity = async (client: TgClient, chatId: string): Promise<unknown> => {
  if (!dialogsPromise) {
    dialogsPromise = client.getDialogs({ limit: 500 }).then((dialogs) => {
      const map = new Map<string, unknown>();
      for (const dialog of dialogs) {
        if (dialog.id) map.set(dialog.id.toString(), dialog.inputEntity);
      }
      return map;
    }).catch((err) => {
      dialogsPromise = null;
      throw err;
    });
  }
  const dialogs = await dialogsPromise;
  const fromDialogs = dialogs.get(chatId);
  if (fromDialogs) return fromDialogs;
  const gram = await loadGram();
  return client.getEntity(gram.utils.parseID(chatId));
};

const fetchMessage = async (
  client: TgClient,
  chatId: string,
  messageId: number,
): Promise<TgMessage> => {
  const entity = await resolveEntity(client, chatId);
  const messages = await client.getMessages(entity, { ids: messageId });
  const message = messages[0];
  if (!message?.media?.document) throw new Error('File Telegram tidak ditemukan');
  return message;
};

const documentSize = (doc: TgDocument | undefined): number => {
  if (!doc?.size) return 0;
  if (typeof doc.size === 'number') return doc.size;
  return doc.size.toJSNumber ? doc.size.toJSNumber() : 0;
};

const fetchChunk = (entry: FileEntry, index: number, retry = true): Promise<Uint8Array> => {
  const cached = entry.chunks.get(index);
  if (cached) {
    entry.chunks.delete(index);
    entry.chunks.set(index, cached);
    return Promise.resolve(cached);
  }
  const pending = entry.inflight.get(index);
  if (pending) return pending;
  const task = (async () => {
    const client = await getClient();
    const gram = await loadGram();
    try {
      const parts: Uint8Array[] = [];
      let total = 0;
      for await (const part of client.iterDownload({
        file: entry.media,
        offset: gram.utils.parseID(String(index * CHUNK_SIZE)),
        limit: 1,
        requestSize: CHUNK_SIZE,
        chunkSize: CHUNK_SIZE,
      })) {
        parts.push(new Uint8Array(part));
        total += part.length;
      }
      const bytes = new Uint8Array(total);
      let at = 0;
      for (const part of parts) {
        bytes.set(part, at);
        at += part.length;
      }
      if (bytes.length === 0 && index * CHUNK_SIZE < entry.size) {
        throw new Error('Chunk Telegram kosong');
      }
      entry.chunks.set(index, bytes);
      while (entry.chunks.size > MAX_CACHED_CHUNKS) {
        const oldest = entry.chunks.keys().next().value;
        if (oldest === undefined) break;
        entry.chunks.delete(oldest);
      }
      return bytes;
    } catch (err) {
      const message = directErrorMessage(err);
      if (retry && /FILE_REFERENCE|FILEREF/i.test(message)) {
        const fresh = await fetchMessage(client, entry.chatId, entry.messageId);
        entry.media = fresh.media;
        entry.inflight.delete(index);
        return fetchChunk(entry, index, false);
      }
      throw err;
    } finally {
      entry.inflight.delete(index);
    }
  })();
  entry.inflight.set(index, task);
  return task;
};

const fetchRange = async (
  entry: FileEntry,
  start: number,
  end: number,
): Promise<Uint8Array> => {
  const first = Math.floor(start / CHUNK_SIZE);
  const last = Math.floor(end / CHUNK_SIZE);
  const indexes: number[] = [];
  for (let i = first; i <= last; i += 1) indexes.push(i);
  const chunks = await Promise.all(indexes.map((index) => fetchChunk(entry, index)));
  const out = new Uint8Array(end - start + 1);
  let written = 0;
  indexes.forEach((index, position) => {
    const chunk = chunks[position];
    const chunkStart = index * CHUNK_SIZE;
    const from = Math.max(0, start - chunkStart);
    const to = Math.min(chunk.length, end - chunkStart + 1);
    if (to > from) {
      out.set(chunk.subarray(from, to), written);
      written += to - from;
    }
  });
  return written === out.length ? out : out.subarray(0, written);
};

interface SwRangeRequest {
  type: string;
  token: string;
  start: number | null;
  end: number | null;
  head?: boolean;
}

const installSwListener = () => {
  if (swListenerInstalled || !('serviceWorker' in navigator)) return;
  swListenerInstalled = true;
  navigator.serviceWorker.addEventListener('message', (event) => {
    const data = event.data as SwRangeRequest | null;
    const port = event.ports[0];
    if (!data || data.type !== 'tg-range' || !port) return;
    void (async () => {
      try {
        const entry = registry.get(data.token);
        if (!entry) throw new Error('Stream Telegram tidak terdaftar');
        if (data.head) {
          port.postMessage({ ok: true, size: entry.size, mime: entry.mime, start: 0, end: entry.size - 1 });
          return;
        }
        let start = data.start ?? 0;
        let end = data.end ?? entry.size - 1;
        if (start < 0) start = Math.max(0, entry.size + start);
        if (start >= entry.size) {
          port.postMessage({ ok: false, status: 416, size: entry.size, mime: entry.mime });
          return;
        }
        end = Math.min(end, entry.size - 1, start + WINDOW_SIZE - 1);
        const bytes = await fetchRange(entry, start, end);
        const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
        port.postMessage(
          { ok: true, size: entry.size, mime: entry.mime, start, end: start + bytes.length - 1, buffer },
          [buffer],
        );
      } catch (err) {
        port.postMessage({ ok: false, status: 502, error: directErrorMessage(err) });
      }
    })();
  });
};

const ensureServiceWorker = async (): Promise<boolean> => {
  if (!('serviceWorker' in navigator)) return false;
  await navigator.serviceWorker.register('/tg-stream-sw.js', { scope: '/' });
  await navigator.serviceWorker.ready;
  if (navigator.serviceWorker.controller) return true;
  return new Promise<boolean>((resolve) => {
    const timer = window.setTimeout(() => resolve(!!navigator.serviceWorker.controller), 3000);
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      window.clearTimeout(timer);
      resolve(true);
    }, { once: true });
  });
};

export const prepareDirectStream = async (
  ref: TelegramStreamRef,
  sizeHint: number,
  mimeHint: string,
): Promise<string> => {
  const swReady = await ensureServiceWorker();
  if (!swReady) throw new Error('Service worker belum aktif');
  installSwListener();
  const client = await getClient();
  const message = await fetchMessage(client, ref.chatId, ref.messageId);
  const doc = message.media?.document;
  const size = documentSize(doc) || sizeHint;
  if (!size) throw new Error('Ukuran file Telegram tidak diketahui');
  const token = `${ref.chatId.replace('-', 'n')}-${ref.messageId}-${Math.random().toString(36).slice(2, 10)}`;
  registry.set(token, {
    chatId: ref.chatId,
    messageId: ref.messageId,
    size,
    mime: doc?.mimeType || mimeHint || 'video/mp4',
    media: message.media,
    chunks: new Map(),
    inflight: new Map(),
  });
  return `/tg-stream/${token}`;
};

export const releaseDirectStream = (url: string) => {
  const match = /\/tg-stream\/(.+)$/.exec(url || '');
  if (match) registry.delete(match[1]);
};
