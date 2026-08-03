const crypto = require("crypto");
const {
  recordFailedMessage,
  recordMessageProcessingAudit,
  recordSecurityEvent,
} = require("./audit.service");
const { query } = require("./database.service");
const { getSecurityConfig } = require("./env.service");
const {
  getMessageProcessingMetrics,
  logStructuredEvent,
  observeActiveWorkers,
  observeDequeue,
  observeEnqueue,
  observeFailure,
  observeInvalid,
  observeOverflow,
  observeProcessed,
  observeRetry,
  observeDropped,
  updateQueueDepth,
} = require("./message-observability.service");

let messageProcessor = null;
const pendingQueue = [];
const activeJids = new Set();
let activeWorkers = 0;

function serializePayload(payload) {
  return JSON.stringify(payload, (_key, value) => {
    if (Buffer.isBuffer(value)) {
      return {
        __type: "Buffer",
        data: value.toString("base64"),
      };
    }

    return value;
  });
}

function deserializePayload(serialized) {
  return JSON.parse(serialized, (_key, value) => {
    if (value && value.__type === "Buffer" && typeof value.data === "string") {
      return Buffer.from(value.data, "base64");
    }

    return value;
  });
}

function randomId(prefix) {
  return `${prefix}-${crypto.randomBytes(8).toString("hex")}`;
}

function getQueueDepth() {
  return pendingQueue.length + activeWorkers;
}

function extractJidKey(msg = {}) {
  return (
    msg?.key?.remoteJidAlt ||
    msg?.key?.participantAlt ||
    msg?.key?.remoteJid ||
    `unknown-${msg?.key?.id || randomId("msg")}`
  );
}

function buildMessageSnapshot(msg = {}) {
  return {
    messageId: msg?.key?.id || null,
    remoteJid: msg?.key?.remoteJid || null,
    remoteJidAlt: msg?.key?.remoteJidAlt || null,
    participantAlt: msg?.key?.participantAlt || null,
    fromMe: Boolean(msg?.key?.fromMe),
    messageKeys: Object.keys(msg?.message || {}),
  };
}

async function persistInboxItem(item) {
  const result = await query(
    `
      INSERT INTO message_processing_inbox (
        trace_id,
        batch_id,
        message_id,
        jid,
        status,
        attempt_count,
        payload_json
      )
      VALUES (?, ?, ?, ?, 'queued', ?, ?)
    `,
    [
      item.traceId,
      item.batchId,
      item.messageId || null,
      item.jidKey || null,
      item.attempt,
      serializePayload(item.msg),
    ],
  );

  return result.insertId;
}

async function updateInboxStatus(item, status, extra = {}) {
  if (!item.inboxId) {
    return;
  }

  const statusConfig = {
    queued: {
      status,
      lockedAt: null,
      completedAt: null,
      availableAt: new Date(Date.now() + (extra.retryDelayMs || 0)),
      lastError: extra.lastError || null,
    },
    processing: {
      status,
      lockedAt: new Date(),
      completedAt: null,
      availableAt: new Date(),
      lastError: null,
    },
    completed: {
      status,
      lockedAt: item.lockedAt || new Date(),
      completedAt: new Date(),
      availableAt: new Date(),
      lastError: null,
    },
    failed: {
      status,
      lockedAt: item.lockedAt || new Date(),
      completedAt: new Date(),
      availableAt: new Date(),
      lastError: extra.lastError || null,
    },
  }[status];

  await query(
    `
      UPDATE message_processing_inbox
      SET
        status = ?,
        attempt_count = ?,
        last_error = ?,
        available_at = ?,
        locked_at = ?,
        completed_at = ?
      WHERE id_queue = ?
    `,
    [
      statusConfig.status,
      item.attempt,
      statusConfig.lastError,
      statusConfig.availableAt,
      statusConfig.lockedAt,
      statusConfig.completedAt,
      item.inboxId,
    ],
  );
}

async function emitFailureAlert(item, reason, errorMessage = "") {
  logStructuredEvent("message_processing_alert", {
    severity: "error",
    traceId: item.traceId,
    batchId: item.batchId,
    messageId: item.messageId,
    jid: item.jidKey,
    reason,
    errorMessage: errorMessage || null,
    metrics: getMessageProcessingMetrics(),
  });

  await recordSecurityEvent({
    channel: "bot-queue",
    action: "message_processing_alert",
    outcome: reason,
    actorType: "system",
    actorId: item.jidKey,
    requestPath: "messages.upsert",
    metadata: {
      traceId: item.traceId,
      batchId: item.batchId,
      messageId: item.messageId,
      errorMessage: errorMessage || null,
    },
  });
}

