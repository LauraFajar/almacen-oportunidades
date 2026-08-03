const { getDashboardMetrics } = require("../services/admin/metrics.service");
const { getInterestDashboardData } = require("../services/admin/interests-admin.service");
const {
  getModulesForRole,
} = require("../config/admin-panel.config");
const {
  createArticulo,
  deleteArticulo,
  getArticuloById,
  getArticuloModuleOverview,
  listArticulos,
  updateArticulo,
} = require("../services/admin/articulos-admin.service");

const ARTICULO_STATUS_MESSAGES = {
  created: {
    tone: "success",
    title: "Artículo creado",
    description: "El nuevo registro ya quedó disponible en el catalogo administrativo.",
  },
  updated: {
    tone: "success",
    title: "Artículo actualizado",
    description: "Los cambios se guardaron correctamente en la base de datos.",
  },
  deleted: {
    tone: "success",
    title: "Artículo eliminado",
    description: "El registro fue eliminado del catalogo sin errores.",
  },
};

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeJsonForHtml(value) {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
}

function normalizePath(pathname) {
  if (!pathname || pathname === "/") {
    return "/admin";
  }

  return pathname !== "/admin" && pathname.endsWith("/")
    ? pathname.slice(0, -1)
    : pathname;
}

function isActivePath(currentPath, item) {
  if (item.exact) {
    return currentPath === item.href;
  }

  return currentPath === item.href || currentPath.startsWith(`${item.href}/`);
}

function renderSidebar(currentPath, userRole = "admin") {
  const navItems = getModulesForRole(userRole);
  const navLinks = navItems.map((item) => {
    const isActive = isActivePath(currentPath, item);

    return `
      <a
        class="admin-nav__link${isActive ? " is-active" : ""}"
        href="${item.href}"
        ${isActive ? 'aria-current="page"' : ""}
      >
        <span class="admin-nav__icon" aria-hidden="true">${escapeHtml(item.icon)}</span>
        <span class="admin-nav__label">${escapeHtml(item.label)}</span>
      </a>
    `;
  }).join("");

  return `
    <aside class="admin-sidebar" id="admin-sidebar" aria-label="Navegación administrativa">
      <div class="admin-sidebar__brand">
        <span class="admin-sidebar__mark">AO</span>
        <div>
          <p class="admin-sidebar__eyebrow">Panel administrativo</p>
          <strong class="admin-sidebar__title">Almacen Oportunidades</strong>
        </div>
      </div>
      <nav class="admin-nav">
        ${navLinks}
      </nav>
    </aside>
  `;
}

function renderShell({
  activePath,
  currentUser,
  pageTitle,
  eyebrow,
  title,
  subtitle,
  content,
}) {
  const normalizedPath = normalizePath(activePath);

  return `
    <!DOCTYPE html>
    <html lang="es">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>${escapeHtml(pageTitle)} | Admin</title>
        <link rel="stylesheet" href="/static/admin/admin.css" />
      </head>
      <body>
        <div class="admin-shell">
          <div
            class="admin-overlay"
            id="admin-overlay"
            hidden
            aria-hidden="true"
          ></div>
          ${renderSidebar(normalizedPath, currentUser?.role || "admin")}
          <div class="admin-main">
            <header class="admin-topbar">
              <button
                class="admin-topbar__menu"
                type="button"
                id="admin-menu-toggle"
                aria-expanded="false"
                aria-controls="admin-sidebar"
                aria-label="Abrir menu lateral"
              >
                <span></span>
                <span></span>
                <span></span>
              </button>
              <div class="admin-topbar__meta">
                <p class="admin-page__eyebrow">${escapeHtml(eyebrow)}</p>
                <h1 class="admin-page__title">${escapeHtml(title)}</h1>
                <p class="admin-page__subtitle">${escapeHtml(subtitle)}</p>
              </div>
            </header>
            <main class="admin-content">
              ${content}
            </main>
          </div>
        </div>
        <script src="/static/admin/admin.js"></script>
      </body>
    </html>
  `;
}

function formatCurrency(value) {
  const numericValue = Number(value || 0);

  if (!Number.isFinite(numericValue)) {
    return "Pendiente";
  }

  return new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0,
  }).format(numericValue);
}

