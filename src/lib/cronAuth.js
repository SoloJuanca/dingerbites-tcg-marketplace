import { createHash, timingSafeEqual } from 'crypto';
import { requireSecret } from './secrets';

const digest = (value) => createHash('sha256').update(value).digest();

export function isCronRequest(request) {
  const expected = `Bearer ${requireSecret('CRON_SECRET')}`;
  return timingSafeEqual(digest(request.headers.get('authorization') || ''), digest(expected));
}
