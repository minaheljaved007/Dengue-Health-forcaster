const districtEl = document.getElementById('district');
const dateEl = document.getElementById('as-of-date');
const runBtn = document.getElementById('run-btn');
const chartLoading = document.getElementById('chart-loading');
const canvasEl = document.getElementById('forecast-chart');
const riseAlert = document.getElementById('rise-alert');
const tableBody = document.getElementById('data-table-body');
const logConsole = document.getElementById('log-console');
const infoArch = document.getElementById('info-arch');

let chartInstance = null;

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

function renderChart(observed, forecast) {
  const labels = [...observed.map(o => o.date), ...forecast.map(f => f.date)];
  const observedSeries = [...observed.map(o => o.admissions), ...Array(forecast.length).fill(null)];
  const forecastSeries = [...Array(observed.length - 1).fill(null),
                           observed[observed.length - 1].admissions,
                           ...forecast.map(f => f.admissions)];

  if (chartInstance) chartInstance.destroy();
  chartInstance = new Chart(canvasEl, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: 'observed',
          data: observedSeries,
          borderColor: '#8fa888',
          backgroundColor: '#8fa888',
          pointRadius: 2,
          tension: 0.1,
        },
        {
          label: 'forecast',
          data: forecastSeries,
          borderColor: '#c9a227',
          backgroundColor: '#c9a227',
          borderDash: [4, 3],
          pointRadius: (ctx) => (ctx.dataIndex >= observed.length - 1 ? 4 : 0),
          tension: 0.1,
        },
      ],
    },
    options: {
      responsive: true,
      plugins: { legend: { labels: { color: '#8a978f', font: { family: 'JetBrains Mono', size: 10 } } } },
      scales: {
        x: { ticks: { color: '#8a978f', font: { family: 'JetBrains Mono', size: 9 } }, grid: { color: '#27362f' } },
        y: { ticks: { color: '#8a978f', font: { family: 'JetBrains Mono', size: 9 } }, grid: { color: '#27362f' } },
      },
    },
  });
}

function renderTable(observed, forecast) {
  tableBody.innerHTML = '';
  for (const row of observed) {
    tableBody.insertAdjacentHTML('beforeend',
      `<tr class="row-observed border-b border-hairline"><td class="py-1 pr-4">${row.date}</td><td class="py-1 pr-4">observed</td><td class="py-1 text-right">${row.admissions}</td></tr>`);
  }
  for (const row of forecast) {
    tableBody.insertAdjacentHTML('beforeend',
      `<tr class="row-forecast border-b border-hairline"><td class="py-1 pr-4">${row.date}</td><td class="py-1 pr-4">forecast</td><td class="py-1 text-right">${row.admissions}</td></tr>`);
  }
}

async function runForecast() {
  const district = districtEl.value;
  const date = dateEl.value;
  if (!district) return;

  runBtn.disabled = true;
  chartLoading.classList.remove('hidden');
  canvasEl.classList.add('hidden');
  log(`stage=fetch district=${district} as_of=${date || 'latest'}`);

  try {
    const params = new URLSearchParams({ district });
    if (date) params.set('date', date);
    const res = await fetch(`/api/forecast?${params.toString()}`);
    const data = await res.json();

    if (data.status !== 'OK') {
      log(`stage=error detail=${data.detail}`);
      setTelemetry({ model_version: '-', env: '-', inference_ms: '-', input_window: '-', output_horizon: '-', status: data.status });
      return;
    }

    log(`stage=render inference_ms=${data.telemetry.inference_ms}`);
    renderChart(data.observed, data.forecast);
    renderTable(data.observed, data.forecast);
    setTelemetry(data.telemetry);
    infoArch.textContent = `${data.telemetry.model_version}`;

    riseAlert.classList.toggle('hidden', !data.rise_flag);
    canvasEl.classList.remove('hidden');
  } catch (err) {
    log(`stage=exception detail=${err}`);
  } finally {
    chartLoading.classList.add('hidden');
    runBtn.disabled = false;
  }
}

runBtn.addEventListener('click', runForecast);

// Auto-populate the date field with the most recent date available, then
// run once on load so the screen isn't empty.
(async function init() {
  log('stage=init');
  if (districtEl.options.length > 0) {
    await runForecast();
  }
})();
