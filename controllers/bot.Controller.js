const fs = require("fs");
const path = require("path");
const { sendMessageSafely } = require("../services/whatsapp.service");

const {
  CATEGORY_OPTIONS,
  buscarArticulosPorCategoria,
  buscarPorId,
  normalizeText,
} = require("../services/product.service");
const {
  obtenerContextoConversacion,
  registrarContextoConversacion,
  registrarDocumentoCliente,
  registrarInteres,
  registrarVenta,
} = require("../services/sale.service");
const { guardarCedula } = require("../services/media.service");

const sessions = {};
const debugEnvPaths = [
  path.resolve(".dbg", "whatsapp-flow-regression.env"),
  path.resolve(".dbg", "whatsapp-send-failure.env"),
];
const runtimeInstanceId =
  process.env.WA_RUNTIME_INSTANCE_ID ||
  `pid-${process.pid}-boot-${Date.now()}`;

const FINANCING_OPTIONS = [
  { key: "addi", label: "Addi", aliases: ["1", "addi"] },
  {
    key: "sistecredito",
    label: "Sistecrédito",
    aliases: ["2", "sistecredito", "sistecrédito"],
  },
  { key: "sumas-pay", label: "Sumas Pay", aliases: ["3", "sumas pay", "sumaspay"] },
  {
    key: "banco-bogota",
    label: "Banco de Bogotá",
    aliases: ["4", "banco de bogota", "banco de bogotá"],
  },
];
const VALID_SESSION_STATES = new Set([
  "awaiting_category",
  "awaiting_product",
  "awaiting_payment_mode",
  "awaiting_financing_option",
  "awaiting_document_front",
  "awaiting_document_back",
  "awaiting_email",
  "restart_pending",
  "completed",
]);
const UNRECOGNIZED_MESSAGE =
  "Lo siento, no puedo entender tu mensaje, pero pronto un asesor se estará contactando contigo.";

function createSession() {
  return {
    flowVersion: "v2",
    state: "awaiting_category",
    isConversationStart: false,
    selectedCategory: null,
    listedProducts: [],
    selectedProduct: null,
    paymentMode: null,
    financingOption: null,
    email: "",
    frontDocumentPath: "",
    backDocumentPath: "",
    hydrated: false,
  };
}

function getSession(number) {
  if (!sessions[number]) {
    sessions[number] = createSession();
  }

  return sessions[number];
}

function resetSession(number) {
  sessions[number] = createSession();
  return sessions[number];
}

async function syncConversationState(number, session) {
  await registrarContextoConversacion({
    telefono: number,
    flujoConversacion: session.flowVersion || "v2",
    estadoConversacion: session.state,
    contextoConversacion: {
      selectedCategoryKey: session.selectedCategory?.key || null,
      selectedProductId: session.selectedProduct?.id || null,
      paymentMode: session.paymentMode || null,
      financingOption: session.financingOption || null,
      email: session.email || "",
      frontDocumentPath: session.frontDocumentPath || "",
      backDocumentPath: session.backDocumentPath || "",
    },
  });
}

async function scheduleFlowRestart(sock, from, number, session, reason) {
  await reportDebug(
    "FLOW",
    "controllers/bot.Controller.js:scheduleFlowRestart",
    "Mensaje fuera de contexto detectado",
    {
      from,
      number,
      reason,
      sessionState: session.state,
      pid: process.pid,
      runtimeInstanceId,
    },
  );

  await sendTextMessage(
    sock,
    from,
    UNRECOGNIZED_MESSAGE,
    `unrecognized-${reason}`,
  );

  const restartSession = resetSession(number);
  restartSession.state = "restart_pending";
  restartSession.hydrated = true;
  await syncConversationState(number, restartSession);
}

