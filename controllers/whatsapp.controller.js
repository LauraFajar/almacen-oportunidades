const path = require("path");

const {
  getConnectionState,
  getSocket,
  sendMessageSafely,
} = require("../services/whatsapp.service");
const { recordSecurityEvent, extractClientIp } = require("../services/audit.service");
const { createDebugReporter } = require("../services/debug.service");

const reportDebug = createDebugReporter({
  debugEnvPaths: [path.resolve(".dbg", "whatsapp-send-failure.env")],
  defaultSessionId: "whatsapp-send-failure",
  defaultRunId: "pre-fix",
});

const sendMessage = async (req, res) => {
  const ipAddress = extractClientIp(req);
  const userAgent = req.headers["user-agent"] || "";
  const actorId = String(
    req.apiUser?.sub || req.apiUser?.username || req.apiUser?.userId || "unknown",
  );

  try {
    const { number, message } = req.body;

    if (!number || !message) {
      await recordSecurityEvent({
        channel: "api",
        action: "whatsapp_send",
        outcome: "validation_error",
        actorType: "api-client",
        actorId,
        ipAddress,
        userAgent,
        requestPath: req.originalUrl,
        metadata: {
          reason: "missing_number_or_message",
        },
      });

      return res.status(400).json({
        success: false,
        error: "number y message son obligatorios",
      });
    }

    if (!/^\d{8,15}$/.test(String(number).trim())) {
      await recordSecurityEvent({
        channel: "api",
        action: "whatsapp_send",
        outcome: "validation_error",
        actorType: "api-client",
        actorId,
        ipAddress,
        userAgent,
        requestPath: req.originalUrl,
        metadata: {
          reason: "invalid_number_format",
        },
      });

      return res.status(400).json({
        success: false,
        error: "number debe contener entre 8 y 15 dígitos",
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
      await recordSecurityEvent({
        channel: "api",
        action: "whatsapp_send",
        outcome: "whatsapp_unavailable",
        actorType: "api-client",
        actorId,
        ipAddress,
        userAgent,
        requestPath: req.originalUrl,
        metadata: {
          connectionState,
        },
      });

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

    await recordSecurityEvent({
      channel: "api",
      action: "whatsapp_send",
      outcome: "success",
      actorType: "api-client",
      actorId,
      ipAddress,
      userAgent,
      requestPath: req.originalUrl,
      metadata: {
        jid,
      },
    });

    res.json({
      success: true,
    });
  } catch (error) {
    await reportDebug("D", "controllers/whatsapp.controller.js:sendMessage", "Envío REST falló", {
      errorMessage: error.message,
      connectionState: getConnectionState(),
    });
    await recordSecurityEvent({
      channel: "api",
      action: "whatsapp_send",
      outcome: "error",
      actorType: "api-client",
      actorId,
      ipAddress,
      userAgent,
      requestPath: req.originalUrl,
      metadata: {
        errorMessage: error.message,
      },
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
