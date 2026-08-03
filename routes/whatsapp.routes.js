const express = require("express");
const rateLimit = require("express-rate-limit");

const { sendMessage } = require("../controllers/whatsapp.controller");
const { requireJwtPermission } = require("../middlewares/api-auth.middleware");
const { getSecurityConfig } = require("../services/env.service");

const router = express.Router();
const securityConfig = getSecurityConfig();
const whatsappSendLimiter = rateLimit({
  windowMs: securityConfig.whatsappSendRateLimitWindowMs,
  max: securityConfig.whatsappSendRateLimitMax,
  standardHeaders: true,
  legacyHeaders: false,
});

router.post(
  "/send",
  whatsappSendLimiter,
  requireJwtPermission("whatsapp:send"),
  sendMessage,
);

module.exports = router;