async function hydrateSession(number, session) {
  if (session.hydrated) {
    return session;
  }

  const context = await obtenerContextoConversacion(number);
  const hasPersistedConversation =
    Boolean(context?.flujoConversacion) &&
    Boolean(context?.estadoConversacion);

  session.isConversationStart =
    !hasPersistedConversation || context?.estadoConversacion === "completed";

  if (context?.flujoConversacion) {
    session.flowVersion = context.flujoConversacion;
  }

  if (
    context?.estadoConversacion &&
    VALID_SESSION_STATES.has(context.estadoConversacion) &&
    context.estadoConversacion !== "completed"
  ) {
    session.state = context.estadoConversacion;
  }

  const persistedContext = context?.contextoConversacion || {};

  if (persistedContext.selectedCategoryKey) {
    const { categoria, articulos } = await buscarArticulosPorCategoria(
      persistedContext.selectedCategoryKey,
    );

    session.selectedCategory = categoria;
    session.listedProducts = articulos;
  }

  if (persistedContext.selectedProductId) {
    session.selectedProduct = await buscarPorId(persistedContext.selectedProductId);
  }

  session.paymentMode = persistedContext.paymentMode || null;
  session.financingOption = persistedContext.financingOption || null;
  session.email = persistedContext.email || "";
  session.frontDocumentPath = persistedContext.frontDocumentPath || "";
  session.backDocumentPath = persistedContext.backDocumentPath || "";

  session.hydrated = true;
  return session;
}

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
  } catch {
  }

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
        sessionId: debugEnv.DEBUG_SESSION_ID || "whatsapp-send-failure",
        runId: process.env.DEBUG_RUN_ID || "flow-update",
        hypothesisId,
        location,
        msg: `[DEBUG] ${msg}`,
        data,
        ts: Date.now(),
      }),
    });
  } catch {}
}

async function sendTextMessage(sock, to, text, context) {
  await reportDebug(
    "FLOW",
    "controllers/bot.Controller.js:sendTextMessage",
    "Enviando texto",
    {
      to,
      context,
      textLength: text.length,
    },
  );

  return sendMessageSafely(to, { text }, { socket: sock });
}

async function sendImageMessage(sock, to, imageUrl, caption, context) {
  await reportDebug(
    "FLOW",
    "controllers/bot.Controller.js:sendImageMessage",
    "Enviando imagen",
    {
      to,
      context,
      imageUrl,
    },
  );

  return sendMessageSafely(
    to,
    {
      image: { url: imageUrl },
      caption,
    },
    { socket: sock },
  );
}

function formatPrice(value) {
  return new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0,
  }).format(Number(value || 0));
}

function getCategoriesMessage() {
  return [
    "Escribe el número o nombre de la categoría que prefieras conocer.",
    "Las opciones disponibles son:",
    "1. Neveras",
    "2. Lavadoras",
    "3. Televisores",
    "4. Electromenores",
    "5. Computadores",
  ].join("\n");
}

function getProductListMessage(categoryLabel, products) {
  const lines = [
    `*${categoryLabel}*`,
    "",
    "Perfecto, mira estas opciones que tenemos disponibles:",
    "",
  ];

  products.forEach((product, index) => {
    const status =
      normalizeText(product.stock) === "disponible"
        ? "Disponible"
        : product.stock || "Sin estado";

    lines.push(`${index + 1}. ${product.nombre}`);
    lines.push(`   Estado: ${status}`);
  });

  lines.push("");
  lines.push("Envíanos el número del artículo que deseas cotizar y/o adquirir.");

  return lines.join("\n");
}

function getProductDescription(product) {
  if (product.descripcion && product.descripcion.trim()) {
    return product.descripcion.trim();
  }

  return [
    `Referencia: ${product.codigo}`,
    `Marca: ${product.marca}`,
    `Categoría: ${product.categoria}`,
    `Estado: ${product.stock}`,
  ].join("\n");
}

function resolveProductSelection(selection, products) {
  const trimmedSelection = selection.trim();

  if (/^\d+$/.test(trimmedSelection)) {
    const index = Number(trimmedSelection) - 1;
    return products[index] || null;
  }

  const normalizedSelection = normalizeText(trimmedSelection);

  return (
    products.find(
      (product) =>
        normalizeText(product.nombre) === normalizedSelection ||
        normalizeText(product.codigo) === normalizedSelection,
    ) || null
  );
}

