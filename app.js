const express = require("express");

const whatsappRoutes = require("./routes/whatsapp.routes");

const { startWhatsApp } = require("./services/whatsapp.service");

const { processMessage } = require("./controllers/message.controller");

const app = express();

app.use(express.json());

app.use("/api/whatsapp", whatsappRoutes);

startWhatsApp(processMessage);

app.listen(3001, () => {
  console.log("🚀 API corriendo en puerto 3001");
});
