// Values that are, or were, written in this repository. Anyone can read them, so they protect nothing.
const PUBLIC_VALUES = new Set([
  'your-secret-key',
  'replace-with-a-strong-random-secret',
  'cron-dev',
  'dev-cron-secret',
  'replace-with-cron-secret',
  'replace-with-shared-secret',
  'dev-sync-dingerbites-change-me'
]);

/** Reads a secret when it is used, so the build works without it. There is no default on purpose. */
export function requireSecret(name) {
  const value = process.env[name]?.trim();
  if (!value || PUBLIC_VALUES.has(value)) {
    throw new Error(`${name} is missing or uses an example value. Generate one with: openssl rand -hex 32`);
  }
  return value;
}