function buildStatusNotice(statusKey) {
  return ARTICULO_STATUS_MESSAGES[statusKey] || null;
}

function renderNotice(notice) {
  if (!notice) {
    return "";
  }

  return `
    <section class="inline-notice inline-notice--${escapeHtml(notice.tone)}" role="status">
      <strong>${escapeHtml(notice.title)}</strong>
      <p>${escapeHtml(notice.description)}</p>
    </section>
  `;
}

function renderMetricCard(metric) {
  return `
    <article class="metric-card metric-card--${escapeHtml(metric.tone)}">
      <p class="metric-card__label">${escapeHtml(metric.label)}</p>
      <strong class="metric-card__value">${escapeHtml(metric.value)}</strong>
      <p class="metric-card__helper">${escapeHtml(metric.helper)}</p>
    </article>
  `;
}

function renderFieldError(message) {
  if (!message) {
    return "";
  }

  return `<span class="form-field__error">${escapeHtml(message)}</span>`;
}

function renderCsrfField(csrfToken = "") {
  return `<input type="hidden" name="csrfToken" value="${escapeHtml(csrfToken)}" />`;
}

function renderInteresesFilterControls(filters) {
  const categoryOptions = [
    `<option value="">Todas las categorias</option>`,
    ...filters.availableCategories.map(
      (category) =>
        `<option value="${escapeHtml(category)}"${
          filters.category === category ? " selected" : ""
        }>${escapeHtml(category)}</option>`,
    ),
  ].join("");

  return `
    <form class="toolbar-filters" id="intereses-filters" autocomplete="off">
      <label class="form-field form-field--compact">
        <span class="form-field__label">Fecha inicial</span>
        <input type="date" name="startDate" value="${escapeHtml(filters.startDate)}" />
      </label>
      <label class="form-field form-field--compact">
        <span class="form-field__label">Fecha final</span>
        <input type="date" name="endDate" value="${escapeHtml(filters.endDate)}" />
      </label>
      <label class="form-field form-field--compact">
        <span class="form-field__label">Categoria</span>
        <select name="category">${categoryOptions}</select>
      </label>
      <button class="button button--primary" type="submit">Filtrar periodo</button>
    </form>
  `;
}

function renderInterestSummaryCards(summary) {
  return `
    <section class="metrics-grid metrics-grid--interests" id="intereses-summary">
      <article class="metric-card metric-card--primary">
        <p class="metric-card__label">Total consultas</p>
        <strong class="metric-card__value" data-summary="totalConsultas">${escapeHtml(summary.totalConsultas)}</strong>
        <p class="metric-card__helper">Eventos de interes registrados por el bot en el periodo filtrado.</p>
      </article>
      <article class="metric-card metric-card--primary">
        <p class="metric-card__label">Conversion estimada</p>
        <strong class="metric-card__value" data-summary="tasaResolucionLabel">${escapeHtml(summary.tasaResolucionLabel)}</strong>
        <p class="metric-card__helper">Clientes con intereses registrados que terminaron en una venta.</p>
      </article>
      <article class="metric-card metric-card--primary">
        <p class="metric-card__label">Pico de actividad</p>
        <strong class="metric-card__value metric-card__value--sm" data-summary="picoActividad">${escapeHtml(summary.picoActividad)}</strong>
        <p class="metric-card__helper">Momento con mayor volumen de consultas dentro del rango filtrado.</p>
      </article>
    </section>
  `;
}

function renderInterestChartCard({ title, subtitle, chartId, legendId, fallbackMessage }) {
  return `
    <section class="panel-card chart-card">
      <div class="section-heading">
        <div>
          <p class="section-heading__eyebrow">Analitica</p>
          <h2 class="section-heading__title">${escapeHtml(title)}</h2>
        </div>
        <p class="section-heading__text">${escapeHtml(subtitle)}</p>
      </div>
      <div class="chart-card__body">
        <div class="chart-surface" id="${escapeHtml(chartId)}" role="img" aria-label="${escapeHtml(title)}">
          <p class="chart-empty">${escapeHtml(fallbackMessage)}</p>
        </div>
        <div class="chart-legend" id="${escapeHtml(legendId)}"></div>
      </div>
    </section>
  `;
}

