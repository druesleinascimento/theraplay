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
  let arenaScenarioCache = { key: '', canvas: null };
  let arenaDirtyRects = [];
  let arenaRenderStats = { backgroundFullDraws: 0, backgroundPartialDraws: 0, backgroundPixelsRestored: 0 };
  let arenaPipCache = { canvas: null, lastAt: 0, w: 0, h: 0, mirror: null };
  const arenaSpriteCache = new Map();
  function arenaLightweight(st) {
    const rung = st.frameBudget ? st.frameBudget.rung || 0 : 0;
    return !!(st.therapistConfig && st.therapistConfig.lightweight) || rung < 3;
  }
  function arenaAdaptiveLevel(st) {
    return st.adaptiveQuality ? st.adaptiveQuality.level || 0 : 0;
  }

  // Navegadores antigos podem não ter roundRect. Sem esta reserva, o
  // primeiro desenho do corredor lançava erro e congelava a calibração.
  try {
    const proto = window.CanvasRenderingContext2D && window.CanvasRenderingContext2D.prototype;
    if (proto && typeof proto.roundRect !== 'function') {
      proto.roundRect = function (x, y, w, h, r) {
        const radius = Math.max(0, Math.min(r || 0, Math.abs(w) / 2, Math.abs(h) / 2));
        this.moveTo(x + radius, y);
        this.lineTo(x + w - radius, y);
        this.quadraticCurveTo(x + w, y, x + w, y + radius);
        this.lineTo(x + w, y + h - radius);
        this.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
        this.lineTo(x + radius, y + h);
        this.quadraticCurveTo(x, y + h, x, y + h - radius);
        this.lineTo(x, y + radius);
        this.quadraticCurveTo(x, y, x + radius, y);
        this.closePath();
        return this;
      };
    }
  } catch (e) {}

  // Desenho opcional nunca pode matar o jogo. Se cenário, boneco, PiP,
  // mapa ou efeito falhar num quadro, registramos o diagnóstico e o
  // restante da cena continua; o loop agenda o próximo quadro.
  function safeDraw(model, label, drawFn) {
    try {
      return drawFn();
    } catch (err) {
      const st = model && model.state;
      if (st) {
        st.renderErrorCount = (st.renderErrorCount || 0) + 1;
        st.lastRenderError = `${label}: ${err && err.message ? err.message : err}`;
      }
      try { ctx.restore(); } catch (e) {}
      return null;
    }
  }

  function drawRenderDiagnostic(st, w, h) {
    if (!st || !st.renderErrorCount) return;
    ctx.save();
    ctx.fillStyle = 'rgba(15,23,42,0.88)';
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 1.5;
    const boxW = Math.min(330, w - 24);
    ctx.beginPath(); ctx.roundRect(w - boxW - 12, h - 104, boxW, 42, 10); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 11px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`Recuperado de erro de desenho (${st.renderErrorCount}) — jogo continua`, w - boxW, h - 88);
    ctx.font = '700 10px system-ui, sans-serif';
    ctx.fillText(String(st.lastRenderError || '').slice(0, 58), w - boxW, h - 72);
    ctx.restore();
  }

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

    const isArenaSetup = model.state.segmentMode === 'full_body' && model.state.focusMode === 'arena_balls';
    const durationBlock = document.getElementById('durationBlock');
    if (durationBlock) durationBlock.classList.toggle('hidden', isArenaSetup);
    const scoreRule = document.getElementById('arenaScoreRule');
    if (scoreRule) scoreRule.classList.toggle('hidden', !isArenaSetup);
    const sizeBlock = document.getElementById('targetSizeBlock');
    if (sizeBlock) {
      sizeBlock.classList.toggle('hidden', cfg.showTargetSize === false);
    }

    const mapEl = document.getElementById('adventureMap');
    if (mapEl) {
      if (model.state.segmentMode !== 'full_body' || !Array.isArray(model.ADVENTURE_WORLDS)) {
        mapEl.innerHTML = '';
      } else {
        // Mapa de verdade: paisagem, trilha serpenteando, mundos como nós
        // e as fases da Arena como paradas da trilha. Só a Arena joga;
        // todos os ambientes entram na sequência por pontuação.
        const stars = model.state.adventure ? model.state.adventure.arenaStars || 0 : 0;
        const currentMapIndex = model.state.adventure ? model.state.adventure.arenaMapIndex || 0 : 0;
        const presentation = model.state.therapistConfig && model.state.therapistConfig.presentation;
        const sky = presentation === 'kids'
          ? 'linear-gradient(180deg,#7dd3fc 0%,#bae6fd 42%,#86efac 43%,#22c55e 100%)'
          : (presentation === 'arcade'
            ? 'linear-gradient(180deg,#020617 0%,#082f49 45%,#14532d 46%,#052e16 100%)'
            : 'linear-gradient(180deg,#38bdf8 0%,#bae6fd 42%,#4ade80 43%,#15803d 100%)');
        const coords = (model.ADVENTURE_MAP && model.ADVENTURE_MAP.worlds) || [];
        const worldNode = (world, idx) => {
          const c = coords.find(item => item.id === world.id) || { x: 0.5, y: 0.5 };
          const active = idx === currentMapIndex;
          const nodeCls = active
            ? 'border-amber-200 bg-amber-400 text-slate-950 shadow-[0_0_0_5px_rgba(250,204,21,0.28)]'
            : 'border-white bg-cyan-500 text-white';
          return `<button type="button" data-focus="arena_balls"
            class="adventure-world absolute -translate-x-1/2 -translate-y-1/2 text-center cursor-pointer"
            style="left:${c.x * 100}%;top:${c.y * 100}%;width:19%;min-width:64px" aria-label="Mapa ${world.number}. ${world.name} — meta de ${world.goal} pontos">
            <span class="mx-auto flex h-11 w-11 sm:h-14 sm:w-14 items-center justify-center rounded-full border-[3px] text-xl sm:text-2xl ${nodeCls}">${world.icon}</span>
            <span class="mt-1 block rounded-lg bg-slate-950/78 px-1 py-0.5 text-[9px] sm:text-[10px] font-black leading-tight text-white">${world.number}. ${world.name}</span>
            <span class="block text-[8px] font-black uppercase tracking-wide text-amber-200">${active ? '▶ Você está aqui' : `${world.goal} pontos`}</span>
          </button>`;
        };
        mapEl.innerHTML = `
          <div class="relative overflow-hidden rounded-3xl border-2 border-cyan-300/50 shadow-xl" style="height:218px;background:${sky}">
            <div class="absolute left-3 top-2.5 z-10 rounded-2xl bg-slate-950/78 px-3 py-1.5">
              <strong class="block text-[11px] font-black uppercase tracking-wider text-cyan-200">Mapa da aventura</strong>
              <span class="block text-[10px] font-bold text-white">Jornada finita: 100 pontos • 5 vidas • sem tempo</span>
            </div>
            <div class="absolute right-3 top-2.5 z-10 rounded-full bg-slate-950/78 px-3 py-1.5 text-sm font-black text-amber-300" aria-label="Estrelas da Arena">${'★'.repeat(stars)}${'☆'.repeat(Math.max(0, 3 - stars))}</div>
            <div class="absolute rounded-full bg-white/85" style="left:6%;top:12%;width:74px;height:22px"></div>
            <div class="absolute rounded-full bg-white/70" style="right:12%;top:18%;width:58px;height:18px"></div>
            <div class="absolute rounded-t-full bg-emerald-800/35" style="left:-4%;bottom:34%;width:38%;height:34%"></div>
            <div class="absolute rounded-t-full bg-emerald-900/30" style="right:-5%;bottom:36%;width:42%;height:38%"></div>
            <svg class="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              <path d="M7 82 C12 72, 14 68, 16 62 C22 48, 28 42, 34 34 C40 44, 46 50, 52 58 C58 46, 64 38, 70 30 C76 38, 82 45, 88 52" fill="none" stroke="rgba(255,255,255,0.92)" stroke-width="3.2" stroke-linecap="round" stroke-dasharray="0.1 4.2"/>
              <path d="M7 82 C12 72, 14 68, 16 62 C22 48, 28 42, 34 34 C40 44, 46 50, 52 58 C58 46, 64 38, 70 30 C76 38, 82 45, 88 52" fill="none" stroke="rgba(120,53,15,0.55)" stroke-width="1.1" stroke-linecap="round" stroke-dasharray="0.1 4.2"/>
            </svg>
            ${model.ADVENTURE_WORLDS.map(worldNode).join('')}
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
      setVal('cfgArenaProgression', cfgT.arenaProgression || 'constant');
      const progressionField = document.getElementById('arenaProgressionField');
      if (progressionField) progressionField.classList.toggle('hidden', !isArena);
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
      const cameraPipEl = document.getElementById('cfgShowCameraPip');
      if (cameraPipEl) cameraPipEl.checked = !!cfgT.showCameraPip;
      const loadFields = document.getElementById('loadConfigFields');
      if (loadFields) {
        const showLoad = isUpper && typeof model.isStrengthMode === 'function' && model.isStrengthMode();
        loadFields.classList.toggle('hidden', !showLoad);
      }
      const hint = document.getElementById('therapistPanelHint');
      if (hint) {
        hint.textContent = model.state.focusMode === 'arena_balls'
          ? 'Arena por pontos • Constante/Crescente'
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
      const profile = state.deviceProfile;
      qualLbl.textContent = profile
        ? `${profile.label} • degrau 0/${profile.frameBudgetCeiling} • meta 60 fps (${profile.cameraWidth}×${profile.cameraHeight})`
        : 'Degrau 0 • meta 60 fps';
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
    const outcome = document.getElementById('arenaOutcomeOverlay');
    if (outcome && mode !== 'playing') outcome.classList.add('hidden');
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

  let hudEls = null;
  function hudElement(id) {
    if (!hudEls) hudEls = {};
    if (!hudEls[id]) hudEls[id] = document.getElementById(id);
    return hudEls[id];
  }
  function setHudText(id, text) {
    const el = hudElement(id);
    const value = String(text);
    if (el && el.textContent !== value) el.textContent = value;
    return el;
  }
  function updateSessionHud(state) {
    const isArena = state.focusMode === 'arena_balls';
    const timerLabel = hudElement('hudTimerLabel');
    const scoreLabel = hudElement('hudScoreLabel');
    const mapWrap = hudElement('hudMapWrap');
    const promptBox = hudElement('hudPromptBox');
    if (isArena) {
      const g = state.wave1 || {};
      const mapNames = ['Arena das Bolas', 'Tanque Azul', 'Rio Vivo', 'Trilha do Reflexo', 'Estação Orbital'];
      const mapIndex = Math.max(0, Math.min(4, g.arenaMapIndex || 0));
      const points = g.arenaMapPoints || 0;
      const goal = g.arenaMapGoal || [10, 15, 20, 25, 30][mapIndex];
      const lives = Math.max(0, Math.min(5, typeof g.arenaLives === 'number' ? g.arenaLives : 5));
      if (timerLabel) timerLabel.textContent = 'Pontos';
      if (scoreLabel) scoreLabel.textContent = 'Jornada';
      setHudText('hudTimer', `${points}/${goal}`);
      setHudText('hudScore', `${Math.min(100, state.score || 0)}/100`);
      setHudText('hudMap', `Mapa ${mapIndex + 1} • ${mapNames[mapIndex]}`);
      if (mapWrap) mapWrap.classList.remove('hidden');
      if (promptBox) promptBox.classList.add('hidden');
      const livesWrap = hudElement('hudLivesWrap');
      if (livesWrap) livesWrap.classList.remove('hidden');
      const livesEl = setHudText('hudLives', '❤️'.repeat(lives) + '♡'.repeat(5 - lives));
      if (livesEl) livesEl.setAttribute('aria-label', `${lives} de 5 vidas`);
    } else {
      if (timerLabel) timerLabel.textContent = 'Tempo';
      if (scoreLabel) scoreLabel.textContent = 'Acertos';
      setHudText('hudTimer', formatTime(state.remainingSec));
      setHudText('hudScore', state.score);
      if (mapWrap) mapWrap.classList.add('hidden');
      const livesWrap = hudElement('hudLivesWrap');
      if (livesWrap) livesWrap.classList.add('hidden');
    }
    // Indicador de desempenho raro (degrau baixo = 1x/s): número legível
    // para print, sem transformar o HUD em custo de quadro.
    const perfNow = performance.now();
    const budget = state.frameBudget || { rung: 0, ceiling: 4, direction: 'medindo', reason: '' };
    const hudIntervalMs = budget.rung <= 0 ? 1000 : (budget.rung === 1 ? 750 : 500);
    if (!updateSessionHud.lastPerfAt || perfNow - updateSessionHud.lastPerfAt >= hudIntervalMs) {
      updateSessionHud.lastPerfAt = perfNow;
      const frameMs = (state.perf && state.perf.recentFrameMs) || [];
      const poseSamples = (state.perf && state.perf.recentPoseFps) || [];
      const percentile = (values, ratio) => {
        if (!values.length) return 0;
        const sorted = [...values].sort((a, b) => a - b);
        return sorted[Math.max(0, Math.min(sorted.length - 1, Math.floor(ratio * sorted.length)))];
      };
      const drawAvg = frameMs.length
        ? Math.round(1000 / (frameMs.reduce((a, b) => a + b, 0) / frameMs.length))
        : state.currentFps;
      const drawMin = frameMs.length ? Math.round(1000 / Math.max(1, percentile(frameMs, 0.95))) : drawAvg;
      const poseAvg = poseSamples.length
        ? Math.round(poseSamples.reduce((a, b) => a + b, 0) / poseSamples.length)
        : state.poseFps;
      const poseMin = poseSamples.length ? Math.round(percentile(poseSamples, 0.05)) : poseAvg;
      setHudText('hudFps', drawAvg ? `${drawAvg}↓${drawMin}` : '--');
      setHudText('hudPoseFps', poseAvg ? `${poseAvg}↓${poseMin}` : '--');
      const recentGenerated = (state.perf && state.perf.recentGeneratedAt) || [];
      const generatedFps = recentGenerated.filter(t => t > perfNow - 1000 && t <= perfNow).length;
      setHudText('hudGeneratedFps', String(generatedFps));
      const profile = state.deviceProfile || {};
      const adaptiveLevel = arenaAdaptiveLevel(state);
      setHudText('hudProfile', profile.shortLabel || 'Notebook');
      const ecoBadge = hudElement('hudEcoBadge');
      if (ecoBadge) {
        ecoBadge.classList.toggle('hidden', !isArena && !(state.ecoThrottle || adaptiveLevel > 0));
        ecoBadge.textContent = isArena
          ? `D${budget.rung}/${budget.ceiling} ${budget.direction}`
          : (adaptiveLevel > 0 ? `FLUÍDO ${adaptiveLevel}` : 'ECO');
      }
      const statusRow = hudElement('hudStatusRow');
      if (statusRow) {
        statusRow.title = `Meta 60 fps • Varredura contínua de desempenho (${budget.scanCount || 0} varreduras) • Desenho apresentado média↓mínimo • Corpo real média↓mínimo • Gerados/completados por segundo (não são leituras reais) • ${profile.label || 'Notebook'} • Degrau ${budget.rung}/${budget.ceiling}${typeof budget.learnedCeiling === 'number' ? ` (teto aprendido; aparelho até ${budget.deviceCeiling})` : ''} ${budget.direction}: ${budget.reason || ''} • Q${adaptiveLevel} • Câmera ${state.perf ? state.perf.actualCameraRes : '--'} • Entrada ${state.perf ? state.perf.aiInputRes : '--'} • ${state.perf ? state.perf.poseModelLabel : ''} • Gravação ${state.perf ? state.perf.recordingLabel : ''}`;
      }
    }
    const recBadge = hudElement('hudRecBadge');
    if (recBadge) recBadge.classList.toggle('hidden', !state.isRecording);

    const limbBadge = hudElement('hudLimbBadge');
    const promptEl = hudElement('hudPrompt');
    if (state.segmentMode === 'full_body' && state.focusMode !== 'arena_balls' && state.zoneChallenge) {
      const zc = state.zoneChallenge;
      if (promptBox) promptBox.classList.remove('hidden');
      if (promptEl) promptEl.textContent = zc.promptText;
      if (limbBadge) {
        limbBadge.textContent = zc.safeSide === 'left' ? 'ZONA: ESQUERDA' : 'ZONA: DIREITA';
        limbBadge.className = zc.safeSide === 'left'
          ? 'px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-sky-500/25 border border-sky-400 text-sky-200'
          : 'px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-emerald-500/25 border border-emerald-400 text-emerald-200';
      }
      return;
    }
    if (isArena) return;
    if (promptBox) promptBox.classList.remove('hidden');
    if (state.wave1 && state.wave1.prompt) {
      if (promptEl) promptEl.textContent = state.wave1.prompt;
      if (limbBadge) {
        limbBadge.textContent = state.wave1.label || 'ONDA 1';
        limbBadge.className = 'px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-emerald-500/25 border border-emerald-400 text-emerald-200';
      }
      return;
    }
    if (promptEl) promptEl.textContent = 'Toque no alvo com a MÃO';
    if (limbBadge) {
      limbBadge.textContent = 'LIVRE';
      limbBadge.className = 'px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-emerald-500/25 border border-emerald-400 text-emerald-200';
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
    // Teto de resolução adaptativo. Durante a gravação o tamanho não
    // muda (proteção do vídeo); o novo teto vale na próxima calibração.
    const quality = model.state && model.state.adaptiveQuality ? model.state.adaptiveQuality : {};
    const profile = model.state && model.state.deviceProfile ? model.state.deviceProfile : {};
    const profileCap = profile.key === 'phone'
      ? { w: 640, h: 400 }
      : ((profile.key === 'tablet' || profile.key === 'notebook_light') ? { w: 768, h: 480 } : { w: 1024, h: 640 });
    // Régua para baixo: degrau 0 usa 62% do teto do aparelho. Subir de
    // degrau não redimensiona no meio da partida/gravação; vale na
    // próxima calibração/sessão, quando resizeCanvas é chamado de novo.
    const rungScale = [0.62, 0.72, 0.82, 0.92, 1][model.state.frameBudget ? model.state.frameBudget.rung || 0 : 0];
    const maxCanvasWidth = Math.min(quality.canvasMaxWidth || 1024, Math.round(profileCap.w * rungScale));
    const maxCanvasHeight = Math.min(quality.canvasMaxHeight || 640, Math.round(profileCap.h * rungScale));
    const scale = Math.min(1, maxCanvasWidth / Math.max(1, w), maxCanvasHeight / Math.max(1, h));
    canvasEl.width = Math.max(384, Math.floor(w * scale));
    canvasEl.height = Math.max(216, Math.floor(h * scale));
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
          // Blocos da parede do fundo acompanham a nova geometria sem
          // crescer para cima do boneco.
          t.x *= sx; t.y *= sy;
          t.w = Math.max(22, Math.min(58, (t.w || 44) * sx));
          t.h = Math.max(24, Math.min(42, (t.h || 34) * sy));
          t.r = Math.max(12, Math.min(22, t.h * 0.52));
        } else {
          t.r = model.getProportionalTargetRadius(canvasEl.width, canvasEl.height);
        }
      });
      (model.state.wave1.arenaBalls || []).forEach(ball => {
        ball.x *= sx; ball.y *= sy;
        ball.interceptX *= sx; ball.interceptY *= sy;
        ball.fromX *= sx; ball.fromY *= sy;
        if (typeof ball.originX === 'number') ball.originX *= sx;
        if (typeof ball.originY === 'number') ball.originY *= sy;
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
    const lightweight = arenaLightweight(st);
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

  function drawArenaHandFeedback(model, landmarks, avatarOverride) {
    const st = model.state;
    const g = st.wave1;
    if (!ctx || !g) return;
    const lightweight = arenaLightweight(st);
    const nowMs = performance.now();
    const required = new Set();
    (g.arenaBalls || []).forEach(ball => {
      if (ball.state !== 'incoming' && ball.state !== 'waiting') return;
      if (ball.requiredSide) required.add(ball.requiredSide);
      else { required.add('right'); required.add('left'); }
    });
    const avatar = avatarOverride || model.getArenaAvatar(landmarks, canvasEl.width, canvasEl.height);
    const hands = {
      right: { point: avatar.points.rightHand, label: 'DIR.', color: '#22c55e' },
      left: { point: avatar.points.leftHand, label: 'ESQ.', color: '#0ea5e9' }
    };
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    Object.entries(hands).forEach(([side, cfg]) => {
      if (!cfg.point) return;
      const x = cfg.point.x;
      const y = cfg.point.y;
      const fb = g.arenaHandFeedback && g.arenaHandFeedback[side];
      const isRequired = required.has(side);
      // Rastro bem curto e transparente: só sugere a direção do gesto.
      if (!lightweight && fb && Array.isArray(fb.trail) && fb.trail.length > 1) {
        ctx.globalAlpha = 0.20;
        ctx.strokeStyle = cfg.color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        fb.trail.forEach((pt, i) => i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y));
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      const baseR = st.projectorMode ? 15 : 13;
      if (isRequired) {
        ctx.beginPath();
        ctx.arc(x, y, baseR + 6, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(250,204,21,0.82)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(x, y, baseR, 0, Math.PI * 2);
      ctx.fillStyle = cfg.color;
      ctx.globalAlpha = isRequired ? 0.94 : 0.68;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(255,255,255,0.92)';
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 8px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(cfg.label, x, y + 0.5);
    });
    // Acerto discreto: anel fino no ponto do contato, sem seta nem explosão.
    (g.arenaImpactRings || []).forEach(ring => {
      const age = Math.max(0, Math.min(1, (nowMs - ring.bornAt) / 300));
      const colors = { rebound: '#fde68a', target: '#86efac', miss: '#fda4af', wrong_hand: '#fb7185', life_lost: '#fb7185', wall: 'rgba(255,255,255,0.85)' };
      ctx.globalAlpha = (1 - age) * 0.62;
      ctx.strokeStyle = colors[ring.kind] || '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, 12 + age * 22, 0, Math.PI * 2);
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
    const arenaStamp = state.focusMode === 'arena_balls' && state.wave1
      ? `Mapa ${(state.wave1.arenaMapIndex || 0) + 1} • Pontos ${state.wave1.arenaMapPoints || 0}/${state.wave1.arenaMapGoal || 10} • Jornada: ${Math.min(100, state.score || 0)}/100 • Vidas: ${typeof state.wave1.arenaLives === 'number' ? state.wave1.arenaLives : 5}/5${state.wave1.arenaOutcome ? ` • ${state.wave1.arenaOutcome === 'victory' ? 'Vitória' : 'Derrota'}` : ''}`
      : `Tempo: ${formatTime(state.remainingSec)} • Acertos: ${state.score}`;
    const stampText = `TheraPlay • ${patient} • Sessão ${state.sessionCode || ''} • ${arenaStamp}`;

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

  function arenaEnvironment(st) {
    const worlds = ['arena', 'tank', 'river', 'trail', 'orbital'];
    const idx = st.wave1 && typeof st.wave1.arenaMapIndex === 'number'
      ? st.wave1.arenaMapIndex
      : (st.adventure && typeof st.adventure.arenaMapIndex === 'number' ? st.adventure.arenaMapIndex : 0);
    return worlds[((idx % worlds.length) + worlds.length) % worlds.length];
  }
  function arenaPalette(st) {
    const presentation = st.therapistConfig && st.therapistConfig.presentation;
    const environment = arenaEnvironment(st);
    const environments = {
      arena: {
        sky: '#38bdf8', ceiling: '#0284c7', wall: '#e0f2fe', wallDark: '#0284c7',
        side: '#bae6fd', sideDark: '#0369a1', floor: '#16a34a', floorDark: '#14532d',
        line: '#ffffff', accent: '#f97316', block: '#0284c7', blockAlt: '#f97316',
        ball: '#f97316', sign: '🏐 ARENA DAS BOLAS'
      },
      tank: {
        sky: '#67e8f9', ceiling: '#155e75', wall: '#cffafe', wallDark: '#0891b2',
        side: '#a5f3fc', sideDark: '#0e7490', floor: '#0e7490', floorDark: '#164e63',
        line: '#ecfeff', accent: '#facc15', block: '#06b6d4', blockAlt: '#2563eb',
        ball: '#facc15', sign: '🫧 TANQUE AZUL'
      },
      river: {
        sky: '#7dd3fc', ceiling: '#166534', wall: '#dcfce7', wallDark: '#15803d',
        side: '#bbf7d0', sideDark: '#166534', floor: '#0284c7', floorDark: '#075985',
        line: '#fef9c3', accent: '#f59e0b', block: '#16a34a', blockAlt: '#0ea5e9',
        ball: '#f59e0b', sign: '🛶 RIO VIVO'
      },
      trail: {
        sky: '#a7f3d0', ceiling: '#14532d', wall: '#fef3c7', wallDark: '#92400e',
        side: '#86efac', sideDark: '#166534', floor: '#65a30d', floorDark: '#365314',
        line: '#fef9c3', accent: '#ea580c', block: '#65a30d', blockAlt: '#b45309',
        ball: '#ea580c', sign: '🌲 TRILHA DO REFLEXO'
      },
      orbital: {
        sky: '#312e81', ceiling: '#020617', wall: '#e0e7ff', wallDark: '#4338ca',
        side: '#1e1b4b', sideDark: '#6d28d9', floor: '#312e81', floorDark: '#020617',
        line: '#c4b5fd', accent: '#22d3ee', block: '#7c3aed', blockAlt: '#0891b2',
        ball: '#22d3ee', sign: '🌌 ESTAÇÃO ORBITAL'
      }
    };
    const base = { ...(environments[environment] || environments.arena), environment };
    if (presentation === 'kids') {
      return {
        ...base,
        jersey: '#ec4899', jerseyDark: '#be185d', skin: '#fbbf24',
        accent: environment === 'orbital' ? '#f472b6' : base.accent
      };
    }
    if (presentation === 'arcade') {
      return {
        ...base,
        sky: environment === 'orbital' ? '#020617' : base.ceiling,
        ceiling: '#020617',
        wall: '#0f172a',
        side: '#111827',
        floorDark: '#020617',
        line: '#22d3ee',
        jersey: '#164e63', jerseyDark: '#082f49', skin: '#fbbf24'
      };
    }
    return { ...base, jersey: '#0284c7', jerseyDark: '#075985', skin: '#fbbf24' };
  }

  function drawArenaScenarioScene(st, w, h) {
    const palette = arenaPalette(st);
    const lightweight = arenaLightweight(st);
    const wall = { x: w * 0.285, y: h * 0.205, w: w * 0.43, h: h * 0.43 };
    const floorY = h * 0.90;
    ctx.save();

    // Corredor fechado com profundidade: teto, paredes laterais, parede
    // final e chão em perspectiva. É a câmera do jogo das bolas — boneco
    // em primeiro plano, blocos no fundo, centro livre para jogar.
    const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
    skyGrad.addColorStop(0, palette.ceiling);
    skyGrad.addColorStop(0.42, palette.sky);
    skyGrad.addColorStop(1, palette.floorDark);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, h);

    const poly = (points, fill) => {
      ctx.beginPath();
      points.forEach(([x, y], i) => i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y));
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    };
    // Teto e paredes laterais.
    poly([[0, 0], [w, 0], [wall.x + wall.w, wall.y], [wall.x, wall.y]], palette.ceiling);
    poly([[0, 0], [wall.x, wall.y], [wall.x, wall.y + wall.h], [0, floorY]], palette.side);
    poly([[w, 0], [wall.x + wall.w, wall.y], [wall.x + wall.w, wall.y + wall.h], [w, floorY]], palette.side);
    poly([[0, floorY], [wall.x, wall.y + wall.h], [wall.x + wall.w, wall.y + wall.h], [w, floorY], [w, h], [0, h]], palette.floor);

    // Faixas de luz e painéis laterais levam o olho para o fundo.
    ctx.globalAlpha = lightweight ? 0.55 : 0.82;
    for (let i = 0; i < (lightweight ? 3 : 5); i++) {
      const t = i / 4;
      const lx = w * 0.035 + (wall.x - w * 0.035) * t;
      const rx = w * 0.965 - (w * 0.965 - (wall.x + wall.w)) * t;
      const topY = h * 0.08 + (wall.y - h * 0.08) * t;
      const botY = floorY - (floorY - (wall.y + wall.h)) * t;
      const stripW = Math.max(3, w * 0.012 * (1 - t * 0.55));
      ctx.fillStyle = i % 2 ? palette.accent : palette.line;
      ctx.fillRect(lx, topY, stripW, Math.max(18, botY - topY));
      ctx.fillRect(rx - stripW, topY, stripW, Math.max(18, botY - topY));
    }
    ctx.globalAlpha = 1;

    // Parede final onde mora a parede de blocos.
    const wallGrad = ctx.createLinearGradient(wall.x, wall.y, wall.x, wall.y + wall.h);
    wallGrad.addColorStop(0, palette.wall);
    wallGrad.addColorStop(1, palette.wallDark);
    ctx.fillStyle = wallGrad;
    ctx.beginPath(); ctx.roundRect(wall.x, wall.y, wall.w, wall.h, 18); ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(255,255,255,0.88)';
    ctx.stroke();
    ctx.globalAlpha = 0.20;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5;
    for (let i = 1; i < 4; i++) {
      const x = wall.x + wall.w * i / 4;
      ctx.beginPath(); ctx.moveTo(x, wall.y + 8); ctx.lineTo(x, wall.y + wall.h - 8); ctx.stroke();
    }
    for (let i = 1; i < 3; i++) {
      const y = wall.y + wall.h * i / 3;
      ctx.beginPath(); ctx.moveTo(wall.x + 8, y); ctx.lineTo(wall.x + wall.w - 8, y); ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Trilho discreto da fila de alvos. O nome do mapa fica só no HUD,
    // para o topo não misturar placa, pontos, vidas e instrução.
    const queueY = Math.max(wall.y + 58, h * 0.31);
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(wall.x + wall.w * 0.04, queueY + Math.max(18, h * 0.038));
    ctx.lineTo(wall.x + wall.w * 0.96, queueY + Math.max(18, h * 0.038));
    ctx.stroke();

    // Chão: linhas de fuga e faixas até o boneco.
    ctx.strokeStyle = palette.line;
    ctx.globalAlpha = 0.78;
    ctx.lineWidth = 3;
    [[0, floorY, wall.x, wall.y + wall.h], [w, floorY, wall.x + wall.w, wall.y + wall.h],
     [w * 0.28, h, wall.x + wall.w * 0.24, wall.y + wall.h],
     [w * 0.72, h, wall.x + wall.w * 0.76, wall.y + wall.h],
     [w / 2, h, w / 2, wall.y + wall.h]].forEach(([x1, y1, x2, y2]) => {
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    });
    if (!lightweight) {
      ctx.globalAlpha = 0.38;
      [0.70, 0.78, 0.86, 0.94].forEach(yRatio => {
        const inset = w * (0.285 - Math.max(0, yRatio - 0.635) * 0.72);
        ctx.beginPath(); ctx.moveTo(Math.max(0, inset), h * yRatio); ctx.lineTo(Math.min(w, w - inset), h * yRatio); ctx.stroke();
      });
    }
    // Decoração leve de cada ambiente, só nas bordas e dentro do cache:
    // muda a cara do mapa sem custar nada por quadro nem cobrir o centro.
    const decorCount = lightweight ? 4 : 8;
    ctx.globalAlpha = lightweight ? 0.45 : 0.72;
    if (palette.environment === 'tank') {
      ctx.strokeStyle = '#ecfeff'; ctx.lineWidth = 2;
      for (let i = 0; i < decorCount; i++) {
        const bx = (i % 2 ? w * 0.94 : w * 0.06) + ((i * 37) % 41) - 20;
        const by = h * 0.18 + ((i * 53) % Math.max(40, h * 0.52));
        ctx.beginPath(); ctx.arc(bx, by, 4 + (i % 4) * 2.5, 0, Math.PI * 2); ctx.stroke();
      }
    } else if (palette.environment === 'river') {
      ctx.strokeStyle = '#fef9c3'; ctx.lineWidth = 3;
      for (let i = 0; i < decorCount; i++) {
        const y = h * 0.72 + (i % 4) * h * 0.055;
        const x = (i % 2 ? w * 0.78 : w * 0.04) + (i * 29) % Math.max(30, w * 0.14);
        ctx.beginPath(); ctx.arc(x, y, w * 0.035, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
      }
    } else if (palette.environment === 'trail') {
      for (let i = 0; i < decorCount; i++) {
        const tx = i % 2 ? w * (0.90 + (i % 3) * 0.025) : w * (0.035 + (i % 3) * 0.025);
        const ty = h * (0.30 + (i % 5) * 0.11);
        const size = Math.max(12, w * 0.018) * (1 + (i % 3) * 0.25);
        ctx.fillStyle = '#166534';
        ctx.beginPath(); ctx.moveTo(tx, ty - size); ctx.lineTo(tx - size * 0.55, ty + size * 0.55); ctx.lineTo(tx + size * 0.55, ty + size * 0.55); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#92400e'; ctx.fillRect(tx - 2, ty + size * 0.55, 4, size * 0.35);
      }
    } else if (palette.environment === 'orbital') {
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < decorCount * 2; i++) {
        const sx = ((i * 97) % 100) / 100 * w;
        const sy = ((i * 61) % 55) / 100 * h;
        if (sx > wall.x - 20 && sx < wall.x + wall.w + 20 && sy > wall.y - 10) continue;
        ctx.beginPath(); ctx.arc(sx, sy, i % 5 === 0 ? 2.6 : 1.5, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath(); ctx.arc(w * 0.90, h * 0.16, Math.max(18, w * 0.028), 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#c4b5fd'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.ellipse(w * 0.90, h * 0.16, Math.max(30, w * 0.045), Math.max(8, h * 0.018), -0.35, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  function clampArenaRect(rect, w, h) {
    const x = Math.max(0, Math.floor(rect.x));
    const y = Math.max(0, Math.floor(rect.y));
    const right = Math.min(w, Math.ceil(rect.x + rect.w));
    const bottom = Math.min(h, Math.ceil(rect.y + rect.h));
    if (right <= x || bottom <= y) return null;
    return { x, y, w: right - x, h: bottom - y };
  }
  function addArenaRect(list, x, y, w, h, canvasW, canvasH, pad = 0) {
    const rect = clampArenaRect({ x: x - pad, y: y - pad, w: w + pad * 2, h: h + pad * 2 }, canvasW, canvasH);
    if (rect) list.push(rect);
  }
  function arenaRectArea(rect) { return rect.w * rect.h; }
  function mergeArenaRects(rects) {
    const merged = [];
    rects.forEach(rect => {
      let current = { ...rect };
      let changed = true;
      while (changed) {
        changed = false;
        for (let i = 0; i < merged.length; i++) {
          const other = merged[i];
          const overlap = current.x <= other.x + other.w + 8 && other.x <= current.x + current.w + 8 &&
            current.y <= other.y + other.h + 8 && other.y <= current.y + current.h + 8;
          if (!overlap) continue;
          const x = Math.min(current.x, other.x);
          const y = Math.min(current.y, other.y);
          const box = {
            x,
            y,
            w: Math.max(current.x + current.w, other.x + other.w) - x,
            h: Math.max(current.y + current.h, other.y + other.h) - y
          };
          if (arenaRectArea(box) <= (arenaRectArea(current) + arenaRectArea(other)) * 1.18) {
            merged.splice(i, 1);
            current = box;
            changed = true;
            break;
          }
        }
      }
      merged.push(current);
    });
    return merged;
  }
  // Fundo estático sem cópia cheia todo quadro: restauramos só os pedaços
  // onde boneco, bolas, alvos, avisos ou marca d'água estavam. O canvas
  // continua único, então a gravação mostra cenário+personagem+bolas.
  function currentArenaDirtyRects(model, landmarks, w, h, avatarOverride) {
    const st = model.state;
    const g = st.wave1;
    if (g && g.phase === 'phase_clear') return [{ x: 0, y: 0, w, h }];
    const rects = [];
    const unit = Math.max(18, Math.min(w, h) * 0.052);
    if (st.phase === 'calibrating') {
      addArenaRect(rects, w * 0.07 - 6, h * 0.05 - 6, w * 0.86 + 12, 12, w, h);
      addArenaRect(rects, w * 0.07 - 6, h * 0.95 - 6, w * 0.86 + 12, 12, w, h);
      addArenaRect(rects, w * 0.07 - 6, h * 0.05, 12, h * 0.90, w, h);
      addArenaRect(rects, w * 0.93 - 6, h * 0.05, 12, h * 0.90, w, h);
      addArenaRect(rects, w - 170, h - 110, 170, 110, w, h);
    }
    if (g && Array.isArray(g.arenaBlocks)) {
      g.arenaBlocks.forEach(block => {
        addArenaRect(rects, block.x - (block.w || 44) / 2, block.y - (block.h || 34) / 2,
          block.w || 44, block.h || 34, w, h, 8);
      });
    }
    if (g && Array.isArray(g.arenaBalls)) {
      g.arenaBalls.forEach(ball => {
        if (ball.state === 'waiting') return;
        const ballR = (ball.r || 24) + 30;
        addArenaRect(rects, ball.x - ballR, ball.y - ballR - 28, ballR * 2, ballR * 2 + 28, w, h);
        if (typeof ball.interceptX === 'number') {
          const ringR = Math.max(24, (ball.interceptR || ball.r + 22) * 0.82) + 8;
          addArenaRect(rects, ball.interceptX - ringR, ball.interceptY - ringR, ringR * 2, ringR * 2, w, h);
        }
        if (typeof ball.returnAimX === 'number') {
          const x = Math.min(ball.x, ball.returnAimX) - 12;
          const y = Math.min(ball.y, ball.returnAimY || ball.y) - 12;
          addArenaRect(rects, x, y,
            Math.abs(ball.returnAimX - ball.x) + 24,
            Math.abs((ball.returnAimY || ball.y) - ball.y) + 24, w, h);
        }
      });
    }
    try {
      const avatar = avatarOverride || model.getArenaAvatar(landmarks, w, h);
      const points = Object.values(avatar.points || {}).filter(Boolean);
      if (points.length) {
        const xs = points.map(point => point.x);
        const ys = points.map(point => point.y);
        const pad = unit * 1.15 + 10;
        addArenaRect(rects, Math.min(...xs) - pad, Math.min(...ys) - pad,
          Math.max(...xs) - Math.min(...xs) + pad * 2,
          Math.max(...ys) - Math.min(...ys) + pad * 2, w, h);
      } else {
        addArenaRect(rects, w * 0.32, h * 0.16, w * 0.36, h * 0.78, w, h);
      }
    } catch (e) {
      addArenaRect(rects, w * 0.18, h * 0.12, w * 0.64, h * 0.86, w, h);
    }
    if (g && Array.isArray(g.arenaFragments)) {
      g.arenaFragments.forEach(fragment => addArenaRect(rects, fragment.x - 12, fragment.y - 12, 24, 24, w, h));
    }
    if (g && Array.isArray(g.arenaImpactRings)) {
      g.arenaImpactRings.forEach(ring => addArenaRect(rects, ring.x - 42, ring.y - 42, 84, 84, w, h));
    }
    (st.particles || []).forEach(point => addArenaRect(rects, point.x - 10, point.y - 10, 20, 20, w, h));
    (st.shockwaves || []).forEach(sw => addArenaRect(rects, sw.x - sw.r - 8, sw.y - sw.r - 8, sw.r * 2 + 16, sw.r * 2 + 16, w, h));
    (st.floatingTexts || []).forEach(ft => addArenaRect(rects, ft.x - 70, ft.y - 24, 140, 48, w, h));
    const warningText = (g && g.arenaFramingWarning) ||
      (st.wrongLimbBanner && performance.now() < st.wrongLimbBanner.until ? st.wrongLimbBanner.text : '') ||
      st.livePostureWarning || '';
    if (warningText) addArenaRect(rects, 0, h - 124, 270, 124, w, h);
    if (st.isRecording) addArenaRect(rects, 0, h - 48, w, 48, w, h);
    if (st.renderErrorCount) addArenaRect(rects, w - 360, h - 116, 360, 116, w, h);
    if (st.therapistConfig && st.therapistConfig.showCameraPip) {
      addArenaRect(rects, w - 170, h - 110, 170, 110, w, h);
    }
    return mergeArenaRects(rects);
  }
  function getArenaRenderStats() {
    return { ...arenaRenderStats, dirtyRectCount: arenaDirtyRects.length };
  }
  function resetArenaRenderStats() {
    arenaRenderStats = { backgroundFullDraws: 0, backgroundPartialDraws: 0, backgroundPixelsRestored: 0 };
    return getArenaRenderStats();
  }

  function drawArenaScenario(st, w, h, dirtyRects, forceFull) {
    // Fluidez primeiro: o corredor é desenhado uma vez e reaproveitado
    // como imagem pronta. A cada quadro só boneco, bolas e HUD se movem;
    // nada de motor 3D pesado nem biblioteca nova nesta etapa.
    const presentation = st.therapistConfig && st.therapistConfig.presentation;
    const lightweight = arenaLightweight(st);
    const key = `${w}x${h}:${presentation || 'universal'}:${arenaEnvironment(st)}:${lightweight ? 'leve' : 'normal'}`;
    if (arenaScenarioCache.key !== key || !arenaScenarioCache.canvas) {
      const cacheCanvas = document.createElement('canvas');
      cacheCanvas.width = w;
      cacheCanvas.height = h;
      const mainCtx = ctx;
      try {
        ctx = cacheCanvas.getContext('2d', { alpha: false }) || cacheCanvas.getContext('2d');
        if (!ctx) throw new Error('canvas do cenário indisponível');
        drawArenaScenarioScene(st, w, h);
        arenaScenarioCache = { key, canvas: cacheCanvas };
        arenaRenderStats.backgroundFullDraws += 1;
        arenaRenderStats.backgroundPixelsRestored += w * h;
        arenaDirtyRects = [];
        return;
      } catch (err) {
        // Nunca deixar ctx apontando para o cache: isso fazia os quadros
        // seguintes desenharem fora da tela e a calibração parecia morta.
        arenaScenarioCache = { key: '', canvas: null };
        ctx = mainCtx;
        ctx.fillStyle = arenaPalette(st).sky;
        ctx.fillRect(0, 0, w, h);
        throw err;
      } finally {
        ctx = mainCtx;
      }
    }
    if (forceFull || !dirtyRects) {
      ctx.drawImage(arenaScenarioCache.canvas, 0, 0);
      arenaRenderStats.backgroundFullDraws += 1;
      arenaRenderStats.backgroundPixelsRestored += w * h;
      return;
    }
    dirtyRects.forEach(rect => {
      ctx.drawImage(arenaScenarioCache.canvas,
        rect.x, rect.y, rect.w, rect.h,
        rect.x, rect.y, rect.w, rect.h);
      arenaRenderStats.backgroundPartialDraws += 1;
      arenaRenderStats.backgroundPixelsRestored += rect.w * rect.h;
    });
  }

  function drawArenaCapsule(a, b, width, color) {
    if (!a || !b) return;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  function drawArenaJoint(point, radius, color) {
    if (!point) return;
    ctx.beginPath(); ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
    ctx.fillStyle = color; ctx.fill();
  }

  // Silhueta humana de costas, levemente transparente e feita com poucas
  // formas chapadas reaproveitáveis: cabeça oval, pescoço, tronco com
  // ombros/cintura/quadril, braços e pernas arredondados. Sem gradiente,
  // sombra cara ou polígono duro por quadro; mãos ficam opacas no feedback.
  function drawArenaAvatar(model, landmarks, w, h, avatarOverride) {
    const st = model.state;
    const lightweight = arenaLightweight(st);
    const palette = arenaPalette(st);
    const avatar = avatarOverride || model.getArenaAvatar(landmarks, w, h);
    const pts = avatar.points;
    const unit = Math.max(18, Math.min(w, h) * 0.052);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (!lightweight) {
      const shadowCenter = pts.pelvis || { x: w / 2, y: h * 0.62 };
      ctx.globalAlpha = 0.24;
      ctx.fillStyle = '#020617';
      ctx.beginPath();
      ctx.ellipse(shadowCenter.x, avatar.box.floorY + unit * 0.28, unit * 2.0, unit * 0.38, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = avatar.opacity || 0.86;

    if (!avatar.hasBody) {
      ctx.globalAlpha = 0.38;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 8]);
      ctx.beginPath(); ctx.ellipse(w / 2, h * 0.38, unit * 0.62, unit * 0.76, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(w / 2, h * 0.46); ctx.quadraticCurveTo(w / 2 - unit * 0.5, h * 0.57, w / 2, h * 0.67);
      ctx.quadraticCurveTo(w / 2 + unit * 0.5, h * 0.57, w / 2, h * 0.46);
      ctx.moveTo(w / 2 - unit * 1.35, h * 0.54); ctx.lineTo(w / 2 + unit * 1.35, h * 0.54);
      ctx.moveTo(w / 2, h * 0.67); ctx.lineTo(w / 2 - unit, h * 0.88);
      ctx.moveTo(w / 2, h * 0.67); ctx.lineTo(w / 2 + unit, h * 0.88);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
      return avatar;
    }

    const limbW = unit * 0.58;
    const legW = unit * 0.68;
    // Pernas: coxa com bermuda, panturrilha e tênis arredondado.
    drawArenaCapsule(pts.leftHip, pts.leftKnee, legW, palette.jerseyDark);
    drawArenaCapsule(pts.leftKnee, pts.leftAnkle, legW * 0.78, palette.skin);
    drawArenaCapsule(pts.rightHip, pts.rightKnee, legW, palette.jerseyDark);
    drawArenaCapsule(pts.rightKnee, pts.rightAnkle, legW * 0.78, palette.skin);
    if (!lightweight) {
      drawArenaJoint(pts.leftKnee, unit * 0.30, palette.skin);
      drawArenaJoint(pts.rightKnee, unit * 0.30, palette.skin);
    }
    [[pts.leftAnkle, pts.leftFoot], [pts.rightAnkle, pts.rightFoot]].forEach(([ankle, foot]) => {
      const p = foot || ankle;
      if (!p) return;
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath(); ctx.ellipse(p.x, p.y, unit * 0.55, unit * 0.27, 0, 0, Math.PI * 2); ctx.fill();
      if (!lightweight) {
        ctx.fillStyle = palette.accent;
        ctx.beginPath(); ctx.ellipse(p.x, p.y + unit * 0.13, unit * 0.55, unit * 0.12, 0, 0, Math.PI); ctx.fill();
      }
    });

    // Tronco humano de costas: ombros largos, cintura mais estreita e
    // quadril arredondado, em uma única forma curva.
    if (pts.leftShoulder && pts.rightShoulder && pts.leftHip && pts.rightHip && pts.pelvis) {
      const neck = pts.neck || { x: (pts.leftShoulder.x + pts.rightShoulder.x) / 2, y: (pts.leftShoulder.y + pts.rightShoulder.y) / 2 };
      const waistY = neck.y + (pts.pelvis.y - neck.y) * 0.62;
      const waistLeftX = pts.leftShoulder.x + (pts.leftHip.x - pts.leftShoulder.x) * 0.72;
      const waistRightX = pts.rightShoulder.x + (pts.rightHip.x - pts.rightShoulder.x) * 0.72;
      ctx.beginPath();
      ctx.moveTo(pts.leftShoulder.x, pts.leftShoulder.y);
      ctx.quadraticCurveTo(neck.x, neck.y - unit * 0.34, pts.rightShoulder.x, pts.rightShoulder.y);
      ctx.quadraticCurveTo(waistRightX, waistY, pts.rightHip.x, pts.rightHip.y);
      ctx.quadraticCurveTo(pts.pelvis.x, pts.pelvis.y + unit * 0.42, pts.leftHip.x, pts.leftHip.y);
      ctx.quadraticCurveTo(waistLeftX, waistY, pts.leftShoulder.x, pts.leftShoulder.y);
      ctx.closePath();
      ctx.fillStyle = palette.jersey;
      ctx.fill();
      if (!lightweight) {
        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(255,255,255,0.55)';
        ctx.stroke();
        // Faixa simples nas costas, sem número/texto caro por quadro.
        ctx.strokeStyle = 'rgba(255,255,255,0.72)';
        ctx.lineWidth = Math.max(3, unit * 0.16);
        ctx.beginPath();
        ctx.moveTo(waistLeftX, waistY);
        ctx.quadraticCurveTo(pts.pelvis.x, waistY + unit * 0.18, waistRightX, waistY);
        ctx.stroke();
      }
    } else {
      drawArenaCapsule(pts.neck, pts.pelvis, unit * 1.0, palette.jersey);
    }

    // Pescoço curto ligando cabeça e tronco.
    if (pts.head && pts.neck) {
      drawArenaCapsule(
        { x: pts.head.x, y: pts.head.y + unit * 0.48 },
        pts.neck,
        unit * 0.42,
        palette.skin
      );
    }

    // Braços: manga no ombro/braço e antebraço de pele, articulações suaves.
    drawArenaCapsule(pts.leftShoulder, pts.leftElbow, limbW, palette.jersey);
    drawArenaCapsule(pts.leftElbow, pts.leftWrist, limbW * 0.80, palette.skin);
    drawArenaCapsule(pts.rightShoulder, pts.rightElbow, limbW, palette.jersey);
    drawArenaCapsule(pts.rightElbow, pts.rightWrist, limbW * 0.80, palette.skin);
    if (!lightweight) {
      drawArenaJoint(pts.leftShoulder, unit * 0.34, palette.jersey);
      drawArenaJoint(pts.rightShoulder, unit * 0.34, palette.jersey);
      drawArenaJoint(pts.leftElbow, unit * 0.27, palette.skin);
      drawArenaJoint(pts.rightElbow, unit * 0.27, palette.skin);
    }

    // Cabeça oval de costas com cabelo e faixa; sem rosto nem gradiente.
    if (pts.head) {
      const headRx = unit * 0.66;
      const headRy = unit * 0.80;
      ctx.beginPath(); ctx.ellipse(pts.head.x, pts.head.y, headRx, headRy, 0, 0, Math.PI * 2);
      ctx.fillStyle = palette.skin; ctx.fill();
      if (!lightweight) {
        ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,0.62)'; ctx.stroke();
      }
      ctx.beginPath();
      ctx.ellipse(pts.head.x, pts.head.y - headRy * 0.22, headRx * 0.92, headRy * 0.72, 0, Math.PI, Math.PI * 2);
      ctx.quadraticCurveTo(pts.head.x, pts.head.y + headRy * 0.18, pts.head.x - headRx * 0.92, pts.head.y - headRy * 0.22);
      ctx.closePath();
      ctx.fillStyle = '#1f2937'; ctx.fill();
      if (!lightweight) {
        ctx.fillStyle = palette.accent;
        ctx.beginPath();
        ctx.roundRect(pts.head.x - headRx * 0.92, pts.head.y - headRy * 0.38, headRx * 1.84, Math.max(5, headRy * 0.24), 4);
        ctx.fill();
      }
    }
    ctx.restore();
    drawArenaHandFeedback(model, landmarks, avatar);
    return avatar;
  }

  function drawArenaCameraPip(videoEl, st, w, h) {
    if (!videoEl || videoEl.readyState < 2) return;
    const pipW = Math.max(96, Math.min(144, w * 0.135));
    const pipH = pipW * 9 / 16;
    const x = w - pipW - 12;
    const y = h - pipH - 12;
    const nowMs = performance.now();
    const interval = st.adaptiveQuality && st.adaptiveQuality.pipIntervalMs
      ? st.adaptiveQuality.pipIntervalMs : 125;
    // PiP é só referência do terapeuta: atualiza a imagem em ritmo menor
    // (10x/s no normal, menos sob carga) e reaproveita a última pronta.
    const needsRefresh = !arenaPipCache.canvas ||
      arenaPipCache.w !== Math.round(pipW) || arenaPipCache.h !== Math.round(pipH) ||
      arenaPipCache.mirror !== !!st.mirror || nowMs - arenaPipCache.lastAt >= interval;
    if (needsRefresh) {
      if (!arenaPipCache.canvas) arenaPipCache.canvas = document.createElement('canvas');
      arenaPipCache.canvas.width = Math.round(pipW);
      arenaPipCache.canvas.height = Math.round(pipH);
      const pipCtx = arenaPipCache.canvas.getContext('2d');
      if (pipCtx) {
        pipCtx.save();
        if (st.mirror) {
          pipCtx.translate(pipW, 0);
          pipCtx.scale(-1, 1);
          pipCtx.drawImage(videoEl, 0, 0, pipW, pipH);
        } else {
          pipCtx.drawImage(videoEl, 0, 0, pipW, pipH);
        }
        pipCtx.restore();
        arenaPipCache.lastAt = nowMs;
        arenaPipCache.w = Math.round(pipW);
        arenaPipCache.h = Math.round(pipH);
        arenaPipCache.mirror = !!st.mirror;
      }
    }
    ctx.save();
    ctx.beginPath(); ctx.roundRect(x, y, pipW, pipH, 12); ctx.clip();
    if (arenaPipCache.canvas) ctx.drawImage(arenaPipCache.canvas, x, y, pipW, pipH);
    ctx.restore();
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.82)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(x, y, pipW, pipH, 12); ctx.stroke();
    ctx.fillStyle = 'rgba(15,23,42,0.86)';
    ctx.beginPath(); ctx.roundRect(x + 6, y + pipH - 22, 62, 16, 7); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 9px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('CÂMERA', x + 37, y + pipH - 14);
    ctx.restore();
  }

  function drawArenaMapOverlay(model, w, h) {
    const st = model.state;
    const g = st.wave1;
    if (!g || g.phase !== 'phase_clear') return;
    const palette = arenaPalette(st);
    const transition = g.arenaTransition || {};
    const fromIndex = typeof transition.fromIndex === 'number' ? transition.fromIndex : (g.arenaMapIndex || 0);
    const toIndex = typeof transition.toIndex === 'number'
      ? transition.toIndex
      : Math.min(4, fromIndex + 1);
    const worlds = model.ADVENTURE_WORLDS || [];
    const nextWorld = worlds[toIndex] || {};
    const durationMs = transition.durationMs || 3500;
    const startedAt = transition.startedAt || g.phaseStartedAt || performance.now();
    const progress = Math.max(0, Math.min(1, (performance.now() - startedAt) / durationMs));
    const boxW = Math.min(w * 0.82, 820);
    const boxH = Math.min(h * 0.62, 390);
    const x = (w - boxW) / 2;
    const y = Math.max(54, h * 0.13);
    ctx.save();
    ctx.fillStyle = 'rgba(2,6,23,0.62)';
    ctx.fillRect(0, 0, w, h);
    const grad = ctx.createLinearGradient(x, y, x, y + boxH);
    grad.addColorStop(0, nextWorld.final ? '#1e1b4b' : palette.sky);
    grad.addColorStop(0.45, nextWorld.final ? '#312e81' : '#bae6fd');
    grad.addColorStop(0.46, nextWorld.final ? '#0f172a' : '#4ade80');
    grad.addColorStop(1, palette.floorDark);
    ctx.fillStyle = grad;
    ctx.strokeStyle = nextWorld.final ? '#facc15' : '#ffffff';
    ctx.lineWidth = nextWorld.final ? 6 : 4;
    ctx.beginPath(); ctx.roundRect(x, y, boxW, boxH, 28); ctx.fill(); ctx.stroke();

    ctx.fillStyle = 'rgba(15,23,42,0.90)';
    ctx.beginPath(); ctx.roundRect(x + 18, y + 14, Math.min(boxW - 36, 560), 64, 14); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.font = '900 16px system-ui, sans-serif';
    ctx.fillText(nextWorld.final ? '🌌 CONQUISTA DESBLOQUEADA: FASE DOS PLANETAS' : 'MAPA DA AVENTURA', x + 32, y + 32);
    ctx.font = '800 13px system-ui, sans-serif';
    const modeLabel = g.arenaProgressionMode === 'crescente' ? 'Crescente' : 'Constante';
    const lifeText = transition.recoveredLife
      ? '+1 vida recuperada ❤️'
      : 'Vidas cheias ❤️';
    ctx.fillText(
      `Próximo mapa: ${nextWorld.name || ''} • Meta ${transition.nextGoal || nextWorld.goal || ''} pontos • ${lifeText} • ${modeLabel}`,
      x + 32, y + 56
    );
    const stars = g.arenaStars || 0;
    ctx.textAlign = 'right';
    ctx.font = '900 24px system-ui, sans-serif';
    ctx.fillStyle = '#facc15';
    ctx.fillText('★'.repeat(stars) + '☆'.repeat(Math.max(0, 3 - stars)), x + boxW - 24, y + 38);

    const coords = (model.ADVENTURE_MAP && model.ADVENTURE_MAP.worlds) || [];
    const points = coords.map(c => ({ x: x + c.x * boxW, y: y + 54 + c.y * (boxH - 72) }));
    const drawPath = (uptoIndex, partial, style, width) => {
      if (!points.length) return;
      ctx.strokeStyle = style;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.setLineDash([1, 12]);
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (let i = 1; i <= uptoIndex && i < points.length; i++) {
        const prev = points[i - 1];
        const point = points[i];
        const end = i === uptoIndex && partial < 1
          ? { x: prev.x + (point.x - prev.x) * partial, y: prev.y + (point.y - prev.y) * partial }
          : point;
        ctx.quadraticCurveTo(prev.x + (end.x - prev.x) * 0.45, Math.min(prev.y, end.y) - boxH * 0.10, end.x, end.y);
        if (i === uptoIndex && partial < 1) break;
      }
      ctx.stroke();
      ctx.setLineDash([]);
    };
    drawPath(points.length - 1, 1, 'rgba(255,255,255,0.55)', 5);
    // O caminho acende durante os ~3,5 s: primeiro o trecho já conquistado
    // e depois, progressivamente, a chegada ao próximo mundo.
    drawPath(fromIndex, 1, '#facc15', 7);
    if (toIndex > fromIndex) drawPath(toIndex, progress, '#facc15', 7);

    worlds.forEach((world, idx) => {
      const point = points[idx] || { x: x + boxW / 2, y: y + boxH / 2 };
      const completed = idx <= fromIndex;
      const current = idx === toIndex;
      const pulse = current && !arenaLightweight(st) ? 1 + Math.sin(performance.now() / 180) * 0.08 : 1;
      ctx.beginPath(); ctx.arc(point.x, point.y, (current ? 34 : 27) * pulse, 0, Math.PI * 2);
      ctx.fillStyle = current ? '#facc15' : (completed ? '#22c55e' : 'rgba(15,23,42,0.88)');
      ctx.fill();
      ctx.lineWidth = 4; ctx.strokeStyle = '#ffffff'; ctx.stroke();
      ctx.font = `${current ? 30 : 23}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(world.icon, point.x, point.y + 1);
      ctx.font = '900 11px system-ui, sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(`${world.number}. ${world.name}`, point.x, point.y + 48);
      ctx.font = '900 9px system-ui, sans-serif';
      ctx.fillStyle = current ? '#fef08a' : '#e2e8f0';
      ctx.fillText(
        completed ? '✓ CONQUISTADO' : (current ? `PRÓXIMO • ${world.goal} PONTOS` : `${world.goal} PONTOS`),
        point.x, point.y + 62
      );
    });

    const lives = Math.max(0, Math.min(5, typeof g.arenaLives === 'number' ? g.arenaLives : 5));
    ctx.font = '900 17px system-ui, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.fillText(
      `Jornada ${Math.min(100, st.score || 0)}/100  •  Vidas ${'❤️'.repeat(lives)}${'♡'.repeat(5 - lives)}`,
      x + boxW / 2, y + boxH - 22
    );
    ctx.restore();
  }

  function arenaSprite(key, width, height, painter) {
    const cacheKey = `${key}:${width}x${height}`;
    let sprite = arenaSpriteCache.get(cacheKey);
    if (sprite) return sprite;
    sprite = document.createElement('canvas');
    sprite.width = width;
    sprite.height = height;
    const spriteCtx = sprite.getContext('2d');
    if (spriteCtx) painter(spriteCtx, width, height);
    if (arenaSpriteCache.size > 80) arenaSpriteCache.clear();
    arenaSpriteCache.set(cacheKey, sprite);
    return sprite;
  }
  function arenaBallSprite(color, golden, shadeLevel) {
    return arenaSprite(`ball:${color}:${golden ? 1 : 0}:${shadeLevel}`, 96, 96, (c) => {
      c.beginPath(); c.arc(48, 48, 43, 0, Math.PI * 2);
      c.fillStyle = golden ? '#facc15' : color; c.fill();
      if (shadeLevel > 0) {
        c.globalAlpha = shadeLevel * 0.055;
        c.fillStyle = '#020617'; c.fill(); c.globalAlpha = 1;
      }
      c.lineWidth = 5; c.strokeStyle = '#ffffff'; c.stroke();
      c.strokeStyle = 'rgba(255,255,255,0.72)'; c.lineWidth = 4;
      c.beginPath(); c.arc(48, 48, 27, -0.7, 0.9); c.stroke();
      c.fillStyle = 'rgba(255,255,255,0.55)';
      c.beginPath(); c.ellipse(34, 31, 11, 6, -0.6, 0, Math.PI * 2); c.fill();
    });
  }
  function arenaBlockSprite(block, palette, isCurrent) {
    const panelW = Math.max(24, Math.round(block.w || block.r * 2.2));
    const panelH = Math.max(24, Math.round(block.h || block.r * 1.5));
    const order = block.queueOrder || (block.queueIndex || 0) + 1;
    const color = block.active ? ((block.queueIndex || 0) % 2 ? palette.blockAlt : palette.block) : '#475569';
    return arenaSprite(`block:${color}:${block.active ? 1 : 0}:${isCurrent ? 1 : 0}:${order}`, panelW + 8, panelH + 14, (c, sw, sh) => {
      const x = 4, y = 10;
      c.globalAlpha = block.active ? 0.96 : 0.20;
      c.beginPath(); c.roundRect(x, y, panelW, panelH, 9);
      c.fillStyle = color; c.fill();
      c.lineWidth = isCurrent ? 2.5 : 1.5;
      c.strokeStyle = isCurrent ? 'rgba(255,255,255,0.98)' : 'rgba(255,255,255,0.72)';
      c.stroke();
      if (isCurrent) {
        c.beginPath(); c.arc(sw / 2, 4, 3, 0, Math.PI * 2);
        c.fillStyle = '#ffffff'; c.fill();
      }
      c.fillStyle = '#ffffff'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = `900 ${Math.max(12, Math.min(19, panelH * 0.48))}px system-ui, sans-serif`;
      c.fillText(block.active ? '★' : '✓', sw / 2, y + panelH / 2 - 3);
      c.globalAlpha = block.active ? 0.82 : 0.45;
      c.font = '800 8px system-ui, sans-serif';
      c.fillText(String(order), sw / 2, y + panelH - 7);
    });
  }

  function drawArenaGame(st, w, h, options = {}) {
    const g = st.wave1;
    if (!g) return;
    const palette = arenaPalette(st);
    const lightweight = arenaLightweight(st);
    const currentBlock = (g.arenaBlocks || []).find(block => block.active) || null;

    if (options.blocks !== false) {
      const blocks = g.arenaBlocks || [];
      for (let i = 0; i < blocks.length; i++) {
        const block = blocks[i];
        const sprite = arenaBlockSprite(block, palette, currentBlock && block.id === currentBlock.id);
        ctx.drawImage(sprite, block.x - sprite.width / 2, block.y - sprite.height / 2 + 3);
      }
    }

    if (options.blocks !== false && !lightweight && g.arenaFragments && g.arenaFragments.length) {
      ctx.save();
      ctx.fillStyle = palette.block;
      for (let i = 0; i < g.arenaFragments.length; i++) {
        const fragment = g.arenaFragments[i];
        ctx.globalAlpha = Math.max(0, fragment.alpha * 0.65);
        ctx.beginPath(); ctx.arc(fragment.x, fragment.y, fragment.r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }

    if (options.balls !== false) {
      const balls = g.arenaBalls || [];
      const model = window.TheraModel;
      for (let i = 0; i < balls.length; i++) {
        const ball = balls[i];
        if (ball.state === 'waiting') continue;
        const visual = model && typeof model.arenaBallVisual === 'function'
          ? model.arenaBallVisual(ball)
          : { alpha: 1, shade: 0, outgoing: ball.state === 'outgoing' };
        ctx.save();
        if (ball.state === 'outgoing' && typeof ball.returnAimX === 'number' && !lightweight) {
          ctx.fillStyle = 'rgba(255,255,255,0.26)';
          for (let dot = 1; dot <= 3; dot++) {
            const t = dot / 4;
            ctx.beginPath();
            ctx.arc(ball.x + (ball.returnAimX - ball.x) * t, ball.y + (ball.returnAimY - ball.y) * t, 2, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        if (ball.state === 'incoming' && typeof ball.interceptX === 'number') {
          const inWindow = ball.z >= 0.72 && ball.z <= 1.10;
          const ringR = Math.max(24, (ball.interceptR || ball.r + 22) * 0.82);
          ctx.beginPath();
          ctx.arc(ball.interceptX, ball.interceptY, ringR, 0, Math.PI * 2);
          ctx.strokeStyle = inWindow ? 'rgba(250,204,21,0.72)' : 'rgba(255,255,255,0.34)';
          ctx.lineWidth = inWindow ? 2.5 : 1.5;
          if (!lightweight && !inWindow) ctx.setLineDash([6, 7]);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        // Sombra simples e bola pré-desenhada: longe clara/apagada, perto
        // escura/saturada; rebatida levemente transparente até o alvo.
        if (!lightweight) {
          ctx.globalAlpha = visual.alpha * 0.28;
          ctx.fillStyle = '#020617';
          ctx.beginPath(); ctx.ellipse(ball.x, ball.y + ball.r * 0.92, ball.r * 0.62, ball.r * 0.18, 0, 0, Math.PI * 2); ctx.fill();
        }
        const impact = ball.impactUntil && performance.now() < ball.impactUntil;
        const shadeLevel = Math.max(0, Math.min(4, Math.round((visual.shade || 0) * 4)));
        const sprite = arenaBallSprite(palette.ball, !!ball.golden, shadeLevel);
        const drawW = ball.r * 2.12 * (impact ? 1.08 : 1);
        const drawH = ball.r * 2.12 * (impact ? 0.92 : 1);
        ctx.globalAlpha = visual.alpha;
        ctx.drawImage(sprite, ball.x - drawW / 2, ball.y - drawH / 2, drawW, drawH);
        if (ball.state === 'incoming' && ball.z > 0.58) {
          const handLabel = ball.requiredSide === 'right' ? 'DIR.' : (ball.requiredSide === 'left' ? 'ESQ.' : 'MÃO!');
          const label = ball.golden ? `★ ${handLabel}` : handLabel;
          ctx.globalAlpha = 0.92;
          ctx.fillStyle = 'rgba(15,23,42,0.82)';
          const labelW = Math.max(42, ball.r * 1.25);
          ctx.beginPath(); ctx.roundRect(ball.x - labelW / 2, ball.y - ball.r - 24, labelW, 18, 7); ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.font = '900 10px system-ui, sans-serif';
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(label, ball.x, ball.y - ball.r - 15);
        }
        ctx.restore();
      }
    }
    // Sem faixa inferior duplicada: vidas, pontos e mapa moram só no topo,
    // em faixas separadas. O centro e a parte de baixo ficam para o jogo.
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
    const isArena = st.focusMode === 'arena_balls';
    const framingText = isArena && st.wave1 ? st.wave1.arenaFramingWarning : '';
    const text = framingText ||
      (st.wrongLimbBanner && now < st.wrongLimbBanner.until ? st.wrongLimbBanner.text
        : (st.livePostureWarning || ''));
    if (!text) return;
    ctx.save();
    if (isArena) {
      // Aviso pequeno na lateral: orienta sem travar, sem cobrir boneco,
      // bola ou parede de blocos.
      const boxW = Math.min(238, Math.max(170, w * 0.24));
      const x = 12;
      const y = Math.max(84, h - 112);
      ctx.fillStyle = 'rgba(15,23,42,0.86)';
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(x, y, boxW, 42, 12); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 11px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const words = `⚠ ${text}`.split(' ');
      const lines = [];
      let line = '';
      words.forEach(word => {
        const next = line ? `${line} ${word}` : word;
        if (ctx.measureText(next).width > boxW - 18 && line) { lines.push(line); line = word; }
        else line = next;
      });
      if (line) lines.push(line);
      lines.slice(0, 2).forEach((item, i) => ctx.fillText(item, x + 9, y + 14 + i * 15));
      ctx.restore();
      return;
    }
    const boxW = Math.min(w - 32, 430);
    const boxX = (w - boxW) / 2;
    const boxY = h - 86;
    ctx.fillStyle = 'rgba(159,18,57,0.94)';
    ctx.strokeStyle = '#fda4af';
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

    const isArenaScene = st.focusMode === 'arena_balls' && st.segmentMode === 'full_body';
    const landmarks = st.phase === 'playing' && isArenaScene && typeof model.getInterpolatedLandmarks === 'function'
      ? model.getInterpolatedLandmarks(performance.now())
      : st.smoothedLandmarks;
    if (isArenaScene) {
      // Arena é cena de jogo: corredor + boneco em escala menor. A câmera
      // real sai de cena e fica só numa janelinha discreta para o
      // terapeuta só se ele ligar a opção; por padrão a gravação mostra
      // cenário + boneco, sem telinha da câmera roubando quadro.
      // Fundo estático: restaura só onde o quadro anterior desenhou.
      var arenaAvatarForFrame = null;
      try { arenaAvatarForFrame = model.getArenaAvatar(personDetected ? landmarks : null, w, h); } catch (e) {}
      const dirtyRects = currentArenaDirtyRects(model, personDetected ? landmarks : null, w, h, arenaAvatarForFrame);
      const restoreRects = arenaDirtyRects.length ? arenaDirtyRects : dirtyRects;
      const forceFull = !!(st.wave1 && st.wave1.phase === 'phase_clear');
      safeDraw(model, 'cenário', () => drawArenaScenario(st, w, h, restoreRects, forceFull));
      arenaDirtyRects = dirtyRects;
    } else if (videoEl.readyState >= 2) {
      arenaDirtyRects = [];
      ctx.save();
      if (st.mirror) {
        ctx.translate(w, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(videoEl, w - (dr.x + dr.w), dr.y, dr.w, dr.h);
      } else {
        ctx.drawImage(videoEl, dr.x, dr.y, dr.w, dr.h);
      }
      ctx.restore();
      ctx.fillStyle = st.projectorMode ? 'rgba(2, 20, 10, 0.42)' : 'rgba(5, 46, 22, 0.14)';
      ctx.fillRect(0, 0, w, h);
    } else {
      ctx.fillStyle = '#052e16';
      ctx.fillRect(0, 0, w, h);
    }

    if (st.phase === 'calibrating') {
      if (st.segmentMode === 'full_body') {
        ctx.save();
        ctx.strokeStyle = st.calibStatus.currentStepOk ? '#4ade80' : '#facc15';
        ctx.lineWidth = 3;
        ctx.setLineDash([10, 8]);
        ctx.strokeRect(w * 0.07, h * 0.05, w * 0.86, h * 0.90);
        ctx.setLineDash([]);
        ctx.restore();

        if (st.focusMode === 'arena_balls') {
          safeDraw(model, 'boneco calibração', () => drawArenaAvatar(model, personDetected ? landmarks : null, w, h, arenaAvatarForFrame));
          safeDraw(model, 'PiP calibração', () => drawArenaCameraPip(videoEl, st, w, h));
        } else if (personDetected) {
          safeDraw(model, 'esqueleto calibração', () => drawBasicFullBodySkeleton(model, landmarks));
        }
        safeDraw(model, 'diagnóstico', () => drawRenderDiagnostic(st, w, h));
        return;
      }

      safeDraw(model, 'silhueta calibração', () => drawReferenceSilhouette(model, w, h));
      if (personDetected) safeDraw(model, 'esqueleto calibração', () => drawSkeleton(model, landmarks, true));
      safeDraw(model, 'diagnóstico', () => drawRenderDiagnostic(st, w, h));
      return;
    }

    if (st.segmentMode === 'full_body' && st.focusMode === 'arena_balls') {
      safeDraw(model, 'blocos', () => drawArenaGame(st, w, h, { balls: false, banner: false }));
      safeDraw(model, 'boneco', () => drawArenaAvatar(model, personDetected ? landmarks : null, w, h, arenaAvatarForFrame));
      safeDraw(model, 'bolas', () => drawArenaGame(st, w, h, { blocks: false }));
      if (st.therapistConfig && st.therapistConfig.showCameraPip) {
        safeDraw(model, 'PiP opcional', () => drawArenaCameraPip(videoEl, st, w, h));
      }
      safeDraw(model, 'avisos', () => drawArenaWarnings(st, w, h));
      safeDraw(model, 'mapa', () => drawArenaMapOverlay(model, w, h));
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
      safeDraw(model, 'cenário', () => drawArenaScenario(st, w, h));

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

    const effectDt = Math.max(0.35, Math.min(2.2, (st.renderDtMs || 16.7) / 16.7));
    if (arenaLightweight(st)) {
      // Perfil leve: sem partículas/ondas; só o +1 discreto continua.
      st.shockwaves.length = 0;
      st.particles.length = 0;
    }
    let shockWrite = 0;
    for (let i = 0; i < st.shockwaves.length; i++) {
      if (st.shockwaves[i].alpha > 0.05) st.shockwaves[shockWrite++] = st.shockwaves[i];
    }
    st.shockwaves.length = shockWrite;
    st.shockwaves.forEach(sw => {
      sw.r += 3.2 * effectDt;
      sw.alpha *= Math.pow(0.84, effectDt);
      ctx.save();
      ctx.globalAlpha = sw.alpha;
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = st.projectorMode ? 3.5 : 2.2;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    });

    let particleWrite = 0;
    for (let i = 0; i < st.particles.length; i++) {
      if (st.particles[i].alpha > 0.05) st.particles[particleWrite++] = st.particles[i];
    }
    st.particles.length = particleWrite;
    st.particles.forEach(p => {
      p.x += p.vx * effectDt;
      p.y += p.vy * effectDt;
      p.alpha *= Math.pow(0.86, effectDt);
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3.4, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;

    let textWrite = 0;
    for (let i = 0; i < st.floatingTexts.length; i++) {
      if (st.floatingTexts[i].alpha > 0.05) st.floatingTexts[textWrite++] = st.floatingTexts[i];
    }
    st.floatingTexts.length = textWrite;
    st.floatingTexts.forEach(ft => {
      ft.y -= 0.8 * effectDt;
      ft.alpha *= Math.pow(0.93, effectDt);
      ctx.globalAlpha = ft.alpha;
      ctx.font = st.projectorMode ? '800 16px system-ui, sans-serif' : '800 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    });
    ctx.globalAlpha = 1;

    safeDraw(model, 'marca d’água', () => drawClinicalVideoWatermark(st, w, h));
    safeDraw(model, 'diagnóstico', () => drawRenderDiagnostic(st, w, h));
  }

  function updateArenaOutcome(state) {
    const overlay = document.getElementById('arenaOutcomeOverlay');
    if (!overlay) return;
    const g = state && state.wave1;
    const outcome = state && state.focusMode === 'arena_balls' && g ? g.arenaOutcome : null;
    if (!outcome) {
      overlay.classList.add('hidden');
      return;
    }
    const victory = outcome === 'victory';
    const mapNames = ['Arena das Bolas', 'Tanque Azul', 'Rio Vivo', 'Trilha do Reflexo', 'Estação Orbital'];
    const mapIndex = Math.max(0, Math.min(4, g.arenaMapIndex || 0));
    const lives = Math.max(0, Math.min(5, typeof g.arenaLives === 'number' ? g.arenaLives : 5));
    const stars = Math.max(0, Math.min(3, g.arenaStars || 0));
    const setText = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };
    setText('arenaOutcomeIcon', victory ? '🌌🏆' : '⭐');
    setText('arenaOutcomeTitle', victory
      ? 'Você conquistou os planetas!'
      : 'Fim da jornada por agora');
    setText('arenaOutcomeMessage', victory
      ? 'Jornada completa! Você atravessou todos os mapas e venceu a fase final.'
      : `Boa tentativa! Você chegou ao mapa ${mapIndex + 1}, ${mapNames[mapIndex]}.`);
    setText('arenaOutcomeStats',
      `Pontos ${Math.min(100, state.score || 0)}/100  •  Mapa alcançado ${mapIndex + 1}  •  Melhor sequência x${g.arenaBestStreak || 0}  •  Vidas ${'❤️'.repeat(lives)}${'♡'.repeat(5 - lives)}`);
    setText('arenaOutcomeStars', stars ? '★'.repeat(stars) + '☆'.repeat(3 - stars) : '');
    setText('btnArenaRetry', victory ? 'Jogar de novo' : 'Tentar de novo');
    overlay.classList.remove('hidden');
  }

  function renderReportScreen(reportData, recordedVideo) {
    // Tela do paciente (alpha): pontuação grande da partida — a contagem
    // é a de acertos validados da sessão (state.score via reportData),
    // 1 alvo acertado = 1 ponto. Preenchido sempre; quem decide se o
    // cartão aparece é o interruptor (applyReportsSwitchUi).
    const heroValue = document.getElementById('scoreHeroValue');
    if (heroValue) heroValue.textContent = reportData.score;
    const heroIcon = document.getElementById('scoreHeroIcon');
    const heroLabel = document.getElementById('scoreHeroLabel');
    const heroDetail = document.getElementById('scoreHeroDetail');
    const arenaOutcome = reportData.arenaOutcome || null;
    if (heroIcon) heroIcon.textContent = arenaOutcome === 'victory' ? '🌌🏆' : (arenaOutcome === 'defeat' ? '⭐' : '🎉');
    if (heroLabel) {
      heroLabel.textContent = arenaOutcome === 'victory'
        ? 'Vitória na jornada'
        : (arenaOutcome === 'defeat' ? 'Fim da jornada por agora' : 'Pontuação da Sessão');
    }
    const heroMessage = document.getElementById('scoreHeroMessage');
    if (heroMessage) {
      heroMessage.textContent = arenaOutcome === 'victory'
        ? `Você conquistou os planetas com ${reportData.score} pontos!`
        : (arenaOutcome === 'defeat'
          ? `Você chegou ao mapa ${reportData.arenaMapReached || 1} e fez ${reportData.score} pontos!`
          : (reportData.score === 1
            ? 'Você fez 1 ponto!'
            : `Você fez ${reportData.score} pontos!`));
    }
    if (heroDetail) {
      if (arenaOutcome) {
        const lives = Math.max(0, Math.min(5, typeof reportData.arenaLives === 'number' ? reportData.arenaLives : 5));
        heroDetail.textContent = `Jornada ${Math.min(100, reportData.score || 0)}/100 • Mapa alcançado ${reportData.arenaMapReached || 1}${reportData.arenaMapName ? ` • ${reportData.arenaMapName}` : ''} • Melhor sequência x${reportData.arenaBestStreak || 0} • Vidas ${'❤️'.repeat(lives)}${'♡'.repeat(5 - lives)}`;
      } else {
        heroDetail.textContent = 'Cada alvo acertado vale 1 ponto. Parabéns! ⭐';
      }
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
    getArenaRenderStats,
    resetArenaRenderStats,
    updateArenaOutcome,
    renderReportScreen,
    renderPerfModal,
    renderHistoryModal,
    initAudio,
    playTone
  };
})();
