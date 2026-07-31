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

async function sendPayload(sock, from, phone, payload) {
  await handleMessage(sock, from, phone, payload);
}

async function sendText(sock, from, phone, text) {
  await sendPayload(sock, from, phone, {
    type: "text",
    text,
    messageId: `text-${Date.now()}-${Math.random()}`,
  });
}

async function sendUnsupported(sock, from, phone) {
  await sendPayload(sock, from, phone, {
    type: "unsupported",
    text: "",
    messageId: `unsupported-${Date.now()}-${Math.random()}`,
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

async function runCategoryScenario() {
  const phone = `57300777${Date.now().toString().slice(-4)}`;
  const from = `${phone}@s.whatsapp.net`;
  const sentMessages = [];
  const sock = createSocket(sentMessages);

  await sendText(sock, from, phone, "hola");
  await sendText(sock, from, phone, "necesito una pizza");

  const stateAfterInvalid = await readClientState(phone);
  assert(
    sentMessages[2]?.payload?.text ===
      "Lo siento, no puedo entender tu mensaje, pero pronto un asesor se estará contactando contigo.",
    "No se envió el mensaje automático por entrada fuera de contexto en categoría",
  );
  assert(
    stateAfterInvalid?.estado_conversacion === "restart_pending",
    "La conversación no quedó marcada para reinicio tras un mensaje fuera de contexto",
  );

  await sendText(sock, from, phone, "quiero empezar otra vez");

  assert(
    sentMessages[3]?.payload?.text?.includes("Bienvenid@ a almacén oportunidades Pitalito"),
    "El siguiente mensaje no reinició el flujo con la bienvenida",
  );
  assert(
    sentMessages[4]?.payload?.text?.includes("Las opciones disponibles son:"),
    "El reinicio del flujo no envió nuevamente las categorías",
  );

  return {
    phone,
    finalState: await readClientState(phone),
    previews: sentMessages.map((entry) => entry.payload.text || entry.payload.caption || "[image]"),
  };
}

async function runPaymentScenario() {
  const phone = `57300666${Date.now().toString().slice(-4)}`;
  const from = `${phone}@s.whatsapp.net`;
  const sentMessages = [];
  const sock = createSocket(sentMessages);

  await sendText(sock, from, phone, "hola");
  await sendText(sock, from, phone, "2");
  await sendText(sock, from, phone, "1");
  await sendText(sock, from, phone, "tal vez despues");

  const stateAfterInvalid = await readClientState(phone);
  assert(
    sentMessages[sentMessages.length - 1]?.payload?.text ===
      "Lo siento, no puedo entender tu mensaje, pero pronto un asesor se estará contactando contigo.",
    "No se envió el mensaje automático por entrada ambigua en modalidad de pago",
  );
  assert(
    stateAfterInvalid?.estado_conversacion === "restart_pending",
    "La conversación no quedó en restart_pending tras la ambigüedad en modalidad de pago",
  );

  await sendText(sock, from, phone, "continuemos");

  const welcomeIndex = sentMessages.findIndex((entry) =>
    (entry.payload.text || "").includes("Bienvenid@ a almacén oportunidades Pitalito"),
  );
  assert(welcomeIndex >= 0, "No se detectó un reinicio de bienvenida tras la ambigüedad");

  return {
    phone,
    finalState: await readClientState(phone),
    previews: sentMessages.map((entry) => entry.payload.text || entry.payload.caption || "[image]"),
  };
}

async function runUnsupportedScenario() {
  const phone = `57300555${Date.now().toString().slice(-4)}`;
  const from = `${phone}@s.whatsapp.net`;
  const sentMessages = [];
  const sock = createSocket(sentMessages);

  await sendText(sock, from, phone, "hola");
  await sendUnsupported(sock, from, phone);

  const stateAfterInvalid = await readClientState(phone);
  assert(
    sentMessages[2]?.payload?.text ===
      "Lo siento, no puedo entender tu mensaje, pero pronto un asesor se estará contactando contigo.",
    "No se envió el mensaje automático por payload no soportado",
  );
  assert(
    stateAfterInvalid?.estado_conversacion === "restart_pending",
    "La conversación no quedó en restart_pending tras payload no soportado",
  );

  await sendText(sock, from, phone, "hola");
  assert(
    sentMessages[3]?.payload?.text?.includes("Bienvenid@ a almacén oportunidades Pitalito"),
    "El flujo no se reinició después de un payload no soportado",
  );

  return {
    phone,
    finalState: await readClientState(phone),
    previews: sentMessages.map((entry) => entry.payload.text || entry.payload.caption || "[image]"),
  };
}

async function run() {
  await ensureConversationSchema();

  const results = [];
  results.push(await runCategoryScenario());
  results.push(await runPaymentScenario());
  results.push(await runUnsupportedScenario());

  console.log(JSON.stringify(results, null, 2));
  await pool.end();
}

run().catch(async (error) => {
  console.error(error);
  await pool.end();
  process.exit(1);
});
