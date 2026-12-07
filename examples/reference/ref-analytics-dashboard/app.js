/* ==========================================================================
   Analytics dashboard behaviour
   Wires KPI tile sparklines, the theme-aware ECharts heatmap, and reader notes.
   ========================================================================== */
(function () {
  "use strict";

  function heatmapOption() {
    const h = window.DASH.heatmap;
    const c = (name) => (window.Kit && Kit.libs ? Kit.libs.color(name) : "");
    const colors = [c("--soft"), c("--s1"), c("--warn"), c("--bad")].filter(Boolean);
    return {
      height: 340,
      xLabel: "Day / UTC",
      tooltip: {
        trigger: "item",
        formatter: (p) => {
          const [xi, yi, v] = p.value;
          return `<b>${h.days[yi]} · ${h.hours[xi]} UTC</b><br>5xx error rate: <b>${Number(v).toFixed(3)}%</b>`;
        },
      },
      grid: { top: 18, right: 16, bottom: 56, left: 48, containLabel: false },
      xAxis: { type: "category", data: h.hours, splitArea: { show: false } },
      yAxis: { type: "category", data: h.days, splitArea: { show: false } },
      visualMap: {
        min: 0.015,
        max: 0.175,
        calculable: false,
        orient: "horizontal",
        left: "center",
        bottom: 6,
        itemWidth: 12,
        itemHeight: 150,
        formatter: (v) => `${Number(v).toFixed(2)}%`,
        ...(colors.length >= 2 ? { inRange: { color: colors } } : {}),
      },
      series: [
        {
          name: "5xx rate (%)",
          type: "heatmap",
          data: h.cells,
          itemStyle: { borderRadius: 4, borderWidth: 2, borderColor: c("--panel") || "transparent" },
          emphasis: { itemStyle: { shadowBlur: 8, shadowColor: "rgba(0,0,0,0.22)" } },
        },
      ],
    };
  }

  document.addEventListener("kit:ready", () => {
    const D = window.DASH;
    if (!D) return;

    // 1. Render KPI tile sparklines using built-in zero-dependency SVG charts
    document.querySelectorAll("[data-spark]").forEach((el) => {
      const values = D.sparks && D.sparks[el.dataset.spark];
      if (values && Kit.chart && Kit.chart.spark) {
        Kit.chart.spark(el, { values, height: 34 });
      }
    });

    // 2. Render theme-aware Apache ECharts Heatmap and refresh its ramp on theme/style change
    const heatEl = document.getElementById("chart-heatmap");
    let heatChart = null;
    if (heatEl && Kit.chart && Kit.chart.echarts) {
      heatChart = Kit.chart.echarts(heatEl, heatmapOption());
      const syncHeatmap = () => {
        if (!heatChart) return;
        setTimeout(() => heatChart.update(heatmapOption()), 20);
      };
      document.addEventListener("kit:theme", syncHeatmap);
      document.addEventListener("kit:style", syncHeatmap);
    }

    // 3. Wire saved reader notes thread
    const commentsEl = document.getElementById("dash-comments");
    if (commentsEl && Kit.comments) {
      Kit.comments(commentsEl, {
        key: "q4-telemetry-notes",
        placeholder: "Flag an anomaly, ask about an endpoint, or note a follow-up action…",
      });
    }
  });
})();
