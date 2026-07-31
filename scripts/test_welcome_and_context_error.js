const { handleMessage } = require("../controllers/bot.Controller");
const { ensureConversationSchema } = require("../services/schema.service");
const { pool, query } = require("../services/database.service");

function createSocket(sentMessages) {
  return {
    async sendMessage(to, payload) {
      sentMessages.push({ to, payload });
      return {
        key: {
          id: `mock-${sentMessages.length}`,
        },
      };
    },
  };
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

async function sendText(sock, from, phone, text) {
  await handleMessage(sock, from, phone, {
    type: "text",
    text,
    messageId: `text-${Date.now()}-${Math.random()}`,
  });
}

async function readClientState(phone) {
  const rows = await query(
    `
      SELECT telefono, flujo_conversacion, estado_conversacion
      FROM clientes
      WHERE telefono = ?
      ORDER BY id_cliente DESC
      LIMIT 1
    `,
    [phone],
  );

  return rows[0] || null;
}

async function testFirstInteractionWelcome() {
  const phone = `57300444${Date.now().toString().slice(-4)}`;
  const from = `${phone}@s.whatsapp.net`;
  const sentMessages = [];
  const sock = createSocket(sentMessages);

  await sendText(sock, from, phone, "quiero saber algo");

  assert(
    sentMessages.length === 2,
    "La primera interacción debe enviar solo bienvenida y categorías",
  );
  assert(
    sentMessages[0]?.payload?.text?.includes("Bienvenid@ a almacén oportunidades Pitalito"),
    "La primera interacción no envió el mensaje de bienvenida",
  );
  assert(
    sentMessages[1]?.payload?.text?.includes("Las opciones disponibles son:"),
    "La primera interacción no envió las categorías",
  );

  const clientState = await readClientState(phone);
  assert(
    clientState?.estado_conversacion === "awaiting_category",
    "La primera interacción no dejó el flujo en awaiting_category",
  );

  return {
    scenario: "first-interaction-welcome",
    phone,
    sentMessages: sentMessages.map((entry) => entry.payload.text || "[image]"),
    clientState,
  };
}

async function testContextDeviationError() {
  const phone = `57300333${Date.now().toString().slice(-4)}`;
  const from = `${phone}@s.whatsapp.net`;
  const sentMessages = [];
  const sock = createSocket(sentMessages);

  await sendText(sock, from, phone, "hola");
  await sendText(sock, from, phone, "2");
  await sendText(sock, from, phone, "1");
  await sendText(sock, from, phone, "no entiendo nada de esto");

  assert(
    sentMessages[sentMessages.length - 1]?.payload?.text ===
      "Lo siento, no puedo entender tu mensaje, pero pronto un asesor se estará contactando contigo.",
    "La desviación de contexto no activó el mensaje de error",
  );

  const clientState = await readClientState(phone);
  assert(
    clientState?.estado_conversacion === "restart_pending",
    "La desviación de contexto no dejó el flujo en restart_pending",
  );

  return {
    scenario: "context-deviation-error",
    phone,
    sentMessages: sentMessages.map((entry) => entry.payload.text || entry.payload.caption || "[image]"),
    clientState,
  };
}

async function run() {
  await ensureConversationSchema();

  const results = [];
  results.push(await testFirstInteractionWelcome());
  results.push(await testContextDeviationError());

  console.log(JSON.stringify(results, null, 2));
  await pool.end();
}

run().catch(async (error) => {
  console.error(error);
  await pool.end();
  process.exit(1);
});
