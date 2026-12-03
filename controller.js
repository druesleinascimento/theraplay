(function (Model, View) {
  if (!Model || !View) {
    alert('Erro ao carregar módulos MVC do TheraPlay. Recarregue a página.');
    return;
  }

  const videoEl = document.getElementById('cameraVideo');
  const inputPatientEl = document.getElementById('inputPatient');

  // Canvas offscreen leve para alimentar o MediaPipe Pose sem rebaixar a resolução HD exibida
  const aiInputCanvas = document.createElement('canvas');
  aiInputCanvas.width = 384;
  aiInputCanvas.height = 216;
  const aiInputCtx = aiInputCanvas.getContext('2d', { alpha: false });

  let poseInstance = null;
  let poseInitialized = false;
  let mediaStream = null;
  let isProcessingFrame = false;
  let cancelRequested = false;
  let isFinishing = false;
  let isStartingArena = false;

  let timerInterval = null;
  let renderFrameId = null;
  let aiLoopTimer = null;
  let wakeLock = null;

  let renderFrameCount = 0;
  let lastPerfUpdate = performance.now();

  // =========================================================================
  // UTILITÁRIOS DE TELA CHEIA E ÁREA DE TRANSFERÊNCIA
  // =========================================================================
  function isFullscreenActive() {
    return Boolean(
      document.fullscreenElement ||
      document.webkitFullscreenElement ||
      document.msFullscreenElement
    );
  }

  async function requestAppFullscreen() {
    try {
      const docEl = document.documentElement;
      if (!isFullscreenActive()) {
        const req =
          docEl.requestFullscreen ||
          docEl.webkitRequestFullscreen ||
          docEl.msRequestFullscreen;
        if (req) {
          await req.call(docEl);
        }
      }
    } catch (e) {}

    try {
      if (screen.orientation && typeof screen.orientation.lock === 'function') {
        await screen.orientation.lock('landscape');
      }
    } catch (e) {}

    updateFullscreenDockUi();
  }

  async function exitAppFullscreen() {
    try {
      if (isFullscreenActive()) {
        const exit =
          document.exitFullscreen ||
          document.webkitExitFullscreen ||
          document.msExitFullscreen;
        if (exit) {
          await exit.call(document);
        }
      }
    } catch (e) {}
    updateFullscreenDockUi();
  }

  async function acquireWakeLock() {
    try {
      if ('wakeLock' in navigator && !wakeLock) {
        wakeLock = await navigator.wakeLock.request('screen');
      }
    } catch (e) {}
  }

  function releaseWakeLock() {
    if (wakeLock) {
      wakeLock.release().catch(() => {});
      wakeLock = null;
    }
  }

  function copyTextSafe(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
    }
    fallbackCopy(text);
    return Promise.resolve();
  }

  function fallbackCopy(text) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    } catch (e) {}
  }

  // =========================================================================
  // CONTROLE COMPACTO DE TELA CHEIA NOS MENUS ([ EXPANDIR | X ])
  // =========================================================================
  function injectFullscreenDock() {
    if (document.getElementById('tpFullscreenDock')) return;

    const dock = document.createElement('div');
    dock.id = 'tpFullscreenDock';
    dock.className =
      'fixed bottom-3 right-3 z-40 flex items-center gap-1 p-1 rounded-full bg-slate-900/85 backdrop-blur-md border border-slate-700/80 shadow-xl transition-opacity duration-200';
    dock.innerHTML = `
      <button id="btnDockEnterFs" type="button" title="Entrar em Tela Cheia" aria-label="Entrar em Tela Cheia"
        class="w-8 h-8 rounded-full flex items-center justify-center transition cursor-pointer">
        <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" />
        </svg>
      </button>
      <button id="btnDockExitFs" type="button" title="Sair da Tela Cheia" aria-label="Sair da Tela Cheia"
        class="w-8 h-8 rounded-full flex items-center justify-center transition cursor-pointer">
        <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    `;

    document.body.appendChild(dock);

    document.getElementById('btnDockEnterFs').addEventListener('click', (e) => {
      e.stopPropagation();
      if (!isFullscreenActive()) {
        View.initAudio();
        requestAppFullscreen();
      }
    });

    document.getElementById('btnDockExitFs').addEventListener('click', (e) => {
      e.stopPropagation();
      if (isFullscreenActive()) {
        exitAppFullscreen();
      }
    });

    document.addEventListener('fullscreenchange', updateFullscreenDockUi);
    document.addEventListener('webkitfullscreenchange', updateFullscreenDockUi);
    updateFullscreenDockUi();
  }

  function updateFullscreenDockUi() {
    const dock = document.getElementById('tpFullscreenDock');
    if (!dock) return;

    const inArenaOrLoading =
      isStartingArena ||
      Model.state.phase === 'calibrating' ||
      Model.state.phase === 'playing';

    dock.classList.toggle('hidden', inArenaOrLoading);

    const fsActive = isFullscreenActive();
    const enterBtn = document.getElementById('btnDockEnterFs');
    const exitBtn = document.getElementById('btnDockExitFs');

    if (enterBtn) {
      enterBtn.className = !fsActive
        ? 'w-8 h-8 rounded-full flex items-center justify-center bg-emerald-500/20 border border-emerald-400/60 text-emerald-300 hover:bg-emerald-500/30 active:scale-95 transition cursor-pointer'
        : 'w-8 h-8 rounded-full flex items-center justify-center text-slate-600 opacity-45 cursor-default';
    }

    if (exitBtn) {
      exitBtn.className = fsActive
        ? 'w-8 h-8 rounded-full flex items-center justify-center bg-rose-500/20 border border-rose-400/60 text-rose-300 hover:bg-rose-500/30 active:scale-95 transition cursor-pointer'
        : 'w-8 h-8 rounded-full flex items-center justify-center text-slate-600 opacity-45 cursor-default';
    }
  }

  // =========================================================================
  // FLUXO EM 3 PASSOS E MODAL DE AJUSTES TÉCNICOS
  // =========================================================================
  function goToPostureScreen() {
    if (inputPatientEl) {
      inputPatientEl.blur();
      Model.state.patientName = inputPatientEl.value.trim() || 'Paciente';
    }
    window.scrollTo(0, 0);
    View.showScreen('screen-posture');
    updateFullscreenDockUi();
  }

  document.getElementById('btnGoPosture').addEventListener('click', goToPostureScreen);

  if (inputPatientEl) {
    inputPatientEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        goToPostureScreen();
      }
    });
  }

  document.getElementById('btnBackHome').addEventListener('click', () => {
    View.showScreen('screen-home');
    updateFullscreenDockUi();
  });

  document.querySelectorAll('.posture-card').forEach(card => {
    card.addEventListener('click', () => {
      const seg = card.dataset.seg;
      Model.state.segmentMode = seg;
      const cfg = Model.SESSION_CONFIGS[seg];
      if (cfg && cfg.focusOptions.length > 0) {
        Model.state.focusMode = cfg.focusOptions[0].value;
      }
      View.renderSetupScreen(Model);
      bindFocusCardsEvents();
      View.showScreen('screen-setup');
      updateFullscreenDockUi();
    });
  });

  document.getElementById('btnBackPosture').addEventListener('click', () => {
    View.showScreen('screen-posture');
    updateFullscreenDockUi();
  });

  function bindFocusCardsEvents() {
    document.querySelectorAll('.focus-card').forEach(card => {
      card.addEventListener('click', () => {
        Model.state.focusMode = card.dataset.focus;
        View.renderSetupScreen(Model);
        bindFocusCardsEvents();
      });
    });
  }

  document.querySelectorAll('.dur-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      Model.state.durationSec = parseInt(btn.dataset.sec, 10);
      View.updateDurationPills(Model.state.durationSec);
    });
  });

  document.querySelectorAll('.size-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      Model.state.targetScale = parseFloat(btn.dataset.scale);
      View.updateTargetSizePills(Model.state.targetScale);
    });
  });

  // Modal de Ajustes Técnicos
  function openSettingsModal() {
    View.updateHardwareLabels(Model.state);
    document.getElementById('settingsModal').classList.remove('hidden');
  }

  function closeSettingsModal() {
    Model.state.mirror = document.getElementById('chkMirror').checked;
    Model.state.audioEnabled = document.getElementById('chkAudio').checked;
    Model.state.projectorMode = document.getElementById('chkProjector').checked;
    document.getElementById('settingsModal').classList.add('hidden');
  }

  document.getElementById('btnOpenSettingsHome').addEventListener('click', openSettingsModal);
  document.getElementById('btnOpenSettingsPosture').addEventListener('click', openSettingsModal);
  document.getElementById('btnOpenSettingsSetup').addEventListener('click', openSettingsModal);
  document.getElementById('btnCloseSettings').addEventListener('click', closeSettingsModal);

  document.getElementById('btnToggleCamera').addEventListener('click', () => {
    Model.state.cameraFacing = Model.state.cameraFacing === 'user' ? 'environment' : 'user';
    const isFront = Model.state.cameraFacing === 'user';
    Model.state.mirror = isFront;
    document.getElementById('chkMirror').checked = isFront;
    View.updateHardwareLabels(Model.state);
  });

  document.getElementById('btnToggleQuality').addEventListener('click', () => {
    Model.state.qualityMode = Model.state.qualityMode === 'hd' ? 'balanced' : 'hd';
    View.updateHardwareLabels(Model.state);
  });

  // =========================================================================
  // CONTROLES DE SESSÃO, CALIBRAÇÃO E RELATÓRIO
  // =========================================================================
  document.getElementById('btnStartSession').addEventListener('click', startSessionFlow);
  document.getElementById('btnRestartSame').addEventListener('click', startSessionFlow);

  document.getElementById('btnCancelLoading').addEventListener('click', () => {
    cancelRequested = true;
    isStartingArena = false;
    stopCameraStreamSafe();
    View.setLoadingVisible(false);
    View.showScreen('screen-setup');
    updateFullscreenDockUi();
  });

  document.getElementById('btnCancelCalibration').addEventListener('click', () => {
    stopAllLoopsAndHardware();
    View.showScreen('screen-setup');
    updateFullscreenDockUi();
  });

  document.getElementById('btnForceUnlock').addEventListener('click', () => {
    const dim = View.getCanvasDimensions();
    Model.capturePosturalBaseline('Liberação Manual pelo Terapeuta', dim.w, dim.h);
    unlockAndStartGameplay();
  });

  document.getElementById('btnStopSession').addEventListener('click', () => finishSession(true));

  document.getElementById('btnReportHome').addEventListener('click', () => {
    View.showScreen('screen-home');
    updateFullscreenDockUi();
  });

  document.getElementById('btnChangeSetup').addEventListener('click', () => {
    View.showScreen('screen-posture');
    updateFullscreenDockUi();
  });

  document.getElementById('btnCopyReport').addEventListener('click', () => {
    const ta = document.getElementById('reportTextArea');
    if (ta) {
      copyTextSafe(ta.value).then(() => {
        const btn = document.getElementById('btnCopyReport');
        btn.textContent = 'Copiado!';
        setTimeout(() => { btn.textContent = 'Copiar Evolução'; }, 2000);
      });
    }
  });

  function openHistory() {
    View.renderHistoryModal(Model.getHistory(), (item) => {
      copyTextSafe(item.report);
    });
  }

  document.getElementById('btnHomeHistory').addEventListener('click', openHistory);
  document.getElementById('btnReportHistory').addEventListener('click', openHistory);
  document.getElementById('btnCloseHistory').addEventListener('click', () => {
    document.getElementById('historyModal').classList.add('hidden');
  });
  document.getElementById('btnClearHistory').addEventListener('click', () => {
    Model.clearHistory();
    openHistory();
  });

  // =========================================================================
  // HARDWARE, CÂMERA HD E MEDIAPIPE POSE DESACOPLADO
  // =========================================================================
  function stopCameraStreamSafe() {
    const release = () => {
      try {
        if (mediaStream) {
          mediaStream.getTracks().forEach(t => {
            try { t.stop(); } catch (e) {}
          });
          mediaStream = null;
        }
        if (videoEl) {
          videoEl.pause();
          videoEl.srcObject = null;
        }
      } catch (e) {}
    };

    if (isProcessingFrame) {
      setTimeout(release, 90);
    } else {
      release();
    }
  }

  function stopAllLoopsAndHardware() {
    Model.state.phase = 'idle';
    isStartingArena = false;
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
    if (renderFrameId) {
      cancelAnimationFrame(renderFrameId);
      renderFrameId = null;
    }
    if (aiLoopTimer) {
      clearTimeout(aiLoopTimer);
      aiLoopTimer = null;
    }
    stopCameraStreamSafe();
    releaseWakeLock();
    View.setArenaHudMode('none');
    updateFullscreenDockUi();
  }

  async function waitForValidVideoFrame(timeoutMs = 10000) {
    return new Promise((resolve, reject) => {
      const start = performance.now();
      function check() {
        if (cancelRequested) return reject(new Error('Cancelado pelo usuário.'));
        if (videoEl.readyState >= 2 && videoEl.videoWidth > 0 && videoEl.videoHeight > 0) return resolve();
        if (performance.now() - start > timeoutMs) return reject(new Error('Tempo esgotado aguardando imagem da câmera.'));
        setTimeout(check, 70);
      }
      check();
    });
  }

  function drawVideoToAiCanvas() {
    const vw = videoEl.videoWidth || 640;
    const vh = videoEl.videoHeight || 360;
    const aspect = vw / vh;
    aiInputCanvas.width = 384;
    aiInputCanvas.height = Math.max(216, Math.round(384 / aspect));
    aiInputCtx.drawImage(videoEl, 0, 0, aiInputCanvas.width, aiInputCanvas.height);
  }

  async function ensureMediaPipeReady() {
    if (typeof Pose === 'undefined') {
      throw new Error('Biblioteca MediaPipe não carregou. Verifique a internet e recarregue.');
    }
    if (!poseInstance) {
      poseInstance = new Pose({
        locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/pose@0.5.1675469404/${file}`
      });
      poseInstance.setOptions({
        modelComplexity: 0,
        smoothLandmarks: true,
        enableSegmentation: false,
        minDetectionConfidence: 0.5,
        minTrackingConfidence: 0.5
      });
      poseInstance.onResults((results) => {
        if (Model.state.phase !== 'calibrating' && Model.state.phase !== 'playing') return;
        Model.updateSmoothedLandmarks(results.poseLandmarks);
      });
    }
    if (!poseInitialized) {
      if (typeof poseInstance.initialize === 'function') await poseInstance.initialize();
      poseInitialized = true;
    }
    drawVideoToAiCanvas();
    await poseInstance.send({ image: aiInputCanvas });
  }

  async function startSessionFlow() {
    if (window.innerHeight > window.innerWidth) {
      alert('Gire o aparelho para a posição horizontal antes de iniciar.');
      return;
    }

    Model.state.projectorMode = document.getElementById('chkProjector').checked;
    Model.state.mirror = document.getElementById('chkMirror').checked;
    Model.state.audioEnabled = document.getElementById('chkAudio').checked;
    cancelRequested = false;
    isFinishing = false;
    isStartingArena = true;

    const isHd = Model.state.qualityMode === 'hd';
    const camW = isHd ? 1280 : 640;
    const camH = isHd ? 720 : 480;

    View.initAudio();
    await requestAppFullscreen();
    await acquireWakeLock();
    updateFullscreenDockUi();
    View.showScreen('screen-arena');
    View.setLoadingVisible(true);
    View.updateLoadingUi('Iniciando TheraPlay...', `Passo 1/3: Abrindo câmera HD (${camW}×${camH})...`, 25);

    try {
      stopCameraStreamSafe();
      let stream = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: Model.state.cameraFacing },
            width: { ideal: camW },
            height: { ideal: camH },
            frameRate: { ideal: 30, max: 60 }
          },
          audio: false
        });
      } catch (e) {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: Model.state.cameraFacing } },
          audio: false
        });
      }

      if (cancelRequested) {
        stream.getTracks().forEach(t => t.stop());
        isStartingArena = false;
        updateFullscreenDockUi();
        return;
      }

      mediaStream = stream;
      videoEl.srcObject = stream;
      await videoEl.play();

      View.updateLoadingUi('Estabilizando Vídeo...', 'Passo 2/3: Sincronizando imagem em alta definição...', 55);
      await waitForValidVideoFrame(10000);

      View.updateLoadingUi('Carregando IA Motora...', 'Passo 3/3: Preparando trava de extremidades...', 82);
      await ensureMediaPipeReady();
      if (cancelRequested) {
        isStartingArena = false;
        updateFullscreenDockUi();
        return;
      }

      View.updateLoadingUi('Sensor Pronto!', 'Iniciando guia de posicionamento...', 100);
      setTimeout(() => {
        isStartingArena = false;
        View.setLoadingVisible(false);
        beginCalibrationPhase();
      }, 150);
    } catch (err) {
      isStartingArena = false;
      stopCameraStreamSafe();
      View.setLoadingVisible(false);
      View.showScreen('screen-setup');
      updateFullscreenDockUi();
      alert('Não foi possível iniciar a câmera:\n\n' + (err.message || err));
    }
  }

  // =========================================================================
  // FASE 1: CALIBRAÇÃO POSTURAL GUIADA
  // =========================================================================
  function beginCalibrationPhase() {
    const st = Model.state;
    st.phase = 'calibrating';
    st.smoothedLandmarks = null;
    st.calibHoldStart = 0;
    st.calibStatus = { head: false, trunk: false, upper: false, pelvis: false, lower: false, allRequiredOk: false };
    st.baseline.calibrated = false;

    isProcessingFrame = false;
    updateFullscreenDockUi();
    View.setArenaHudMode('calibrating');
    View.renderCalibrationBadges(Model);
    View.updateCalibrationProgress(0, 'Posicione os segmentos nos círculos indicados na tela...', false);

    requestAnimationFrame(() => {
      View.resizeCanvas(Model, videoEl);
      if (renderFrameId) cancelAnimationFrame(renderFrameId);
      if (aiLoopTimer) clearTimeout(aiLoopTimer);
      renderLoop();
      aiLoop();
    });
  }

  // =========================================================================
  // FASE 2: JOGO COM TRAVA DE EXTREMIDADE
  // =========================================================================
  function unlockAndStartGameplay() {
    const st = Model.state;
    View.playTone(st.audioEnabled, [440, 659.25], 'sine', 0.09, 0.18);

    Model.resetSessionState();
    st.phase = 'playing';
    updateFullscreenDockUi();

    View.setArenaHudMode('playing');
    View.applyProjectorHudStyle(st.projectorMode);

    const dim = View.resizeCanvas(Model, videoEl);
    Model.spawnTarget(dim.w, dim.h);
    View.updateSessionHud(st);

    renderFrameCount = 0;
    lastPerfUpdate = performance.now();

    if (timerInterval) clearInterval(timerInterval);
    timerInterval = setInterval(() => {
      if (Model.state.phase !== 'playing') return;
      Model.state.remainingSec -= 1;
      View.updateSessionHud(Model.state);
      if (Model.state.remainingSec <= 0) {
        finishSession(false);
      }
    }, 1000);
  }

  function finishSession(stoppedEarly) {
    if (isFinishing) return;
    isFinishing = true;

    try {
      stopAllLoopsAndHardware();

      if (!stoppedEarly) {
        try {
          View.playTone(Model.state.audioEnabled, [523.25, 659.25, 783.99, 1046.5], 'triangle', 0.1, 0.24);
        } catch (e) {}
      }

      let reportData = null;
      try {
        reportData = Model.buildAndSaveReport();
      } catch (err) {
        reportData = {
          score: Model.state.score || 0,
          avgAll: 0,
          symmetryPct: 100,
          totalSideHits: 0,
          hitsRight: 0,
          hitsLeft: 0,
          extraLabel: 'Linha Média',
          extraValue: '0',
          reportText: `RELATÓRIO THERAPLAY\nPaciente: ${Model.state.patientName || 'Paciente'}\nAlcances/Acertos Totais: ${Model.state.score || 0}`
        };
      }

      try {
        View.renderReportScreen(reportData);
      } catch (err) {
        const ta = document.getElementById('reportTextArea');
        if (ta && reportData && reportData.reportText) {
          ta.value = reportData.reportText;
        }
      }
    } finally {
      View.showScreen('screen-report');
      updateFullscreenDockUi();
      isFinishing = false;
    }
  }

  // =========================================================================
  // LOOPS DE IA (OFFSCREEN RÁPIDO) E RENDERIZAÇÃO HD
  // =========================================================================
  async function aiLoop() {
    if (Model.state.phase !== 'calibrating' && Model.state.phase !== 'playing') return;
    if (!isProcessingFrame && videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
      isProcessingFrame = true;
      try {
        drawVideoToAiCanvas();
        await poseInstance.send({ image: aiInputCanvas });
      } catch (e) {} finally {
        isProcessingFrame = false;
      }
    }
    if (Model.state.phase === 'calibrating' || Model.state.phase === 'playing') {
      aiLoopTimer = setTimeout(aiLoop, Model.state.ecoThrottle ? 24 : 6);
    }
  }

  function renderLoop() {
    const st = Model.state;
    if (st.phase !== 'calibrating' && st.phase !== 'playing') return;

    const now = performance.now();
    renderFrameCount += 1;

    if (now - lastPerfUpdate >= 1000) {
      st.currentFps = renderFrameCount;
      renderFrameCount = 0;
      lastPerfUpdate = now;

      if (st.phase === 'playing') {
        if (st.currentFps < 22) {
          st.lowFpsStreak += 1;
          if (st.lowFpsStreak >= 3 && !st.ecoThrottle) st.ecoThrottle = true;
        } else {
          st.lowFpsStreak = 0;
        }
        View.updateSessionHud(st);
      }
    }

    const landmarks = st.smoothedLandmarks;
    const personDetected = !!(landmarks && landmarks.length > 0 && (now - st.lastAiUpdateTime < 1500));

    if (st.phase === 'calibrating') {
      const prev = { ...st.calibStatus };
      const curr = personDetected
        ? Model.evaluatePosturalLock(landmarks)
        : Model.evaluatePosturalLock(null);

      if (
        prev.head !== curr.head ||
        prev.trunk !== curr.trunk ||
        prev.upper !== curr.upper ||
        prev.pelvis !== curr.pelvis ||
        prev.lower !== curr.lower
      ) {
        View.renderCalibrationBadges(Model);
      }

      View.renderArenaFrame(Model, videoEl, personDetected, null);

      if (curr.allRequiredOk) {
        if (st.calibHoldStart === 0) st.calibHoldStart = now;
        const heldMs = now - st.calibHoldStart;
        const pct = Math.min(100, Math.round((heldMs / st.calibHoldRequiredMs) * 100));
        View.updateCalibrationProgress(pct, `Segmentos alinhados! Travando postura (${pct}%)...`, true);

        if (heldMs >= st.calibHoldRequiredMs) {
          const dim = View.getCanvasDimensions();
          Model.capturePosturalBaseline('Automática (100% Segmentos Validados)', dim.w, dim.h);
          unlockAndStartGameplay();
          renderFrameId = requestAnimationFrame(renderLoop);
          return;
        }
      } else {
        st.calibHoldStart = 0;
        const msg = personDetected
          ? 'Alinhe mãos, tronco ou pés nos círculos indicados até ficarem verdes.'
          : 'Posicione o paciente à frente da câmera seguindo os guias na tela.';
        View.updateCalibrationProgress(0, msg, false);
      }

      renderFrameId = requestAnimationFrame(renderLoop);
      return;
    }

    let actionHandledThisFrame = false;
    const dim = View.getCanvasDimensions();

    View.renderArenaFrame(Model, videoEl, personDetected, (eff, axisX, hitPad) => {
      if (actionHandledThisFrame || !st.target) return;

      const res = Model.evaluateEffectorContact(eff, axisX, hitPad, dim.w, dim.h);
      if (!res) return;

      if (res.status === 'hit') {
        actionHandledThisFrame = true;
        View.playTone(st.audioEnabled, res.hitLimb === 'upper' ? [620, 880] : [480, 720], 'sine', 0.05, 0.12);
        View.updateSessionHud(st);
      } else if (res.status === 'wrong_limb') {
        actionHandledThisFrame = true;
        View.playTone(st.audioEnabled, [240, 190], 'sawtooth', 0.08, 0.14);
      }
    });

    renderFrameId = requestAnimationFrame(renderLoop);
  }

  window.addEventListener('resize', () => {
    if (Model.state.phase === 'calibrating' || Model.state.phase === 'playing') {
      View.resizeCanvas(Model, videoEl);
    }
  });

  // =========================================================================
  // INICIALIZAÇÃO
  // =========================================================================
  View.updateDurationPills(Model.state.durationSec);
  View.updateTargetSizePills(Model.state.targetScale);
  View.updateHardwareLabels(Model.state);
  View.showScreen('screen-home');
  injectFullscreenDock();

  const statusBadge = document.getElementById('scriptStatusBadge');
  if (statusBadge) {
    statusBadge.textContent = 'Ativo';
    statusBadge.className = 'text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-950/90 text-emerald-300 border border-emerald-400/40';
  }
})(window.TheraModel, window.TheraView);