function renderInteresesModule(dashboardData) {
  return `
    <section class="hero-card hero-card--stacked">
      <div class="hero-card__header">
        <div>
          <span class="hero-card__badge">Modulo analítico</span>
          <h2>Gestion de intereses</h2>
          <p>
            Estadísticas en tiempo real sobre consultas registradas por el bot. El modulo
            usa la tabla \`intereses\` como fuente principal y cruza clientes, artículos y ventas
            para construir indicadores utiles para el equipo administrativo.
          </p>
        </div>
        ${renderInteresesFilterControls(dashboardData.filters)}
      </div>
    </section>

    ${renderInterestSummaryCards(dashboardData.summary)}

    <section class="admin-grid admin-grid--two">
      ${renderInterestChartCard({
        title: "Distribución por categorías",
        subtitle: "Comparativo de intereses agrupados por categoría del catalogo.",
        chartId: "chart-interest-categories",
        legendId: "legend-interest-categories",
        fallbackMessage: "No hay datos para construir la distribución por categorías.",
      })}
      ${renderInterestChartCard({
        title: "Top 5 consultas más frecuentes",
        subtitle: "Términos y productos con mayor volumen dentro del periodo seleccionado.",
        chartId: "chart-interest-top-terms",
        legendId: "legend-interest-top-terms",
        fallbackMessage: "No hay datos para el ranking de consultas.",
      })}
    </section>

    <section class="admin-grid admin-grid--two">
      ${renderInterestChartCard({
        title: "Tendencia temporal de consultas",
        subtitle: "Evolución diaria del número de intereses registrados en el rango filtrado.",
        chartId: "chart-interest-temporal",
        legendId: "legend-interest-temporal",
        fallbackMessage: "No hay datos para construir la tendencia temporal.",
      })}
      ${renderInterestChartCard({
        title: "Volumen por usuario",
        subtitle: "Clientes con mayor actividad de consulta en el periodo seleccionado.",
        chartId: "chart-interest-top-users",
        legendId: "legend-interest-top-users",
        fallbackMessage: "No hay datos para construir el ranking por usuario.",
      })}
    </section>

    <script id="intereses-dashboard-data" type="application/json">${escapeJsonForHtml(
      dashboardData,
    )}</script>
    <script src="/static/admin/intereses.js"></script>
  `;
}

