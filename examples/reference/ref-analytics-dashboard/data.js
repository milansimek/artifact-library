/* ==========================================================================
   Analytics dashboard data — Beacon Gateway · Q4 2026 Service Telemetry
   Edit this file to swap in your own KPIs, ECharts options, endpoints & risks.
   All metrics below are illustrative example content for a fictional platform.
   ========================================================================== */
window.DASH = {
  // 13 weekly points for KPI tile sparklines (W40 – W52)
  sparks: {
    requests: [27.4, 28.1, 29.0, 29.8, 30.6, 31.2, 32.5, 34.1, 36.8, 35.4, 34.9, 32.0, 30.6],
    p95: [76, 74, 73, 71, 70, 68, 69, 66, 67, 65, 64, 63, 64],
    errors: [0.032, 0.034, 0.031, 0.038, 0.044, 0.049, 0.056, 0.052, 0.047, 0.043, 0.039, 0.037, 0.042],
    budget: [94, 88, 83, 77, 70, 63, 55, 49, 45, 42, 40, 38, 36],
  },

  // Combo Bar + Line chart with interactive dataZoom slider (Dec 1 – Dec 30)
  throughputChart: {
    xLabel: "Date",
    xAxis: {
      type: "category",
      data: [
        "Dec 01", "Dec 02", "Dec 03", "Dec 04", "Dec 05", "Dec 06",
        "Dec 07", "Dec 08", "Dec 09", "Dec 10", "Dec 11", "Dec 12",
        "Dec 13", "Dec 14", "Dec 15", "Dec 16", "Dec 17", "Dec 18",
        "Dec 19", "Dec 20", "Dec 21", "Dec 22", "Dec 23", "Dec 24",
        "Dec 25", "Dec 26", "Dec 27", "Dec 28", "Dec 29", "Dec 30",
      ],
    },
    yAxis: [
      { type: "value", name: "M req/day" },
      { type: "value", name: "p95 (ms)", min: 40, max: 105 },
    ],
    dataZoom: [
      { type: "inside", start: 15, end: 100 },
      { type: "slider", height: 22, bottom: 8, start: 15, end: 100 },
    ],
    series: [
      {
        name: "Requests (M)",
        type: "bar",
        barMaxWidth: 22,
        data: [
          13.2, 14.8, 15.1, 14.6, 13.9, 10.4,
          9.8, 14.4, 16.2, 15.9, 15.4, 14.8,
          11.2, 10.6, 15.8, 17.4, 16.9, 16.1,
          15.2, 11.4, 10.9, 14.7, 13.8, 11.1,
          9.2, 10.4, 10.8, 13.6, 14.2, 13.9,
        ],
      },
      {
        name: "p95 latency (ms)",
        type: "line",
        yAxisIndex: 1,
        smooth: true,
        data: [
          62, 74, 65, 64, 63, 56,
          54, 63, 88, 66, 65, 64,
          57, 55, 64, 92, 68, 65,
          63, 58, 56, 62, 61, 57,
          53, 55, 56, 61, 63, 62,
        ],
      },
    ],
  },

  // Heatmap source: day-of-week x 3-hour UTC window 5xx error rate (%)
  // Rendered via Kit.chart.echarts in app.js so visualMap colours follow kit theme tokens.
  heatmap: {
    hours: ["00h", "03h", "06h", "09h", "12h", "15h", "18h", "21h"],
    days: ["Sun", "Sat", "Fri", "Thu", "Wed", "Tue", "Mon"],
    // [hourIndex, dayIndex, errorRatePct]
    cells: [
      // Sun (0)
      [0, 0, 0.018], [1, 0, 0.015], [2, 0, 0.016], [3, 0, 0.021], [4, 0, 0.024], [5, 0, 0.022], [6, 0, 0.019], [7, 0, 0.017],
      // Sat (1)
      [0, 1, 0.020], [1, 1, 0.018], [2, 1, 0.019], [3, 1, 0.024], [4, 1, 0.028], [5, 1, 0.025], [6, 1, 0.021], [7, 1, 0.019],
      // Fri (2)
      [0, 2, 0.024], [1, 2, 0.022], [2, 2, 0.031], [3, 2, 0.048], [4, 2, 0.044], [5, 2, 0.039], [6, 2, 0.029], [7, 2, 0.025],
      // Thu (3) — batch sync spike at 09h
      [0, 3, 0.025], [1, 3, 0.024], [2, 3, 0.042], [3, 3, 0.138], [4, 3, 0.068], [5, 3, 0.045], [6, 3, 0.032], [7, 3, 0.026],
      // Wed (4)
      [0, 4, 0.023], [1, 4, 0.021], [2, 4, 0.034], [3, 4, 0.054], [4, 4, 0.049], [5, 4, 0.042], [6, 4, 0.031], [7, 4, 0.024],
      // Tue (5) — primary billing + webhook spike at 06h–09h
      [0, 5, 0.026], [1, 5, 0.025], [2, 5, 0.064], [3, 5, 0.172], [4, 5, 0.079], [5, 5, 0.048], [6, 5, 0.034], [7, 5, 0.027],
      // Mon (6)
      [0, 6, 0.024], [1, 6, 0.022], [2, 6, 0.036], [3, 6, 0.062], [4, 6, 0.052], [5, 6, 0.044], [6, 6, 0.033], [7, 6, 0.025],
    ],
  },

  // Radar chart: regional SLO health scores (0–100) across five operational dimensions
  regionRadar: {
    legend: { top: 2 },
    radar: {
      radius: "60%",
      center: ["50%", "57%"],
      indicator: [
        { name: "Availability", max: 100 },
        { name: "p95 Speed", max: 100 },
        { name: "Error Budget", max: 100 },
        { name: "Cache Hit", max: 100 },
        { name: "Headroom", max: 100 },
      ],
    },
    series: [
      {
        name: "Regional SLO score",
        type: "radar",
        areaStyle: { opacity: 0.14 },
        data: [
          { name: "eu-central", value: [98, 92, 86, 94, 88] },
          { name: "us-east", value: [96, 89, 78, 91, 82] },
          { name: "ap-south", value: [94, 71, 68, 76, 74] },
        ],
      },
    ],
  },

  // Active SLO risks rendered by [data-risks]
  risks: [
    {
      risk: "Tuesday & Thursday webhook bursts exhaust worker connection pool",
      likelihood: "high",
      impact: "high",
      plan: [
        "Apply per-tenant token bucket (`250 req/s`) on `POST /v1/webhooks/dispatch` before Q1 billing cycles.",
        "Move retry fan-out into a dedicated dead-letter worker pool.",
      ],
    },
    {
      risk: "Large CSV exports stall shared read replicas during business hours",
      likelihood: "medium",
      impact: "medium",
      plan: [
        "Route `POST /v1/exports/csv` to an async streaming job with cursor pagination.",
        "Cap synchronous preview responses at 5,000 rows.",
      ],
    },
    {
      risk: "`ap-south` edge cache warm-up lags after regional deploys",
      likelihood: "medium",
      impact: "low",
      plan: [
        "Pre-warm top 200 catalog keys in the deploy pipeline before shifting regional traffic.",
        "Track cache-hit ratio as a rollout gate (minimum 85%).",
      ],
    },
  ],
};
