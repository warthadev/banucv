// src/lib/telegramdirect.ts
import { getActiveBase } from './api';

const API_ID_STORAGE_KEY = 'tg-api-id-v1';
const LEGACY_STORAGE_KEY = 'tg-direct-v1';
const CHUNK_SIZE = 512 * 1024;
const WINDOW_SIZE = 4 * 1024 * 1024;
const MAX_CACHED_CHUNKS = 160;
const PREPARE_BUDGET_MS = 20000;
const CONNECT_TIMEOUT_MS = 10000;
const SW_REGISTER_TIMEOUT_MS = 8000;
const SW_READY_TIMEOUT_MS = 10000;
const SW_CONTROLLER_TIMEOUT_MS = 6000;
const FETCH_MESSAGE_TIMEOUT_MS = 10000;
// Versi build untuk beacon: membuktikan bundle mana yang jalan di browser
// (SW basi bisa menyajikan bundle lama). Naikkan tiap perubahan direct.
// Pendek supaya tidak kena redaksi token di directBeacon.
export const BUILD_VERSION = 'v20261225-sw1';

const withTimeout = <T,>(promise: Promise<T>, ms: number, label: string): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(
      () => reject(new Error(`Timeout ${label} setelah ${Math.round(ms / 1000)} detik`)),
      ms,
    );
    promise.then(
      (value) => { window.clearTimeout(timer); resolve(value); },
      (err) => { window.clearTimeout(timer); reject(err); },
    );
  });

// Beacon diagnostik kecil ke backend supaya langkah direct yang gagal
// terbaca di log Render (browser perangkat tidak punya console).
// Hanya step/ok/elapsed/reason singkat; tidak ada session/token/api/chat.
export const directBeacon = (step: string, ok: boolean, elapsedMs: number, reason = '') => {
  try {
    const clean = reason.replace(/[A-Za-z0-9+/=_-]{24,}/g, '[redacted]').slice(0, 160);
    void fetch(`${getActiveBase()}/telegram/direct_log`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ step, ok, elapsed_ms: elapsedMs, reason: clean }),
      keepalive: true,
    }).catch(() => void 0);
  } catch {
    void 0;
  }
};

const stepLog = (step: string, startedAt: number, error?: unknown) => {
  const elapsedMs = Math.round(performance.now() - startedAt);
  if (error) {
    const reason = (error as {errorMessage?:string;message?:string})?.errorMessage || (error as {message?:string})?.message || 'gagal';
    console.warn('[TelegramDirect] step', { step, elapsedMs, ok: false, reason });
    directBeacon(step, false, elapsedMs, reason);
  } else {
    console.info('[TelegramDirect] step', { step, elapsedMs, ok: true });
    directBeacon(step, true, elapsedMs);
  }
};

const runStep = async <T,>(step: string, fn: () => Promise<T>): Promise<T> => {
  const startedAt = performance.now();
  try {
    const value = await fn();
    stepLog(step, startedAt);
    return value;
  } catch (err) {
    stepLog(step, startedAt, err);
    throw err;
  }
};

try {
  localStorage.removeItem(LEGACY_STORAGE_KEY);
} catch {
  void 0;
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
  getMe: () => Promise<unknown>;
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
  sessions: { StringSession: new (session?: string) => {
    dcId: number;
    serverAddress?: string;
    port?: number;
    setDC: (dcId: number, serverAddress: string, port: number) => void;
  } };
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
  chunkBeaconSent?: boolean;
}

export interface TelegramStreamRef {
  chatId: string;
  messageId: number;
  session: string;
}

let gramPromise: Promise<TgModule> | null = null;
let clientPromise: Promise<TgClient> | null = null;
let clientSession = '';
let activeClient: TgClient | null = null;
let dialogsPromise: Promise<Map<string, unknown>> | null = null;
let clientGeneration = 0;
let swListenerInstalled = false;
const registry = new Map<string, FileEntry>();