function resolvePaymentMode(selection) {
  const normalizedSelection = normalizeText(selection);

  if (["1", "contado"].includes(normalizedSelection)) {
    return "Contado";
  }

  if (["2", "financiado"].includes(normalizedSelection)) {
    return "Financiado";
  }

  return null;
}

function resolveFinancingOption(selection) {
  const normalizedSelection = normalizeText(selection);

  return (
    FINANCING_OPTIONS.find((option) =>
      option.aliases.includes(normalizedSelection),
    ) || null
  );
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

async function sendWelcomeFlow(sock, from, number) {
  const session = resetSession(number);
  await syncConversationState(number, session);

  // #region debug-point C:send-welcome-flow
  await reportDebug(
    "C",
    "controllers/bot.Controller.js:sendWelcomeFlow",
    "Flujo nuevo de bienvenida activado",
    {
      from,
      number,
      pid: process.pid,
      runtimeInstanceId,
      sessionState: sessions[number]?.state || null,
      fileMtimeMs: fs.statSync(__filename).mtimeMs,
    },
  );
  // #endregion

  await sendTextMessage(
    sock,
    from,
    "¡Hola! 👋 Bienvenid@ a almacén oportunidades Pitalito, cuéntanos en qué estás interesado hoy...",
    "welcome",
  );

  await sendTextMessage(sock, from, getCategoriesMessage(), "categories");
}

async function sendProductImages(sock, from, product) {
  const imageUrls = [product.imagen1Url, product.imagen2Url].filter(Boolean);

  if (!imageUrls.length) {
    await sendTextMessage(
      sock,
      from,
      "ℹ️ Este artículo aún no tiene imágenes cargadas en el sistema. En cuanto registremos las imágenes en la base de datos, el bot también las enviará automáticamente.",
      "missing-product-images",
    );
    return;
  }

  for (let index = 0; index < imageUrls.length; index += 1) {
    const imageUrl = imageUrls[index];
    const caption =
      index === 0 ? `Imagen ${index + 1} de ${product.nombre}` : undefined;

    try {
      await sendImageMessage(
        sock,
        from,
        imageUrl,
        caption,
        `product-image-${index + 1}`,
      );
    } catch (error) {
      await reportDebug(
        "FLOW",
        "controllers/bot.Controller.js:sendProductImages",
        "Fallo enviando imagen del producto",
        {
          imageUrl,
          errorMessage: error.message,
        },
      );

      await sendTextMessage(
        sock,
        from,
        `ℹ️ No pude adjuntar la imagen ${index + 1} del artículo en este momento.`,
        `product-image-error-${index + 1}`,
      );
    }
  }
}

async function promptProductDetail(sock, from, session) {
  const product = session.selectedProduct;

  await sendTextMessage(
    sock,
    from,
    [
      `*${product.nombre}*`,
      "",
      getProductDescription(product),
      "",
      "¿Deseas adquirirlo de:",
      "1. Contado",
      "2. Financiado",
    ].join("\n"),
    "product-detail",
  );

  await sendProductImages(sock, from, product);
}

async function persistDocument(number, payload, side) {
  const { relativePath } = await guardarCedula({
    telefono: number,
    ladoDocumento: side,
    mediaBuffer: payload.mediaBuffer,
    mimeType: payload.mimeType,
  });

  await registrarDocumentoCliente({
    telefono: number,
    ladoDocumento: side,
    rutaArchivo: relativePath,
    mimeType: payload.mimeType,
    mensajeId: payload.messageId,
  });

  return relativePath;
}

async function handleCategorySelection(sock, from, number, text, session) {
  const { categoria, articulos } = await buscarArticulosPorCategoria(text);

  if (!categoria) {
    await scheduleFlowRestart(sock, from, number, session, "invalid-category");
    return;
  }

  session.selectedCategory = categoria;
  session.listedProducts = articulos;
  session.state = "awaiting_product";
  await syncConversationState(number, session);

  try {
    await registrarInteres(number, categoria.label);
  } catch (error) {
    console.error("❌ Error registrando interés por categoría:", error.message);
  }

  if (!articulos.length) {
    session.state = "awaiting_category";
    await syncConversationState(number, session);

    await sendTextMessage(
      sock,
      from,
      `Por ahora no tenemos artículos cargados en la categoría ${categoria.label}.`,
      "empty-category",
    );

    await sendTextMessage(sock, from, getCategoriesMessage(), "categories-empty");
    return;
  }

  await sendTextMessage(
    sock,
    from,
    getProductListMessage(categoria.label, articulos),
    "product-list",
  );
}

async function handleProductSelection(sock, from, number, text, session) {
  const product = resolveProductSelection(text, session.listedProducts);

  if (!product) {
    await scheduleFlowRestart(sock, from, number, session, "invalid-product");
    return;
  }

  if (normalizeText(product.stock) !== "disponible") {
    await sendTextMessage(
      sock,
      from,
      "Ese artículo no se encuentra disponible en este momento. Por favor elige otra opción del listado.",
      "product-unavailable",
    );
    return;
  }

  session.selectedProduct = product;
  session.state = "awaiting_payment_mode";
  await syncConversationState(number, session);

  try {
    await registrarInteres(number, product.nombre);
  } catch (error) {
    console.error("❌ Error registrando interés por producto:", error.message);
  }

  await promptProductDetail(sock, from, session);
}

async function handlePaymentModeSelection(sock, from, number, text, session) {
  const paymentMode = resolvePaymentMode(text);

  if (!paymentMode) {
    await scheduleFlowRestart(sock, from, number, session, "invalid-payment-mode");
    return;
  }

  session.paymentMode = paymentMode;

  if (paymentMode === "Contado") {
    session.state = "awaiting_document_front";
    await syncConversationState(number, session);

    await sendTextMessage(
      sock,
      from,
      [
        `El precio de contado de *${session.selectedProduct.nombre}* es ${formatPrice(session.selectedProduct.precio)}.`,
        "Por favor envíanos una foto legible del frente de tu cédula.",
      ].join("\n"),
      "cash-price",
    );

    return;
  }

  session.state = "awaiting_financing_option";
  await syncConversationState(number, session);

  await sendTextMessage(
    sock,
    from,
    [
      "Perfecto, estos son los convenios que manejamos, elige el de tu preferencia:",
      "1. Addi",
      "2. Sistecrédito",
      "3. Sumas Pay",
      "4. Banco de Bogotá",
    ].join("\n"),
    "financing-options",
  );
}

async function handleFinancingSelection(sock, from, number, text, session) {
  const financingOption = resolveFinancingOption(text);

  if (!financingOption) {
    await scheduleFlowRestart(sock, from, number, session, "invalid-financing-option");
    return;
  }

  session.financingOption = financingOption.label;
  session.state = "awaiting_document_front";
  await syncConversationState(number, session);

  await sendTextMessage(
    sock,
    from,
    `Perfecto. Elegiste *${financingOption.label}*. Ahora envíanos una foto legible del frente de tu cédula.`,
    "financing-selected",
  );
}

async function handleDocumentFront(sock, from, number, payload, session) {
  if (payload.type !== "image") {
    await scheduleFlowRestart(sock, from, number, session, "invalid-document-front");
    return;
  }

  session.frontDocumentPath = await persistDocument(number, payload, "frente");
  session.state = "awaiting_document_back";
  await syncConversationState(number, session);

  await sendTextMessage(
    sock,
    from,
    "Gracias. Ahora envíanos una foto legible del reverso de tu cédula.",
    "front-document-saved",
  );
}

async function handleDocumentBack(sock, from, number, payload, session) {
  if (payload.type !== "image") {
    await scheduleFlowRestart(sock, from, number, session, "invalid-document-back");
    return;
  }

  session.backDocumentPath = await persistDocument(number, payload, "reverso");
  session.state = "awaiting_email";
  await syncConversationState(number, session);

  await sendTextMessage(
    sock,
    from,
    "Perfecto. Ahora compártenos tu correo electrónico.",
    "back-document-saved",
  );
}

async function handleEmail(sock, from, number, text, session) {
  if (!isValidEmail(text)) {
    await scheduleFlowRestart(sock, from, number, session, "invalid-email");
    return;
  }

  session.email = text.trim().toLowerCase();

  try {
    await registrarVenta({
      telefono: number,
      correo: session.email,
      producto: session.selectedProduct,
      modalidadPago: session.paymentMode,
      convenio: session.financingOption,
    });
  } catch (error) {
    console.error("❌ Error registrando venta:", error.message);

    await sendTextMessage(
      sock,
      from,
      "No pude registrar tu solicitud en este momento. Intenta nuevamente en unos minutos.",
      "sale-error",
    );
    return;
  }

  const financingSummary =
    session.paymentMode === "Financiado" && session.financingOption
      ? `\nConvenio elegido: ${session.financingOption}`
      : "";

  session.state = "completed";
  await syncConversationState(number, session);
  delete sessions[number];

  await sendTextMessage(
    sock,
    from,
    [
      "¡Gracias! Ya registramos tu solicitud.",
      "",
      `Artículo: ${session.selectedProduct.nombre}`,
      `Modalidad: ${session.paymentMode}${financingSummary}`,
      `Correo: ${session.email}`,
      "",
      "Pronto un asesor se estará comunicando contigo.",
    ].join("\n"),
    "sale-success",
  );
}

async function handleMessage(sock, from, number, payload) {
  const session = await hydrateSession(number, getSession(number));
  const text = (payload.text || "").trim();
  const normalizedText = normalizeText(text);

  await reportDebug(
    "FLOW",
    "controllers/bot.Controller.js:handleMessage",
    "Entrada al flujo conversacional",
    {
      from,
      number,
      payloadType: payload.type,
      text,
      sessionState: session.state,
      pid: process.pid,
      runtimeInstanceId,
      knownSessionCount: Object.keys(sessions).length,
      fileMtimeMs: fs.statSync(__filename).mtimeMs,
    },
  );

  if (session.flowVersion !== "v2") {
    session.flowVersion = "v2";
    await syncConversationState(number, session);
  }

  if (session.isConversationStart) {
    await sendWelcomeFlow(sock, from, number);
    return;
  }

  if (payload.type === "unsupported") {
    await scheduleFlowRestart(sock, from, number, session, "unsupported-payload");
    return;
  }

  if (session.state === "restart_pending") {
    await sendWelcomeFlow(sock, from, number);
    return;
  }

  if (["hola", "menu", "inicio"].includes(normalizedText)) {
    await sendWelcomeFlow(sock, from, number);
    return;
  }

  if (session.state === "awaiting_category") {
    await handleCategorySelection(sock, from, number, text, session);
    return;
  }

  if (session.state === "awaiting_product") {
    await handleProductSelection(sock, from, number, text, session);
    return;
  }

  if (session.state === "awaiting_payment_mode") {
    await handlePaymentModeSelection(sock, from, number, text, session);
    return;
  }

  if (session.state === "awaiting_financing_option") {
    await handleFinancingSelection(sock, from, number, text, session);
    return;
  }

  if (session.state === "awaiting_document_front") {
    await handleDocumentFront(sock, from, number, payload, session);
    return;
  }

  if (session.state === "awaiting_document_back") {
    await handleDocumentBack(sock, from, number, payload, session);
    return;
  }

  if (session.state === "awaiting_email") {
    await handleEmail(sock, from, number, text, session);
    return;
  }

  await sendWelcomeFlow(sock, from, number);
}

module.exports = {
  handleMessage,
};
