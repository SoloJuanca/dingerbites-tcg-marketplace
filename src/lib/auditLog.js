import { query } from './db/index';

export async function logSecurityEvent(event) {
  try {
    await query(
      `INSERT INTO security_audit_logs (event_type, result, actor_user_id, actor_email, ip, user_agent, request_id, details)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        event.event_type,
        event.result || null,
        event.actor_user_id || null,
        event.actor_email || null,
        event.ip || null,
        event.user_agent || null,
        event.request_id || null,
        event.details ? JSON.stringify(event.details) : null
      ]
    );
  } catch (error) {
    console.error('Audit log error:', error);
  }
}
