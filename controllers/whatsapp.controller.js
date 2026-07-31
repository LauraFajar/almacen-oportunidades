const fs = require("fs");
const path = require("path");

const {
  getConnectionState,
  getSocket,
  sendMessageSafely,
} = require("../services/whatsapp.service");

const debugEnvPath = path.resolve(".dbg", "whatsapp-send-failure.env");

function readDebugEnv() {
  try {
    const raw = fs.readFileSync(debugEnvPath, "utf8");
    const env = {};

    for (const line of raw.split(/\r?\n/)) {
      if (!line || !line.includes("=")) {
        continue;
      }

      const [key, ...rest] = line.split("=");
      env[key] = rest.join("=");
    }

    return env;
  } catch {
    return {};
  }
}

async function reportDebug(hypothesisId, location, msg, data = {}) {
  const debugEnv = readDebugEnv();

  if (!debugEnv.DEBUG_SERVER_URL) {
    return;
  }

  try {
    await fetch(debugEnv.DEBUG_SERVER_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId: debugEnv.DEBUG_SESSION_ID || "whatsapp-send-failure",
        runId: process.env.DEBUG_RUN_ID || "pre-fix",
        hypothesisId,
        location,
        msg: `[DEBUG] ${msg}`,
        data,
        ts: Date.now(),
      }),
    });
  } catch {}
}

const sendMessage = async (req, res) => {
  try {
    const { number, message } = req.body;

    if (!number || !message) {
      return res.status(400).json({
        success: false,
        error: "number y message son obligatorios",
      });
    }

    const sock = getSocket();
    const connectionState = getConnectionState();

    await reportDebug("A", "controllers/whatsapp.controller.js:sendMessage", "Intento de envío REST", {
      number,
      jid: number ? `${number}@s.whatsapp.net` : null,
      messageLength: message ? message.length : 0,
      hasSocket: Boolean(sock),
      connectionState,
    });

    if (!sock) {
      return res.status(500).json({
        success: false,
        error: "WhatsApp no conectado",
      });
    }

    const jid = `${number}@s.whatsapp.net`;

    await sendMessageSafely(
      jid,
      {
        text: message,
      },
      { socket: sock },
    );

    await reportDebug("B", "controllers/whatsapp.controller.js:sendMessage", "Envío REST completado", {
      jid,
      connectionState: getConnectionState(),
    });

    res.json({
      success: true,
    });
  } catch (error) {
    await reportDebug("D", "controllers/whatsapp.controller.js:sendMessage", "Envío REST falló", {
      errorMessage: error.message,
      connectionState: getConnectionState(),
    });
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
};

module.exports = {
  sendMessage,
};