function renderArticuloForm({
  formMode,
  values,
  errors,
  categories,
  states,
  activeSearch = "",
  csrfToken = "",
}) {
  const isEditing = formMode === "edit";
  const action = isEditing
    ? `/admin/articulos/${values.id}/update`
    : "/admin/articulos/new";
  const title = isEditing ? "Editar artículo" : "Crear artículo";
  const subtitle = isEditing
    ? "Actualiza el catalogo sin salir del panel."
    : "Agrega un nuevo artículo con la información base que consume el bot.";

  const categoryOptions = categories
    .map((category) => {
      const selected = values.categoria === category ? " selected" : "";
      return `<option value="${escapeHtml(category)}"${selected}>${escapeHtml(category)}</option>`;
    })
    .join("");

  const stateOptions = states
    .map((state) => {
      const selected = values.estado === state ? " selected" : "";
      return `<option value="${escapeHtml(state)}"${selected}>${escapeHtml(state)}</option>`;
    })
    .join("");

  return `
    <section class="panel-card">
      <div class="section-heading">
        <div>
          <p class="section-heading__eyebrow">Formulario operativo</p>
          <h2 class="section-heading__title">${title}</h2>
        </div>
        <p class="section-heading__text">${escapeHtml(subtitle)}</p>
      </div>

      <form method="post" action="${action}" class="admin-form">
        ${renderCsrfField(csrfToken)}
        <input type="hidden" name="search" value="${escapeHtml(activeSearch)}" />
        <div class="form-grid">
          <label class="form-field">
            <span class="form-field__label">Referencia</span>
            <input name="referencia" value="${escapeHtml(values.referencia || "")}" maxlength="50" required />
            ${renderFieldError(errors.referencia)}
          </label>

          <label class="form-field">
            <span class="form-field__label">Nombre</span>
            <input name="nombre" value="${escapeHtml(values.nombre || "")}" maxlength="150" required />
            ${renderFieldError(errors.nombre)}
          </label>

          <label class="form-field">
            <span class="form-field__label">Marca</span>
            <input name="marca" value="${escapeHtml(values.marca || "")}" maxlength="100" />
            ${renderFieldError(errors.marca)}
          </label>

          <label class="form-field">
            <span class="form-field__label">Categoría</span>
            <select name="categoria" required>
              <option value="">Selecciona una categoría</option>
              ${categoryOptions}
            </select>
            ${renderFieldError(errors.categoria)}
          </label>

          <label class="form-field">
            <span class="form-field__label">Estado</span>
            <select name="estado">
              ${stateOptions}
            </select>
          </label>

          <label class="form-field">
            <span class="form-field__label">Precio</span>
            <input name="precio" value="${escapeHtml(values.precio || "")}" inputmode="decimal" required />
            ${renderFieldError(errors.precio)}
          </label>

          <label class="form-field form-field--full">
            <span class="form-field__label">Descripcion</span>
            <textarea name="descripcion" rows="4">${escapeHtml(values.descripcion || "")}</textarea>
            ${renderFieldError(errors.descripcion)}
          </label>

          <label class="form-field">
            <span class="form-field__label">Imagen 1 URL</span>
            <input name="imagen1Url" value="${escapeHtml(values.imagen1Url || "")}" />
            ${renderFieldError(errors.imagen1Url)}
          </label>

          <label class="form-field">
            <span class="form-field__label">Imagen 2 URL</span>
            <input name="imagen2Url" value="${escapeHtml(values.imagen2Url || "")}" />
            ${renderFieldError(errors.imagen2Url)}
          </label>
        </div>

        <div class="form-actions">
          <button class="button button--primary" type="submit">
            ${isEditing ? "Guardar cambios" : "Crear articulo"}
          </button>
          <a class="button button--secondary" href="/admin/articulos">Limpiar formulario</a>
        </div>
      </form>
    </section>
  `;
}

function renderArticuloRows(articulos, activeSearch, csrfToken) {
  if (!articulos.length) {
    return `
      <tr>
        <td colspan="6">
          <div class="empty-state">
            <strong>Sin resultados</strong>
            <p>No encontramos artículos para el filtro actual.</p>
          </div>
        </td>
      </tr>
    `;
  }

  return articulos
    .map(
      (articulo) => `
        <tr>
          <td>${escapeHtml(articulo.referencia || "-")}</td>
          <td>
            <strong>${escapeHtml(articulo.nombre)}</strong>
            <span class="table-cell__sub">${escapeHtml(articulo.marca || "Sin marca")}</span>
          </td>
          <td>${escapeHtml(articulo.categoria || "Sin categoría")}</td>
          <td>${formatCurrency(articulo.precio)}</td>
          <td><span class="status-chip status-chip--primary">${escapeHtml(articulo.estado || "Pendiente")}</span></td>
          <td>
            <div class="table-actions">
              <a class="inline-link" href="/admin/articulos?edit=${articulo.id}&search=${encodeURIComponent(activeSearch)}">Editar</a>
              <form method="post" action="/admin/articulos/${articulo.id}/delete" onsubmit="return confirm('Se eliminara el artículo seleccionado.');">
                ${renderCsrfField(csrfToken)}
                <input type="hidden" name="search" value="${escapeHtml(activeSearch)}" />
                <button class="button-link button-link--danger" type="submit">Eliminar</button>
              </form>
            </div>
          </td>
        </tr>
      `,
    )
    .join("");
}

