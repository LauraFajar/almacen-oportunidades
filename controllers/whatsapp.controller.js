const { getSocket } = require("../services/whatsapp.service");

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

    if (!sock) {
      return res.status(500).json({
        success: false,
        error: "WhatsApp no conectado",
      });
    }

    const jid = `${number}@s.whatsapp.net`;

    await sock.sendMessage(jid, {
      text: message,
    });

    res.json({
      success: true,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
};

module.exports = {
  sendMessage,
};
