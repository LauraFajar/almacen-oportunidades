const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestWaWebVersion,
} = require("@whiskeysockets/baileys");

const fs = require("fs");
const path = require("path");
const qrcode = require("qrcode-terminal");
const Pino = require("pino");

let sock = null;
const debugEnvPaths = [
  path.resolve(".dbg", "whatsapp-flow-regression.env"),
  path.resolve(".dbg", "whatsapp-send-failure.env"),
  path.resolve(".dbg", "whatsapp-qr-terminal.env"),
];
const authPath = path.resolve("./auth");
const credsPath = path.resolve("./auth", "creds.json");
const debugRunId = process.env.DEBUG_RUN_ID || "pre-fix";
const runtimeInstanceId =
  process.env.WA_RUNTIME_INSTANCE_ID ||
  `pid-${process.pid}-boot-${Date.now()}`;
let connectionState = "idle";
let reconnectTimeout = null;
let socketSequence = 0;

function wait(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function parseVersionOverride(rawValue) {
  if (!rawValue) {
    return null;
  }

  const parts = rawValue
    .split(",")
    .map((part) => Number(part.trim()))
    .filter((part) => Number.isInteger(part));

  return parts.length === 3 ? parts : null;
}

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
  const url = debugEnv.DEBUG_SERVER_URL;
  const sessionId = debugEnv.DEBUG_SESSION_ID || "whatsapp-qr-terminal";

  if (!url) {
    return;
  }

  try {
    await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId,
        runId: debugRunId,
        hypothesisId,
        location,
        msg: `[DEBUG] ${msg}`,
        data,
        ts: Date.now(),
      }),
    });
  } catch {}
}

async function resolveWaVersion() {
  const envVersion = parseVersionOverride(process.env.WA_BAILEYS_VERSION);

  if (envVersion) {
    return {
      version: envVersion,
      source: "env",
    };
  }

  try {
    const { version } = await fetchLatestWaWebVersion();

    if (Array.isArray(version) && version.length === 3) {
      return {
        version,
        source: "latest-wa-web",
      };
    }
  } catch {}

  return {
    version: [2, 3000, 1037641644],
    source: "fallback",
  };
}

async function waitForOpenConnection(timeoutMs = 15000) {
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeoutMs) {
    if (sock && connectionState === "open") {
      return sock;
    }

    await wait(250);
  }

  return null;
}

function hasSendMessage(candidate) {
  return Boolean(candidate && typeof candidate.sendMessage === "function");
}

function isTransientConnectionError(error) {
  const statusCode = error?.output?.statusCode || error?.data?.statusCode;
  const message = `${error?.message || ""}`.toLowerCase();

  return (
    statusCode === 428 ||
    statusCode === DisconnectReason.connectionClosed ||
    message.includes("connection closed")
  );
}

