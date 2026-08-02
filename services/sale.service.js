const { pool } = require("./database.service");

function normalizeClientPhone(telefono) {
  const normalizedPhone = String(telefono ?? "").trim();

  if (!/^\d{8,15}$/.test(normalizedPhone)) {
    throw new Error("Telefono de cliente invalido para persistencia");
  }

  return normalizedPhone;
}

function serializeError(error) {
  return {
    message: error?.message || "Error desconocido",
    code: error?.code || null,
    errno: error?.errno || null,
    sqlState: error?.sqlState || null,
  };
}

function logPersistenceError(operation, metadata, error) {
  console.error(
    `❌ Error en persistencia (${operation}):`,
    JSON.stringify(
      {
        ...metadata,
        error: serializeError(error),
      },
      null,
      2,
    ),
  );
}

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
  const normalizedPhone = normalizeClientPhone(telefono);
  const normalizedEmail = correo.trim().toLowerCase();
  const normalizedFlow = flujoConversacion.trim();
  const normalizedState = estadoConversacion.trim();
  const normalizedContext =
    contextoConversacion && typeof contextoConversacion === "object"
      ? JSON.stringify(contextoConversacion)
      : null;

  const updateExistingClient = async (cliente) => {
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
  };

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
    return updateExistingClient(existingClient[0]);
  }

  try {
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
  } catch (error) {
    // Si otro flujo insertó el mismo teléfono entre el SELECT y el INSERT,
    // recuperamos el cliente existente y actualizamos su estado.
    if (error?.code === "ER_DUP_ENTRY") {
      const [duplicatedRows] = await connection.execute(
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

      if (duplicatedRows.length) {
        return updateExistingClient(duplicatedRows[0]);
      }
    }

    logPersistenceError(
      "upsertCliente",
      {
        telefono: normalizedPhone,
        hasEmail: Boolean(normalizedEmail),
        flujoConversacion: normalizedFlow || null,
        estadoConversacion: normalizedState || null,
      },
      error,
    );
    throw error;
  }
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
    logPersistenceError(
      "registrarInteres",
      {
        telefono,
        terminoBusqueda: terminoBusqueda?.trim?.() || null,
      },
      error,
    );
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
    logPersistenceError(
      "registrarDocumentoCliente",
      {
        telefono,
        ladoDocumento,
        rutaArchivo,
        mimeType: mimeType || null,
        mensajeId: mensajeId || null,
      },
      error,
    );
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
    logPersistenceError(
      "registrarVenta",
      {
        telefono,
        hasEmail: Boolean(correo),
        productoId: producto?.id || null,
        modalidadPago: modalidadPago || null,
        convenio: convenio || null,
      },
      error,
    );
    throw error;
  } finally {
    connection.release();
  }
};

const obtenerContextoConversacion = async (telefono) => {
  const normalizedPhone = normalizeClientPhone(telefono);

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
    logPersistenceError(
      "registrarContextoConversacion",
      {
        telefono,
        flujoConversacion,
        estadoConversacion,
      },
      error,
    );
    throw error;
  } finally {
    connection.release();
  }
};

module.exports = {
  normalizeClientPhone,
  obtenerContextoConversacion,
  registrarContextoConversacion,
  registrarDocumentoCliente,
  registrarInteres,
  registrarVenta,
};