export const parseTelegramStreamUrl = (url: string): TelegramStreamRef | null => {
  const match = /\/telegram\/stream\/(-?\d+)\/(\d+)/.exec(url || '');
  if (!match) return null;
  let session = '';
  try {
    session = new URL(url, window.location.href).searchParams.get('tg_session') || '';
  } catch {
    session = '';
  }
  return { chatId: match[1], messageId: Number(match[2]), session };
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

const fetchApiId = async (): Promise<number> => {
  try {
    const cached = Number(localStorage.getItem(API_ID_STORAGE_KEY));
    if (Number.isInteger(cached) && cached > 0) return cached;
  } catch {
    void 0;
  }
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 6000);
  let res: Response;
  try {
    res = await fetch(`${getActiveBase()}/telegram/api_id`, { signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
  if (!res.ok) throw new Error('api_id Telegram tidak tersedia');
  const data = (await res.json()) as { api_id?: unknown };
  const apiId = Number(data.api_id);
  if (!Number.isInteger(apiId) || apiId <= 0) throw new Error('api_id Telegram tidak valid');
  try {
    localStorage.setItem(API_ID_STORAGE_KEY, String(apiId));
  } catch {
    void 0;
  }
  return apiId;
};

const releaseBackendSession = async (session: string): Promise<void> => {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetch(`${getActiveBase()}/telegram/release_session`, {
      method: 'POST',
      headers: { 'X-Telegram-Session': session },
      signal: controller.signal,
    });
    console.info('[TelegramDirect] step', { step: 'release-backend-session', ok: res.ok, status: res.status });
    // Beri jeda singkat supaya koneksi backend benar-benar tertutup
    // sebelum auth key yang sama dipakai dari browser.
    await new Promise((resolve) => window.setTimeout(resolve, 300));
  } catch {
    void 0;
  } finally {
    window.clearTimeout(timer);
  }
};

const disconnectActiveClient = async (clearState = true): Promise<void> => {
  const client = activeClient;
  activeClient = null;
  if (clearState) {
    clientPromise = null;
    clientSession = '';
  }
  dialogsPromise = null;
  if (client) await client.disconnect().catch(() => void 0);
};

const getClient = (session: string): Promise<TgClient> => {
  if (activeClient && clientSession === session) return Promise.resolve(activeClient);
  if (clientPromise && clientSession === session) return clientPromise;
  clientSession = session;
  const generation = ++clientGeneration;
  clientPromise = (async () => {
    if (activeClient) await disconnectActiveClient(false);
    const apiId = await runStep('fetch-api-id', () => fetchApiId());
    await runStep('release-backend-session', () => releaseBackendSession(session));
    const gram = await runStep('load-gramjs', () => withTimeout(loadGram(), CONNECT_TIMEOUT_MS, 'memuat GramJS'));
    const stringSession = new gram.sessions.StringSession(session);
    // Sesi Telethon menyimpan alamat DC sebagai IP mentah. Di browser,
    // GramJS membuka wss://<alamat>:443/apiws sehingga IP mentah gagal
    // validasi TLS dan koneksi menggantung. Petakan DC ke hostname web
    // resmi Telegram (sama seperti GramJS getDC untuk browser).
    const dcHosts: Record<number, string> = {
      1: 'pluto.web.telegram.org',
      2: 'venus.web.telegram.org',
      3: 'aurora.web.telegram.org',
      4: 'vesta.web.telegram.org',
      5: 'flora.web.telegram.org',
    };
    const dcHost = dcHosts[stringSession.dcId];
    console.info('[TelegramDirect] step', {
      step: 'session-dc',
      dcId: stringSession.dcId,
      addressKind: stringSession.serverAddress && /^[\d.]+$/.test(stringSession.serverAddress) ? 'ip' : 'host',
      remapped: !!dcHost,
    });
    if (dcHost) stringSession.setDC(stringSession.dcId, dcHost, 443);
    const client = new gram.TelegramClient(
      stringSession,
      apiId,
      'direct',
      {
        connectionRetries: 1,
        autoReconnect: false,
        retryDelay: 500,
        requestRetries: 2,
        floodSleepThreshold: 0,
        timeout: 5,
        useWSS: true,
        deviceModel: 'Web Browser',
        systemVersion: 'Web',
        appVersion: '1.0',
        langCode: 'id',
        systemLangCode: 'id',
      },
    );
    try {
      await runStep('connect', () => withTimeout(client.connect(), CONNECT_TIMEOUT_MS, 'koneksi Telegram langsung'));
      // getMe melempar error asli (mis. AUTH_KEY_DUPLICATED), sedangkan
      // checkAuthorization menelan semua error jadi false.
      await runStep('get-me', () => withTimeout(client.getMe(), CONNECT_TIMEOUT_MS, 'cek sesi Telegram'));
    } catch (err) {
      void client.disconnect().catch(() => void 0);
      throw err;
    }
    if (generation !== clientGeneration) {
      void client.disconnect().catch(() => void 0);
      throw new Error('Klien Telegram langsung dibatalkan');
    }
    activeClient = client;
    return client;
  })().catch((err) => {
    if (clientSession === session) {
      clientPromise = null;
      clientSession = '';
    }
    throw err;
  });
  return clientPromise;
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
    const client = activeClient;
    if (!client) throw new Error('Klien Telegram langsung sudah dilepas');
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
        const chunkStartedAt = performance.now();
        const bytes = await fetchRange(entry, start, end);
        if (!entry.chunkBeaconSent) {
          entry.chunkBeaconSent = true;
          directBeacon('sw-chunk', true, Math.round(performance.now() - chunkStartedAt));
        }
        const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
        port.postMessage(
          { ok: true, size: entry.size, mime: entry.mime, start, end: start + bytes.length - 1, buffer },
          [buffer],
        );
      } catch (err) {
        directBeacon('sw-chunk', false, 0, directErrorMessage(err));
        port.postMessage({ ok: false, status: 502, error: directErrorMessage(err) });
      }
    })();
  });
};

