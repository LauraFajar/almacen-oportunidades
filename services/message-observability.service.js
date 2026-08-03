const { getSecurityConfig } = require("./env.service");

const metrics = {
  queueEnqueued: 0,
  queueDequeued: 0,
  queueProcessed: 0,
  queueRetried: 0,
  queueFailed: 0,
  queueInvalid: 0,
  queueOverflow: 0,
  queueDropped: 0,
  currentDepth: 0,
  maxDepth: 0,
  activeWorkers: 0,
  maxActiveWorkers: 0,
  totalLatencyMs: 0,
  totalProcessingMs: 0,
  lastProcessedAt: null,
};

let heartbeatTimer = null;

function updateDepth(depth) {
  metrics.currentDepth = depth;
  metrics.maxDepth = Math.max(metrics.maxDepth, depth);
}

function observeEnqueue(depth) {
  metrics.queueEnqueued += 1;
  updateDepth(depth);
}

function observeDequeue(depth) {
  metrics.queueDequeued += 1;
  updateDepth(depth);
}

function observeActiveWorkers(activeWorkers) {
  metrics.activeWorkers = activeWorkers;
  metrics.maxActiveWorkers = Math.max(metrics.maxActiveWorkers, activeWorkers);
}

function observeProcessed({ latencyMs = 0, processingMs = 0, depth = 0 }) {
  metrics.queueProcessed += 1;
  metrics.totalLatencyMs += Math.max(0, Number(latencyMs) || 0);
  metrics.totalProcessingMs += Math.max(0, Number(processingMs) || 0);
  metrics.lastProcessedAt = new Date().toISOString();
  updateDepth(depth);
}

function observeRetry(depth) {
  metrics.queueRetried += 1;
  updateDepth(depth);
}

function observeFailure(depth) {
  metrics.queueFailed += 1;
  updateDepth(depth);
}

function observeInvalid() {
  metrics.queueInvalid += 1;
}

function observeOverflow() {
  metrics.queueOverflow += 1;
}

function observeDropped() {
  metrics.queueDropped += 1;
}

function getMessageProcessingMetrics() {
  const processed = metrics.queueProcessed || 0;

  return {
    ...metrics,
    averageLatencyMs: processed ? Number((metrics.totalLatencyMs / processed).toFixed(2)) : 0,
    averageProcessingMs: processed
      ? Number((metrics.totalProcessingMs / processed).toFixed(2))
      : 0,
  };
}

function resetMessageProcessingMetrics() {
  Object.assign(metrics, {
    queueEnqueued: 0,
    queueDequeued: 0,
    queueProcessed: 0,
    queueRetried: 0,
    queueFailed: 0,
    queueInvalid: 0,
    queueOverflow: 0,
    queueDropped: 0,
    currentDepth: 0,
    maxDepth: 0,
    activeWorkers: 0,
    maxActiveWorkers: 0,
    totalLatencyMs: 0,
    totalProcessingMs: 0,
    lastProcessedAt: null,
  });
}

function logStructuredEvent(eventName, payload = {}) {
  console.log(
    JSON.stringify({
      ts: new Date().toISOString(),
      service: "whatsapp-api",
      event: eventName,
      ...payload,
    }),
  );
}

function startObservabilityHeartbeat(getExtraMetrics = () => ({})) {
  const intervalMs = getSecurityConfig().observabilityHeartbeatMs;

  if (heartbeatTimer || intervalMs <= 0) {
    return;
  }

  heartbeatTimer = setInterval(() => {
    logStructuredEvent("queue_heartbeat", {
      metrics: getMessageProcessingMetrics(),
      ...getExtraMetrics(),
    });
  }, intervalMs);
}

function stopObservabilityHeartbeat() {
  if (!heartbeatTimer) {
    return;
  }

  clearInterval(heartbeatTimer);
  heartbeatTimer = null;
}

module.exports = {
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
  resetMessageProcessingMetrics,
  startObservabilityHeartbeat,
  stopObservabilityHeartbeat,
  updateQueueDepth: updateDepth,
};
