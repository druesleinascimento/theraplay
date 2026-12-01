(function () {
  // =========================================================================
  // MANIFESTO PWA DINÂMICO (TRAVA PAISAGEM E ÍCONE VERDE FOLHA)
  // =========================================================================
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

  // =========================================================================
  // CONFIGURAÇÃO DAS 3 VARIAÇÕES DE ENQUADRAMENTO E RASTREIO
  // =========================================================================
  const SESSION_CONFIGS = {
    upper_body: {
      title: 'Enquadramento: Cintura pra Cima (Sentado)',
      calibTitle: 'Trava Postural: Cintura pra Cima (Sentado)',
      desc: 'Rastreia tronco e membros superiores com o paciente sentado. Alvos verdes exclusivos para as mãos.',
      hint: '<strong>Sentado:</strong> Rastreia <strong>Tronco + MMSS</strong> e gera apenas alvos superiores (<span class="text-emerald-400 font-bold">MÃO</span>).',
      focusOptions: [
        { value: 'bilateral', label: 'Alcance Bilateral Livre (Alvos Mão)' },
        { value: 'midline', label: 'Cruzamento de Linha Média (Contralateral)' },
        { value: 'upper', label: 'Elevação de Ombro (Acima da Linha Biacromial)' },
        { value: 'right', label: 'Foco Hemicorpo Direito' },
        { value: 'left', label: 'Foco Hemicorpo Esquerdo' }
      ]
    },
    lower_body: {
      title: 'Enquadramento: Cintura pra Baixo (MMII)',
      calibTitle: 'Trava Postural: Do Ílio pra Baixo',
      desc: 'Rastreia cintura pélvica (ílio), joelhos e pés. Alvos âmbar baixos e seguros para os membros inferiores.',
      hint: '<strong>Do Ílio pra Baixo:</strong> Rastreia <strong>Quadril + Joelhos + Pés</strong> e gera alvos baixos (<span class="text-amber-400 font-bold">PÉ</span>).',
      focusOptions: [
        { value: 'lower_bilateral', label: 'Alcance Bilateral Baixo (Alvos Pé)' },
        { value: 'knee_lift', label: 'Elevação de Joelho (Altura do Joelho)' },
        { value: 'right', label: 'Foco Membro Inferior Direito' },
        { value: 'left', label: 'Foco Membro Inferior Esquerdo' }
      ]
    },
    full_body: {
      title: 'Enquadramento: Corpo Inteiro (Alvos Mão e Pé)',
      calibTitle: 'Trava Postural: Corpo Inteiro',
      desc: 'Rastreia cabeça, tronco, cintura e membros. Alvos das mãos são altos (verdes) e alvos dos pés são baixos (âmbar) para prevenir quedas.',
      hint: '<strong>Corpo Inteiro:</strong> Alvo <span class="text-emerald-400 font-bold">MÃO</span> nasce alto; alvo <span class="text-amber-400 font-bold">PÉ</span> nasce baixo (abaixo do joelho).',
      focusOptions: [
        { value: 'full_alternating', label: 'Alternado: Mãos (Alto) e Pés (Baixo)' },
        { value: 'full_midline', label: 'Cruzamento de Linha Média (Mãos e Pés)' },
        { value: 'full_upper_only', label: 'Somente Alvos Superiores (Mão - Alto)' },
        { value: 'full_lower_only', label: 'Somente Alvos Inferiores (Pé - Baixo)' }
      ]
    }
  };

  // =========================================================================
  // ESTADO GLOBAL DO THERAPLAY v1.10 (BASE ESTRUTURAL CONSOLIDADA)
  // =========================================================================
  const state = {
    durationSec: 60,
    segmentMode: 'upper_body', // 'upper_body' | 'lower_body' | 'full_body'
    focusMode: 'bilateral',
    qualityMode: 'ultra',
    cameraFacing: 'user',
    targetScale: 0.098,
    projectorMode: false,
    mirror: true,
    audioEnabled: true,
    patientName: '',

    phase: 'idle', // 'idle' | 'calibrating' | 'playing'
    isProcessingFrame: false,
    cancelRequested: false,
    remainingSec: 60,
    timerInterval: null,
    renderFrameId: null,
    aiLoopTimer: null,
    wakeLock: null,

    calibHoldStart: 0,
    calibHoldRequiredMs: 1500,
    calibStatus: { head: false, trunk: false, upper: false, pelvis: false, lower: false, allRequiredOk: false },
    baseline: {
      calibrated: false,
      method: 'Automática',
      shoulderCenterX: 0,
      shoulderCenterY: 0,
      shoulderWidthPx: 0,
      hipCenterX: 0,
      hipCenterY: 0,
      kneeCenterY: 0
    },

    poseInstance: null,
    poseInitialized: false,
    mediaStream: null,
    audioCtx: null,

    score: 0,
    target: null, // { limbType: 'upper' | 'lower', label: 'MÃO' | 'PÉ' | 'JOELHO', x, y, r, pulse }
    targetSpawnTime: 0,
    targetCount: 0,
    particles: [],
    shockwaves: [],
    floatingTexts: [],
    smoothedLandmarks: null,
    lastAiUpdateTime: 0,

    ecoThrottle: false,
    lowFpsStreak: 0,
    drawRect: { x: 0, y: 0, w: 640, h: 480 },

    metrics: {
      reactionTimesAll: [],
      reactionTimesRight: [],
      reactionTimesLeft: [],
      hitsRight: 0,
      hitsLeft: 0,
      hitsUpper: 0,
      hitsLower: 0,
      midlineCrossings: 0,
      zones: { supEsq: 0, supDir: 0, infEsq: 0, infDir: 0 }
    },

    renderFrameCount: 0,
    lastPerfUpdate: performance.now(),
    currentFps: 0
  };

  const videoEl = document.getElementById('cameraVideo');
  const canvasEl = document.getElementById('gameCanvas');
  const ctx = canvasEl.getContext('2d', { alpha: false });
  const controlSidebar = document.getElementById('controlSidebar');
  const idlePlaceholder = document.getElementById('idlePlaceholder');
  const calibrationHud = document.getElementById('calibrationHud');
  const sessionHud = document.getElementById('sessionHud');
  const loadingOverlay = document.getElementById('loadingOverlay');

  // =========================================================================
  // CONTROLES DA INTERFACE
  // =========================================================================
  function applySessionConfigUI(segKey) {
    const cfg = SESSION_CONFIGS[segKey];
    if (!cfg) return;
    document.getElementById('segmentLockHint').innerHTML = cfg.hint;
    document.getElementById('idleTitle').textContent = cfg.title;
    document.getElementById('idleDesc').textContent = cfg.desc;
    document.getElementById('calibSessionTitle').textContent = cfg.calibTitle;

    const selectFocus = document.getElementById('selectFocus');
    selectFocus.innerHTML = cfg.focusOptions
      .map(opt => `<option value="${opt.value}">${opt.label}</option>`)
      .join('');
    state.focusMode = cfg.focusOptions[0].value;
  }

  document.querySelectorAll('.dur-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.dur-btn').forEach(b => {
        b.className = 'dur-btn py-1.5 rounded-lg text-xs font-bold bg-slate-800 border border-slate-700 text-slate-300';
      });
      btn.className = 'dur-btn py-1.5 rounded-lg text-xs font-bold bg-emerald-600 border border-emerald-400 text-white shadow';
      state.durationSec = parseInt(btn.dataset.sec, 10);
    });
  });

  document.querySelectorAll('.seg-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.seg-btn').forEach(b => {
        b.className = 'seg-btn py-1.5 px-1 rounded-lg text-[10px] font-bold bg-slate-800 border border-slate-700 text-slate-300 text-center leading-tight';
      });
      btn.className = 'seg-btn py-1.5 px-1 rounded-lg text-[10px] font-bold bg-emerald-600 border border-emerald-400 text-white shadow text-center leading-tight';
      state.segmentMode = btn.dataset.seg;
      applySessionConfigUI(state.segmentMode);
    });
  });

  document.getElementById('selectCamera').addEventListener('change', (e) => {
    document.getElementById('chkMirror').checked = (e.target.value === 'user');
  });

  document.getElementById('btnStartSession').addEventListener('click', startSessionFlow);
  document.getElementById('btnStartSessionArena').addEventListener('click', startSessionFlow);
  document.getElementById('btnRestartSame').addEventListener('click', () => {
    document.getElementById('reportModal').classList.add('hidden');
    startSessionFlow();
  });
  document.getElementById('btnBackToMenu').addEventListener('click', () => {
    document.getElementById('reportModal').classList.add('hidden');
    controlSidebar.classList.remove('hidden');
    idlePlaceholder.classList.remove('hidden');
  });
  document.getElementById('btnStopSession').addEventListener('click', () => finishSession(true));
  document.getElementById('btnCancelCalibration').addEventListener('click', cancelCalibrationAndReturn);
  document.getElementById('btnForceUnlock').addEventListener('click', () => {
    capturePosturalBaseline('Liberação Manual pelo Terapeuta');
    unlockAndStartGameplay();
  });
  document.getElementById('btnCancelLoading').addEventListener('click', () => {
    state.cancelRequested = true;
    stopCameraStream();
    loadingOverlay.classList.add('hidden');
  });

  // =========================================================================
  // ORIENTAÇÃO HORIZONTAL E WAKE LOCK
  // =========================================================================
  async function lockLandscapeAndScreen() {
    try {
      if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      }
    } catch (e) {}
    try {
      if (screen.orientation && typeof screen.orientation.lock === 'function') {
        await screen.orientation.lock('landscape');
      }
    } catch (e) {}
    try {
      if ('wakeLock' in navigator && !state.wakeLock) {
        state.wakeLock = await navigator.wakeLock.request('screen');
      }
    } catch (e) {}
  }

  function releaseScreenLocks() {
    if (state.wakeLock) {
      state.wakeLock.release().catch(() => {});
      state.wakeLock = null;
    }
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
  }

  // =========================================================================
  // ÁUDIO SINTETIZADO OFFLINE
  // =========================================================================
  function initAudio() {
    if (!state.audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) state.audioCtx = new AC();
    }
    if (state.audioCtx && state.audioCtx.state === 'suspended') {
      state.audioCtx.resume().catch(() => {});
    }
  }

  function playTone(freqs, type, stepSec, durSec) {
    if (!state.audioEnabled || !state.audioCtx) return;
    try {
      freqs.forEach((freq, idx) => {
        const now = state.audioCtx.currentTime + idx * stepSec;
        const osc = state.audioCtx.createOscillator();
        const gain = state.audioCtx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0.22, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + durSec);
        osc.connect(gain);
        gain.connect(state.audioCtx.destination);
        osc.start(now);
        osc.stop(now + durSec + 0.01);
      });
    } catch (e) {}
  }

  // =========================================================================
  // INICIALIZAÇÃO DA CÂMERA E MEDIAPIPE
  // =========================================================================
  function updateLoadingUi(title, stepText, percent) {
    document.getElementById('loadingTitle').textContent = title;
    document.getElementById('loadingStepText').textContent = stepText;
    document.getElementById('loadingProgressBar').style.width = percent + '%';
  }

  function stopCameraStream() {
    if (state.mediaStream) {
      state.mediaStream.getTracks().forEach(t => t.stop());
      state.mediaStream = null;
    }
    videoEl.srcObject = null;
  }

  async function waitForValidVideoFrame(video, timeoutMs = 10000) {
    return new Promise((resolve, reject) => {
      const start = performance.now();
      function check() {
        if (state.cancelRequested) return reject(new Error('Cancelado pelo usuário.'));
        if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) return resolve();
        if (performance.now() - start > timeoutMs) return reject(new Error('Tempo esgotado aguardando imagem da câmera.'));
        setTimeout(check, 70);
      }
      check();
    });
  }

  async function ensureMediaPipeReady() {
    if (typeof Pose === 'undefined') {
      throw new Error('Biblioteca MediaPipe não carregou. Verifique o Wi-Fi e recarregue.');
    }
    if (!state.poseInstance) {
      state.poseInstance = new Pose({
        locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/pose@0.5.1675469404/${file}`
      });
      state.poseInstance.setOptions({
        modelComplexity: 0,
        smoothLandmarks: true,
        enableSegmentation: false,
        minDetectionConfidence: 0.5,
        minTrackingConfidence: 0.5
      });
      state.poseInstance.onResults(onPoseResults);
    }
    if (!state.poseInitialized) {
      if (typeof state.poseInstance.initialize === 'function') await state.poseInstance.initialize();
      state.poseInitialized = true;
    }
    await state.poseInstance.send({ image: videoEl });
  }

  async function startSessionFlow() {
    if (window.innerHeight > window.innerWidth) {
      alert('Gire o aparelho para a posição horizontal antes de iniciar.');
      return;
    }
    state.patientName = document.getElementById('inputPatient').value.trim() || 'Paciente';
    state.focusMode = document.getElementById('selectFocus').value;
    state.cameraFacing = document.getElementById('selectCamera').value;
    state.qualityMode = document.getElementById('selectQuality').value;
    state.targetScale = parseFloat(document.getElementById('selectTargetScale').value);
    state.projectorMode = document.getElementById('chkProjector').checked;
    state.mirror = document.getElementById('chkMirror').checked;
    state.audioEnabled = document.getElementById('chkAudio').checked;
    state.cancelRequested = false;

    const camW = state.qualityMode === 'ultra' ? 320 : 480;
    const camH = state.qualityMode === 'ultra' ? 240 : 360;

    initAudio();
    await lockLandscapeAndScreen();
    loadingOverlay.classList.remove('hidden');
    updateLoadingUi('Iniciando TheraPlay...', `Passo 1/3: Abrindo câmera (${camW}×${camH})...`, 25);

    try {
      stopCameraStream();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: state.cameraFacing },
          width: { ideal: camW, max: 640 },
          height: { ideal: camH, max: 480 },
          frameRate: { ideal: 30, max: 60 }
        },
        audio: false
      });
      if (state.cancelRequested) {
        stream.getTracks().forEach(t => t.stop());
        return;
      }

      state.mediaStream = stream;
      videoEl.srcObject = stream;
      await videoEl.play();

      updateLoadingUi('Estabilizando Vídeo...', 'Passo 2/3: Sincronizando proporção da tela...', 55);
      await waitForValidVideoFrame(videoEl, 10000);

      updateLoadingUi('Carregando IA Motora...', 'Passo 3/3: Preparando trava de referência postural...', 82);
      await ensureMediaPipeReady();
      if (state.cancelRequested) return;

      updateLoadingUi('Sensor Pronto!', 'Iniciando rastreamento postural...', 100);
      setTimeout(() => {
        loadingOverlay.classList.add('hidden');
        beginCalibrationPhase();
      }, 150);
    } catch (err) {
      stopCameraStream();
      loadingOverlay.classList.add('hidden');
      alert('Não foi possível iniciar a câmera:\n\n' + (err.message || err));
    }
  }

  // =========================================================================
  // PROPORÇÃO DE TELA (COVER) E COORDENADAS
  // =========================================================================
  function computeVideoDrawRect() {
    const w = canvasEl.width;
    const h = canvasEl.height;
    const vw = videoEl.videoWidth || 320;
    const vh = videoEl.videoHeight || 240;
    const vAspect = vw / vh;
    const cAspect = w / h;
    if (cAspect > vAspect) {
      const drawH = w / vAspect;
      state.drawRect = { x: 0, y: (h - drawH) / 2, w: w, h: drawH };
    } else {
      const drawW = h * vAspect;
      state.drawRect = { x: (w - drawW) / 2, y: 0, w: drawW, h: h };
    }
  }

  function getProportionalTargetRadius() {
    const minDim = Math.min(canvasEl.width, canvasEl.height);
    const boost = state.projectorMode ? 1.12 : 1.0;
    return Math.max(22, Math.round(minDim * state.targetScale * boost));
  }

  function resizeCanvas() {
    const rect = document.getElementById('arenaContainer').getBoundingClientRect();
    const scale = rect.width > 900 ? (900 / rect.width) : 1;
    canvasEl.width = Math.max(320, Math.floor(rect.width * scale));
    canvasEl.height = Math.max(200, Math.floor(rect.height * scale));
    computeVideoDrawRect();
    if (state.target) state.target.r = getProportionalTargetRadius();
  }
  window.addEventListener('resize', resizeCanvas);

  function toScreenX(normX) {
    const r = state.drawRect;
    return r.x + (state.mirror ? (1 - normX) : normX) * r.w;
  }

  function toScreenY(normY) {
    return state.drawRect.y + normY * state.drawRect.h;
  }

  // =========================================================================
  // FASE 1: TRAVA DE CALIBRAÇÃO POSTURAL POR ENQUADRAMENTO
  // =========================================================================
  function isPointVisible(landmarks, idx, minVis = 0.5) {
    const lm = landmarks[idx];
    if (!lm) return false;
    return (lm.visibility === undefined || lm.visibility >= minVis) &&
      lm.x >= 0.02 && lm.x <= 0.98 && lm.y >= 0.02 && lm.y <= 0.98;
  }

  function evaluatePosturalLock(landmarks) {
    if (!landmarks || landmarks.length === 0) {
      return { head: false, trunk: false, upper: false, pelvis: false, lower: false, allRequiredOk: false };
    }

    const head = isPointVisible(landmarks, 0, 0.52);
    const trunk = isPointVisible(landmarks, 11) && isPointVisible(landmarks, 12) &&
                  isPointVisible(landmarks, 23) && isPointVisible(landmarks, 24);
    const upper = isPointVisible(landmarks, 11) && isPointVisible(landmarks, 12) &&
                  isPointVisible(landmarks, 13) && isPointVisible(landmarks, 14) &&
                  isPointVisible(landmarks, 15) && isPointVisible(landmarks, 16);
    const pelvis = isPointVisible(landmarks, 23) && isPointVisible(landmarks, 24);
    const lower = isPointVisible(landmarks, 25) && isPointVisible(landmarks, 26) &&
                  isPointVisible(landmarks, 27) && isPointVisible(landmarks, 28);

    let allRequiredOk = false;
    if (state.segmentMode === 'upper_body') allRequiredOk = trunk && upper;
    else if (state.segmentMode === 'lower_body') allRequiredOk = pelvis && lower;
    else allRequiredOk = head && trunk && upper && lower;

    return { head, trunk, upper, pelvis, lower, allRequiredOk };
  }

  function renderCalibrationBadges() {
    const container = document.getElementById('calibBadgesRow');
    const items = [];

    if (state.segmentMode === 'upper_body') {
      items.push({ key: 'trunk', label: 'Tronco (Ombros/Quadril)' });
      items.push({ key: 'upper', label: 'Membros Superiores (MMSS)' });
    } else if (state.segmentMode === 'lower_body') {
      items.push({ key: 'pelvis', label: 'Cintura / Ílio (Quadril)' });
      items.push({ key: 'lower', label: 'Joelhos e Pés (MMII)' });
    } else {
      items.push({ key: 'head', label: 'Cabeça' });
      items.push({ key: 'trunk', label: 'Tronco e Cintura' });
      items.push({ key: 'upper', label: 'MMSS' });
      items.push({ key: 'lower', label: 'MMII' });
    }

    container.innerHTML = items.map(it => {
      const ok = state.calibStatus[it.key];
      const cls = ok
        ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
        : 'bg-rose-500/20 border-rose-500/60 text-rose-200';
      return `<span class="px-2 py-0.5 rounded-lg border text-[10px] font-bold flex items-center gap-1 ${cls}"><span>${ok ? '✓' : '✕'}</span><span>${it.label}</span></span>`;
    }).join('');
  }

  function capturePosturalBaseline(methodLabel) {
    const lm = state.smoothedLandmarks;
    const w = canvasEl.width;
    const h = canvasEl.height;

    const hasShoulders = lm && lm[11] && lm[12];
    const hasHips = lm && lm[23] && lm[24];
    const hasKnees = lm && lm[25] && lm[26];

    state.baseline = {
      calibrated: Boolean(hasShoulders || hasHips),
      method: methodLabel,
      shoulderCenterX: hasShoulders ? (toScreenX(lm[11].x) + toScreenX(lm[12].x)) / 2 : w * 0.5,
      shoulderCenterY: hasShoulders ? (toScreenY(lm[11].y) + toScreenY(lm[12].y)) / 2 : h * 0.34,
      shoulderWidthPx: hasShoulders ? Math.round(Math.abs(toScreenX(lm[11].x) - toScreenX(lm[12].x))) : 0,
      hipCenterX: hasHips ? (toScreenX(lm[23].x) + toScreenX(lm[24].x)) / 2 : w * 0.5,
      hipCenterY: hasHips ? (toScreenY(lm[23].y) + toScreenY(lm[24].y)) / 2 : h * 0.54,
      kneeCenterY: hasKnees ? (toScreenY(lm[25].y) + toScreenY(lm[26].y)) / 2 : h * 0.72
    };
  }

  function beginCalibrationPhase() {
    state.phase = 'calibrating';
    state.isProcessingFrame = false;
    state.smoothedLandmarks = null;
    state.calibHoldStart = 0;
    state.calibStatus = { head: false, trunk: false, upper: false, pelvis: false, lower: false, allRequiredOk: false };
    state.baseline.calibrated = false;

    controlSidebar.classList.add('hidden');
    idlePlaceholder.classList.add('hidden');
    sessionHud.classList.add('hidden');
    calibrationHud.classList.remove('hidden');
    renderCalibrationBadges();
    document.getElementById('calibProgressBar').style.width = '0%';

    requestAnimationFrame(() => {
      resizeCanvas();
      if (state.renderFrameId) cancelAnimationFrame(state.renderFrameId);
      if (state.aiLoopTimer) clearTimeout(state.aiLoopTimer);
      renderLoop();
      aiLoop();
    });
  }

  function cancelCalibrationAndReturn() {
    state.phase = 'idle';
    if (state.renderFrameId) cancelAnimationFrame(state.renderFrameId);
    if (state.aiLoopTimer) clearTimeout(state.aiLoopTimer);
    stopCameraStream();
    releaseScreenLocks();
    calibrationHud.classList.add('hidden');
    controlSidebar.classList.remove('hidden');
    idlePlaceholder.classList.remove('hidden');
  }

  // =========================================================================
  // FASE 2: JOGO UNIFICADO COM ALVOS ESPECÍFICOS POR SEGMENTO
  // =========================================================================
  function unlockAndStartGameplay() {
    playTone([440, 659.25], 'sine', 0.09, 0.18);
    calibrationHud.classList.add('hidden');

    state.score = 0;
    state.targetCount = 0;
    state.particles = [];
    state.shockwaves = [];
    state.floatingTexts = [];
    state.ecoThrottle = false;
    state.lowFpsStreak = 0;
    document.getElementById('hudEcoBadge').classList.add('hidden');
    state.metrics = {
      reactionTimesAll: [],
      reactionTimesRight: [],
      reactionTimesLeft: [],
      hitsRight: 0,
      hitsLeft: 0,
      hitsUpper: 0,
      hitsLower: 0,
      midlineCrossings: 0,
      zones: { supEsq: 0, supDir: 0, infEsq: 0, infDir: 0 }
    };

    const timerEl = document.getElementById('hudTimer');
    const scoreEl = document.getElementById('hudScore');
    timerEl.className = state.projectorMode
      ? 'text-2xl sm:text-3xl font-black tabular-nums text-yellow-300'
      : 'text-lg sm:text-2xl font-black tabular-nums text-white';
    scoreEl.className = state.projectorMode
      ? 'text-2xl sm:text-3xl font-black tabular-nums text-lime-300'
      : 'text-lg sm:text-2xl font-black tabular-nums text-emerald-300';

    state.remainingSec = state.durationSec;
    state.phase = 'playing';
    state.renderFrameCount = 0;
    state.lastPerfUpdate = performance.now();

    sessionHud.classList.remove('hidden');
    resizeCanvas();
    spawnTarget();
    updateHud();

    if (state.timerInterval) clearInterval(state.timerInterval);
    state.timerInterval = setInterval(() => {
      if (state.phase !== 'playing') return;
      state.remainingSec -= 1;
      updateHud();
      if (state.remainingSec <= 0) finishSession(false);
    }, 1000);
  }

  function formatTime(sec) {
    const m = Math.floor(Math.max(0, sec) / 60);
    const s = Math.max(0, sec) % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function updateHud() {
    document.getElementById('hudTimer').textContent = formatTime(state.remainingSec);
    document.getElementById('hudScore').textContent = state.score;
    document.getElementById('hudFps').textContent = state.currentFps;
  }

  async function aiLoop() {
    if (state.phase === 'idle') return;
    if (!state.isProcessingFrame && videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
      state.isProcessingFrame = true;
      try {
        await state.poseInstance.send({ image: videoEl });
      } catch (e) {} finally {
        state.isProcessingFrame = false;
      }
    }
    state.aiLoopTimer = setTimeout(aiLoop, state.ecoThrottle ? 32 : 6);
  }

  function onPoseResults(results) {
    if (state.phase === 'idle') return;
    const raw = results.poseLandmarks;
    if (!raw || raw.length === 0) {
      state.smoothedLandmarks = null;
      return;
    }
    if (!state.smoothedLandmarks) {
      state.smoothedLandmarks = raw.map(lm => ({ ...lm }));
    } else {
      for (let i = 0; i < raw.length; i++) {
        const prev = state.smoothedLandmarks[i];
        const curr = raw[i];
        prev.x += (curr.x - prev.x) * 0.62;
        prev.y += (curr.y - prev.y) * 0.62;
        prev.visibility = curr.visibility;
      }
    }
    state.lastAiUpdateTime = performance.now();
  }

  // =========================================================================
  // GERADOR DE ALVOS COM ALTURA E SEGMENTO SEGUROS
  // =========================================================================
  function spawnTarget() {
    const w = canvasEl.width;
    const h = canvasEl.height;
    const radius = getProportionalTargetRadius();
    const marginX = Math.max(48, radius + 18);
    const marginTop = Math.max(62, radius + 22);
    const marginBottom = Math.max(32, radius + 14);

    state.targetCount += 1;

    // Define qual segmento deve atingir este alvo ('upper' = MMSS | 'lower' = MMII)
    let limbType = 'upper';
    let label = 'MÃO';
    let allowKnee = false;

    if (state.segmentMode === 'upper_body') {
      limbType = 'upper';
      label = 'MÃO';
    } else if (state.segmentMode === 'lower_body') {
      limbType = 'lower';
      label = state.focusMode === 'knee_lift' ? 'JOELHO' : 'PÉ';
      allowKnee = (state.focusMode === 'knee_lift');
    } else {
      // Corpo Inteiro: diferencia estritamente alvos altos (MÃO) e alvos baixos (PÉ)
      if (state.focusMode === 'full_upper_only') {
        limbType = 'upper';
        label = 'MÃO';
      } else if (state.focusMode === 'full_lower_only') {
        limbType = 'lower';
        label = 'PÉ';
      } else {
        // Alterna entre MÃO (alto) e PÉ (baixo)
        limbType = (state.targetCount % 2 === 1) ? 'upper' : 'lower';
        label = limbType === 'upper' ? 'MÃO' : 'PÉ';
      }
    }

    const refMidX = state.baseline.calibrated ? state.baseline.shoulderCenterX : (w * 0.5);
    const refShoulderY = state.baseline.calibrated ? state.baseline.shoulderCenterY : (h * 0.36);
    const refHipY = state.baseline.calibrated ? state.baseline.hipCenterY : (h * 0.54);
    const refKneeY = state.baseline.calibrated ? state.baseline.kneeCenterY : (h * 0.72);

    let minX = marginX;
    let maxX = w - marginX;
    let minY = marginTop;
    let maxY = h - marginBottom;

    if (limbType === 'upper') {
      // ALVO SUPERIOR (MÃO): Nasce exclusivamente da cintura/quadril para cima
      minY = marginTop;
      maxY = state.baseline.calibrated
        ? Math.max(marginTop + 36, Math.min(h * 0.56, refHipY - radius - 8))
        : (h * 0.52);

      if (state.focusMode === 'upper') {
        maxY = Math.max(marginTop + 26, Math.min(h * 0.46, refShoulderY - 8));
      } else if (state.focusMode === 'right') {
        minX = Math.max(marginX, refMidX + 20);
      } else if (state.focusMode === 'left') {
        maxX = Math.min(w - marginX, refMidX - 20);
      } else if (state.focusMode === 'midline' || state.focusMode === 'full_midline') {
        if (state.targetCount % 2 === 1) maxX = Math.min(w - marginX, refMidX - 24);
        else minX = Math.max(marginX, refMidX + 24);
      }
      document.getElementById('hudPrompt').textContent = 'Alvo Verde: Toque com a MÃO';
    } else {
      // ALVO INFERIOR (PÉ): Nasce baixo (abaixo da linha do joelho) para prevenir quedas
      if (state.segmentMode === 'lower_body' && state.focusMode === 'knee_lift') {
        // Na sessão exclusiva de MMII com foco em joelho, posiciona na linha do joelho
        minY = Math.max(marginTop, refHipY + 12);
        maxY = Math.max(minY + 24, refKneeY);
        document.getElementById('hudPrompt').textContent = 'Alvo Âmbar: Eleve o JOELHO';
      } else {
        // Segurança anti-queda: sempre no terço inferior (abaixo do joelho até o solo)
        const safeLowStart = state.baseline.calibrated
          ? Math.max(h * 0.66, refKneeY + 10)
          : (h * 0.70);
        minY = Math.min(h - marginBottom - 26, safeLowStart);
        maxY = h - marginBottom;
        document.getElementById('hudPrompt').textContent = 'Alvo Âmbar (Baixo): Toque com o PÉ';
      }

      if (state.focusMode === 'right') {
        minX = Math.max(marginX, refMidX + 18);
      } else if (state.focusMode === 'left') {
        maxX = Math.min(w - marginX, refMidX - 18);
      } else if (state.focusMode === 'full_midline') {
        if (state.targetCount % 2 === 1) maxX = Math.min(w - marginX, refMidX - 24);
        else minX = Math.max(marginX, refMidX + 24);
      }
    }

    if (maxX <= minX) { minX = marginX; maxX = w - marginX; }
    if (maxY <= minY) { maxY = h - marginBottom; minY = Math.max(marginTop, maxY - 35); }

    let x = minX + Math.random() * (maxX - minX);
    let y = minY + Math.random() * (maxY - minY);
    if (state.target && Math.hypot(x - state.target.x, y - state.target.y) < radius * 2.1) {
      x = w - x;
    }

    state.target = { limbType, label, allowKnee, x, y, r: radius, pulse: 0 };
    state.targetSpawnTime = performance.now();
  }

  // =========================================================================
  // EFETORES ATIVOS E VALIDAÇÃO DE CONTATO POR SEGMENTO
  // =========================================================================
  function getActiveEffectors(landmarks) {
    const effectors = [];
    const add = (idx, side, limbGroup, isKnee = false) => {
      const lm = landmarks[idx];
      if (lm && (lm.visibility === undefined || lm.visibility > 0.45)) {
        effectors.push({ x: toScreenX(lm.x), y: toScreenY(lm.y), side, limbGroup, isKnee });
      }
    };

    if (state.segmentMode === 'upper_body' || state.segmentMode === 'full_body') {
      add(16, 'right', 'upper');
      add(20, 'right', 'upper');
      add(15, 'left', 'upper');
      add(19, 'left', 'upper');
    }
    if (state.segmentMode === 'lower_body' || state.segmentMode === 'full_body') {
      add(28, 'right', 'lower');
      add(32, 'right', 'lower');
      add(27, 'left', 'lower');
      add(31, 'left', 'lower');
      if (state.segmentMode === 'lower_body') {
        add(26, 'right', 'lower', true);
        add(25, 'left', 'lower', true);
      }
    }
    return effectors;
  }

  function getBodyAxisX(landmarks) {
    const lSh = landmarks[11], rSh = landmarks[12];
    if (lSh && rSh && lSh.visibility > 0.4 && rSh.visibility > 0.4) {
      return (toScreenX(lSh.x) + toScreenX(rSh.x)) / 2;
    }
    const lHip = landmarks[23], rHip = landmarks[24];
    if (lHip && rHip && lHip.visibility > 0.4 && rHip.visibility > 0.4) {
      return (toScreenX(lHip.x) + toScreenX(rHip.x)) / 2;
    }
    return state.baseline.calibrated ? state.baseline.hipCenterX : (canvasEl.width / 2);
  }

  function registerHit(effector, midlineX) {
    const t = state.target;
    if (!t) return;

    const reactionMs = Math.min(10000, Math.max(120, Math.round(performance.now() - state.targetSpawnTime)));
    state.score += 1;
    state.metrics.reactionTimesAll.push(reactionMs);

    if (t.limbType === 'upper') state.metrics.hitsUpper += 1;
    else state.metrics.hitsLower += 1;

    if (effector.side === 'right') {
      state.metrics.hitsRight += 1;
      state.metrics.reactionTimesRight.push(reactionMs);
    } else {
      state.metrics.hitsLeft += 1;
      state.metrics.reactionTimesLeft.push(reactionMs);
    }

    const targetOnScreenRight = t.x > midlineX;
    const crossed = state.mirror
      ? ((effector.side === 'right' && !targetOnScreenRight) || (effector.side === 'left' && targetOnScreenRight))
      : ((effector.side === 'right' && targetOnScreenRight) || (effector.side === 'left' && !targetOnScreenRight));
    if (crossed) state.metrics.midlineCrossings += 1;

    const isTop = t.y < canvasEl.height / 2;
    const isLeft = t.x < canvasEl.width / 2;
    if (isTop && isLeft) state.metrics.zones.supEsq += 1;
    else if (isTop && !isLeft) state.metrics.zones.supDir += 1;
    else if (!isTop && isLeft) state.metrics.zones.infEsq += 1;
    else state.metrics.zones.infDir += 1;

    const burstColor = t.limbType === 'upper' ? '#4ade80' : '#fbbf24';
    playTone(t.limbType === 'upper' ? [620, 880] : [480, 720], 'sine', 0.05, 0.12);

    state.shockwaves.push({ x: t.x, y: t.y, r: t.r, alpha: 0.95, color: burstColor });
    if (!state.ecoThrottle) {
      for (let i = 0; i < 10; i++) {
        const angle = (Math.PI * 2 * i) / 10;
        const speed = 2.2 + Math.random() * 3.8;
        state.particles.push({
          x: t.x,
          y: t.y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          alpha: 1,
          color: burstColor
        });
      }
    }
    state.floatingTexts.push({
      x: t.x,
      y: t.y - 10,
      text: crossed ? `+1 Cruzamento (${reactionMs}ms)` : `+1 ${t.label} (${reactionMs}ms)`,
      alpha: 1,
      color: burstColor
    });

    updateHud();
    spawnTarget();
  }

  // =========================================================================
  // DESENHO DO ESQUELETO POR ENQUADRAMENTO
  // =========================================================================
  function drawSkeletonAndPoints(landmarks, isCalibration) {
    let conns = [];
    if (state.segmentMode === 'upper_body') {
      conns = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24]];
    } else if (state.segmentMode === 'lower_body') {
      conns = [[23, 24], [23, 25], [25, 27], [27, 31], [24, 26], [26, 28], [28, 32]];
    } else {
      conns = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28]];
    }

    ctx.strokeStyle = isCalibration
      ? (state.calibStatus.allRequiredOk ? 'rgba(74, 222, 128, 0.9)' : 'rgba(251, 191, 36, 0.75)')
      : (state.projectorMode ? 'rgba(163, 230, 53, 0.85)' : 'rgba(134, 239, 172, 0.55)');
    ctx.lineWidth = (isCalibration || state.projectorMode) ? 4 : 2.5;

    conns.forEach(([a, b]) => {
      const lmA = landmarks[a], lmB = landmarks[b];
      if (lmA && lmB && lmA.visibility > 0.42 && lmB.visibility > 0.42) {
        ctx.beginPath();
        ctx.moveTo(toScreenX(lmA.x), toScreenY(lmA.y));
        ctx.lineTo(toScreenX(lmB.x), toScreenY(lmB.y));
        ctx.stroke();
      }
    });

    if (isCalibration) {
      let pts = [];
      if (state.segmentMode === 'upper_body') pts = [11, 12, 13, 14, 15, 16, 23, 24];
      else if (state.segmentMode === 'lower_body') pts = [23, 24, 25, 26, 27, 28];
      else pts = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];

      pts.forEach(idx => {
        const lm = landmarks[idx];
        if (lm && lm.visibility > 0.35) {
          ctx.beginPath();
          ctx.arc(toScreenX(lm.x), toScreenY(lm.y), 9, 0, Math.PI * 2);
          ctx.fillStyle = isPointVisible(landmarks, idx) ? '#22c55e' : '#f43f5e';
          ctx.fill();
          ctx.lineWidth = 2.5;
          ctx.strokeStyle = '#ffffff';
          ctx.stroke();
        }
      });

      if (state.segmentMode === 'lower_body' && state.calibStatus.pelvis) {
        ctx.save();
        ctx.setLineDash([6, 6]);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(toScreenX(landmarks[23].x), toScreenY(landmarks[23].y));
        ctx.lineTo(toScreenX(landmarks[24].x), toScreenY(landmarks[24].y));
        ctx.stroke();
        ctx.restore();
      } else if (state.calibStatus.trunk) {
        ctx.save();
        ctx.setLineDash([6, 6]);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(toScreenX(landmarks[11].x), toScreenY(landmarks[11].y));
        ctx.lineTo(toScreenX(landmarks[12].x), toScreenY(landmarks[12].y));
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  // =========================================================================
  // LOOP DE RENDERIZAÇÃO 60 FPS
  // =========================================================================
  function renderLoop() {
    if (state.phase === 'idle') return;
    const now = performance.now();
    state.renderFrameCount += 1;

    if (now - state.lastPerfUpdate >= 1000) {
      state.currentFps = state.renderFrameCount;
      state.renderFrameCount = 0;
      state.lastPerfUpdate = now;
      if (state.phase === 'playing') {
        document.getElementById('hudFps').textContent = state.currentFps;
        if (state.currentFps < 28) {
          state.lowFpsStreak += 1;
          if (state.lowFpsStreak >= 2 && !state.ecoThrottle) {
            state.ecoThrottle = true;
            document.getElementById('hudEcoBadge').classList.remove('hidden');
          }
        } else {
          state.lowFpsStreak = 0;
        }
      }
    }

    const w = canvasEl.width, h = canvasEl.height, dr = state.drawRect;
    if (videoEl.readyState >= 2) {
      ctx.save();
      if (state.mirror) {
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

    ctx.fillStyle = state.projectorMode ? 'rgba(2, 20, 10, 0.52)' : 'rgba(5, 46, 22, 0.24)';
    ctx.fillRect(0, 0, w, h);

    const landmarks = state.smoothedLandmarks;
    const personDetected = !!(landmarks && landmarks.length > 0 && (now - state.lastAiUpdateTime < 1500));

    // FASE 1: CALIBRAÇÃO POSTURAL
    if (state.phase === 'calibrating') {
      const prev = { ...state.calibStatus };
      state.calibStatus = personDetected
        ? evaluatePosturalLock(landmarks)
        : { head: false, trunk: false, upper: false, pelvis: false, lower: false, allRequiredOk: false };

      if (
        prev.head !== state.calibStatus.head ||
        prev.trunk !== state.calibStatus.trunk ||
        prev.upper !== state.calibStatus.upper ||
        prev.pelvis !== state.calibStatus.pelvis ||
        prev.lower !== state.calibStatus.lower
      ) {
        renderCalibrationBadges();
      }

      ctx.save();
      ctx.setLineDash([12, 8]);
      ctx.strokeStyle = state.calibStatus.allRequiredOk ? '#4ade80' : 'rgba(250, 204, 21, 0.75)';
      ctx.lineWidth = 3.5;
      ctx.strokeRect(w * 0.14, h * 0.14, w * 0.72, h * 0.72);
      ctx.restore();

      if (personDetected) drawSkeletonAndPoints(landmarks, true);

      const statusTextEl = document.getElementById('calibStatusText');
      const progressEl = document.getElementById('calibProgressBar');

      if (state.calibStatus.allRequiredOk) {
        if (state.calibHoldStart === 0) state.calibHoldStart = now;
        const heldMs = now - state.calibHoldStart;
        const pct = Math.min(100, Math.round((heldMs / state.calibHoldRequiredMs) * 100));
        progressEl.style.width = pct + '%';
        statusTextEl.textContent = `Referência postural alinhada! Mantendo trava (${pct}%)...`;
        statusTextEl.className = 'text-[10px] sm:text-xs font-extrabold text-emerald-300 mt-1';

        if (heldMs >= state.calibHoldRequiredMs) {
          capturePosturalBaseline('Automática (100% Segmentos Validados)');
          unlockAndStartGameplay();
          state.renderFrameId = requestAnimationFrame(renderLoop);
          return;
        }
      } else {
        state.calibHoldStart = 0;
        progressEl.style.width = '0%';
        statusTextEl.textContent = personDetected
          ? 'Ajuste a distância até todos os segmentos acima ficarem verdes.'
          : 'Nenhum paciente detectado. Posicione-se à frente da câmera.';
        statusTextEl.className = 'text-[10px] sm:text-xs font-semibold text-amber-200 mt-1';
      }

      state.renderFrameId = requestAnimationFrame(renderLoop);
      return;
    }

    // FASE 2: JOGO UNIFICADO DE ALVOS
    if (personDetected) {
      const axisX = getBodyAxisX(landmarks);

      if (state.focusMode === 'midline' || state.focusMode === 'full_midline') {
        ctx.save();
        ctx.setLineDash([10, 8]);
        ctx.strokeStyle = state.projectorMode ? 'rgba(250, 204, 21, 0.8)' : 'rgba(250, 204, 21, 0.45)';
        ctx.lineWidth = state.projectorMode ? 3.5 : 2;
        ctx.beginPath();
        ctx.moveTo(axisX, 50);
        ctx.lineTo(axisX, h - 16);
        ctx.stroke();
        ctx.restore();
      }

      if (state.segmentMode === 'upper_body' && state.focusMode === 'upper' && state.baseline.calibrated) {
        ctx.save();
        ctx.setLineDash([6, 6]);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(40, state.baseline.shoulderCenterY);
        ctx.lineTo(w - 40, state.baseline.shoulderCenterY);
        ctx.stroke();
        ctx.restore();
      }

      drawSkeletonAndPoints(landmarks, false);

      const effectors = getActiveEffectors(landmarks);
      const markerR = state.projectorMode ? 16 : 12;
      const hitPad = state.projectorMode ? 18 : 14;
      let hitTriggered = false;

      effectors.forEach(eff => {
        // Cor do marcador acompanha a cor do alvo correspondente (Verde = Mão, Âmbar = Pé)
        ctx.beginPath();
        ctx.arc(eff.x, eff.y, markerR, 0, Math.PI * 2);
        ctx.fillStyle = eff.limbGroup === 'upper' ? '#22c55e' : '#f59e0b';
        ctx.fill();
        ctx.lineWidth = state.projectorMode ? 3.5 : 2.5;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();

        // Só valida contato se o segmento corresponder ao tipo de alvo (MÃO com MÃO, PÉ com PÉ)
        if (!hitTriggered && state.target && eff.limbGroup === state.target.limbType) {
          if (eff.isKnee && !state.target.allowKnee) return;
          if (Math.hypot(eff.x - state.target.x, eff.y - state.target.y) <= state.target.r + hitPad) {
            hitTriggered = true;
            registerHit(eff, axisX);
          }
        }
      });
    } else {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
      ctx.fillRect(w / 2 - 175, h - 62, 350, 36);
      ctx.fillStyle = '#fde047';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Retorne ao campo de visão da câmera', w / 2, h - 40);
    }

    // Desenho do Alvo Diferenciado (Verde = MÃO | Âmbar = PÉ)
    const t = state.target;
    if (t) {
      const isUpper = t.limbType === 'upper';
      t.pulse = (t.pulse + 0.09) % (Math.PI * 2);
      const outerR = t.r + Math.sin(t.pulse) * 5;

      // Halo externo
      ctx.beginPath();
      ctx.arc(t.x, t.y, outerR + (state.projectorMode ? 10 : 7), 0, Math.PI * 2);
      ctx.fillStyle = isUpper
        ? (state.projectorMode ? 'rgba(163, 230, 53, 0.38)' : 'rgba(34, 197, 94, 0.28)')
        : (state.projectorMode ? 'rgba(251, 191, 36, 0.42)' : 'rgba(245, 158, 11, 0.30)');
      ctx.fill();

      // Círculo principal
      ctx.beginPath();
      ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
      ctx.fillStyle = isUpper
        ? (state.projectorMode ? '#22c55e' : '#16a34a')
        : (state.projectorMode ? '#f59e0b' : '#d97706');
      ctx.fill();
      ctx.lineWidth = state.projectorMode ? 5 : 3.5;
      ctx.strokeStyle = isUpper ? '#dcfce7' : '#fef08a';
      ctx.stroke();

      // Identificação clara no centro do alvo (MÃO vs PÉ)
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 ${Math.max(11, Math.round(t.r * 0.42))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(t.label, t.x, t.y);
      ctx.textBaseline = 'alphabetic';
    }

    // Ondas de Impacto
    state.shockwaves = state.shockwaves.filter(sw => sw.alpha > 0.05);
    state.shockwaves.forEach(sw => {
      sw.r += 4.5;
      sw.alpha *= 0.88;
      ctx.save();
      ctx.globalAlpha = sw.alpha;
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = state.projectorMode ? 5 : 3;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    });

    // Partículas
    state.particles = state.particles.filter(p => p.alpha > 0.05);
    state.particles.forEach(p => {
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

    // Textos flutuantes
    state.floatingTexts = state.floatingTexts.filter(ft => ft.alpha > 0.05);
    state.floatingTexts.forEach(ft => {
      ft.y -= 1.1;
      ft.alpha *= 0.95;
      ctx.globalAlpha = ft.alpha;
      ctx.font = state.projectorMode ? 'bold 18px system-ui, sans-serif' : 'bold 14px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    });
    ctx.globalAlpha = 1;

    state.renderFrameId = requestAnimationFrame(renderLoop);
  }

  // =========================================================================
  // RELATÓRIO BIOMECÂNICO E HISTÓRICO OFFLINE
  // =========================================================================
  function avg(arr) {
    return (!arr || arr.length === 0) ? 0 : Math.round(arr.reduce((a, b) => a + b, 0) / arr.length);
  }

  function finishSession(stoppedEarly) {
    state.phase = 'idle';
    if (state.timerInterval) clearInterval(state.timerInterval);
    if (state.renderFrameId) cancelAnimationFrame(state.renderFrameId);
    if (state.aiLoopTimer) clearTimeout(state.aiLoopTimer);
    stopCameraStream();
    releaseScreenLocks();

    sessionHud.classList.add('hidden');
    calibrationHud.classList.add('hidden');
    if (!stoppedEarly) playTone([523.25, 659.25, 783.99, 1046.5], 'triangle', 0.1, 0.24);

    const elapsedSec = Math.max(1, state.durationSec - state.remainingSec);
    const avgAll = avg(state.metrics.reactionTimesAll);
    const avgRight = avg(state.metrics.reactionTimesRight);
    const avgLeft = avg(state.metrics.reactionTimesLeft);
    const totalSideHits = state.metrics.hitsRight + state.metrics.hitsLeft;
    const symmetryPct = totalSideHits > 0
      ? Math.round((Math.min(state.metrics.hitsRight, state.metrics.hitsLeft) / Math.max(state.metrics.hitsRight, state.metrics.hitsLeft)) * 100)
      : 100;

    const segLabel = {
      upper_body: 'Cintura pra Cima (Sentado — Tronco e MMSS)',
      lower_body: 'Cintura pra Baixo (Do Ílio pra Baixo — MMII)',
      full_body: 'Corpo Inteiro (Alvos Superiores Mão + Inferiores Pé)'
    }[state.segmentMode];

    const z = state.metrics.zones;
    const dateStr = new Date().toLocaleString('pt-BR');
    const calibSummary = state.baseline.calibrated
      ? `${state.baseline.method} (Largura biacromial: ${state.baseline.shoulderWidthPx}px)`
      : state.baseline.method;

    let segmentBreakdown = `- Cruzamentos de Linha Média Executados: ${state.metrics.midlineCrossings}`;
    if (state.segmentMode === 'full_body') {
      segmentBreakdown += `\n- Acertos por Segmento: MMSS / Mãos (${state.metrics.hitsUpper}) | MMII / Pés (${state.metrics.hitsLower})`;
      document.getElementById('statExtraLabel').textContent = 'Mãos / Pés';
      document.getElementById('statMidline').textContent = `${state.metrics.hitsUpper} / ${state.metrics.hitsLower}`;
    } else {
      document.getElementById('statExtraLabel').textContent = 'Linha Média';
      document.getElementById('statMidline').textContent = state.metrics.midlineCrossings;
    }

    const reportText = `RELATÓRIO DE INTERVENÇÃO FISIOTERAPÊUTICA INTERATIVA (THERAPLAY)\nData/Hora: ${dateStr}\nPaciente: ${state.patientName}\nEnquadramento: ${segLabel}\nCalibração Postural Pré-Sessão: ${calibSummary}\nTempo Efetivo de Atividade: ${elapsedSec}s (Configurado: ${state.durationSec}s)\n\nINDICADORES BIOMECÂNICOS E VISOMOTORES:\n- Alcances/Acertos Totais: ${state.score} (${(state.score / (elapsedSec / 60)).toFixed(1)} alcances/min)\n- Tempo Médio de Reação Global: ${avgAll ? avgAll + ' ms' : 'N/A'}\n- Desempenho Lado Direito: ${state.metrics.hitsRight} acertos (Reação média: ${avgRight ? avgRight + ' ms' : 'N/A'})\n- Desempenho Lado Esquerdo: ${state.metrics.hitsLeft} acertos (Reação média: ${avgLeft ? avgLeft + ' ms' : 'N/A'})\n- Índice de Simetria Bilateral: ${totalSideHits ? symmetryPct + '%' : 'N/A'}\n${segmentBreakdown}\n- Distribuição Espacial: Sup. Esq (${z.supEsq}) | Sup. Dir (${z.supDir}) | Inf. Esq (${z.infEsq}) | Inf. Dir (${z.infDir})`;

    document.getElementById('statHits').textContent = state.score;
    document.getElementById('statAvgReaction').textContent = avgAll ? `${avgAll} ms` : '--';
    document.getElementById('statSymmetry').textContent = totalSideHits ? `${symmetryPct}%` : '--';
    document.getElementById('reportTextArea').value = reportText;

    try {
      const list = JSON.parse(localStorage.getItem('theraplay_sessions_v1') || '[]');
      list.unshift({
        date: dateStr,
        patient: state.patientName,
        score: state.score,
        avgMs: avgAll,
        symmetry: symmetryPct,
        crossings: state.metrics.midlineCrossings,
        report: reportText
      });
      localStorage.setItem('theraplay_sessions_v1', JSON.stringify(list.slice(0, 50)));
    } catch (e) {}

    document.getElementById('reportModal').classList.remove('hidden');
  }

  document.getElementById('btnCopyReport').addEventListener('click', () => {
    const ta = document.getElementById('reportTextArea');
    ta.select();
    navigator.clipboard.writeText(ta.value).then(() => {
      const btn = document.getElementById('btnCopyReport');
      btn.textContent = 'Copiado!';
      setTimeout(() => { btn.textContent = 'Copiar Texto'; }, 2000);
    });
  });

  document.getElementById('btnOpenHistory').addEventListener('click', () => {
    const container = document.getElementById('historyList');
    const list = JSON.parse(localStorage.getItem('theraplay_sessions_v1') || '[]');
    if (list.length === 0) {
      container.innerHTML = '<p class="text-slate-400 text-center py-8">Nenhuma sessão registrada neste aparelho ainda.</p>';
    } else {
      container.innerHTML = list.map((item, idx) => `
        <div class="p-2.5 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-between gap-2">
          <div>
            <div class="font-bold text-white">${item.patient} <span class="text-slate-400 font-normal">• ${item.date}</span></div>
            <div class="text-emerald-400 mt-0.5">Acertos: ${item.score} • Reação: ${item.avgMs || '--'}ms • Simetria: ${item.symmetry}%</div>
          </div>
          <button type="button" data-idx="${idx}" class="copy-hist-btn px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white font-bold shrink-0">Copiar</button>
        </div>
      `).join('');
      container.querySelectorAll('.copy-hist-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          navigator.clipboard.writeText(list[parseInt(btn.dataset.idx, 10)].report);
          btn.textContent = 'Copiado!';
          setTimeout(() => { btn.textContent = 'Copiar'; }, 1500);
        });
      });
    }
    document.getElementById('historyModal').classList.remove('hidden');
  });

  document.getElementById('btnCloseHistory').addEventListener('click', () => document.getElementById('historyModal').classList.add('hidden'));
  document.getElementById('btnClearHistory').addEventListener('click', () => {
    localStorage.removeItem('theraplay_sessions_v1');
    document.getElementById('historyList').innerHTML = '<p class="text-slate-400 text-center py-8">Histórico limpo.</p>';
  });

  // Inicializa UI padrão e ativa selo de integridade
  applySessionConfigUI('upper_body');

  const statusBadge = document.getElementById('scriptStatusBadge');
  if (statusBadge) {
    statusBadge.textContent = 'Ativo';
    statusBadge.className = 'text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-950/80 text-emerald-300 border border-emerald-400/40';
  }
})();
