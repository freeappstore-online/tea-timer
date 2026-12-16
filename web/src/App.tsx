import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { initApp } from "@freeappstore/sdk";
import {
  type NavItem,
  PageHeader,
  Shell,
  useToast,
} from "@freeappstore/sdk/ui";
import { getPreference, setPreference } from "@freeappstore/sdk/persist";

export const fas = initApp({ appId: "tea-timer" });

// ─── Tea data ────────────────────────────────────────────────────────────────

export type TeaType = "green" | "black" | "oolong" | "herbal" | "white";

export interface TeaProfile {
  id: TeaType;
  name: string;
  emoji: string;
  color: string;
  tempC: number;
  tempF: number;
  steepSec: number;
  notes: string;
}

export const TEA_PROFILES: Record<TeaType, TeaProfile> = {
  green: {
    id: "green",
    name: "Green Tea",
    emoji: "🍵",
    color: "#5c8a3c",
    tempC: 75,
    tempF: 167,
    steepSec: 120,
    notes: "Lower temperature preserves delicate grassy notes.",
  },
  white: {
    id: "white",
    name: "White Tea",
    emoji: "🌸",
    color: "#b07d9e",
    tempC: 70,
    tempF: 158,
    steepSec: 180,
    notes: "Very gentle heat for subtle floral flavours.",
  },
  oolong: {
    id: "oolong",
    name: "Oolong Tea",
    emoji: "🫖",
    color: "#c07a30",
    tempC: 85,
    tempF: 185,
    steepSec: 180,
    notes: "Medium heat unlocks complex roasted and floral notes.",
  },
  black: {
    id: "black",
    name: "Black Tea",
    emoji: "☕",
    color: "#7c3d12",
    tempC: 95,
    tempF: 203,
    steepSec: 240,
    notes: "Full boil or just off-boil for bold, malty flavour.",
  },
  herbal: {
    id: "herbal",
    name: "Herbal Tea",
    emoji: "🌿",
    color: "#2e7d6e",
    tempC: 100,
    tempF: 212,
    steepSec: 300,
    notes: "Full boil releases herbal oils and flavours fully.",
  },
};

export const TEA_ORDER: TeaType[] = ["green", "white", "oolong", "black", "herbal"];

// ─── Brew history ─────────────────────────────────────────────────────────────

export interface BrewRecord {
  id: string;
  teaType: TeaType;
  startedAt: number;
  durationSec: number;
  tempC: number;
}

const HISTORY_NS = "tea-timer";
const HISTORY_KEY = "brew-history";
const MAX_HISTORY = 50;

function isBrewRecord(r: unknown): r is BrewRecord {
  if (typeof r !== "object" || r === null) return false;
  const rec = r as Record<string, unknown>;
  return (
    typeof rec.id === "string" &&
    typeof rec.teaType === "string" &&
    typeof rec.startedAt === "number" &&
    typeof rec.durationSec === "number" &&
    typeof rec.tempC === "number"
  );
}

function validateHistory(v: unknown): v is BrewRecord[] {
  return Array.isArray(v) && v.every(isBrewRecord);
}

function loadHistory(): BrewRecord[] {
  const result = getPreference<BrewRecord[]>(HISTORY_NS, HISTORY_KEY, validateHistory);
  if (result.ok) return result.value;
  return [];
}

function saveHistory(records: BrewRecord[]): void {
  setPreference(HISTORY_NS, HISTORY_KEY, records, validateHistory);
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function formatDate(ts: number): string {
  return new Date(ts).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// ─── Chime (Web Audio API) ────────────────────────────────────────────────────

function playChime(): void {
  try {
    const ctx = new AudioContext();
    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = "sine";
      osc.frequency.value = freq;
      const start = ctx.currentTime + i * 0.22;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.35, start + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.6);
      osc.start(start);
      osc.stop(start + 0.65);
    });
  } catch {
    // Audio not available — silent fail
  }
}

// ─── Icons ────────────────────────────────────────────────────────────────────

function Icon({ d, size = 20 }: { d: string; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={d} />
    </svg>
  );
}

