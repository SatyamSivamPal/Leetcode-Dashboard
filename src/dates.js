const pad = n => String(n).padStart(2, '0');
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const dayNumber = key => Math.round(Date.parse(key + 'T00:00:00Z') / 864e5);
export const addDays = (key, n) => new Date((dayNumber(key) + n) * 864e5).toISOString().slice(0, 10);
