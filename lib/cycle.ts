export type CyclePhase = "menstrual" | "follicular" | "ovulation" | "luteal";

export interface CycleStatus {
  cycleDay: number;
  phase: CyclePhase;
  daysUntilNextPeriod: number;
}

export function getCycleStatus(
  lastPeriodDate: string, // YYYY-MM-DD
  cycleLength: number = 28,
  periodLength: number = 5,
): CycleStatus {
  const start = new Date(lastPeriodDate);
  const today = new Date();
  start.setHours(0, 0, 0, 0);
  today.setHours(0, 0, 0, 0);

  const diffDays = Math.floor(
    (today.getTime() - start.getTime()) / (1000 * 60 * 60 * 24),
  );
  const cycleDay = diffDays < 0 ? 1 : (diffDays % cycleLength) + 1;
  const daysUntilNextPeriod = cycleLength - cycleDay + 1;

  // Approximate ovulation around 14 days before the next period
  const ovulationDay = cycleLength - 14;

  let phase: CyclePhase = "luteal";
  if (cycleDay <= periodLength) {
    phase = "menstrual";
  } else if (cycleDay < ovulationDay - 1) {
    phase = "follicular";
  } else if (cycleDay <= ovulationDay + 1) {
    phase = "ovulation";
  } else {
    phase = "luteal";
  }

  return { cycleDay, phase, daysUntilNextPeriod };
}
