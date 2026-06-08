const express = require("express");

const { sendMessage } = require("../controllers/whatsapp.controller");

const router = express.Router();

router.post("/send", sendMessage);

module.exports = router;