async function startWhatsApp(processMessage) {
  const socketTag = `socket-${++socketSequence}`;

  await reportDebug("A", "services/whatsapp.service.js:startWhatsApp", "Inicio de startWhatsApp", {
    authExists: fs.existsSync(authPath),
    credsExists: fs.existsSync(credsPath),
    pid: process.pid,
    runtimeInstanceId,
    socketTag,
  });

  if (fs.existsSync(authPath) && !fs.existsSync(credsPath)) {
    fs.rmSync(authPath, { recursive: true, force: true });

    await reportDebug("C", "services/whatsapp.service.js:auth-normalized", "Se eliminó auth parcial sin creds.json", {
      authExists: fs.existsSync(authPath),
      credsExists: fs.existsSync(credsPath),
    });
  }

  const { state, saveCreds } = await useMultiFileAuthState("./auth");
  const { version, source } = await resolveWaVersion();

  sock = makeWASocket({
    auth: state,
    logger: Pino({ level: "silent" }),
    version,
    connectTimeoutMs: 60000,
    defaultQueryTimeoutMs: 60000,
  });

  await reportDebug("D", "services/whatsapp.service.js:makeWASocket", "Socket creado", {
    hasAuthState: Boolean(state),
    version,
    versionSource: source,
    pid: process.pid,
    runtimeInstanceId,
    socketTag,
  });

  sock.ev.on("creds.update", saveCreds);

  sock.ev.on("connection.update", async (update) => {
    const { connection, qr, lastDisconnect } = update;
    const statusCode = lastDisconnect?.error?.output?.statusCode || null;
    const errorMessage =
      lastDisconnect?.error?.message ||
      lastDisconnect?.error?.data ||
      null;

    await reportDebug("B", "services/whatsapp.service.js:connection.update", "Evento connection.update", {
      connection: connection || null,
      hasQr: Boolean(qr),
      qrLength: qr ? qr.length : 0,
      statusCode,
      errorMessage,
      pid: process.pid,
      runtimeInstanceId,
      socketTag,
    });

    if (connection) {
      connectionState = connection;
    }

    if (qr) {
      qrcode.generate(qr, { small: true });
    }

    if (connection === "open") {
      if (reconnectTimeout) {
        clearTimeout(reconnectTimeout);
        reconnectTimeout = null;
      }

      console.log("✅ WhatsApp conectado");
    }

    if (connection === "close") {
      connectionState = "close";
      const shouldReconnect =
        lastDisconnect?.error?.output?.statusCode !==
        DisconnectReason.loggedOut;

      if (shouldReconnect) {
        await reportDebug("C", "services/whatsapp.service.js:reconnect", "Programando reconexión", {
          statusCode,
          errorMessage,
        });
        if (reconnectTimeout) {
          clearTimeout(reconnectTimeout);
        }

        reconnectTimeout = setTimeout(() => {
          startWhatsApp(processMessage);
        }, 1000);
      }
    }
  });

  // AQUÍ sí existe sock
  sock.ev.on("messages.upsert", async ({ messages, type }) => {
    if (type !== "notify") return;

    const msg = messages[0];

    if (!msg.message || msg.key.fromMe) {
      return;
    }

    await reportDebug("A", "services/whatsapp.service.js:messages.upsert", "Mensaje entrante recibido por socket", {
      pid: process.pid,
      runtimeInstanceId,
      socketTag,
      type,
      remoteJid: msg.key.remoteJid,
      messageId: msg.key.id,
      messageKeys: Object.keys(msg.message || {}),
    });

    try {
      await processMessage(sock, msg);
    } catch (error) {
      await reportDebug(
        "E",
        "services/whatsapp.service.js:messages.upsert",
        "Error procesando mensaje entrante",
        {
          errorMessage: error.message,
          statusCode: error?.output?.statusCode || null,
          connectionState,
          pid: process.pid,
          runtimeInstanceId,
          socketTag,
          remoteJid: msg.key.remoteJid,
          messageId: msg.key.id,
        },
      );

      console.error("❌ Error procesando mensaje de WhatsApp:", error.message);
    }
  });
}

function getSocket() {
  return sock;
}

function getConnectionState() {
  return connectionState;
}

async function sendMessageSafely(jid, content, options = {}) {
  const timeoutMs = options.timeoutMs || 15000;
  const preferredSocket = options.socket;
  let activeSocket = null;

  if (hasSendMessage(preferredSocket)) {
    activeSocket = preferredSocket;
  } else if (hasSendMessage(sock) && connectionState === "open") {
    activeSocket = sock;
  } else {
    activeSocket = await waitForOpenConnection(timeoutMs);
  }

  if (!activeSocket) {
    throw new Error("WhatsApp no está listo para enviar mensajes");
  }

  try {
    return await activeSocket.sendMessage(jid, content);
  } catch (error) {
    if (!isTransientConnectionError(error)) {
      throw error;
    }

    await reportDebug(
      "F",
      "services/whatsapp.service.js:sendMessageSafely",
      "Reintentando envio por reconexion de WhatsApp",
      {
        jid,
        errorMessage: error.message,
        statusCode: error?.output?.statusCode || null,
        pid: process.pid,
        runtimeInstanceId,
      },
    );

    if (preferredSocket === activeSocket && hasSendMessage(sock) && connectionState === "open") {
      activeSocket = sock;
    } else {
      activeSocket = await waitForOpenConnection(timeoutMs);
    }

    if (!activeSocket) {
      throw new Error("WhatsApp se está reconectando. Intenta nuevamente en unos segundos.");
    }

    return activeSocket.sendMessage(jid, content);
  }
}

module.exports = {
  startWhatsApp,
  getSocket,
  getConnectionState,
  sendMessageSafely,
};
