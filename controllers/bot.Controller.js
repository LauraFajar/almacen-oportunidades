const {
  buscarProductos,
  buscarPorCodigo,
} = require("../services/product.service");

const { registrarVenta } = require("../services/sale.service");

const sessions = {};

const handleMessage = async (sock, from, number, text) => {
  text = text.trim();

  if (!sessions[number]) {
    sessions[number] = {
      state: "menu",
    };
  }

  const session = sessions[number];

  const texto = text.toLowerCase();

  if (texto === "hola" || texto === "menu" || texto === "inicio") {
    return sock.sendMessage(from, {
      text: `
👋 ¡Bienvenido a *Almacén Oportunidades*! 🎉

Gracias por contactarnos.

Tenemos una gran variedad de electrodomésticos y tecnología para tu hogar. 🏠

💬 Cuéntame qué estás buscando y con gusto te ayudaré.

Puedes buscar por:

🏷️ Marca:
• LG
• Samsung

📦 Categoría:
• Neveras
• Lavadoras
• Televisores

🔍 Solo escribe el producto o marca de tu interés y te mostraré las opciones disponibles.

📋 Para volver a este menú escribe:
*menu*
`,
    });
  }

  if (session.state === "esperando_nombre") {
    session.nombre = text;
    session.state = "esperando_direccion";

    return sock.sendMessage(from, {
      text: "🏠 Escribe tu dirección:",
    });
  }

  if (session.state === "esperando_direccion") {
    session.direccion = text;

    await registrarVenta(
      number,
      session.nombre,
      session.direccion,
      session.producto,
    );

    delete sessions[number];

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

  if (texto.startsWith("comprar ")) {
    const codigo = texto.replace("comprar ", "").toUpperCase();

    const producto = await buscarPorCodigo(codigo);

    if (!producto) {
      return sock.sendMessage(from, {
        text: "❌ Producto no encontrado",
      });
    }

    session.producto = producto;
    session.state = "esperando_nombre";

    return sock.sendMessage(from, {
      text: "👤 Escribe tu nombre:",
    });
  }

  const encontrados = await buscarProductos(texto);

  if (!encontrados.length) {
    return sock.sendMessage(from, {
      text: "❌ No encontré productos",
    });
  }

  /*  */
  const agotados = encontrados.filter((p) => p.stock === "Agotado");

  const disponibles = encontrados.filter((p) => p.stock !== "Agotado");

  // Si todos están agotados
  if (agotados.length > 0 && disponibles.length === 0) {
    let respuesta = `❌ ${agotados[0].nombre} se encuentra agotado actualmente.\n\n`;

    respuesta += `🔄 Productos similares:\n`;

    const categoria = agotados[0].categoria;

    const recomendados = (await buscarProductos(""))
      .filter((p) => p.categoria === categoria && p.stock !== "Agotado")
      .slice(0, 3);

    recomendados.forEach((p) => {
      respuesta += `
📦 ${p.codigo}
${p.nombre}

🏷 Marca: ${p.marca}
💰 Precio: $${p.precio}

Ejemplo para comprar:
COMPRAR ${p.codigo}

`;
    });

    return sock.sendMessage(from, {
      text: respuesta,
    });
  }

  // Mostrar solamente disponibles
  let respuesta = "🔎 Productos encontrados:\n\n";

  disponibles.forEach((p) => {
    respuesta += `
📦 ${p.codigo}
${p.nombre}

🏷 Marca: ${p.marca}
💰 Precio: $${p.precio}

Ejemplo para comprar:
COMPRAR ${p.codigo}

`;
  });

  return sock.sendMessage(from, {
    text: respuesta,
  });
  /*  */
  return sock.sendMessage(from, {
    text: respuesta,
  });
};

module.exports = {
  handleMessage,
};