async function handlePermanentFailure(item, error, reason) {
  observeFailure(getQueueDepth());

  await recordMessageProcessingAudit({
    traceId: item.traceId,
    batchId: item.batchId,
    messageId: item.messageId,
    jid: item.jidKey,
    eventType: "processing_failed",
    status: reason,
    attempt: item.attempt,
    errorMessage: error?.message || reason,
    payload: item.snapshot,
  });

  await recordFailedMessage({
    traceId: item.traceId,
    batchId: item.batchId,
    messageId: item.messageId,
    jid: item.jidKey,
    failureReason: error?.message || reason,
    lastAttempt: item.attempt,
    payload: item.snapshot,
    alertNotified: true,
  });

  await emitFailureAlert(item, reason, error?.message || "");
}

function scheduleRetry(item) {
  const retryDelayMs = getSecurityConfig().inboundQueueRetryDelayMs;

  setTimeout(() => {
    pendingQueue.push(item);
    observeEnqueue(getQueueDepth());
    drainMessageQueue().catch((error) => {
      logStructuredEvent("queue_drain_failed", {
        errorMessage: error.message,
      });
    });
  }, retryDelayMs);
}

async function processQueueItem(item) {
  const startedAt = Date.now();
  const latencyMs = startedAt - item.enqueuedAt;
  item.lockedAt = new Date();

  await updateInboxStatus(item, "processing");

  await recordMessageProcessingAudit({
    traceId: item.traceId,
    batchId: item.batchId,
    messageId: item.messageId,
    jid: item.jidKey,
    eventType: "processing_started",
    status: "started",
    attempt: item.attempt,
    latencyMs,
    payload: item.snapshot,
  });

  try {
    await messageProcessor(item.sock, item.msg, {
      batchId: item.batchId,
      traceId: item.traceId,
      attempt: item.attempt,
      jidKey: item.jidKey,
    });

    const processingMs = Date.now() - startedAt;
    observeProcessed({
      latencyMs,
      processingMs,
      depth: getQueueDepth(),
    });

    await recordMessageProcessingAudit({
      traceId: item.traceId,
      batchId: item.batchId,
      messageId: item.messageId,
      jid: item.jidKey,
      eventType: "processing_completed",
      status: "completed",
      attempt: item.attempt,
      latencyMs,
      processingMs,
      payload: item.snapshot,
    });

    await updateInboxStatus(item, "completed");
  } catch (error) {
    const retryLimit = getSecurityConfig().inboundQueueRetryLimit;

    if (item.attempt < retryLimit) {
      item.attempt += 1;
      observeRetry(getQueueDepth());
      await updateInboxStatus(item, "queued", {
        retryDelayMs: getSecurityConfig().inboundQueueRetryDelayMs,
        lastError: error.message,
      });

      await recordMessageProcessingAudit({
        traceId: item.traceId,
        batchId: item.batchId,
        messageId: item.messageId,
        jid: item.jidKey,
        eventType: "processing_retry_scheduled",
        status: "retrying",
        attempt: item.attempt,
        errorMessage: error.message,
        payload: item.snapshot,
      });

      scheduleRetry(item);
      return;
    }

    await handlePermanentFailure(item, error, "retry_limit_exceeded");
    await updateInboxStatus(item, "failed", {
      lastError: error.message,
    });
  }
}

async function drainMessageQueue() {
  const concurrency = getSecurityConfig().inboundQueueConcurrency;

  while (activeWorkers < concurrency) {
    const nextIndex = pendingQueue.findIndex((item) => !activeJids.has(item.jidKey));

    if (nextIndex === -1) {
      return;
    }

    const [item] = pendingQueue.splice(nextIndex, 1);
    observeDequeue(getQueueDepth());
    activeWorkers += 1;
    activeJids.add(item.jidKey);
    observeActiveWorkers(activeWorkers);

    processQueueItem(item)
      .catch(async (error) => {
        await handlePermanentFailure(item, error, "queue_processor_error");
      })
      .finally(() => {
        activeWorkers = Math.max(0, activeWorkers - 1);
        activeJids.delete(item.jidKey);
        observeActiveWorkers(activeWorkers);
        updateQueueDepth(getQueueDepth());
        drainMessageQueue().catch((error) => {
          logStructuredEvent("queue_drain_failed", {
            errorMessage: error.message,
          });
        });
      });
  }
}

function initializeMessageQueue(processor) {
  messageProcessor = processor;
}

async function handleSkippedMessage(msg, batchId, reason) {
  const traceId = randomId("trace");
  const snapshot = buildMessageSnapshot(msg);
  const jidKey = extractJidKey(msg);

  observeDropped();

  await recordMessageProcessingAudit({
    traceId,
    batchId,
    messageId: snapshot.messageId,
    jid: jidKey,
    eventType: "message_skipped",
    status: reason,
    payload: snapshot,
  });
}

