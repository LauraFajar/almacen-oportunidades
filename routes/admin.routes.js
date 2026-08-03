const express = require("express");
const rateLimit = require("express-rate-limit");
const {
  requireAdminAccess,
  requireAdminCsrfProtection,
  requireModuleAccess,
} = require("../middlewares/admin-auth.middleware");
const { getSecurityConfig } = require("../services/env.service");

const {
  renderDashboard,
  renderArticulosPage,
  createArticuloAction,
  updateArticuloAction,
  deleteArticuloAction,
  renderInteresesPage,
  getInteresesData,
} = require("../controllers/admin.controller");

const router = express.Router();
const securityConfig = getSecurityConfig();
const adminWriteLimiter = rateLimit({
  windowMs: securityConfig.adminWriteRateLimitWindowMs,
  max: securityConfig.adminWriteRateLimitMax,
  standardHeaders: true,
  legacyHeaders: false,
});

router.use(requireAdminAccess);

router.get("/", requireModuleAccess("dashboard"), renderDashboard);
router.get("/articulos", requireModuleAccess("articulos"), renderArticulosPage);
router.post(
  "/articulos/new",
  adminWriteLimiter,
  requireAdminCsrfProtection,
  requireModuleAccess("articulos"),
  createArticuloAction,
);
router.post(
  "/articulos/:id/update",
  adminWriteLimiter,
  requireAdminCsrfProtection,
  requireModuleAccess("articulos"),
  updateArticuloAction,
);
router.post(
  "/articulos/:id/delete",
  adminWriteLimiter,
  requireAdminCsrfProtection,
  requireModuleAccess("articulos"),
  deleteArticuloAction,
);
router.get("/intereses", requireModuleAccess("intereses"), renderInteresesPage);
router.get("/intereses/data", requireModuleAccess("intereses"), getInteresesData);

module.exports = router;
