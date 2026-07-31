const fs = require("fs");

const { ensureConversationSchema } = require("../services/schema.service");
const { pool, query } = require("../services/database.service");

function clearBotControllerCache() {
  const controllerPath = require.resolve("../controllers/bot.Controller");
  delete require.cache[controllerPath];
}

function loadHandleMessage() {
  clearBotControllerCache();
  return require("../controllers/bot.Controller").handleMessage;
}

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
  };
}

function expect(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

async function sendPayload(phone, sentMessages, payload) {
  const handleMessage = loadHandleMessage();
  const sock = createMockSocket(sentMessages);
  const from = `${phone}@s.whatsapp.net`;

  await handleMessage(sock, from, phone, payload);
}

async function sendText(phone, sentMessages, text) {
  await sendPayload(phone, sentMessages, {
    type: "text",
    text,
    messageId: `text-${text}-${Date.now()}`,
  });
}

async function sendImage(phone, sentMessages, label) {
  await sendPayload(phone, sentMessages, {
    type: "image",
    text: "",
    mimeType: "image/jpeg",
    mediaBuffer: Buffer.from(`fake-${label}`),
    messageId: `image-${label}-${Date.now()}`,
  });
}

async function getConversationRow(phone) {
  const rows = await query(
    `
      SELECT
        telefono,
        flujo_conversacion,
        estado_conversacion,
        correo
      FROM clientes
      WHERE telefono = ?
      LIMIT 1
    `,
    [phone],
  );

  return rows[0] || null;
}

async function run() {
  await ensureConversationSchema();

  const phone = `57300888${Date.now().toString().slice(-4)}`;
  const sentMessages = [];

  await sendText(phone, sentMessages, "hola");

  expect(
    sentMessages[0]?.payload?.text?.includes("Bienvenid@ a almacén oportunidades Pitalito"),
    "El primer mensaje no corresponde al flujo nuevo de bienvenida",
  );
  expect(
    sentMessages[1]?.payload?.text?.includes("Las opciones disponibles son:"),
    "No se enviaron las categorías del flujo nuevo",
  );

  let conversationRow = await getConversationRow(phone);
  expect(conversationRow, "No se persistió el cliente tras la bienvenida");
  expect(
    conversationRow.flujo_conversacion === "v2",
    "No se persistió flujo_conversacion = v2",
  );
  expect(
    conversationRow.estado_conversacion === "awaiting_category",
    "El estado persistido tras la bienvenida no es awaiting_category",
  );

  await sendText(phone, sentMessages, "2");
  conversationRow = await getConversationRow(phone);
  expect(
    conversationRow.estado_conversacion === "awaiting_product",
    "El estado persistido tras elegir categoría no es awaiting_product",
  );

  await sendText(phone, sentMessages, "1");
  conversationRow = await getConversationRow(phone);
  expect(
    conversationRow.estado_conversacion === "awaiting_payment_mode",
    "El estado persistido tras elegir producto no es awaiting_payment_mode",
  );

  await sendText(phone, sentMessages, "2");
  conversationRow = await getConversationRow(phone);
  expect(
    conversationRow.estado_conversacion === "awaiting_financing_option",
    "El estado persistido tras elegir financiado no es awaiting_financing_option",
  );

  await sendText(phone, sentMessages, "1");
  conversationRow = await getConversationRow(phone);
  expect(
    conversationRow.estado_conversacion === "awaiting_document_front",
    "El estado persistido tras elegir convenio no es awaiting_document_front",
  );

  await sendImage(phone, sentMessages, "front");
  conversationRow = await getConversationRow(phone);
  expect(
    conversationRow.estado_conversacion === "awaiting_document_back",
    "El estado persistido tras guardar frente no es awaiting_document_back",
  );

  await sendImage(phone, sentMessages, "back");
  conversationRow = await getConversationRow(phone);
  expect(
    conversationRow.estado_conversacion === "awaiting_email",
    "El estado persistido tras guardar reverso no es awaiting_email",
  );

  await sendText(phone, sentMessages, "cliente.persistencia@example.com");
  conversationRow = await getConversationRow(phone);
  expect(
    conversationRow.estado_conversacion === "completed",
    "El estado persistido al finalizar no es completed",
  );
  expect(
    conversationRow.correo === "cliente.persistencia@example.com",
    "No se persistió el correo final de la conversación",
  );

  await sendText(phone, sentMessages, "hola");
  await sendText(phone, sentMessages, "menu");
  await sendText(phone, sentMessages, "inicio");

  const welcomeMessages = sentMessages.filter((entry) =>
    entry.payload?.text?.includes("Bienvenid@ a almacén oportunidades Pitalito"),
  );

  expect(
    welcomeMessages.length >= 4,
    "Las interacciones repetidas no mantuvieron el flujo nuevo de bienvenida",
  );

  const oldFlowMessages = sentMessages.filter((entry) =>
    entry.payload?.text?.includes("Almacén Oportunidades") ||
    entry.payload?.text?.includes("COMPRAR "),
  );

  expect(
    oldFlowMessages.length === 0,
    "Se detectaron mensajes del flujo anterior durante la verificación",
  );

  const saleRows = await query(
    `
      SELECT v.modalidad_pago, v.convenio
      FROM ventas v
      INNER JOIN clientes c ON c.id_cliente = v.id_cliente
      WHERE c.telefono = ?
      ORDER BY v.id_venta DESC
      LIMIT 1
    `,
    [phone],
  );

  console.log(
    JSON.stringify(
      {
        phone,
        welcomeMessages: welcomeMessages.length,
        conversationRow,
        saleRow: saleRows[0] || null,
        sentMessagesPreview: sentMessages.map((entry) => ({
          to: entry.to,
          kind: entry.payload.image ? "image" : "text",
          preview: entry.payload.text || entry.payload.caption || "[image]",
        })),
      },
      null,
      2,
    ),
  );

  await pool.end();
  process.exit(0);
}

run().catch(async (error) => {
  console.error(error);
  await pool.end();
  process.exit(1);
});
