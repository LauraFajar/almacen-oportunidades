const express = require("express");
const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  downloadContentFromMessage,
} = require("@whiskeysockets/baileys");
const qrcode = require("qrcode-terminal");
const Pino = require("pino");
const fs = require("fs");
const path = require("path");

const app = express();
app.use(express.json());

let sock;
/* VAriables bot */
const sessions = {};

const productos = [
  {
    codigo: "P001",
    nombre: "Nevera LG 300L",
    marca: "LG",
    categoria: "Neveras",
    precio: 1500000,
    stock: "Disponible",
  },
  {
    codigo: "P002",
    nombre: "TV Samsung 55",
    marca: "Samsung",
    categoria: "Televisores",
    precio: 2200000,
    stock: "Disponible",
  },
  {
    codigo: "P003",
    nombre: "Lavadora LG",
    marca: "LG",
    categoria: "Lavadoras",
    precio: 1200000,
    stock: "Agotado",
  },
];

async function buscarProductos(query) {
  query = query.toLowerCase();

  return productos.filter(
    (p) =>
      p.nombre.toLowerCase().includes(query) ||
      p.marca.toLowerCase().includes(query) ||
      p.categoria.toLowerCase().includes(query),
  );
}

async function buscarPorCodigo(codigo) {
  return productos.find((p) => p.codigo === codigo);
}

async function registrarVenta(telefono, nombre, direccion, producto) {
  console.log("🛒 NUEVA VENTA");

  console.log({
    telefono,
    nombre,
    direccion,
    producto,
  });
}

async function handleMessage(from, number, text) {
  text = text.trim();

  if (!sessions[number]) {
    sessions[number] = {
      state: "menu",
    };
  }

  const session = sessions[number];

  const texto = text.toLowerCase();

  // MENÚ
  if (texto === "hola" || texto === "menu" || texto === "inicio") {
    await sock.sendMessage(from, {
      text: `
👋 Bienvenido a Almacén Oportunidades

🔎 Escribe una marca o producto.

Ejemplos:

LG
Samsung
Nevera
Lavadora

También puedes escribir:

menu
`,
    });

    return;
  }

  // NOMBRE CLIENTE
  if (session.state === "esperando_nombre") {
    session.nombre = text;
    session.state = "esperando_direccion";

    await sock.sendMessage(from, {
      text: "🏠 Escribe tu dirección:",
    });

    return;
  }

  // DIRECCIÓN CLIENTE
  if (session.state === "esperando_direccion") {
    session.direccion = text;

    await registrarVenta(
      number,
      session.nombre,
      session.direccion,
      session.producto,
    );

    await sock.sendMessage(from, {
      text: `
✅ Pedido registrado

Producto:
${session.producto.nombre}

Precio:
$${session.producto.precio}

Pronto un asesor se comunicará contigo.
`,
    });

    delete sessions[number];

    return;
  }

  // COMPRAR
  if (texto.startsWith("comprar ")) {
    const codigo = texto.replace("comprar ", "").toUpperCase();

    const producto = await buscarPorCodigo(codigo);

    if (!producto) {
      await sock.sendMessage(from, {
        text: "❌ Producto no encontrado",
      });

      return;
    }

    session.producto = producto;
    session.state = "esperando_nombre";

    await sock.sendMessage(from, {
      text: `
🛒 Producto seleccionado

${producto.nombre}

Precio:
$${producto.precio}

Por favor escribe tu nombre:
`,
    });

    return;
  }

  // BUSCAR PRODUCTOS
  const encontrados = await buscarProductos(texto);

  if (!encontrados.length) {
    await sock.sendMessage(from, {
      text: "❌ No encontré productos relacionados.\n\nPrueba con:\nLG\nSamsung\nNevera",
    });

    return;
  }

  let respuesta = "🔎 Productos encontrados\n\n";

  encontrados.slice(0, 5).forEach((p) => {
    respuesta += `
📦 ${p.codigo}
${p.nombre}

🏷 Marca: ${p.marca}
💰 Precio: $${p.precio}
📦 Stock: ${p.stock}

Para comprar:
COMPRAR ${p.codigo}

`;
  });

  await sock.sendMessage(from, {
    text: respuesta,
  });
}

