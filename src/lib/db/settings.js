import { query } from './index';

const KEYS = [
  'platform_fee_percent', 'isr_withholding_percent', 'iva_withholding_percent', 'payout_days',
  'payout_min_amount', 'payout_hold_days', 'auto_confirm_days', 'min_order_amount'
];

export async function getSettings(client = { query }) {
  const { rows } = await client.query(`SELECT ${KEYS.join(', ')} FROM platform_settings WHERE id = 'default'`);
  return rows[0];
}

/** `changes` comes from normalizeSettings. They apply to new sales; past ones keep their amounts. */
export async function updateSettings(changes) {
  const keys = Object.keys(changes).filter((key) => KEYS.includes(key));
  if (keys.length > 0) {
    await query(
      `UPDATE platform_settings SET ${keys.map((key, i) => `${key} = $${i + 1}`).join(', ')}, updated_at = NOW()
       WHERE id = 'default'`,
      keys.map((key) => changes[key])
    );
  }
  return getSettings();
}
