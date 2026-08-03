const { query } = require("./database.service");
const { getSecurityConfig } = require("./env.service");
const { logStructuredEvent } = require("./message-observability.service");

let retentionTimer = null;

async function purgeRetentionControlledData() {
  const securityConfig = getSecurityConfig();

  const auditResult = await query(
    `
      DELETE FROM security_audit_logs
      WHERE created_at < DATE_SUB(NOW(), INTERVAL ? DAY)
    `,
    [securityConfig.auditRetentionDays],
  );

  const messageAuditResult = await query(
    `
      DELETE FROM message_processing_audit
      WHERE created_at < DATE_SUB(NOW(), INTERVAL ? DAY)
    `,
    [securityConfig.auditRetentionDays],
  );

  const failedMessagesResult = await query(
    `
      DELETE FROM message_processing_failures
      WHERE created_at < DATE_SUB(NOW(), INTERVAL ? DAY)
    `,
    [securityConfig.failedMessageRetentionDays],
  );

  const queueInboxResult = await query(
    `
      DELETE FROM message_processing_inbox
      WHERE status IN ('completed', 'failed')
        AND updated_at < DATE_SUB(NOW(), INTERVAL ? DAY)
    `,
    [securityConfig.queueInboxRetentionDays],
  );

  logStructuredEvent("retention_purge_completed", {
    deleted: {
      securityAuditLogs: auditResult.affectedRows || 0,
      messageProcessingAudit: messageAuditResult.affectedRows || 0,
      failedMessageRows: failedMessagesResult.affectedRows || 0,
      queueInboxRows: queueInboxResult.affectedRows || 0,
    },
    retentionDays: {
      audit: securityConfig.auditRetentionDays,
      failedMessages: securityConfig.failedMessageRetentionDays,
      queueInbox: securityConfig.queueInboxRetentionDays,
    },
  });
}

function startRetentionPolicyScheduler() {
  const intervalMs = getSecurityConfig().retentionPurgeIntervalMs;

  if (retentionTimer || intervalMs <= 0) {
    return;
  }

  retentionTimer = setInterval(() => {
    purgeRetentionControlledData().catch((error) => {
      logStructuredEvent("retention_purge_failed", {
        errorMessage: error.message,
      });
    });
  }, intervalMs);
}

function stopRetentionPolicyScheduler() {
  if (!retentionTimer) {
    return;
  }

  clearInterval(retentionTimer);
  retentionTimer = null;
}

module.exports = {
  purgeRetentionControlledData,
  startRetentionPolicyScheduler,
  stopRetentionPolicyScheduler,
};