// ─── Timer ring ───────────────────────────────────────────────────────────────

function TimerRing({
  progress,
  color,
  done,
}: {
  progress: number;
  color: string;
  done: boolean;
}) {
  const r = 80;
  const circ = 2 * Math.PI * r;
  const dash = circ * progress;

  return (
    <svg
      viewBox="0 0 200 200"
      width="200"
      height="200"
      aria-hidden="true"
      className={done ? "brew-complete" : ""}
    >
      <circle cx="100" cy="100" r={r} fill="none" stroke="var(--line)" strokeWidth="10" />
      <circle
        cx="100"
        cy="100"
        r={r}
        fill="none"
        stroke={color}
        strokeWidth="10"
        strokeDasharray={`${dash} ${circ}`}
        strokeLinecap="round"
        transform="rotate(-90 100 100)"
        style={{ transition: "stroke-dasharray 0.5s linear" }}
      />
    </svg>
  );
}

// ─── Steam SVG ────────────────────────────────────────────────────────────────

function Steam({ active }: { active: boolean }) {
  if (!active) return null;
  return (
    <div className="flex gap-3 justify-center mb-1 h-8 overflow-hidden" aria-hidden="true">
      <svg width="8" height="28" viewBox="0 0 8 28" className="steam-1">
        <path d="M4 28 Q8 21 4 14 Q0 7 4 0" stroke="var(--muted)" strokeWidth="2" fill="none" strokeLinecap="round" />
      </svg>
      <svg width="8" height="28" viewBox="0 0 8 28" className="steam-2">
        <path d="M4 28 Q0 21 4 14 Q8 7 4 0" stroke="var(--muted)" strokeWidth="2" fill="none" strokeLinecap="round" />
      </svg>
      <svg width="8" height="28" viewBox="0 0 8 28" className="steam-3">
        <path d="M4 28 Q8 21 4 14 Q0 7 4 0" stroke="var(--muted)" strokeWidth="2" fill="none" strokeLinecap="round" />
      </svg>
    </div>
  );
}

// ─── Shared timer state ───────────────────────────────────────────────────────

interface TimerState {
  teaType: TeaType;
  totalSec: number;
  remainingSec: number;
  running: boolean;
  done: boolean;
}

// ─── Timer Screen ─────────────────────────────────────────────────────────────

