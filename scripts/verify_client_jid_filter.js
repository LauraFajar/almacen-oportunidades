const { processMessage } = require("../controllers/message.controller");
const { normalizeClientPhone } = require("../services/sale.service");
const { pool, query } = require("../services/database.service");

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

async function main() {
  const suffix = `${Date.now()}`.slice(-6);
  const verificationPhone = `573001${suffix}`;
  const verificationPhoneLid = `573002${suffix}`;
  assert(normalizeClientPhone(verificationPhone) === verificationPhone, "No se normalizo el numero valido.");

  let invalidPhoneRejected = false;
  try {
    normalizeClientPhone("status");
  } catch {
    invalidPhoneRejected = true;
  }
  assert(invalidPhoneRejected, "Se acepto un telefono invalido.");

  const sentMessages = [];
  const sock = {
    async sendMessage(to, payload) {
      sentMessages.push({ to, payload });
      return { key: { id: `mock-${sentMessages.length}` } };
    },
    updateMediaMessage() {},
  };

  await processMessage(sock, {
    key: {
      remoteJid: "status@broadcast",
      fromMe: false,
      id: "msg-status",
    },
    message: {
      conversation: "hola",
    },
  });

  await processMessage(sock, {
    key: {
      remoteJid: "120363419715349365@g.us",
      fromMe: false,
      id: "msg-group",
    },
    message: {
      conversation: "hola",
    },
  });

  await processMessage(sock, {
    key: {
      remoteJid: `${verificationPhone}@s.whatsapp.net`,
      fromMe: false,
      id: "msg-user",
    },
    message: {
      conversation: "hola",
    },
  });

  await processMessage(sock, {
    key: {
      remoteJid: "181479682392128@lid",
      remoteJidAlt: `${verificationPhoneLid}@s.whatsapp.net`,
      fromMe: false,
      id: "msg-user-lid",
    },
    message: {
      conversation: "hola de nuevo",
    },
  });

  assert(sentMessages.length >= 4, "El cliente real no disparo el flujo conversacional.");
  assert(
    sentMessages[0]?.payload?.text?.includes("Bienvenid@ a almacén oportunidades Pitalito"),
    "No se envio la bienvenida al cliente real.",
  );

  const rows = await query(
    "SELECT telefono FROM clientes WHERE telefono = ? ORDER BY id_cliente DESC LIMIT 1",
    [verificationPhone],
  );
  assert(rows[0]?.telefono === verificationPhone, "No se persistio correctamente el cliente real.");

  const lidRows = await query(
    "SELECT telefono FROM clientes WHERE telefono = ? ORDER BY id_cliente DESC LIMIT 1",
    [verificationPhoneLid],
  );
  assert(lidRows[0]?.telefono === verificationPhoneLid, "No se persistio correctamente el cliente real cuando llego como LID.");

  console.log("CLIENT_JID_FILTER_OK");
}

main()
  .catch((error) => {
    console.error("CLIENT_JID_FILTER_ERROR", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
    setImmediate(() => process.exit(process.exitCode || 0));
  });
