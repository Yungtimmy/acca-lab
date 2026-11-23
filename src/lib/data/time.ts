export function lagosDate(instant: Date | string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(instant));
}

export function lagosTime(instant: Date | string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Lagos",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(instant));
}

export function lagosDayLabel(instant: Date | string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Lagos",
    day: "numeric",
    month: "short",
  }).format(new Date(instant));
}

export function addLagosDays(dayOffset: number, now = new Date()): string {
  const [year, month, day] = lagosDate(now).split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + dayOffset)).toISOString();
}

/** Kickoff on a Lagos calendar day. Lagos is UTC+1 all year. */
export function lagosKickoff(dayOffset: number, hhmm: string, now = new Date()): string {
  const [year, month, day] = lagosDate(now).split("-").map(Number);
  const [hour, minute] = hhmm.split(":").map(Number);
  return new Date(Date.UTC(year, month - 1, day + dayOffset, hour - 1, minute, 0)).toISOString();
}

export function shiftDate(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  return lagosDate(new Date(Date.UTC(year, month - 1, day + days, 12, 0, 0)));
}
