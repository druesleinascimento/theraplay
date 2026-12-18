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

    const hintEl = document.getElementById('setupFocusHint');
    if (hintEl) hintEl.textContent = cfg.focusHint || '';

    const sizeBlock = document.getElementById('targetSizeBlock');
    if (sizeBlock) {
      sizeBlock.classList.toggle('hidden', cfg.showTargetSize === false);
    }

    const mapEl = document.getElementById('adventureMap');
    if (mapEl) {
      if (model.state.segmentMode !== 'full_body' || !Array.isArray(model.ADVENTURE_WORLDS)) {
        mapEl.innerHTML = '';
      } else {
        const stars = model.state.adventure ? model.state.adventure.arenaStars || 0 : 0;
        mapEl.innerHTML = `
          <div class="rounded-3xl border border-cyan-400/40 bg-gradient-to-r from-cyan-950/90 via-slate-950/90 to-emerald-950/90 p-2.5">
            <div class="flex items-center justify-between gap-2 px-1 pb-2">
              <strong class="text-[11px] font-black uppercase tracking-wider text-cyan-200">Mapa da aventura</strong>
              <span class="text-[10px] font-bold text-amber-300">Arena ${'★'.repeat(stars)}${'☆'.repeat(Math.max(0, 3 - stars))}</span>
            </div>
            <div class="grid grid-cols-5 gap-1.5">
              ${model.ADVENTURE_WORLDS.map(world => {
                const active = world.playable && model.state.focusMode === world.id;
                const cls = active
                  ? 'border-amber-300 bg-amber-400/20 text-white shadow'
                  : (world.playable ? 'border-cyan-400/60 bg-cyan-500/15 text-white hover:border-cyan-300' : 'border-slate-800 bg-slate-900/70 text-slate-500');
                return `<button type="button" ${world.playable ? `data-focus="${world.id}"` : 'disabled'} class="adventure-world min-w-0 rounded-2xl border-2 px-1.5 py-2 text-center ${cls} ${world.playable ? 'cursor-pointer' : 'cursor-not-allowed opacity-70'}">
                  <span class="block text-lg leading-none">${world.icon}</span>
                  <span class="block text-[10px] sm:text-[11px] font-black leading-tight mt-1">${world.number}. ${world.name}</span>
                  <span class="hidden sm:block text-[9px] leading-tight mt-0.5 opacity-80">${world.desc}</span>
                  <span class="block text-[8px] font-black uppercase mt-1 ${world.playable ? 'text-emerald-300' : 'text-amber-300/80'}">${world.playable ? 'Jogar' : 'Em breve'}</span>
                </button>`;
              }).join('')}
            </div>
          </div>`;
      }
    }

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
              <div class="text-xs font-extrabold text-white leading-snug">${opt.title}</div>
              <span class="px-2 py-0.5 rounded-md border text-[9px] font-black shrink-0 ${lockBadgeCls}">${opt.lockLabel}</span>
            </div>
            <div class="text-[11px] text-slate-300 mt-0.5 leading-snug">${opt.desc}</div>
          </div>
        </button>
      `;
    }).join('');

    const panel = document.getElementById('therapistPanel');
    if (panel) {
      const cfgT = model.state.therapistConfig || {};
      const isUpper = model.state.segmentMode === 'upper_body';
      const isArena = model.state.segmentMode === 'full_body' && model.state.focusMode === 'arena_balls';
      panel.classList.toggle('hidden', !(isUpper || isArena));
      const setVal = (id, value) => {
        const el = document.getElementById(id);
        if (el && document.activeElement !== el) el.value = value;
      };
      setVal('cfgPresentation', cfgT.presentation || 'universal');
      setVal('cfgPosition', cfgT.position || 'seated');
      setVal('cfgSide', cfgT.side || 'alternating');
      setVal('cfgDifficulty', cfgT.difficulty || 'normal');
      setVal('cfgLoadType', cfgT.loadType || 'halter');
      setVal('cfgLoadValue', cfgT.loadValue || '');
      setVal('cfgSets', cfgT.sets ?? 2);
      setVal('cfgReps', cfgT.reps ?? 8);
      setVal('cfgUpSec', cfgT.upSec ?? 2);
      setVal('cfgHoldSec', cfgT.holdSec ?? 3);
      setVal('cfgDownSec', cfgT.downSec ?? 3);
      setVal('cfgRestSec', cfgT.restSec ?? 30);
      const lightweightEl = document.getElementById('cfgLightweight');
      if (lightweightEl) lightweightEl.checked = !!cfgT.lightweight;
      const loadFields = document.getElementById('loadConfigFields');
      if (loadFields) {
        const showLoad = isUpper && typeof model.isStrengthMode === 'function' && model.isStrengthMode();
        loadFields.classList.toggle('hidden', !showLoad);
      }
      const hint = document.getElementById('therapistPanelHint');
      if (hint) {
        hint.textContent = model.state.focusMode === 'arena_balls'
          ? 'Arena corpo todo • universal/TheraKids/arcade'
          : (model.state.focusMode === 'forearm_rotation'
            ? 'B4 assistido pelo terapeuta'
            : 'Onda 1 MMSS');
      }
    }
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
    const recChk = document.getElementById('chkRecordSession');
    if (recChk) {
      recChk.checked = Boolean(state.recordSession);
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

  // Estado de espera dos botões que abrem a câmera: sem isso, uma câmera
  // lenta ou com defeito parecia "clique morto" — nada mudava na tela.
  const START_BUTTON_LABELS = {
    btnStartSession: 'ABRIR CÂMERA E CALIBRAR →',
    btnRestartSame: 'Repetir Sessão (Mesmo Paciente)'
  };

  function setStartButtonsBusy(busy) {
    Object.keys(START_BUTTON_LABELS).forEach(id => {
      const btn = document.getElementById(id);
      if (!btn) return;
      btn.disabled = busy;
      btn.textContent = busy ? 'Abrindo a câmera...' : START_BUTTON_LABELS[id];
      btn.classList.toggle('opacity-60', busy);
      btn.classList.toggle('cursor-wait', busy);
      btn.classList.toggle('cursor-pointer', !busy);
    });
  }

  // Aviso visível na própria tela de configuração (o alert() antigo era
  // fácil de perder e não dizia o que fazer). O botão volta a ficar
  // clicável junto, para a pessoa tentar de novo.
  function showCameraError(title, text) {
    const box = document.getElementById('cameraErrorBox');
    if (!box) return;
    document.getElementById('cameraErrorTitle').textContent = title;
    document.getElementById('cameraErrorText').textContent = text;
    box.classList.remove('hidden');
  }

  function hideCameraError() {
    const box = document.getElementById('cameraErrorBox');
    if (box) box.classList.add('hidden');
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
    const titleEl = document.getElementById('calibSessionTitle');
    const st = model.state.calibStatus;

    if (model.state.segmentMode === 'full_body') {
      if (titleEl) {
        titleEl.textContent = model.state.focusMode === 'arena_balls' ? 'Arena das Bolas: corpo todo na câmera' : 'Rastreio Básico: Cabeça, Tronco e Membros';
      }
      container.innerHTML = model.CALIB_STEPS_FULL.map(step => {
        const isDone = Boolean(st[step.key]);
        if (isDone) {
          return `<span class="px-2.5 py-0.5 rounded-lg border text-[11px] font-extrabold bg-emerald-500/25 border-emerald-400 text-emerald-200 flex items-center gap-1"><span>✓</span><span>${step.shortLabel}</span></span>`;
        }
        return `<span class="px-2.5 py-0.5 rounded-lg border text-[11px] font-bold bg-amber-500/20 border-amber-400/70 text-amber-200 flex items-center gap-1"><span>●</span><span>${step.shortLabel}</span></span>`;
      }).join('');
      return;
    }

    const activeIdx = model.state.calibStepIndex;
    const currentMeta = model.CALIB_STEPS[activeIdx - 1];
    if (titleEl && currentMeta) {
      titleEl.textContent = currentMeta.title;
    }

    container.innerHTML = model.CALIB_STEPS.map(step => {
      const isDone = Boolean(st[step.key]);
      const isCurrent = step.index === activeIdx && !isDone;

      if (isDone) {
        return `<span class="px-2.5 py-0.5 rounded-lg border text-[11px] font-extrabold bg-emerald-500/25 border-emerald-400 text-emerald-200 flex items-center gap-1"><span>✓</span><span>${step.shortLabel}</span></span>`;
      }
      if (isCurrent) {
        return `<span class="px-2.5 py-0.5 rounded-lg border text-[11px] font-black bg-amber-500/25 border-amber-400 text-amber-200 flex items-center gap-1 animate-pulse"><span>●</span><span>${step.shortLabel}</span></span>`;
      }
      return `<span class="px-2.5 py-0.5 rounded-lg border text-[11px] font-semibold bg-slate-900/80 border-slate-700 text-slate-400 flex items-center gap-1"><span>○</span><span>${step.shortLabel}</span></span>`;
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

    const recBadge = document.getElementById('hudRecBadge');
    if (recBadge) {
      recBadge.classList.toggle('hidden', !state.isRecording);
    }

    const limbBadge = document.getElementById('hudLimbBadge');
    const promptEl = document.getElementById('hudPrompt');

    if (state.segmentMode === 'full_body' && state.focusMode !== 'arena_balls' && state.zoneChallenge) {
      const zc = state.zoneChallenge;
      if (promptEl) promptEl.textContent = zc.promptText;
      if (limbBadge) {
        limbBadge.textContent = zc.safeSide === 'left' ? 'ZONA: ESQUERDA' : 'ZONA: DIREITA';
        limbBadge.className = zc.safeSide === 'left'
          ? 'px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-sky-500/25 border border-sky-400 text-sky-200'
          : 'px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-emerald-500/25 border border-emerald-400 text-emerald-200';
      }
      return;
    }

    const promptBox = document.getElementById('hudPromptBox');
    if (promptBox) {
      const arenaPaused = state.focusMode === 'arena_balls' && state.wave1 &&
        (state.wave1.arenaPausedOutOfFrame || state.wave1.arenaPausedNoHands);
      promptBox.classList.toggle('hidden', state.focusMode === 'arena_balls' && !arenaPaused);
    }
    if (state.wave1 && state.wave1.prompt) {
      if (promptEl) promptEl.textContent = state.wave1.prompt;
      if (limbBadge) {
        limbBadge.textContent = state.wave1.label || 'ONDA 1';
        limbBadge.className = 'px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-emerald-500/25 border border-emerald-400 text-emerald-200';
      }
      return;
    }

    const t = state.target;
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
    // DEFEITO DA GRAVAÇÃO (~8s): NUNCA redimensionar o canvas enquanto
    // grava. Mudar canvas.width/height no meio de uma gravação
    // MediaRecorder encerra/trunca o vídeo — o codificador (MP4/H.264
    // no Android) não aceita troca de resolução no meio do fluxo. No
    // celular, o evento de resize dispara sozinho poucos segundos após
    // o início (tela cheia assentando, barra do navegador, dock), e era
    // isso que matava a gravação da sessão. Durante a gravação, mantemos
    // o tamanho atual e devolvemos as dimensões vigentes; o resize volta
    // a valer normalmente na calibração e na próxima sessão.
    if (model.state && model.state.isRecording) {
      return { w: canvasEl.width, h: canvasEl.height };
    }
    const arena = document.getElementById('screen-arena');
    const rect = arena.getBoundingClientRect();
    const w = rect.width || window.innerWidth;
    const h = rect.height || window.innerHeight;
    const oldW = canvasEl.width || w;
    const oldH = canvasEl.height || h;
    const scale = w > 1280 ? (1280 / w) : 1;
    canvasEl.width = Math.max(480, Math.floor(w * scale));
    canvasEl.height = Math.max(270, Math.floor(h * scale));
    model.state.perf.canvasRenderRes = `${canvasEl.width}×${canvasEl.height}`;
    model.updateDrawRect(canvasEl.width, canvasEl.height, videoEl.videoWidth, videoEl.videoHeight);
    // A6: geometria mudou → baseline em pixels é recalculada das
    // coordenadas normalizadas guardadas na captura.
    if (typeof model.refreshBaselineGeometry === 'function') {
      model.refreshBaselineGeometry();
    }
    if (model.state.target) {
      model.state.target.r = model.getProportionalTargetRadius(canvasEl.width, canvasEl.height);
    }
    if (model.state.wave1 && Array.isArray(model.state.wave1.targets)) {
      const sx = canvasEl.width / Math.max(1, oldW);
      const sy = canvasEl.height / Math.max(1, oldH);
      model.state.wave1.targets.forEach(t => {
        if (t.kind === 'arena_block') {
          // Painéis laterais distantes mantêm tamanho pequeno e posição
          // proporcional; não voltam a virar alvos grandes no topo.
          t.x *= sx; t.y *= sy;
          t.r = Math.max(18, Math.min(30, Math.min(canvasEl.width, canvasEl.height) * 0.040));
          t.w = t.r * 2.45; t.h = t.r * 1.55;
        } else {
          t.r = model.getProportionalTargetRadius(canvasEl.width, canvasEl.height);
        }
      });
      (model.state.wave1.arenaBalls || []).forEach(ball => {
        ball.x *= sx; ball.y *= sy;
        ball.interceptX *= sx; ball.interceptY *= sy;
        ball.fromX *= sx; ball.fromY *= sy;
      });
    }
    return { w: canvasEl.width, h: canvasEl.height };
  }

  function getCanvasDimensions() {
    return { w: canvasEl.width, h: canvasEl.height };
  }

  function getCanvasStream(fps = 30) {
    if (canvasEl && typeof canvasEl.captureStream === 'function') {
      return canvasEl.captureStream(fps);
    }
    return null;
  }

  function drawBasicFullBodySkeleton(model, landmarks) {
    if (!ctx || !landmarks) return;
    const st = model.state;
    const isArena = st.focusMode === 'arena_balls';
    const lightweight = !!(st.therapistConfig && st.therapistConfig.lightweight) || st.ecoThrottle;
    const conns = [
      [11, 12], [11, 23], [12, 24], [23, 24],
      [11, 13], [13, 15], [12, 14], [14, 16],
      [23, 25], [25, 27], [24, 26], [26, 28],
      [27, 29], [29, 31], [28, 30], [30, 32]
    ];
    const point = idx => {
      const lm = landmarks[idx];
      if (!lm || lm.visibility <= 0.30) return null;
      return { x: model.toScreenX(lm.x), y: model.toScreenY(lm.y) };
    };

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // Contorno leve em duas passadas: lê o corpo inteiro sem pintar uma
    // faixa opaca sobre o jogador. No modo leve fica só a linha principal.
    const passes = lightweight
      ? [{ color: 'rgba(134,239,172,0.92)', width: st.projectorMode ? 4.5 : 3.4 }]
      : [
          { color: 'rgba(2,6,23,0.42)', width: st.projectorMode ? 9 : 7 },
          { color: 'rgba(134,239,172,0.94)', width: st.projectorMode ? 4.5 : 3.4 }
        ];
    passes.forEach(pass => {
      ctx.strokeStyle = pass.color;
      ctx.lineWidth = pass.width;
      conns.forEach(([a, b]) => {
        const pa = point(a), pb = point(b);
        if (!pa || !pb) return;
        ctx.beginPath();
        ctx.moveTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
        ctx.stroke();
      });
    });

    const nose = point(0);
    if (nose) {
      ctx.beginPath();
      ctx.arc(nose.x, nose.y, isArena ? 10 : 12, 0, Math.PI * 2);
      ctx.fillStyle = '#fde047';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
    }

    [11, 12, 13, 14, 23, 24, 25, 26, 27, 28, 31, 32].forEach(idx => {
      const pt = point(idx);
      if (!pt) return;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, idx >= 27 ? 5.5 : 6.5, 0, Math.PI * 2);
      ctx.fillStyle = idx >= 27 ? '#38bdf8' : '#22c55e';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
    });

    // O ponto central antigo só faz sentido na zona lateral. Na Arena ele
    // ficava no meio do corpo e atrapalhava a leitura.
    const fb = model.getBasicFullBodyMetrics(landmarks);
    const zc = st.zoneChallenge;
    if (!isArena && fb && fb.corePoints.length > 0 && zc) {
      ctx.beginPath();
      ctx.arc(fb.centerX, fb.centerY, 13, 0, Math.PI * 2);
      ctx.fillStyle = zc.inSafeZone ? '#22c55e' : '#ef4444';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      if (zc.inSafeZone && zc.holdProgress > 0) {
        ctx.beginPath();
        ctx.arc(fb.centerX, fb.centerY, 24, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * zc.holdProgress);
        ctx.strokeStyle = '#4ade80';
        ctx.lineWidth = 5;
        ctx.stroke();
      }
    }
    ctx.restore();

    if (isArena) drawArenaHandFeedback(model, landmarks);
  }

  function drawArenaHandFeedback(model, landmarks) {
    const st = model.state;
    const g = st.wave1;
    if (!ctx || !g) return;
    const lightweight = !!(st.therapistConfig && st.therapistConfig.lightweight) || st.ecoThrottle;
    const nowMs = performance.now();
    const required = new Set();
    (g.arenaBalls || []).forEach(ball => {
      if (ball.state !== 'incoming' && ball.state !== 'waiting') return;
      if (ball.requiredSide) required.add(ball.requiredSide);
      else { required.add('right'); required.add('left'); }
    });
    const hands = {
      right: { wrist: 16, finger: 20, label: 'DIR.', color: '#22c55e' },
      left: { wrist: 15, finger: 19, label: 'ESQ.', color: '#0ea5e9' }
    };

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    Object.entries(hands).forEach(([side, cfg]) => {
      const wrist = landmarks[cfg.wrist];
      if (!wrist || wrist.visibility <= 0.30) return;
      const finger = landmarks[cfg.finger] && landmarks[cfg.finger].visibility > 0.28
        ? landmarks[cfg.finger] : wrist;
      const x = (model.toScreenX(wrist.x) + model.toScreenX(finger.x)) / 2;
      const y = (model.toScreenY(wrist.y) + model.toScreenY(finger.y)) / 2;
      const fb = g.arenaHandFeedback && g.arenaHandFeedback[side];
      const isRequired = required.has(side);
      const speed = fb ? fb.speed || 0 : 0;

      // Rastro curto: direção do gesto sem desenhar uma cobra na tela.
      if (fb && Array.isArray(fb.trail) && fb.trail.length > 1) {
        fb.trail.forEach((pt, i) => {
          if (i === 0) return;
          const prev = fb.trail[i - 1];
          ctx.globalAlpha = lightweight ? 0.28 : 0.16 + (i / fb.trail.length) * 0.42;
          ctx.strokeStyle = cfg.color;
          ctx.lineWidth = lightweight ? 3 : 3 + i * 0.7;
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(pt.x, pt.y);
          ctx.stroke();
        });
        ctx.globalAlpha = 1;
      }

      // Seta de velocidade quando a mão realmente se move.
      if (!lightweight && fb && speed > 180) {
        const len = Math.max(24, Math.min(58, speed * 0.045));
        const ex = x + Math.cos(fb.angle) * len;
        const ey = y + Math.sin(fb.angle) * len;
        ctx.strokeStyle = isRequired ? '#facc15' : cfg.color;
        ctx.fillStyle = ctx.strokeStyle;
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ex, ey); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(ex, ey);
        ctx.lineTo(ex - Math.cos(fb.angle - 0.45) * 12, ey - Math.sin(fb.angle - 0.45) * 12);
        ctx.lineTo(ex - Math.cos(fb.angle + 0.45) * 12, ey - Math.sin(fb.angle + 0.45) * 12);
        ctx.closePath(); ctx.fill();
      }

      const baseR = st.projectorMode ? 19 : 16;
      const pulse = lightweight || !isRequired ? 1 : 1 + Math.sin(nowMs / 150) * 0.10;
      if (isRequired) {
        ctx.beginPath();
        ctx.arc(x, y, (baseR + 11) * pulse, 0, Math.PI * 2);
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 4;
        ctx.setLineDash(lightweight ? [] : [8, 6]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.beginPath();
      ctx.arc(x, y, baseR * (isRequired ? 1.12 : 0.92), 0, Math.PI * 2);
      ctx.fillStyle = cfg.color;
      ctx.globalAlpha = isRequired ? 0.96 : 0.72;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 9px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(cfg.label, x, y + 0.5);
    });

    // Anéis de impacto: rebote, alvo, quase e mão errada têm leitura
    // imediata, mas somem rápido e são poucos.
    (g.arenaImpactRings || []).forEach(ring => {
      const age = Math.max(0, Math.min(1, (nowMs - ring.bornAt) / 420));
      const colors = { rebound: '#facc15', target: '#4ade80', miss: '#fda4af', wrong_hand: '#fb7185' };
      ctx.globalAlpha = (1 - age) * 0.95;
      ctx.strokeStyle = colors[ring.kind] || '#ffffff';
      ctx.lineWidth = lightweight ? 3 : 5 - age * 2;
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, 18 + age * (lightweight ? 34 : 52), 0, Math.PI * 2);
      ctx.stroke();
    });
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  function drawGuideZone(x, y, r, title, subtitle, isActive, isDone) {
    ctx.save();
    const strokeColor = isDone ? '#4ade80' : (isActive ? '#facc15' : 'rgba(148, 163, 184, 0.55)');
    ctx.setLineDash(isDone ? [] : [6, 4]);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = isDone
      ? 'rgba(34, 197, 94, 0.30)'
      : (isActive ? 'rgba(250, 204, 21, 0.22)' : 'rgba(15, 23, 42, 0.45)');
    ctx.fill();
    ctx.lineWidth = isActive ? 3.2 : 2.2;
    ctx.strokeStyle = strokeColor;
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = isDone ? '#bbf7d0' : (isActive ? '#fef08a' : '#cbd5e1');
    ctx.font = '900 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, x, y - 2);

    ctx.fillStyle = isDone ? '#4ade80' : (isActive ? '#fde047' : '#94a3b8');
    ctx.font = 'bold 8.5px system-ui, sans-serif';
    ctx.fillText(isDone ? 'TRAVADO ✓' : subtitle, x, y + 9);
    ctx.restore();
  }

  function drawReferenceSilhouette(model, w, h) {
    const st = model.state.calibStatus;
    const step = model.state.calibStepIndex;

    // Silhueta redesenhada a partir da foto real do Ueslei na postura de
    // cacto (2026-12-08): todas as posições derivam da linha dos ombros e
    // da largura entre ombros (span) do próprio desenho, nas proporções
    // medidas na foto — nada de percentuais soltos da tela. O braço
    // esquerdo é o espelho do direito.
    //   cotovelo: 0,72×span para fora e 0,38×span para baixo de cada ombro;
    //   punho: na vertical do cotovelo, 0,70×span acima da linha dos ombros;
    //   mão: ~1,00×span acima da linha dos ombros, na vertical do cotovelo;
    //   nariz: 0,65×span acima da linha dos ombros, sobre o eixo do corpo;
    //   esterno: 0,24×span abaixo dos ombros — a mesma definição que o
    //   modelo usa para estimar o ponto (getAxialSkeletonPoints).
    const cx = model.toScreenX(0.5);
    const rShX = model.toScreenX(0.37);
    const lShX = model.toScreenX(0.63);
    const span = Math.abs(lShX - rShX);
    const shoulderY = h * 0.50;

    const rOut = Math.sign(rShX - cx) || -1;
    const lOut = Math.sign(lShX - cx) || 1;
    const rElX = rShX + rOut * span * 0.72;
    const lElX = lShX + lOut * span * 0.72;
    const elbowY = shoulderY + span * 0.38;
    const wristY = shoulderY - span * 0.70;

    const noseY = shoulderY - span * 0.65;
    // Cabeça (foto): altura total de 1,1×span, com o nariz a 55% da altura
    // da elipse. Em telas largas (16:9) o span em px é grande e a elipse
    // proporcional sairia pelo topo do quadro; nesse caso a altura é
    // limitada ao quadro, mantendo o nariz a 55% da elipse desenhada.
    const headRy = Math.min(span * 0.55, Math.max(30, (noseY - 4) / 1.1));
    const headRx = span * 0.31;
    const headCenterY = noseY - headRy * 0.10;
    const headTopY = headCenterY - headRy;
    const neckY = shoulderY - span * 0.14;
    const sternumY = shoulderY + span * 0.24;
    // Zona da mão sem sair pelo topo do quadro (a elipse da mão tem
    // headRy*0.48 de raio vertical).
    const handY = Math.max(shoulderY - span * 1.00, headRy * 0.48 + 6, 38);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.beginPath();
    ctx.ellipse(cx, headCenterY, headRx, headRy, 0, 0, Math.PI * 2);
    ctx.fillStyle = st.cervical ? 'rgba(34, 197, 94, 0.14)' : (step === 1 ? 'rgba(250, 204, 21, 0.16)' : 'rgba(148, 163, 184, 0.08)');
    ctx.fill();
    ctx.lineWidth = step === 1 ? 3 : 2;
    ctx.strokeStyle = st.cervical ? '#4ade80' : (step === 1 ? '#facc15' : 'rgba(203, 213, 225, 0.45)');
    ctx.stroke();

    const torsoHighlight = st.thoracic && st.shoulders;
    const torsoActive = step === 2 || step === 3;
    ctx.beginPath();
    ctx.moveTo(cx - headRx * 0.45, neckY);
    ctx.lineTo(rShX, shoulderY);
    ctx.lineTo(rShX + (cx - rShX) * 0.18, h * 0.88);
    ctx.lineTo(lShX - (lShX - cx) * 0.18, h * 0.88);
    ctx.lineTo(lShX, shoulderY);
    ctx.lineTo(cx + headRx * 0.45, neckY);
    ctx.closePath();
    ctx.fillStyle = torsoHighlight ? 'rgba(34, 197, 94, 0.12)' : (torsoActive ? 'rgba(250, 204, 21, 0.12)' : 'rgba(148, 163, 184, 0.07)');
    ctx.fill();
    ctx.lineWidth = torsoActive ? 2.8 : 2;
    ctx.strokeStyle = torsoHighlight ? '#4ade80' : (torsoActive ? '#facc15' : 'rgba(203, 213, 225, 0.42)');
    ctx.stroke();

    const armsHighlight = st.elbows && st.hands;
    const armsActive = step === 4 || step === 5;
    ctx.beginPath();
    ctx.moveTo(rShX, shoulderY);
    ctx.lineTo(rElX, elbowY);
    ctx.lineTo(rElX, wristY);
    ctx.moveTo(lShX, shoulderY);
    ctx.lineTo(lElX, elbowY);
    ctx.lineTo(lElX, wristY);
    ctx.lineWidth = Math.max(14, headRx * 0.55);
    ctx.strokeStyle = armsHighlight ? 'rgba(34, 197, 94, 0.18)' : (armsActive ? 'rgba(250, 204, 21, 0.16)' : 'rgba(148, 163, 184, 0.10)');
    ctx.stroke();

    ctx.lineWidth = armsActive ? 2.8 : 1.8;
    ctx.strokeStyle = armsHighlight ? '#4ade80' : (armsActive ? '#facc15' : 'rgba(203, 213, 225, 0.42)');
    ctx.stroke();

    [rElX, lElX].forEach(hx => {
      ctx.beginPath();
      ctx.ellipse(hx, handY, headRx * 0.34, headRy * 0.48, 0, 0, Math.PI * 2);
      ctx.fillStyle = st.hands ? 'rgba(34, 197, 94, 0.25)' : (step === 5 ? 'rgba(250, 204, 21, 0.24)' : 'rgba(148, 163, 184, 0.12)');
      ctx.fill();
      ctx.strokeStyle = st.hands ? '#4ade80' : (step === 5 ? '#facc15' : 'rgba(203, 213, 225, 0.45)');
      ctx.stroke();
    });

    ctx.setLineDash([5, 4]);
    ctx.lineWidth = (step === 1 || step === 2) ? 3.2 : 2.2;
    ctx.strokeStyle = (st.cervical && st.thoracic) ? '#4ade80' : ((step === 1 || step === 2) ? '#facc15' : 'rgba(148, 163, 184, 0.5)');
    ctx.beginPath();
    ctx.moveTo(cx, headTopY);
    ctx.lineTo(cx, sternumY + 24);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    drawGuideZone(cx, noseY, 26, '1. NARIZ', 'Cervical', step === 1, st.cervical);
    drawGuideZone(cx, sternumY, 30, '2. ESTERNO', 'Torácica', step === 2, st.thoracic);

    drawGuideZone(rShX, shoulderY, 24, '3. OMBRO D', 'Nivelado', step === 3, st.shoulders);
    drawGuideZone(lShX, shoulderY, 24, '3. OMBRO E', 'Nivelado', step === 3, st.shoulders);

    drawGuideZone(rElX, elbowY, 30, '4. COTOVELO D', '90°', step === 4, st.elbows);
    drawGuideZone(lElX, elbowY, 30, '4. COTOVELO E', '90°', step === 4, st.elbows);

    drawGuideZone(rElX, handY, 32, '5. MÃO DIR.', 'Vertical', step === 5, st.hands);
    drawGuideZone(lElX, handY, 32, '5. MÃO ESQ.', 'Vertical', step === 5, st.hands);

    const b = model.state.baseline;
    ctx.save();
    ctx.fillStyle = '#22c55e';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    if (st.cervical) {
      ctx.beginPath(); ctx.arc(b.noseX, b.noseY, 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    if (st.thoracic) {
      ctx.beginPath(); ctx.arc(b.sternumX, b.sternumY, 8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(b.noseX, b.noseY); ctx.lineTo(b.sternumX, b.sternumY);
      ctx.strokeStyle = '#4ade80'; ctx.lineWidth = 3.5; ctx.stroke();
    }
    if (st.shoulders) {
      [ [b.rShoulderX, b.rShoulderY], [b.lShoulderX, b.lShoulderY] ].forEach(([sx, sy]) => {
        ctx.beginPath(); ctx.arc(sx, sy, 7, 0, Math.PI * 2); ctx.fillStyle = '#22c55e'; ctx.fill();
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.stroke();
      });
    }
    if (st.elbows) {
      [ [b.rElbowX, b.rElbowY], [b.lElbowX, b.lElbowY] ].forEach(([ex, ey]) => {
        ctx.beginPath(); ctx.arc(ex, ey, 7, 0, Math.PI * 2); ctx.fillStyle = '#22c55e'; ctx.fill();
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.stroke();
      });
    }
    ctx.restore();
  }

  function drawSkeleton(model, landmarks, isCalibration) {
    if (!ctx) return;
    const st = model.state;
    const conns = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16]];

    ctx.strokeStyle = isCalibration
      ? (st.calibStatus.currentStepOk ? 'rgba(74, 222, 128, 0.92)' : 'rgba(251, 191, 36, 0.85)')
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

    const axial = model.getAxialSkeletonPoints(landmarks);
    if (axial && axial.nose && axial.sternum) {
      const axialOk = !st.livePostureWarning;
      ctx.save();
      ctx.strokeStyle = axialOk ? '#38bdf8' : '#fb7185';
      ctx.lineWidth = isCalibration ? 4.5 : 3.5;
      ctx.beginPath();
      ctx.moveTo(axial.nose.x, axial.nose.y);
      ctx.lineTo(axial.sternum.x, axial.sternum.y);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(axial.nose.x, axial.nose.y, isCalibration ? 7.5 : 5.5, 0, Math.PI * 2);
      ctx.fillStyle = axialOk ? '#fde047' : '#f43f5e';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(axial.sternum.x, axial.sternum.y, isCalibration ? 8.5 : 6, 0, Math.PI * 2);
      ctx.fillStyle = axialOk ? '#0ea5e9' : '#f43f5e';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      ctx.restore();
    }

    if (!isCalibration && st.baseline.calibrated) {
      const b = st.baseline;
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.50)';
      ctx.lineWidth = 1.6;
      [
        [b.noseX, b.noseY, 7],
        [b.sternumX, b.sternumY, 9],
        [b.rShoulderX, b.rShoulderY, 6],
        [b.lShoulderX, b.lShoulderY, 6]
      ].forEach(([px, py, sz]) => {
        ctx.beginPath();
        ctx.moveTo(px - sz, py);
        ctx.lineTo(px + sz, py);
        ctx.moveTo(px, py - sz);
        ctx.lineTo(px, py + sz);
        ctx.stroke();
      });
      ctx.restore();
    }

    [11, 12, 13, 14].forEach(idx => {
      const lm = landmarks[idx];
      if (lm && lm.visibility > 0.45) {
        const isElbow = (idx === 13 || idx === 14);
        ctx.beginPath();
        ctx.arc(model.toScreenX(lm.x), model.toScreenY(lm.y), isCalibration ? 8 : (isElbow ? 6 : 5), 0, Math.PI * 2);
        ctx.fillStyle = isElbow ? '#facc15' : '#34d399';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
      }
    });

    if (isCalibration) {
      [15, 16].forEach(idx => {
        const lm = landmarks[idx];
        if (lm && lm.visibility > 0.45) {
          ctx.beginPath();
          ctx.arc(model.toScreenX(lm.x), model.toScreenY(lm.y), 8.5, 0, Math.PI * 2);
          ctx.fillStyle = st.calibStatus.hands ? '#22c55e' : '#38bdf8';
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = '#ffffff';
          ctx.stroke();
        }
      });
    }
  }

  function drawClinicalVideoWatermark(state, w, h) {
    if (!state.isRecording) return;
    // Marca d'água com o nome do paciente (comportamento original,
    // restaurado a pedido do Ueslei): a gravação é recurso terapêutico,
    // avaliativo e comparativo, e todos os pacientes têm TCLE assinado.
    // O código da sessão entra apenas como complemento.
    const patient = (state.patientName && state.patientName.trim()) ? state.patientName.trim() : 'Paciente';
    const stampText = `TheraPlay • ${patient} • Sessão ${state.sessionCode || ''} • Tempo: ${formatTime(state.remainingSec)} • Acertos: ${state.score}`;

    ctx.save();
    ctx.font = '700 11px system-ui, sans-serif';
    const textW = ctx.measureText(stampText).width;
    const boxW = textW + 28;
    const boxH = 24;
    const boxX = 12;
    const boxY = h - boxH - 12;

    ctx.fillStyle = 'rgba(2, 6, 23, 0.72)';
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, 8);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(boxX + 11, boxY + boxH / 2, 4, 0, Math.PI * 2);
    ctx.fillStyle = '#f43f5e';
    ctx.fill();

    ctx.fillStyle = '#e2e8f0';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(stampText, boxX + 20, boxY + boxH / 2);
    ctx.restore();
  }

  function drawRedHalfArenaOverlay(zc, w, h, projectorMode) {
    if (!zc) return;
    const midX = w / 2;
    const dangerX = zc.dangerScreenHalf === 'left' ? 0 : midX;
    const safeX = zc.safeScreenHalf === 'left' ? 0 : midX;

    ctx.save();

    ctx.fillStyle = projectorMode ? 'rgba(220, 38, 38, 0.62)' : 'rgba(220, 38, 38, 0.46)';
    ctx.fillRect(dangerX, 0, midX, h);

    ctx.strokeStyle = 'rgba(248, 113, 113, 0.90)';
    ctx.lineWidth = 4;
    ctx.strokeRect(dangerX + 2, 2, midX - 4, h - 4);

    ctx.fillStyle = zc.inSafeZone
      ? 'rgba(34, 197, 94, 0.28)'
      : 'rgba(22, 163, 74, 0.12)';
    ctx.fillRect(safeX, 0, midX, h);

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.setLineDash([12, 8]);
    ctx.beginPath();
    ctx.moveTo(midX, 0);
    ctx.lineTo(midX, h);
    ctx.stroke();
    ctx.setLineDash([]);

    const dangerCenterX = dangerX + midX / 2;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.font = '900 18px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('⛔ ZONA VERMELHA', dangerCenterX, h * 0.24);
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.fillStyle = '#fecaca';
    ctx.fillText('SAIA DESTE LADO!', dangerCenterX, h * 0.24 + 22);

    const safeCenterX = safeX + midX / 2;
    const arrow = zc.safeScreenHalf === 'right' ? '→' : '←';
    ctx.fillStyle = '#bbf7d0';
    ctx.font = '900 18px system-ui, sans-serif';
    ctx.fillText(`✓ ÁREA SEGURA ${arrow}`, safeCenterX, h * 0.24);
    ctx.font = '800 13px system-ui, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(zc.safeLabel, safeCenterX, h * 0.24 + 22);

    ctx.restore();
  }

  function drawWaveTarget(t, st, isMain) {
    if (!t) return;
    t.pulse = ((t.pulse || 0) + 0.09) % (Math.PI * 2);
    const pulseR = t.r + Math.sin(t.pulse) * (isMain ? 5 : 2);
    const kids = !!st.therapistConfig && st.therapistConfig.presentation === 'kids';
    let fill = t.requiredSide === 'left' ? '#0284c7' : '#16a34a';
    let halo = t.requiredSide === 'left' ? 'rgba(14,165,233,0.32)' : 'rgba(34,197,94,0.28)';
    let stroke = '#ffffff';
    if (t.kind === 'no_go') { fill = '#dc2626'; halo = 'rgba(220,38,38,0.34)'; stroke = '#fee2e2'; }
    if (t.kind === 'go') { fill = kids ? '#22c55e' : '#65a30d'; }
    if (t.kind === 'hold_zone') {
      fill = st.wave1 && st.wave1.holdInside ? 'rgba(34,197,94,0.72)' : 'rgba(245,158,11,0.42)';
      halo = 'rgba(245,158,11,0.25)'; stroke = '#fde68a';
    }
    if (t.kind === 'strength_zone') { fill = 'rgba(168,85,247,0.34)'; halo = 'rgba(168,85,247,0.24)'; stroke = '#e9d5ff'; }
    if (t.kind === 'treasure') { fill = '#d97706'; halo = 'rgba(245,158,11,0.36)'; stroke = '#fef3c7'; }

    ctx.save();
    ctx.beginPath();
    ctx.arc(t.x, t.y, pulseR + (st.projectorMode ? 10 : 7), 0, Math.PI * 2);
    ctx.fillStyle = halo;
    ctx.fill();

    ctx.beginPath();
    if (t.shape === 'octagon') {
      for (let i = 0; i < 8; i++) {
        const a = (Math.PI * 2 * i) / 8 + Math.PI / 8;
        const x = t.x + Math.cos(a) * t.r;
        const y = t.y + Math.sin(a) * t.r;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
    } else {
      ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
    }
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = st.projectorMode ? 5 : 3.5;
    ctx.strokeStyle = stroke;
    ctx.stroke();
    if (t.shape === 'ring') {
      ctx.beginPath();
      ctx.arc(t.x, t.y, Math.max(12, t.r * 0.62), 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,255,255,0.82)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (t.symbol) {
      ctx.font = `900 ${Math.max(22, Math.round(t.r * 0.72))}px system-ui, sans-serif`;
      ctx.fillText(t.symbol, t.x, t.y - t.r * 0.12);
    }
    ctx.font = `900 ${Math.max(10, Math.round(t.r * 0.30))}px system-ui, sans-serif`;
    ctx.fillText(t.label || '', t.x, t.y + (t.symbol ? t.r * 0.48 : 0));
    ctx.restore();
  }

  function arenaPalette(st) {
    const presentation = st.therapistConfig && st.therapistConfig.presentation;
    if (presentation === 'kids') {
      return { sky: 'rgba(125,211,252,0.34)', wall: 'rgba(254,249,195,0.55)', floor: 'rgba(74,222,128,0.34)', line: '#ffffff', accent: '#f472b6', block: '#fb923c', ball: '#facc15' };
    }
    if (presentation === 'arcade') {
      return { sky: 'rgba(2,6,23,0.58)', wall: 'rgba(15,23,42,0.62)', floor: 'rgba(8,47,73,0.52)', line: '#22d3ee', accent: '#a3e635', block: '#0891b2', ball: '#a3e635' };
    }
    return { sky: 'rgba(8,145,178,0.30)', wall: 'rgba(224,242,254,0.52)', floor: 'rgba(21,128,61,0.34)', line: '#ffffff', accent: '#f97316', block: '#0284c7', ball: '#f97316' };
  }

  function drawArenaScenario(st, w, h) {
    const g = st.wave1;
    if (!g || st.focusMode !== 'arena_balls') return;
    const palette = arenaPalette(st);
    const lightweight = !!(st.therapistConfig && st.therapistConfig.lightweight) || st.ecoThrottle;
    ctx.save();

    // Cenário propositalmente vazado: nada de parede opaca no centro/top.
    // A arena aparece nas bordas e no chão distante; o jogador continua
    // sendo a imagem principal.
    ctx.fillStyle = palette.sky;
    ctx.globalAlpha = 0.42;
    ctx.fillRect(0, 0, w, h * 0.18);
    ctx.globalAlpha = 1;

    // Torres laterais distantes onde ficam os painéis-alvo.
    [0.018, 0.842].forEach(xRatio => {
      const x = w * xRatio;
      const towerW = w * 0.14;
      const y = h * 0.36;
      const towerH = h * 0.61;
      ctx.fillStyle = palette.wall;
      ctx.globalAlpha = 0.30;
      ctx.beginPath(); ctx.roundRect(x, y, towerW, towerH, 18); ctx.fill();
      ctx.globalAlpha = 0.72;
      ctx.strokeStyle = palette.line;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.globalAlpha = 1;
    });

    // Chão em perspectiva só na parte baixa.
    ctx.fillStyle = palette.floor;
    ctx.globalAlpha = 0.52;
    ctx.beginPath();
    ctx.moveTo(w * 0.20, h * 0.78);
    ctx.lineTo(w * 0.80, h * 0.78);
    ctx.lineTo(w * 0.98, h);
    ctx.lineTo(w * 0.02, h);
    ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 0.66;
    ctx.strokeStyle = palette.line;
    ctx.lineWidth = 2;
    [[w * 0.20, h * 0.78, w * 0.02, h], [w * 0.80, h * 0.78, w * 0.98, h],
     [w * 0.35, h * 0.78, w * 0.28, h], [w * 0.65, h * 0.78, w * 0.72, h]]
      .forEach(([x1, y1, x2, y2]) => { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); });
    if (!lightweight) {
      ctx.globalAlpha = 0.34;
      [0.84, 0.90, 0.96].forEach(yRatio => {
        const inset = w * (0.20 - (yRatio - 0.78) * 0.72);
        ctx.beginPath(); ctx.moveTo(inset, h * yRatio); ctx.lineTo(w - inset, h * yRatio); ctx.stroke();
      });
      // Torcida mínima nas laterais baixas, sem competir com rosto/mãos.
      const presentation = st.therapistConfig && st.therapistConfig.presentation;
      const crowd = presentation === 'kids'
        ? ['#f472b6', '#facc15', '#38bdf8', '#4ade80']
        : (presentation === 'arcade' ? ['#164e63', '#365314', '#155e75'] : ['#f97316', '#0284c7', '#16a34a', '#facc15']);
      ctx.globalAlpha = 0.62;
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = crowd[i % crowd.length];
        ctx.beginPath();
        ctx.arc(w * 0.035 + i * w * 0.013, h * 0.315, Math.max(2.5, w * 0.0035), 0, Math.PI * 2);
        ctx.arc(w * 0.965 - i * w * 0.013, h * 0.315, Math.max(2.5, w * 0.0035), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawArenaGame(st, w, h) {
    const g = st.wave1;
    if (!g) return;
    const palette = arenaPalette(st);
    const lightweight = !!(st.therapistConfig && st.therapistConfig.lightweight) || st.ecoThrottle;

    const nowMs = performance.now();
    (g.arenaBlocks || []).forEach(block => {
      const targeted = block.active && (g.arenaBalls || []).some(ball => ball.state === 'outgoing' && ball.targetBlock === block);
      const isNext = block.active && !targeted && g.arenaNextBlockId === block.id;
      const pulse = lightweight || !block.active ? 1 : 1 + Math.sin(nowMs / 240 + (block.pulse || 0)) * (isNext ? 0.07 : 0.025);
      ctx.save();
      const panelW = (block.w || block.r * 2.45) * pulse;
      const panelH = (block.h || block.r * 1.55) * pulse;
      if (targeted || isNext) {
        ctx.beginPath();
        ctx.roundRect(block.x - panelW * 0.62, block.y - panelH * 0.72, panelW * 1.24, panelH * 1.44, 14);
        ctx.strokeStyle = targeted ? '#facc15' : 'rgba(255,255,255,0.85)';
        ctx.lineWidth = targeted ? 5 : 3;
        ctx.setLineDash(targeted ? [] : [7, 6]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.globalAlpha = block.active ? 0.94 : 0.28;
      ctx.beginPath();
      ctx.roundRect(block.x - panelW / 2, block.y - panelH / 2, panelW, panelH, 12);
      ctx.fillStyle = block.active ? palette.block : '#475569';
      ctx.fill();
      ctx.lineWidth = targeted ? 5 : 3;
      ctx.strokeStyle = targeted ? '#facc15' : '#ffffff';
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 ${Math.max(15, block.r * 0.62)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(block.active ? '★' : '✓', block.x, block.y + 1);
      ctx.restore();
    });

    (g.arenaFragments || []).forEach(fragment => {
      ctx.save();
      ctx.globalAlpha = Math.max(0, fragment.alpha);
      ctx.fillStyle = palette.block;
      ctx.beginPath(); ctx.arc(fragment.x, fragment.y, fragment.r, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    });

    (g.arenaBalls || []).forEach(ball => {
      if (ball.state === 'waiting') return;
      ctx.save();
      if (ball.state === 'incoming' && typeof ball.interceptX === 'number') {
        const inWindow = ball.z >= 0.72 && ball.z <= 1.10;
        const ringR = (ball.interceptR || ball.r + 26) * (lightweight ? 1 : 1 + Math.sin(nowMs / 130) * 0.035);
        ctx.beginPath();
        ctx.arc(ball.interceptX, ball.interceptY, ringR, 0, Math.PI * 2);
        ctx.strokeStyle = inWindow ? '#facc15' : 'rgba(255,255,255,0.72)';
        ctx.lineWidth = inWindow ? 6 : 3;
        ctx.setLineDash(inWindow ? [] : [9, 8]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(ball.interceptX, ball.interceptY, 5, 0, Math.PI * 2);
        ctx.fillStyle = inWindow ? '#facc15' : 'rgba(255,255,255,0.85)';
        ctx.fill();
      }
      if (!lightweight && ball.trail && ball.trail.length) {
        ball.trail.forEach((point, i) => {
          ctx.globalAlpha = 0.10 + i * 0.045;
          ctx.fillStyle = palette.ball;
          ctx.beginPath(); ctx.arc(point.x, point.y, point.r, 0, Math.PI * 2); ctx.fill();
        });
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = 'rgba(15,23,42,0.28)';
      ctx.beginPath(); ctx.ellipse(ball.x, ball.y + ball.r * 0.92, ball.r * 0.72, ball.r * 0.22, 0, 0, Math.PI * 2); ctx.fill();
      const impact = ball.impactUntil && performance.now() < ball.impactUntil;
      ctx.beginPath(); ctx.ellipse(ball.x, ball.y, ball.r * (impact ? 1.18 : 1), ball.r * (impact ? 0.82 : 1), 0, 0, Math.PI * 2);
      ctx.fillStyle = ball.golden ? '#facc15' : palette.ball; ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = '#ffffff'; ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.78)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(ball.x, ball.y, ball.r * 0.62, -0.7, 0.9); ctx.stroke();
      ctx.beginPath(); ctx.arc(ball.x, ball.y, ball.r * 0.62, Math.PI - 0.9, Math.PI + 0.7); ctx.stroke();
      if (ball.state === 'incoming' && ball.z > 0.42) {
        const handLabel = ball.requiredSide === 'right' ? 'DIR.' : (ball.requiredSide === 'left' ? 'ESQ.' : 'MÃO!');
        const label = ball.golden ? `★ ${handLabel}` : handLabel;
        ctx.fillStyle = 'rgba(15,23,42,0.88)';
        const labelW = Math.max(48, ball.r * 1.45);
        ctx.beginPath(); ctx.roundRect(ball.x - labelW / 2, ball.y - ball.r - 28, labelW, 22, 8); ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = '900 12px system-ui, sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(label, ball.x, ball.y - ball.r - 16);
      }
      ctx.restore();
    });

    const phaseNames = ['1.1 Primeiro saque', '1.2 Alvos cruzados', '1.3 Chuva controlada', 'Celebração'];
    const goals = [4, 5, 6, 8];
    const idx = Math.max(0, Math.min(3, g.arenaPhaseIndex || 0));
    const bannerW = Math.min(w - 32, 540);
    const bannerX = (w - bannerW) / 2;
    const bannerY = h - 52;
    ctx.save();
    ctx.fillStyle = 'rgba(15,23,42,0.88)';
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(bannerX, bannerY, bannerW, 38, 14); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 ${Math.max(14, Math.min(20, w * 0.019))}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const stars = '★'.repeat(g.arenaStars || 0) + '☆'.repeat(Math.max(0, 3 - (g.arenaStars || 0)));
    const streakText = (g.arenaStreak || 0) >= 2 ? `  •  Sequência x${g.arenaStreak}` : '';
    ctx.fillText(`${phaseNames[idx]}  •  ${g.arenaPhaseHits || 0}/${goals[idx]} alvos  •  ${stars}${streakText}`, w / 2, bannerY + 19);
    ctx.restore();
  }

  function drawWaveOverlay(st, w, h) {
    const g = st.wave1;
    if (!g) return;
    if (st.focusMode === 'arena_balls') { drawArenaGame(st, w, h); return; }
    const kids = !!st.therapistConfig && st.therapistConfig.presentation === 'kids';

    if (st.focusMode === 'crossed_arc' && Array.isArray(g.path) && g.path.length) {
      ctx.save();
      ctx.lineWidth = st.projectorMode ? 8 : 6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = kids ? 'rgba(250,204,21,0.72)' : 'rgba(163,230,53,0.72)';
      ctx.beginPath();
      g.path.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
      ctx.stroke();
      g.path.forEach((p, i) => {
        ctx.beginPath();
        ctx.arc(p.x, p.y, i === g.pathIndex ? 13 : 9, 0, Math.PI * 2);
        ctx.fillStyle = i < g.pathIndex ? '#22c55e' : (i === g.pathIndex ? '#facc15' : 'rgba(226,232,240,0.82)');
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();
      });
      ctx.restore();
    }

    const drawn = new Set();
    if (Array.isArray(g.targets)) {
      g.targets.forEach(t => {
        if (t && !drawn.has(t)) { drawWaveTarget(t, st, t === st.target); drawn.add(t); }
      });
    }
    if (st.target && !drawn.has(st.target)) drawWaveTarget(st.target, st, true);

    if (st.focusMode === 'statue') {
      const freeze = g.phase === 'freeze';
      ctx.save();
      ctx.fillStyle = freeze ? 'rgba(8,47,73,0.72)' : 'rgba(5,46,22,0.42)';
      ctx.fillRect(0, 0, w, h);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 ${Math.max(34, Math.min(72, w * 0.065))}px system-ui, sans-serif`;
      ctx.fillText(freeze ? (kids ? '🧊 ESTÁTUA!' : 'ESTÁTUA') : (kids ? '🎵 MEXA-SE!' : 'MOVA-SE'), w / 2, h * 0.30);
      ctx.restore();
    }

    if (st.focusMode === 'forearm_rotation') {
      const command = g.command === 'supination' ? 'PALMA PARA CIMA' : 'PALMA PARA BAIXO';
      const icon = g.command === 'supination' ? '🖐️⬆️' : '🖐️⬇️';
      ctx.save();
      const boxW = Math.min(w - 36, 560);
      const boxH = 132;
      const boxX = (w - boxW) / 2;
      const boxY = h * 0.24;
      ctx.fillStyle = 'rgba(15,23,42,0.88)';
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, boxW, boxH, 24);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 ${Math.max(28, Math.min(48, w * 0.045))}px system-ui, sans-serif`;
      ctx.fillText(`${icon} ${command}`, w / 2, boxY + 56);
      ctx.font = '800 15px system-ui, sans-serif';
      ctx.fillStyle = '#fde68a';
      ctx.fillText(g.phase === 'awaiting_confirmation'
        ? 'Terapeuta: confirme a repetição no botão abaixo'
        : 'Cotovelo junto ao corpo • gira e segura', w / 2, boxY + 94);
      ctx.restore();
    }

    if (typeof g.progress === 'number' && g.progress > 0) {
      ctx.save();
      const barW = Math.min(w - 48, 520);
      const x = (w - barW) / 2;
      const y = h - 28;
      ctx.fillStyle = 'rgba(15,23,42,0.82)';
      ctx.beginPath(); ctx.roundRect(x, y, barW, 12, 6); ctx.fill();
      ctx.fillStyle = '#4ade80';
      ctx.beginPath(); ctx.roundRect(x, y, barW * Math.max(0, Math.min(1, g.progress)), 12, 6); ctx.fill();
      ctx.restore();
    }
  }

  function drawArenaWarnings(st, w, h) {
    const now = performance.now();
    const paused = st.focusMode === 'arena_balls' && st.wave1 &&
      (st.wave1.arenaPausedOutOfFrame || st.wave1.arenaPausedNoHands);
    const text = paused ? st.wave1.prompt
      : (st.wrongLimbBanner && now < st.wrongLimbBanner.until ? st.wrongLimbBanner.text
        : (st.livePostureWarning || ''));
    if (!text) return;
    const boxW = Math.min(w - 32, paused ? 560 : 430);
    const boxX = (w - boxW) / 2;
    const boxY = h - (st.focusMode === 'arena_balls' ? 102 : 86);
    ctx.save();
    ctx.fillStyle = paused ? 'rgba(146,64,14,0.94)' : 'rgba(159,18,57,0.94)';
    ctx.strokeStyle = paused ? '#fcd34d' : '#fda4af';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.roundRect(boxX, boxY, boxW, 42, 14); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 14px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`⚠ ${text}`, w / 2, boxY + 21);
    ctx.restore();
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

    ctx.fillStyle = st.focusMode === 'arena_balls' ? 'rgba(5,46,22,0.06)' : (st.projectorMode ? 'rgba(2, 20, 10, 0.42)' : 'rgba(5, 46, 22, 0.14)');
    ctx.fillRect(0, 0, w, h);

    const landmarks = st.smoothedLandmarks;

    if (st.phase === 'calibrating') {
      if (st.segmentMode === 'full_body') {
        ctx.save();
        ctx.strokeStyle = st.calibStatus.currentStepOk ? '#4ade80' : '#facc15';
        ctx.lineWidth = 3;
        ctx.setLineDash([10, 8]);
        ctx.strokeRect(w * 0.07, h * 0.05, w * 0.86, h * 0.90);
        ctx.setLineDash([]);
        ctx.restore();

        if (personDetected) drawBasicFullBodySkeleton(model, landmarks);
        return;
      }

      drawReferenceSilhouette(model, w, h);
      if (personDetected) drawSkeleton(model, landmarks, true);
      return;
    }

    if (st.segmentMode === 'full_body' && st.focusMode === 'arena_balls') {
      drawArenaScenario(st, w, h);
      if (personDetected) drawBasicFullBodySkeleton(model, landmarks);
      drawWaveOverlay(st, w, h);
      drawArenaWarnings(st, w, h);
    } else if (st.segmentMode === 'full_body') {
      drawRedHalfArenaOverlay(st.zoneChallenge, w, h, st.projectorMode);

      if (personDetected) {
        drawBasicFullBodySkeleton(model, landmarks);
      } else {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
        ctx.fillRect(w / 2 - 175, h - 62, 350, 36);
        ctx.fillStyle = '#fde047';
        ctx.font = 'bold 13px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('Retorne ao campo de visão da câmera', w / 2, h - 40);
      }
    } else {
      const t = st.target;
      drawArenaScenario(st, w, h);

      if (personDetected) {
        const axisX = model.getBodyAxisX(landmarks, w);

        if (st.focusMode === 'midline' || st.focusMode === 'treasure_midline') {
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
          const waveSides = st.wave1
            ? (st.focusMode === 'statue'
              ? ['right', 'left']
              : [st.wave1.currentSide, st.wave1.holdSide, st.wave1.reachSide,
                  ...(Array.isArray(st.wave1.arenaBalls) ? st.wave1.arenaBalls.map(ball => ball.requiredSide || 'bilateral') : [])].filter(Boolean))
            : [];
          const isLockedActiveLimb = st.wave1
            ? (waveSides.includes('bilateral') || waveSides.includes(eff.side))
            : (t && (!t.requiredSide || eff.side === t.requiredSide));
          const r = isLockedActiveLimb && t && t.requiredSide ? baseMarkerR + 4 : baseMarkerR;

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

      if (st.wave1 || (t && t.kind === 'treasure')) {
        drawWaveOverlay(st, w, h);
        if (t && t.kind === 'treasure' && !st.wave1) drawWaveTarget(t, st, true);
      } else if (t) {
        drawWaveTarget(t, st, true);
      }
      drawArenaWarnings(st, w, h);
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
      ctx.font = st.projectorMode ? 'bold 18px system-ui, sans-serif' : 'bold 15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    });
    ctx.globalAlpha = 1;

    drawClinicalVideoWatermark(st, w, h);
  }

  function renderReportScreen(reportData, recordedVideo) {
    // Tela do paciente (alpha): pontuação grande da partida — a contagem
    // é a de acertos validados da sessão (state.score via reportData),
    // 1 alvo acertado = 1 ponto. Preenchido sempre; quem decide se o
    // cartão aparece é o interruptor (applyReportsSwitchUi).
    const heroValue = document.getElementById('scoreHeroValue');
    if (heroValue) heroValue.textContent = reportData.score;
    const heroMessage = document.getElementById('scoreHeroMessage');
    if (heroMessage) {
      heroMessage.textContent = reportData.score === 1
        ? 'Você fez 1 ponto!'
        : `Você fez ${reportData.score} pontos!`;
    }

    const heroStars = document.getElementById('scoreHeroStars');
    if (heroStars) {
      const stars = Math.max(0, Math.min(3, reportData.arenaStars || 0));
      heroStars.textContent = stars ? '★'.repeat(stars) + '☆'.repeat(3 - stars) : '';
      heroStars.classList.toggle('hidden', !stars);
    }
    document.getElementById('statHits').textContent = reportData.score;
    document.getElementById('statAvgReaction').textContent = reportData.avgAll ? `${reportData.avgAll} ms` : '--';
    document.getElementById('statSymmetry').textContent = reportData.totalSideHits ? `${reportData.symmetryPct}%` : '--';
    document.getElementById('statExtraLabel').textContent = reportData.extraLabel;
    document.getElementById('statMidline').textContent = reportData.extraValue;
    document.getElementById('reportTextArea').value = reportData.reportText;

    const leftName = reportData.sideLabelLeft || 'Mão Esquerda';
    const rightName = reportData.sideLabelRight || 'Mão Direita';

    const total = reportData.hitsLeft + reportData.hitsRight;
    const leftPct = total > 0 ? Math.round((reportData.hitsLeft / total) * 100) : 50;
    const rightPct = total > 0 ? (100 - leftPct) : 50;
    document.getElementById('symmetryLabelLeft').textContent = `${leftName}: ${reportData.hitsLeft} (${leftPct}%)`;
    document.getElementById('symmetryLabelRight').textContent = `${rightName}: ${reportData.hitsRight} (${rightPct}%)`;
    document.getElementById('symmetryBarLeft').style.width = `${leftPct}%`;
    document.getElementById('symmetryBarRight').style.width = `${rightPct}%`;

    const videoCard = document.getElementById('videoExportCard');
    const previewWrap = document.getElementById('videoPreviewWrapper');
    const player = document.getElementById('recordedVideoPlayer');
    const previewBtn = document.getElementById('btnToggleVideoPreview');

    if (previewWrap) previewWrap.classList.add('hidden');
    if (previewBtn) previewBtn.textContent = 'Assistir Vídeo';

    if (videoCard && recordedVideo && recordedVideo.url) {
      videoCard.classList.remove('hidden');
      const metaEl = document.getElementById('videoExportMeta');
      if (metaEl) {
        metaEl.textContent = `${recordedVideo.filename} • Formato ${recordedVideo.ext.toUpperCase()} (${recordedVideo.sizeMb} MB)`;
      }
      if (player) {
        player.src = recordedVideo.url;
      }
    } else if (videoCard) {
      videoCard.classList.add('hidden');
      if (player) {
        player.removeAttribute('src');
        player.load();
      }
    }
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

  // C2 (auditoria): escape de dados do usuário antes de interpolar em
  // innerHTML — o nome do paciente é campo livre e ficava salvo/executável
  // como HTML no histórico (XSS armazenado).
  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function renderHistoryModal(list, onCopyItem) {
    const container = document.getElementById('historyList');
    if (list.length === 0) {
      container.innerHTML = '<p class="text-slate-400 text-center py-8">Nenhuma sessão registrada neste aparelho ainda.</p>';
    } else {
      container.innerHTML = list.map((item, idx) => `
        <div class="p-3 rounded-2xl bg-slate-800/90 border border-slate-700 flex items-center justify-between gap-2">
          <div>
            <div class="font-bold text-white">${escapeHtml(item.patient)} <span class="text-slate-400 font-normal">• ${escapeHtml(item.date)}</span></div>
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
    setStartButtonsBusy,
    showCameraError,
    hideCameraError,
    setArenaHudMode,
    renderCalibrationBadges,
    updateCalibrationProgress,
    updateSessionHud,
    applyProjectorHudStyle,
    resizeCanvas,
    getCanvasDimensions,
    getCanvasStream,
    renderArenaFrame,
    renderReportScreen,
    renderPerfModal,
    renderHistoryModal,
    initAudio,
    playTone
  };
})();
