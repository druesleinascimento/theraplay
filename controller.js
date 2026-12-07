(function (Model, View) {
  if (!Model || !View) {
    alert('Erro ao carregar módulos MVC do TheraPlay. Recarregue a página.');
    return;
  }

  const videoEl = document.getElementById('cameraVideo');
  const inputPatientEl = document.getElementById('inputPatient');

  const aiInputCanvas = document.createElement('canvas');
  aiInputCanvas.width = 384;
  aiInputCanvas.height = 216;
  const aiInputCtx = aiInputCanvas.getContext('2d', { alpha: false });

  let poseInstance = null;
  let poseInitialized = false;
  let mediaStream = null;
  let mediaRecorder = null;
  let recordedChunks = [];
  let recorderMimeType = '';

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
  // GRAVAÇÃO LOCAL DO CANVAS DA TERAPIA (MediaRecorder)
  // =========================================================================
  function getSupportedVideoMimeType() {
    if (typeof MediaRecorder === 'undefined') return '';
    const candidates = [
      'video/mp4;codecs=avc1',
      'video/mp4',
      'video/webm;codecs=vp9',
      'video/webm;codecs=vp8',
      'video/webm'
    ];
    for (const mime of candidates) {
      try {
        if (MediaRecorder.isTypeSupported(mime)) return mime;
      } catch (e) {}
    }
    return '';
  }

  function startCanvasRecording() {
    if (!Model.state.recordSession) return;
    try {
      const stream = View.getCanvasStream(30);
      if (!stream || typeof MediaRecorder === 'undefined') return;

      recordedChunks = [];
      recorderMimeType = getSupportedVideoMimeType();
      const options = recorderMimeType
        ? { mimeType: recorderMimeType, videoBitsPerSecond: 2500000 }
        : { videoBitsPerSecond: 2500000 };

      mediaRecorder = new MediaRecorder(stream, options);
      mediaRecorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordedChunks.push(ev.data);
        }
      };
      mediaRecorder.start(500);
      Model.state.isRecording = true;
    } catch (e) {
      mediaRecorder = null;
      recordedChunks = [];
      Model.state.isRecording = false;
    }
  }

  function stopCanvasRecordingAsync(discard = false) {
    return new Promise((resolve) => {
      Model.state.isRecording = false;
      if (!mediaRecorder || mediaRecorder.state === 'inactive') {
        mediaRecorder = null;
        if (discard) recordedChunks = [];
        resolve();
        return;
      }

      const rec = mediaRecorder;
      mediaRecorder = null;

      rec.onstop = () => {
        try {
          if (!discard && recordedChunks.length > 0) {
            const finalMime = rec.mimeType || recorderMimeType || 'video/webm';
            const blob = new Blob(recordedChunks, { type: finalMime });
            Model.setRecordedVideo(blob, finalMime);
          }
        } catch (e) {} finally {
          recordedChunks = [];
          resolve();
        }
      };

      try {
        rec.stop();
      } catch (e) {
        recordedChunks = [];
        resolve();
      }
    });
  }

  function triggerVideoDownload() {
    const vid = Model.state.recordedVideo;
    if (!vid || !vid.url) return;
    try {
      const a = document.createElement('a');
      a.href = vid.url;
      a.download = vid.filename || 'TheraPlay_Sessao.webm';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (e) {
      window.open(vid.url, '_blank');
    }
  }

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
      if (card.dataset.locked === 'true' || card.disabled) return;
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

  function openSettingsModal() {
    View.updateHardwareLabels(Model.state);
    document.getElementById('settingsModal').classList.remove('hidden');
  }

  function closeSettingsModal() {
    Model.state.recordSession = document.getElementById('chkRecordSession').checked;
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
  // CONTROLES DE SESSÃO, CALIBRAÇÃO, VÍDEO E RELATÓRIO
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

  document.getElementById('btnCancelCalibration').addEventListener('click', async () => {
    await stopCanvasRecordingAsync(true);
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

  document.getElementById('btnDownloadVideo').addEventListener('click', () => {
    triggerVideoDownload();
    const btn = document.getElementById('btnDownloadVideo');
    if (btn) {
      btn.innerHTML = '<span>✓</span><span>Vídeo Salvo!</span>';
      setTimeout(() => {
        btn.innerHTML = '<span>⬇</span><span>Salvar Vídeo</span>';
      }, 2200);
    }
  });

  document.getElementById('btnToggleVideoPreview').addEventListener('click', () => {
    const wrap = document.getElementById('videoPreviewWrapper');
    const player = document.getElementById('recordedVideoPlayer');
    const btn = document.getElementById('btnToggleVideoPreview');
    if (!wrap || !btn) return;
    const willOpen = wrap.classList.contains('hidden');
    wrap.classList.toggle('hidden', !willOpen);
    btn.textContent = willOpen ? 'Ocultar Vídeo' : 'Assistir Vídeo';
    if (!willOpen && player) {
      player.pause();
    }
  });

  document.getElementById('btnReportHome').addEventListener('click', () => {
    const player = document.getElementById('recordedVideoPlayer');
    if (player) player.pause();
    Model.clearRecordedVideo();
    View.showScreen('screen-home');
    updateFullscreenDockUi();
  });

  document.getElementById('btnChangeSetup').addEventListener('click', () => {
    const player = document.getElementById('recordedVideoPlayer');
    if (player) player.pause();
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

  document.getElementById('btnOpenPerfReport').addEventListener('click', () => {
    const summary = Model.getPerfSummary();
    View.renderPerfModal(summary);
  });

  document.getElementById('btnClosePerfModal').addEventListener('click', () => {
    document.getElementById('perfModal').classList.add('hidden');
  });

  document.getElementById('btnCopyPerfLog').addEventListener('click', () => {
    const summary = Model.getPerfSummary();
    copyTextSafe(summary.logText).then(() => {
      const btn = document.getElementById('btnCopyPerfLog');
      btn.textContent = 'Log Copiado!';
      setTimeout(() => { btn.textContent = 'Copiar Log Técnico'; }, 2000);
    });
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
  // HARDWARE, CÂMERA HD E MEDIAPIPE POSE FULL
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
    Model.state.perf.aiInputRes = `${aiInputCanvas.width}×${aiInputCanvas.height}`;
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
        modelComplexity: 1,
        smoothLandmarks: true,
        enableSegmentation: false,
        minDetectionConfidence: 0.50,
        minTrackingConfidence: 0.50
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

    Model.state.recordSession = document.getElementById('chkRecordSession').checked;
    Model.state.projectorMode = document.getElementById('chkProjector').checked;
    Model.state.mirror = document.getElementById('chkMirror').checked;
    Model.state.audioEnabled = document.getElementById('chkAudio').checked;
    cancelRequested = false;
    isFinishing = false;
    isStartingArena = true;

    const isHd = Model.state.qualityMode === 'hd';
    const camW = isHd ? 1280 : 640;
    const camH = isHd ? 720 : 480;

    Model.state.perf.configuredQuality = isHd ? 'HD Nítido (720p)' : 'Equilibrado (480p)';
    Model.state.perf.cameraFacingLabel = Model.state.cameraFacing === 'user' ? 'Frontal (Selfie)' : 'Traseira (Tripé/TV)';

    View.initAudio();
    await requestAppFullscreen();
    await acquireWakeLock();
    updateFullscreenDockUi();
    View.showScreen('screen-arena');
    View.setLoadingVisible(true);
    View.updateLoadingUi('Iniciando TheraPlay...', `Passo 1/3: Abrindo câmera (${camW}×${camH})...`, 25);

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

      View.updateLoadingUi('Estabilizando Vídeo...', 'Passo 2/3: Sincronizando imagem da câmera...', 55);
      await waitForValidVideoFrame(10000);

      Model.state.perf.actualCameraRes = `${videoEl.videoWidth}×${videoEl.videoHeight}`;

      View.updateLoadingUi('Carregando IA Motora...', 'Passo 3/3: Preparando rastreio...', 82);
      await ensureMediaPipeReady();
      if (cancelRequested) {
        isStartingArena = false;
        updateFullscreenDockUi();
        return;
      }

      View.updateLoadingUi('Sensor Pronto!', 'Iniciando enquadramento...', 100);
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
  // FASE 1: CALIBRAÇÃO (5 ETAPAS MMSS OU RASTREIO BÁSICO CORPO INTEIRO)
  // =========================================================================
  function beginCalibrationPhase() {
    const st = Model.state;
    st.phase = 'calibrating';
    st.smoothedLandmarks = null;
    st.calibStepIndex = 1;
    st.calibHoldStart = 0;
    st.calibAnchor = null;
    st.calibStatus = {
      cervical: false,
      thoracic: false,
      shoulders: false,
      elbows: false,
      hands: false,
      head: false,
      trunk: false,
      limbs: false,
      currentStepOk: false,
      allRequiredOk: false,
      hint: st.segmentMode === 'full_body'
        ? 'Posicione o paciente mostrando cabeça, tronco e membros.'
        : Model.CALIB_STEPS[0].instruction
    };
    st.baseline.calibrated = false;

    isProcessingFrame = false;
    updateFullscreenDockUi();
    View.setArenaHudMode('calibrating');
    View.renderCalibrationBadges(Model);
    View.updateCalibrationProgress(0, st.calibStatus.hint, false);

    requestAnimationFrame(() => {
      View.resizeCanvas(Model, videoEl);
      if (renderFrameId) cancelAnimationFrame(renderFrameId);
      if (aiLoopTimer) clearTimeout(aiLoopTimer);
      renderLoop();
      aiLoop();
    });
  }

  // =========================================================================
  // FASE 2: JOGO COM GRAVAÇÃO E MONITORAMENTO CONTÍNUO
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
    startCanvasRecording();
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

  async function finishSession(stoppedEarly) {
    if (isFinishing) return;
    isFinishing = true;

    try {
      await stopCanvasRecordingAsync(false);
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
        View.renderReportScreen(reportData, Model.state.recordedVideo);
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
  // LOOPS DE IA E RENDERIZAÇÃO SINCRONIZADA
  // =========================================================================
  async function aiLoop() {
    if (Model.state.phase !== 'calibrating' && Model.state.phase !== 'playing') return;
    if (!isProcessingFrame && videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
      isProcessingFrame = true;
      const t0 = performance.now();
      try {
        drawVideoToAiCanvas();
        await poseInstance.send({ image: aiInputCanvas });
        Model.recordAiLatency(performance.now() - t0);
      } catch (e) {} finally {
        isProcessingFrame = false;
      }
    }
    if (Model.state.phase === 'calibrating' || Model.state.phase === 'playing') {
      aiLoopTimer = setTimeout(aiLoop, Model.state.ecoThrottle ? 40 : 22);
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
        Model.recordFpsSample(st.currentFps);
        if (st.currentFps < 24) {
          st.lowFpsStreak += 1;
          if (st.lowFpsStreak >= 3 && !st.ecoThrottle) {
            st.ecoThrottle = true;
            st.perf.ecoActivated = true;
          }
        } else {
          st.lowFpsStreak = 0;
        }
        View.updateSessionHud(st);
      }
    }

    const landmarks = st.smoothedLandmarks;
    const personDetected = !!(landmarks && landmarks.length > 0 && (now - st.lastAiUpdateTime < 1500));

    // CALIBRAÇÃO
    if (st.phase === 'calibrating') {
      const evalRes = Model.evaluateSequentialCalibration(personDetected ? landmarks : null);
      View.renderArenaFrame(Model, videoEl, personDetected, null);

      // Calibração rápida de Corpo Inteiro (Cabeça, Tronco e Membros simultâneos)
      if (st.segmentMode === 'full_body') {
        View.renderCalibrationBadges(Model);
        if (evalRes.stepOk) {
          if (st.calibHoldStart === 0) st.calibHoldStart = now;
          const heldMs = now - st.calibHoldStart;
          const pct = Math.min(100, Math.round((heldMs / 750) * 100));
          View.updateCalibrationProgress(pct, evalRes.hint, true);

          if (heldMs >= 750) {
            const dim = View.getCanvasDimensions();
            Model.capturePosturalBaseline('Rastreio Básico Corpo Inteiro (Cabeça, Tronco e Membros)', dim.w, dim.h);
            View.playTone(st.audioEnabled, [523.25, 659.25, 880], 'sine', 0.06, 0.14);
            unlockAndStartGameplay();
            renderFrameId = requestAnimationFrame(renderLoop);
            return;
          }
        } else {
          st.calibHoldStart = 0;
          View.updateCalibrationProgress(0, evalRes.hint, false);
        }
        renderFrameId = requestAnimationFrame(renderLoop);
        return;
      }

      // Calibração em 5 etapas para Membros Superiores
      const basePct = (st.calibStepIndex - 1) * 20;

      if (evalRes.stepOk && evalRes.anchorPt) {
        if (!st.calibAnchor) {
          st.calibAnchor = { ...evalRes.anchorPt };
          st.calibHoldStart = now;
        } else {
          const drift1 = Math.hypot(evalRes.anchorPt.x1 - st.calibAnchor.x1, evalRes.anchorPt.y1 - st.calibAnchor.y1);
          const drift2 = Math.hypot(evalRes.anchorPt.x2 - st.calibAnchor.x2, evalRes.anchorPt.y2 - st.calibAnchor.y2);
          if (drift1 > 18 || drift2 > 18) {
            st.calibAnchor = { ...evalRes.anchorPt };
            st.calibHoldStart = now;
          }
        }

        const heldMs = now - st.calibHoldStart;
        const stepRatio = Math.min(1, heldMs / st.calibHoldRequiredMs);
        const totalPct = Math.min(100, Math.round(basePct + stepRatio * 20));
        View.updateCalibrationProgress(totalPct, evalRes.hint, true);

        if (heldMs >= st.calibHoldRequiredMs) {
          const allFinished = Model.commitCurrentCalibrationStep(landmarks);
          View.playTone(st.audioEnabled, allFinished ? [523.25, 659.25, 880] : [587.33], 'sine', 0.06, 0.14);
          View.renderCalibrationBadges(Model);

          if (allFinished) {
            unlockAndStartGameplay();
            renderFrameId = requestAnimationFrame(renderLoop);
            return;
          }
        }
      } else {
        st.calibHoldStart = 0;
        st.calibAnchor = null;
        View.updateCalibrationProgress(basePct, evalRes.hint, false);
      }

      renderFrameId = requestAnimationFrame(renderLoop);
      return;
    }

    // JOGO ATIVO: CORPO INTEIRO (METADE VERMELHA VS. ÁREA SEGURA)
    const dim = View.getCanvasDimensions();
    if (st.segmentMode === 'full_body') {
      if (personDetected) {
        const zoneRes = Model.evaluateFullBodyZonePosition(landmarks, dim.w);
        if (zoneRes && zoneRes.status === 'zone_cleared') {
          View.playTone(st.audioEnabled, [620, 880], 'sine', 0.05, 0.12);
          View.updateSessionHud(st);
        }
      }
      View.renderArenaFrame(Model, videoEl, personDetected, null);
      renderFrameId = requestAnimationFrame(renderLoop);
      return;
    }

    // JOGO ATIVO: MEMBROS SUPERIORES
    if (personDetected) {
      Model.evaluateLivePosturalCompensations(landmarks);
    }

    let actionHandledThisFrame = false;

    View.renderArenaFrame(Model, videoEl, personDetected, (eff, axisX, hitPad) => {
      if (actionHandledThisFrame || !st.target) return;

      const res = Model.evaluateEffectorContact(eff, axisX, hitPad, dim.w, dim.h);
      if (!res) return;

      if (res.status === 'hit') {
        actionHandledThisFrame = true;
        View.playTone(st.audioEnabled, [620, 880], 'sine', 0.05, 0.12);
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
    statusBadge.className = 'text-[10px] font-bold px-2.5 py-1 rounded-full bg-emerald-950/90 text-emerald-300 border border-emerald-400/40';
  }
})(window.TheraModel, window.TheraView);
