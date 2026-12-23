// src/react/config/agentlanguage.ts
export type AgentLanguage = "id" | "en";

export const detectAgentLanguage = (): AgentLanguage => {
  return "en";
};

export interface AgentProcessStrings {
  working: string;
  process: string;
  steps: string;
  failed: string;
  viewThought: string;
  viewResult: string;
  stop: string;
  tokensUsed: string;
  cancelled: string;
  understanding: string;
  usingTool: string;
  toolDone: string;
  runningOnKaggle: string;
}

const AGENT_PROCESS_STRINGS: Record<AgentLanguage, AgentProcessStrings> = {
  id: {
    working: "Bekerja…",
    process: "Proses",
    steps: "langkah",
    failed: "gagal",
    viewThought: "Lihat pikiran",
    viewResult: "Lihat hasil",
    stop: "Berhenti",
    tokensUsed: "Token dipakai",
    cancelled: "Dibatalkan oleh user.",
    understanding: "Memahami permintaan…",
    usingTool: "Memakai tool",
    toolDone: "selesai",
    runningOnKaggle: "Berjalan di Kaggle",
  },
  en: {
    working: "Working…",
    process: "Process",
    steps: "steps",
    failed: "failed",
    viewThought: "View thought",
    viewResult: "View result",
    stop: "Stop",
    tokensUsed: "Tokens used",
    cancelled: "Cancelled by user.",
    understanding: "Understanding the request…",
    usingTool: "Using tool",
    toolDone: "done",
    runningOnKaggle: "Running on Kaggle",
  },
};

export const getAgentProcessStrings = (lang: AgentLanguage): AgentProcessStrings =>
  AGENT_PROCESS_STRINGS[lang];

export interface AgentUserContext {
  timezone: string;
  local_time: string;
  locale: string;
  date: string;
  time: string;
}

export const detectUserContext = (): AgentUserContext => {
  const now = new Date();
  let timezone = "UTC";
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    timezone = "UTC";
  }
  const pad = (n: number) => String(n).padStart(2, "0");
  const offsetMin = -now.getTimezoneOffset();
  const sign = offsetMin >= 0 ? "+" : "-";
  const abs = Math.abs(offsetMin);
  const localISO =
    `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}` +
    `T${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}` +
    `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
  const locale = typeof navigator !== "undefined" ? (navigator.language || "") : "";
  let date = "";
  let time = "";
  try {
    date = now.toLocaleDateString(locale || undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    time = now.toLocaleTimeString(locale || undefined, { hour: "2-digit", minute: "2-digit" });
  } catch {
    date = "";
    time = "";
  }
  return {
    timezone,
    local_time: localISO,
    locale,
    date,
    time,
  };
};

const AGENT_TOOL_LABELS: Record<string, Record<AgentLanguage, string>> = {
  list_dir: { id: "Memeriksa isi folder…", en: "Checking folder contents…" },
  read_file: { id: "Membaca file…", en: "Reading file…" },
  patch_file: { id: "Mengedit file…", en: "Editing file…" },
  write_file: { id: "Menulis file…", en: "Writing file…" },
  delete_path: { id: "Menghapus…", en: "Deleting…" },
  move_path: { id: "Memindah file…", en: "Moving file…" },
  run_bash: { id: "Menjalankan perintah…", en: "Running command…" },
  web_search: { id: "Mencari di web…", en: "Searching the web…" },
  web_image_search: { id: "Mencari gambar…", en: "Searching images…" },
  web_fetch: { id: "Mengambil halaman web…", en: "Fetching web page…" },
  inspect_image: { id: "Menganalisis gambar…", en: "Analyzing image…" },
  read_document: { id: "Membaca dokumen…", en: "Reading document…" },
  remember: { id: "Mengingat…", en: "Remembering…" },
};

export const describeAgentTool = (name: string, lang: AgentLanguage): string | null => {
  const entry = AGENT_TOOL_LABELS[name];
  return entry ? entry[lang] : null;
};
