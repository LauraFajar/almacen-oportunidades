const { ensureConversationSchema } = require("../services/schema.service");
const { query, pool } = require("../services/database.service");
const {
  enqueueIncomingMessages,
  initializeMessageQueue,
  resetMessageQueueForTests,
  waitForMessageQueueIdle,
} = require("../services/message-queue.service");
const {
  getMessageProcessingMetrics,
  resetMessageProcessingMetrics,
} = require("../services/message-observability.service");

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

async function main() {
  await ensureConversationSchema();
  resetMessageQueueForTests();
  resetMessageProcessingMetrics();

  await query("DELETE FROM message_processing_failures");
  await query("DELETE FROM message_processing_audit");

  const executionLog = [];
  const activePerJid = new Map();
  let maxParallel = 0;
  let activeGlobal = 0;

  initializeMessageQueue(async (_sock, msg, context) => {
    const jid = context.jidKey;
    const step = msg.message?.conversation || msg.message?.extendedTextMessage?.text || "unknown";
    const activeForJid = activePerJid.get(jid) || 0;

    assert(activeForJid === 0, `Se detectó ejecución concurrente para el mismo JID ${jid}.`);

    activePerJid.set(jid, activeForJid + 1);
    activeGlobal += 1;
    maxParallel = Math.max(maxParallel, activeGlobal);

    executionLog.push({
      jid,
      step,
      stage: "start",
      at: Date.now(),
    });

    await new Promise((resolve) => setTimeout(resolve, step === "slow" ? 140 : 60));

    executionLog.push({
      jid,
      step,
      stage: "end",
      at: Date.now(),
    });

    activePerJid.set(jid, 0);
    activeGlobal -= 1;
  });

  const sameJid = "573001111111@s.whatsapp.net";
  const otherJid = "573001111222@s.whatsapp.net";

  const summary = await enqueueIncomingMessages({
    sock: {},
    type: "notify",
    messages: [
      {
        key: {
          id: "same-1",
          remoteJid: sameJid,
          fromMe: false,
        },
        message: {
          conversation: "slow",
        },
      },
      {
        key: {
          id: "same-2",
          remoteJid: sameJid,
          fromMe: false,
        },
        message: {
          conversation: "fast",
        },
      },
      {
        key: {
          id: "other-1",
          remoteJid: otherJid,
          fromMe: false,
        },
        message: {
          conversation: "parallel",
        },
      },
      {
        key: {
          id: "invalid-1",
          fromMe: false,
        },
        message: {
          conversation: "invalid",
        },
      },
    ],
  });

  const idle = await waitForMessageQueueIdle(10000);
  assert(idle, "La cola no quedó en estado idle dentro del tiempo esperado.");

  const sameJidStartEvents = executionLog.filter(
    (entry) => entry.jid === sameJid && entry.stage === "start",
  );
  const sameJidEndEvents = executionLog.filter(
    (entry) => entry.jid === sameJid && entry.stage === "end",
  );

  assert(summary.enqueued === 3, "No se encolaron los tres mensajes válidos esperados.");
  assert(summary.invalid === 1, "No se detectó el mensaje inválido del lote.");
  assert(sameJidStartEvents.length === 2, "No se procesaron ambas operaciones del mismo JID.");
  assert(
    sameJidStartEvents[0].step === "slow" && sameJidStartEvents[1].step === "fast",
    "No se respetó el orden de llegada para el mismo JID.",
  );
  assert(
    sameJidEndEvents[0].step === "slow" && sameJidEndEvents[1].step === "fast",
    "No se respetó el orden de finalización para el mismo JID.",
  );
  assert(maxParallel >= 2, "No hubo paralelismo entre JIDs diferentes.");

  const failureRows = await query(
    `
      SELECT failure_reason
      FROM message_processing_failures
      ORDER BY id_failure DESC
      LIMIT 5
    `,
  );
  assert(
    failureRows.some((row) => row.failure_reason === "invalid_message_shape"),
    "No se registró el mensaje inválido en la cola de fallos.",
  );

  const metrics = getMessageProcessingMetrics();
  assert(metrics.queueProcessed === 3, "La métrica de mensajes procesados no coincide.");
  assert(metrics.queueInvalid === 1, "La métrica de mensajes inválidos no coincide.");

  console.log(
    JSON.stringify(
      {
        summary,
        metrics,
        maxParallel,
        executionLog,
      },
      null,
      2,
    ),
  );
}

main()
  .catch((error) => {
    console.error("VERIFY_MESSAGE_QUEUE_CONTROLS_ERROR", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
