const { handleMessage } = require("./bot.Controller");

const processMessage = async (sock, msg) => {
  const from = msg.key.remoteJid;
  const number = from.split("@")[0];

  const messageType = Object.keys(msg.message)[0];

  if (messageType === "conversation" || messageType === "extendedTextMessage") {
    const text =
      msg.message.conversation || msg.message.extendedTextMessage?.text;

    await handleMessage(sock, from, number, text);
  }
};

module.exports = {
  processMessage,
};
