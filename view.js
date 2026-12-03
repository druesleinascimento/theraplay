window.TheraView = (function () {
  const SCREENS = ['screen-home', 'screen-posture', 'screen-setup', 'screen-arena', 'screen-report'];
  const canvasEl = document.getElementById('gameCanvas');
  let ctx = null;
  if (canvasEl) {
    try {
      // alpha: false sem desynchronized evita flashes/tearing de buffer frontal no Android
      ctx = canvasEl.getContext('2d', { alpha: false }) || canvasEl.getContext('2d');
    } catch (e) {
      ctx = canvasEl.getContext('2d');
    }
  }
  let audioCtx = null;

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
        display: 'fullscreen',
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
        ? 'bg-emerald-950/85 border-emerald-400 shadow-lg'
        : 'bg-slate-950/75 border-slate-800 hover:border-slate-600';
      const dotCls = active
        ? 'bg-emerald-400 border-emerald-200'
        : 'bg-slate-800 border-slate-600';
      const lockBadgeCls = opt.strictLock
        ? 'bg-amber-500/20 border-amber-400/60 text-amber-300'
        : 'bg-slate-800 border-slate-700 text-slate-300';

      return `
        <button type="button" data-focus="${opt.value}"
          class="focus-card w-full text-left p-2.5 rounded-2xl border-2 transition flex items-start gap-2.5 cursor-pointer ${borderCls}">
          <span class="w-4 h-4 rounded-full border-2 mt-0.5 shrink-0 ${dotCls}"></span>
          <div class="min-w-0 flex-1">
            <div class="flex items-center justify-between gap-2">
              <div class="text-xs font-extrabold text-white truncate">${opt.title}</div>
              <span class="px-2 py-0.5 rounded-md border text-[9px] font-black shrink-0 ${lockBadgeCls}">${opt.lockLabel}</span>
            </div>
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
        ? 'dur-btn py-2 rounded-xl text-xs font-extrabold bg-emerald-600 border border-emerald-400 text-white shadow cursor-pointer'
        : 'dur-btn py-2 rounded-xl text-xs font-extrabold bg-slate-800 border border-slate-700 text-slate-300 cursor-pointer';
    });
  }

  function updateTargetSizePills(scale) {
    document.querySelectorAll('.size-btn').forEach(btn => {
      const isSelected = Math.abs(parseFloat(btn.dataset.scale) - scale) < 0.001;
      btn.className = isSelected
        ? 'size-btn py-2 rounded-xl text-xs font-extrabold bg-emerald-600 border border-emerald-400 text-white shadow cursor-pointer'
        : 'size-btn py-2 rounded-xl text-xs font-extrabold bg-slate-800 border border-slate-700 text-slate-300 cursor-pointer';
    });
  }

  function updateHardwareLabels(state) {
    const camLbl = document.getElementById('lblCameraMode');
    if (camLbl) {
      camLbl.textContent = state.cameraFacing === 'user' ? 'Frontal (Selfie)' : 'Traseira (Tripé/TV)';
    }
    const qualLbl = document.getElementById('lblQualityMode');
    if (qualLbl) {
      qualLbl.textContent = state.qualityMode === 'hd' ? 'HD Nítido (720p)' : 'Equilibrado (480p)';
    }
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
    const st = model.state.calibStatus;
    const items = [
      { ok: st.head, label: 'Cabeça' },
      { ok: st.sternum, label: 'Esterno' },
      { ok: st.navel, label: 'Umbigo' },
      { ok: st.rElbow && st.lElbow, label: 'Cotovelos (90°)' },
      { ok: st.rHand && st.lHand, label: 'Mãos (90°)' }
    ];

    container.innerHTML = items.map(it => {
      const cls = it.ok
        ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
        : 'bg-rose-500/20 border-rose-500/60 text-rose-200';
      return `<span class="px-2 py-0.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 ${cls}"><span>${it.ok ? '✓' : '✕'}</span><span>${it.label}</span></span>`;
    }).join('');
  }

  function updateCalibrationProgress(pct, text, isOk) {
    document.getElementById('calibProgressBar').style.width = pct + '%';
    const el = document.getElementById('calibStatusText');
    el.textContent = text;
    el.className = isOk
      ? 'text-[11px] font-extrabold text-emerald-300 mt-1'
      : 'text-[11px] font-semibold text-amber-200 mt-1';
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
    document.getElementById('hudEcoBadge').classList.toggle('hidden', !state.ecoThrottle);

    const t = state.target;
    const limbBadge = document.getElementById('hudLimbBadge');
    const promptEl = document.getElementById('hudPrompt');

    if (t) {
      if (promptEl && t.promptText) promptEl.textContent = t.promptText;
      if (limbBadge) {
        limbBadge.textContent = t.label;
        if (t.requiredSide === 'left') {
          limbBadge.className = 'px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-sky-500/25 border border-sky-400 text-sky-200';
        } else {
          limbBadge.className = 'px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-emerald-500/25 border border-emerald-400 text-emerald-200';
        }
      }
    }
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
    const scale = w > 1280 ? (1280 / w) : 1;
    canvasEl.width = Math.max(480, Math.floor(w * scale));
    canvasEl.height = Math.max(270, Math.floor(h * scale));
    model.state.perf.canvasRenderRes = `${canvasEl.width}×${canvasEl.height}`;
    model.updateDrawRect(canvasEl.width, canvasEl.height, videoEl.videoWidth, videoEl.videoHeight);
    if (model.state.target) {
      model.state.target.r = model.getProportionalTargetRadius(canvasEl.width, canvasEl.height);
    }
    return { w: canvasEl.width, h: canvasEl.height };
  }

  function getCanvasDimensions() {
    return { w: canvasEl.width, h: canvasEl.height };
  }

  // =========================================================================
  // DESENHO DOS GUIAS 90°/90° (CABEÇA, ESTERNO, UMBIGO, COTOVELOS E MÃOS)
  // =========================================================================
  function drawGuideZone(x, y, r, title, subtitle, color, isSatisfied) {
    ctx.save();
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = isSatisfied ? 'rgba(34, 197, 94, 0.25)' : 'rgba(15, 23, 42, 0.62)';
    ctx.fill();
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = isSatisfied ? '#4ade80' : color;
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = isSatisfied ? '#bbf7d0' : '#ffffff';
    ctx.font = '900 10.5px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, x, y - 2);

    ctx.fillStyle = isSatisfied ? '#4ade80' : color;
    ctx.font = 'bold 9px system-ui, sans-serif';
    ctx.fillText(isSatisfied ? 'OK ✓' : subtitle, x, y + 10);
    ctx.restore();
  }

  function drawCalibrationGuides(model, w, h) {
    const st = model.state.calibStatus;

    const centerX = model.toScreenX(0.5);
    const rShoulderX = model.toScreenX(0.37);
    const lShoulderX = model.toScreenX(0.63);
    const rElbowX = model.toScreenX(0.21);
    const lElbowX = model.toScreenX(0.79);

    const headY = h * 0.25;
    const sternumY = h * 0.45;
    const navelY = h * 0.69;
    const elbow90Y = h * 0.45;
    const hand90Y = h * 0.25;

    // Eixo vertical central: Cabeça -> Esterno -> Umbigo
    ctx.save();
    ctx.setLineDash([6, 6]);
    ctx.strokeStyle = (st.head && st.sternum && st.navel) ? 'rgba(74, 222, 128, 0.85)' : 'rgba(253, 224, 71, 0.55)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(centerX, headY);
    ctx.lineTo(centerX, navelY);
    ctx.stroke();

    // Silhueta guia 90°/90°: Ombro -> Cotovelo (90°) -> Mão (90°)
    ctx.strokeStyle = st.arms90 ? 'rgba(74, 222, 128, 0.85)' : 'rgba(148, 163, 184, 0.65)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(rShoulderX, elbow90Y);
    ctx.lineTo(rElbowX, elbow90Y);
    ctx.lineTo(rElbowX, hand90Y);
    ctx.moveTo(lShoulderX, elbow90Y);
    ctx.lineTo(lElbowX, elbow90Y);
    ctx.lineTo(lElbowX, hand90Y);
    ctx.stroke();
    ctx.restore();

    // Marcadores centrais
    drawGuideZone(centerX, headY, 30, 'CABEÇA', 'Enquadre', '#fde047', st.head);
    drawGuideZone(centerX, sternumY, 34, 'ESTERNO', 'Meio peito', '#fb923c', st.sternum);
    drawGuideZone(centerX, navelY, 34, 'UMBIGO', 'Barriga', '#f472b6', st.navel);

    // Marcadores explícitos de Cotovelos (90° na altura dos ombros)
    drawGuideZone(rElbowX, elbow90Y, 34, 'COTOVELO D', '90° ombro', '#a3e635', st.rElbow);
    drawGuideZone(lElbowX, elbow90Y, 34, 'COTOVELO E', '90° ombro', '#22d3ee', st.lElbow);

    // Marcadores explícitos de Mãos (90° ao alto)
    drawGuideZone(rElbowX, hand90Y, 35, 'MÃO DIR.', 'Ao alto', '#4ade80', st.rHand);
    drawGuideZone(lElbowX, hand90Y, 35, 'MÃO ESQ.', 'Ao alto', '#38bdf8', st.lHand);
  }

  function drawSkeleton(model, landmarks, isCalibration) {
    if (!ctx) return;
    const st = model.state;
    const conns = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16]];

    ctx.strokeStyle = isCalibration
      ? (st.calibStatus.allRequiredOk ? 'rgba(74, 222, 128, 0.92)' : 'rgba(251, 191, 36, 0.85)')
      : (st.projectorMode ? 'rgba(163, 230, 53, 0.85)' : 'rgba(134, 239, 172, 0.65)');
    ctx.lineWidth = (isCalibration || st.projectorMode) ? 4 : 2.8;

    conns.forEach(([a, b]) => {
      const lmA = landmarks[a], lmB = landmarks[b];
      if (lmA && lmB && lmA.visibility > 0.45 && lmB.visibility > 0.45) {
        ctx.beginPath();
        ctx.moveTo(model.toScreenX(lmA.x), model.toScreenY(lmA.y));
        ctx.lineTo(model.toScreenX(lmB.x), model.toScreenY(lmB.y));
        ctx.stroke();
      }
    });

    // Eixo anatômico superior: Cabeça -> Linha do Esterno -> Umbigo / Barriga
    const upperPts = model.getUpperAnatomicalPoints(landmarks);
    if (upperPts && upperPts.sternum && upperPts.navel) {
      ctx.save();
      ctx.strokeStyle = isCalibration ? '#38bdf8' : 'rgba(56, 189, 248, 0.65)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      if (upperPts.head) {
        ctx.moveTo(upperPts.head.x, upperPts.head.y);
        ctx.lineTo(upperPts.sternum.x, upperPts.sternum.y);
      } else {
        ctx.moveTo(upperPts.sternum.x, upperPts.sternum.y);
      }
      ctx.lineTo(upperPts.navel.x, upperPts.navel.y);
      ctx.stroke();

      [upperPts.head, upperPts.sternum, upperPts.navel].forEach(pt => {
        if (!pt) return;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, isCalibration ? 8 : 5.5, 0, Math.PI * 2);
        ctx.fillStyle = '#0ea5e9';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
      });
      ctx.restore();
    }

    // Marcadores articulares dos Ombros (11,12) e Cotovelos (13,14) sempre visíveis
    [11, 12, 13, 14].forEach(idx => {
      const lm = landmarks[idx];
      if (lm && lm.visibility > 0.42) {
        const isElbow = (idx === 13 || idx === 14);
        ctx.beginPath();
        ctx.arc(model.toScreenX(lm.x), model.toScreenY(lm.y), isCalibration ? 8.5 : (isElbow ? 6.5 : 5), 0, Math.PI * 2);
        ctx.fillStyle = isElbow ? '#facc15' : '#34d399';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
      }
    });

    // Na calibração, destaca também punhos/mãos (15, 16)
    if (isCalibration) {
      [15, 16].forEach(idx => {
        const lm = landmarks[idx];
        if (lm && lm.visibility > 0.42) {
          ctx.beginPath();
          ctx.arc(model.toScreenX(lm.x), model.toScreenY(lm.y), 9, 0, Math.PI * 2);
          ctx.fillStyle = model.isPointVisible(landmarks, idx) ? '#22c55e' : '#f43f5e';
          ctx.fill();
          ctx.lineWidth = 2.5;
          ctx.strokeStyle = '#ffffff';
          ctx.stroke();
        }
      });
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

    ctx.fillStyle = st.projectorMode ? 'rgba(2, 20, 10, 0.48)' : 'rgba(5, 46, 22, 0.16)';
    ctx.fillRect(0, 0, w, h);

    const landmarks = st.smoothedLandmarks;

    if (st.phase === 'calibrating') {
      ctx.save();
      ctx.setLineDash([12, 8]);
      ctx.strokeStyle = st.calibStatus.allRequiredOk ? '#4ade80' : 'rgba(250, 204, 21, 0.6)';
      ctx.lineWidth = 3;
      ctx.strokeRect(w * 0.11, h * 0.14, w * 0.78, h * 0.78);
      ctx.restore();

      drawCalibrationGuides(model, w, h);
      if (personDetected) drawSkeleton(model, landmarks, true);
      return;
    }

    const t = st.target;

    if (personDetected) {
      const axisX = model.getBodyAxisX(landmarks, w);

      if (st.focusMode === 'midline') {
        ctx.save();
        ctx.setLineDash([10, 8]);
        ctx.strokeStyle = st.projectorMode ? 'rgba(250, 204, 21, 0.8)' : 'rgba(250, 204, 21, 0.52)';
        ctx.lineWidth = st.projectorMode ? 3.5 : 2.5;
        ctx.beginPath();
        ctx.moveTo(axisX, 64);
        ctx.lineTo(axisX, h - 16);
        ctx.stroke();
        ctx.restore();
      }

      drawSkeleton(model, landmarks, false);

      const effectors = model.getActiveEffectors(landmarks);
      const baseMarkerR = st.projectorMode ? 15 : 11;
      const hitPad = st.projectorMode ? 18 : 14;

      effectors.forEach(eff => {
        const isLockedActiveLimb = t && (!t.requiredSide || eff.side === t.requiredSide);
        const r = isLockedActiveLimb && t.requiredSide ? baseMarkerR + 4 : baseMarkerR;

        ctx.beginPath();
        ctx.arc(eff.x, eff.y, r, 0, Math.PI * 2);

        if (isLockedActiveLimb) {
          ctx.fillStyle = eff.side === 'left' ? '#0ea5e9' : '#22c55e';
          ctx.globalAlpha = 1;
        } else {
          ctx.fillStyle = 'rgba(148, 163, 184, 0.45)';
          ctx.globalAlpha = 0.65;
        }
        ctx.fill();
        ctx.lineWidth = isLockedActiveLimb ? 3.5 : 2;
        ctx.strokeStyle = isLockedActiveLimb ? '#ffffff' : 'rgba(255,255,255,0.4)';
        ctx.stroke();
        ctx.globalAlpha = 1;

        if (onEffectorTick) onEffectorTick(eff, axisX, hitPad);
      });
    } else {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(w / 2 - 175, h - 62, 350, 36);
      ctx.fillStyle = '#fde047';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Retorne ao campo de visão da câmera', w / 2, h - 40);
    }

    if (t) {
      const isLeftLocked = t.requiredSide === 'left';
      t.pulse = (t.pulse + 0.09) % (Math.PI * 2);
      const outerR = t.r + Math.sin(t.pulse) * 5;

      const haloFill = isLeftLocked ? 'rgba(14, 165, 233, 0.32)' : 'rgba(34, 197, 94, 0.28)';
      const coreFill = isLeftLocked ? '#0284c7' : '#16a34a';
      const strokeCol = isLeftLocked ? '#e0f2fe' : '#dcfce7';

      ctx.beginPath();
      ctx.arc(t.x, t.y, outerR + (st.projectorMode ? 10 : 7), 0, Math.PI * 2);
      ctx.fillStyle = haloFill;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
      ctx.fillStyle = coreFill;
      ctx.fill();
      ctx.lineWidth = st.projectorMode ? 5 : 3.5;
      ctx.strokeStyle = strokeCol;
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = `900 ${Math.max(10, Math.round(t.r * 0.35))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(t.label, t.x, t.y);
      ctx.textBaseline = 'alphabetic';
    }

    const now = performance.now();
    if (st.wrongLimbBanner && now < st.wrongLimbBanner.until) {
      const boxW = Math.min(w - 32, 360);
      const boxX = (w - boxW) / 2;
      const boxY = h - 72;

      ctx.save();
      ctx.fillStyle = 'rgba(159, 18, 57, 0.94)';
      ctx.strokeStyle = '#fda4af';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, boxW, 44, 14);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = '900 15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`⚠ ${st.wrongLimbBanner.text}`, w / 2, boxY + 27);
      ctx.restore();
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
    document.getElementById('symmetryLabelLeft').textContent = `Mão Esquerda: ${reportData.hitsLeft} (${leftPct}%)`;
    document.getElementById('symmetryLabelRight').textContent = `Mão Direita: ${reportData.hitsRight} (${rightPct}%)`;
    document.getElementById('symmetryBarLeft').style.width = `${leftPct}%`;
    document.getElementById('symmetryBarRight').style.width = `${rightPct}%`;
  }

  function renderPerfModal(summary) {
    const container = document.getElementById('perfDetailsContainer');
    if (!container) return;

    const statusBadge = summary.ecoActivated
      ? '<span class="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400 text-amber-300 font-black text-[10px]">DOWNGRADE / ECO ATIVADO</span>'
      : '<span class="px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400 text-emerald-300 font-black text-[10px]">SEM DOWNGRADE</span>';

    container.innerHTML = `
      <div class="grid grid-cols-3 gap-2">
        <div class="p-3 rounded-2xl bg-slate-950 border border-slate-800 text-center">
          <div class="text-[10px] font-bold uppercase text-slate-400">FPS Médio</div>
          <div class="text-xl font-black text-emerald-400 mt-0.5">${summary.avgFps}</div>
        </div>
        <div class="p-3 rounded-2xl bg-slate-950 border border-slate-800 text-center">
          <div class="text-[10px] font-bold uppercase text-slate-400">FPS Mín / Máx</div>
          <div class="text-base font-black text-white mt-1">${summary.minFps} / ${summary.maxFps}</div>
        </div>
        <div class="p-3 rounded-2xl bg-slate-950 border border-slate-800 text-center">
          <div class="text-[10px] font-bold uppercase text-slate-400">Latência IA</div>
          <div class="text-base font-black text-sky-400 mt-1">${summary.avgAiMs ? summary.avgAiMs + ' ms' : '--'}</div>
        </div>
      </div>

      <div class="p-3 rounded-2xl bg-slate-950 border border-slate-800 space-y-2">
        <div class="flex items-center justify-between">
          <span class="text-slate-400">Estabilidade / Downgrade:</span>
          ${statusBadge}
        </div>
        <div class="flex items-center justify-between">
          <span class="text-slate-400">Quedas de Frame (&lt; 30 FPS / &lt; 24 FPS):</span>
          <span class="font-bold text-white">${summary.drops30}s / ${summary.drops24}s</span>
        </div>
        <div class="flex items-center justify-between">
          <span class="text-slate-400">Qualidade Configurada:</span>
          <span class="font-bold text-emerald-300">${summary.configuredQuality}</span>
        </div>
        <div class="flex items-center justify-between">
          <span class="text-slate-400">Resolução Real da Câmera:</span>
          <span class="font-bold text-white">${summary.actualCameraRes} (${summary.cameraFacingLabel})</span>
        </div>
        <div class="flex items-center justify-between">
          <span class="text-slate-400">Canvas Visual / Entrada IA:</span>
          <span class="font-bold text-slate-300">${summary.canvasRenderRes} / ${summary.aiInputRes}</span>
        </div>
      </div>
    `;

    document.getElementById('perfModal').classList.remove('hidden');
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
          <button type="button" data-idx="${idx}" class="copy-hist-btn px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white font-bold shrink-0 cursor-pointer">Copiar</button>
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
    renderPerfModal,
    renderHistoryModal,
    initAudio,
    playTone
  };
})();