let swRegistrationPromise: Promise<ServiceWorkerRegistration> | null = null;

const registerStreamSw = (): Promise<ServiceWorkerRegistration> => {
  if (!swRegistrationPromise) {
    swRegistrationPromise = navigator.serviceWorker
      .register('/tg-stream-sw.js?v=2', { scope: '/', updateViaCache: 'none' })
      .catch((err) => { swRegistrationPromise = null; throw err; });
  }
  return swRegistrationPromise;
};

const SW_RELOAD_GUARD_KEY = 'tg-sw-reload-v1';

const STREAM_SW_PATH = '/tg-stream-sw.js';

const scriptPathname = (scriptURL: string | undefined): string => {
  if (!scriptURL) return '';
  try { return new URL(scriptURL).pathname; } catch { return ''; }
};

const isStreamController = (): boolean =>
  scriptPathname(navigator.serviceWorker.controller?.scriptURL) === STREAM_SW_PATH;

// Repo ini hanya punya satu SW (tg-stream). Registrasi lain adalah sisa
// deployment lama, mis. /cloudview/sw.js scope /cloudview/ yang menang
// dari scope '/' (scope terpanjang) dan memblokir intercept /tg-stream/.
// Unregister semuanya, scope apa pun.
const STALE_SW_PATH = '/cloudview/sw.js';
const SW_EVICT_RELOAD_GUARD_KEY = 'tg-sw-evict-v1';

// Eviksi paksa SW basi sisa deployment lama (/cloudview/sw.js scope
// /cloudview/): update() dulu supaya kill-switch terpasang, lalu
// unregister + hapus semua Cache Storage (bundle lama bisa disajikan
// dari cache SW itu). Beacon sw-evict mencatat hasilnya.
const evictStaleServiceWorkers = async (): Promise<{ evicted: boolean; wasController: boolean }> => {
  const controllerPath = scriptPathname(navigator.serviceWorker.controller?.scriptURL);
  const wasController = !!controllerPath && controllerPath !== STREAM_SW_PATH;
  let evicted = false;
  try {
    const registrations = await navigator.serviceWorker.getRegistrations();
    for (const reg of registrations) {
      const script = reg.active?.scriptURL || reg.waiting?.scriptURL || reg.installing?.scriptURL || '';
      const pathname = scriptPathname(script);
      if (!pathname || pathname === STREAM_SW_PATH) continue;
      if (pathname === STALE_SW_PATH) {
        await reg.update().catch(() => void 0);
      }
      const removed = await reg.unregister().catch(() => false);
      evicted = evicted || removed;
      directBeacon('sw-evict', removed, 0, `${pathname} scope=${new URL(reg.scope).pathname}`);
    }
    if (evicted && 'caches' in window) {
      const keys = await caches.keys().catch(() => [] as string[]);
      await Promise.all(keys.map((key) => caches.delete(key).catch(() => false)));
      directBeacon('sw-evict', true, 0, `caches-cleared=${keys.length}`);
    }
  } catch (err) {
    directBeacon('sw-evict', false, 0, directErrorMessage(err));
  }
  return { evicted, wasController };
};

const cleanupForeignRegistrations = async (): Promise<void> => {
  await evictStaleServiceWorkers();
};


