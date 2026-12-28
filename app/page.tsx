'use client';

import { useEffect, useState } from 'react';
import { getCycleStatus, type CycleStatus } from '@/lib/cycle';
import { PHASE_DATA, getDailyQuote } from '@/lib/quotes';

interface Preferences {
  lastPeriodDate: string;
  lastPeriodEnd?: string;
  cycleLength: number;
  periodLength: number;
  dailyQuoteAlert: boolean;
  phaseAlert: boolean;
  periodAlert: boolean;
  quoteTime: string;
}

const DEFAULT_PREFS: Preferences = {
  lastPeriodDate: new Date().toISOString().split('T')[0],
  lastPeriodEnd: '',
  cycleLength: 28,
  periodLength: 5,
  dailyQuoteAlert: true,
  phaseAlert: true,
  periodAlert: true,
  quoteTime: '09:00',
};

export default function Home() {
  const [prefs, setPrefs] = useState<Preferences>(DEFAULT_PREFS);
  const [loaded, setLoaded] = useState(false);
  const [swStatus, setSwStatus] = useState<string>('Checking...');
  const [notifPermission, setNotifPermission] = useState<string>('default');

  useEffect(() => {
    const saved = localStorage.getItem('cycle_companion_prefs');
    if (saved) {
      try {
        setPrefs({ ...DEFAULT_PREFS, ...JSON.parse(saved) });
      } catch {
        // Ignore invalid JSON
      }
    }
    setLoaded(true);

    if ('Notification' in window) {
      setNotifPermission(Notification.permission);
    }

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js')
        .then(() => setSwStatus('Ready'))
        .catch(() => setSwStatus('Error'));
    } else {
      setSwStatus('Unsupported');
    }
  }, []);

  useEffect(() => {
    if (loaded) {
      localStorage.setItem('cycle_companion_prefs', JSON.stringify(prefs));
    }
  }, [prefs, loaded]);

  const updatePref = <K extends keyof Preferences>(key: K, value: Preferences[K]) => {
    setPrefs((prev) => ({ ...prev, [key]: value }));
  };

  const requestNotifications = async () => {
    if (!('Notification' in window)) {
      alert('Your browser does not support notifications.');
      return;
    }
    const result = await Notification.requestPermission();
    setNotifPermission(result);
    if (result === 'granted') {
      new Notification('Cycle Companion', {
        body: 'Notifications are on. You will get phase and daily mood check-ins.',
        icon: '/icon-192x192.png',
      });
    }
  };

  if (!loaded) {
    return (
      <main className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center">
        <p className="text-zinc-400 text-sm">Loading...</p>
      </main>
    );
  }

  const status: CycleStatus = getCycleStatus(
    prefs.lastPeriodDate,
    prefs.cycleLength,
    prefs.periodLength
  );
  const phaseInfo = PHASE_DATA[status.phase];
  const dailyQuote = getDailyQuote(status.phase, status.cycleDay);

  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100 px-4 py-8">
      <div className="max-w-md mx-auto space-y-5">
        {/* Header */}
        <header className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Cycle Companion</h1>
            <p className="text-xs text-zinc-400">
              Day {status.cycleDay} of {prefs.cycleLength}
            </p>
          </div>
          <span className={`text-xs px-3 py-1 rounded-full border ${phaseInfo.badgeColor}`}>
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

          {status.phase === 'luteal' && status.daysUntilNextPeriod <= 7 && (
            <div className="text-xs bg-violet-500/20 border border-violet-500/40 text-violet-200 rounded-lg px-3 py-2">
              PMS / Luteal week alert: Take big feelings with a grain of salt this week.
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
                onChange={(e) => updatePref('lastPeriodDate', e.target.value)}
                className="bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-1.5 text-zinc-100 text-xs"
              />
            </label>
            <label className="flex items-center justify-between gap-4">
              <span className="text-zinc-400">Last period end (optional)</span>
              <input
                type="date"
                value={prefs.lastPeriodEnd ?? ''}
                onChange={(e) => {
                  const end = e.target.value;
                  updatePref('lastPeriodEnd', end);
                  if (end && prefs.lastPeriodDate) {
                    const startMs = new Date(prefs.lastPeriodDate).getTime();
                    const endMs = new Date(end).getTime();
                    const diff =
                      Math.floor((endMs - startMs) / (1000 * 60 * 60 * 24)) + 1;
                    if (diff >= 2 && diff <= 10) {
                      updatePref('periodLength', diff);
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
                  updatePref('cycleLength', Number(e.target.value) || 28)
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
                  updatePref('periodLength', Number(e.target.value) || 5)
                }
                className="w-20 bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-1.5 text-zinc-100 text-xs text-right"
              />
            </label>
          </div>
        </section>

        {/* Notification Toggles */}
        <section className="rounded-2xl bg-zinc-900 border border-zinc-800 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium text-zinc-200">Reminders & Toggles</h2>
            <span className="text-[11px] text-zinc-500">SW: {swStatus}</span>
          </div>

          <div className="space-y-3 text-sm">
            <ToggleRow
              label="Daily mood quote"
              sublabel="One relatable check-in each day"
              checked={prefs.dailyQuoteAlert}
              onChange={(val) => updatePref('dailyQuoteAlert', val)}
            />
            {prefs.dailyQuoteAlert && (
              <div className="flex items-center justify-between pl-1 text-xs text-zinc-400">
                <span>Preferred time</span>
                <input
                  type="time"
                  value={prefs.quoteTime}
                  onChange={(e) => updatePref('quoteTime', e.target.value)}
                  className="bg-zinc-800 border border-zinc-700 rounded-lg px-2 py-1 text-zinc-100"
                />
              </div>
            )}
            <ToggleRow
              label="4-Phase transitions"
              sublabel="Alert when entering each new phase (incl. Luteal)"
              checked={prefs.phaseAlert}
              onChange={(val) => updatePref('phaseAlert', val)}
            />
            <ToggleRow
              label="Period start & end"
              sublabel="Alert on expected start and end days"
              checked={prefs.periodAlert}
              onChange={(val) => updatePref('periodAlert', val)}
            />
          </div>

          <button
            onClick={requestNotifications}
            className="w-full mt-2 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-sm font-medium transition cursor-pointer"
          >
            {notifPermission === 'granted'
              ? 'Send Test Notification'
              : 'Enable Notifications'}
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
          checked ? 'bg-teal-600' : 'bg-zinc-700'
        }`}
      >
        <span
          className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform mt-0.5 ${
            checked ? 'translate-x-5.5' : 'translate-x-0.5'
          }`}
        />
      </button>
    </div>
  );
}