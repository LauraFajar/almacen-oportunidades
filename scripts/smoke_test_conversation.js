const fs = require("fs");
const path = require("path");

const { handleMessage } = require("../controllers/bot.Controller");
const { ensureConversationSchema } = require("../services/schema.service");
const { pool, query } = require("../services/database.service");

async function run() {
  await ensureConversationSchema();

  const flowMode = process.env.FLOW_MODE === "contado" ? "contado" : "financiado";
  const phone = `57300999${Date.now().toString().slice(-4)}`;
  const from = `${phone}@s.whatsapp.net`;
  const sentMessages = [];

  const sock = {
    async sendMessage(to, payload) {
      sentMessages.push({ to, payload });
      return {
        key: {
          id: `mock-${sentMessages.length}`,
        },
      };
    },
  };

  async function sendText(text) {
    await handleMessage(sock, from, phone, {
      type: "text",
      text,
      messageId: `text-${Date.now()}`,
    });
  }

  async function sendImage(label) {
    await handleMessage(sock, from, phone, {
      type: "image",
      text: "",
      mimeType: "image/jpeg",
      mediaBuffer: Buffer.from(`fake-${label}`),
      messageId: `image-${label}-${Date.now()}`,
    });
  }

  await sendText("hola");
  await sendText("2");
  await sendText("1");
  await sendText(flowMode === "contado" ? "1" : "2");

  if (flowMode === "financiado") {
    await sendText("1");
  }

  await sendImage("frente");
  await sendImage("reverso");
  await sendText("cliente.prueba@example.com");

  const clientRows = await query(
    `
      SELECT
        id_cliente,
        telefono,
        correo,
        flujo_conversacion,
        estado_conversacion
      FROM clientes
      WHERE telefono = ?
      ORDER BY id_cliente DESC
      LIMIT 1
    `,
    [phone],
  );
  const saleRows = await query(
    `
      SELECT v.id_venta, v.total, v.modalidad_pago, v.convenio
      FROM ventas v
      INNER JOIN clientes c ON c.id_cliente = v.id_cliente
      WHERE c.telefono = ?
      ORDER BY v.id_venta DESC
      LIMIT 1
    `,
    [phone],
  );
  const documentRows = await query(
    `
      SELECT dc.lado_documento, dc.ruta_archivo
      FROM documentos_clientes dc
      INNER JOIN clientes c ON c.id_cliente = dc.id_cliente
      WHERE c.telefono = ?
      ORDER BY dc.id_documento ASC
    `,
    [phone],
  );

  const summary = {
    phone,
    flowMode,
    sentMessages: sentMessages.map((entry) => ({
      to: entry.to,
      kind: entry.payload.image ? "image" : "text",
      preview: entry.payload.text || entry.payload.caption || "[image]",
    })),
    clientRows,
    saleRows,
    documentRows,
    savedFiles: documentRows.map((row) =>
      fs.existsSync(path.resolve(row.ruta_archivo)),
    ),
  };

  console.log(JSON.stringify(summary, null, 2));
  await pool.end();
}

run().catch(async (error) => {
  console.error(error);
  await pool.end();
  process.exit(1);
});