// Daftarkan SW sedini mungkin (entry aplikasi) supaya halaman sudah
// terkontrol sebelum video pertama dibuka; registrasi lazy saat play
// di browser in-app Android sering melewati budget timeout.
// Di browser in-app, skipWaiting+clients.claim kadang tidak memberi
// controller ke halaman yang sudah terbuka: satu soft reload awal
// (guard sessionStorage, tidak loop) membuat halaman terkontrol.
export const registerStreamServiceWorkerEarly = (): void => {
  directBeacon('build', true, 0, `version=${BUILD_VERSION}`);
  if (!('serviceWorker' in navigator)) return;
  void (async () => {
    try {
      const { evicted, wasController } = await evictStaleServiceWorkers();
      // Halaman dikontrol SW basi dan baru dieviksi: bundle yang jalan
      // bisa versi lama dari cache-nya. Satu reload ber-guard supaya
      // bundle segar yang jalan.
      if (evicted && wasController && performance.now() <= 20000) {
        let guardSet = false;
        try { guardSet = sessionStorage.getItem(SW_EVICT_RELOAD_GUARD_KEY) === '1'; } catch { void 0; }
        if (!guardSet) {
          try { sessionStorage.setItem(SW_EVICT_RELOAD_GUARD_KEY, '1'); } catch { void 0; }
          directBeacon('sw-evict', true, Math.round(performance.now()), 'reload');
          window.location.reload();
          return;
        }
      }
      const registration = await registerStreamSw();
      await waitForActiveWorker(registration);
      if (isStreamController()) {
        try { sessionStorage.removeItem(SW_RELOAD_GUARD_KEY); } catch { void 0; }
        return;
      }
      // Beri kesempatan controllerchange sebentar sebelum reload.
      const granted = await new Promise<boolean>((resolve) => {
        const timer = window.setTimeout(
          () => resolve(isStreamController()), 3000,
        );
        navigator.serviceWorker.addEventListener('controllerchange', () => {
          window.clearTimeout(timer);
          resolve(isStreamController());
        }, { once: true });
      });
      if (granted) {
        try { sessionStorage.removeItem(SW_RELOAD_GUARD_KEY); } catch { void 0; }
        return;
      }
      let guardSet = false;
      try { guardSet = sessionStorage.getItem(SW_RELOAD_GUARD_KEY) === '1'; } catch { void 0; }
      if (guardSet) {
        directBeacon('sw-controller', false, 0,
          `uncontrolled-after-reload scope=${registration.scope}`);
        return;
      }
      // Hanya reload di awal load, sebelum user sempat berinteraksi
      // jauh / memutar video.
      if (performance.now() > 20000) {
        directBeacon('sw-controller', false, 0, 'uncontrolled-late-no-reload');
        return;
      }
      try { sessionStorage.setItem(SW_RELOAD_GUARD_KEY, '1'); } catch { void 0; }
      directBeacon('sw-reload', true, Math.round(performance.now()));
      window.location.reload();
    } catch {
      void 0;
    }
  })();
};

const waitForActiveWorker = async (registration: ServiceWorkerRegistration): Promise<void> => {
  const poke = () => {
    if (registration.waiting) registration.waiting.postMessage({ type: 'SKIP_WAITING' });
  };
  poke();
  if (registration.active) return;
  await new Promise<void>((resolve) => {
    const check = () => { poke(); if (registration.active) { cleanup(); resolve(); } };
    const onUpdate = () => {
      const worker = registration.installing || registration.waiting;
      if (worker) worker.addEventListener('statechange', check);
      check();
    };
    const cleanup = () => registration.removeEventListener('updatefound', onUpdate);
    registration.addEventListener('updatefound', onUpdate);
    onUpdate();
    void navigator.serviceWorker.ready.then(() => { cleanup(); resolve(); });
  });
};

const ensureServiceWorker = async (): Promise<boolean> => {
  if (!('serviceWorker' in navigator)) return false;
  await cleanupForeignRegistrations().catch(() => void 0);
  const registration = await runStep('sw-register', () => withTimeout(
    registerStreamSw(), SW_REGISTER_TIMEOUT_MS, 'registrasi service worker',
  ));
  await runStep('sw-ready', () => withTimeout(
    waitForActiveWorker(registration), SW_READY_TIMEOUT_MS, 'aktivasi service worker',
  ));
  const controlled = await runStep('sw-controller', async () => {
    if (isStreamController()) return true;
    return new Promise<boolean>((resolve) => {
      const timer = window.setTimeout(
        () => resolve(isStreamController()), SW_CONTROLLER_TIMEOUT_MS,
      );
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        window.clearTimeout(timer);
        resolve(isStreamController());
      }, { once: true });
    });
  });
  if (!controlled) throw new Error('Halaman belum terkontrol service worker');
  return true;
};

// ---------------------------------------------------------------------------
// Jalur MediaSource (tanpa service worker): dipakai bila halaman tidak
// terkontrol SW tg-stream (mis. SW lama /cloudview/sw.js di browser
// in-app yang update-nya tidak terpicu). Chunk GramJS di-append berurutan
// ke SourceBuffer; byte video tetap browser<->Telegram, Render hanya
// metadata/beacon kecil, tidak ada outbound video.
// ---------------------------------------------------------------------------

export interface DirectPlayback {
  kind: 'sw' | 'mse';
  url: string;
  attach: (video: HTMLVideoElement, onFail: (reason: string) => void) => void;
  release: () => void;
}

let mseSessionCount = 0;

const mseSupported = (): boolean =>
  typeof window !== 'undefined' &&
  'MediaSource' in window &&
  typeof MediaSource.isTypeSupported === 'function';

