const fs = require("fs");
const path = require("path");

const {
  downloadMediaMessage,
} = require("@whiskeysockets/baileys");
const Pino = require("pino");

const { handleMessage } = require("./bot.Controller");

const debugEnvPaths = [
  path.resolve(".dbg", "whatsapp-flow-regression.env"),
  path.resolve(".dbg", "whatsapp-send-failure.env"),
];
const runtimeInstanceId =
  process.env.WA_RUNTIME_INSTANCE_ID ||
  `pid-${process.pid}-boot-${Date.now()}`;

function readDebugEnv() {
  try {
    for (const debugEnvPath of debugEnvPaths) {
      if (!fs.existsSync(debugEnvPath)) {
        continue;
      }

      const raw = fs.readFileSync(debugEnvPath, "utf8");
      const env = {};

      for (const line of raw.split(/\r?\n/)) {
        if (!line || !line.includes("=")) {
          continue;
        }

        const [key, ...rest] = line.split("=");
        env[key] = rest.join("=");
      }

      if (env.DEBUG_SERVER_URL) {
        return env;
      }
    }
  } catch {
  }

  return {};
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
        runId: process.env.DEBUG_RUN_ID || "flow-update",
        hypothesisId,
        location,
        msg: `[DEBUG] ${msg}`,
        data,
        ts: Date.now(),
      }),
    });
  } catch {}
}

async function extractPayload(sock, msg) {
  const messageType = Object.keys(msg.message)[0];

  if (messageType === "conversation" || messageType === "extendedTextMessage") {
    return {
      type: "text",
      text:
        msg.message.conversation || msg.message.extendedTextMessage?.text || "",
      messageId: msg.key.id,
    };
  }

  if (messageType === "imageMessage") {
    const mediaBuffer = await downloadMediaMessage(
      msg,
      "buffer",
      {},
      {
        logger: Pino({ level: "silent" }),
        reuploadRequest: sock.updateMediaMessage,
      },
    );

    return {
      type: "image",
      text: msg.message.imageMessage?.caption || "",
      mediaBuffer,
      mimeType: msg.message.imageMessage?.mimetype || "",
      messageId: msg.key.id,
    };
  }

  return {
    type: "unsupported",
    text: "",
    messageId: msg.key.id,
  };
}

const processMessage = async (sock, msg) => {
  const from = msg.key.remoteJid;
  const number = from.split("@")[0];

  const payload = await extractPayload(sock, msg);

  await reportDebug(
    "FLOW",
    "controllers/message.controller.js:processMessage",
    "Mensaje entrante procesado",
    {
      from,
      number,
      payloadType: payload.type,
      messageId: payload.messageId,
      fromMe: Boolean(msg.key.fromMe),
      pid: process.pid,
      runtimeInstanceId,
    },
  );

  await handleMessage(sock, from, number, payload);
};

module.exports = {
  processMessage,
};
