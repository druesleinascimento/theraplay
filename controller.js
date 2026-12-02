(function (Model, View) {
  if (!Model || !View) {
    alert('Erro ao carregar módulos MVC do TheraPlay. Recarregue a página.');
    return;
  }

  const videoEl = document.getElementById('cameraVideo');
  const inputPatientEl = document.getElementById('inputPatient');

  let poseInstance = null;
  let poseInitialized = false;
  let mediaStream = null;
  let isProcessingFrame = false;
  let cancelRequested = false;

  let timerInterval = null;
  let renderFrameId = null;
  let aiLoopTimer = null;
  let wakeLock = null;

  let renderFrameCount = 0;
  let lastPerfUpdate = performance.now();

  // =========================================================================
  // NAVEGAÇÃO ENTRE AS TELAS DO APLICATIVO
  // =========================================================================
  function goToPostureScreen() {
    if (inputPatientEl) {
      inputPatientEl.blur();
      Model.state.patientName = inputPatientEl.value.trim() || 'Paciente';
    }
    window.scrollTo(0, 0);
    View.showScreen('screen-posture');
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
    });
  });

  document.getElementById('btnBackPosture').addEventListener('click', () => {
    View.showScreen('screen-posture');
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

  document.getElementById('btnToggleCamera').addEventListener('click', () => {
    Model.state.cameraFacing = Model.state.cameraFacing === 'user' ? 'environment' : 'user';
    const isFront = Model.state.cameraFacing === 'user';
    Model.state.mirror = isFront;
    document.getElementById('chkMirror').checked = isFront;
    View.updateHardwareLabels(Model.state);
  });

  document.getElementById('btnToggleQuality').addEventListener('click', () => {
    Model.state.qualityMode = Model.state.qualityMode === 'ultra' ? 'balanced' : 'ultra';
    View.updateHardwareLabels(Model.state);
  });

  // =========================================================================
  // CONTROLES DE SESSÃO, CALIBRAÇÃO E RELATÓRIO
  // =========================================================================
  document.getElementById('btnStartSession').addEventListener('click', startSessionFlow);
  document.getElementById('btnRestartSame').addEventListener('click', startSessionFlow);

  document.getElementById('btnCancelLoading').addEventListener('click', () => {
    cancelRequested = true;
    stopCameraStream();
    View.setLoadingVisible(false);
    View.showScreen('screen-setup');
  });

  document.getElementById('btnCancelCalibration').addEventListener('click', () => {
    stopAllLoopsAndHardware();
    View.showScreen('screen-setup');
  });

  document.getElementById('btnForceUnlock').addEventListener('click', () => {
    const dim = View.getCanvasDimensions();
    Model.capturePosturalBaseline('Liberação Manual pelo Terapeuta', dim.w, dim.h);
    unlockAndStartGameplay();
  });

  document.getElementById('btnStopSession').addEventListener('click', () => finishSession(true));

  document.getElementById('btnReportHome').addEventListener('click', () => {
    View.showScreen('screen-home');
  });

  document.getElementById('btnCopyReport').addEventListener('click', () => {
    const ta = document.getElementById('reportTextArea');
    ta.select();
    navigator.clipboard.writeText(ta.value).then(() => {
      const btn = document.getElementById('btnCopyReport');
      btn.textContent = 'Copiado!';
      setTimeout(() => { btn.textContent = 'Copiar Evolução'; }, 2000);
    });
  });

  function openHistory() {
    View.renderHistoryModal(Model.getHistory(), (item) => {
      navigator.clipboard.writeText(item.report);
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
  // HARDWARE, TRAVA DE TELA E MEDIAPIPE POSE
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
      if ('wakeLock' in navigator && !wakeLock) {
        wakeLock = await navigator.wakeLock.request('screen');
      }
    } catch (e) {}
  }

  function releaseScreenLocks() {
    if (wakeLock) {
      wakeLock.release().catch(() => {});
      wakeLock = null;
    }
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
  }

  function stopCameraStream() {
    if (mediaStream) {
      mediaStream.getTracks().forEach(t => t.stop());
      mediaStream = null;
    }
    videoEl.srcObject = null;
  }

  function stopAllLoopsAndHardware() {
    Model.state.phase = 'idle';
    if (timerInterval) clearInterval(timerInterval);
    if (renderFrameId) cancelAnimationFrame(renderFrameId);
    if (aiLoopTimer) clearTimeout(aiLoopTimer);
    stopCameraStream();
    releaseScreenLocks();
    View.setArenaHudMode('none');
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
        if (Model.state.phase === 'idle') return;
        Model.updateSmoothedLandmarks(results.poseLandmarks);
      });
    }
    if (!poseInitialized) {
      if (typeof poseInstance.initialize === 'function') await poseInstance.initialize();
      poseInitialized = true;
    }
    await poseInstance.send({ image: videoEl });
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

    const camW = Model.state.qualityMode === 'ultra' ? 320 : 480;
    const camH = Model.state.qualityMode === 'ultra' ? 240 : 360;

    View.initAudio();
    await lockLandscapeAndScreen();
    View.showScreen('screen-arena');
    View.setLoadingVisible(true);
    View.updateLoadingUi('Iniciando TheraPlay...', `Passo 1/3: Abrindo câmera (${camW}×${camH})...`, 25);

    try {
      stopCameraStream();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: Model.state.cameraFacing },
          width: { ideal: camW, max: 640 },
          height: { ideal: camH, max: 480 },
          frameRate: { ideal: 30, max: 60 }
        },
        audio: false
      });

      if (cancelRequested) {
        stream.getTracks().forEach(t => t.stop());
        return;
      }

      mediaStream = stream;
      videoEl.srcObject = stream;
      await videoEl.play();

      View.updateLoadingUi('Estabilizando Vídeo...', 'Passo 2/3: Sincronizando arena em tela cheia...', 55);
      await waitForValidVideoFrame(10000);

      View.updateLoadingUi('Carregando IA Motora...', 'Passo 3/3: Preparando trava de referência postural...', 82);
      await ensureMediaPipeReady();
      if (cancelRequested) return;

      View.updateLoadingUi('Sensor Pronto!', 'Iniciando rastreamento postural...', 100);
      setTimeout(() => {
        View.setLoadingVisible(false);
        beginCalibrationPhase();
      }, 150);
    } catch (err) {
      stopCameraStream();
      View.setLoadingVisible(false);
      View.showScreen('screen-setup');
      alert('Não foi possível iniciar a câmera:\n\n' + (err.message || err));
    }
  }

  // =========================================================================
  // FASE 1: CALIBRAÇÃO POSTURAL
  // =========================================================================
  function beginCalibrationPhase() {
    const st = Model.state;
    st.phase = 'calibrating';
    st.smoothedLandmarks = null;
    st.calibHoldStart = 0;
    st.calibStatus = { head: false, trunk: false, upper: false, pelvis: false, lower: false, allRequiredOk: false };
    st.baseline.calibrated = false;

    isProcessingFrame = false;
    View.setArenaHudMode('calibrating');
    View.renderCalibrationBadges(Model);
    View.updateCalibrationProgress(0, 'Posicione o paciente à frente da câmera...', false);

    requestAnimationFrame(() => {
      View.resizeCanvas(Model, videoEl);
      if (renderFrameId) cancelAnimationFrame(renderFrameId);
      if (aiLoopTimer) clearTimeout(aiLoopTimer);
      renderLoop();
      aiLoop();
    });
  }

  // =========================================================================
  // FASE 2: JOGO UNIFICADO EM TELA CHEIA
  // =========================================================================
  function unlockAndStartGameplay() {
    const st = Model.state;
    View.playTone(st.audioEnabled, [440, 659.25], 'sine', 0.09, 0.18);

    Model.resetSessionState();
    st.phase = 'playing';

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
      if (Model.state.remainingSec <= 0) finishSession(false);
    }, 1000);
  }

  function finishSession(stoppedEarly) {
    stopAllLoopsAndHardware();
    if (!stoppedEarly) {
      View.playTone(Model.state.audioEnabled, [523.25, 659.25, 783.99, 1046.5], 'triangle', 0.1, 0.24);
    }
    const reportData = Model.buildAndSaveReport();
    View.renderReportScreen(reportData);
    View.showScreen('screen-report');
  }

  // =========================================================================
  // LOOPS DE IA E RENDERIZAÇÃO 60 FPS
  // =========================================================================
  async function aiLoop() {
    if (Model.state.phase === 'idle') return;
    if (!isProcessingFrame && videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
      isProcessingFrame = true;
      try {
        await poseInstance.send({ image: videoEl });
      } catch (e) {} finally {
        isProcessingFrame = false;
      }
    }
    aiLoopTimer = setTimeout(aiLoop, Model.state.ecoThrottle ? 32 : 6);
  }

  function renderLoop() {
    const st = Model.state;
    if (st.phase === 'idle') return;

    const now = performance.now();
    renderFrameCount += 1;

    if (now - lastPerfUpdate >= 1000) {
      st.currentFps = renderFrameCount;
      renderFrameCount = 0;
      lastPerfUpdate = now;

      if (st.phase === 'playing') {
        if (st.currentFps < 28) {
          st.lowFpsStreak += 1;
          if (st.lowFpsStreak >= 2 && !st.ecoThrottle) st.ecoThrottle = true;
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
        View.updateCalibrationProgress(pct, `Referência postural alinhada! Mantendo trava (${pct}%)...`, true);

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
          ? 'Ajuste a distância até todos os segmentos acima ficarem verdes.'
          : 'Nenhum paciente detectado. Posicione-se à frente da câmera.';
        View.updateCalibrationProgress(0, msg, false);
      }

      renderFrameId = requestAnimationFrame(renderLoop);
      return;
    }

    let hitTriggered = false;
    const dim = View.getCanvasDimensions();

    View.renderArenaFrame(Model, videoEl, personDetected, (eff, axisX, hitPad) => {
      if (hitTriggered || !st.target) return;
      if (eff.limbGroup !== st.target.limbType) return;
      if (eff.isKnee && !st.target.allowKnee) return;

      if (Math.hypot(eff.x - st.target.x, eff.y - st.target.y) <= st.target.r + hitPad) {
        hitTriggered = true;
        const res = Model.registerHit(eff, axisX, dim.w, dim.h);
        if (res) {
          View.playTone(st.audioEnabled, res.hitLimb === 'upper' ? [620, 880] : [480, 720], 'sine', 0.05, 0.12);
          View.updateSessionHud(st);
        }
      }
    });

    renderFrameId = requestAnimationFrame(renderLoop);
  }

  window.addEventListener('resize', () => {
    if (Model.state.phase !== 'idle') {
      View.resizeCanvas(Model, videoEl);
    }
  });

  // =========================================================================
  // INICIALIZAÇÃO DA APLICAÇÃO
  // =========================================================================
  View.updateDurationPills(Model.state.durationSec);
  View.updateTargetSizePills(Model.state.targetScale);
  View.updateHardwareLabels(Model.state);
  View.showScreen('screen-home');

  const statusBadge = document.getElementById('scriptStatusBadge');
  if (statusBadge) {
    statusBadge.textContent = 'Ativo';
    statusBadge.className = 'text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-950/90 text-emerald-300 border border-emerald-400/40';
  }
})(window.TheraModel, window.TheraView);