const mseMimeCandidates = (mime: string, exactCodec?: string): string[] => {
  const base = (mime || 'video/mp4').split(';')[0].trim() || 'video/mp4';
  const codecs = [
    ...(exactCodec ? [`${exactCodec},mp4a.40.2`, exactCodec] : []),
    'avc1.4d401f,mp4a.40.2',
    'avc1.42E01E,mp4a.40.2',
    'avc1.640028,mp4a.40.2',
    'avc1.4d401f',
    'avc1.42E01E',
    'avc1.640028',
  ];
  const candidates = [
    ...codecs.map((c) => `${base}; codecs="${c}"`),
    base,
    ...codecs.map((c) => `video/mp4; codecs="${c}"`),
    'video/mp4',
  ];
  return [...new Set(candidates)].filter((candidate) => {
    try { return MediaSource.isTypeSupported(candidate); } catch { return false; }
  });
};

// Codec avc1 persis dari box avcC di init segment (profile/compat/level),
// mis. avc1.4d401f. Deklarasi mime yang tidak cocok dengan isi moov bikin
// appendBuffer error di WebView, jadi kandidat persis dicoba paling dulu.
const parseAvcCodec = (chunk: Uint8Array): string | undefined => {
  for (let i = 0; i + 7 < chunk.length; i += 1) {
    if (chunk[i] === 0x61 && chunk[i + 1] === 0x76 && chunk[i + 2] === 0x63 && chunk[i + 3] === 0x43) {
      const hex = [chunk[i + 5], chunk[i + 6], chunk[i + 7]]
        .map((b) => b.toString(16).padStart(2, '0')).join('');
      return `avc1.${hex}`;
    }
  }
  return undefined;
};

// Init segment MP4 (ftyp+moov) dari chunk pertama bila moov ada sebelum
// mdat; dipakai ulang saat seek restart supaya parser punya konteks.
const extractInitSegment = (chunk: Uint8Array): Uint8Array | null => {
  let offset = 0;
  let moovEnd = 0;
  while (offset + 8 <= chunk.length) {
    const view = new DataView(chunk.buffer, chunk.byteOffset + offset, 8);
    let boxSize = view.getUint32(0);
    const type = String.fromCharCode(chunk[offset + 4], chunk[offset + 5], chunk[offset + 6], chunk[offset + 7]);
    if (boxSize === 1) {
      if (offset + 16 > chunk.length) break;
      const large = new DataView(chunk.buffer, chunk.byteOffset + offset + 8, 8);
      boxSize = large.getUint32(0) * 4294967296 + large.getUint32(4);
    } else if (boxSize === 0) {
      boxSize = chunk.length - offset;
    }
    if (boxSize < 8) break;
    if (type === 'moov') moovEnd = offset + boxSize;
    if (type === 'mdat') break;
    offset += boxSize;
    if (moovEnd && offset >= moovEnd) break;
  }
  if (!moovEnd || moovEnd > chunk.length) return null;
  return chunk.subarray(0, moovEnd);
};

class MseDirectSession {
  private entry: FileEntry;
  private durationHint: number;
  private mediaSource: MediaSource | null;
  private sourceBuffer: SourceBuffer | null = null;
  private video: HTMLVideoElement | null = null;
  private onFail: ((reason: string) => void) | null = null;
  private disposed = false;
  private generation = 0;
  private nextIndex = 0;
  private totalChunks: number;
  private appendedOnce = false;
  private initSegment: Uint8Array | null = null;
  private mimeCandidates: string[] = [];
  private mimeIndex = 0;
  private seekWatchdog: number | null = null;
  private sourceOpenHandled = false;
  readonly url: string;

  constructor(entry: FileEntry, durationHint: number) {
    this.entry = entry;
    this.durationHint = durationHint;
    this.totalChunks = Math.max(1, Math.ceil(entry.size / CHUNK_SIZE));
    this.mediaSource = new MediaSource();
    this.url = URL.createObjectURL(this.mediaSource);
    mseSessionCount += 1;
  }

  attach = (video: HTMLVideoElement, onFail: (reason: string) => void) => {
    if (this.disposed || this.video) return;
    this.video = video;
    this.onFail = onFail;
    video.addEventListener('seeking', this.handleSeeking);
    if (this.mediaSource?.readyState === 'open') {
      this.onSourceOpen();
    } else {
      this.mediaSource?.addEventListener('sourceopen', this.onSourceOpen, { once: true });
    }
  };

  private fail = (reason: string) => {
    if (this.disposed) return;
    directBeacon('mse-fail', false, 0, reason);
    const callback = this.onFail;
    this.release();
    callback?.(reason);
  };

