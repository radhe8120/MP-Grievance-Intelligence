import { getDb } from '../db/database.js';

export function recordSecurityEvent({
  eventType,
  severity = 'medium',
  userId = null,
  ipAddress = null,
  endpoint = null,
  method = null,
  details = null,
  blocked = false
}) {
  try {
    const db = getDb();
    const res = db
      .prepare(
        `INSERT INTO security_events (event_type, severity, user_id, ip_address, endpoint, method, details, blocked)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        eventType,
        severity,
        userId,
        ipAddress,
        endpoint,
        method,
        details ? JSON.stringify(details) : null,
        blocked ? 1 : 0
      );

    const eventId = Number(res.lastInsertRowid);
    evaluateIncidentEscalation({ eventId, eventType, severity, userId, ipAddress, endpoint, details });
    return eventId;
  } catch (err) {
    console.error('Threat detector error:', err.message);
    return null;
  }
}

function evaluateIncidentEscalation({ eventId, eventType, severity, userId, ipAddress, endpoint }) {
  const db = getDb();

  // Escalate critical events or repeated high/medium attacks within 15 minutes
  let shouldEscalate = severity === 'critical';
  let title = `Security Alert: ${eventType}`;

  if (!shouldEscalate && ipAddress) {
    const recentCount = db
      .prepare(
        `SELECT COUNT(*) as c FROM security_events
         WHERE ip_address = ? AND event_type = ? AND datetime(created_at) >= datetime('now', '-15 minutes')`
      )
      .get(ipAddress, eventType).c;

    if (eventType === 'FAILED_LOGIN' && recentCount >= 5) {
      shouldEscalate = true;
      title = `Brute-Force Attempt Detected (${recentCount} failures from ${ipAddress})`;
    } else if (eventType === 'UNAUTHORIZED_ADMIN_PROBE' && recentCount >= 2) {
      shouldEscalate = true;
      title = `Repeated Privilege Escalation Probe on ${endpoint || 'admin endpoint'}`;
    } else if (eventType.startsWith('WAF_') && recentCount >= 2) {
      shouldEscalate = true;
      title = `Active Attack Pattern (${eventType}) Detected from ${ipAddress}`;
    }
  }

  if (shouldEscalate) {
    const code = `INC-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
    db.prepare(
      `INSERT INTO security_incidents (incident_code, title, severity, status, source_event_id, affected_user_id)
       VALUES (?, ?, ?, 'open', ?, ?)`
    ).run(code, title, severity === 'critical' ? 'critical' : 'high', eventId, userId);
  }
}
