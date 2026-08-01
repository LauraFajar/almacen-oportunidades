const { canAccessModule, getKnownRoles } = require("../config/admin-panel.config");

function decodeBasicAuthHeader(headerValue = "") {
  if (!headerValue.startsWith("Basic ")) {
    return null;
  }

  try {
    const encoded = headerValue.slice("Basic ".length);
    const decoded = Buffer.from(encoded, "base64").toString("utf8");
    const separatorIndex = decoded.indexOf(":");

    if (separatorIndex === -1) {
      return null;
    }

    return {
      username: decoded.slice(0, separatorIndex),
      password: decoded.slice(separatorIndex + 1),
    };
  } catch {
    return null;
  }
}

function getPanelAccounts() {
  const configuredAccounts = process.env.ADMIN_PANEL_ACCOUNTS_JSON;

  if (configuredAccounts) {
    try {
      const parsed = JSON.parse(configuredAccounts);

      if (Array.isArray(parsed) && parsed.length) {
        return parsed
          .filter((item) => item && item.username && item.password)
          .map((item) => ({
            username: String(item.username),
            password: String(item.password),
            role: getKnownRoles().includes(item.role) ? item.role : "admin",
          }));
      }
    } catch {
      // Fallback 
    }
  }

  return [
    {
      username: process.env.ADMIN_PANEL_USER || "admin",
      password: process.env.ADMIN_PANEL_PASSWORD || "admin123",
      role: getKnownRoles().includes(process.env.ADMIN_PANEL_ROLE)
        ? process.env.ADMIN_PANEL_ROLE
        : "admin",
    },
  ];
}

function findMatchingAccount(credentials) {
  if (!credentials) {
    return null;
  }

  return (
    getPanelAccounts().find(
      (account) =>
        account.username === credentials.username &&
        account.password === credentials.password,
    ) || null
  );
}

function requireAdminAccess(req, res, next) {
  const credentials = decodeBasicAuthHeader(req.headers.authorization || "");
  const matchedAccount = findMatchingAccount(credentials);

  if (matchedAccount) {
    req.adminUser = {
      username: matchedAccount.username,
      role: matchedAccount.role,
    };

    next();
    return;
  }

  res.set("WWW-Authenticate", 'Basic realm="Admin Panel"');
  res.status(401).send("Acceso restringido al panel administrativo.");
}

function requireModuleAccess(moduleKey) {
  return function moduleAccessMiddleware(req, res, next) {
    const userRole = req.adminUser?.role || "admin";

    if (canAccessModule(userRole, moduleKey)) {
      next();
      return;
    }

    res.status(403).send("No tienes permisos para acceder a este modulo.");
  };
}

module.exports = {
  requireAdminAccess,
  requireModuleAccess,
};