  private onSourceOpen = () => {
    // Idempoten: sourceopen/attach ganda atau sesi yang sudah dilepas
    // tidak boleh addSourceBuffer lagi (mediaSource bisa sudah null).
    if (this.disposed || this.sourceOpenHandled || this.sourceBuffer) return;
    const mediaSource = this.mediaSource;
    if (!mediaSource || mediaSource.readyState !== 'open') {
      this.fail('mse-start: mediaSource tidak open');
      return;
    }
    this.sourceOpenHandled = true;
    const generation = this.generation;
    const startedAt = performance.now();
    try {
      const candidates = mseMimeCandidates(this.entry.mime);
      this.mimeCandidates = candidates;
      if (!candidates.length) throw new Error('MediaSource mime tidak didukung');
      let lastError: unknown = null;
      for (const candidate of candidates) {
        try {
          this.sourceBuffer = mediaSource.addSourceBuffer(candidate);
          this.mimeIndex = candidates.indexOf(candidate);
          directBeacon('mse-mime', true, 0, candidate);
          break;
        } catch (err) {
          lastError = err;
        }
      }
      if (!this.sourceBuffer) throw lastError || new Error('addSourceBuffer gagal');
      if (this.durationHint > 0 && isFinite(this.durationHint)) {
        try { mediaSource.duration = this.durationHint; } catch { void 0; }
      }
      directBeacon('mse-start', true, Math.round(performance.now() - startedAt));
      if (!this.disposed && generation === this.generation) void this.pump(generation);
    } catch (err) {
      this.fail(`mse-start: ${directErrorMessage(err)}`);
    }
  };

  private waitUpdateEnd = (sb: SourceBuffer): Promise<void> => new Promise((resolve, reject) => {
    if (!sb.updating) { resolve(); return; }
    const onEnd = () => { cleanup(); resolve(); };
    const onError = () => { cleanup(); reject(new Error('SourceBuffer error')); };
    const cleanup = () => {
      sb.removeEventListener('updateend', onEnd);
      sb.removeEventListener('error', onError);
    };
    sb.addEventListener('updateend', onEnd);
    sb.addEventListener('error', onError);
  });

  private appendBytes = async (bytes: Uint8Array, generation = this.generation): Promise<void> => {
    const sb = this.sourceBuffer;
    if (!sb || this.disposed || generation !== this.generation || !this.mediaSource) return;
    await this.waitUpdateEnd(sb);
    try {
      sb.appendBuffer(bytes as BufferSource);
    } catch (err) {
      if ((err as { name?: string })?.name !== 'QuotaExceededError' || !this.video) throw err;
      // Bebaskan rentang di belakang playhead lalu coba sekali lagi.
      const removeEnd = Math.max(0, this.video.currentTime - 5);
      if (removeEnd <= 0 || !sb.buffered.length) throw err;
      sb.remove(0, removeEnd);
      await this.waitUpdateEnd(sb);
      sb.appendBuffer(bytes as BufferSource);
    }
    try {
      await this.waitUpdateEnd(sb);
    } catch (err) {
      // Append pertama gagal (deklarasi codec tidak cocok isi moov):
      // coba kandidat mime berikutnya via changeType, termasuk codec
      // persis dari avcC chunk ini, sebelum menyerah ke fallback.
      if (this.appendedOnce || this.disposed || generation !== this.generation) throw err;
      const exact = parseAvcCodec(bytes);
      const retry = mseMimeCandidates(this.entry.mime, exact)
        .filter((c) => !this.mimeCandidates.slice(0, this.mimeIndex + 1).includes(c));
      let recovered = false;
      for (const candidate of retry) {
        try {
          if (this.disposed || generation !== this.generation || !this.mediaSource ||
              this.mediaSource.readyState !== 'open' || typeof sb.changeType !== 'function') break;
          sb.changeType(candidate);
          directBeacon('mse-mime', true, 0, candidate);
          sb.appendBuffer(bytes as BufferSource);
          await this.waitUpdateEnd(sb);
          recovered = true;
          break;
        } catch { void 0; }
      }
      if (!recovered) throw err;
    }
    if (!this.appendedOnce) {
      this.appendedOnce = true;
      directBeacon('mse-append-ok', true, 0);
    }
  };

  private bufferedAhead = (): number => {
    const video = this.video;
    if (!video || !video.buffered.length) return 0;
    for (let i = 0; i < video.buffered.length; i += 1) {
      if (video.currentTime >= video.buffered.start(i) - 0.5 &&
          video.currentTime <= video.buffered.end(i)) {
        return video.buffered.end(i) - video.currentTime;
      }
    }
    return 0;
  };