function TimerScreen({
  timer,
  setTimer,
  onBrewComplete,
}: {
  timer: TimerState | null;
  setTimer: React.Dispatch<React.SetStateAction<TimerState | null>>;
  onBrewComplete: (record: BrewRecord) => void;
}) {
  const toast = useToast();
  const [selected, setSelected] = useState<TeaType>("green");
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startTsRef = useRef<number>(0);
  const brewIdRef = useRef<string>("");
  const onBrewCompleteRef = useRef(onBrewComplete);
  onBrewCompleteRef.current = onBrewComplete;

  // Tick
  useEffect(() => {
    if (!timer?.running) {
      if (intervalRef.current) clearInterval(intervalRef.current);
      return;
    }
    intervalRef.current = setInterval(() => {
      setTimer((prev) => {
        if (!prev || !prev.running) return prev;
        const next = prev.remainingSec - 1;
        if (next <= 0) {
          playChime();
          onBrewCompleteRef.current({
            id: brewIdRef.current,
            teaType: prev.teaType,
            startedAt: startTsRef.current,
            durationSec: prev.totalSec,
            tempC: TEA_PROFILES[prev.teaType].tempC,
          });
          return { ...prev, remainingSec: 0, running: false, done: true };
        }
        return { ...prev, remainingSec: next };
      });
    }, 1000);
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [timer?.running, setTimer]);

  const profile = TEA_PROFILES[selected];
  const activeProfile = timer ? TEA_PROFILES[timer.teaType] : profile;
  const progress = timer ? (timer.totalSec - timer.remainingSec) / timer.totalSec : 0;

  function startBrew() {
    const p = TEA_PROFILES[selected];
    brewIdRef.current = `${selected}-${Date.now()}`;
    startTsRef.current = Date.now();
    setTimer({
      teaType: selected,
      totalSec: p.steepSec,
      remainingSec: p.steepSec,
      running: true,
      done: false,
    });
    toast.show(`Brewing ${p.name}…`, { variant: "success" });
  }

  function pauseResume() {
    setTimer((prev) => (prev ? { ...prev, running: !prev.running } : prev));
  }

  function stopBrew() {
    if (intervalRef.current) clearInterval(intervalRef.current);
    setTimer(null);
  }

  return (
    <div className="max-w-lg mx-auto px-4 pb-8">
      <PageHeader title="Brew Timer" />

      {/* Tea selector (hidden while timer active) */}
      {!timer && (
        <div className="mb-6">
          <p className="text-sm font-semibold mb-3" style={{ color: "var(--muted)" }}>
            Choose your tea
          </p>
          <div className="grid grid-cols-5 gap-2">
            {TEA_ORDER.map((id) => {
              const p = TEA_PROFILES[id];
              const active = selected === id;
              return (
                <button
                  key={id}
                  onClick={() => setSelected(id)}
                  aria-pressed={active}
                  className="flex flex-col items-center gap-1 py-3 px-1 rounded-xl border-2 transition-all text-xs font-semibold"
                  style={{
                    borderColor: active ? p.color : "var(--line)",
                    background: active ? p.color + "18" : "var(--panel)",
                    color: active ? p.color : "var(--muted)",
                  }}
                >
                  <span className="text-2xl leading-none">{p.emoji}</span>
                  <span className="leading-tight text-center">{p.name.split(" ")[0]}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Info card */}
      <div
        className="rounded-2xl p-5 mb-6"
        style={{
          background: activeProfile.color + "12",
          border: `1.5px solid ${activeProfile.color}30`,
        }}
      >
        <div className="flex items-center gap-3 mb-3">
          <span className="text-4xl">{activeProfile.emoji}</span>
          <div>
            <h2
              className="text-xl font-bold"
              style={{ fontFamily: "Fraunces, serif", color: activeProfile.color }}
            >
              {activeProfile.name}
            </h2>
            <p className="text-xs" style={{ color: "var(--muted)" }}>
              {activeProfile.notes}
            </p>
          </div>
        </div>
        <div className="flex gap-4">
          <div className="flex items-center gap-1.5 text-sm font-semibold" style={{ color: "var(--ink)" }}>
            <Icon d="M12 2a10 10 0 1 0 0 20A10 10 0 0 0 12 2zm0 5v5l3 3" size={16} />
            {formatTime(activeProfile.steepSec)}
          </div>
          <div className="flex items-center gap-1.5 text-sm font-semibold" style={{ color: "var(--ink)" }}>
            <Icon d="M14 14.76V3.5a2.5 2.5 0 0 0-5 0v11.26a4.5 4.5 0 1 0 5 0z" size={16} />
            {activeProfile.tempC}°C / {activeProfile.tempF}°F
          </div>
        </div>
      </div>

      {/* Timer ring */}
      <div className="flex flex-col items-center mb-6">
        <Steam active={timer !== null && !timer.done} />
        <div className="relative flex items-center justify-center">
          <TimerRing progress={progress} color={activeProfile.color} done={timer?.done ?? false} />
          <div className="absolute flex flex-col items-center">
            {timer ? (
              <>
                <span
                  className={`text-4xl font-bold tabular-nums ${timer.running && !timer.done ? "timer-pulse" : ""}`}
                  style={{
                    fontFamily: "Fraunces, serif",
                    color: timer.done ? activeProfile.color : "var(--ink)",
                  }}
                >
                  {timer.done ? "Done!" : formatTime(timer.remainingSec)}
                </span>
                {!timer.done && (
                  <span className="text-xs mt-1" style={{ color: "var(--muted)" }}>
                    {timer.running ? "steeping…" : "paused"}
                  </span>
                )}
                {timer.done && (
                  <span className="text-xs mt-1" style={{ color: "var(--muted)" }}>
                    enjoy your tea ☕
                  </span>
                )}
              </>
            ) : (
              <span
                className="text-4xl font-bold"
                style={{ fontFamily: "Fraunces, serif", color: "var(--muted)" }}
              >
                {formatTime(profile.steepSec)}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Controls */}
      <div className="flex gap-3 justify-center">
        {!timer ? (
          <button
            onClick={startBrew}
            className="flex items-center gap-2 px-8 py-3 rounded-xl font-bold text-white transition-opacity hover:opacity-90 active:opacity-80"
            style={{ background: profile.color, minHeight: 44 }}
          >
            <Icon d="M5 3l14 9-14 9V3z" size={18} />
            Start Brewing
          </button>
        ) : (
          <>
            {!timer.done && (
              <button
                onClick={pauseResume}
                className="flex items-center gap-2 px-6 py-3 rounded-xl font-bold border-2 transition-colors"
                style={{
                  borderColor: activeProfile.color,
                  color: activeProfile.color,
                  background: "transparent",
                  minHeight: 44,
                }}
              >
                {timer.running ? (
                  <>
                    <Icon d="M6 4h4v16H6zM14 4h4v16h-4z" size={18} />
                    Pause
                  </>
                ) : (
                  <>
                    <Icon d="M5 3l14 9-14 9V3z" size={18} />
                    Resume
                  </>
                )}
              </button>
            )}
            <button
              onClick={stopBrew}
              className="flex items-center gap-2 px-6 py-3 rounded-xl font-bold border-2 transition-colors"
              style={{
                borderColor: "var(--line)",
                color: "var(--muted)",
                background: "transparent",
                minHeight: 44,
              }}
            >
              <Icon d="M18 6L6 18M6 6l12 12" size={18} />
              {timer.done ? "New Brew" : "Stop"}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

// ─── History Screen ───────────────────────────────────────────────────────────

function HistoryScreen({
  history,
  onClear,
}: {
  history: BrewRecord[];
  onClear: () => void;
}) {
  const toast = useToast();

  function handleClear() {
    onClear();
    toast.show("History cleared", { variant: "success" });
  }

  return (
    <div className="max-w-lg mx-auto px-4 pb-8">
      <PageHeader title="Brew History" />

      {history.length === 0 ? (
        <div
          className="flex flex-col items-center justify-center py-20 gap-3"
          style={{ color: "var(--muted)" }}
        >
          <span className="text-5xl">🫖</span>
          <p className="text-base font-semibold">No brews yet</p>
          <p className="text-sm text-center">Start your first brew on the Timer screen.</p>
        </div>
      ) : (
        <>
          <div className="flex justify-between items-center mb-4">
            <p className="text-sm font-semibold" style={{ color: "var(--muted)" }}>
              {history.length} brew{history.length !== 1 ? "s" : ""} recorded
            </p>
            <button
              onClick={handleClear}
              className="text-sm font-semibold px-3 py-1.5 rounded-lg transition-colors"
              style={{ color: "var(--danger)", background: "var(--panel)", minHeight: 36 }}
            >
              Clear all
            </button>
          </div>
          <ul className="flex flex-col gap-3">
            {[...history].reverse().map((rec) => {
              const p = TEA_PROFILES[rec.teaType] ?? TEA_PROFILES.green;
              return (
                <li
                  key={rec.id}
                  className="rounded-2xl p-4 flex items-center gap-4"
                  style={{ background: "var(--panel)", border: "1px solid var(--line)" }}
                >
                  <span className="text-3xl">{p.emoji}</span>
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-sm" style={{ color: "var(--ink)" }}>
                      {p.name}
                    </p>
                    <p className="text-xs" style={{ color: "var(--muted)" }}>
                      {formatTime(rec.durationSec)} steep · {rec.tempC}°C
                    </p>
                  </div>
                  <p className="text-xs shrink-0" style={{ color: "var(--muted)" }}>
                    {formatDate(rec.startedAt)}
                  </p>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}

// ─── AI Screen ────────────────────────────────────────────────────────────────

interface AITool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  readOnly: boolean;
  destructive: boolean;
  handler: (args: Record<string, unknown>) => Promise<unknown>;
}

function AIScreen({
  timer,
  setTimer,
  history,
  onBrewComplete,
}: {
  timer: TimerState | null;
  setTimer: React.Dispatch<React.SetStateAction<TimerState | null>>;
  history: BrewRecord[];
  onBrewComplete: (r: BrewRecord) => void;
}) {
  const [status, setStatus] = useState<string>("disconnected");
  const [sessionActive, setSessionActive] = useState(false);
  const sessionRef = useRef<{ stop: () => void } | null>(null);

  const timerRef = useRef(timer);
  const historyRef = useRef(history);
  const onBrewCompleteRef = useRef(onBrewComplete);
  timerRef.current = timer;
  historyRef.current = history;
  onBrewCompleteRef.current = onBrewComplete;

  const startBrewIdRef = useRef<string>("");
  const startTsRef = useRef<number>(0);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Tick for AI-started brews
  useEffect(() => {
    if (!timer?.running) {
      if (intervalRef.current) clearInterval(intervalRef.current);
      return;
    }
    intervalRef.current = setInterval(() => {
      setTimer((prev) => {
        if (!prev || !prev.running) return prev;
        const next = prev.remainingSec - 1;
        if (next <= 0) {
          playChime();
          onBrewCompleteRef.current({
            id: startBrewIdRef.current,
            teaType: prev.teaType,
            startedAt: startTsRef.current,
            durationSec: prev.totalSec,
            tempC: TEA_PROFILES[prev.teaType].tempC,
          });
          return { ...prev, remainingSec: 0, running: false, done: true };
        }
        return { ...prev, remainingSec: next };
      });
    }, 1000);
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [timer?.running, setTimer]);

  async function connect() {
    try {
      const tools: AITool[] = [
        {
          name: "list_tea_types",
          description:
            "List all available tea types with their recommended steep time and water temperature.",
          inputSchema: { type: "object", properties: {}, required: [] },
          readOnly: true,
          destructive: false,
          handler: async (_args: Record<string, unknown>) => {
            return TEA_ORDER.map((id) => {
              const p = TEA_PROFILES[id];
              return {
                id: p.id,
                name: p.name,
                tempC: p.tempC,
                tempF: p.tempF,
                steepSeconds: p.steepSec,
                notes: p.notes,
              };
            });
          },
        },
        {
          name: "start_brew",
          description:
            "Start a brew timer for a given tea type. Stops any existing brew first.",
          inputSchema: {
            type: "object",
            properties: {
              teaType: {
                type: "string",
                enum: TEA_ORDER,
                description:
                  "The tea type to brew: green, white, oolong, black, or herbal.",
              },
            },
            required: ["teaType"],
          },
          readOnly: false,
          destructive: false,
          handler: async (args: Record<string, unknown>) => {
            const teaType = args.teaType as string;
            if (!TEA_ORDER.includes(teaType as TeaType)) {
              return {
                error: `Unknown tea type "${teaType}". Use one of: ${TEA_ORDER.join(", ")}.`,
              };
            }
            const id = teaType as TeaType;
            const p = TEA_PROFILES[id];
            startBrewIdRef.current = `${id}-${Date.now()}`;
            startTsRef.current = Date.now();
            setTimer({
              teaType: id,
              totalSec: p.steepSec,
              remainingSec: p.steepSec,
              running: true,
              done: false,
            });
            return {
              started: true,
              teaType: p.name,
              steepSeconds: p.steepSec,
              tempC: p.tempC,
            };
          },
        },
        {
          name: "stop_brew",
          description: "Stop the current brew timer.",
          inputSchema: { type: "object", properties: {}, required: [] },
          readOnly: false,
          destructive: false,
          handler: async (_args: Record<string, unknown>) => {
            const t = timerRef.current;
            if (!t) {
              return { error: "No brew is currently running." };
            }
            setTimer(null);
            return { stopped: true, teaType: TEA_PROFILES[t.teaType].name };
          },
        },
        {
          name: "get_timer_status",
          description: "Get the current state of the brew timer.",
          inputSchema: { type: "object", properties: {}, required: [] },
          readOnly: true,
          destructive: false,
          handler: async (_args: Record<string, unknown>) => {
            const t = timerRef.current;
            if (!t) return { active: false };
            return {
              active: true,
              teaType: TEA_PROFILES[t.teaType].name,
              remainingSeconds: t.remainingSec,
              totalSeconds: t.totalSec,
              running: t.running,
              done: t.done,
            };
          },
        },
        {
          name: "get_brew_history",
          description:
            "Return the most recent brew history records (up to 20).",
          inputSchema: { type: "object", properties: {}, required: [] },
          readOnly: true,
          destructive: false,
          handler: async (_args: Record<string, unknown>) => {
            return historyRef.current
              .slice(-20)
              .reverse()
              .map((r) => ({
                teaType: TEA_PROFILES[r.teaType]?.name ?? r.teaType,
                startedAt: new Date(r.startedAt).toISOString(),
                durationSeconds: r.durationSec,
                tempC: r.tempC,
              }));
          },
        },
      ];

      const session = await fas.runtime.expose({
        label: "Tea Timer AI",
        onStatus: (s: string) => setStatus(s),
        tools,
      });
      sessionRef.current = session;
      setSessionActive(true);
    } catch (e) {
      setStatus("error");
      console.error("AI session error", e);
    }
  }

  function disconnect() {
    sessionRef.current?.stop();
    sessionRef.current = null;
    setSessionActive(false);
    setStatus("disconnected");
  }

  useEffect(
    () => () => {
      sessionRef.current?.stop();
    },
    []
  );

  return (
    <div className="max-w-lg mx-auto px-4 pb-8">
      <PageHeader title="Remote AI" />

      <div
        className="rounded-2xl p-6 mb-6"
        style={{ background: "var(--panel)", border: "1px solid var(--line)" }}
      >
        <div className="flex items-center gap-3 mb-4">
          <span className="text-3xl">🤖</span>
          <div>
            <h2
              className="font-bold text-base"
              style={{ fontFamily: "Fraunces, serif" }}
            >
              Connect Remote AI
            </h2>
            <p className="text-xs" style={{ color: "var(--muted)" }}>
              Let your AI assistant control the tea timer
            </p>
          </div>
        </div>

        <p className="text-sm mb-5" style={{ color: "var(--muted)" }}>
          Connect an AI assistant (ChatGPT, Claude, etc.) via{" "}
          <span className="font-semibold" style={{ color: "var(--ink)" }}>
            mcp.freeappstore.online/mcp
          </span>
          . Once connected, your AI can list tea types, start or stop a brew,
          and read your brew history.
        </p>

        {/* Status indicator */}
        <div className="flex items-center gap-2 mb-5 text-sm font-semibold">
          <span
            className="inline-block w-2.5 h-2.5 rounded-full"
            style={{
              background:
                status === "connected"
                  ? "#5c8a3c"
                  : status === "waiting"
                  ? "#d97706"
                  : status === "error"
                  ? "#c0392b"
                  : "var(--muted)",
            }}
          />
          <span style={{ color: "var(--ink)" }}>
            {status === "connected"
              ? "AI connected"
              : status === "waiting"
              ? "Waiting for AI…"
              : status === "error"
              ? "Connection error"
              : "Disconnected"}
          </span>
        </div>

        {!sessionActive ? (
          <button
            onClick={connect}
            className="w-full py-3 rounded-xl font-bold text-white transition-opacity hover:opacity-90"
            style={{ background: "var(--accent)", minHeight: 44 }}
          >
            Connect Remote AI
          </button>
        ) : (
          <button
            onClick={disconnect}
            className="w-full py-3 rounded-xl font-bold border-2 transition-colors"
            style={{
              borderColor: "var(--danger)",
              color: "var(--danger)",
              background: "transparent",
              minHeight: 44,
            }}
          >
            Stop Session
          </button>
        )}
      </div>

      {/* Available tools */}
      <div
        className="rounded-2xl p-5"
        style={{ background: "var(--panel)", border: "1px solid var(--line)" }}
      >
        <h3 className="font-bold text-sm mb-3" style={{ color: "var(--ink)" }}>
          Available AI tools
        </h3>
        <ul className="flex flex-col gap-2">
          {[
            {
              icon: "🍵",
              name: "list_tea_types",
              desc: "List all tea types with temperatures & steep times",
            },
            {
              icon: "▶️",
              name: "start_brew",
              desc: "Start a brew timer for a chosen tea",
            },
            {
              icon: "⏹️",
              name: "stop_brew",
              desc: "Stop the current brew timer",
            },
            {
              icon: "⏱️",
              name: "get_timer_status",
              desc: "Check the current timer state",
            },
            {
              icon: "📋",
              name: "get_brew_history",
              desc: "Read the recent brew history",
            },
          ].map((t) => (
            <li key={t.name} className="flex items-start gap-3 text-sm">
              <span className="text-base mt-0.5">{t.icon}</span>
              <div>
                <span className="font-semibold" style={{ color: "var(--ink)" }}>
                  {t.name}
                </span>
                <span style={{ color: "var(--muted)" }}> — {t.desc}</span>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

// ─── Navigation ───────────────────────────────────────────────────────────────

const NAV: NavItem[] = [
  {
    label: "Timer",
    href: "/",
    title: "Tea Timer",
    icon: (
      <Icon d="M12 2a10 10 0 1 0 0 20A10 10 0 0 0 12 2zm0 5v5l3 3" />
    ),
  },
  {
    label: "History",
    href: "/history",
    title: "Brew History — Tea Timer",
    icon: (
      <Icon d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
    ),
  },
  {
    label: "AI",
    href: "/ai",
    title: "Remote AI — Tea Timer",
    icon: (
      <Icon d="M9.5 2A2.5 2.5 0 0 1 12 4.5v.5h1a7 7 0 0 1 7 7v1h1a1 1 0 0 1 0 2h-1v1a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-1H2a1 1 0 0 1 0-2h1v-1a7 7 0 0 1 7-7h1v-.5A2.5 2.5 0 0 1 9.5 2zM9 14a1 1 0 1 0 0 2 1 1 0 0 0 0-2zm6 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2z" />
    ),
  },
];

const ABOUT = `Tea Timer helps you brew the perfect cup every time. Pick your tea type, follow the recommended water temperature, and let the countdown do the rest — a chime signals when your tea is ready. Your brew history is saved on your device.

Built with ♥ for tea lovers everywhere.`;

// ─── App root ─────────────────────────────────────────────────────────────────

export default function App() {
  const [path, setPath] = useState(() => window.location.pathname);
  const [timer, setTimer] = useState<TimerState | null>(null);
  const [history, setHistory] = useState<BrewRecord[]>(() => loadHistory());

  const handleBrewComplete = useCallback((record: BrewRecord) => {
    setHistory((prev) => {
      const next = [...prev, record].slice(-MAX_HISTORY);
      saveHistory(next);
      return next;
    });
  }, []);

  const handleClearHistory = useCallback(() => {
    setHistory([]);
    saveHistory([]);
  }, []);

  useEffect(() => {
    const onPop = () => setPath(window.location.pathname);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  function navigate(href: string) {
    window.history.pushState({}, "", href);
    setPath(href);
  }

  const SCREENS: Record<string, () => ReactNode> = {
    "/": () => (
      <TimerScreen
        timer={timer}
        setTimer={setTimer}
        onBrewComplete={handleBrewComplete}
      />
    ),
    "/history": () => (
      <HistoryScreen history={history} onClear={handleClearHistory} />
    ),
    "/ai": () => (
      <AIScreen
        timer={timer}
        setTimer={setTimer}
        history={history}
        onBrewComplete={handleBrewComplete}
      />
    ),
  };

  const Screen = SCREENS[path] ?? SCREENS["/"];

  return (
    <Shell
      app={fas}
      appName="Tea Timer"
      nav={NAV}
      onNavigate={navigate}
      about={ABOUT}
    >
      <Screen />
    </Shell>
  );
}
