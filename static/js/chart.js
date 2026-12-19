// Dashboard logic: overview (map + list) + per-district detail panel.

const state = { overview: [], filter: 'all', sort: 'name', selected: null };

const listEl = document.getElementById('district-list');
const mapGrid = document.getElementById('map-grid');
const mapLoading = document.getElementById('map-loading');
const searchEl = document.getElementById('search');
const logConsole = document.getElementById('log-console');
const detailPanel = document.getElementById('detail-panel');
const riseAlert = document.getElementById('rise-alert');
let chartInstance = null;

const TIER_RANK = { critical: 0, watch: 1, normal: 2, no_data: 3 };
const TIER_CLASS = { critical: 'dot-critical', watch: 'dot-watch', normal: 'dot-normal', no_data: 'dot-nodata' };

function log(stage) {
  const ts = new Date().toISOString().split('T')[1].slice(0, 8);
  logConsole.textContent += `[${ts}] ${stage}\n`;
  logConsole.scrollTop = logConsole.scrollHeight;
}

function setTelemetry(t) {
  document.getElementById('tel-version').textContent = t.model_version;
  document.getElementById('tel-env').textContent = t.env;
  document.getElementById('tel-ms').textContent = t.inference_ms;
  document.getElementById('tel-wh').textContent = `${t.input_window}d / ${t.output_horizon}d`;
  document.getElementById('tel-status').textContent = t.status;
}

function visibleRows() {
  const q = searchEl.value.trim().toLowerCase();
  let rows = state.overview.filter(r => !q || r.district.toLowerCase().includes(q));
  if (state.filter === 'critical') rows = rows.filter(r => r.tier === 'critical');
  rows = [...rows].sort((a, b) => {
    if (state.sort === 'risk') return TIER_RANK[a.tier] - TIER_RANK[b.tier];
    return a.district.localeCompare(b.district);
  });
  return rows;
}

function renderCounts(counts) {
  document.getElementById('count-normal').textContent = counts.normal || 0;
  document.getElementById('count-watch').textContent = counts.watch || 0;
  document.getElementById('count-critical').textContent = counts.critical || 0;
}

function renderList() {
  const rows = visibleRows();
  listEl.innerHTML = rows.map(r => `
    <button class="list-row ${TIER_CLASS[r.tier]} ${state.selected === r.district ? 'list-row-active' : ''}" data-district="${r.district}">
      <span class="font-mono text-xs text-dim">#${r.id}</span>
      <span class="flex-1 text-left px-2 truncate">${r.district}</span>
      <span class="font-mono text-xs">${r.forecast_mean ?? '-'}</span>
    </button>`).join('');
  listEl.querySelectorAll('[data-district]').forEach(btn =>
    btn.addEventListener('click', () => selectDistrict(btn.dataset.district)));
}

function renderMap() {
  const rows = visibleRows();
  const maxVal = Math.max(1, ...rows.map(r => r.forecast_mean || 0));
  mapGrid.innerHTML = rows.map(r => {
    const size = 14 + Math.round(((r.forecast_mean || 0) / maxVal) * 34);
    return `<button class="map-dot ${TIER_CLASS[r.tier]} ${state.selected === r.district ? 'map-dot-active' : ''}"
              style="width:${size}px;height:${size}px" data-district="${r.district}" title="${r.district}"></button>`;
  }).join('');
  mapGrid.querySelectorAll('[data-district]').forEach(btn =>
    btn.addEventListener('click', () => selectDistrict(btn.dataset.district)));
}

function renderAll() {
  renderList();
  renderMap();
}

async function loadOverview() {
  log('stage=overview_fetch');
  const res = await fetch('/api/overview');
  const data = await res.json();
  if (data.status !== 'OK') { log(`stage=overview_error detail=${data.detail}`); return; }
  state.overview = data.districts;
  renderCounts(data.counts);
  renderAll();
  document.getElementById('updated-time').textContent =
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  mapLoading.classList.add('hidden');
  mapGrid.classList.remove('hidden');
  log(`stage=overview_render districts=${state.overview.length}`);
}

