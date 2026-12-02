/**
 * Eyes on Fire - Static GitHub Pages API Shim
 * Serves pre-built Earth Intelligence, AMFI Readiness, CSV hygiene verification,
 * and reproducible CSV export directly in the browser with zero server dependency.
 */
(function (global) {
  'use strict';

  const origFetch = global.fetch.bind(global);
  const FORECAST_LEADS = [24, 48, 72, 120, 168];
  const HIST_YEARS = [2026, 2025, 2024, 2023, 2022, 2021, 2020, 2017, 2015];

  function nearestVal(target, list) {
    const n = Number(target);
    if (!Number.isFinite(n)) return list[0];
    return list.reduce((best, cur) => (Math.abs(cur - n) < Math.abs(best - n) ? cur : best), list[0]);
  }

  async function sha256Hex(text) {
    try {
      const data = new TextEncoder().encode(text || '');
      const buf = await crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
    } catch (_) {
      return 'static-browser-sha256-unavailable';
    }
  }

  function makeJsonResponse(payload, status = 200) {
    return new Response(JSON.stringify(payload), {
      status,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  async function handleIngestCsv(init) {
    let body = {};
    try {
      body = JSON.parse((init && init.body) || '{}');
    } catch (_) {
      body = {};
    }
    const content = String(body.csv_content || '');
    const filename = String(body.filename || 'upload.csv');
    const platform = String(body.platform || 'Unknown');
    const lines = content.split(/\r?\n/).filter(l => l.trim().length > 0);
    const dataRows = Math.max(0, lines.length - 1);
    const header = lines[0] || '';
    const sha256 = await sha256Hex(content);
    const isHeaderOnly = lines.length <= 1;

    return makeJsonResponse({
      filename,
      platform,
      sha256,
      total_rows: dataRows,
      header_columns: header ? header.split(',').map(s => s.trim()) : [],
      status: isHeaderOnly ? 'HEADER_ONLY_EMPTY_FEED' : 'VERIFIED_STATIC_INGEST',
      corr03_flag: isHeaderOnly,
      message: isHeaderOnly
        ? 'CORR-03 triggered: CSV contains header row only (0 detections). Flagged as empty feed, not silent zero.'
        : `Verified ${dataRows.toLocaleString()} detection rows in browser (SHA-256: ${sha256.slice(0, 12)}...).`,
    });
  }

  global.fetch = async function patchedFetch(input, init) {
    const urlStr = typeof input === 'string' ? input : (input && input.url) || '';

    if (urlStr === '/api/amfi-intel' || urlStr.endsWith('/api/amfi-intel')) {
      return origFetch('data/api/amfi_intel.json');
    }

    if (urlStr.startsWith('/api/earth-intelligence')) {
      const parsed = new URL(urlStr, global.location.href);
      const mode = (parsed.searchParams.get('mode') || 'live').toLowerCase();
      const year = parsed.searchParams.get('year') || '2026';
      const lead = parsed.searchParams.get('lead_hours') || '24';
      const reqDate = parsed.searchParams.get('date');

      let staticPath = 'data/api/weather_live.json';
      if (mode === 'forecast') {
        staticPath = `data/api/weather_forecast_${nearestVal(lead, FORECAST_LEADS)}.json`;
      } else if (mode === 'historical') {
        staticPath = `data/api/weather_historical_${nearestVal(year, HIST_YEARS)}.json`;
      }

      const resp = await origFetch(staticPath);
      if (!resp.ok || !reqDate) return resp;
      try {
        const payload = await resp.json();
        payload.requested_date = reqDate;
        return makeJsonResponse(payload);
      } catch (_) {
        return resp;
      }
    }

    if (urlStr === '/api/ingest-csv' || urlStr.endsWith('/api/ingest-csv')) {
      return handleIngestCsv(init);
    }

    return origFetch(input, init);
  };

  global.__EYES_STATIC_EXPORT_CSV = function exportStaticCsv(bundle, windowId, regionId) {
    if (!bundle || !bundle.windows || !bundle.windows[windowId]) return false;
    const win = bundle.windows[windowId];
    const reg = (win.regions && win.regions[regionId]) || null;
    if (!reg) return false;
    const days = reg.days || win.clean_days || [];
    const platforms = reg.platforms || [];
    const daily = reg.daily_by_platform || {};

    const rows = [
      `# Eyes on Fire Reproducible Daily Export (Static Archive)`,
      `# Window: ${windowId} | Region: ${regionId}`,
      ['date', ...platforms].join(','),
    ];
    days.forEach((d, idx) => {
      const vals = platforms.map(p => {
        const series = daily[p];
        if (!series) return 0;
        if (Array.isArray(series)) return series[idx] ?? 0;
        if (Array.isArray(series.count)) return series.count[idx] ?? 0;
        return 0;
      });
      rows.push([d, ...vals].join(','));
    });

    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `eyes_on_fire_${windowId}_${regionId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    return true;
  };
})(window);
