/** Day names in week order: the week starts on Sunday. */
export const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** Day names by `dowIndex` (0 = Monday), the numbering saved chore schedules use. */
export const DOW_MON = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const pad = (n: number) => String(n).padStart(2, '0');

/** Local-date key, e.g. 2026-09-26. */
export const key = (d: Date) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());

export const parse = (k: string) => {
  const a = k.split('-').map(Number);
  return new Date(a[0], a[1] - 1, a[2]);
};

export const addDays = (d: Date, n: number) => {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() + n);
  return x;
};

/** The Sunday a week starts on. Weekly data (budget spends, shopping extras…) is saved under this date. */
export const weekStart = (d: Date) => addDays(d, -d.getDay());

/** 0 = Monday … 6 = Sunday. */
export const dowIndex = (d: Date) => (d.getDay() + 6) % 7;

export const ord = (n: number) => {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};

/** Week number for a Sunday-start week: the ISO number of its Monday, which most of its days share. */
export const weekNumber = (start: Date) => isoWeek(addDays(start, 1));

export const isoWeek = (d: Date) => {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((+t - +y) / 864e5 + 1) / 7);
};

export const weekOffsetOf = (d: Date, today: Date) =>
  Math.round((+weekStart(d) - +weekStart(today)) / (7 * 864e5));

export function weekLabel(mon: Date) {
  const end = addDays(mon, 6);
  return mon.getMonth() === end.getMonth()
    ? mon.getDate() + '–' + end.getDate() + ' ' + MON[end.getMonth()]
    : mon.getDate() + ' ' + MON[mon.getMonth()] + ' – ' + end.getDate() + ' ' + MON[end.getMonth()];
}
