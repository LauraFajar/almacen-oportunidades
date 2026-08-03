const { pool } = require("./database.service");

function extractClientIp(req) {
  const forwardedFor = req.headers["x-forwarded-for"];

  if (typeof forwardedFor === "string" && forwardedFor.trim()) {
    return forwardedFor.split(",")[0].trim();
  }

  return (
    req.ip ||
    req.socket?.remoteAddress ||
    req.connection?.remoteAddress ||
    "unknown"
  );
}

function serializeMetadata(metadata = {}) {
  try {
    return JSON.stringify(metadata);
  } catch {
    return JSON.stringify({ serializationError: true });
  }
}

async function recordSecurityEvent({
  channel,
  action,
  outcome,
  actorType = "system",
  actorId = "",
  ipAddress = "",
  userAgent = "",
  requestPath = "",
  metadata = {},
}) {
  try {
    await pool.execute(
      `
        INSERT INTO security_audit_logs (
          channel,
          action,
          outcome,
          actor_type,
          actor_id,
          ip_address,
          user_agent,
          request_path,
          metadata
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        channel,
        action,
        outcome,
        actorType,
        actorId || null,
        ipAddress || null,
        userAgent || null,
        requestPath || null,
        serializeMetadata(metadata),
      ],
    );
  } catch (error) {
    console.error("❌ Error registrando evento de auditoria:", error.message);
  }
}

async function recordMessageProcessingAudit({
  traceId,
  batchId,
  messageId = "",
  jid = "",
  eventType,
  status,
  attempt = 1,
  latencyMs = null,
  processingMs = null,
  errorMessage = "",
  payload = null,
}) {
  try {
    await pool.execute(
      `
        INSERT INTO message_processing_audit (
          trace_id,
          batch_id,
          message_id,
          jid,
          event_type,
          status,
          attempt,
          latency_ms,
          processing_ms,
          error_message,
          payload_json
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        traceId,
        batchId,
        messageId || null,
        jid || null,
        eventType,
        status,
        attempt,
        latencyMs,
        processingMs,
        errorMessage || null,
        payload === null ? null : serializeMetadata(payload),
      ],
    );
  } catch (error) {
    console.error("❌ Error registrando auditoría de mensajes:", error.message);
  }
}

async function recordFailedMessage({
  traceId,
  batchId,
  messageId = "",
  jid = "",
  failureReason,
  lastAttempt = 1,
  payload = null,
  alertNotified = false,
}) {
  try {
    await pool.execute(
      `
        INSERT INTO message_processing_failures (
          trace_id,
          batch_id,
          message_id,
          jid,
          failure_reason,
          last_attempt,
          payload_json,
          alert_notified
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        traceId,
        batchId,
        messageId || null,
        jid || null,
        failureReason,
        lastAttempt,
        payload === null ? null : serializeMetadata(payload),
        alertNotified ? 1 : 0,
      ],
    );
  } catch (error) {
    console.error("❌ Error registrando mensaje fallido:", error.message);
  }
}

module.exports = {
  extractClientIp,
  recordFailedMessage,
  recordMessageProcessingAudit,
  recordSecurityEvent,
};