function renderArticuloModule({
  articulos,
  overview,
  formMode,
  formValues,
  formErrors,
  notice,
  activeSearch,
  csrfToken,
}) {
  const topCategoryMarkup = overview.topCategories.length
    ? overview.topCategories
        .map(
          (item) => `
            <div class="mini-stat">
              <strong>${escapeHtml(item.categoria)}</strong>
              <span>${item.total} articulo(s)</span>
            </div>
          `,
        )
        .join("")
    : `<div class="mini-stat"><strong>Sin datos</strong><span>No hay categorías registradas aún.</span></div>`;

  return `
    ${renderNotice(notice)}
    <section class="panel-card">
      <div class="section-heading">
        <div>
          <p class="section-heading__eyebrow">Categorías activas</p>
          <h2 class="section-heading__title">Distribución del catálogo</h2>
        </div>
        <p class="section-heading__text">${overview.articleCount} artículos registrados en ${overview.categoryCount} categorías.</p>
      </div>
      <div class="mini-stat-grid">
        ${topCategoryMarkup}
      </div>
    </section>

    <section class="panel-card">
      <div class="section-heading">
        <div>
          <p class="section-heading__eyebrow">Listado operativo</p>
          <h2 class="section-heading__title">Artículos registrados</h2>
        </div>
        <form class="toolbar-search" method="get" action="/admin/articulos">
          <input type="text" name="search" value="${escapeHtml(activeSearch)}" placeholder="Buscar por referencia, nombre, categoría o marca" />
          <button class="button button--primary" type="submit">Buscar</button>
        </form>
      </div>

      <div class="table-wrapper">
        <table class="admin-table">
          <thead>
            <tr>
              <th>Referencia</th>
              <th>Artículo</th>
              <th>Categoría</th>
              <th>Precio</th>
              <th>Estado</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            ${renderArticuloRows(articulos, activeSearch, csrfToken)}
          </tbody>
        </table>
      </div>
    </section>

    ${renderArticuloForm({
      formMode,
      values: formValues,
      errors: formErrors,
      categories: overview.categories,
      states: overview.states,
      activeSearch,
      csrfToken,
    })}
  `;
}

function renderDashboardSections(dashboardData) {
  const metricsMarkup = dashboardData.metrics.map(renderMetricCard).join("");

  return `
    <section class="admin-section">
      <div class="section-heading">
        <div>
          <p class="section-heading__eyebrow">Metricas</p>
          <h2 class="section-heading__title">Resumen operativo</h2>
        </div>
      </div>
      <div class="metrics-grid">
        ${metricsMarkup}
      </div>
    </section>
  `;
}

function getArticuloFormDefaults(articulo = null) {
  return {
    id: articulo?.id || "",
    referencia: articulo?.referencia || "",
    nombre: articulo?.nombre || "",
    descripcion: articulo?.descripcion || "",
    imagen1Url: articulo?.imagen1Url || "",
    imagen2Url: articulo?.imagen2Url || "",
    marca: articulo?.marca || "",
    categoria: articulo?.categoria || "",
    estado: articulo?.estado || "Disponible",
    precio: articulo?.precio || "",
  };
}

async function renderDashboard(req, res) {
  const dashboardData = await getDashboardMetrics();
  dashboardData.currentUser = req.adminUser;

  res.send(
    renderShell({
      activePath: req.path,
      currentUser: req.adminUser,
      pageTitle: "Dashboard administrativo",
      eyebrow: "Vista general",
      title: "Panel administrativo",
      subtitle:
        "Resumen central del sistema.",
      content: renderDashboardSections(dashboardData),
    }),
  );
}

async function renderArticulosPage(req, res) {
  const activeSearch = String(req.query.search ?? "").trim();
  const editId = Number(req.query.edit || 0);
  const overview = await getArticuloModuleOverview();
  const articulos = await listArticulos(activeSearch);
  const editingArticulo = Number.isInteger(editId) && editId > 0
    ? await getArticuloById(editId)
    : null;
  const formMode = editingArticulo ? "edit" : "create";

  res.send(
    renderShell({
      activePath: "/admin/articulos",
      currentUser: req.adminUser,
      pageTitle: "Gestion de artículos",
      eyebrow: "Modulo funcional",
      title: "Gestión de artículos",
      subtitle:
        "CRUD operativo del catálogo.",
      content: renderArticuloModule({
        articulos,
        overview,
        formMode,
        formValues: getArticuloFormDefaults(editingArticulo),
        formErrors: {},
        notice: buildStatusNotice(req.query.status),
        activeSearch,
        csrfToken: req.adminCsrfToken,
      }),
    }),
  );
}

