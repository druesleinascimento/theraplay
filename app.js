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
  // CONFIGURAÇÃO DAS 3 SESSÕES TERAPÊUTICAS
  // =========================================================================
  const SESSION_CONFIGS = {
    upper_body: {
      title: 'Sessão: Cintura pra Cima (Sentado)',
      calibTitle: 'Trava Postural: Cintura pra Cima (Sentado)',
      desc: 'Rastreia tronco e membros superiores com o paciente sentado antes de liberar os alvos.',
      hint: '<strong>Sentado:</strong> Trava exige <strong>Tronco + MMSS</strong> (ombros, cotovelos e punhos).',
      focusOptions: [
        { value: 'bilateral', label: 'Alcance Bilateral Livre (Sentado)' },
        { value: 'midline', label: 'Cruzamento de Linha Média (Contralateral)' },
        { value: 'upper', label: 'Elevação de Ombro (Acima da Linha Biacromial)' },
        { value: 'right', label: 'Foco Hemicorpo Direito' },
        { value: 'left', label: 'Foco Hemicorpo Esquerdo' }
      ]
    },
    lower_body: {
      title: 'Sessão: Cintura pra Baixo (Agilidade MMII)',
      calibTitle: 'Trava Postural: Do Ílio pra Baixo',
      desc: 'Rastreia cintura pélvica (ílio), joelhos e pés para jogos de agilidade de membros inferiores.',
      hint: '<strong>Agilidade MMII:</strong> Trava exige <strong>Quadril (Ílio) + Joelhos + Pés</strong>.',
      focusOptions: [
        { value: 'agility_bilateral', label: 'Agilidade Bilateral (Pés e Joelhos)' },
        { value: 'knee_lift', label: 'Elevação de Joelhos (Marcha / Flexão Quadril)' },
        { value: 'lateral_steps', label: 'Passos Laterais Rápidos (Abdução/Adução)' },
        { value: 'right', label: 'Foco Membro Inferior Direito' },
        { value: 'left', label: 'Foco Membro Inferior Esquerdo' }
      ]
    },
    full_body: {
      title: 'Sessão: Corpo Inteiro (Saltos e Obstáculos)',
      calibTitle: 'Trava Postural: Corpo Inteiro',
      desc: 'Rastreia cabeça, tronco, cintura e membros para circuito de saltos, esquiva lateral e mobilidade.',
      hint: '<strong>Corpo Todo:</strong> Trava exige <strong>Cabeça + Tronco + Cintura + MMSS e MMII</strong>.',
      focusOptions: [
        { value: 'circuit_mixed', label: 'Circuito Funcional (Saltos + Obstáculos + Lateralidade)' },
        { value: 'jumps_only', label: 'Treino de Saltos Verticais (Explosão)' },
        { value: 'obstacles_only', label: 'Obstáculos Laterais (Esquiva e Agilidade)' },
        { value: 'mobility_lateral', label: 'Mobilidade Global e Alcance Lateral Cruzado' }
      ]
    }
  };

  // =========================================================================
  // ESTADO GLOBAL DO THERAPLAY v1.9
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
    challenge: null, // Desafio ativo (alvo circular, salto vertical ou obstáculo lateral)
    challengeSpawnTime: 0,
    challengeCount: 0,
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
      jumpsCompleted: 0,
      obstaclesDodged: 0,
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
    if (state.challenge && state.challenge.type === 'target') {
      state.challenge.r = getProportionalTargetRadius();
    }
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
  // FASE 1: TRAVA DE CALIBRAÇÃO POSTURAL POR SESSÃO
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

    // 1. Cabeça (0)
    const head = isPointVisible(landmarks, 0, 0.52);

    // 2. Tronco Superior e Cintura (Ombros 11,12 + Quadris/Ílio 23,24)
    const trunk = isPointVisible(landmarks, 11) && isPointVisible(landmarks, 12) &&
                  isPointVisible(landmarks, 23) && isPointVisible(landmarks, 24);

    // 3. Membros Superiores (Ombros 11,12 + Cotovelos 13,14 + Punhos 15,16)
    const upper = isPointVisible(landmarks, 11) && isPointVisible(landmarks, 12) &&
                  isPointVisible(landmarks, 13) && isPointVisible(landmarks, 14) &&
                  isPointVisible(landmarks, 15) && isPointVisible(landmarks, 16);

    // 4. Cintura Pélvica / Ílio (Quadris 23,24)
    const pelvis = isPointVisible(landmarks, 23) && isPointVisible(landmarks, 24);

    // 5. Membros Inferiores (Joelhos 25,26 + Tornozelos/Pés 27,28)
    const lower = isPointVisible(landmarks, 25) && isPointVisible(landmarks, 26) &&
                  isPointVisible(landmarks, 27) && isPointVisible(landmarks, 28);

    let allRequiredOk = false;
    if (state.segmentMode === 'upper_body') {
      // Cintura pra cima (Sentado): Tronco + MMSS
      allRequiredOk = trunk && upper;
    } else if (state.segmentMode === 'lower_body') {
      // Cintura pra baixo (Agilidade): Do ílio pra baixo (Quadril + Joelhos + Pés)
      allRequiredOk = pelvis && lower;
    } else {
      // Corpo inteiro: Cabeça + Tronco/Cintura + MMSS + MMII
      allRequiredOk = head && trunk && upper && lower;
    }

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
      shoulderCenterY: hasShoulders ? (toScreenY(lm[11].y) + toScreenY(lm[12].y)) / 2 : h * 0.38,
      shoulderWidthPx: hasShoulders ? Math.round(Math.abs(toScreenX(lm[11].x) - toScreenX(lm[12].x))) : 0,
      hipCenterX: hasHips ? (toScreenX(lm[23].x) + toScreenX(lm[24].x)) / 2 : w * 0.5,
      hipCenterY: hasHips ? (toScreenY(lm[23].y) + toScreenY(lm[24].y)) / 2 : h * 0.58,
      kneeCenterY: hasKnees ? (toScreenY(lm[25].y) + toScreenY(lm[26].y)) / 2 : h * 0.74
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
  // FASE 2: INÍCIO DA SESSÃO APÓS DESBLOQUEIO DA TRAVA
  // =========================================================================
  function unlockAndStartGameplay() {
    playTone([440, 659.25], 'sine', 0.09, 0.18);
    calibrationHud.classList.add('hidden');

    state.score = 0;
    state.challengeCount = 0;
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
      jumpsCompleted: 0,
      obstaclesDodged: 0,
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
    spawnNextChallenge();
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
  // GERADOR DE DESAFIOS POR SESSÃO (CINTURA PRA CIMA / BAIXO / CORPO INTEIRO)
  // =========================================================================
  function spawnNextChallenge() {
    const w = canvasEl.width;
    const h = canvasEl.height;
    const radius = getProportionalTargetRadius();
    const marginX = Math.max(48, radius + 18);
    const marginTop = Math.max(62, radius + 22);
    const marginBottom = Math.max(36, radius + 16);

    state.challengeCount += 1;
    state.challengeSpawnTime = performance.now();

    // -----------------------------------------------------------------------
    // MODO 3: CORPO INTEIRO (Saltos, Obstáculos Laterais e Alcance Lateral)
    // -----------------------------------------------------------------------
    if (state.segmentMode === 'full_body') {
      let challengeKind = 'lateral_reach';
      if (state.focusMode === 'jumps_only') challengeKind = 'jump';
      else if (state.focusMode === 'obstacles_only') challengeKind = 'obstacle';
      else if (state.focusMode === 'mobility_lateral') challengeKind = 'lateral_reach';
      else {
        // Circuito Funcional Misto: alterna entre Alcance Lateral, Obstáculo Lateral e Salto Vertical
        const cycle = state.challengeCount % 3;
        if (cycle === 1) challengeKind = 'lateral_reach';
        else if (cycle === 2) challengeKind = 'obstacle';
        else challengeKind = 'jump';
      }

      if (challengeKind === 'jump') {
        const jumpBarY = Math.max(70, Math.min(h * 0.24, state.baseline.shoulderCenterY - h * 0.14));
        document.getElementById('hudPrompt').textContent = 'SALTE ALTO! ↑';
        state.challenge = {
          type: 'jump',
          barY: jumpBarY,
          pulse: 0
        };
        return;
      }

      if (challengeKind === 'obstacle') {
        const blockLeft = (state.challengeCount % 2 === 0);
        document.getElementById('hudPrompt').textContent = blockLeft ? 'DESVIE PARA A DIREITA! →' : '← DESVIE PARA A ESQUERDA!';
        state.challenge = {
          type: 'obstacle',
          blockedSide: blockLeft ? 'left' : 'right',
          durationMs: 2300,
          safeHoldMs: 0
        };
        return;
      }

      // Alcance Lateral Amplo (estimula lateralidade e mobilidade)
      const goLeft = (state.challengeCount % 2 === 1);
      const x = goLeft
        ? marginX + Math.random() * Math.max(20, w * 0.22 - marginX)
        : (w * 0.78) + Math.random() * Math.max(20, (w - marginX) - w * 0.78);
      const y = marginTop + Math.random() * (h - marginTop - marginBottom);
      document.getElementById('hudPrompt').textContent = 'Alcance Lateral!';
      state.challenge = {
        type: 'target',
        label: '',
        x,
        y,
        r: radius,
        pulse: 0
      };
      return;
    }

    // -----------------------------------------------------------------------
    // MODO 2: CINTURA PRA BAIXO (Agilidade com Ílio, Joelhos e Pés)
    // -----------------------------------------------------------------------
    if (state.segmentMode === 'lower_body') {
      const refHipY = state.baseline.calibrated ? state.baseline.hipCenterY : (h * 0.45);
      const refKneeY = state.baseline.calibrated ? state.baseline.kneeCenterY : (h * 0.68);
      const refMidX = state.baseline.calibrated ? state.baseline.hipCenterX : (w * 0.5);

      let minX = marginX;
      let maxX = w - marginX;
      let minY = Math.max(marginTop, refHipY + 10);
      let maxY = h - marginBottom;
      let label = 'PÉ / JOELHO';

      if (state.focusMode === 'knee_lift') {
        // Alvos na altura da cintura/joelho alto para marcha estacionária e flexão de quadril
        minY = Math.max(marginTop, refHipY - 10);
        maxY = Math.max(minY + 28, refKneeY - 12);
        minX = Math.max(marginX, refMidX - w * 0.26);
        maxX = Math.min(w - marginX, refMidX + w * 0.26);
        label = 'JOELHO ↑';
        document.getElementById('hudPrompt').textContent = 'Eleve o Joelho até o Alvo!';
      } else if (state.focusMode === 'lateral_steps') {
        // Passos laterais amplos no terço inferior da arena
        minY = Math.max(marginTop, refKneeY);
        const goLeft = (state.challengeCount % 2 === 1);
        if (goLeft) maxX = Math.min(w - marginX, refMidX - w * 0.14);
        else minX = Math.max(marginX, refMidX + w * 0.14);
        label = 'PASSO';
        document.getElementById('hudPrompt').textContent = 'Passo Lateral Rápido!';
      } else if (state.focusMode === 'right') {
        minX = Math.max(marginX, refMidX + 18);
        document.getElementById('hudPrompt').textContent = 'Agilidade Membro Direito!';
      } else if (state.focusMode === 'left') {
        maxX = Math.min(w - marginX, refMidX - 18);
        document.getElementById('hudPrompt').textContent = 'Agilidade Membro Esquerdo!';
      } else {
        document.getElementById('hudPrompt').textContent = 'Toque com os Pés ou Joelhos!';
      }

      if (maxX <= minX) { minX = marginX; maxX = w - marginX; }
      if (maxY <= minY) { minY = Math.max(marginTop, h * 0.45); maxY = h - marginBottom; }

      let x = minX + Math.random() * (maxX - minX);
      let y = minY + Math.random() * (maxY - minY);
      if (state.challenge && state.challenge.type === 'target' && Math.hypot(x - state.challenge.x, y - state.challenge.y) < radius * 2.1) {
        x = w - x;
      }

      state.challenge = { type: 'target', label, x, y, r: radius, pulse: 0 };
      return;
    }

    // -----------------------------------------------------------------------
    // MODO 1: CINTURA PRA CIMA (Sentado — Tronco + MMSS)
    // -----------------------------------------------------------------------
    let minX = marginX;
    let maxX = w - marginX;
    let minY = marginTop;
    // Limita a base dos alvos à linha do quadril sentado para não cair no colo/mesa
    let maxY = state.baseline.calibrated
      ? Math.max(marginTop + 45, Math.min(h - marginBottom, state.baseline.hipCenterY - 12))
      : (h - marginBottom);

    const refMidX = state.baseline.calibrated ? state.baseline.shoulderCenterX : (w * 0.5);
    const refShoulderY = state.baseline.calibrated ? state.baseline.shoulderCenterY : (h * 0.48);

    if (state.focusMode === 'right') {
      minX = Math.max(marginX, refMidX + 20);
      document.getElementById('hudPrompt').textContent = 'Alcance Hemicorpo Direito!';
    } else if (state.focusMode === 'left') {
      maxX = Math.min(w - marginX, refMidX - 20);
      document.getElementById('hudPrompt').textContent = 'Alcance Hemicorpo Esquerdo!';
    } else if (state.focusMode === 'upper') {
      maxY = Math.max(marginTop + 30, Math.min(h * 0.52, refShoulderY - 10));
      document.getElementById('hudPrompt').textContent = 'Elevação Acima dos Ombros!';
    } else if (state.focusMode === 'midline') {
      if (state.challengeCount % 2 === 1) maxX = Math.min(w - marginX, refMidX - 25);
      else minX = Math.max(marginX, refMidX + 25);
      document.getElementById('hudPrompt').textContent = 'Cruze a Linha Média!';
    } else {
      document.getElementById('hudPrompt').textContent = 'Toque nos Alvos!';
    }

    if (maxX <= minX) { minX = marginX; maxX = w - marginX; }
    if (maxY <= minY) { minY = marginTop; maxY = h - marginBottom; }

    let x = minX + Math.random() * (maxX - minX);
    let y = minY + Math.random() * (maxY - minY);
    if (state.challenge && state.challenge.type === 'target' && Math.hypot(x - state.challenge.x, y - state.challenge.y) < radius * 2.2) {
      x = w - x;
    }

    state.challenge = { type: 'target', label: '', x, y, r: radius, pulse: 0 };
  }

  // =========================================================================
  // EFETORES ATIVOS E DETECÇÃO DE MOVIMENTOS POR SESSÃO
  // =========================================================================
  function getActiveEffectors(landmarks) {
    const effectors = [];
    const add = (idx, side, part) => {
      const lm = landmarks[idx];
      if (lm && (lm.visibility === undefined || lm.visibility > 0.45)) {
        effectors.push({ x: toScreenX(lm.x), y: toScreenY(lm.y), side, part });
      }
    };

    if (state.segmentMode === 'upper_body') {
      add(16, 'right', 'hand');
      add(20, 'right', 'hand');
      add(15, 'left', 'hand');
      add(19, 'left', 'hand');
    } else if (state.segmentMode === 'lower_body') {
      // Joelhos e pés/tornozelos para agilidade de membros inferiores
      add(26, 'right', 'knee');
      add(28, 'right', 'foot');
      add(32, 'right', 'foot');
      add(25, 'left', 'knee');
      add(27, 'left', 'foot');
      add(31, 'left', 'foot');
    } else {
      // Corpo inteiro: mãos e pés
      add(16, 'right', 'hand');
      add(20, 'right', 'hand');
      add(15, 'left', 'hand');
      add(19, 'left', 'hand');
      add(28, 'right', 'foot');
      add(27, 'left', 'foot');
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

  function createBurstEffect(x, y, color, textLabel) {
    playTone([620, 880], 'sine', 0.05, 0.12);
    state.shockwaves.push({ x, y, r: 30, alpha: 0.95, color });
    if (!state.ecoThrottle) {
      for (let i = 0; i < 10; i++) {
        const angle = (Math.PI * 2 * i) / 10;
        const speed = 2.2 + Math.random() * 3.8;
        state.particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          alpha: 1,
          color
        });
      }
    }
    state.floatingTexts.push({ x, y: y - 10, text: textLabel, alpha: 1, color });
  }

  function registerTargetHit(effector, midlineX) {
    const ch = state.challenge;
    if (!ch || ch.type !== 'target') return;

    const reactionMs = Math.min(10000, Math.max(120, Math.round(performance.now() - state.challengeSpawnTime)));
    state.score += 1;
    state.metrics.reactionTimesAll.push(reactionMs);

    if (effector.side === 'right') {
      state.metrics.hitsRight += 1;
      state.metrics.reactionTimesRight.push(reactionMs);
    } else {
      state.metrics.hitsLeft += 1;
      state.metrics.reactionTimesLeft.push(reactionMs);
    }

    const targetOnScreenRight = ch.x > midlineX;
    const crossed = state.mirror
      ? ((effector.side === 'right' && !targetOnScreenRight) || (effector.side === 'left' && targetOnScreenRight))
      : ((effector.side === 'right' && targetOnScreenRight) || (effector.side === 'left' && !targetOnScreenRight));
    if (crossed) state.metrics.midlineCrossings += 1;

    const isTop = ch.y < canvasEl.height / 2;
    const isLeft = ch.x < canvasEl.width / 2;
    if (isTop && isLeft) state.metrics.zones.supEsq += 1;
    else if (isTop && !isLeft) state.metrics.zones.supDir += 1;
    else if (!isTop && isLeft) state.metrics.zones.infEsq += 1;
    else state.metrics.zones.infDir += 1;

    createBurstEffect(
      ch.x,
      ch.y,
      crossed ? '#facc15' : '#4ade80',
      crossed ? `+1 Cruzamento (${reactionMs}ms)` : `+1 (${reactionMs}ms)`
    );
    updateHud();
    spawnNextChallenge();
  }

  function registerFullBodyEvent(kind, fxX, fxY, label) {
    const reactionMs = Math.min(10000, Math.max(150, Math.round(performance.now() - state.challengeSpawnTime)));
    state.score += 1;
    state.metrics.reactionTimesAll.push(reactionMs);
    if (kind === 'jump') state.metrics.jumpsCompleted += 1;
    if (kind === 'obstacle') state.metrics.obstaclesDodged += 1;

    createBurstEffect(fxX, fxY, '#38bdf8', `${label} (${reactionMs}ms)`);
    updateHud();
    spawnNextChallenge();
  }

  // =========================================================================
  // DESENHO DO ESQUELETO POR SESSÃO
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

      // Linha de referência anatômica (Ombros para MMSS/Corpo Todo; Ílio/Quadril para MMII)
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

    // -----------------------------------------------------------------------
    // FASE 1: CALIBRAÇÃO POSTURAL
    // -----------------------------------------------------------------------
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

    // -----------------------------------------------------------------------
    // FASE 2: JOGO ATIVO
    // -----------------------------------------------------------------------
    const ch = state.challenge;

    // Desenho antecipado de Obstáculo Lateral (Corpo Inteiro)
    if (ch && ch.type === 'obstacle') {
      const elapsed = now - state.challengeSpawnTime;
      const ratio = Math.min(1, elapsed / ch.durationMs);
      const halfW = w * 0.48;
      const dangerX = ch.blockedSide === 'left' ? 0 : (w - halfW);
      const safeX = ch.blockedSide === 'left' ? halfW : 0;

      // Zona Segura (Verde)
      ctx.fillStyle = 'rgba(34, 197, 94, 0.16)';
      ctx.fillRect(safeX, 0, halfW, h);

      // Zona de Obstáculo (Vermelho pulsante)
      ctx.fillStyle = `rgba(239, 68, 68, ${0.22 + ratio * 0.28})`;
      ctx.fillRect(dangerX, 0, halfW, h);
      ctx.strokeStyle = '#f87171';
      ctx.lineWidth = 4;
      ctx.strokeRect(dangerX + 4, 4, halfW - 8, h - 8);

      // Barra de contagem do obstáculo
      ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
      ctx.fillRect(dangerX + 20, h - 42, halfW - 40, 14);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(dangerX + 20, h - 42, (halfW - 40) * ratio, 14);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(ch.blockedSide === 'left' ? 'DESVIE →' : '← DESVIE', dangerX + halfW / 2, h / 2);
      ctx.fillStyle = '#86efac';
      ctx.font = 'bold 16px system-ui, sans-serif';
      ctx.fillText('ZONA SEGURA', safeX + halfW / 2, h / 2);
    }

    // Desenho antecipado de Salto Vertical (Corpo Inteiro)
    if (ch && ch.type === 'jump') {
      ch.pulse = (ch.pulse + 0.12) % (Math.PI * 2);
      const glow = 6 + Math.sin(ch.pulse) * 3;
      ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
      ctx.fillRect(24, ch.barY - 24, w - 48, 48);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = glow;
      ctx.beginPath();
      ctx.moveTo(24, ch.barY);
      ctx.lineTo(w - 24, ch.barY);
      ctx.stroke();

      ctx.fillStyle = '#e0f2fe';
      ctx.font = 'bold 18px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('↑ SALTE PARA ALCANÇAR A LINHA AZUL ↑', w / 2, ch.barY - 8);
    }

    if (personDetected) {
      const axisX = getBodyAxisX(landmarks);

      if (state.segmentMode === 'upper_body' && state.focusMode === 'midline') {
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

      // Verificação de Salto Vertical (Corpo Inteiro)
      if (ch && ch.type === 'jump') {
        const lHip = landmarks[23], rHip = landmarks[24];
        const lHand = landmarks[15], rHand = landmarks[16];
        const currHipY = (lHip && rHip) ? (toScreenY(lHip.y) + toScreenY(rHip.y)) / 2 : h;
        const hipJumpLift = state.baseline.hipCenterY - currHipY;
        const handsTouchedBar = (lHand && toScreenY(lHand.y) <= ch.barY + 14) ||
                                (rHand && toScreenY(rHand.y) <= ch.barY + 14);
        // Valida salto se o quadril subiu significativamente OU mãos tocaram a barra elevada com elevação do tronco
        if (hipJumpLift >= h * 0.065 || (handsTouchedBar && hipJumpLift >= h * 0.035)) {
          registerFullBodyEvent('jump', axisX, ch.barY, '+1 Salto!');
        }
      }

      // Verificação de Obstáculo Lateral (Corpo Inteiro)
      if (ch && ch.type === 'obstacle') {
        const inSafeZone = ch.blockedSide === 'left' ? (axisX > w * 0.54) : (axisX < w * 0.46);
        if (inSafeZone) {
          ch.safeHoldMs += 16.6;
        }
        const elapsed = now - state.challengeSpawnTime;
        if (ch.safeHoldMs >= 450) {
          registerFullBodyEvent('obstacle', axisX, h * 0.5, '+1 Esquiva!');
        } else if (elapsed >= ch.durationMs) {
          // Tempo do obstáculo expirou sem desviar: avança para o próximo sem pontuar
          state.floatingTexts.push({ x: w / 2, y: h / 2, text: 'Tempo esgotado!', alpha: 1, color: '#fca5a5' });
          spawnNextChallenge();
        }
      }

      // Verificação de Alvos Circulares (Cintura pra Cima / Cintura pra Baixo / Alcance Lateral)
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

        if (!hitTriggered && ch && ch.type === 'target') {
          if (Math.hypot(eff.x - ch.x, eff.y - ch.y) <= ch.r + hitPad) {
            hitTriggered = true;
            registerTargetHit(eff, axisX);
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

    // Desenho do Alvo Circular
    if (ch && ch.type === 'target') {
      ch.pulse = (ch.pulse + 0.09) % (Math.PI * 2);
      const outerR = ch.r + Math.sin(ch.pulse) * 5;
      ctx.beginPath();
      ctx.arc(ch.x, ch.y, outerR + (state.projectorMode ? 10 : 7), 0, Math.PI * 2);
      ctx.fillStyle = state.projectorMode ? 'rgba(163, 230, 53, 0.36)' : 'rgba(34, 197, 94, 0.25)';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(ch.x, ch.y, ch.r, 0, Math.PI * 2);
      ctx.fillStyle = state.projectorMode ? '#22c55e' : '#16a34a';
      ctx.fill();
      ctx.lineWidth = state.projectorMode ? 5 : 3.5;
      ctx.strokeStyle = state.projectorMode ? '#fef08a' : '#dcfce7';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(ch.x, ch.y, ch.r * 0.36, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();

      if (ch.label) {
        ctx.fillStyle = '#fef08a';
        ctx.font = 'bold 11px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(ch.label, ch.x, ch.y + ch.r + 16);
      }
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
      upper_body: 'Cintura pra Cima (Paciente Sentado — Tronco e MMSS)',
      lower_body: 'Cintura pra Baixo (Agilidade — Quadril/Ílio, Joelhos e Pés)',
      full_body: 'Corpo Inteiro (Saltos Verticais, Obstáculos Laterais e Mobilidade)'
    }[state.segmentMode];

    const z = state.metrics.zones;
    const dateStr = new Date().toLocaleString('pt-BR');
    const calibSummary = state.baseline.calibrated
      ? `${state.baseline.method} (Largura biacromial: ${state.baseline.shoulderWidthPx}px)`
      : state.baseline.method;

    let specificLines = `- Cruzamentos de Linha Média Executados: ${state.metrics.midlineCrossings}`;
    if (state.segmentMode === 'full_body') {
      specificLines += `\n- Saltos Verticais Concluídos: ${state.metrics.jumpsCompleted}\n- Obstáculos Laterais Desviados: ${state.metrics.obstaclesDodged}`;
      document.getElementById('statExtraLabel').textContent = 'Saltos / Esquivas';
      document.getElementById('statMidline').textContent = `${state.metrics.jumpsCompleted} / ${state.metrics.obstaclesDodged}`;
    } else {
      document.getElementById('statExtraLabel').textContent = 'Linha Média';
      document.getElementById('statMidline').textContent = state.metrics.midlineCrossings;
    }

    const reportText = `RELATÓRIO DE INTERVENÇÃO FISIOTERAPÊUTICA INTERATIVA (THERAPLAY)\nData/Hora: ${dateStr}\nPaciente: ${state.patientName}\nSessão Terapêutica: ${segLabel}\nCalibração Postural Pré-Sessão: ${calibSummary}\nTempo Efetivo de Atividade: ${elapsedSec}s (Configurado: ${state.durationSec}s)\n\nINDICADORES BIOMECÂNICOS E VISOMOTORES:\n- Pontuação / Tarefas Concluídas: ${state.score} (${(state.score / (elapsedSec / 60)).toFixed(1)} ações/min)\n- Tempo Médio de Reação Global: ${avgAll ? avgAll + ' ms' : 'N/A'}\n- Desempenho Lado Direito: ${state.metrics.hitsRight} acertos (Reação média: ${avgRight ? avgRight + ' ms' : 'N/A'})\n- Desempenho Lado Esquerdo: ${state.metrics.hitsLeft} acertos (Reação média: ${avgLeft ? avgLeft + ' ms' : 'N/A'})\n- Índice de Simetria Bilateral: ${totalSideHits ? symmetryPct + '%' : 'N/A'}\n${specificLines}\n- Distribuição Espacial: Sup. Esq (${z.supEsq}) | Sup. Dir (${z.supDir}) | Inf. Esq (${z.infEsq}) | Inf. Dir (${z.infDir})`;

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
            <div class="text-emerald-400 mt-0.5">Pontos: ${item.score} • Reação: ${item.avgMs || '--'}ms • Simetria: ${item.symmetry}%</div>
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

  // Inicializa UI da sessão padrão e ativa selo de integridade
  applySessionConfigUI('upper_body');

  const statusBadge = document.getElementById('scriptStatusBadge');
  if (statusBadge) {
    statusBadge.textContent = 'Ativo';
    statusBadge.className = 'text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-950/80 text-emerald-300 border border-emerald-400/40';
  }
})();