function renderChart(observed, forecast) {
  const labels = [...observed.map(o => o.date), ...forecast.map(f => f.date)];
  const observedSeries = [...observed.map(o => o.admissions), ...Array(forecast.length).fill(null)];
  const forecastSeries = [...Array(observed.length - 1).fill(null),
                           observed[observed.length - 1].admissions,
                           ...forecast.map(f => f.admissions)];
  if (chartInstance) chartInstance.destroy();
  chartInstance = new Chart(document.getElementById('forecast-chart'), {
    type: 'line',
    data: {
      labels,
      datasets: [
        { label: 'observed', data: observedSeries, borderColor: '#8fa888', backgroundColor: '#8fa888', pointRadius: 1, tension: 0.1 },
        { label: 'forecast', data: forecastSeries, borderColor: '#c9a227', backgroundColor: '#c9a227', borderDash: [4, 3],
          pointRadius: (ctx) => (ctx.dataIndex >= observed.length - 1 ? 3 : 0), tension: 0.1 },
      ],
    },
    options: {
      responsive: true,
      plugins: { legend: { labels: { color: '#8a978f', font: { family: 'JetBrains Mono', size: 9 } } } },
      scales: {
        x: { ticks: { color: '#8a978f', font: { size: 8 }, maxRotation: 60 }, grid: { color: '#27362f' } },
        y: { ticks: { color: '#8a978f', font: { size: 9 } }, grid: { color: '#27362f' } },
      },
    },
  });
}

function renderCells(forecast, trailingMean) {
  const cellsEl = document.getElementById('forecast-cells');
  cellsEl.innerHTML = forecast.map((f, i) => {
    const up = f.admissions > trailingMean;
    return `<div class="cell ${up ? 'cell-up' : 'cell-down'}" title="${f.date}: ${f.admissions}">${i + 1}</div>`;
  }).join('');
}

function renderTable(observed, forecast) {
  const body = document.getElementById('data-table-body');
  body.innerHTML = '';
  for (const row of observed) {
    body.insertAdjacentHTML('beforeend',
      `<tr class="row-observed border-b border-hairline"><td class="py-1 pr-4">${row.date}</td><td class="py-1 pr-4">obs</td><td class="py-1 text-right">${row.admissions}</td></tr>`);
  }
  for (const row of forecast) {
    body.insertAdjacentHTML('beforeend',
      `<tr class="row-forecast border-b border-hairline"><td class="py-1 pr-4">${row.date}</td><td class="py-1 pr-4">fcst</td><td class="py-1 text-right">${row.admissions}</td></tr>`);
  }
}

async function selectDistrict(district) {
  state.selected = district;
  renderAll();
  detailPanel.classList.remove('hidden');
  document.getElementById('detail-id').textContent = (state.overview.find(r => r.district === district) || {}).id || '-';
  document.getElementById('detail-name').textContent = district;
  log(`stage=detail_fetch district=${district}`);

  const res = await fetch(`/api/forecast?district=${encodeURIComponent(district)}`);
  const data = await res.json();
  if (data.status !== 'OK') { log(`stage=detail_error detail=${data.detail}`); return; }

  setTelemetry(data.telemetry);
  renderChart(data.observed, data.forecast);
  renderCells(data.forecast, data.trailing_mean);
  renderTable(data.observed, data.forecast);
  document.getElementById('detail-ratio').textContent =
    `${data.forecast_mean} / ${data.trailing_mean}`;
  riseAlert.classList.toggle('hidden', !data.rise_flag);

  const savedNotes = localStorage.getItem(`notes:${district}`) || '';
  document.getElementById('notes').value = savedNotes;
  log(`stage=detail_render tier=${data.tier}`);
}

document.getElementById('detail-close').addEventListener('click', () => {
  state.selected = null;
  detailPanel.classList.add('hidden');
  renderAll();
});

document.getElementById('notes-save').addEventListener('click', () => {
  if (!state.selected) return;
  localStorage.setItem(`notes:${state.selected}`, document.getElementById('notes').value);
  log(`stage=notes_saved district=${state.selected} (browser-local only)`);
});

document.querySelectorAll('#filter-tabs .tab').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#filter-tabs .tab').forEach(b => b.classList.remove('tab-active'));
    btn.classList.add('tab-active');
    state.filter = btn.dataset.filter;
    renderAll();
  });
});

document.querySelectorAll('.sort-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.sort-btn').forEach(b => b.classList.remove('sort-active'));
    btn.classList.add('sort-active');
    state.sort = btn.dataset.sort;
    renderAll();
  });
});

searchEl.addEventListener('input', renderAll);

log('stage=init');
loadOverview();
setInterval(loadOverview, 60000); // refresh the map/list every minute, like the reference dashboard's clock
