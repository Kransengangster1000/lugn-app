/* Main UI controller for Lugn – Energi & Intryck */
(function () {
  const S = window.LugnStorage;
  const A = window.LugnAnalytics;

  const state = {
    data: S.createEmptyData(),
    activeTab: 'today',
    selectedDate: S.formatDateISO(new Date()),
    patternDays: 14,
    // Form state
    activityType: 'gym',
    sensoryLevel: 2,
    physicalLevel: 3,
    durationMin: 60,
    energyLevel: 3,
    energyPeriod: 'now',
    selectedSymptoms: new Set(),
    sleepHours: 7.5,
    sleepQuality: 3,
    sleepRested: 'partly'
  };

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  let toastTimer = null;
  function showToast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
  }

  function formatSwedishDate(iso, withWeekday = true) {
    const dt = S.parseDateISO(iso);
    const opts = withWeekday
      ? { weekday: 'long', day: 'numeric', month: 'long' }
      : { day: 'numeric', month: 'short' };
    return dt.toLocaleDateString('sv-SE', opts);
  }

  function formatRelativeDay(iso) {
    const today = S.formatDateISO(new Date());
    const yesterday = S.addDaysISO(today, -1);
    if (iso === today) return 'Idag';
    if (iso === yesterday) return 'Igår';
    return formatSwedishDate(iso, true);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // --- Theme ---
  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    $('#theme-icon').textContent = theme === 'dark' ? '☀️' : '🌙';
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', theme === 'dark' ? '#0f1914' : '#e7f3eb');
    S.setTheme(theme);
  }

  // --- Navigation ---
  function switchTab(tab) {
    state.activeTab = tab;
    $$('.view').forEach((v) => v.classList.remove('active'));
    $(`#view-${tab}`).classList.add('active');
    $$('.nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tab);
    });

    const titles = {
      today: 'Idag',
      log: 'Logga',
      patterns: 'Mönster',
      history: 'Historik & Data'
    };
    $('#header-title').textContent = titles[tab] || 'Lugn';
    updateHeaderSubtitle();

    if (tab === 'today') renderToday();
    if (tab === 'patterns') renderPatterns();
    if (tab === 'history') renderHistory();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function updateHeaderSubtitle() {
    if (state.activeTab === 'today' || state.activeTab === 'log') {
      $('#header-date').textContent = formatSwedishDate(state.selectedDate, true);
    } else if (state.activeTab === 'patterns') {
      $('#header-date').textContent = `Senaste ${state.patternDays} dagarna`;
    } else {
      $('#header-date').textContent = `${state.data.entries.length} sparade loggar lokalt`;
    }
  }

  function switchLogSubtab(subtab) {
    $$('.seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.logTab === subtab));
    $('#form-activity').classList.toggle('hidden', subtab !== 'activity');
    $('#form-energy').classList.toggle('hidden', subtab !== 'energy');
    $('#form-sleep').classList.toggle('hidden', subtab !== 'sleep');
  }

  // --- Init static controls ---
  function buildActivityGrid() {
    const grid = $('#activity-type-grid');
    grid.innerHTML = S.ACTIVITY_TYPES.map(
      (a) => `
      <button type="button" class="act-tile ${a.id === state.activityType ? 'active' : ''}" data-act="${a.id}">
        <span class="act-emoji">${a.emoji}</span>
        <span>${escapeHtml(a.label)}</span>
      </button>`
    ).join('');

    grid.addEventListener('click', (e) => {
      const btn = e.target.closest('.act-tile');
      if (!btn) return;
      selectActivityType(btn.dataset.act);
    });
  }

  function selectActivityType(actId) {
    state.activityType = actId;
    const def = S.ACTIVITY_TYPES.find((a) => a.id === actId);
    $$('.act-tile').forEach((b) => b.classList.toggle('active', b.dataset.act === actId));

    const isRest = def && def.isRest;
    $('#sensory-load-group').classList.toggle('hidden', isRest);
    $('#physical-load-group').classList.toggle('hidden', isRest);

    if (def && !isRest) {
      setSensoryLevel(def.defaultSensory);
      setPhysicalLevel(def.defaultPhysical);
    }
  }

  function setSensoryLevel(lvl) {
    state.sensoryLevel = lvl;
    $$('#sensory-selector .level-btn').forEach((b) =>
      b.classList.toggle('active', Number(b.dataset.level) === lvl)
    );
  }

  function setPhysicalLevel(lvl) {
    state.physicalLevel = lvl;
    $$('#physical-selector .level-btn').forEach((b) =>
      b.classList.toggle('active', Number(b.dataset.level) === lvl)
    );
  }

  function setDuration(min) {
    state.durationMin = min;
    $$('#duration-chips .chip').forEach((b) =>
      b.classList.toggle('active', Number(b.dataset.min) === min)
    );
  }

  function buildSymptomChips() {
    const row = $('#symptom-chips');
    row.innerHTML = S.SYMPTOMS.map(
      (sym) => `<button type="button" class="chip" data-sym="${escapeHtml(sym)}">${escapeHtml(sym)}</button>`
    ).join('');

    row.addEventListener('click', (e) => {
      const btn = e.target.closest('.chip');
      if (!btn) return;
      const sym = btn.dataset.sym;
      if (state.selectedSymptoms.has(sym)) {
        state.selectedSymptoms.delete(sym);
        btn.classList.remove('active');
      } else {
        state.selectedSymptoms.add(sym);
        btn.classList.add('active');
      }
    });
  }

  function setEnergyLevel(lvl) {
    state.energyLevel = lvl;
    $$('#energy-scale .scale-btn').forEach((b) =>
      b.classList.toggle('active', Number(b.dataset.val) === lvl)
    );
  }

  function setEnergyPeriod(period) {
    state.energyPeriod = period;
    $$('#energy-period-chips .chip').forEach((b) =>
      b.classList.toggle('active', b.dataset.period === period)
    );
  }

  function setSleepQuality(q) {
    state.sleepQuality = q;
    $$('#sleep-quality-scale .scale-btn').forEach((b) =>
      b.classList.toggle('active', Number(b.dataset.val) === q)
    );
  }

  function setSleepRested(val) {
    state.sleepRested = val;
    $$('#rested-selector .level-btn').forEach((b) =>
      b.classList.toggle('active', b.dataset.rested === val)
    );
  }

  // --- Render TODAY view ---
  function renderToday() {
    const todayISO = S.formatDateISO(new Date());
    $('#today-jump-btn').textContent = formatRelativeDay(state.selectedDate);
    $('#next-day-btn').disabled = state.selectedDate >= todayISO;
    updateHeaderSubtitle();

    const summary = A.summarizeDay(state.data.entries, state.selectedDate);

    // Energy card
    if (summary.avgEnergy !== null) {
      $('#today-energy-val').textContent = summary.avgEnergy.toFixed(1).replace('.0', '');
      $('#today-energy-sub').textContent = summary.hasDip
        ? '⚡ Trötthetsdipp loggad'
        : `${summary.energies.length} ${summary.energies.length === 1 ? 'incheckning' : 'incheckningar'}`;
    } else {
      $('#today-energy-val').textContent = '–';
      $('#today-energy-sub').textContent = 'Ej loggad än';
    }

    // Sensory load card
    $('#today-load-val').textContent = summary.sensoryPoints.toFixed(0);
    $('#today-load-badge').textContent = summary.loadInfo.label;
    const bar = $('#today-load-bar');
    bar.style.width = `${summary.loadInfo.pct}%`;
    bar.style.background =
      summary.loadInfo.level === 'high'
        ? 'var(--danger)'
        : summary.loadInfo.level === 'med'
        ? 'var(--warn)'
        : 'var(--accent)';

    // Sleep card
    if (summary.sleep) {
      const restedTxt =
        summary.sleep.rested === 'yes' ? 'Utvilad' : summary.sleep.rested === 'no' ? 'Ej utvilad' : 'Delvis utvilad';
      $('#today-sleep-val').textContent = `${summary.sleep.hours} tim`;
      $('#today-sleep-sub').textContent = `Kvalitet ${summary.sleep.quality}/5 · ${restedTxt}`;
      $('#quick-sleep-btn').textContent = 'Ändra';
    } else {
      $('#today-sleep-val').textContent = '–';
      $('#today-sleep-sub').textContent = 'Ej loggad för denna dag';
      $('#quick-sleep-btn').textContent = '+ Sömn';
    }

    // Yesterday carry-over hint
    const yestISO = S.addDaysISO(state.selectedDate, -1);
    const yestSummary = A.summarizeDay(state.data.entries, yestISO);
    const hintEl = $('#yesterday-hint');
    if (yestSummary.sensoryPoints >= 10) {
      hintEl.classList.remove('hidden');
      hintEl.innerHTML = `<span>🫧</span><span><strong>Hög intrycksbelastning igår</strong> (${yestSummary.sensoryPoints.toFixed(0)} p). Efter TBE kan tröttheten komma med fördröjning – planera gärna in skärmfri vila idag.</span>`;
    } else {
      hintEl.classList.add('hidden');
    }

    // Timeline
    const list = $('#today-timeline');
    $('#today-count').textContent = summary.entries.length;
    if (!summary.entries.length) {
      list.innerHTML = `<div class="empty-state">Inget loggat för ${escapeHtml(formatRelativeDay(state.selectedDate).toLowerCase())} än.<br>Använd snabbknapparna ovan – det tar bara några sekunder.</div>`;
      return;
    }

    const sorted = [...summary.entries].sort((a, b) => (b.time || '').localeCompare(a.time || ''));
    list.innerHTML = sorted.map(renderTimelineItem).join('');
  }

  function renderTimelineItem(entry) {
    let icon = '•';
    let title = '';
    let badge = '';
    let meta = entry.time || '';

    if (entry.kind === 'activity') {
      const def = S.ACTIVITY_TYPES.find((a) => a.id === entry.activityType) || { label: entry.activityType, emoji: '📌' };
      icon = def.emoji;
      title = escapeHtml(def.label);
      const durTxt = entry.duration >= 60 ? `${entry.duration / 60} tim` : `${entry.duration} min`;
      if (def.isRest) {
        badge = `<span class="badge badge-sleep">Återhämtning</span>`;
        meta = `${entry.time} · ${durTxt}`;
      } else {
        const sLabel = entry.sensory === 3 ? 'Höga intryck' : entry.sensory === 2 ? 'Medel intryck' : 'Låga intryck';
        const bCls = entry.sensory === 3 ? 'badge-high' : entry.sensory === 2 ? 'badge-med' : 'badge-low';
        const pLabel = entry.physical === 3 ? 'Hög fysik' : entry.physical === 2 ? 'Medel fysik' : 'Låg fysik';
        badge = `<span class="badge ${bCls}">${sLabel}</span>`;
        meta = `${entry.time} · ${durTxt} · ${pLabel}`;
      }
    } else if (entry.kind === 'energy') {
      const periodLabels = { now: 'Incheckning', morning: 'Morgon', afternoon: 'Eftermiddag', evening: 'Kväll', dip: 'Trötthetsdipp' };
      icon = entry.period === 'dip' ? '⚡' : '🔋';
      title = `${periodLabels[entry.period] || 'Energi'}: ${entry.level}/5`;
      const bCls = entry.level <= 2 ? 'badge-high' : entry.level === 3 ? 'badge-med' : 'badge-low';
      badge = `<span class="badge ${bCls}">${entry.level <= 2 ? 'Trött' : entry.level === 3 ? 'Okej' : 'Bra energi'}</span>`;
      const syms = entry.symptoms && entry.symptoms.length ? ` · ${entry.symptoms.join(', ')}` : '';
      meta = `${entry.time}${escapeHtml(syms)}`;
    } else if (entry.kind === 'sleep') {
      icon = '🌙';
      title = `Sömn: ${entry.hours} tim`;
      badge = `<span class="badge badge-sleep">Kvalitet ${entry.quality}/5</span>`;
      const rTxt = entry.rested === 'yes' ? 'Utvilad' : entry.rested === 'no' ? 'Ej utvilad' : 'Delvis utvilad';
      meta = `${rTxt}`;
    }

    const noteHtml = entry.note ? `<div class="timeline-note">${escapeHtml(entry.note)}</div>` : '';

    return `
      <div class="timeline-item">
        <div class="timeline-left">
          <div class="timeline-icon">${icon}</div>
          <div class="timeline-body">
            <div class="timeline-title">${title} ${badge}</div>
            <div class="timeline-meta">${meta}</div>
            ${noteHtml}
          </div>
        </div>
        <button class="delete-btn" data-delete-id="${entry.id}" aria-label="Ta bort post" title="Ta bort">×</button>
      </div>
    `;
  }

  // --- Render PATTERNS view ---
  function renderPatterns() {
    updateHeaderSubtitle();
    const todayISO = S.formatDateISO(new Date());
    const series = A.buildDaySeries(state.data.entries, state.patternDays, todayISO);

    // Insights
    const insights = A.generateInsights(series);
    $('#insights-list').innerHTML = insights
      .map(
        (ins) => `
      <div class="insight-card ${ins.tone}">
        <div class="insight-title">${escapeHtml(ins.title)}</div>
        <p class="insight-body">${escapeHtml(ins.body)}</p>
      </div>`
      )
      .join('');

    // SVG Trend Chart
    renderTrendChart(series);

    // Triggers
    const trig = A.analyzeTriggers(series);
    const trigEl = $('#trigger-list');
    if (!trig.tiredCount || !trig.items.length) {
      trigEl.innerHTML = `<div class="empty-state">Inga trötthetsdagar med kopplade aktiviteter under de senaste ${state.patternDays} dagarna ännu.</div>`;
    } else {
      trigEl.innerHTML = trig.items
        .slice(0, 6)
        .map(
          (item) => `
        <div class="trigger-row">
          <div class="trigger-top">
            <span>${item.emoji} ${escapeHtml(item.label)}</span>
            <span>${item.count} av ${trig.tiredCount} trötta dagar (${item.pct}%)</span>
          </div>
          <div class="trigger-bar-bg">
            <div class="trigger-bar-fill" style="width:${item.pct}%"></div>
          </div>
        </div>`
        )
        .join('');
    }

    // Heatmap (last 28 days)
    const heatSeries = A.buildDaySeries(state.data.entries, 28, todayISO);
    $('#heatmap-grid').innerHTML = heatSeries
      .map((d) => {
        const dayNum = Number(d.date.split('-')[2]);
        const lvl = d.avgEnergy !== null ? Math.round(d.avgEnergy) : 0;
        const cls = lvl ? `hm-${lvl}` : '';
        const dipMark = d.hasDip ? '⚡' : '';
        return `<button type="button" class="hm-cell ${cls}" data-jump-date="${d.date}" title="${d.date}">${dayNum}${dipMark ? `<span style="font-size:9px">${dipMark}</span>` : ''}</button>`;
      })
      .join('');
  }

  function renderTrendChart(series) {
    const container = $('#trend-chart');
    const visible = series.slice(-Math.min(series.length, 30));
    const width = Math.max(320, visible.length * 22 + 36);
    const height = 165;
    const padL = 24;
    const padR = 12;
    const padT = 14;
    const padB = 26;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;
    const stepX = plotW / Math.max(1, visible.length);
    const maxLoad = Math.max(15, ...visible.map((d) => d.sensoryPoints));

    let gridLines = '';
    for (let e = 1; e <= 5; e++) {
      const y = padT + plotH - ((e - 1) / 4) * plotH;
      gridLines += `<line x1="${padL}" y1="${y}" x2="${width - padR}" y2="${y}" stroke="currentColor" stroke-opacity="0.1" stroke-dasharray="3 3"/>`;
      if (e === 1 || e === 3 || e === 5) {
        gridLines += `<text x="4" y="${y + 4}" font-size="10" fill="currentColor" opacity="0.55">${e}</text>`;
      }
    }

    let bars = '';
    let linePts = [];
    let dots = '';
    let labels = '';

    visible.forEach((d, idx) => {
      const cx = padL + idx * stepX + stepX / 2;
      // Sensory load bar
      if (d.sensoryPoints > 0) {
        const barH = (d.sensoryPoints / maxLoad) * plotH;
        const barW = Math.max(6, stepX * 0.52);
        const y = padT + plotH - barH;
        const fill = d.sensoryPoints >= 11 ? '#d67d7d' : '#d9a45b';
        bars += `<rect x="${cx - barW / 2}" y="${y}" width="${barW}" height="${barH}" rx="3" fill="${fill}" opacity="0.45"/>`;
      }
      // Energy line & point
      if (d.avgEnergy !== null) {
        const y = padT + plotH - ((d.avgEnergy - 1) / 4) * plotH;
        linePts.push(`${cx.toFixed(1)},${y.toFixed(1)}`);
        const dotColor = d.hasDip ? '#d67d7d' : '#7fb096';
        dots += `<circle cx="${cx.toFixed(1)}" cy="${y.toFixed(1)}" r="4" fill="${dotColor}" stroke="var(--surface)" stroke-width="1.5"/>`;
      }
      // Date labels (every few days)
      const labelStep = visible.length > 18 ? 4 : 2;
      if (idx % labelStep === 0 || idx === visible.length - 1) {
        const dayPart = d.date.slice(8);
        const monPart = d.date.slice(5, 7);
        labels += `<text x="${cx}" y="${height - 6}" text-anchor="middle" font-size="9.5" fill="currentColor" opacity="0.55">${Number(dayPart)}/${Number(monPart)}</text>`;
      }
    });

    const polyline = linePts.length >= 2
      ? `<polyline fill="none" stroke="#7fb096" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" points="${linePts.join(' ')}"/>`
      : '';

    container.innerHTML = `
      <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Graf över energi och intrycksbelastning">
        ${gridLines}
        ${bars}
        ${polyline}
        ${dots}
        ${labels}
      </svg>
    `;
  }

  // --- Render HISTORY view ---
  function renderHistory() {
    updateHeaderSubtitle();
    const dates = Array.from(new Set(state.data.entries.map((e) => e.date))).sort().reverse();
    const list = $('#history-list');

    if (!dates.length) {
      list.innerHTML = `<div class="empty-state">Ingen historik ännu. Börja logga under Idag eller testa exempeldatan nedan.</div>`;
      return;
    }

    list.innerHTML = dates
      .slice(0, 45)
      .map((iso) => {
        const sum = A.summarizeDay(state.data.entries, iso);
        const eTxt = sum.avgEnergy !== null ? `Energi ${sum.avgEnergy.toFixed(1).replace('.0', '')}/5` : 'Ej energi';
        const sTxt = sum.sleep ? `Sömn ${sum.sleep.hours}h` : '';
        const lTxt = `Intryck: ${sum.loadInfo.label}`;
        const dipTxt = sum.hasDip ? ' · ⚡ Dipp' : '';
        const meta = [eTxt, sTxt, lTxt].filter(Boolean).join(' · ') + dipTxt;
        return `
          <button type="button" class="history-day-card" data-jump-date="${iso}">
            <div>
              <div class="history-day-date">${escapeHtml(formatRelativeDay(iso))}</div>
              <div class="history-day-meta">${escapeHtml(meta)}</div>
            </div>
            <span style="color:var(--text-muted);font-size:18px">›</span>
          </button>
        `;
      })
      .join('');
  }

  // --- Exports ---
  function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportJSON() {
    const stamp = S.formatDateISO(new Date());
    downloadFile(`lugn-backup-${stamp}.json`, JSON.stringify(state.data, null, 2), 'application/json');
    showToast('Backup sparad (JSON)');
  }

  function exportCSV() {
    const header = ['Datum', 'Tid', 'Typ', 'Detalj', 'Energi/Kvalitet', 'Intryck (1-3)', 'Fysik (1-3)', 'Minuter/Timmar', 'Symtom', 'Anteckning'];
    const rows = [header];
    const sorted = [...state.data.entries].sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));

    sorted.forEach((e) => {
      if (e.kind === 'activity') {
        const def = S.ACTIVITY_TYPES.find((a) => a.id === e.activityType);
        rows.push([e.date, e.time, 'Aktivitet', def ? def.label : e.activityType, '', e.sensory, e.physical, `${e.duration} min`, '', e.note || '']);
      } else if (e.kind === 'energy') {
        rows.push([e.date, e.time, e.period === 'dip' ? 'Trötthetsdipp' : 'Energi', e.period, e.level, '', '', '', (e.symptoms || []).join('; '), e.note || '']);
      } else if (e.kind === 'sleep') {
        rows.push([e.date, e.time, 'Sömn', e.rested, e.quality, '', '', `${e.hours} tim`, '', e.note || '']);
      }
    });

    const csv = '\uFEFF' + rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';')).join('\n');
    downloadFile(`lugn-logg-${S.formatDateISO(new Date())}.csv`, csv, 'text/csv;charset=utf-8');
    showToast('CSV exporterad');
  }

  function openPrintableReport() {
    const todayISO = S.formatDateISO(new Date());
    const series = A.buildDaySeries(state.data.entries, 30, todayISO);
    const insights = A.generateInsights(series);
    const trig = A.analyzeTriggers(series);

    const rowsHtml = [...series]
      .reverse()
      .filter((d) => d.entries.length > 0)
      .map((d) => {
        const acts = d.activities
          .map((a) => {
            const def = S.ACTIVITY_TYPES.find((x) => x.id === a.activityType);
            return `${def ? def.label : a.activityType} (${a.duration}m)`;
          })
          .join(', ');
        const syms = Array.from(new Set(d.energies.flatMap((e) => e.symptoms || []))).join(', ');
        return `<tr>
          <td>${d.date}</td>
          <td>${d.sleep ? `${d.sleep.hours}h (${d.sleep.quality}/5)` : '–'}</td>
          <td>${d.avgEnergy !== null ? `${d.avgEnergy.toFixed(1)}/5${d.hasDip ? ' ⚡' : ''}` : '–'}</td>
          <td>${d.loadInfo.label} (${d.sensoryPoints.toFixed(0)}p)</td>
          <td>${escapeHtml(acts || '–')}</td>
          <td>${escapeHtml(syms || '–')}</td>
        </tr>`;
      })
      .join('');

    const html = `<!DOCTYPE html><html lang="sv"><head><meta charset="UTF-8"><title>Sammanfattning – Energi & Intryck (TBE)</title>
      <style>
        body{font-family:-apple-system,Segoe UI,sans-serif;color:#111;max-width:820px;margin:24px auto;padding:0 16px;line-height:1.45}
        h1{margin:0 0 4px;font-size:22px} .sub{color:#555;margin:0 0 18px;font-size:14px}
        .box{border:1px solid #ddd;border-radius:8px;padding:12px 14px;margin-bottom:14px}
        table{width:100%;border-collapse:collapse;font-size:13px;margin-top:12px}
        th,td{border:1px solid #ddd;padding:7px 8px;text-align:left;vertical-align:top}
        th{background:#f4f4f4}
        @media print{.no-print{display:none}}
      </style></head><body>
      <button class="no-print" onclick="window.print()" style="padding:8px 14px;margin-bottom:14px;cursor:pointer">🖨️ Skriv ut / Spara som PDF</button>
      <h1>Sammanfattning: Sömn, intryck &amp; trötthet</h1>
      <p class="sub">Senaste 30 dagarna · Genererad ${todayISO} från lokal dagbok (Lugn)</p>
      <div class="box"><strong>Upptäckta mönster:</strong><ul>${insights.map((i) => `<li><strong>${escapeHtml(i.title)}:</strong> ${escapeHtml(i.body)}</li>`).join('')}</ul></div>
      ${trig.items.length ? `<div class="box"><strong>Vanligaste aktiviteterna samma dag eller dagen före trötta dagar (${trig.tiredCount} st):</strong> ${trig.items.slice(0, 5).map((t) => `${escapeHtml(t.label)} (${t.pct}%)`).join(', ')}</div>` : ''}
      <table><thead><tr><th>Datum</th><th>Sömn</th><th>Energi</th><th>Intryck</th><th>Aktiviteter</th><th>Symtom</th></tr></thead><tbody>${rowsHtml || '<tr><td colspan="6">Inga loggade dagar</td></tr>'}</tbody></table>
    </body></html>`;

    const win = window.open('', '_blank');
    if (win) {
      win.document.write(html);
      win.document.close();
    } else {
      downloadFile(`lugn-rapport-${todayISO}.html`, html, 'text/html;charset=utf-8');
      showToast('Rapport nedladdad (HTML)');
    }
  }

  // --- Event bindings ---
  function bindEvents() {
    // Theme toggle
    $('#theme-toggle').addEventListener('click', () => {
      const curr = document.documentElement.getAttribute('data-theme');
      applyTheme(curr === 'dark' ? 'light' : 'dark');
    });

    // Bottom nav
    $$('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    // Date navigation
    $('#prev-day-btn').addEventListener('click', () => {
      state.selectedDate = S.addDaysISO(state.selectedDate, -1);
      renderToday();
    });
    $('#next-day-btn').addEventListener('click', () => {
      const todayISO = S.formatDateISO(new Date());
      if (state.selectedDate < todayISO) {
        state.selectedDate = S.addDaysISO(state.selectedDate, 1);
        renderToday();
      }
    });
    $('#today-jump-btn').addEventListener('click', () => {
      state.selectedDate = S.formatDateISO(new Date());
      renderToday();
    });

    // Quick actions on Today
    $('#btn-quick-dip').addEventListener('click', () => {
      setEnergyLevel(2);
      setEnergyPeriod('dip');
      switchTab('log');
      switchLogSubtab('energy');
    });
    $('#btn-quick-activity').addEventListener('click', () => {
      switchTab('log');
      switchLogSubtab('activity');
    });
    $('#btn-quick-energy').addEventListener('click', () => {
      setEnergyLevel(3);
      setEnergyPeriod('now');
      switchTab('log');
      switchLogSubtab('energy');
    });
    $('#quick-sleep-btn').addEventListener('click', () => {
      switchTab('log');
      switchLogSubtab('sleep');
    });

    // Delete timeline entry
    $('#today-timeline').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-delete-id]');
      if (!btn) return;
      const id = btn.dataset.deleteId;
      state.data.entries = state.data.entries.filter((x) => x.id !== id);
      await S.saveData(state.data);
      renderToday();
      showToast('Post borttagen');
    });

    // Log segmented control
    $$('.seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchLogSubtab(btn.dataset.logTab));
    });

    // Sensory & physical level selectors
    $('#sensory-selector').addEventListener('click', (e) => {
      const btn = e.target.closest('.level-btn');
      if (btn) setSensoryLevel(Number(btn.dataset.level));
    });
    $('#physical-selector').addEventListener('click', (e) => {
      const btn = e.target.closest('.level-btn');
      if (btn) setPhysicalLevel(Number(btn.dataset.level));
    });
    $('#duration-chips').addEventListener('click', (e) => {
      const btn = e.target.closest('.chip');
      if (btn) setDuration(Number(btn.dataset.min));
    });

    // Energy scale & period
    $('#energy-scale').addEventListener('click', (e) => {
      const btn = e.target.closest('.scale-btn');
      if (btn) setEnergyLevel(Number(btn.dataset.val));
    });
    $('#energy-period-chips').addEventListener('click', (e) => {
      const btn = e.target.closest('.chip');
      if (btn) setEnergyPeriod(btn.dataset.period);
    });

    // Sleep stepper & quality
    $('#sleep-minus').addEventListener('click', () => {
      state.sleepHours = Math.max(1, Math.round((state.sleepHours - 0.5) * 10) / 10);
      $('#sleep-hours-display').textContent = state.sleepHours;
    });
    $('#sleep-plus').addEventListener('click', () => {
      state.sleepHours = Math.min(15, Math.round((state.sleepHours + 0.5) * 10) / 10);
      $('#sleep-hours-display').textContent = state.sleepHours;
    });
    $('#sleep-quality-scale').addEventListener('click', (e) => {
      const btn = e.target.closest('.scale-btn');
      if (btn) setSleepQuality(Number(btn.dataset.val));
    });
    $('#rested-selector').addEventListener('click', (e) => {
      const btn = e.target.closest('.level-btn');
      if (btn) setSleepRested(btn.dataset.rested);
    });

    // Submit: Activity
    $('#form-activity').addEventListener('submit', async (e) => {
      e.preventDefault();
      const def = S.ACTIVITY_TYPES.find((a) => a.id === state.activityType);
      const isRest = def && def.isRest;
      state.data.entries.push({
        id: S.makeId(),
        kind: 'activity',
        date: state.selectedDate,
        time: S.currentTimeHHMM(),
        activityType: state.activityType,
        sensory: isRest ? 0 : state.sensoryLevel,
        physical: isRest ? 0 : state.physicalLevel,
        duration: state.durationMin,
        note: $('#activity-note').value.trim()
      });
      await S.saveData(state.data);
      $('#activity-note').value = '';
      showToast(`${def ? def.label : 'Aktivitet'} sparad`);
      switchTab('today');
    });

    // Submit: Energy
    $('#form-energy').addEventListener('submit', async (e) => {
      e.preventDefault();
      state.data.entries.push({
        id: S.makeId(),
        kind: 'energy',
        date: state.selectedDate,
        time: S.currentTimeHHMM(),
        level: state.energyLevel,
        period: state.energyPeriod,
        symptoms: Array.from(state.selectedSymptoms),
        note: $('#energy-note').value.trim()
      });
      await S.saveData(state.data);
      $('#energy-note').value = '';
      state.selectedSymptoms.clear();
      $$('#symptom-chips .chip').forEach((c) => c.classList.remove('active'));
      showToast(state.energyPeriod === 'dip' ? 'Trötthetsdipp sparad' : 'Energinivå sparad');
      switchTab('today');
    });

    // Submit: Sleep
    $('#form-sleep').addEventListener('submit', async (e) => {
      e.preventDefault();
      // Replace existing sleep for selectedDate so there is 1 clean sleep record per night
      state.data.entries = state.data.entries.filter(
        (x) => !(x.kind === 'sleep' && x.date === state.selectedDate)
      );
      state.data.entries.push({
        id: S.makeId(),
        kind: 'sleep',
        date: state.selectedDate,
        time: '08:00',
        hours: state.sleepHours,
        quality: state.sleepQuality,
        rested: state.sleepRested,
        note: $('#sleep-note').value.trim()
      });
      await S.saveData(state.data);
      $('#sleep-note').value = '';
      showToast('Sömn sparad');
      switchTab('today');
    });

    // Pattern range buttons
    $$('.range-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.patternDays = Number(btn.dataset.days);
        $$('.range-btn').forEach((b) => b.classList.toggle('active', b === btn));
        renderPatterns();
      });
    });

    // Jump to date from heatmap or history
    document.addEventListener('click', (e) => {
      const target = e.target.closest('[data-jump-date]');
      if (!target) return;
      state.selectedDate = target.dataset.jumpDate;
      switchTab('today');
    });

    // Data & Export buttons
    $('#btn-export-report').addEventListener('click', openPrintableReport);
    $('#btn-export-csv').addEventListener('click', exportCSV);
    $('#btn-export-json').addEventListener('click', exportJSON);

    $('#input-import-json').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (!parsed || !Array.isArray(parsed.entries)) throw new Error('Ogiltigt format');
        state.data = parsed;
        await S.saveData(state.data);
        renderHistory();
        showToast(`Återställde ${parsed.entries.length} poster`);
      } catch (_) {
        showToast('Kunde inte läsa backup-filen');
      }
      e.target.value = '';
    });

    $('#btn-load-demo').addEventListener('click', async () => {
      if (state.data.entries.length > 0 && !confirm('Detta ersätter nuvarande data med 14 dagars exempeldata. Fortsätta?')) {
        return;
      }
      state.data = S.generateDemoData();
      await S.saveData(state.data);
      renderHistory();
      showToast('14 dagars exempeldata inlagd');
      switchTab('patterns');
    });

    $('#btn-clear-all').addEventListener('click', async () => {
      if (!confirm('Är du säker på att du vill radera all sparad data på den här enheten?')) return;
      state.data = S.createEmptyData();
      await S.saveData(state.data);
      renderHistory();
      renderToday();
      showToast('All data rensad');
    });
  }

  // --- Boot ---
  async function init() {
    applyTheme(S.getTheme());
    buildActivityGrid();
    buildSymptomChips();
    selectActivityType('gym');
    setDuration(60);
    bindEvents();

    state.data = await S.loadData();
    renderToday();

    // Register Service Worker for offline PWA support when served over http/https
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