async function handleInvalidMessage(msg, batchId, reason) {
  const traceId = randomId("trace");
  const snapshot = buildMessageSnapshot(msg);
  const jidKey = extractJidKey(msg);

  observeInvalid();

  await recordMessageProcessingAudit({
    traceId,
    batchId,
    messageId: snapshot.messageId,
    jid: jidKey,
    eventType: "message_invalid",
    status: reason,
    payload: snapshot,
  });

  await recordFailedMessage({
    traceId,
    batchId,
    messageId: snapshot.messageId,
    jid: jidKey,
    failureReason: reason,
    payload: snapshot,
    alertNotified: true,
  });

  await emitFailureAlert(
    {
      traceId,
      batchId,
      messageId: snapshot.messageId,
      jidKey,
    },
    reason,
    "",
  );
}

async function recoverPersistedInboxMessages(sock) {
  const rows = await query(
    `
      SELECT id_queue, trace_id, batch_id, message_id, jid, attempt_count, payload_json
      FROM message_processing_inbox
      WHERE status IN ('queued', 'processing')
      ORDER BY created_at ASC, id_queue ASC
    `,
  );

  for (const row of rows) {
    const restoredMessage = deserializePayload(row.payload_json);
    pendingQueue.push({
      sock,
      msg: restoredMessage,
      batchId: row.batch_id,
      traceId: row.trace_id,
      messageId: row.message_id,
      jidKey: row.jid || extractJidKey(restoredMessage),
      enqueuedAt: Date.now(),
      attempt: Number(row.attempt_count || 1),
      snapshot: buildMessageSnapshot(restoredMessage),
      inboxId: row.id_queue,
    });
  }

  if (rows.length > 0) {
    updateQueueDepth(getQueueDepth());
    logStructuredEvent("queue_recovered_from_inbox", {
      recoveredMessages: rows.length,
    });
    await drainMessageQueue();
  }

  return rows.length;
}

async function enqueueIncomingMessages({ sock, messages = [], type = "notify" }) {
  if (typeof messageProcessor !== "function") {
    throw new Error("La cola de mensajes no fue inicializada con un procesador.");
  }

  const batchId = randomId("batch");
  const summary = {
    batchId,
    received: Array.isArray(messages) ? messages.length : 0,
    enqueued: 0,
    skipped: 0,
    invalid: 0,
    overflow: 0,
  };

  if (!Array.isArray(messages) || type !== "notify") {
    return summary;
  }

  for (const msg of messages) {
    const snapshot = buildMessageSnapshot(msg);

    if (!msg?.key || !snapshot.messageId || !snapshot.remoteJid) {
      summary.invalid += 1;
      await handleInvalidMessage(msg, batchId, "invalid_message_shape");
      continue;
    }

    if (snapshot.fromMe) {
      summary.skipped += 1;
      await handleSkippedMessage(msg, batchId, "from_me");
      continue;
    }

    if (!msg.message) {
      summary.skipped += 1;
      await handleSkippedMessage(msg, batchId, "empty_message");
      continue;
    }

    if (getQueueDepth() >= getSecurityConfig().inboundQueueMaxSize) {
      summary.overflow += 1;
      observeOverflow();
      await handleInvalidMessage(msg, batchId, "queue_overflow");
      continue;
    }

    const queueItem = {
      sock,
      msg,
      batchId,
      traceId: randomId("trace"),
      messageId: snapshot.messageId,
      jidKey: extractJidKey(msg),
      enqueuedAt: Date.now(),
      attempt: 1,
      snapshot,
      inboxId: null,
    };

    queueItem.inboxId = await persistInboxItem(queueItem);

    pendingQueue.push(queueItem);
    summary.enqueued += 1;
    observeEnqueue(getQueueDepth());

    await recordMessageProcessingAudit({
      traceId: queueItem.traceId,
      batchId,
      messageId: queueItem.messageId,
      jid: queueItem.jidKey,
      eventType: "message_enqueued",
      status: "queued",
      attempt: queueItem.attempt,
      payload: snapshot,
    });
  }

  logStructuredEvent("messages_batch_enqueued", {
    batchId,
    summary,
    metrics: getMessageProcessingMetrics(),
  });

  await drainMessageQueue();
  return summary;
}

async function waitForMessageQueueIdle(timeoutMs = 30000) {
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeoutMs) {
    if (pendingQueue.length === 0 && activeWorkers === 0) {
      return true;
    }

    await new Promise((resolve) => setTimeout(resolve, 50));
  }

  return false;
}

function getMessageQueueSnapshot() {
  return {
    pending: pendingQueue.length,
    activeWorkers,
    activeJids: activeJids.size,
    metrics: getMessageProcessingMetrics(),
  };
}

function resetMessageQueueForTests() {
  pendingQueue.length = 0;
  activeJids.clear();
  activeWorkers = 0;
  updateQueueDepth(0);
}

module.exports = {
  enqueueIncomingMessages,
  getMessageQueueSnapshot,
  initializeMessageQueue,
  recoverPersistedInboxMessages,
  resetMessageQueueForTests,
  waitForMessageQueueIdle,
};
