const MODULES = {
  dashboard: {
    key: "dashboard",
    href: "/admin",
    label: "Dashboard",
    icon: "DS",
    exact: true,
  },
  articulos: {
    key: "articulos",
    href: "/admin/articulos",
    label: "Articulos",
    icon: "AR",
  },
  intereses: {
    key: "intereses",
    href: "/admin/intereses",
    label: "Intereses",
    icon: "IN",
  },
};

const ROLE_MODULES = {
  admin: ["dashboard", "articulos", "intereses"],
  catalogo: ["dashboard", "articulos"],
  analista: ["dashboard", "intereses"],
};

function getKnownRoles() {
  return Object.keys(ROLE_MODULES);
}

function getModulesForRole(role = "admin") {
  const roleModules = ROLE_MODULES[role] || ROLE_MODULES.admin;
  return roleModules.map((moduleKey) => MODULES[moduleKey]).filter(Boolean);
}

function canAccessModule(role = "admin", moduleKey = "") {
  return getModulesForRole(role).some((moduleItem) => moduleItem.key === moduleKey);
}

module.exports = {
  MODULES,
  ROLE_MODULES,
  getKnownRoles,
  getModulesForRole,
  canAccessModule,
};