  private pump = async (generation: number): Promise<void> => {
    try {
      while (!this.disposed && generation === this.generation) {
        if (this.nextIndex >= this.totalChunks) {
          if (this.mediaSource?.readyState === 'open') {
            try { this.mediaSource?.endOfStream(); } catch { void 0; }
          }
          directBeacon('mse-eof', true, 0);
          return;
        }
        // Jangan tarik terlalu jauh di depan playhead (hemat kuota MSE
        // dan bandwidth); metadata belum termuat -> buffered kosong,
        // tetap append supaya moov ketemu.
        if (this.bufferedAhead() > 30) {
          await new Promise((resolve) => window.setTimeout(resolve, 500));
          continue;
        }
        const index = this.nextIndex;
        const bytes = await fetchChunk(this.entry, index);
        if (this.disposed || generation !== this.generation) return;
        if (index === 0 && !this.initSegment) {
          this.initSegment = extractInitSegment(bytes);
        }
        await this.appendBytes(bytes, generation);
        if (generation !== this.generation) return;
        this.nextIndex = index + 1;
      }
    } catch (err) {
      if (!this.disposed && generation === this.generation) {
        this.fail(`mse-append: ${directErrorMessage(err)}`);
      }
    }
  };

  private handleSeeking = () => {
    const video = this.video;
    const sb = this.sourceBuffer;
    if (!video || !sb || this.disposed) return;
    const target = video.currentTime;
    if (!isFinite(target)) return;
    for (let i = 0; i < video.buffered.length; i += 1) {
      if (target >= video.buffered.start(i) && target <= video.buffered.end(i) - 0.25) {
        return; // sudah ter-buffer, pump lanjut seperti biasa
      }
    }
    const duration = isFinite(video.duration) && video.duration > 0
      ? video.duration
      : this.durationHint;
    if (!duration) return;
    directBeacon('mse-seek', true, 0, `target=${Math.round(target)}s`);
    const generation = ++this.generation;
    const byteOffset = Math.min(
      this.entry.size - 1,
      Math.max(0, Math.floor((target / duration) * this.entry.size)),
    );
    this.nextIndex = Math.floor(byteOffset / CHUNK_SIZE);
    void (async () => {
      try {
        if (sb.updating) {
          try { sb.abort(); } catch { void 0; }
          await this.waitUpdateEnd(sb).catch(() => void 0);
        }
        if (this.disposed || generation !== this.generation) return;
        if (sb.buffered.length) {
          sb.remove(0, Number.MAX_SAFE_INTEGER);
          await this.waitUpdateEnd(sb);
        }
        if (this.disposed || generation !== this.generation) return;
        try { sb.timestampOffset = target; } catch { void 0; }
        if (this.initSegment) await this.appendBytes(this.initSegment, generation);
        if (this.disposed || generation !== this.generation) return;
        void this.pump(generation);
        // MP4 progresif tidak selalu bisa resync dari tengah file;
        // kalau frame tidak kunjung jalan, fallback Render dengan
        // posisi resume, bukan macet selamanya.
        if (this.seekWatchdog) window.clearTimeout(this.seekWatchdog);
        const startTime = video.currentTime;
        this.seekWatchdog = window.setTimeout(() => {
          if (this.disposed || generation !== this.generation) return;
          if (video.readyState < 3 && Math.abs(video.currentTime - startTime) < 0.5) {
            this.fail('mse-seek-no-frames');
          }
        }, 10000);
      } catch (err) {
        if (!this.disposed && generation === this.generation) {
          this.fail(`mse-seek: ${directErrorMessage(err)}`);
        }
      }
    })();
  };

  release = () => {
    if (this.disposed) return;
    this.disposed = true;
    this.generation += 1;
    if (this.seekWatchdog) window.clearTimeout(this.seekWatchdog);
    if (this.video) this.video.removeEventListener('seeking', this.handleSeeking);
    this.video = null;
    this.onFail = null;
    this.sourceBuffer = null;
    this.mediaSource = null;
    try { URL.revokeObjectURL(this.url); } catch { void 0; }
    mseSessionCount = Math.max(0, mseSessionCount - 1);
    if (registry.size === 0 && mseSessionCount === 0 && activeClient) {
      void disconnectActiveClient();
    }
  };
}

