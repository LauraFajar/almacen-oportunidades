(function interesesDashboard() {
  const dataElement = document.getElementById("intereses-dashboard-data");
  const filtersForm = document.getElementById("intereses-filters");

  if (!dataElement || !filtersForm) {
    return;
  }

  const state = {
    data: JSON.parse(dataElement.textContent || "{}"),
    controller: null,
  };

  const palette = ["#325BC2", "#4D73D9", "#94A7F4", "#7A7F91", "#A9B9EE", "#274A9B"];

  function setSummaryValue(name, value) {
    const element = document.querySelector(`[data-summary="${name}"]`);
    if (element) {
      element.textContent = value;
    }
  }

  function renderLegend(containerId, items, formatter) {
    const container = document.getElementById(containerId);

    if (!container) {
      return;
    }

    if (!items.length) {
      container.innerHTML = '<p class="chart-empty">Sin datos para el filtro seleccionado.</p>';
      return;
    }

    container.innerHTML = items
      .map(
        (item, index) => `
          <div class="chart-legend__item">
            <span class="chart-legend__swatch" style="background:${palette[index % palette.length]}"></span>
            <span>${item.label}</span>
            <strong>${formatter(item)}</strong>
          </div>
        `,
      )
      .join("");
  }

  function renderDonutChart(containerId, items) {
    const container = document.getElementById(containerId);

    if (!container) {
      return;
    }

    const total = items.reduce((sum, item) => sum + item.value, 0);

    if (!items.length || total === 0) {
      container.innerHTML = '<p class="chart-empty">Sin datos para construir este grafico.</p>';
      return;
    }

    const radius = 66;
    const circumference = 2 * Math.PI * radius;
    let offset = 0;

    const segments = items
      .map((item, index) => {
        const segment = (item.value / total) * circumference;
        const circle = `
          <circle
            cx="90"
            cy="90"
            r="${radius}"
            fill="transparent"
            stroke="${palette[index % palette.length]}"
            stroke-width="26"
            stroke-dasharray="${segment} ${circumference - segment}"
            stroke-dashoffset="${-offset}"
            transform="rotate(-90 90 90)"
          ></circle>
        `;
        offset += segment;
        return circle;
      })
      .join("");

    container.innerHTML = `
      <svg viewBox="0 0 180 180" class="chart-svg chart-svg--donut" aria-hidden="true">
        <circle cx="90" cy="90" r="${radius}" fill="transparent" stroke="#E4E7F0" stroke-width="26"></circle>
        ${segments}
        <text x="90" y="84" text-anchor="middle" class="chart-svg__center">${Math.round((items[0]?.value || 0) / total * 100)}%</text>
        <text x="90" y="108" text-anchor="middle" class="chart-svg__subcenter">principal</text>
      </svg>
    `;

    renderLegend("legend-interest-categories", items, (item) => `${item.value}`);
  }

  function renderBarChart(containerId, legendId, items) {
    const container = document.getElementById(containerId);

    if (!container) {
      return;
    }

    if (!items.length) {
      container.innerHTML = '<p class="chart-empty">Sin datos para construir este grafico.</p>';
      const legend = document.getElementById(legendId);
      if (legend) legend.innerHTML = "";
      return;
    }

    const maxValue = Math.max(...items.map((item) => item.value), 1);
    const rowHeight = 36;
    const height = items.length * rowHeight + 24;

    const bars = items
      .map((item, index) => {
        const width = 220 * (item.value / maxValue);
        const y = index * rowHeight + 12;

        return `
          <text x="0" y="${y + 12}" class="chart-svg__label">${item.label}</text>
          <rect x="150" y="${y}" width="${width}" height="16" rx="8" fill="${palette[index % palette.length]}"></rect>
          <text x="${150 + width + 8}" y="${y + 12}" class="chart-svg__value">${item.value}</text>
        `;
      })
      .join("");

    container.innerHTML = `
      <svg viewBox="0 0 420 ${height}" class="chart-svg chart-svg--bars" aria-hidden="true">
        ${bars}
      </svg>
    `;

    renderLegend(legendId, items, (item) => `${item.value}`);
  }

  function renderLineChart(containerId, legendId, items) {
    const container = document.getElementById(containerId);

    if (!container) {
      return;
    }

    if (!items.length) {
      container.innerHTML = '<p class="chart-empty">Sin datos para construir este grafico.</p>';
      const legend = document.getElementById(legendId);
      if (legend) legend.innerHTML = "";
      return;
    }

    const width = 520;
    const height = 220;
    const padding = 36;
    const maxValue = Math.max(...items.map((item) => item.value), 1);
    const stepX = items.length > 1 ? (width - padding * 2) / (items.length - 1) : 0;

    const points = items
      .map((item, index) => {
        const x = padding + index * stepX;
        const y = height - padding - ((height - padding * 2) * item.value) / maxValue;
        return { x, y, label: item.label, value: item.value };
      });

    const polyline = points.map((point) => `${point.x},${point.y}`).join(" ");
    const dots = points
      .map(
        (point) => `
          <circle cx="${point.x}" cy="${point.y}" r="5" fill="#325BC2"></circle>
          <text x="${point.x}" y="${height - 10}" text-anchor="middle" class="chart-svg__axis">${point.label.slice(5)}</text>
        `,
      )
      .join("");

    container.innerHTML = `
      <svg viewBox="0 0 ${width} ${height}" class="chart-svg chart-svg--line" aria-hidden="true">
        <line x1="${padding}" y1="${height - padding}" x2="${width - padding}" y2="${height - padding}" stroke="#C8CFDF" stroke-width="2"></line>
        <line x1="${padding}" y1="${padding}" x2="${padding}" y2="${height - padding}" stroke="#C8CFDF" stroke-width="2"></line>
        <polyline points="${polyline}" fill="none" stroke="#325BC2" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"></polyline>
        ${dots}
      </svg>
    `;

    renderLegend(legendId, items, (item) => `${item.label}: ${item.value}`);
  }

  function renderDashboard(data) {
    state.data = data;
    setSummaryValue("totalConsultas", data.summary.totalConsultas);
    setSummaryValue("tasaResolucionLabel", data.summary.tasaResolucionLabel);
    setSummaryValue("picoActividad", data.summary.picoActividad);

    renderDonutChart("chart-interest-categories", data.charts.categories || []);
    renderBarChart("chart-interest-top-terms", "legend-interest-top-terms", data.charts.topTerms || []);
    renderLineChart("chart-interest-temporal", "legend-interest-temporal", data.charts.temporal || []);
    renderBarChart("chart-interest-top-users", "legend-interest-top-users", data.charts.topUsers || []);
  }

  async function refreshDashboard() {
    const formData = new FormData(filtersForm);
    const params = new URLSearchParams();

    for (const [key, value] of formData.entries()) {
      if (String(value || "").trim()) {
        params.set(key, value);
      }
    }

    if (state.controller) {
      state.controller.abort();
    }

    state.controller = new AbortController();

    const response = await fetch(`/admin/intereses/data?${params.toString()}`, {
      signal: state.controller.signal,
      headers: {
        "X-Requested-With": "fetch",
      },
    });

    if (!response.ok) {
      throw new Error("No se pudo actualizar el dashboard.");
    }

    const data = await response.json();
    renderDashboard(data);
  }

  let debounceTimer = null;
  function scheduleRefresh() {
    window.clearTimeout(debounceTimer);
    debounceTimer = window.setTimeout(() => {
      refreshDashboard().catch(console.error);
    }, 220);
  }

  filtersForm.addEventListener("submit", (event) => {
    event.preventDefault();
    refreshDashboard().catch(console.error);
  });

  filtersForm.addEventListener("change", scheduleRefresh);

  renderDashboard(state.data);
})();
