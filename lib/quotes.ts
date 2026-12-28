// lib/quotes.ts
import type { CyclePhase } from './cycle';

export interface PhaseInfo {
  label: string;
  tagline: string;
  badgeColor: string;
  cardBg: string;
  quotes: string[];
}

export const PHASE_DATA: Record<CyclePhase, PhaseInfo> = {
  menstrual: {
    label: 'Menstrual Phase',
    tagline: 'Low energy, zero apologies',
    badgeColor: 'bg-rose-500/20 text-rose-300 border-rose-500/30',
    cardBg: 'from-rose-950/60 to-zinc-900',
    quotes: [
      'Your only job today is to survive, hydrate, and cancel anything that feels like too much.',
      'Rest is productive today. Seriously, lie down and let the world handle itself.',
      'Eat the comfort food. Wear the softest clothes. Mute the group chat if you need to.',
      'If your brain feels foggy and slow today, that is just biology asking for a softer pace.',
      'Do the bare minimum and feel completely proud of it.',
    ],
  },
  follicular: {
    label: 'Follicular Phase',
    tagline: 'Energy returning, main character rising',
    badgeColor: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
    cardBg: 'from-emerald-950/60 to-zinc-900',
    quotes: [
      'The fog is lifting. Suddenly everything feels doable again. Enjoy the wave.',
      'Great day to start that idea you abandoned last week. Your brain is cooperating now.',
      'You actually have energy to reply to people today. Use this power wisely.',
      'Fresh start energy is kicking in. Plan the week, try something new, leave the house.',
      'Your mood is climbing back up. Take advantage of the lightness today.',
    ],
  },
  ovulation: {
    label: 'Ovulation Phase',
    tagline: 'Glowing, bold, and slightly unhinged',
    badgeColor: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
    cardBg: 'from-amber-950/60 to-zinc-900',
    quotes: [
      'Peak confidence unlocked. Just maybe double-check your impulses before texting your crush.',
      'You are glowing and slightly feral today. Drink water and stay grounded.',
      'Social battery is high, standards are temporarily negotiable. Stay sharp.',
      'If you feel unusually bold, flirty, or magnetic today... yeah, that tracks. Enjoy it.',
      'Say yes to going out, say no to making permanent life promises while charmed by everyone.',
    ],
  },
  luteal: {
    label: 'Luteal Phase',
    tagline: 'Proceed with caution',
    badgeColor: 'bg-violet-500/20 text-violet-300 border-violet-500/30',
    cardBg: 'from-violet-950/60 to-zinc-900',
    quotes: [
      'New rule: never trust how you feel about your entire life the week before your period.',
      'Do not send that long emotional paragraph today. Put it in Notes and re-read it next week.',
      'If one tiny inconvenience makes you want to quit everything, check your cycle day first.',
      'You do not actually hate everyone. Your hormones just turned the volume way up.',
      'Give yourself a 3-day pause before making any big decisions or rewriting your life plan.',
    ],
  },
};

export function getDailyQuote(phase: CyclePhase, cycleDay: number): string {
  const quotes = PHASE_DATA[phase].quotes;
  return quotes[cycleDay % quotes.length];
}