// src/react/feature/agentuiblocks.tsx
import React from "react";
import {
  Info, CircleCheck, TriangleAlert, CircleAlert, Lightbulb, Rocket, Globe,
  Search, Calendar, Clock, Settings, Star, Zap, BookOpen, Database, Eye,
  ShieldCheck, ArrowDown, ArrowRight, Check, X, Minus, Circle, Flag, Heart,
  GraduationCap, Code, ListChecks, TrendingUp, Layers, Timer, GitBranch,
  Folder, FileText, MapPin, Brain, Sparkles, Wrench, User, Link, Download,
  Image as ImageIcon, Cpu, MemoryStick, Gauge, Activity, Terminal, Wifi,
  Battery, HardDrive, Server, type LucideIcon,
} from "lucide-react";

const MAX_ITEMS = 12;
const MAX_TEXT = 500;
const MAX_RAW = 20000;

const ICONS: Record<string, LucideIcon> = {
  info: Info, check: CircleCheck, success: CircleCheck, warning: TriangleAlert,
  alert: TriangleAlert, error: CircleAlert, tip: Lightbulb, lightbulb: Lightbulb,
  rocket: Rocket, globe: Globe, search: Search, calendar: Calendar, clock: Clock,
  settings: Settings, star: Star, zap: Zap, book: BookOpen, database: Database,
  eye: Eye, shield: ShieldCheck, arrow: ArrowRight, flag: Flag, heart: Heart,
  school: GraduationCap, code: Code, list: ListChecks, chart: TrendingUp,
  layers: Layers, timer: Timer, branch: GitBranch, folder: Folder, file: FileText,
  pin: MapPin, brain: Brain, sparkles: Sparkles, wrench: Wrench, user: User,
  link: Link, download: Download, image: ImageIcon, cpu: Cpu, memory: MemoryStick,
  gauge: Gauge, activity: Activity, terminal: Terminal, wifi: Wifi,
  battery: Battery, harddrive: HardDrive, server: Server,
};

const iconFor = (name: unknown, fallback: LucideIcon): LucideIcon =>
  (typeof name === "string" && ICONS[name.toLowerCase()]) || fallback;

const stripUiMarkdown = (s: string): string =>
  s
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");

const str = (v: unknown, fallback = ""): string =>
  typeof v === "string" ? stripUiMarkdown(v.slice(0, MAX_TEXT)) : fallback;

const strArr = (v: unknown, max = MAX_ITEMS): string[] =>
  Array.isArray(v)
    ? v.filter((x): x is string => typeof x === "string").slice(0, max).map((s) => stripUiMarkdown(s.slice(0, MAX_TEXT)))
    : [];

const numArr = (v: unknown, max = MAX_ITEMS): number[] =>
  Array.isArray(v)
    ? v.filter((x): x is number => typeof x === "number" && Number.isFinite(x)).slice(0, max)
    : [];

const objArr = (v: unknown, max = MAX_ITEMS): Record<string, unknown>[] =>
  Array.isArray(v)
    ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x)).slice(0, max)
    : [];

type UiData = { type: string; [key: string]: unknown };

const UI_TYPES = new Set([
  "card", "steps", "flow", "timeline", "compare", "chart", "checklist", "stats",
]);

const tryParseUi = (text: string): UiData | null => {
  const tryOnce = (candidate: string): UiData | null => {
    try {
      const data: unknown = JSON.parse(candidate);
      if (!data || typeof data !== "object" || Array.isArray(data)) return null;
      if (typeof (data as UiData).type !== "string") return null;
      if (!UI_TYPES.has((data as UiData).type.toLowerCase())) return null;
      return data as UiData;
    } catch {
      return null;
    }
  };
  const trimmed = text.trim();
  return tryOnce(trimmed)
    ?? tryOnce(trimmed.replace(/,\s*([}\]])/g, "$1"))
    ?? tryOnce(closeUiJson(trimmed));
};

const closeUiJson = (raw: string): string => {
  let text = raw.replace(/\r?\n/g, " ").trim().replace(/,\s*$/, "");
  const stack: string[] = [];
  let inStr = false;
  let esc = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === '"') inStr = false;
    } else if (c === '"') {
      inStr = true;
    } else if (c === "{" || c === "[") {
      stack.push(c);
    } else if (c === "}" || c === "]") {
      const open = stack[stack.length - 1];
      if ((c === "}" && open === "{") || (c === "]" && open === "[")) stack.pop();
    }
  }
  if (inStr) text += '"';
  while (stack.length) text += stack.pop() === "{" ? "}" : "]";
  return text;
};

