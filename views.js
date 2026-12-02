window.TheraView = (function () {
  const SCREENS = ['screen-home', 'screen-posture', 'screen-setup', 'screen-arena', 'screen-report'];
  const canvasEl = document.getElementById('gameCanvas');
  let ctx = null;
  if (canvasEl) {
    try {
      ctx = canvasEl.getContext('2d', { alpha: false }) || canvasEl.getContext('2d');
    } catch (e) {
      ctx = canvasEl.getContext('2d');
    }
  }
  let audioCtx = null;

  // Injeta ícone e manifesto PWA com proteção contra bloqueios de WebView
  (function initPwaManifest() {
    try {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="110" fill="#15803d"/><circle cx="256" cy="150" r="44" fill="#dcfce7"/><path d="M136 235 Q256 205 376 235" stroke="#4ade80" stroke-width="34" stroke-linecap="round" fill="none"/><path d="M256 215 L256 325 M256 325 L190 425 M256 325 L322 425" stroke="#ffffff" stroke-width="34" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>`;
      const iconUrl = 'data:image/svg+xml;base64,' + btoa(svg);

      const link = document.createElement('link');
      link.rel = 'icon';
      link.href = iconUrl;
      document.head.appendChild(link);

      const manifest = {
        name: 'TheraPlay — Fisioterapia Interativa',
        short_name: 'TheraPlay',
        start_url: window.location.href,
        display: 'standalone',
        orientation: 'landscape',
        background_color: '#052e16',
        theme_color: '#15803d',
        icons: [{ src: iconUrl, sizes: '512x512', type: 'image/svg+xml', purpose: 'any maskable' }]
      };
      const mLink = document.createElement('link');
      mLink.rel = 'manifest';
      mLink.href = URL.createObjectURL(new Blob([JSON.stringify(manifest)], { type: 'application/manifest+json' }));
      document.head.appendChild(mLink);
    } catch (e) {}
  })();

  function showScreen(screenId) {
    SCREENS.forEach(id => {
      const el = document.getElementById(id);
      if (!el) return;
      if (id === screenId) {
        el.classList.remove('hidden');
        if (id !== 'screen-arena') el.classList.add('flex');
        el.scrollTop = 0;
      } else {
        el.classList.add('hidden');
        el.classList.remove('flex');
      }
    });
  }

  function renderSetupScreen(model) {
    const cfg = model.SESSION_CONFIGS[model.state.segmentMode];
    if (!cfg) return;

    document.getElementById('setupPostureBadge').textContent = cfg.badge;
    document.getElementById('calibSessionTitle').textContent = cfg.calibTitle;

    const listEl = document.getElementById('focusCardsList');
    listEl.innerHTML = cfg.focusOptions.map(opt => {
      const active = opt.value === model.state.focusMode;
      const borderCls = active
        ? 'bg-emerald-950/80 border-emerald-400 shadow-lg'
        : 'bg-slate-950/70 border-slate-800 hover:border-slate-600';
      const dotCls = active
        ? 'bg-emerald-400 border-emerald-200'
        : 'bg-slate-800 border-slate-600';

      return `
        <button type="button" data-focus="${opt.value}"
          class="focus-card w-full text-left p-2.5 sm:p-3 rounded-2xl border-2 transition flex items-start gap-2.5 cursor-pointer ${borderCls}">
          <span class="w-4 h-4 rounded-full border-2 mt-0.5 shrink-0 ${dotCls}"></span>
          <div>
            <div class="text-xs sm:text-sm font-extrabold text-white">${opt.title}</div>
            <div class="text-[11px] text-slate-300 mt-0.5 leading-snug">${opt.desc}</div>
          </div>
        </button>
      `;
    }).join('');
  }

  function updateDurationPills(sec) {
    document.querySelectorAll('.dur-btn').forEach(btn => {
      const isSelected = parseInt(btn.dataset.sec, 10) === sec;
      btn.className = isSelected
        ? 'dur-btn py-1.5 sm:py-2 rounded-xl text-xs font-extrabold bg-emerald-600 border border-emerald-400 text-white shadow'
        : 'dur-btn py-1.5 sm:py-2 rounded-xl text-xs font-extrabold bg-slate-800 border border-slate-700 text-slate-300';
    });
  }

  function updateTargetSizePills(scale) {
    document.querySelectorAll('.size-btn').forEach(btn => {
      const isSelected = Math.abs(parseFloat(btn.dataset.scale) - scale) < 0.001;
      btn.className = isSelected
        ? 'size-btn py-1.5 sm:py-2 rounded-xl text-xs font-extrabold bg-emerald-600 border border-emerald-400 text-white shadow'
        : 'size-btn py-1.5 sm:py-2 rounded-xl text-xs font-extrabold bg-slate-800 border border-slate-700 text-slate-300';
    });
  }

  function updateHardwareLabels(state) {
    document.getElementById('lblCameraMode').textContent =
      state.cameraFacing === 'user' ? 'Frontal (Selfie)' : 'Traseira (Tripé/TV)';
    document.getElementById('lblQualityMode').textContent =
      state.qualityMode === 'ultra' ? 'Ultra Leve (60 FPS)' : 'Equilibrado (HD)';
  }

  function updateLoadingUi(title, stepText, percent) {
    document.getElementById('loadingTitle').textContent = title;
    document.getElementById('loadingStepText').textContent = stepText;
    document.getElementById('loadingProgressBar').style.width = percent + '%';
  }

  function setLoadingVisible(visible) {
    document.getElementById('loadingOverlay').classList.toggle('hidden', !visible);
  }

  function setArenaHudMode(mode) {
    const calHud = document.getElementById('calibrationHud');
    const sesHud = document.getElementById('sessionHud');
    if (mode === 'calibrating') {
      calHud.classList.remove('hidden');
      sesHud.classList.add('hidden');
    } else if (mode === 'playing') {
      calHud.classList.add('hidden');
      sesHud.classList.remove('hidden');
    } else {
      calHud.classList.add('hidden');
      sesHud.classList.add('hidden');
    }
  }

  function renderCalibrationBadges(model) {
    const container = document.getElementById('calibBadgesRow');
    const seg = model.state.segmentMode;
    const st = model.state.calibStatus;
    const items = [];

    if (seg === 'upper_body') {
      items.push({ key: 'trunk', label: 'Tronco (Ombros/Quadril)' });
      items.push({ key: 'upper', label: 'Membros Superiores (MMSS)' });
    } else if (seg === 'lower_body') {
      items.push({ key: 'pelvis', label: 'Cintura / Ílio (Quadril)' });
      items.push({ key: 'lower', label: 'Joelhos e Pés (MMII)' });
    } else {
      items.push({ key: 'head', label: 'Cabeça' });
      items.push({ key: 'trunk', label: 'Tronco e Cintura' });
      items.push({ key: 'upper', label: 'MMSS' });
      items.push({ key: 'lower', label: 'MMII' });
    }

    container.innerHTML = items.map(it => {
      const ok = st[it.key];
      const cls = ok
        ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
        : 'bg-rose-500/20 border-rose-500/60 text-rose-200';
      return `<span class="px-2.5 py-0.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 ${cls}"><span>${ok ? '✓' : '✕'}</span><span>${it.label}</span></span>`;
    }).join('');
  }

  function updateCalibrationProgress(pct, text, isOk) {
    document.getElementById('calibProgressBar').style.width = pct + '%';
    const el = document.getElementById('calibStatusText');
    el.textContent = text;
    el.className = isOk
      ? 'text-[11px] sm:text-xs font-extrabold text-emerald-300 mt-1.5'
      : 'text-[11px] sm:text-xs font-semibold text-amber-200 mt-1.5';
  }

  function formatTime(sec) {
    const m = Math.floor(Math.max(0, sec) / 60);
    const s = Math.max(0, sec) % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function updateSessionHud(state) {
    document.getElementById('hudTimer').textContent = formatTime(state.remainingSec);
    document.getElementById('hudScore').textContent = state.score;
    document.getElementById('hudFps').textContent = state.currentFps;
    if (state.target && state.target.promptText) {
      document.getElementById('hudPrompt').textContent = state.target.promptText;
    }
    document.getElementById('hudEcoBadge').classList.toggle('hidden', !state.ecoThrottle);
  }

  function applyProjectorHudStyle(projectorMode) {
    const timerEl = document.getElementById('hudTimer');
    const scoreEl = document.getElementById('hudScore');
    timerEl.className = projectorMode
      ? 'text-2xl sm:text-3xl font-black tabular-nums text-yellow-300'
      : 'text-xl sm:text-2xl font-black tabular-nums text-white';
    scoreEl.className = projectorMode
      ? 'text-2xl sm:text-3xl font-black tabular-nums text-lime-300'
      : 'text-xl sm:text-2xl font-black tabular-nums text-emerald-300';
  }

  function resizeCanvas(model, videoEl) {
    const arena = document.getElementById('screen-arena');
    const rect = arena.getBoundingClientRect();
    const w = rect.width || window.innerWidth;
    const h = rect.height || window.innerHeight;
    const scale = w > 960 ? (960 / w) : 1;
    canvasEl.width = Math.max(320, Math.floor(w * scale));
    canvasEl.height = Math.max(200, Math.floor(h * scale));
    model.updateDrawRect(canvasEl.width, canvasEl.height, videoEl.videoWidth, videoEl.videoHeight);
    if (model.state.target) {
      model.state.target.r = model.getProportionalTargetRadius(canvasEl.width, canvasEl.height);
    }
    return { w: canvasEl.width, h: canvasEl.height };
  }

  function getCanvasDimensions() {
    return { w: canvasEl.width, h: canvasEl.height };
  }

  function drawSkeleton(model, landmarks, isCalibration) {
    if (!ctx) return;
    const st = model.state;
    let conns = [];
    if (st.segmentMode === 'upper_body') {
      conns = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24]];
    } else if (st.segmentMode === 'lower_body') {
      conns = [[23, 24], [23, 25], [25, 27], [27, 31], [24, 26], [26, 28], [28, 32]];
    } else {
      conns = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28]];
    }

    ctx.strokeStyle = isCalibration
      ? (st.calibStatus.allRequiredOk ? 'rgba(74, 222, 128, 0.9)' : 'rgba(251, 191, 36, 0.75)')
      : (st.projectorMode ? 'rgba(163, 230, 53, 0.85)' : 'rgba(134, 239, 172, 0.55)');
    ctx.lineWidth = (isCalibration || st.projectorMode) ? 4 : 2.5;

    conns.forEach(([a, b]) => {
      const lmA = landmarks[a], lmB = landmarks[b];
      if (lmA && lmB && lmA.visibility > 0.42 && lmB.visibility > 0.42) {
        ctx.beginPath();
        ctx.moveTo(model.toScreenX(lmA.x), model.toScreenY(lmA.y));
        ctx.lineTo(model.toScreenX(lmB.x), model.toScreenY(lmB.y));
        ctx.stroke();
      }
    });

    if (isCalibration) {
      let pts = [];
      if (st.segmentMode === 'upper_body') pts = [11, 12, 13, 14, 15, 16, 23, 24];
      else if (st.segmentMode === 'lower_body') pts = [23, 24, 25, 26, 27, 28];
      else pts = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];

      pts.forEach(idx => {
        const lm = landmarks[idx];
        if (lm && lm.visibility > 0.35) {
          ctx.beginPath();
          ctx.arc(model.toScreenX(lm.x), model.toScreenY(lm.y), 9, 0, Math.PI * 2);
          ctx.fillStyle = model.isPointVisible(landmarks, idx) ? '#22c55e' : '#f43f5e';
          ctx.fill();
          ctx.lineWidth = 2.5;
          ctx.strokeStyle = '#ffffff';
          ctx.stroke();
        }
      });

      if (st.segmentMode === 'lower_body' && st.calibStatus.pelvis) {
        ctx.save();
        ctx.setLineDash([6, 6]);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(model.toScreenX(landmarks[23].x), model.toScreenY(landmarks[23].y));
        ctx.lineTo(model.toScreenX(landmarks[24].x), model.toScreenY(landmarks[24].y));
        ctx.stroke();
        ctx.restore();
      } else if (st.calibStatus.trunk) {
        ctx.save();
        ctx.setLineDash([6, 6]);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(model.toScreenX(landmarks[11].x), model.toScreenY(landmarks[11].y));
        ctx.lineTo(model.toScreenX(landmarks[12].x), model.toScreenY(landmarks[12].y));
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  function renderArenaFrame(model, videoEl, personDetected, onEffectorTick) {
    if (!ctx) return;
    const st = model.state;
    const w = canvasEl.width;
    const h = canvasEl.height;
    const dr = st.drawRect;

    if (videoEl.readyState >= 2) {
      ctx.save();
      if (st.mirror) {
        ctx.translate(w, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(videoEl, w - (dr.x + dr.w), dr.y, dr.w, dr.h);
      } else {
        ctx.drawImage(videoEl, dr.x, dr.y, dr.w, dr.h);
      }
      ctx.restore();
    } else {
      ctx.fillStyle = '#052e16';
      ctx.fillRect(0, 0, w, h);
    }

    ctx.fillStyle = st.projectorMode ? 'rgba(2, 20, 10, 0.52)' : 'rgba(5, 46, 22, 0.24)';
    ctx.fillRect(0, 0, w, h);

    const landmarks = st.smoothedLandmarks;

    if (st.phase === 'calibrating') {
      ctx.save();
      ctx.setLineDash([12, 8]);
      ctx.strokeStyle = st.calibStatus.allRequiredOk ? '#4ade80' : 'rgba(250, 204, 21, 0.75)';
      ctx.lineWidth = 3.5;
      ctx.strokeRect(w * 0.14, h * 0.14, w * 0.72, h * 0.72);
      ctx.restore();

      if (personDetected) drawSkeleton(model, landmarks, true);
      return;
    }

    if (personDetected) {
      const axisX = model.getBodyAxisX(landmarks, w);

      if (st.focusMode === 'midline' || st.focusMode === 'full_midline') {
        ctx.save();
        ctx.setLineDash([10, 8]);
        ctx.strokeStyle = st.projectorMode ? 'rgba(250, 204, 21, 0.8)' : 'rgba(250, 204, 21, 0.45)';
        ctx.lineWidth = st.projectorMode ? 3.5 : 2;
        ctx.beginPath();
        ctx.moveTo(axisX, 54);
        ctx.lineTo(axisX, h - 16);
        ctx.stroke();
        ctx.restore();
      }

      if (st.segmentMode === 'upper_body' && st.focusMode === 'upper' && st.baseline.calibrated) {
        ctx.save();
        ctx.setLineDash([6, 6]);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(40, st.baseline.shoulderCenterY);
        ctx.lineTo(w - 40, st.baseline.shoulderCenterY);
        ctx.stroke();
        ctx.restore();
      }

      drawSkeleton(model, landmarks, false);

      const effectors = model.getActiveEffectors(landmarks);
      const markerR = st.projectorMode ? 16 : 12;
      const hitPad = st.projectorMode ? 18 : 14;

      effectors.forEach(eff => {
        ctx.beginPath();
        ctx.arc(eff.x, eff.y, markerR, 0, Math.PI * 2);
        ctx.fillStyle = eff.limbGroup === 'upper' ? '#22c55e' : '#f59e0b';
        ctx.fill();
        ctx.lineWidth = st.projectorMode ? 3.5 : 2.5;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();

        if (onEffectorTick) onEffectorTick(eff, axisX, hitPad);
      });
    } else {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
      ctx.fillRect(w / 2 - 175, h - 62, 350, 36);
      ctx.fillStyle = '#fde047';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Retorne ao campo de visão da câmera', w / 2, h - 40);
    }

    const t = st.target;
    if (t) {
      const isUpper = t.limbType === 'upper';
      t.pulse = (t.pulse + 0.09) % (Math.PI * 2);
      const outerR = t.r + Math.sin(t.pulse) * 5;

      ctx.beginPath();
      ctx.arc(t.x, t.y, outerR + (st.projectorMode ? 10 : 7), 0, Math.PI * 2);
      ctx.fillStyle = isUpper
        ? (st.projectorMode ? 'rgba(163, 230, 53, 0.38)' : 'rgba(34, 197, 94, 0.28)')
        : (st.projectorMode ? 'rgba(251, 191, 36, 0.42)' : 'rgba(245, 158, 11, 0.30)');
      ctx.fill();

      ctx.beginPath();
      ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
      ctx.fillStyle = isUpper
        ? (st.projectorMode ? '#22c55e' : '#16a34a')
        : (st.projectorMode ? '#f59e0b' : '#d97706');
      ctx.fill();
      ctx.lineWidth = st.projectorMode ? 5 : 3.5;
      ctx.strokeStyle = isUpper ? '#dcfce7' : '#fef08a';
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = `900 ${Math.max(11, Math.round(t.r * 0.42))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(t.label, t.x, t.y);
      ctx.textBaseline = 'alphabetic';
    }

    st.shockwaves = st.shockwaves.filter(sw => sw.alpha > 0.05);
    st.shockwaves.forEach(sw => {
      sw.r += 4.5;
      sw.alpha *= 0.88;
      ctx.save();
      ctx.globalAlpha = sw.alpha;
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = st.projectorMode ? 5 : 3;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    });

    st.particles = st.particles.filter(p => p.alpha > 0.05);
    st.particles.forEach(p => {
      p.x += p.vx;
      p.y += p.vy;
      p.alpha *= 0.9;
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;

    st.floatingTexts = st.floatingTexts.filter(ft => ft.alpha > 0.05);
    st.floatingTexts.forEach(ft => {
      ft.y -= 1.1;
      ft.alpha *= 0.95;
      ctx.globalAlpha = ft.alpha;
      ctx.font = st.projectorMode ? 'bold 18px system-ui, sans-serif' : 'bold 14px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    });
    ctx.globalAlpha = 1;
  }

  function renderReportScreen(reportData) {
    document.getElementById('statHits').textContent = reportData.score;
    document.getElementById('statAvgReaction').textContent = reportData.avgAll ? `${reportData.avgAll} ms` : '--';
    document.getElementById('statSymmetry').textContent = reportData.totalSideHits ? `${reportData.symmetryPct}%` : '--';
    document.getElementById('statExtraLabel').textContent = reportData.extraLabel;
    document.getElementById('statMidline').textContent = reportData.extraValue;
    document.getElementById('reportTextArea').value = reportData.reportText;

    const total = reportData.hitsLeft + reportData.hitsRight;
    const leftPct = total > 0 ? Math.round((reportData.hitsLeft / total) * 100) : 50;
    const rightPct = total > 0 ? (100 - leftPct) : 50;
    document.getElementById('symmetryLabelLeft').textContent = `Lado Esquerdo: ${reportData.hitsLeft} (${leftPct}%)`;
    document.getElementById('symmetryLabelRight').textContent = `Lado Direito: ${reportData.hitsRight} (${rightPct}%)`;
    document.getElementById('symmetryBarLeft').style.width = `${leftPct}%`;
    document.getElementById('symmetryBarRight').style.width = `${rightPct}%`;
  }

  function renderHistoryModal(list, onCopyItem) {
    const container = document.getElementById('historyList');
    if (list.length === 0) {
      container.innerHTML = '<p class="text-slate-400 text-center py-8">Nenhuma sessão registrada neste aparelho ainda.</p>';
    } else {
      container.innerHTML = list.map((item, idx) => `
        <div class="p-3 rounded-2xl bg-slate-800/90 border border-slate-700 flex items-center justify-between gap-2">
          <div>
            <div class="font-bold text-white">${item.patient} <span class="text-slate-400 font-normal">• ${item.date}</span></div>
            <div class="text-emerald-400 mt-0.5">Acertos: ${item.score} • Reação: ${item.avgMs || '--'}ms • Simetria: ${item.symmetry}%</div>
          </div>
          <button type="button" data-idx="${idx}" class="copy-hist-btn px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white font-bold shrink-0">Copiar</button>
        </div>
      `).join('');

      container.querySelectorAll('.copy-hist-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const idx = parseInt(btn.dataset.idx, 10);
          if (onCopyItem) onCopyItem(list[idx]);
          btn.textContent = 'Copiado!';
          setTimeout(() => { btn.textContent = 'Copiar'; }, 1500);
        });
      });
    }
    document.getElementById('historyModal').classList.remove('hidden');
  }

  function initAudio() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
  }

  function playTone(enabled, freqs, type, stepSec, durSec) {
    if (!enabled || !audioCtx) return;
    try {
      freqs.forEach((freq, idx) => {
        const now = audioCtx.currentTime + idx * stepSec;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0.22, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + durSec);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now);
        osc.stop(now + durSec + 0.01);
      });
    } catch (e) {}
  }

  return {
    showScreen,
    renderSetupScreen,
    updateDurationPills,
    updateTargetSizePills,
    updateHardwareLabels,
    updateLoadingUi,
    setLoadingVisible,
    setArenaHudMode,
    renderCalibrationBadges,
    updateCalibrationProgress,
    updateSessionHud,
    applyProjectorHudStyle,
    resizeCanvas,
    getCanvasDimensions,
    renderArenaFrame,
    renderReportScreen,
    renderHistoryModal,
    initAudio,
    playTone
  };
})();