async function startWhatsApp() {
  const { state, saveCreds } = await useMultiFileAuthState("./auth");

  sock = makeWASocket({
    auth: state,
    logger: Pino({ level: "silent" }),

    browser: ["Ubuntu", "Chrome", "22.0.0"],
    connectTimeoutMs: 60000,
    defaultQueryTimeoutMs: 60000,
  });

  // 🔐 Guardar sesión
  sock.ev.on("creds.update", saveCreds);

  // 🔌 Estado de conexión
  sock.ev.on("connection.update", (update) => {
    const { connection, qr, lastDisconnect } = update;

    if (qr) {
      console.log("📲 Escanea este QR:");
      qrcode.generate(qr, { small: true });
    }

    if (connection === "close") {
      const shouldReconnect =
        lastDisconnect?.error?.output?.statusCode !==
        DisconnectReason.loggedOut;

      console.log("❌ Conexión cerrada. Reintentando:", shouldReconnect);

      if (shouldReconnect) {
        startWhatsApp();
      }
    }

    if (connection === "open") {
      console.log("✅ WhatsApp conectado correctamente");
    }
  });

  // 📩 MENSAJES ENTRANTES (AQUÍ ES DONDE DEBE IR)
  sock.ev.on("messages.upsert", async ({ messages, type }) => {
    if (type !== "notify") return;

    const msg = messages[0];
    if (!msg.message || msg.key.fromMe) return;

    const from = msg.key.remoteJid;
    const number = from.split("@")[0];

    const messageType = Object.keys(msg.message)[0];

    console.log("📩 Nuevo mensaje");
    console.log("De:", number);
    console.log("Tipo:", messageType);

    // 📝 TEXTO
    if (
      messageType === "conversation" ||
      messageType === "extendedTextMessage"
    ) {
      const text =
        msg.message.conversation || msg.message.extendedTextMessage?.text;

      console.log("Texto:", text);

      await handleMessage(from, number, text);
    }

    // 🎤 AUDIO
    if (messageType === "audioMessage") {
      await saveMedia(msg.message.audioMessage, "audio", "ogg");
    }

    // 🖼 IMAGEN
    if (messageType === "imageMessage") {
      await saveMedia(msg.message, "image", "jpg");
    }

    // 🎥 VIDEO
    if (messageType === "videoMessage") {
      await saveMedia(msg.message.videoMessage, "video", "mp4");
    }

    // 📎 DOCUMENTO
    if (messageType === "documentMessage") {
      const ext = msg.message.documentMessage.fileName.split(".").pop();
      await saveMedia(msg.message.documentMessage, "document", ext);
    }
  });
}

startWhatsApp();
async function saveMedia(message, type, extension) {
  try {
    const stream = await downloadContentFromMessage(message, type);

    let buffer = Buffer.from([]);

    for await (const chunk of stream) {
      buffer = Buffer.concat([buffer, chunk]);
    }

    const fileName = `${type}_${Date.now()}.${extension}`;
    const filePath = path.join(__dirname, "media", fileName);

    fs.writeFileSync(filePath, buffer);

    console.log(`📥 ${type.toUpperCase()} guardado:`, fileName);
  } catch (err) {
    console.log("❌ Error descargando media:", err.message);
  }
}

// 📤 Enviar mensajes por API REST
app.post("/send", async (req, res) => {
  const { number, message } = req.body;

  console.log("Solicitud recibida:", req.body);

  if (!number || !message) {
    return res.status(400).json({
      error: "number y message son obligatorios",
    });
  }

  try {
    const jid = `${number}@s.whatsapp.net`;

    console.log("Enviando a:", jid);

    await sock.sendMessage(jid, {
      text: message,
    });

    res.json({
      success: true,
      number,
      message,
    });
  } catch (err) {
    console.error(err);

    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
});

app.listen(3001, () => {
  console.log("🚀 API REST corriendo en http://localhost:3001");
});
