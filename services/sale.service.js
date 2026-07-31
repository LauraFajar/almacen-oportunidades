const { pool } = require("./database.service");

function parseConversationContext(value) {
  if (!value) {
    return null;
  }

  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

async function upsertCliente(
  connection,
  {
    telefono,
    correo = "",
    flujoConversacion = "",
    estadoConversacion = "",
    contextoConversacion = null,
  },
) {
  const normalizedPhone = telefono.trim();
  const normalizedEmail = correo.trim().toLowerCase();
  const normalizedFlow = flujoConversacion.trim();
  const normalizedState = estadoConversacion.trim();
  const normalizedContext =
    contextoConversacion && typeof contextoConversacion === "object"
      ? JSON.stringify(contextoConversacion)
      : null;

  const [existingClient] = await connection.execute(
    `
      SELECT
        id_cliente,
        correo,
        flujo_conversacion,
        estado_conversacion,
        contexto_conversacion
      FROM clientes
      WHERE telefono = ?
      LIMIT 1
    `,
    [normalizedPhone],
  );

  if (existingClient.length) {
    const cliente = existingClient[0];
    const nextEmail = normalizedEmail || cliente.correo || null;
    const nextFlow =
      normalizedFlow || cliente.flujo_conversacion || null;
    const nextState =
      normalizedState || cliente.estado_conversacion || null;
    const nextContext = normalizedContext || cliente.contexto_conversacion || null;

    await connection.execute(
      `
        UPDATE clientes
        SET
          correo = ?,
          flujo_conversacion = ?,
          estado_conversacion = ?,
          contexto_conversacion = ?,
          ultima_interaccion_whatsapp = NOW()
        WHERE id_cliente = ?
      `,
      [nextEmail, nextFlow, nextState, nextContext, cliente.id_cliente],
    );

    return cliente.id_cliente;
  }

  const [result] = await connection.execute(
    `
      INSERT INTO clientes (
        telefono,
        correo,
        flujo_conversacion,
        estado_conversacion,
        contexto_conversacion,
        ultima_interaccion_whatsapp
      )
      VALUES (?, ?, ?, ?, ?, NOW())
    `,
    [
      normalizedPhone,
      normalizedEmail || null,
      normalizedFlow || null,
      normalizedState || null,
      normalizedContext,
    ],
  );

  return result.insertId;
}

const registrarInteres = async (telefono, terminoBusqueda) => {
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const idCliente = await upsertCliente(connection, { telefono });

    await connection.execute(
      `
        INSERT INTO intereses (id_cliente, termino_busqueda)
        VALUES (?, ?)
      `,
      [idCliente, terminoBusqueda.trim()],
    );

    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

const registrarDocumentoCliente = async ({
  telefono,
  ladoDocumento,
  rutaArchivo,
  mimeType = "",
  mensajeId = "",
}) => {
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const idCliente = await upsertCliente(connection, { telefono });

    await connection.execute(
      `
        INSERT INTO documentos_clientes (
          id_cliente,
          lado_documento,
          ruta_archivo,
          mime_type,
          mensaje_id
        )
        VALUES (?, ?, ?, ?, ?)
      `,
      [idCliente, ladoDocumento, rutaArchivo, mimeType || null, mensajeId || null],
    );

    await connection.commit();

    return {
      idCliente,
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

const registrarVenta = async ({
  telefono,
  correo = "",
  producto,
  modalidadPago,
  convenio = "",
}) => {
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const idCliente = await upsertCliente(connection, {
      telefono,
      correo,
    });

    const [saleResult] = await connection.execute(
      `
        INSERT INTO ventas (id_cliente, total, modalidad_pago, convenio)
        VALUES (?, ?, ?, ?)
      `,
      [
        idCliente,
        producto.precio,
        modalidadPago,
        convenio || null,
      ],
    );

    await connection.execute(
      `
        INSERT INTO detalle_ventas (id_venta, id_articulo, cantidad, precio_item)
        VALUES (?, ?, ?, ?)
      `,
      [saleResult.insertId, producto.id, 1, producto.precio],
    );

    await connection.commit();

    return {
      idVenta: saleResult.insertId,
      idCliente,
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

const obtenerContextoConversacion = async (telefono) => {
  const normalizedPhone = telefono.trim();

  const [rows] = await pool.execute(
    `
      SELECT
        id_cliente,
        telefono,
        flujo_conversacion,
        estado_conversacion,
        contexto_conversacion,
        ultima_interaccion_whatsapp
      FROM clientes
      WHERE telefono = ?
      LIMIT 1
    `,
    [normalizedPhone],
  );

  if (!rows.length) {
    return null;
  }

  return {
    idCliente: rows[0].id_cliente,
    telefono: rows[0].telefono,
    flujoConversacion: rows[0].flujo_conversacion || "",
    estadoConversacion: rows[0].estado_conversacion || "",
    contextoConversacion: parseConversationContext(rows[0].contexto_conversacion),
    ultimaInteraccionWhatsapp: rows[0].ultima_interaccion_whatsapp || null,
  };
};

const registrarContextoConversacion = async ({
  telefono,
  flujoConversacion = "v2",
  estadoConversacion = "",
  contextoConversacion = null,
}) => {
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const idCliente = await upsertCliente(connection, {
      telefono,
      flujoConversacion,
      estadoConversacion,
      contextoConversacion,
    });

    await connection.commit();

    return {
      idCliente,
      flujoConversacion,
      estadoConversacion,
      contextoConversacion,
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

module.exports = {
  obtenerContextoConversacion,
  registrarContextoConversacion,
  registrarDocumentoCliente,
  registrarInteres,
  registrarVenta,
};