const lastCommaOutsideString = (text: string): number => {
  let last = -1;
  let inStr = false;
  let esc = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === '"') inStr = false;
    } else if (c === '"') {
      inStr = true;
    } else if (c === ",") {
      last = i;
    }
  }
  return last;
};

export const parsePartialUi = (
  raw: string,
): { json: string; data: UiData } | null => {
  if (!raw || raw.trim().length > MAX_RAW) return null;
  const direct = tryParseUi(raw);
  if (direct) return { json: raw.trim(), data: direct };
  let candidate = closeUiJson(raw);
  for (let n = 0; n < 12; n++) {
    const parsed = tryParseUi(candidate);
    if (parsed) return { json: candidate, data: parsed };
    const cut = lastCommaOutsideString(candidate);
    if (cut < 0) return null;
    candidate = closeUiJson(candidate.slice(0, cut));
  }
  return null;
};

const parseUi = (raw: string): UiData | null => {
  if (!raw || raw.length > MAX_RAW) return null;
  return tryParseUi(raw);
};

export const isUiJson = (raw: string): boolean =>
  !!raw && raw.trim().length <= MAX_RAW && tryParseUi(raw) !== null;

export const extractUiJson = (
  text: string,
): { json: string; start: number; end: number } | null => {
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== "{") continue;
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let j = i; j < text.length; j++) {
      const c = text[j];
      if (inStr) {
        if (esc) esc = false;
        else if (c === "\\") esc = true;
        else if (c === '"') inStr = false;
      } else if (c === '"') {
        inStr = true;
      } else if (c === "{") {
        depth++;
      } else if (c === "}") {
        depth--;
        if (depth === 0) {
          const candidate = text.slice(i, j + 1);
          if (tryParseUi(candidate)) return { json: candidate, start: i, end: j + 1 };
          break;
        }
      }
    }
  }
  return null;
};

const UiTitle = ({ title }: { title: string }) =>
  title ? <div className="aiagent-ui-title">{title}</div> : null;

const TONE_ICON: Record<string, LucideIcon> = {
  info: Info, success: CircleCheck, warning: TriangleAlert, error: CircleAlert, tip: Lightbulb,
};

const UiCard = ({ data }: { data: UiData }) => {
  const tone = ["info", "success", "warning", "error", "tip"].includes(str(data.tone)) ? str(data.tone) : "info";
  const Icon = iconFor(data.icon, TONE_ICON[tone]);
  return (
    <div className={`aiagent-ui-card tone-${tone}`}>
      <span className="aiagent-ui-card-icon"><Icon size={20} /></span>
      <div className="aiagent-ui-card-body">
        {str(data.title) ? <div className="aiagent-ui-card-title">{str(data.title)}</div> : null}
        {str(data.body) ? <div className="aiagent-ui-card-text">{str(data.body)}</div> : null}
      </div>
    </div>
  );
};

