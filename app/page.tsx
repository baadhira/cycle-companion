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
  history: CycleLog[];
  notificationsEnabled: boolean;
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
  history: [],
  notificationsEnabled: true,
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

function formatReadable(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default function Home() {
  const [prefs, setPrefs] = useState<Preferences>(DEFAULT_PREFS);
  const [loaded, setLoaded] = useState(false);
  const [swStatus, setSwStatus] = useState<string>("Checking...");
  const [notifPermission, setNotifPermission] = useState<string>("default");

  // Calendar view state (defaults to current month)
  const [viewDate, setViewDate] = useState<Date | null>(null);

  useEffect(() => {
    const saved = localStorage.getItem("cycle_companion_prefs");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        setPrefs({
          ...DEFAULT_PREFS,
          ...parsed,
          history: Array.isArray(parsed.history) ? parsed.history : [],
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
      navigator.serviceWorker
        .register("/sw.js")
        .then(() => setSwStatus("Ready"))
        .catch(() => setSwStatus("Error"));
    } else {
      setSwStatus("Unsupported");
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

  // Save current period start/end into history
  const saveCurrentToHistory = () => {
    if (!prefs.lastPeriodDate) return;
    setPrefs((prev) => {
      const existingIndex = prev.history.findIndex(
        (entry) => entry.start === prev.lastPeriodDate,
      );
      const nextHistory = [...prev.history];
      if (existingIndex >= 0) {
        nextHistory[existingIndex] = {
          start: prev.lastPeriodDate,
          end: prev.lastPeriodEnd || undefined,
        };
      } else {
        nextHistory.push({
          start: prev.lastPeriodDate,
          end: prev.lastPeriodEnd || undefined,
        });
      }
      nextHistory.sort((a, b) => (a.start < b.start ? 1 : -1));
      return { ...prev, history: nextHistory };
    });
  };

  const removeHistoryEntry = (start: string) => {
    setPrefs((prev) => ({
      ...prev,
      history: prev.history.filter((entry) => entry.start !== start),
    }));
  };

  // Build set of all logged period days + current period days for calendar highlighting
  const periodDaysSet = useMemo(() => {
    const set = new Set<string>();
    const allLogs: CycleLog[] = [...prefs.history];

    // Also include the active lastPeriodDate even if not yet clicked "Save to History"
    if (
      prefs.lastPeriodDate &&
      !allLogs.some((entry) => entry.start === prefs.lastPeriodDate)
    ) {
      allLogs.push({
        start: prefs.lastPeriodDate,
        end: prefs.lastPeriodEnd || undefined,
      });
    }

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

  const sendTestNotification = async () => {
    if (!("Notification" in window) || !("serviceWorker" in navigator)) {
      alert("Notifications are not supported in this browser.");
      return;
    }

    let permission = Notification.permission;
    if (permission === "default") {
      permission = await Notification.requestPermission();
      setNotifPermission(permission);
    }

    if (permission !== "granted") {
      alert(
        "Notifications are blocked. Enable them in your browser site settings.",
      );
      return;
    }

    try {
      const registration = await navigator.serviceWorker.ready;
      await registration.showNotification("Cycle Companion", {
        body: "Test notification worked! Your daily phase check-in is ready.",
        icon: "/icon-192x192.png",
        badge: "/icon-192x192.png",
      });
    } catch {
      // Fallback for desktop browsers if SW isn't active yet
      new Notification("Cycle Companion", {
        body: "Test notification worked!",
        icon: "/icon-192x192.png",
      });
    }
  };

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
    await sendTestNotification();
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

  // Calendar grid math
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

        {/* Cycle Setup */}
        <section className="rounded-2xl bg-zinc-900 border border-zinc-800 p-5 space-y-4">
          <h2 className="text-sm font-medium text-zinc-200">Cycle Details</h2>
          <div className="space-y-3 text-sm">
            <label className="flex items-center justify-between gap-4">
              <span className="text-zinc-400">Last period start</span>
              <input
                type="date"
                value={prefs.lastPeriodDate}
                onChange={(e) => updatePref("lastPeriodDate", e.target.value)}
                className="bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-1.5 text-zinc-100 text-xs"
              />
            </label>
            <label className="flex items-center justify-between gap-4">
              <span className="text-zinc-400">Last period end (optional)</span>
              <input
                type="date"
                value={prefs.lastPeriodEnd ?? ""}
                onChange={(e) => {
                  const end = e.target.value;
                  updatePref("lastPeriodEnd", end);
                  if (end && prefs.lastPeriodDate) {
                    const startMs = new Date(prefs.lastPeriodDate).getTime();
                    const endMs = new Date(end).getTime();
                    const diff =
                      Math.floor((endMs - startMs) / (1000 * 60 * 60 * 24)) + 1;
                    if (diff >= 2 && diff <= 10) {
                      updatePref("periodLength", diff);
                    }
                  }
                }}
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
          <button
            type="button"
            onClick={saveCurrentToHistory}
            className="w-full py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200 text-xs font-medium transition cursor-pointer"
          >
            Save Cycle to History
          </button>
        </section>

        {/* Calendar & Previous Months */}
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

              return (
                <div
                  key={key}
                  className={`py-1.5 rounded-lg ${
                    isPeriod
                      ? "bg-rose-500/25 text-rose-200 border border-rose-500/40 font-medium"
                      : "text-zinc-300"
                  } ${isToday ? "ring-1 ring-teal-400" : ""}`}
                >
                  {day}
                </div>
              );
            })}
          </div>

          {prefs.history.length > 0 && (
            <div className="pt-2 border-t border-zinc-800 space-y-2">
              <p className="text-xs text-zinc-400">Saved History</p>
              <div className="space-y-1.5">
                {prefs.history.map((entry) => (
                  <div
                    key={entry.start}
                    className="flex items-center justify-between text-xs bg-zinc-800/60 border border-zinc-800 rounded-lg px-3 py-2"
                  >
                    <span className="text-zinc-200">
                      {formatReadable(entry.start)}
                      {entry.end ? ` to ${formatReadable(entry.end)}` : ""}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeHistoryEntry(entry.start)}
                      className="text-zinc-500 hover:text-rose-400 text-[11px] cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Notification Toggles */}
        <section className="rounded-2xl bg-zinc-900 border border-zinc-800 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium text-zinc-200">
              Reminders & Toggles
            </h2>
            <span className="text-[11px] text-zinc-500">SW: {swStatus}</span>
          </div>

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

          <div className="flex gap-2 mt-2">
            <button
              type="button"
              onClick={toggleNotifications}
              className={`flex-1 py-2.5 rounded-xl text-sm font-medium transition cursor-pointer ${
                notifPermission === "granted" && prefs.notificationsEnabled
                  ? "bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200"
                  : "bg-teal-600 hover:bg-teal-500 text-white"
              }`}
            >
              {notifPermission === "granted" && prefs.notificationsEnabled
                ? "Disable Notifications"
                : "Enable Notifications"}
            </button>

            {notifPermission === "granted" && prefs.notificationsEnabled && (
              <button
                type="button"
                onClick={sendTestNotification}
                className="px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-sm font-medium transition cursor-pointer"
              >
                Send Test
              </button>
            )}
          </div>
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
