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
  // ESTADO GLOBAL DO THERAPLAY v1.8
  // =========================================================================
  const state = {
    durationSec: 60,
    segmentMode: 'hands', // 'hands' | 'feet' | 'both'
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
    calibStatus: { head: false, trunk: false, upper: false, lower: false, allRequiredOk: false },
    baseline: { calibrated: false, method: 'Automática', shoulderCenterX: 0, shoulderCenterY: 0, shoulderWidthPx: 0 },

    poseInstance: null,
    poseInitialized: false,
    mediaStream: null,
    audioCtx: null,

    score: 0,
    target: null,
    targetSpawnTime: 0,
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

  const SEGMENT_HINTS = {
    hands: 'Trava exige: <strong>Tronco (ombros/quadril) + Membros Superiores</strong>.',
    feet: 'Trava exige: <strong>Tronco (ombros/quadril) + Membros Inferiores</strong>.',
    both: 'Trava exige: <strong>Cabeça + Tronco + Membros Superiores e Inferiores</strong>.'
  };

  // =========================================================================
  // CONTROLES DA INTERFACE
  // =========================================================================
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
      document.getElementById('segmentLockHint').innerHTML = SEGMENT_HINTS[state.segmentMode];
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
    capturePosturalBaseline('Liberação Manual (Sentado)');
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
  // FASE 1: TRAVA DE CALIBRAÇÃO POSTURAL
  // =========================================================================
  function isPointVisible(landmarks, idx, minVis = 0.52) {
    const lm = landmarks[idx];
    if (!lm) return false;
    return (lm.visibility === undefined || lm.visibility >= minVis) &&
      lm.x >= 0.02 && lm.x <= 0.98 && lm.y >= 0.02 && lm.y <= 0.98;
  }

  function evaluatePosturalLock(landmarks) {
    if (!landmarks || landmarks.length === 0) {
      return { head: false, trunk: false, upper: false, lower: false, allRequiredOk: false };
    }
    const head = isPointVisible(landmarks, 0, 0.55);
    const trunk = isPointVisible(landmarks, 11) && isPointVisible(landmarks, 12) &&
                  isPointVisible(landmarks, 23) && isPointVisible(landmarks, 24);
    const upper = isPointVisible(landmarks, 11) && isPointVisible(landmarks, 12) &&
                  isPointVisible(landmarks, 13) && isPointVisible(landmarks, 14) &&
                  isPointVisible(landmarks, 15) && isPointVisible(landmarks, 16);
    const lower = isPointVisible(landmarks, 23) && isPointVisible(landmarks, 24) &&
                  isPointVisible(landmarks, 25) && isPointVisible(landmarks, 26) &&
                  isPointVisible(landmarks, 27) && isPointVisible(landmarks, 28);

    let allRequiredOk = false;
    if (state.segmentMode === 'hands') allRequiredOk = trunk && upper;
    else if (state.segmentMode === 'feet') allRequiredOk = trunk && lower;
    else allRequiredOk = head && trunk && upper && lower;

    return { head, trunk, upper, lower, allRequiredOk };
  }

  function renderCalibrationBadges() {
    const container = document.getElementById('calibBadgesRow');
    const items = [];
    if (state.segmentMode === 'both') items.push({ key: 'head', label: 'Cabeça' });
    items.push({ key: 'trunk', label: 'Tronco (Ombros/Quadril)' });
    if (state.segmentMode === 'hands' || state.segmentMode === 'both') items.push({ key: 'upper', label: 'Membros Superiores' });
    if (state.segmentMode === 'feet' || state.segmentMode === 'both') items.push({ key: 'lower', label: 'Membros Inferiores' });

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
    if (lm && lm[11] && lm[12]) {
      const lShX = toScreenX(lm[11].x);
      const rShX = toScreenX(lm[12].x);
      state.baseline = {
        calibrated: true,
        method: methodLabel,
        shoulderCenterX: (lShX + rShX) / 2,
        shoulderCenterY: (toScreenY(lm[11].y) + toScreenY(lm[12].y)) / 2,
        shoulderWidthPx: Math.round(Math.abs(lShX - rShX))
      };
    } else {
      state.baseline = {
        calibrated: false,
        method: methodLabel,
        shoulderCenterX: canvasEl.width / 2,
        shoulderCenterY: canvasEl.height * 0.42,
        shoulderWidthPx: 0
      };
    }
  }

  function beginCalibrationPhase() {
    state.phase = 'calibrating';
    state.isProcessingFrame = false;
    state.smoothedLandmarks = null;
    state.calibHoldStart = 0;
    state.calibStatus = { head: false, trunk: false, upper: false, lower: false, allRequiredOk: false };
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
  // FASE 2: INÍCIO DO JOGO APÓS DESBLOQUEIO DA TRAVA
  // =========================================================================
  function unlockAndStartGameplay() {
    playTone([440, 659.25], 'sine', 0.09, 0.18);
    calibrationHud.classList.add('hidden');

    state.score = 0;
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

  function spawnTarget() {
    const w = canvasEl.width;
    const h = canvasEl.height;
    const radius = getProportionalTargetRadius();
    const marginX = Math.max(48, radius + 18);
    const marginTop = Math.max(62, radius + 22);
    const marginBottom = Math.max(40, radius + 16);

    let minX = marginX, maxX = w - marginX, minY = marginTop, maxY = h - marginBottom;
    const refMidX = state.baseline.calibrated ? state.baseline.shoulderCenterX : (w * 0.5);
    const refShoulderY = state.baseline.calibrated ? state.baseline.shoulderCenterY : (h * 0.48);

    if (state.focusMode === 'right') minX = Math.max(marginX, refMidX + 20);
    else if (state.focusMode === 'left') maxX = Math.min(w - marginX, refMidX - 20);
    else if (state.focusMode === 'upper') maxY = Math.max(marginTop + 30, Math.min(h * 0.55, refShoulderY - 10));
    else if (state.focusMode === 'midline') {
      if (state.score % 2 === 0) maxX = Math.min(w - marginX, refMidX - 25);
      else minX = Math.max(marginX, refMidX + 25);
    }

    if (maxX <= minX) { minX = marginX; maxX = w - marginX; }
    if (maxY <= minY) { minY = marginTop; maxY = h - marginBottom; }

    let x = minX + Math.random() * (maxX - minX);
    let y = minY + Math.random() * (maxY - minY);
    if (state.target && Math.hypot(x - state.target.x, y - state.target.y) < radius * 2.2) x = w - x;

    state.target = { x, y, r: radius, pulse: 0 };
    state.targetSpawnTime = performance.now();
  }

  function getActiveEffectors(landmarks) {
    const effectors = [];
    const add = (idx, side) => {
      const lm = landmarks[idx];
      if (lm && (lm.visibility === undefined || lm.visibility > 0.45)) {
        effectors.push({ x: toScreenX(lm.x), y: toScreenY(lm.y), side });
      }
    };
    if (state.segmentMode === 'hands' || state.segmentMode === 'both') {
      add(16, 'right'); add(20, 'right'); add(15, 'left'); add(19, 'left');
    }
    if (state.segmentMode === 'feet' || state.segmentMode === 'both') {
      add(28, 'right'); add(32, 'right'); add(27, 'left'); add(31, 'left');
    }
    return effectors;
  }

  function getBodyMidlineX(landmarks) {
    const l = landmarks[11], r = landmarks[12];
    if (l && r && l.visibility > 0.4 && r.visibility > 0.4) return (toScreenX(l.x) + toScreenX(r.x)) / 2;
    return state.baseline.calibrated ? state.baseline.shoulderCenterX : (canvasEl.width / 2);
  }

  function registerHit(effector, midlineX) {
    const reactionMs = Math.min(10000, Math.max(120, Math.round(performance.now() - state.targetSpawnTime)));
    state.score += 1;
    state.metrics.reactionTimesAll.push(reactionMs);

    if (effector.side === 'right') {
      state.metrics.hitsRight += 1;
      state.metrics.reactionTimesRight.push(reactionMs);
    } else {
      state.metrics.hitsLeft += 1;
      state.metrics.reactionTimesLeft.push(reactionMs);
    }

    const targetOnScreenRight = state.target.x > midlineX;
    const crossed = state.mirror
      ? ((effector.side === 'right' && !targetOnScreenRight) || (effector.side === 'left' && targetOnScreenRight))
      : ((effector.side === 'right' && targetOnScreenRight) || (effector.side === 'left' && !targetOnScreenRight));
    if (crossed) state.metrics.midlineCrossings += 1;

    const isTop = state.target.y < canvasEl.height / 2;
    const isLeft = state.target.x < canvasEl.width / 2;
    if (isTop && isLeft) state.metrics.zones.supEsq += 1;
    else if (isTop && !isLeft) state.metrics.zones.supDir += 1;
    else if (!isTop && isLeft) state.metrics.zones.infEsq += 1;
    else state.metrics.zones.infDir += 1;

    playTone([620, 880], 'sine', 0.05, 0.12);
    state.shockwaves.push({
      x: state.target.x,
      y: state.target.y,
      r: state.target.r,
      alpha: 0.95,
      color: crossed ? '#facc15' : '#4ade80'
    });

    if (!state.ecoThrottle) {
      for (let i = 0; i < 10; i++) {
        const angle = (Math.PI * 2 * i) / 10;
        const speed = 2.2 + Math.random() * 3.8;
        state.particles.push({
          x: state.target.x,
          y: state.target.y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          alpha: 1,
          color: crossed ? '#fbbf24' : '#4ade80'
        });
      }
    }
    state.floatingTexts.push({
      x: state.target.x,
      y: state.target.y - 10,
      text: crossed ? `+1 Cruzamento (${reactionMs}ms)` : `+1 (${reactionMs}ms)`,
      alpha: 1,
      color: crossed ? '#fde047' : '#86efac'
    });

    updateHud();
    spawnTarget();
  }

  function drawSkeletonAndPoints(landmarks, isCalibration) {
    const conns = [[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],[23,25],[25,27],[24,26],[26,28]];
    ctx.strokeStyle = isCalibration
      ? (state.calibStatus.allRequiredOk ? 'rgba(74, 222, 128, 0.9)' : 'rgba(251, 191, 36, 0.75)')
      : (state.projectorMode ? 'rgba(163, 230, 53, 0.85)' : 'rgba(134, 239, 172, 0.55)');
    ctx.lineWidth = (isCalibration || state.projectorMode) ? 4 : 2.5;

    conns.forEach(([a, b]) => {
      const lmA = landmarks[a], lmB = landmarks[b];
      if (lmA && lmB && lmA.visibility > 0.45 && lmB.visibility > 0.45) {
        ctx.beginPath();
        ctx.moveTo(toScreenX(lmA.x), toScreenY(lmA.y));
        ctx.lineTo(toScreenX(lmB.x), toScreenY(lmB.y));
        ctx.stroke();
      }
    });

    if (isCalibration) {
      let pts = [11, 12, 23, 24];
      if (state.segmentMode === 'hands' || state.segmentMode === 'both') pts.push(13, 14, 15, 16);
      if (state.segmentMode === 'feet' || state.segmentMode === 'both') pts.push(25, 26, 27, 28);
      if (state.segmentMode === 'both') pts.push(0);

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

      if (state.calibStatus.trunk) {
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
  // LOOP DE RENDERIZAÇÃO 60 FPS (CALIBRAÇÃO + JOGO ATIVO)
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
        : { head: false, trunk: false, upper: false, lower: false, allRequiredOk: false };

      if (
        prev.head !== state.calibStatus.head ||
        prev.trunk !== state.calibStatus.trunk ||
        prev.upper !== state.calibStatus.upper ||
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
          // Mantém o loop de renderização ativo para iniciar o jogo imediatamente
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

    // FASE 2: JOGO ATIVO
    if (personDetected) {
      const midlineX = getBodyMidlineX(landmarks);
      if (state.focusMode === 'midline') {
        ctx.save();
        ctx.setLineDash([10, 8]);
        ctx.strokeStyle = state.projectorMode ? 'rgba(250, 204, 21, 0.8)' : 'rgba(250, 204, 21, 0.45)';
        ctx.lineWidth = state.projectorMode ? 3.5 : 2;
        ctx.beginPath();
        ctx.moveTo(midlineX, 50);
        ctx.lineTo(midlineX, h - 16);
        ctx.stroke();
        ctx.restore();
      }
      if (state.focusMode === 'upper' && state.baseline.calibrated) {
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
        ctx.beginPath();
        ctx.arc(eff.x, eff.y, markerR, 0, Math.PI * 2);
        ctx.fillStyle = eff.side === 'right' ? '#38bdf8' : '#fbbf24';
        ctx.fill();
        ctx.lineWidth = state.projectorMode ? 3.5 : 2;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();

        if (!hitTriggered && state.target && Math.hypot(eff.x - state.target.x, eff.y - state.target.y) <= state.target.r + hitPad) {
          hitTriggered = true;
          registerHit(eff, midlineX);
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

    if (state.target) {
      state.target.pulse = (state.target.pulse + 0.09) % (Math.PI * 2);
      const outerR = state.target.r + Math.sin(state.target.pulse) * 5;
      ctx.beginPath();
      ctx.arc(state.target.x, state.target.y, outerR + (state.projectorMode ? 10 : 7), 0, Math.PI * 2);
      ctx.fillStyle = state.projectorMode ? 'rgba(163, 230, 53, 0.36)' : 'rgba(34, 197, 94, 0.25)';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(state.target.x, state.target.y, state.target.r, 0, Math.PI * 2);
      ctx.fillStyle = state.projectorMode ? '#22c55e' : '#16a34a';
      ctx.fill();
      ctx.lineWidth = state.projectorMode ? 5 : 3.5;
      ctx.strokeStyle = state.projectorMode ? '#fef08a' : '#dcfce7';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(state.target.x, state.target.y, state.target.r * 0.36, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
    }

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
      hands: 'Membros Superiores e Ombros (MMSS)',
      feet: 'Membros Inferiores (MMII)',
      both: 'Coordenação Global (Cabeça, Tronco e Membros)'
    }[state.segmentMode];

    const focusLabel = {
      bilateral: 'Alcance Bilateral Livre',
      midline: 'Cruzamento de Linha Média',
      upper: 'Elevação de Ombro (Acima da Linha Biacromial)',
      right: 'Foco Hemicorpo Direito',
      left: 'Foco Hemicorpo Esquerdo'
    }[state.focusMode];

    const z = state.metrics.zones;
    const dateStr = new Date().toLocaleString('pt-BR');
    const calibSummary = state.baseline.calibrated
      ? `${state.baseline.method} (Largura biacromial: ${state.baseline.shoulderWidthPx}px)`
      : state.baseline.method;

    const reportText = `RELATÓRIO DE INTERVENÇÃO FISIOTERAPÊUTICA INTERATIVA (THERAPLAY)\nData/Hora: ${dateStr}\nPaciente: ${state.patientName}\nCalibração Postural Pré-Sessão: ${calibSummary}\nTempo Efetivo de Atividade: ${elapsedSec}s (Configurado: ${state.durationSec}s)\nSegmentos Estimulados: ${segLabel}\nFoco Terapêutico: ${focusLabel}\n\nINDICADORES BIOMECÂNICOS E VISOMOTORES:\n- Alcances/Acertos Totais: ${state.score} alvos (${(state.score / (elapsedSec / 60)).toFixed(1)} alcances/min)\n- Tempo Médio de Reação Global: ${avgAll ? avgAll + ' ms' : 'N/A'}\n- Desempenho Lado Direito: ${state.metrics.hitsRight} acertos (Reação média: ${avgRight ? avgRight + ' ms' : 'N/A'})\n- Desempenho Lado Esquerdo: ${state.metrics.hitsLeft} acertos (Reação média: ${avgLeft ? avgLeft + ' ms' : 'N/A'})\n- Índice de Simetria Bilateral: ${totalSideHits ? symmetryPct + '%' : 'N/A'}\n- Cruzamentos de Linha Média Executados: ${state.metrics.midlineCrossings}\n- Distribuição Espacial: Sup. Esq (${z.supEsq}) | Sup. Dir (${z.supDir}) | Inf. Esq (${z.infEsq}) | Inf. Dir (${z.infDir})`;

    document.getElementById('statHits').textContent = state.score;
    document.getElementById('statAvgReaction').textContent = avgAll ? `${avgAll} ms` : '--';
    document.getElementById('statSymmetry').textContent = totalSideHits ? `${symmetryPct}%` : '--';
    document.getElementById('statMidline').textContent = state.metrics.midlineCrossings;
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
            <div class="text-emerald-400 mt-0.5">Acertos: ${item.score} • Reação: ${item.avgMs || '--'}ms • Simetria: ${item.symmetry}% • Cruz.: ${item.crossings}</div>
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

  // Confirma que 100% do arquivo app.js foi carregado sem cortes
  const statusBadge = document.getElementById('scriptStatusBadge');
  if (statusBadge) {
    statusBadge.textContent = 'Ativo';
    statusBadge.className = 'text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-950/80 text-emerald-300 border border-emerald-400/40';
  }
})();
