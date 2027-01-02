// Rules about money. No database or network here, so they are easy to test.
import { ValidationError } from './vendorApplication';

export const round2 = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

export const percentOf = (amount, percent) => round2((round2(amount) * Number(percent)) / 100);

/** What is taken from a sale. Withholdings are a percentage of the cards sold, without shipping. */
export function calculateDeductions(subtotal, { feePercent, isrPercent, ivaPercent }) {
  return {
    application_fee: percentOf(subtotal, feePercent),
    isr_withheld: percentOf(subtotal, isrPercent),
    iva_withheld: percentOf(subtotal, ivaPercent)
  };
}

/** The last digit of a CLABE checks the other 17, so most typing mistakes are caught here. */
export function isValidClabe(value) {
  if (!/^\d{18}$/.test(value)) return false;
  const sum = [...value.slice(0, 17)].reduce((total, digit, i) => total + ((digit * [3, 7, 1][i % 3]) % 10), 0);
  return (10 - (sum % 10)) % 10 === Number(value[17]);
}

export function normalizeBankAccount(input = {}) {
  const clabe = String(input.clabe || '').replace(/[\s-]/g, '');
  const holderName = String(input.holder_name || '').trim().replace(/\s+/g, ' ');
  if (!isValidClabe(clabe)) throw new ValidationError('La CLABE no es válida. Revisa los 18 dígitos.');
  if (holderName.length < 3 || holderName.length > 80) {
    throw new ValidationError('Escribe el nombre del titular como aparece en el banco');
  }
  return { clabe, holder_name: holderName };
}

const plainName = (value) =>
  String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

export const isSameName = (a, b) => plainName(a) === plainName(b);

export const maskClabe = (clabe) => `•••• ${clabe.slice(-4)}`;

export function isPayoutDay(payoutDays, date = new Date()) {
  const day = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Mexico_City', day: 'numeric' }).format(date);
  return payoutDays.includes(Number(day));
}

const SETTINGS = {
  platform_fee_percent: ['La comisión', 0, 100],
  isr_withholding_percent: ['La retención de ISR', 0, 100],
  iva_withholding_percent: ['La retención de IVA', 0, 100],
  payout_min_amount: ['El mínimo por pago', 1, 1_000_000],
  min_order_amount: ['La compra mínima', 0, 1_000_000],
  payout_hold_days: ['Los días de espera', 0, 60, true],
  auto_confirm_days: ['Los días para dar por entregado', 1, 60, true]
};

export function normalizeSettings(input = {}) {
  const changes = {};
  for (const [key, [label, min, max, isInteger]] of Object.entries(SETTINGS)) {
    if (input[key] === undefined) continue;
    const number = input[key] === '' || input[key] === null ? NaN : Number(input[key]);
    if (!(number >= min && number <= max) || (isInteger && !Number.isInteger(number))) {
      throw new ValidationError(`${label} debe estar entre ${min} y ${max}`);
    }
    changes[key] = number;
  }
  if (input.payout_days !== undefined) {
    const days = [...new Set(String(input.payout_days).split(/[\s,]+/).filter(Boolean).map(Number))];
    // Up to 28, so every month has the day.
    if (days.length === 0 || days.some((day) => !Number.isInteger(day) || day < 1 || day > 28)) {
      throw new ValidationError('Los días de pago deben ir del 1 al 28, separados por comas');
    }
    changes.payout_days = days.sort((a, b) => a - b);
  }
  return changes;
}
