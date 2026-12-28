"use client";

import { useEffect, useMemo, useState } from "react";
import { getCycleStatus, type CycleStatus } from "@/lib/cycle";
import { PHASE_DATA, getDailyQuote } from "@/lib/quotes";

interface CycleLog {
  start: string;
  end?: string;
}

interface Preferences {
  lastPeriodDate: string;
  lastPeriodEnd?: string;
  cycleLength: number;
  periodLength: number;
  dailyQuoteAlert: boolean;
  phaseAlert: boolean;
  periodAlert: boolean;
  quoteTime: string;
  notificationsEnabled: boolean;
  history: CycleLog[];
}

const DEFAULT_PREFS: Preferences = {
  lastPeriodDate: new Date().toISOString().split("T")[0],
  lastPeriodEnd: "",
  cycleLength: 28,
  periodLength: 5,
  dailyQuoteAlert: true,
  phaseAlert: true,
  periodAlert: true,
  quoteTime: "09:00",
  notificationsEnabled: true,
  history: [],
};

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];

function formatDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(y, m - 1, d + days);
  return formatDateKey(dt);
}

function formatShort(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
  });
}

function formatReadable(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function upsertHistory(
  history: CycleLog[],
  start: string,
  end?: string,
): CycleLog[] {
  if (!start) return history;
  const idx = history.findIndex((entry) => entry.start === start);
  const next = [...history];
  const entry: CycleLog = { start, end: end || undefined };
  if (idx >= 0) {
    next[idx] = entry;
  } else {
    next.push(entry);
  }
  next.sort((a, b) => (a.start < b.start ? 1 : -1));
  return next;
}

export default function Home() {
  const [prefs, setPrefs] = useState<Preferences>(DEFAULT_PREFS);
  const [loaded, setLoaded] = useState(false);
  const [notifPermission, setNotifPermission] = useState<string>("default");
  const [viewDate, setViewDate] = useState<Date | null>(null);

  useEffect(() => {
    const saved = localStorage.getItem("cycle_companion_prefs");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        const start = parsed.lastPeriodDate || DEFAULT_PREFS.lastPeriodDate;
        const end = parsed.lastPeriodEnd || "";
        const baseHistory = Array.isArray(parsed.history) ? parsed.history : [];
        setPrefs({
          ...DEFAULT_PREFS,
          ...parsed,
          history: upsertHistory(baseHistory, start, end),
        });
      } catch {
        // Ignore invalid JSON
      }
    }
    setLoaded(true);

    const now = new Date();
    setViewDate(new Date(now.getFullYear(), now.getMonth(), 1));

    if ("Notification" in window) {
      setNotifPermission(Notification.permission);
    }

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (loaded) {
      localStorage.setItem("cycle_companion_prefs", JSON.stringify(prefs));
    }
  }, [prefs, loaded]);

  const updatePref = <K extends keyof Preferences>(
    key: K,
    value: Preferences[K],
  ) => {
    setPrefs((prev) => ({ ...prev, [key]: value }));
  };

  // Auto-save to history whenever start or end date changes
  const handleStartDateChange = (newStart: string) => {
    setPrefs((prev) => ({
      ...prev,
      lastPeriodDate: newStart,
      history: upsertHistory(prev.history, newStart, prev.lastPeriodEnd),
    }));
  };

  const handleEndDateChange = (newEnd: string) => {
    setPrefs((prev) => {
      if (!newEnd || !prev.lastPeriodDate) {
        return { ...prev, lastPeriodEnd: newEnd };
      }
      const startMs = new Date(prev.lastPeriodDate).getTime();
      const endMs = new Date(newEnd).getTime();
      const diff = Math.floor((endMs - startMs) / (1000 * 60 * 60 * 24)) + 1;

      if (diff < 2 || diff > 10) {
        return { ...prev, lastPeriodEnd: newEnd };
      }

      return {
        ...prev,
        lastPeriodEnd: newEnd,
        periodLength: diff,
        history: upsertHistory(prev.history, prev.lastPeriodDate, newEnd),
      };
    });
  };

  // Build set of all logged period days + active period days for calendar highlighting
  const periodDaysSet = useMemo(() => {
    const set = new Set<string>();
    const allLogs = upsertHistory(
      prefs.history,
      prefs.lastPeriodDate,
      prefs.lastPeriodEnd,
    );

    for (const log of allLogs) {
      if (!log.start) continue;
      const end =
        log.end || addDays(log.start, Math.max(prefs.periodLength - 1, 0));
      let cursor = log.start;
      let guard = 0;
      while (cursor <= end && guard < 15) {
        set.add(cursor);
        cursor = addDays(cursor, 1);
        guard++;
      }
    }
    return set;
  }, [
    prefs.history,
    prefs.lastPeriodDate,
    prefs.lastPeriodEnd,
    prefs.periodLength,
  ]);

  // Expected date ranges for current cycle's 4 phases + next period
  const phaseTimeline = useMemo(() => {
    const start = prefs.lastPeriodDate;
    const cycleLen = Math.max(prefs.cycleLength || 28, 20);
    const periodLen = Math.max(prefs.periodLength || 5, 2);

    const menstrualStart = start;
    const menstrualEnd = addDays(start, periodLen - 1);

    const ovulationDayIndex = Math.max(periodLen + 1, cycleLen - 14);
    const ovulationStart = addDays(start, ovulationDayIndex - 1);
    const ovulationEnd = addDays(start, ovulationDayIndex + 1);

    const follicularStart = addDays(menstrualEnd, 1);
    const follicularEnd = addDays(ovulationStart, -1);

    const lutealStart = addDays(ovulationEnd, 1);
    const lutealEnd = addDays(start, cycleLen - 1);

    const nextPeriodDate = addDays(start, cycleLen);

    return {
      nextPeriodDate,
      phases: [
        {
          key: "menstrual" as const,
          label: "Menstrual",
          range: `${formatShort(menstrualStart)} – ${formatShort(menstrualEnd)}`,
        },
        {
          key: "follicular" as const,
          label: "Follicular",
          range: `${formatShort(follicularStart)} – ${formatShort(follicularEnd)}`,
        },
        {
          key: "ovulation" as const,
          label: "Ovulation",
          range: `${formatShort(ovulationStart)} – ${formatShort(ovulationEnd)}`,
        },
        {
          key: "luteal" as const,
          label: "Luteal",
          range: `${formatShort(lutealStart)} – ${formatShort(lutealEnd)}`,
        },
      ],
    };
  }, [prefs.lastPeriodDate, prefs.cycleLength, prefs.periodLength]);

  const toggleNotifications = async () => {
    if (prefs.notificationsEnabled) {
      updatePref("notificationsEnabled", false);
      return;
    }

    if (!("Notification" in window)) {
      alert("Your browser does not support notifications.");
      return;
    }

    if (Notification.permission !== "granted") {
      const result = await Notification.requestPermission();
      setNotifPermission(result);
      if (result !== "granted") return;
    }

    updatePref("notificationsEnabled", true);

    try {
      const registration = await navigator.serviceWorker.ready;
      await registration.showNotification("Cycle Companion", {
        body: "Notifications enabled.",
        icon: "/icon-192x192.png",
        badge: "/icon-192x192.png",
      });
    } catch {
      new Notification("Cycle Companion", {
        body: "Notifications enabled.",
        icon: "/icon-192x192.png",
      });
    }
  };

  if (!loaded || !viewDate) {
    return (
      <main className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center">
        <p className="text-zinc-400 text-sm">Loading...</p>
      </main>
    );
  }

  const status: CycleStatus = getCycleStatus(
    prefs.lastPeriodDate,
    prefs.cycleLength,
    prefs.periodLength,
  );
  const phaseInfo = PHASE_DATA[status.phase];
  const dailyQuote = getDailyQuote(status.phase, status.cycleDay);

  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();
  const firstDayWeekday = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const todayKey = formatDateKey(new Date());
  const monthLabel = viewDate.toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
  });

  const calendarCells: (number | null)[] = [
    ...Array(firstDayWeekday).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100 px-4 py-8">
      <div className="max-w-md mx-auto space-y-5">
        {/* Header */}
        <header className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">
              Cycle Companion
            </h1>
            <p className="text-xs text-zinc-400">
              Day {status.cycleDay} of {prefs.cycleLength}
            </p>
          </div>
          <span
            className={`text-xs px-3 py-1 rounded-full border ${phaseInfo.badgeColor}`}
          >
            {phaseInfo.label}
          </span>
        </header>

        {/* Daily Quote Card */}
        <section
          className={`rounded-2xl p-6 bg-gradient-to-br ${phaseInfo.cardBg} border border-zinc-800 space-y-4`}
        >
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>{phaseInfo.tagline}</span>
            <span>{status.daysUntilNextPeriod}d to period</span>
          </div>
          <p className="text-lg font-medium leading-relaxed text-zinc-100">
            “{dailyQuote}”
          </p>

          {status.phase === "luteal" && status.daysUntilNextPeriod <= 7 && (
            <div className="text-xs bg-violet-500/20 border border-violet-500/40 text-violet-200 rounded-lg px-3 py-2">
              PMS / Luteal week alert: Take big feelings with a grain of salt
              this week.
            </div>
          )}
        </section>

        {/* Cycle Setup (auto-saves to history) */}
        <section className="rounded-2xl bg-zinc-900 border border-zinc-800 p-5 space-y-4">
          <h2 className="text-sm font-medium text-zinc-200">Cycle Details</h2>
          <div className="space-y-3 text-sm">
            <label className="flex items-center justify-between gap-4">
              <span className="text-zinc-400">Last period start</span>
              <input
                type="date"
                value={prefs.lastPeriodDate}
                onChange={(e) => handleStartDateChange(e.target.value)}
                className="bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-1.5 text-zinc-100 text-xs"
              />
            </label>
            <label className="flex items-center justify-between gap-4">
              <span className="text-zinc-400">Last period end (optional)</span>
              <input
                type="date"
                value={prefs.lastPeriodEnd ?? ""}
                onChange={(e) => handleEndDateChange(e.target.value)}
                className="bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-1.5 text-zinc-100 text-xs"
              />
            </label>
            <label className="flex items-center justify-between gap-4">
              <span className="text-zinc-400">Cycle length (days)</span>
              <input
                type="number"
                min={20}
                max={45}
                value={prefs.cycleLength}
                onChange={(e) =>
                  updatePref("cycleLength", Number(e.target.value) || 28)
                }
                className="w-20 bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-1.5 text-zinc-100 text-xs text-right"
              />
            </label>
            <label className="flex items-center justify-between gap-4">
              <span className="text-zinc-400">Period length (days)</span>
              <input
                type="number"
                min={2}
                max={10}
                value={prefs.periodLength}
                onChange={(e) =>
                  updatePref("periodLength", Number(e.target.value) || 5)
                }
                className="w-20 bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-1.5 text-zinc-100 text-xs text-right"
              />
            </label>
          </div>
        </section>

        {/* Calendar & Phase Dates */}
        <section className="rounded-2xl bg-zinc-900 border border-zinc-800 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium text-zinc-200">
              Cycle Calendar
            </h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Previous month"
                onClick={() => setViewDate(new Date(year, month - 1, 1))}
                className="w-7 h-7 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200 text-xs cursor-pointer"
              >
                &lt;
              </button>
              <span className="text-xs text-zinc-300 min-w-[105px] text-center">
                {monthLabel}
              </span>
              <button
                type="button"
                aria-label="Next month"
                onClick={() => setViewDate(new Date(year, month + 1, 1))}
                className="w-7 h-7 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200 text-xs cursor-pointer"
              >
                &gt;
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-zinc-500">
            {WEEKDAYS.map((day, idx) => (
              <div key={idx} className="py-1">
                {day}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-xs">
            {calendarCells.map((day, idx) => {
              if (day === null) {
                return <div key={`empty-${idx}`} />;
              }
              const key = `${year}-${String(month + 1).padStart(2, "0")}-${String(
                day,
              ).padStart(2, "0")}`;
              const isPeriod = periodDaysSet.has(key);
              const isToday = key === todayKey;
              const isNextPeriod = key === phaseTimeline.nextPeriodDate;

              return (
                <div
                  key={key}
                  className={`py-1.5 rounded-lg ${
                    isPeriod
                      ? "bg-rose-500/25 text-rose-200 border border-rose-500/40 font-medium"
                      : isNextPeriod
                        ? "bg-rose-500/10 text-rose-300 border border-dashed border-rose-500/50"
                        : "text-zinc-300"
                  } ${isToday ? "ring-1 ring-teal-400" : ""}`}
                >
                  {day}
                </div>
              );
            })}
          </div>

          {/* Expected Next Period + 4-Phase Date Ranges */}
          <div className="pt-3 border-t border-zinc-800 space-y-2.5 text-xs">
            <div className="flex items-center justify-between bg-rose-500/10 border border-rose-500/25 rounded-lg px-3 py-2">
              <span className="text-rose-200 font-medium">
                Next expected period
              </span>
              <span className="text-rose-100">
                {formatReadable(phaseTimeline.nextPeriodDate)}
              </span>
            </div>

            <p className="text-zinc-400 pt-1">Current cycle expected phases</p>
            <div className="space-y-1.5">
              {phaseTimeline.phases.map((p) => {
                const isCurrent = status.phase === p.key;
                return (
                  <div
                    key={p.key}
                    className={`flex items-center justify-between rounded-lg px-3 py-1.5 border ${
                      isCurrent
                        ? "bg-zinc-800/90 border-teal-500/40 text-zinc-100"
                        : "bg-zinc-800/40 border-zinc-800 text-zinc-400"
                    }`}
                  >
                    <span>
                      {p.label}
                      {isCurrent ? " (now)" : ""}
                    </span>
                    <span
                      className={isCurrent ? "text-teal-300" : "text-zinc-300"}
                    >
                      {p.range}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Notification Toggles */}
        <section className="rounded-2xl bg-zinc-900 border border-zinc-800 p-5 space-y-4">
          <h2 className="text-sm font-medium text-zinc-200">
            Reminders & Toggles
          </h2>

          <div className="space-y-3 text-sm">
            <ToggleRow
              label="Daily mood quote"
              sublabel="One relatable check-in each day"
              checked={prefs.dailyQuoteAlert}
              onChange={(val) => updatePref("dailyQuoteAlert", val)}
            />
            {prefs.dailyQuoteAlert && (
              <div className="flex items-center justify-between pl-1 text-xs text-zinc-400">
                <span>Preferred time</span>
                <input
                  type="time"
                  value={prefs.quoteTime}
                  onChange={(e) => updatePref("quoteTime", e.target.value)}
                  className="bg-zinc-800 border border-zinc-700 rounded-lg px-2 py-1 text-zinc-100"
                />
              </div>
            )}
            <ToggleRow
              label="4-Phase transitions"
              sublabel="Alert when entering each new phase (incl. Luteal)"
              checked={prefs.phaseAlert}
              onChange={(val) => updatePref("phaseAlert", val)}
            />
            <ToggleRow
              label="Period start & end"
              sublabel="Alert on expected start and end days"
              checked={prefs.periodAlert}
              onChange={(val) => updatePref("periodAlert", val)}
            />
          </div>

          <button
            type="button"
            onClick={toggleNotifications}
            className={`w-full mt-2 py-2.5 rounded-xl text-sm font-medium transition cursor-pointer ${
              notifPermission === "granted" && prefs.notificationsEnabled
                ? "bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200"
                : "bg-teal-600 hover:bg-teal-500 text-white"
            }`}
          >
            {notifPermission === "granted" && prefs.notificationsEnabled
              ? "Disable Notifications"
              : "Enable Notifications"}
          </button>
        </section>
      </div>
    </main>
  );
}

function ToggleRow({
  label,
  sublabel,
  checked,
  onChange,
}: {
  label: string;
  sublabel: string;
  checked: boolean;
  onChange: (val: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <p className="text-zinc-200 text-sm">{label}</p>
        <p className="text-xs text-zinc-500">{sublabel}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors cursor-pointer ${
          checked ? "bg-teal-600" : "bg-zinc-700"
        }`}
      >
        <span
          className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform mt-0.5 ${
            checked ? "translate-x-5.5" : "translate-x-0.5"
          }`}
        />
      </button>
    </div>
  );
}
