import Chart from "./chart.js";

const AMBER = "#d97706";
const PALETTE = ["#d97706", "#f59e0b", "#fbbf24", "#fcd34d", "#92400e", "#b45309"];
const charts = {};
function destroyIfExists(id) { if (charts[id]) { charts[id].destroy(); delete charts[id]; } }
function rp(n) { return "Rp " + Number(n || 0).toLocaleString("id-ID"); }

function chartPendapatan(rk) {
  destroyIfExists("chart-pendapatan");
  const canvas = document.getElementById("chart-pendapatan");
  if (!canvas) return;
  charts["chart-pendapatan"] = new Chart(canvas, {
    type: "bar",
    data: {
      labels: rk.rows.map((x) => x.periode),
      datasets: [
        { label: "Pemasukan (Rp)", data: rk.rows.map((x) => Number(x.omzet || 0)), backgroundColor: AMBER, borderRadius: 4, yAxisID: "y" },
        { label: "Jumlah transaksi", data: rk.rows.map((x) => Number(x.jumlah || 0)), type: "line", borderColor: "#1c1917", backgroundColor: "transparent", borderWidth: 2, pointRadius: 3, tension: 0.3, yAxisID: "y1" },
      ],
    },
    options: {
      responsive: true,
      plugins: { legend: { position: "bottom" }, tooltip: { callbacks: { label: (c) => c.dataset.label.includes("Rp") ? rp(c.parsed.y) : `${c.dataset.label}: ${c.parsed.y}` } } },
      scales: {
        y: { beginAtZero: true, position: "left", ticks: { callback: (v) => "Rp " + Number(v).toLocaleString("id-ID") }, title: { display: true, text: "Pemasukan" } },
        y1: { beginAtZero: true, position: "right", grid: { drawOnChartArea: false }, ticks: { precision: 0 }, title: { display: true, text: "Transaksi" } },
      },
    },
  });
}

function chartBookingCapster(rb) {
  destroyIfExists("chart-booking-capster");
  const canvas = document.getElementById("chart-booking-capster");
  if (!canvas) return;
  const statuses = ["menunggu", "dikonfirmasi", "selesai", "batal"];
  const capsters = [...new Set(rb.rows.map((x) => x.capster))];
  const colors = { menunggu: "#fbbf24", dikonfirmasi: "#3b82f6", selesai: "#10b981", batal: "#ef4444" };
  const datasets = statuses.map((st) => ({
    label: st,
    data: capsters.map((c) => rb.rows.filter((r) => r.capster === c && r.status === st).reduce((t, r) => t + r.jumlah, 0)),
    backgroundColor: colors[st], borderRadius: 3,
  }));
  charts["chart-booking-capster"] = new Chart(canvas, {
    type: "bar",
    data: { labels: capsters, datasets },
    options: { responsive: true, plugins: { legend: { position: "bottom" } }, scales: { x: { stacked: true }, y: { stacked: true, beginAtZero: true, ticks: { precision: 0 } } } },
  });
}

function chartMetode(tr) {
  destroyIfExists("chart-metode");
  const canvas = document.getElementById("chart-metode");
  if (!canvas) return;
  const r = tr.ringkasan || {};
  const data = [
    { label: "Tunai", val: Number(r.tunai || 0) },
    { label: "QRIS", val: Number(r.qris || 0) },
    { label: "Online", val: Number(r.online || 0) },
  ].filter((x) => x.val > 0);
  if (!data.length) { canvas.outerHTML = '<p class="mut" id="chart-metode">Belum ada transaksi berhasil.</p>'; return; }
  charts["chart-metode"] = new Chart(canvas, {
    type: "doughnut",
    data: { labels: data.map((x) => x.label), datasets: [{ data: data.map((x) => x.val), backgroundColor: PALETTE, borderWidth: 2, borderColor: "#fff" }] },
    options: { responsive: true, plugins: { legend: { position: "bottom" }, tooltip: { callbacks: { label: (c) => `${c.label}: ${rp(c.parsed)}` } } } },
  });
}

window.renderRekapCharts = function (rk, tr, rb) {
  const host = document.getElementById("rekap");
  if (!host) return;
  if (!document.getElementById("rekap-charts")) {
    const block = document.createElement("div");
    block.id = "rekap-charts";
    block.className = "rekap-charts";
    block.innerHTML = `
      <div class="chart-box"><h3>Grafik pemasukan</h3><canvas id="chart-pendapatan" height="140"></canvas></div>
      <div class="chart-box"><h3>Booking per capster</h3><canvas id="chart-booking-capster" height="140"></canvas></div>
      <div class="chart-box"><h3>Metode pembayaran</h3><canvas id="chart-metode" height="140"></canvas></div>`;
    host.appendChild(block);
  }
  if (rk && rk.rows) chartPendapatan(rk);
  if (rb && rb.rows) chartBookingCapster(rb);
  if (tr && tr.ringkasan) chartMetode(tr);
};
console.log("[karua] dashboard-charts.js siap");
