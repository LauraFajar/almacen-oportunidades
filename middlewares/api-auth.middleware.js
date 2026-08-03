const { recordSecurityEvent, extractClientIp } = require("../services/audit.service");
const { extractBearerToken, hasPermission, verifyAccessToken } = require("../services/jwt.service");

function getActorId(payload = {}) {
  return String(payload.sub || payload.username || payload.userId || payload.email || "");
}

function requireJwtPermission(requiredPermission) {
  return async function jwtPermissionMiddleware(req, res, next) {
    const ipAddress = extractClientIp(req);
    const userAgent = req.headers["user-agent"] || "";
    const token = extractBearerToken(req.headers.authorization || "");

    if (!token) {
      await recordSecurityEvent({
        channel: "api",
        action: requiredPermission,
        outcome: "missing_token",
        actorType: "api-client",
        ipAddress,
        userAgent,
        requestPath: req.originalUrl,
        metadata: {
          method: req.method,
        },
      });

      return res.status(401).json({
        success: false,
        error: "Token Bearer requerido",
      });
    }

    try {
      const payload = verifyAccessToken(token);

      if (!hasPermission(payload, requiredPermission)) {
        await recordSecurityEvent({
          channel: "api",
          action: requiredPermission,
          outcome: "forbidden",
          actorType: "api-client",
          actorId: getActorId(payload),
          ipAddress,
          userAgent,
          requestPath: req.originalUrl,
          metadata: {
            method: req.method,
          },
        });

        return res.status(403).json({
          success: false,
          error: "El token no tiene permisos suficientes",
        });
      }

      req.apiUser = payload;

      await recordSecurityEvent({
        channel: "api",
        action: requiredPermission,
        outcome: "authorized",
        actorType: "api-client",
        actorId: getActorId(payload),
        ipAddress,
        userAgent,
        requestPath: req.originalUrl,
        metadata: {
          method: req.method,
        },
      });

      next();
    } catch (error) {
      await recordSecurityEvent({
        channel: "api",
        action: requiredPermission,
        outcome: "invalid_token",
        actorType: "api-client",
        ipAddress,
        userAgent,
        requestPath: req.originalUrl,
        metadata: {
          method: req.method,
          errorMessage: error.message,
        },
      });

      return res.status(401).json({
        success: false,
        error: "Token JWT inválido",
      });
    }
  };
}

module.exports = {
  requireJwtPermission,
};
