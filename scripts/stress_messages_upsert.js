const { ensureConversationSchema } = require("../services/schema.service");
const { pool, query } = require("../services/database.service");
const { processMessage } = require("../controllers/message.controller");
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

function createMockSocket(sentMessages) {
  return {
    async sendMessage(to, payload) {
      sentMessages.push({
        to,
        payload,
      });

      return {
        key: {
          id: `mock-${sentMessages.length}`,
        },
      };
    },
    updateMediaMessage() {},
  };
}

function buildTextMessage(phone, text, index) {
  return {
    key: {
      id: `stress-${phone}-${index}`,
      remoteJid: `${phone}@s.whatsapp.net`,
      fromMe: false,
    },
    message: {
      conversation: text,
    },
  };
}

function buildLidMessage(phone, index) {
  return {
    key: {
      id: `stress-lid-${phone}-${index}`,
      remoteJid: `${phone.slice(-12)}@lid`,
      remoteJidAlt: `${phone}@s.whatsapp.net`,
      fromMe: false,
    },
    message: {
      conversation: "hola",
    },
  };
}

function buildInvalidMessage(index) {
  return {
    key: {
      id: `stress-invalid-${index}`,
      fromMe: false,
    },
    message: {
      conversation: "hola",
    },
  };
}

async function getStorageFootprintMb() {
  const rows = await query(
    `
      SELECT ROUND(SUM(data_length + index_length) / 1024 / 1024, 2) AS total_mb
      FROM information_schema.tables
      WHERE table_schema = DATABASE()
        AND table_name IN (
          'clientes',
          'intereses',
          'ventas',
          'detalle_ventas',
          'documentos_clientes',
          'security_audit_logs',
          'message_processing_audit',
          'message_processing_failures'
        )
    `,
  );

  return Number(rows[0]?.total_mb || 0);
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

async function runWave({ sock, messages, label }) {
  const startedAt = Date.now();
  const summary = await enqueueIncomingMessages({
    sock,
    messages,
    type: "notify",
  });
  const recovered = await waitForMessageQueueIdle(15000);

  return {
    label,
    durationMs: Date.now() - startedAt,
    recovered,
    summary,
  };
}

async function main() {
  await ensureConversationSchema();
  resetMessageQueueForTests();
  resetMessageProcessingMetrics();
  initializeMessageQueue(processMessage);

  const sentMessages = [];
  const sock = createMockSocket(sentMessages);
  const suffix = Date.now().toString().slice(-5);
  const storageBeforeMb = await getStorageFootprintMb();
  const cpuStart = process.cpuUsage();
  const memoryBefore = process.memoryUsage();
  const startedAt = Date.now();

  const phonesWave1 = Array.from({ length: 36 }, (_, index) => `57320${suffix}${String(index).padStart(3, "0")}`);
  const phonesWave2 = phonesWave1.slice(0, 18);
  const phonesWave3 = Array.from({ length: 12 }, (_, index) => `57321${suffix}${String(index).padStart(3, "0")}`);

  const wave1 = phonesWave1.map((phone, index) => buildTextMessage(phone, "hola", index));
  const wave2 = phonesWave2.flatMap((phone, index) => [
    buildTextMessage(phone, "menu", index),
    buildTextMessage(phone, "inicio", index + 100),
  ]);
  const wave3 = [
    ...phonesWave3.map((phone, index) => buildLidMessage(phone, index)),
    ...Array.from({ length: 6 }, (_, index) => buildInvalidMessage(index)),
  ];

  const waves = [];
  waves.push(await runWave({ sock, messages: wave1, label: "burst_welcome" }));
  waves.push(await runWave({ sock, messages: wave2, label: "burst_repeat_keywords" }));
  waves.push(await runWave({ sock, messages: wave3, label: "burst_lid_and_invalid" }));

  const totalElapsedMs = Date.now() - startedAt;
  const cpuDiff = process.cpuUsage(cpuStart);
  const memoryAfter = process.memoryUsage();
  const storageAfterMb = await getStorageFootprintMb();
  const metrics = getMessageProcessingMetrics();
  const uniquePhones = [...phonesWave1, ...phonesWave3];

  const persistedRows = await query(
    `
      SELECT COUNT(*) AS total
      FROM clientes
      WHERE telefono IN (${uniquePhones.map(() => "?").join(",")})
    `,
    uniquePhones,
  );

  const totalProcessed = metrics.queueProcessed;
  const throughput = totalElapsedMs > 0
    ? Number((totalProcessed / (totalElapsedMs / 1000)).toFixed(2))
    : 0;
  const errorRate = totalProcessed > 0
    ? Number(((metrics.queueFailed / totalProcessed) * 100).toFixed(2))
    : 0;

  const report = {
    totalElapsedMs,
    throughputPerSecond: throughput,
    metrics,
    waves,
    resources: {
      cpuUserMs: Number((cpuDiff.user / 1000).toFixed(2)),
      cpuSystemMs: Number((cpuDiff.system / 1000).toFixed(2)),
      memoryBeforeMb: Number((memoryBefore.heapUsed / 1024 / 1024).toFixed(2)),
      memoryAfterMb: Number((memoryAfter.heapUsed / 1024 / 1024).toFixed(2)),
      memoryPeakDeltaMb: Number(((memoryAfter.heapUsed - memoryBefore.heapUsed) / 1024 / 1024).toFixed(2)),
      storageBeforeMb,
      storageAfterMb,
      storageDeltaMb: Number((storageAfterMb - storageBeforeMb).toFixed(2)),
    },
    quality: {
      errorRatePercent: errorRate,
      persistedClientRows: Number(persistedRows[0]?.total || 0),
      sentMessagesCount: sentMessages.length,
    },
  };

  assert(waves.every((wave) => wave.recovered), "La cola no se recuperó completamente después de una ráfaga.");
  assert(metrics.queueOverflow === 0, "La cola presentó desbordamiento durante la prueba de estrés.");
  assert(metrics.queueFailed === 0, "Hubo fallos permanentes durante la prueba de estrés.");
  assert(metrics.averageLatencyMs <= 5000, "La latencia promedio superó el umbral permitido de 5 segundos.");
  assert(throughput >= 5, "El throughput quedó por debajo del umbral mínimo esperado.");
  assert(
    Number(persistedRows[0]?.total || 0) >= uniquePhones.length,
    "No se persistieron todos los clientes válidos simulados en la prueba.",
  );

  console.log(JSON.stringify(report, null, 2));
}

main()
  .catch((error) => {
    console.error("STRESS_MESSAGES_UPSERT_ERROR", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
