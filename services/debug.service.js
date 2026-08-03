const fs = require("fs");
const { isProductionEnv } = require("./env.service");

function readDebugEnv(debugEnvPaths = []) {
  if (isProductionEnv()) {
    return {};
  }

  try {
    for (const debugEnvPath of debugEnvPaths) {
      if (!fs.existsSync(debugEnvPath)) {
        continue;
      }

      const raw = fs.readFileSync(debugEnvPath, "utf8");
      const env = {};

      for (const line of raw.split(/\r?\n/)) {
        if (!line || !line.includes("=")) {
          continue;
        }

        const [key, ...rest] = line.split("=");
        env[key] = rest.join("=");
      }

      if (env.DEBUG_SERVER_URL) {
        return env;
      }
    }
  } catch {
  }

  return {};
}

function createDebugReporter({
  debugEnvPaths = [],
  defaultSessionId = "app-debug",
  defaultRunId = "runtime",
}) {
  return async function reportDebug(hypothesisId, location, msg, data = {}) {
    if (isProductionEnv()) {
      return;
    }

    const debugEnv = readDebugEnv(debugEnvPaths);

    if (!debugEnv.DEBUG_SERVER_URL) {
      return;
    }

    try {
      await fetch(debugEnv.DEBUG_SERVER_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: debugEnv.DEBUG_SESSION_ID || defaultSessionId,
          runId: process.env.DEBUG_RUN_ID || defaultRunId,
          hypothesisId,
          location,
          msg: `[DEBUG] ${msg}`,
          data,
          ts: Date.now(),
        }),
      });
    } catch {
    }
  };
}

module.exports = {
  createDebugReporter,
  readDebugEnv,
};