const UiSteps = ({ data }: { data: UiData }) => {
  const items = objArr(data.items).filter((it) => str(it.title) || str(it.text));
  if (!items.length) return null;
  return (
    <div className="aiagent-ui-block">
      <UiTitle title={str(data.title)} />
      <ol className="aiagent-ui-steps">
        {items.map((it, i) => (
          <li key={i} className="aiagent-ui-step">
            <span className="aiagent-ui-step-num">{i + 1}</span>
            <div>
              {str(it.title) ? <div className="aiagent-ui-step-title">{str(it.title)}</div> : null}
              {str(it.text) ? <div className="aiagent-ui-step-text">{str(it.text)}</div> : null}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
};

const UiFlow = ({ data }: { data: UiData }) => {
  const items = objArr(data.items).filter((it) => str(it.label) || str(it.text));
  if (!items.length) return null;
  return (
    <div className="aiagent-ui-block">
      <UiTitle title={str(data.title)} />
      <div className="aiagent-ui-flow">
        {items.map((it, i) => (
          <React.Fragment key={i}>
            {i > 0 ? <ArrowDown size={16} className="aiagent-ui-flow-arrow" /> : null}
            <div className="aiagent-ui-flow-node">
              {str(it.label) ? <div className="aiagent-ui-flow-label">{str(it.label)}</div> : null}
              {str(it.text) ? <div className="aiagent-ui-flow-text">{str(it.text)}</div> : null}
            </div>
          </React.Fragment>
        ))}
      </div>
    </div>
  );
};

const UiTimeline = ({ data }: { data: UiData }) => {
  const items = objArr(data.items).filter((it) => str(it.title) || str(it.text) || str(it.date));
  if (!items.length) return null;
  return (
    <div className="aiagent-ui-block">
      <UiTitle title={str(data.title)} />
      <ol className="aiagent-ui-timeline">
        {items.map((it, i) => (
          <li key={i} className="aiagent-ui-timeline-item">
            <span className="aiagent-ui-timeline-dot" />
            <div>
              {str(it.date) ? <div className="aiagent-ui-timeline-date">{str(it.date)}</div> : null}
              {str(it.title) ? <div className="aiagent-ui-timeline-title">{str(it.title)}</div> : null}
              {str(it.text) ? <div className="aiagent-ui-timeline-text">{str(it.text)}</div> : null}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
};

const UiCompare = ({ data }: { data: UiData }) => {
  const columns = objArr(data.columns, 4).filter((c) => str(c.title) || strArr(c.items).length > 0);
  if (!columns.length) return null;
  return (
    <div className="aiagent-ui-block">
      <UiTitle title={str(data.title)} />
      <div className="aiagent-ui-compare">
        {columns.map((col, i) => {
          const tone = str(col.tone);
          const ToneIcon = tone === "good" ? Check : tone === "bad" ? X : Minus;
          return (
            <div key={i} className={`aiagent-ui-compare-col tone-${tone === "good" || tone === "bad" ? tone : "neutral"}`}>
              {str(col.title) ? <div className="aiagent-ui-compare-title">{str(col.title)}</div> : null}
              <ul>
                {strArr(col.items).map((item, j) => (
                  <li key={j}><ToneIcon size={13} className="aiagent-ui-compare-icon" /><span>{item}</span></li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const UiChart = ({ data }: { data: UiData }) => {
  const labels = strArr(data.labels);
  const values = numArr(data.values);
  const rows = labels.slice(0, values.length).map((label, i) => ({ label, value: values[i] }));
  if (!rows.length) return null;
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <div className="aiagent-ui-block">
      <UiTitle title={str(data.title)} />
      <div className="aiagent-ui-chart">
        {rows.map((row, i) => (
          <div key={i} className="aiagent-ui-chart-row">
            <span className="aiagent-ui-chart-label">{row.label}</span>
            <span className="aiagent-ui-chart-track">
              <span className="aiagent-ui-chart-fill" style={{ width: `${Math.max(2, (row.value / max) * 100)}%` }} />
            </span>
            <span className="aiagent-ui-chart-value">{row.value.toLocaleString()}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

const UiChecklist = ({ data }: { data: UiData }) => {
  const items = objArr(data.items).filter((it) => str(it.text));
  if (!items.length) return null;
  return (
    <div className="aiagent-ui-block">
      <UiTitle title={str(data.title)} />
      <ul className="aiagent-ui-checklist">
        {items.map((it, i) => (
          <li key={i} className={it.done === true ? "done" : ""}>
            {it.done === true ? <CircleCheck size={15} /> : <Circle size={15} />}
            <span>{str(it.text)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
};

const UiStats = ({ data }: { data: UiData }) => {
  const items = objArr(data.items, 6).filter((it) => str(it.label) || str(it.value));
  if (!items.length) return null;
  return (
    <div className="aiagent-ui-block">
      <UiTitle title={str(data.title)} />
      <div className="aiagent-ui-stats">
        {items.map((it, i) => (
          <div key={i} className="aiagent-ui-stat">
            {str(it.value) ? <div className="aiagent-ui-stat-value">{str(it.value)}</div> : null}
            {str(it.label) ? <div className="aiagent-ui-stat-label">{str(it.label)}</div> : null}
            {str(it.note) ? <div className="aiagent-ui-stat-note">{str(it.note)}</div> : null}
          </div>
        ))}
      </div>
    </div>
  );
};

export const UiBlock: React.FC<{ raw: string }> = ({ raw }) => {
  const data = parseUi(raw);
  if (!data) {
    return (
      <div className="aiagent-code-block-wrapper">
        <pre className="aiagent-ui-fallback">{raw.slice(0, MAX_RAW)}</pre>
      </div>
    );
  }
  switch (data.type) {
    case "card": return <UiCard data={data} />;
    case "steps": return <UiSteps data={data} />;
    case "flow": return <UiFlow data={data} />;
    case "timeline": return <UiTimeline data={data} />;
    case "compare": return <UiCompare data={data} />;
    case "chart": return <UiChart data={data} />;
    case "checklist": return <UiChecklist data={data} />;
    case "stats": return <UiStats data={data} />;
    default:
      return (
        <div className="aiagent-code-block-wrapper">
          <pre className="aiagent-ui-fallback">{raw.slice(0, MAX_RAW)}</pre>
        </div>
      );
  }
};