async function renderInteresesPage(req, res) {
  const dashboardData = await getInterestDashboardData(req.query);

  res.send(
    renderShell({
      activePath: "/admin/intereses",
      currentUser: req.adminUser,
      pageTitle: "Gestión de intereses",
      eyebrow: "Modulo analítico",
      title: "Gestión de intereses",
      subtitle:
        "Panel estadístico para visualizar consultas, distribución de artículos por categoría y tendencias del comportamiento comercial.",
      content: renderInteresesModule(dashboardData),
    }),
  );
}

async function getInteresesData(req, res) {
  const dashboardData = await getInterestDashboardData(req.query);
  res.json(dashboardData);
}

async function createArticuloAction(req, res) {
  try {
    await createArticulo(req.body);
    res.redirect("/admin/articulos?status=created");
  } catch (error) {
    const overview = await getArticuloModuleOverview();
    const articulos = await listArticulos(String(req.body.search ?? "").trim());
    const formValues = {
      ...getArticuloFormDefaults(),
      ...req.body,
      imagen1Url: req.body.imagen1Url || "",
      imagen2Url: req.body.imagen2Url || "",
    };

    res.status(400).send(
      renderShell({
        activePath: "/admin/articulos",
        currentUser: req.adminUser,
        pageTitle: "Gestión de artículos",
        eyebrow: "Modulo funcional",
        title: "Gestión de artículos",
        subtitle:
          "Corrige los campos marcados para completar la creación del artículo.",
        content: renderArticuloModule({
          articulos,
          overview,
          formMode: "create",
          formValues,
          formErrors: error.details?.errors || {},
          notice: {
            tone: "danger",
            title: "No pudimos crear el artículo",
            description:
              error.details?.errors
                ? "Revisa los campos del formulario e intenta nuevamente."
                : "Ocurrió un error inesperado guardando el registro.",
          },
          activeSearch: String(req.body.search ?? "").trim(),
          csrfToken: req.adminCsrfToken,
        }),
      }),
    );
  }
}

async function updateArticuloAction(req, res) {
  const articuloId = Number(req.params.id);

  if (!articuloId) {
    res.redirect("/admin/articulos");
    return;
  }

  try {
    await updateArticulo(articuloId, req.body);
    res.redirect(`/admin/articulos?status=updated&edit=${articuloId}`);
  } catch (error) {
    const overview = await getArticuloModuleOverview();
    const articulos = await listArticulos(String(req.body.search ?? "").trim());
    const formValues = {
      ...getArticuloFormDefaults(),
      id: articuloId,
      ...req.body,
      imagen1Url: req.body.imagen1Url || "",
      imagen2Url: req.body.imagen2Url || "",
    };

    res.status(400).send(
      renderShell({
        activePath: "/admin/articulos",
        currentUser: req.adminUser,
        pageTitle: "Gestión de artículos",
        eyebrow: "Modulo funcional",
        title: "Gestión de artículos",
        subtitle:
          "Corrige los campos marcados para completar la actualización del artículo.",
        content: renderArticuloModule({
          articulos,
          overview,
          formMode: "edit",
          formValues,
          formErrors: error.details?.errors || {},
          notice: {
            tone: "danger",
            title: "No pudimos actualizar el artículo",
            description:
              error.details?.errors
                ? "Revisa los campos del formulario e intenta nuevamente."
                : "Ocurrió un error inesperado actualizando el registro.",
          },
          activeSearch: String(req.body.search ?? "").trim(),
          csrfToken: req.adminCsrfToken,
        }),
      }),
    );
  }
}

async function deleteArticuloAction(req, res) {
  const articuloId = Number(req.params.id);

  if (articuloId) {
    await deleteArticulo(articuloId);
  }

  const search = String(req.body.search ?? "").trim();
  const suffix = search ? `&search=${encodeURIComponent(search)}` : "";
  res.redirect(`/admin/articulos?status=deleted${suffix}`);
}

module.exports = {
  renderDashboard,
  renderArticulosPage,
  createArticuloAction,
  updateArticuloAction,
  deleteArticuloAction,
  renderInteresesPage,
  getInteresesData,
};
