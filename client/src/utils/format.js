const inrIntFmt = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const inrDecFmt = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function toFiniteNumber(n) {
  if (n == null || typeof n === 'boolean') return null;
  if (typeof n === 'string' && n.trim() === '') return null;
  const num = Number(n);
  return Number.isFinite(num) ? num : null;
}

export function inr(n) {
  const num = toFiniteNumber(n);
  return num === null ? '—' : inrIntFmt.format(num);
}

export function inr2(n) {
  const num = toFiniteNumber(n);
  return num === null ? '—' : inrDecFmt.format(num);
}