const prepareEntry = async (
  ref: TelegramStreamRef,
  sizeHint: number,
  mimeHint: string,
): Promise<FileEntry> => {
  if (!ref.session) throw new Error('Sesi Telegram tidak ada di URL stream');
  const client = await getClient(ref.session);
  const message = await runStep('fetch-message', () => withTimeout(
    fetchMessage(client, ref.chatId, ref.messageId),
    FETCH_MESSAGE_TIMEOUT_MS,
    'mengambil file Telegram',
  ));
  const doc = message.media?.document;
  const size = documentSize(doc) || sizeHint;
  if (!size) throw new Error('Ukuran file Telegram tidak diketahui');
  const entry: FileEntry = {
    chatId: ref.chatId,
    messageId: ref.messageId,
    size,
    mime: doc?.mimeType || mimeHint || 'video/mp4',
    media: message.media,
    chunks: new Map(),
    inflight: new Map(),
  };
  // Buktikan jalur chunk (termasuk DC media) benar-benar jalan sebelum
  // player diberi jalur direct; kalau gagal, fallback terjadi segera
  // dengan alasan terbaca di log, bukan watchdog.
  await runStep('chunk-prefetch', () => withTimeout(fetchChunk(entry, 0), FETCH_MESSAGE_TIMEOUT_MS, 'chunk pertama Telegram'));
  return entry;
};

const prepareDirectPlaybackInner = async (
  ref: TelegramStreamRef,
  sizeHint: number,
  mimeHint: string,
  durationHint: number,
): Promise<DirectPlayback> => {
  const swControlled = 'serviceWorker' in navigator && isStreamController();
  if (swControlled) {
    installSwListener();
    const entry = await prepareEntry(ref, sizeHint, mimeHint);
    const token = `${ref.chatId.replace('-', 'n')}-${ref.messageId}-${Math.random().toString(36).slice(2, 10)}`;
    registry.set(token, entry);
    const url = `/tg-stream/${token}`;
    directBeacon('direct-mode', true, 0, 'sw');
    return {
      kind: 'sw',
      url,
      attach: () => void 0,
      release: () => releaseDirectStream(url),
    };
  }
  if (mseSupported() && mseMimeCandidates(mimeHint || 'video/mp4').length) {
    // SW tetap didaftarkan di latar untuk kunjungan berikutnya, tapi
    // play kali ini tidak menunggu controller yang tidak kunjung datang.
    registerStreamServiceWorkerEarly();
    const entry = await prepareEntry(ref, sizeHint, mimeHint);
    const session = new MseDirectSession(entry, durationHint);
    directBeacon('direct-mode', true, 0, 'mse sw-not-controlled');
    return {
      kind: 'mse',
      url: session.url,
      attach: session.attach,
      release: session.release,
    };
  }
  // MSE tidak didukung: jalur lama, tunggu SW terkontrol.
  const swReady = await runStep('service-worker', () => ensureServiceWorker());
  if (!swReady) throw new Error('Service worker belum aktif');
  installSwListener();
  const entry = await prepareEntry(ref, sizeHint, mimeHint);
  const token = `${ref.chatId.replace('-', 'n')}-${ref.messageId}-${Math.random().toString(36).slice(2, 10)}`;
  registry.set(token, entry);
  const url = `/tg-stream/${token}`;
  directBeacon('direct-mode', true, 0, 'sw-after-wait');
  return {
    kind: 'sw',
    url,
    attach: () => void 0,
    release: () => releaseDirectStream(url),
  };
};

export const releaseDirectStream = (url: string) => {
  const match = /\/tg-stream\/(.+)$/.exec(url || '');
  if (match) registry.delete(match[1]);
  if (registry.size === 0 && mseSessionCount === 0 && activeClient) {
    void disconnectActiveClient();
  }
};

export const prepareDirectPlayback = async (
  ref: TelegramStreamRef,
  sizeHint: number,
  mimeHint: string,
  durationHint = 0,
): Promise<DirectPlayback> => {
  const startedAt = performance.now();
  directBeacon('build', true, 0, `version=${BUILD_VERSION}`);
  directBeacon('prepare-start', true, 0);
  try {
    const playback = await withTimeout(
      prepareDirectPlaybackInner(ref, sizeHint, mimeHint, durationHint),
      PREPARE_BUDGET_MS,
      'menyiapkan stream langsung',
    );
    directBeacon('prepare-ok', true, Math.round(performance.now() - startedAt), playback.kind);
    return playback;
  } catch (err) {
    directBeacon('prepare-fail', false, Math.round(performance.now() - startedAt), directErrorMessage(err));
    // Jangan biarkan klien yang macet meracuni percobaan berikutnya:
    // batalkan generasi klien, bersihkan promise, putuskan koneksi.
    clientGeneration += 1;
    clientPromise = null;
    clientSession = '';
    dialogsPromise = null;
    void disconnectActiveClient();
    throw err;
  }
};

export const prepareDirectStream = async (
  ref: TelegramStreamRef,
  sizeHint: number,
  mimeHint: string,
): Promise<string> => (await prepareDirectPlayback(ref, sizeHint, mimeHint)).url;
