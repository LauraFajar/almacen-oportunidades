const express = require("express");
const {
  requireAdminAccess,
  requireModuleAccess,
} = require("../middlewares/admin-auth.middleware");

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

router.use(requireAdminAccess);

router.get("/", requireModuleAccess("dashboard"), renderDashboard);
router.get("/articulos", requireModuleAccess("articulos"), renderArticulosPage);
router.post("/articulos/new", requireModuleAccess("articulos"), createArticuloAction);
router.post("/articulos/:id/update", requireModuleAccess("articulos"), updateArticuloAction);
router.post("/articulos/:id/delete", requireModuleAccess("articulos"), deleteArticuloAction);
router.get("/intereses", requireModuleAccess("intereses"), renderInteresesPage);
router.get("/intereses/data", requireModuleAccess("intereses"), getInteresesData);

module.exports = router;
