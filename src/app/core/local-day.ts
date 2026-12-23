/** O dia do calendário no fuso do aparelho, como 'YYYY-MM-DD'. */
export function localDay(date: Date): string {
  return formatDay(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

export function addDays(day: string, days: number): string {
  const date = new Date(utcTime(day) + days * MS_PER_DAY);
  return formatDay(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

export function daysBetween(from: string, to: string): number {
  return (utcTime(to) - utcTime(from)) / MS_PER_DAY;
}

const MS_PER_DAY = 86_400_000;

// As contas usam o calendário em UTC, onde todo dia tem 24 h (sem horário de verão).
function utcTime(day: string): number {
  const [year, month, date] = day.split('-').map(Number);
  return Date.UTC(year, month - 1, date);
}

function formatDay(year: number, month: number, date: number): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${year}-${pad(month)}-${pad(date)}`;
}
