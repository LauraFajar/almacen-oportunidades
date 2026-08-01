const express = require("express");
const fs = require("fs");
const path = require("path");

const whatsappRoutes = require("./routes/whatsapp.routes");
const adminRoutes = require("./routes/admin.routes");

const { startWhatsApp } = require("./services/whatsapp.service");
const { testConnection } = require("./services/database.service");
const { ensureConversationSchema } = require("./services/schema.service");

const { processMessage } = require("./controllers/message.controller");
const debugEnvPaths = [
  path.resolve(".dbg", "whatsapp-flow-regression.env"),
  path.resolve(".dbg", "whatsapp-send-failure.env"),
  path.resolve(".dbg", "whatsapp-qr-terminal.env"),
];
const runtimeLockPath = path.resolve(".app-instance-lock.json");
const runtimeInstanceId =
  process.env.WA_RUNTIME_INSTANCE_ID ||
  `pid-${process.pid}-boot-${Date.now()}`;

process.env.WA_RUNTIME_INSTANCE_ID = runtimeInstanceId;

function readDebugEnv() {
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
  } catch {}

  return {};
}

async function reportDebug(hypothesisId, location, msg, data = {}) {
  const debugEnv = readDebugEnv();

  if (!debugEnv.DEBUG_SERVER_URL) {
    return;
  }

  try {
    await fetch(debugEnv.DEBUG_SERVER_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId: debugEnv.DEBUG_SESSION_ID || "whatsapp-flow-regression",
        runId: process.env.DEBUG_RUN_ID || "pre-fix",
        hypothesisId,
        location,
        msg: `[DEBUG] ${msg}`,
        data,
        ts: Date.now(),
      }),
    });
  } catch {}
}

function isPidRunning(pid) {
  if (!pid || pid === process.pid) {
    return false;
  }

  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function releaseRuntimeLock() {
  try {
    if (!fs.existsSync(runtimeLockPath)) {
      return;
    }

    const lockContent = JSON.parse(fs.readFileSync(runtimeLockPath, "utf8"));

    if (lockContent.runtimeInstanceId === runtimeInstanceId) {
      fs.rmSync(runtimeLockPath, { force: true });
    }
  } catch {}
}

function acquireRuntimeLock() {
  if (fs.existsSync(runtimeLockPath)) {
    try {
      const lockContent = JSON.parse(fs.readFileSync(runtimeLockPath, "utf8"));

      if (isPidRunning(lockContent.pid)) {
        throw new Error(
          `Ya existe una instancia activa del proyecto con PID ${lockContent.pid}. Cierra la instancia anterior antes de iniciar una nueva.`,
        );
      }
    } catch (error) {
      if (
        error instanceof Error &&
        error.message.includes("Ya existe una instancia activa del proyecto")
      ) {
        throw error;
      }
    }
  }

  fs.writeFileSync(
    runtimeLockPath,
    JSON.stringify(
      {
        pid: process.pid,
        runtimeInstanceId,
        startedAt: new Date().toISOString(),
        cwd: process.cwd(),
        command: process.argv.join(" "),
      },
      null,
      2,
    ),
  );
}

process.on("exit", releaseRuntimeLock);
process.on("SIGINT", () => {
  releaseRuntimeLock();
  process.exit(0);
});
process.on("SIGTERM", () => {
  releaseRuntimeLock();
  process.exit(0);
});

function createApp() {
  const app = express();

  app.use(express.json());
  app.use(express.urlencoded({ extended: false }));
  app.use("/static", express.static(path.resolve(__dirname, "public")));

  app.use("/api/whatsapp", whatsappRoutes);
  app.use("/admin", adminRoutes);

  app.get("/", (_req, res) => {
    res.redirect("/admin");
  });

  return app;
}

const app = createApp();

async function bootstrap() {
  try {
    acquireRuntimeLock();

    await reportDebug("A", "app.js:bootstrap", "Bootstrap iniciado", {
      pid: process.pid,
      runtimeInstanceId,
      botControllerMtimeMs: fs.statSync(path.resolve(__dirname, "controllers", "bot.Controller.js")).mtimeMs,
      whatsappServiceMtimeMs: fs.statSync(path.resolve(__dirname, "services", "whatsapp.service.js")).mtimeMs,
    });

    await testConnection();
    console.log("✅ MySQL conectado a almacen_oportunidades");

    await ensureConversationSchema();
    console.log("✅ Esquema conversacional verificado");

    await startWhatsApp(processMessage);

    const port = Number(process.env.PORT || 3001);

    app.listen(port, () => {
      console.log(`🚀 API corriendo en puerto ${port}`);
    });
  } catch (error) {
    await reportDebug("E", "app.js:bootstrap", "Bootstrap falló", {
      pid: process.pid,
      runtimeInstanceId,
      errorMessage: error.message,
    });

    console.error("❌ Error iniciando la aplicación:", error.message);
    process.exit(1);
  }
  return app;
}

if (require.main === module) {
  bootstrap();
}

module.exports = {
  app,
  bootstrap,
  createApp,
};
