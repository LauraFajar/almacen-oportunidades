const { processMessage } = require("../controllers/message.controller");
const { pool, query, testConnection } = require("../services/database.service");

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

async function verifyClient(phone, expectedState) {
  const rows = await query(
    `
      SELECT
        id_cliente,
        telefono,
        flujo_conversacion,
        estado_conversacion,
        ultima_interaccion_whatsapp
      FROM clientes
      WHERE telefono = ?
      ORDER BY id_cliente DESC
      LIMIT 1
    `,
    [phone],
  );

  const client = rows[0];
  assert(client, `No se encontro el cliente ${phone} en la base de datos.`);
  assert(client.telefono === phone, `Se persistio un telefono incorrecto para ${phone}.`);
  assert(client.flujo_conversacion === "v2", `No se guardo el flujo esperado para ${phone}.`);
  assert(client.estado_conversacion === expectedState, `No se guardo el estado esperado para ${phone}.`);
  assert(client.ultima_interaccion_whatsapp, `No se actualizo ultima_interaccion_whatsapp para ${phone}.`);
}

async function main() {
  await testConnection();

  const sentMessages = [];
  const sock = {
    async sendMessage(to, payload) {
      sentMessages.push({ to, payload });
      return { key: { id: `mock-${sentMessages.length}` } };
    },
    updateMediaMessage() {},
  };

  const suffix = `${Date.now()}`.slice(-6);
  const pnPhone = `573111${suffix}`;
  const lidPhone = `573112${suffix}`;

  await processMessage(sock, {
    key: {
      remoteJid: `${pnPhone}@s.whatsapp.net`,
      fromMe: false,
      id: "e2e-pn-1",
    },
    message: {
      conversation: "hola",
    },
  });

  await processMessage(sock, {
    key: {
      remoteJid: "181479682392128@lid",
      remoteJidAlt: `${lidPhone}@s.whatsapp.net`,
      fromMe: false,
      id: "e2e-lid-1",
    },
    message: {
      conversation: "hola",
    },
  });

  assert(sentMessages.length >= 4, "El bot no respondio en ambas pruebas de persistencia.");
  await verifyClient(pnPhone, "awaiting_category");
  await verifyClient(lidPhone, "awaiting_category");

  console.log("CLIENT_PERSISTENCE_E2E_OK");
}

main()
  .catch((error) => {
    console.error("CLIENT_PERSISTENCE_E2E_ERROR", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
    setImmediate(() => process.exit(process.exitCode || 0));
  });
