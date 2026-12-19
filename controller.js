(function (Model, View) {
  if (!Model || !View) {
    alert('Erro ao carregar módulos MVC do TheraPlay. Recarregue a página.');
    return;
  }

  const videoEl = document.getElementById('cameraVideo');
  const inputPatientEl = document.getElementById('inputPatient');

  const aiInputCanvas = document.createElement('canvas');
  aiInputCanvas.width = 320;
  aiInputCanvas.height = 180;
  const aiInputCtx = aiInputCanvas.getContext('2d', { alpha: false });

  function deviceProfileEnv() {
    let pointerCoarse = false;
    try {
      pointerCoarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    } catch (e) {}
    return {
      width: window.innerWidth || (window.screen && window.screen.width) || 1280,
      height: window.innerHeight || (window.screen && window.screen.height) || 800,
      maxTouchPoints: navigator.maxTouchPoints || 0,
      pointerCoarse,
      hardwareConcurrency: navigator.hardwareConcurrency || 0,
      deviceMemory: navigator.deviceMemory || 0,
      qualityMode: Model.state.qualityMode,
      manualLightweight: !!(Model.state.therapistConfig && Model.state.therapistConfig.lightweight)
    };
  }
  function refreshDeviceProfile(preserveQuality = false) {
    const profile = Model.applyDeviceProfile(deviceProfileEnv(), {
      preserveQuality,
      initial: true
    });
    return profile;
  }

  let poseInstance = null;
  let poseInitialized = false;
  let poseOptionsKey = '';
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
  let arenaCalibrationWatchdog = null;
  let wakeLock = null;

  // A5 (auditoria): geração da sessão. Incrementada a cada parada/início;
  // loops de IA/renderização de uma geração antiga abortam em vez de
  // sobreviver e disputar a câmera/estado com a sessão nova.
  let sessionEpoch = 0;

  let aiSendEmaMs = 0;
  let lastAiVideoTime = -1;
  let renderFrameCount = 0;
  let lastPerfUpdate = performance.now();
  let lastWaveHudUpdate = 0;
  let lastRenderFrameAt = 0;
  let lastRenderWorkMs = 0;
  let currentFramePresented = false;
  let waveCompleteFinishTimer = null;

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

  // =========================================================================
  // PROTEÇÃO DA GRAVAÇÃO (defeito relatado em 2026-12-08: a gravação
  // parava sozinha em ~8 segundos e as terapias eram perdidas)
  // Causas corrigidas:
  //  1) resizeCanvas mudava o tamanho do canvas no meio da gravação
  //     (ver guarda em view.js) — o codificador encerrava o vídeo.
  //  2) O gravador não tinha onerror/onstop de emergência: se parasse
  //     sozinho, o app seguia exibindo REC e, ao encerrar, os pedaços
  //     já gravados eram DESCARTADOS em silêncio.
  // Agora: parada inesperada → alerta visível na hora + reinício
  // automático aproveitando os pedaços já gravados; um vigilante de 1s
  // confere se o gravador está vivo durante todo o jogo; e ao encerrar,
  // mesmo com o gravador já inativo, o que foi gravado é salvo.
  // =========================================================================
  let recordingShouldBeActive = false;
  let recorderWatchdog = null;
  let recAlertHideTimer = null;

  function showRecordingAlert(show, failed) {
    const el = document.getElementById('hudRecAlert');
    if (!el) return;
    if (recAlertHideTimer) { clearTimeout(recAlertHideTimer); recAlertHideTimer = null; }
    if (show) {
      el.textContent = failed
        ? '⚠ GRAVAÇÃO FALHOU — VERIFIQUE'
        : '⚠ GRAVAÇÃO INTERROMPIDA — REINICIANDO';
      el.classList.remove('hidden');
    } else {
      // Some 4s depois da retomada: o terapeuta viu o aviso, sem poluir a tela.
      recAlertHideTimer = setTimeout(() => el.classList.add('hidden'), 4000);
    }
  }

  function createAndStartRecorder() {
    const profile = Model.currentDeviceProfile();
    const recording = Model.recordingSettingsFor(profile);
    const stream = View.getCanvasStream(recording.fps);
    if (!stream || typeof MediaRecorder === 'undefined') return false;
    try {
      recorderMimeType = getSupportedVideoMimeType();
      const bitrate = recording.bitrate;
      Model.state.perf.recordingLabel = `${recording.fps} fps`;
      const options = recorderMimeType
        ? { mimeType: recorderMimeType, videoBitsPerSecond: bitrate }
        : { videoBitsPerSecond: bitrate };

      const rec = new MediaRecorder(stream, options);
      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordedChunks.push(ev.data);
        }
      };
      rec.onerror = () => {
        if (recordingShouldBeActive && mediaRecorder === rec) {
          handleUnexpectedRecorderStop();
        }
      };
      rec.onstop = () => {
        // Parada pedida pelo app já desligou recordingShouldBeActive
        // antes (ver stopCanvasRecordingAsync); se ainda está ligada,
        // foi parada sozinha → tratar como interrupção.
        if (recordingShouldBeActive && mediaRecorder === rec) {
          handleUnexpectedRecorderStop();
        }
      };
      const track = stream.getVideoTracks && stream.getVideoTracks()[0];
      if (track) {
        track.addEventListener('ended', () => {
          if (recordingShouldBeActive && mediaRecorder === rec) {
            handleUnexpectedRecorderStop();
          }
        });
      }
      mediaRecorder = rec;
      rec.start(500);
      Model.state.isRecording = true;
      return true;
    } catch (e) {
      return false;
    }
  }

  function handleUnexpectedRecorderStop() {
    if (!recordingShouldBeActive) return;
    // Aposenta o gravador que falhou sem disparar os próprios eventos
    // de novo (onstop/onerror desligados antes do stop): o stop ainda
    // entrega o último pedaço via ondataavailable, que é aproveitado.
    const old = mediaRecorder;
    mediaRecorder = null;
    if (old) {
      old.onstop = null;
      old.onerror = null;
      try {
        if (old.state !== 'inactive') old.stop();
      } catch (e) {}
    }
    Model.state.isRecording = false;
    showRecordingAlert(true, false);
    View.updateSessionHud(Model.state);
    // Reinício imediato, SEM zerar recordedChunks: os pedaços da mesma
    // sessão continuam sendo aproveitados no vídeo final.
    if (createAndStartRecorder()) {
      showRecordingAlert(false, false);
      View.updateSessionHud(Model.state);
    } else {
      showRecordingAlert(true, true);
    }
  }

  function startRecorderWatchdog() {
    if (recorderWatchdog) clearInterval(recorderWatchdog);
    recorderWatchdog = setInterval(() => {
      if (!recordingShouldBeActive) return;
      if (Model.state.phase !== 'playing') return;
      if (!mediaRecorder || mediaRecorder.state !== 'recording') {
        handleUnexpectedRecorderStop();
      }
    }, 1000);
  }

  function stopRecorderWatchdog() {
    if (recorderWatchdog) { clearInterval(recorderWatchdog); recorderWatchdog = null; }
  }

  function startCanvasRecording() {
    if (!Model.state.recordSession) return;
    recordedChunks = [];
    recordingShouldBeActive = true;
    if (!createAndStartRecorder()) {
      // Nunca falhar em silêncio: alerta visível e o vigilante segue
      // tentando a cada segundo enquanto o jogo estiver rodando.
      Model.state.isRecording = false;
      showRecordingAlert(true, true);
    }
    startRecorderWatchdog();
  }

  function assembleRecordedVideo(mimeHint) {
    if (recordedChunks.length === 0) return;
    const finalMime = mimeHint || recorderMimeType || 'video/webm';
    const blob = new Blob(recordedChunks, { type: finalMime });
    Model.setRecordedVideo(blob, finalMime);
  }

  function stopCanvasRecordingAsync(discard = false) {
    return new Promise((resolve) => {
      // Desliga a intenção ANTES de parar: o onstop do gravador não
      // pode interpretar a parada pedida como interrupção.
      recordingShouldBeActive = false;
      stopRecorderWatchdog();
      showRecordingAlert(false, false);
      Model.state.isRecording = false;

      if (!mediaRecorder || mediaRecorder.state === 'inactive') {
        mediaRecorder = null;
        // Correção do defeito: antes, se o gravador já tivesse parado
        // sozinho, este caminho resolvia SEM montar o vídeo — os
        // pedaços gravados eram perdidos em silêncio. Agora salvamos
        // tudo o que foi gravado até a interrupção.
        try {
          if (!discard) assembleRecordedVideo();
        } catch (e) {}
        recordedChunks = [];
        resolve();
        return;
      }

      const rec = mediaRecorder;
      mediaRecorder = null;

      rec.onstop = () => {
        try {
          if (!discard) assembleRecordedVideo(rec.mimeType);
        } catch (e) {} finally {
          recordedChunks = [];
          resolve();
        }
      };

      try {
        rec.stop();
      } catch (e) {
        try {
          if (!discard) assembleRecordedVideo(rec.mimeType);
        } catch (err) {}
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
      // C2 (defesa em profundidade): sem < > e no máximo 40 caracteres.
      Model.state.patientName = inputPatientEl.value.replace(/[<>]/g, '').trim().slice(0, 40) || 'Paciente';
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
    document.querySelectorAll('.adventure-world[data-focus]').forEach(card => {
      card.addEventListener('click', () => {
        if (card.disabled) return;
        Model.state.focusMode = card.dataset.focus;
        View.renderSetupScreen(Model);
        bindFocusCardsEvents();
      });
    });
    document.querySelectorAll('.focus-card').forEach(card => {
      card.addEventListener('click', () => {
        Model.state.focusMode = card.dataset.focus;
        View.renderSetupScreen(Model);
        bindFocusCardsEvents();
      });
    });
  }

  function readTherapistConfigFromPanel() {
    const cfg = Model.state.therapistConfig;
    const val = id => {
      const el = document.getElementById(id);
      return el ? el.value : '';
    };
    const num = (id, fallback, min, max) => {
      const n = parseFloat(val(id));
      return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
    };
    cfg.presentation = ['universal', 'kids', 'arcade'].includes(val('cfgPresentation')) ? val('cfgPresentation') : 'universal';
    const lightweightEl = document.getElementById('cfgLightweight');
    cfg.lightweight = !!(lightweightEl && lightweightEl.checked);
    cfg.position = val('cfgPosition') === 'standing' ? 'standing' : 'seated';
    cfg.side = ['right', 'left', 'bilateral', 'alternating'].includes(val('cfgSide')) ? val('cfgSide') : 'alternating';
    cfg.difficulty = ['easy', 'normal', 'hard'].includes(val('cfgDifficulty')) ? val('cfgDifficulty') : 'normal';
    cfg.arenaProgression = val('cfgArenaProgression') === 'crescente' ? 'crescente' : 'constant';
    const cameraPipEl = document.getElementById('cfgShowCameraPip');
    cfg.showCameraPip = !!(cameraPipEl && cameraPipEl.checked);
    cfg.loadType = val('cfgLoadType') || 'sem carga';
    cfg.loadValue = String(val('cfgLoadValue') || '').replace(/[<>]/g, '').trim().slice(0, 24);
    cfg.sets = Math.round(num('cfgSets', 2, 1, 10));
    cfg.reps = Math.round(num('cfgReps', 8, 1, 30));
    cfg.upSec = num('cfgUpSec', 2, 0.5, 10);
    cfg.holdSec = num('cfgHoldSec', 3, 0.5, 15);
    cfg.downSec = num('cfgDownSec', 3, 0.5, 10);
    cfg.restSec = num('cfgRestSec', 30, 0, 180);
    return cfg;
  }

  [
    'cfgPresentation', 'cfgLightweight', 'cfgShowCameraPip', 'cfgPosition', 'cfgSide', 'cfgDifficulty', 'cfgArenaProgression',
    'cfgLoadType', 'cfgLoadValue', 'cfgSets', 'cfgReps',
    'cfgUpSec', 'cfgHoldSec', 'cfgDownSec', 'cfgRestSec'
  ].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('change', readTherapistConfigFromPanel);
    el.addEventListener('input', readTherapistConfigFromPanel);
  });


  function scheduleFinishAfterWaveComplete() {
    if (waveCompleteFinishTimer) return;
    waveCompleteFinishTimer = setTimeout(() => {
      waveCompleteFinishTimer = null;
      if (Model.state.phase === 'playing' && Model.state.wave1 &&
          Model.state.wave1.phase === 'complete') {
        finishSession(false);
      }
    }, 1800);
  }

  function syncTherapistConfirmButton() {
    const area = document.getElementById('therapistConfirmArea');
    if (!area) return;
    const show = Model.state.focusMode === 'forearm_rotation' &&
      Model.state.phase === 'playing' &&
      Model.state.wave1 &&
      Model.state.wave1.phase === 'awaiting_confirmation';
    area.classList.toggle('hidden', !show);
  }

  document.getElementById('btnConfirmTherapist').addEventListener('click', () => {
    const dim = View.getCanvasDimensions();
    const events = Model.confirmWave1Therapist(dim.w, dim.h, performance.now());
    if (events.length) {
      View.playTone(Model.state.audioEnabled, [620, 880], 'sine', 0.05, 0.12);
      View.updateSessionHud(Model.state);
      if (events.some(ev => ev.type === 'complete')) scheduleFinishAfterWaveComplete();
    }
    syncTherapistConfirmButton();
  });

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

  // Gravação ligada por padrão (comportamento original, restaurado a
  // pedido do Ueslei): o TCLE é assinado no papel, fora do app, para
  // todos os pacientes — sem confirmação nem trava a cada sessão.
  // Aqui apenas sincronizamos o estado com a checkbox dos Ajustes.
  function syncRecordingSettingFromCheckbox() {
    const chk = document.getElementById('chkRecordSession');
    if (chk) Model.state.recordSession = chk.checked;
    return Model.state.recordSession;
  }

  function closeSettingsModal() {
    syncRecordingSettingFromCheckbox();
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
    refreshDeviceProfile(true);
    // Mudança relevante de configuração: a varredura pode provar de novo
    // um degrau que tinha sido reprovado na sessão.
    if (typeof Model.noteFrameBudgetContextChange === 'function') {
      Model.noteFrameBudgetContextChange('qualidade manual mudou; varredura pode provar degrau de novo');
    }
    View.updateHardwareLabels(Model.state);
  });

  // =========================================================================
  // CONTROLES DE SESSÃO, CALIBRAÇÃO, VÍDEO E RELATÓRIO
  // =========================================================================
  // Rede de segurança do clique de início: se algo inesperado falhar
  // antes do try principal do fluxo, o botão é restaurado e o aviso
  // genérico aparece — nunca um clique morto em silêncio.
  function handleStartClick() {
    startSessionFlow().catch(() => {
      isStartingArena = false;
      stopCameraStreamSafe();
      View.setLoadingVisible(false);
      View.setStartButtonsBusy(false);
      View.showScreen('screen-setup');
      updateFullscreenDockUi();
      const msg = describeCameraError(null);
      View.showCameraError(msg.title, msg.text);
    });
  }

  document.getElementById('btnStartSession').addEventListener('click', handleStartClick);
  document.getElementById('btnRestartSame').addEventListener('click', handleStartClick);

  document.getElementById('btnCancelLoading').addEventListener('click', () => {
    cancelRequested = true;
    isStartingArena = false;
    stopCameraStreamSafe();
    View.setLoadingVisible(false);
    View.setStartButtonsBusy(false);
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

  document.getElementById('btnArenaRetry').addEventListener('click', () => {
    const st = Model.state;
    if (st.phase !== 'playing' || st.focusMode !== 'arena_balls' || !st.wave1 || !st.wave1.arenaOutcome) return;
    const dim = View.getCanvasDimensions();
    Model.restartArenaJourney(dim.w, dim.h, performance.now());
    View.updateArenaOutcome(st);
    View.updateSessionHud(st);
    View.playTone(st.audioEnabled, [440, 659.25], 'sine', 0.06, 0.12);
  });

  document.getElementById('btnArenaFinish').addEventListener('click', () => finishSession(false));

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
    // Alpha: com os relatórios desligados, o histórico fica inacessível
    // (os dados salvos no aparelho são preservados, só não abrem).
    if (!Model.REPORTS_ENABLED) return;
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
  // RELATÓRIOS NA ALPHA (interruptor único: Model.REPORTS_ENABLED)
  // Desligado: a tela de encerramento vira a tela do PACIENTE — pontuação
  // grande em primeiro plano (scoreHeroCard), sem nenhum número técnico —
  // e somem os pontos de entrada de relatório/histórico. No lugar do
  // relatório fica só o botão discreto "📋 Relatório (em breve)".
  // Religado (true): esta função devolve a tela técnica original na
  // abertura e os caminhos de relatório/histórico voltam a funcionar
  // sem nenhuma outra mudança.
  // =========================================================================
  function applyReportsSwitchUi() {
    const enabled = !!Model.REPORTS_ENABLED;
    const toggle = (id, show) => {
      const el = document.getElementById(id);
      if (el) el.classList.toggle('hidden', !show);
    };
    // Pontos de entrada do relatório/histórico (só com relatórios ligados)
    toggle('btnHomeHistory', enabled);
    toggle('btnReportHistory', enabled);
    toggle('reportCard', enabled);
    toggle('sessionStatsGrid', enabled);
    toggle('symmetryCard', enabled);
    // Tela do paciente + botão "em breve" (só com relatórios desligados)
    toggle('scoreHeroCard', !enabled);
    toggle('reportComingSoonArea', !enabled);
    // Título da tela de encerramento acompanha o público da tela
    const titleEl = document.getElementById('reportScreenTitle');
    if (titleEl) {
      titleEl.textContent = enabled
        ? 'Indicadores Biomecânicos e Visomotores'
        : 'Resultado da Sessão';
    }
    if (!enabled) {
      const modal = document.getElementById('historyModal');
      if (modal) modal.classList.add('hidden');
    }
  }
  applyReportsSwitchUi();

  // Botão discreto "📋 Relatório (em breve)": por enquanto só mostra o
  // avisinho. FASE FUTURA (REPORTS_ENABLED = true): este é o botão que
  // passará a abrir o relatório completo do terapeuta — trocar o
  // comportamento deste listener pelo de abertura do relatório.
  document.getElementById('btnReportComingSoon').addEventListener('click', () => {
    const hint = document.getElementById('reportComingSoonHint');
    if (hint) hint.classList.toggle('hidden');
  });

  // =========================================================================
  // HARDWARE, CÂMERA HD E MEDIAPIPE POSE FULL
  // =========================================================================
  function stopCameraStreamSafe() {
    // A5: captura o stream a parar numa variável local e desvincula na
    // hora. O release adiado (90 ms) NÃO pode ler a global depois — se uma
    // nova sessão começar na janela, ele pararia o stream novo.
    const streamToStop = mediaStream;
    mediaStream = null;

    const release = () => {
      try {
        if (streamToStop) {
          streamToStop.getTracks().forEach(t => {
            try { t.stop(); } catch (e) {}
          });
        }
        if (videoEl && videoEl.srcObject === streamToStop) {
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
    // Rede de segurança da gravação: nenhuma parada de hardware pode
    // deixar o vigilante achando que a gravação deveria estar ativa.
    recordingShouldBeActive = false;
    stopRecorderWatchdog();
    sessionEpoch += 1;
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
    if (arenaCalibrationWatchdog) {
      clearTimeout(arenaCalibrationWatchdog);
      arenaCalibrationWatchdog = null;
    }
    stopCameraStreamSafe();
    releaseWakeLock();
    View.setArenaHudMode('none');
    updateFullscreenDockUi();
  }

  // getUserMedia com prazo: em aparelho sem câmera (ou com a câmera
  // travada por outro app) o pedido pode NUNCA responder — sem prazo, o
  // clique morria em silêncio, sem mensagem nenhuma na tela.
  function getUserMediaWithTimeout(constraints, timeoutMs) {
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      const e = new Error('Este aparelho ou navegador não oferece acesso à câmera.');
      e.name = 'NotSupportedError';
      return Promise.reject(e);
    }
    let timer = null;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        const e = new Error('A câmera demorou demais para responder.');
        e.name = 'CameraTimeoutError';
        reject(e);
      }, timeoutMs);
    });
    return Promise.race([navigator.mediaDevices.getUserMedia(constraints), timeout])
      .finally(() => clearTimeout(timer));
  }

  // Traduz o erro técnico da câmera para título + orientação em linguagem
  // simples, exibidos na própria tela (View.showCameraError).
  function describeCameraError(err) {
    const name = (err && err.name) || '';
    const text = (err && err.message) || '';
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      return {
        title: 'Permissão da câmera negada',
        text: 'O navegador não teve permissão para usar a câmera. Toque no cadeado (ou nas configurações do navegador), permita o acesso à câmera para este site e toque no botão de novo.'
      };
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'NotSupportedError' || name === 'OverconstrainedError') {
      return {
        title: 'Nenhuma câmera encontrada',
        text: 'Não encontrei uma câmera neste aparelho. O TheraPlay precisa da câmera para rastrear o corpo e jogar. Confira se o aparelho tem câmera funcionando e toque no botão de novo.'
      };
    }
    if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') {
      return {
        title: 'A câmera está ocupada',
        text: 'Outro aplicativo está usando a câmera agora. Feche os apps que usam a câmera (chamada de vídeo, aplicativo de câmera, outro jogo) e toque no botão de novo.'
      };
    }
    if (name === 'CameraTimeoutError' || text.includes('Tempo esgotado')) {
      return {
        title: 'A câmera não respondeu',
        text: 'A câmera demorou demais para ligar. Feche outros apps que usam a câmera, confira se ela não está aberta em outra aba do navegador e toque no botão de novo.'
      };
    }
    if (text.includes('MediaPipe') || text.includes('internet')) {
      return {
        title: 'O rastreamento não carregou',
        text: 'A câmera abriu, mas a parte que rastreia o corpo não conseguiu carregar — ela precisa de internet. Confira a conexão, recarregue a página e toque no botão de novo.'
      };
    }
    return {
      title: 'Não foi possível abrir a câmera',
      text: 'Algo deu errado ao iniciar a câmera. Confira se nenhum outro app está usando a câmera e toque no botão de novo. Se continuar, feche e abra o TheraPlay.'
    };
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
    // Entrada menor para o reconhecimento devolver leituras mais frequentes.
    // Celular/tablet já nascem em 256 px; só caem para 224 px se a leitura
    // estiver demorando de verdade, para não perder mãos/pés à toa.
    const qualityLevel = Model.state.adaptiveQuality ? Model.state.adaptiveQuality.level || 0 : 0;
    const targetWidth = Model.aiInputWidthFor(Model.currentDeviceProfile(), aiSendEmaMs, qualityLevel);
    const targetHeight = Math.max(144, Math.round(targetWidth / aspect));
    // Não redimensionar a cada leitura: trocar width/height limpa e
    // realoca o canvas, roubando tempo justamente do rastreio.
    if (aiInputCanvas.width !== targetWidth || aiInputCanvas.height !== targetHeight) {
      aiInputCanvas.width = targetWidth;
      aiInputCanvas.height = targetHeight;
      Model.state.perf.aiInputRes = `${aiInputCanvas.width}×${aiInputCanvas.height}`;
    }
    aiInputCtx.drawImage(videoEl, 0, 0, aiInputCanvas.width, aiInputCanvas.height);
  }

  async function ensureMediaPipeReady() {
    if (typeof Pose === 'undefined') {
      throw new Error('Biblioteca MediaPipe não carregou. Verifique a internet e recarregue.');
    }
    const profile = Model.currentDeviceProfile();
    const isArena = Model.state.focusMode === 'arena_balls';
    const modelComplexity = isArena ? profile.modelComplexityArena : profile.modelComplexityUpper;
    const smoothLandmarks = isArena ? profile.smoothLandmarksArena : profile.smoothLandmarksUpper;
    const nextPoseOptionsKey = `${modelComplexity}:${smoothLandmarks ? 1 : 0}`;
    if (poseInstance && poseOptionsKey && poseOptionsKey !== nextPoseOptionsKey) {
      // Trocar lite/completo na mesma página: recria o rastreador em vez de
      // confiar que o grafo antigo troca de modelo no meio do caminho.
      try {
        if (typeof poseInstance.close === 'function') poseInstance.close();
      } catch (e) {}
      poseInstance = null;
      poseInitialized = false;
    }
    if (!poseInstance) {
      poseInstance = new Pose({
        // A3: WASM/modelos são carregados por esta URL em tempo de execução
        // (a API do MediaPipe não aceita SRI para esses arquivos). O script
        // principal pose.js, fixado na mesma versão, tem SRI no index.html.
        locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/pose@0.5.1675469404/${file}`
      });
      poseInstance.onResults((results) => {
        if (Model.state.phase !== 'calibrating' && Model.state.phase !== 'playing') return;
        Model.updateSmoothedLandmarks(results.poseLandmarks);
      });
    }
    // Arena em celular/tablet usa modelo lite e sem suavização dupla;
    // Onda 1/MMSS mantém modelo completo, porque ali a leitura fina da
    // mão/ombro pesa mais que o ganho de velocidade.
    Model.state.poseSmoothingMode = smoothLandmarks ? 'mediapipe' : 'local';
    Model.state.perf.poseModelLabel = modelComplexity === 0
      ? 'Lite (Arena celular/tablet)'
      : 'Completo';
    poseInstance.setOptions({
      modelComplexity,
      smoothLandmarks,
      enableSegmentation: false,
      minDetectionConfidence: modelComplexity === 0 ? 0.45 : 0.50,
      minTrackingConfidence: modelComplexity === 0 ? 0.45 : 0.50
    });
    poseOptionsKey = nextPoseOptionsKey;
    if (!poseInitialized) {
      if (typeof poseInstance.initialize === 'function') await poseInstance.initialize();
      poseInitialized = true;
    }
    drawVideoToAiCanvas();
    await poseInstance.send({ image: aiInputCanvas });
  }

  async function startSessionFlow() {
    if (isStartingArena) return;
    if (window.innerHeight > window.innerWidth) {
      View.showCameraError(
        'Vire o aparelho',
        'O TheraPlay funciona com a tela deitada (na horizontal). Gire o aparelho e toque no botão de novo.'
      );
      return;
    }

    // Retorno imediato do clique: some o erro anterior e os botões de
    // início entram em espera ("Abrindo a câmera..."), para a pessoa
    // saber que o clique funcionou mesmo se a câmera demorar.
    View.hideCameraError();
    View.setStartButtonsBusy(true);

    syncRecordingSettingFromCheckbox();
    Model.state.projectorMode = document.getElementById('chkProjector').checked;
    Model.state.mirror = document.getElementById('chkMirror').checked;
    Model.state.audioEnabled = document.getElementById('chkAudio').checked;
    cancelRequested = false;
    isFinishing = false;
    isStartingArena = true;

    readTherapistConfigFromPanel();
    const profile = refreshDeviceProfile(false);
    const camW = profile.cameraWidth;
    const camH = profile.cameraHeight;

    Model.state.perf.configuredQuality = `${profile.label} • degrau 0/${profile.frameBudgetCeiling} • meta 60 fps (${camW}×${camH})`;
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
        stream = await getUserMediaWithTimeout({
          video: {
            facingMode: { ideal: Model.state.cameraFacing },
            width: { ideal: camW },
            height: { ideal: camH },
            frameRate: { ideal: profile.cameraFrameRate || 30, max: profile.cameraFrameRate || 30 }
          },
          audio: false
        }, 15000);
      } catch (e) {
        // Permissão negada ou ausência de câmera não se resolvem com nova
        // tentativa automática — sobem direto para a mensagem na tela.
        if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError' ||
                  e.name === 'NotFoundError' || e.name === 'DevicesNotFoundError' ||
                  e.name === 'NotSupportedError')) {
          throw e;
        }
        stream = await getUserMediaWithTimeout({
          video: {
            facingMode: { ideal: Model.state.cameraFacing },
            width: { max: camW },
            height: { max: camH },
            frameRate: { max: profile.cameraFrameRate || 30 }
          },
          audio: false
        }, 12000);
      }

      if (cancelRequested) {
        stream.getTracks().forEach(t => t.stop());
        isStartingArena = false;
        View.setStartButtonsBusy(false);
        updateFullscreenDockUi();
        return;
      }

      mediaStream = stream;
      videoEl.srcObject = stream;
      await videoEl.play();

      View.updateLoadingUi('Estabilizando Vídeo...', 'Passo 2/3: Sincronizando imagem da câmera...', 55);
      await waitForValidVideoFrame(10000);

      const trackSettings = stream.getVideoTracks && stream.getVideoTracks()[0] &&
        typeof stream.getVideoTracks()[0].getSettings === 'function'
        ? stream.getVideoTracks()[0].getSettings()
        : null;
      Model.state.perf.actualCameraRes = `${videoEl.videoWidth}×${videoEl.videoHeight}` +
        (trackSettings && trackSettings.frameRate ? ` @ ${Math.round(trackSettings.frameRate)} fps` : '');

      View.updateLoadingUi('Carregando IA Motora...', 'Passo 3/3: Preparando rastreio...', 82);
      await ensureMediaPipeReady();
      if (cancelRequested) {
        isStartingArena = false;
        View.setStartButtonsBusy(false);
        updateFullscreenDockUi();
        return;
      }

      View.updateLoadingUi('Sensor Pronto!', 'Iniciando enquadramento...', 100);
      setTimeout(() => {
        isStartingArena = false;
        View.setStartButtonsBusy(false);
        View.setLoadingVisible(false);
        beginCalibrationPhase();
      }, 150);
    } catch (err) {
      isStartingArena = false;
      stopCameraStreamSafe();
      View.setLoadingVisible(false);
      View.setStartButtonsBusy(false);
      View.showScreen('screen-setup');
      updateFullscreenDockUi();
      // Cancelamento pelo botão "cancelar" já tratou a tela — sem aviso.
      // Todo o resto vira mensagem visível na tela, com orientação do que
      // fazer (antes era só um alert fácil de perder, ou silêncio total
      // quando o pedido de câmera nem respondia).
      if (!cancelRequested) {
        const msg = describeCameraError(err);
        View.showCameraError(msg.title, msg.text);
      }
    }
  }

  // =========================================================================
  // FASE 1: CALIBRAÇÃO (5 ETAPAS MMSS OU RASTREIO BÁSICO CORPO INTEIRO)
  // =========================================================================
  function beginCalibrationPhase() {
    // A5: nova geração de sessão — qualquer loop antigo que ainda esteja
    // aguardando algo aborta na próxima checagem de época.
    sessionEpoch += 1;
    const epoch = sessionEpoch;
    const st = Model.state;
    st.phase = 'calibrating';
    // Estado da sessão anterior não pode contaminar a calibração nova.
    // Era uma rota real de congelamento: wave1 antigo fazia o feedback
    // das mãos rodar antes da gameplay e um erro ali matava o loop.
    st.wave1 = null;
    st.renderErrorCount = 0;
    st.lastRenderError = '';
    st.smoothedLandmarks = null;
    st.calibStepIndex = 1;
    st.calibHoldStart = 0;
    st.calibrationStartedAt = performance.now();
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
        ? (st.focusMode === 'arena_balls'
          ? (st.therapistConfig && st.therapistConfig.position === 'standing'
            ? 'Afaste até aparecer o corpo todo: cabeça, tronco, quadril, joelhos e pés.'
            : 'Enquadre o corpo sentado: cabeça, tronco, quadril, mãos e joelhos.')
          : 'Posicione o paciente mostrando cabeça, tronco e membros.')
        : Model.CALIB_STEPS[0].instruction
    };
    st.baseline.calibrated = false;

    isProcessingFrame = false;
    aiSendEmaMs = 0;
    lastAiVideoTime = -1;
    updateFullscreenDockUi();
    View.setArenaHudMode('calibrating');
    View.renderCalibrationBadges(Model);
    View.updateCalibrationProgress(0, st.calibStatus.hint, false);

    requestAnimationFrame(() => {
      if (epoch !== sessionEpoch) return;
      View.resizeCanvas(Model, videoEl);
      if (renderFrameId) cancelAnimationFrame(renderFrameId);
      if (aiLoopTimer) clearTimeout(aiLoopTimer);
      renderLoop(epoch);
      aiLoop(epoch);
    });

    // Saída automática da calibração da Arena: independente do desenho.
    // Se um quadro falhar, a orientação de ~700ms não vira tela morta;
    // em até 950ms o jogo entra mesmo sem rastreio perfeito.
    if (arenaCalibrationWatchdog) clearTimeout(arenaCalibrationWatchdog);
    if (st.segmentMode === 'full_body' && st.focusMode === 'arena_balls') {
      arenaCalibrationWatchdog = setTimeout(() => {
        if (epoch !== sessionEpoch || Model.state.phase !== 'calibrating') return;
        try {
          const dim = View.getCanvasDimensions();
          Model.capturePosturalBaseline('Arena das Bolas — Corpo Todo', dim.w, dim.h);
        } catch (e) {}
        unlockAndStartGameplay();
        if (renderFrameId) cancelAnimationFrame(renderFrameId);
        renderFrameId = requestAnimationFrame(() => renderLoop(epoch));
      }, 950);
    }
  }

  // =========================================================================
  // FASE 2: JOGO COM GRAVAÇÃO E MONITORAMENTO CONTÍNUO
  // =========================================================================
  function unlockAndStartGameplay() {
    const st = Model.state;
    if (st.phase === 'playing') return;
    if (arenaCalibrationWatchdog) {
      clearTimeout(arenaCalibrationWatchdog);
      arenaCalibrationWatchdog = null;
    }
    View.playTone(st.audioEnabled, [440, 659.25], 'sine', 0.09, 0.18);

    readTherapistConfigFromPanel();
    Model.resetSessionState();
    st.phase = 'playing';
    updateFullscreenDockUi();

    View.setArenaHudMode('playing');
    View.updateArenaOutcome(st);
    View.applyProjectorHudStyle(st.projectorMode);

    const dim = View.resizeCanvas(Model, videoEl);
    Model.spawnTarget(dim.w, dim.h);
    startCanvasRecording();
    View.updateSessionHud(st);

    renderFrameCount = 0;
    lastPerfUpdate = performance.now();
    lastRenderFrameAt = 0;
    lastRenderWorkMs = 0;

    if (timerInterval) clearInterval(timerInterval);
    timerInterval = null;
    // Arena NÃO roda por tempo: a meta é pontuação por mapa e quem
    // encerra é o terapeuta. O relógio continua só nos outros jogos.
    if (st.focusMode !== 'arena_balls') {
      timerInterval = setInterval(() => {
        if (Model.state.phase !== 'playing' || Model.state.focusMode === 'arena_balls') return;
        Model.state.remainingSec -= 1;
        View.updateSessionHud(Model.state);
        if (Model.state.remainingSec <= 0) {
          finishSession(false);
        }
      }, 1000);
    }
  }

  async function finishSession(stoppedEarly) {
    if (isFinishing) return;
    const confirmArea = document.getElementById('therapistConfirmArea');
    if (confirmArea) confirmArea.classList.add('hidden');
    const outcomeOverlay = document.getElementById('arenaOutcomeOverlay');
    if (outcomeOverlay) outcomeOverlay.classList.add('hidden');
    isFinishing = true;

    try {
      await stopCanvasRecordingAsync(false);
      stopAllLoopsAndHardware();

      const arenaOutcome = Model.state.wave1 && Model.state.wave1.arenaOutcome;
      if (!stoppedEarly && !arenaOutcome) {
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
  async function aiLoop(epoch) {
    // A5: cadeia de uma geração antiga morre aqui, mesmo que o clearTimeout
    // da parada não a tenha alcançado (ela estava aguardando o pose.send).
    if (epoch !== undefined && epoch !== sessionEpoch) return;
    if (Model.state.phase !== 'calibrating' && Model.state.phase !== 'playing') return;
    const profile = Model.currentDeviceProfile();
    const qualityLevel = Model.state.adaptiveQuality ? Model.state.adaptiveQuality.level || 0 : 0;
    let sendMs = 0;
    // Só uma leitura por vez e sempre do quadro mais novo da câmera:
    // quadro velho não entra em fila; se a câmera ainda não entregou um
    // quadro novo, não gastamos rastreio repetindo a mesma imagem.
    const videoTime = typeof videoEl.currentTime === 'number' ? videoEl.currentTime : -1;
    const hasNewVideoFrame = videoTime < 0 || videoTime !== lastAiVideoTime;
    if (!isProcessingFrame && hasNewVideoFrame && videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
      isProcessingFrame = true;
      lastAiVideoTime = videoTime;
      const t0 = performance.now();
      try {
        drawVideoToAiCanvas();
        await poseInstance.send({ image: aiInputCanvas });
        sendMs = performance.now() - t0;
        aiSendEmaMs = aiSendEmaMs ? aiSendEmaMs * 0.72 + sendMs * 0.28 : sendMs;
        Model.recordAiLatency(sendMs);
      } catch (e) {
        sendMs = performance.now() - t0;
      } finally {
        isProcessingFrame = false;
      }
    } else if (!hasNewVideoFrame) {
      sendMs = 0;
    }
    if (epoch !== undefined && epoch !== sessionEpoch) return;
    if (Model.state.phase === 'calibrating' || Model.state.phase === 'playing') {
      const delay = hasNewVideoFrame
        ? Model.nextAiDelayMs(profile, sendMs, aiSendEmaMs, qualityLevel)
        : Math.max(8, profile.poseMinYieldMs || 10);
      aiLoopTimer = setTimeout(() => aiLoop(epoch), delay);
    }
  }

  function renderLoop(epoch) {
    const workStartedAt = performance.now();
    currentFramePresented = false;
    try {
      renderLoopFrame(epoch);
      if (currentFramePresented) {
        lastRenderWorkMs = Math.max(0, performance.now() - workStartedAt);
      }
    } catch (err) {
      // Um quadro ruim não pode matar calibração nem gameplay. Antes,
      // qualquer exceção antes do requestAnimationFrame final deixava a
      // tela congelada para sempre. Registramos para diagnóstico visível
      // e agendamos o próximo quadro; a cena básica continua.
      const st = Model.state;
      st.renderErrorCount = (st.renderErrorCount || 0) + 1;
      st.lastRenderError = `loop: ${err && err.message ? err.message : err}`;
      if (epoch === sessionEpoch && (st.phase === 'calibrating' || st.phase === 'playing')) {
        renderFrameId = requestAnimationFrame(() => renderLoop(epoch));
      }
    }
  }

  function renderLoopFrame(epoch) {
    const st = Model.state;
    if (epoch !== undefined && epoch !== sessionEpoch) return;
    if (st.phase !== 'calibrating' && st.phase !== 'playing') return;

    const now = performance.now();
    // Relógio de apresentação a 60 Hz: em tela mais rápida, espera o
    // encaixe; em atraso, apresenta uma vez e realinha, sem rajada.
    const pacing = Model.framePacingDecision(now, lastRenderFrameAt);
    if (!pacing.present) {
      renderFrameId = requestAnimationFrame(() => renderLoop(epoch));
      return;
    }
    currentFramePresented = true;
    st.renderDtMs = lastRenderFrameAt ? Math.max(1, Math.min(100, now - lastRenderFrameAt)) : 16.7;
    if (lastRenderFrameAt && typeof Model.recordFrameTime === 'function') {
      Model.recordFrameTime(now - lastRenderFrameAt, now, lastRenderWorkMs);
    }
    lastRenderFrameAt = now;
    renderFrameCount += 1;
    Model.recordPresentedFrame(now, st.lastAiUpdateTime || 0);

    if (now - lastPerfUpdate >= 1000) {
      st.currentFps = renderFrameCount;
      renderFrameCount = 0;
      lastPerfUpdate = now;

      if (st.phase === 'playing') {
        Model.recordFpsSample(st.currentFps);
        st.lowFpsStreak = st.currentFps < 24 ? st.lowFpsStreak + 1 : 0;
        View.updateSessionHud(st);
      }
    }

    // Contato, física e calibração usam a melhor leitura real. A geração
    // de quadros completa só a apresentação do boneco/mãos na View.
    const landmarks = st.smoothedLandmarks;
    const personDetected = !!(landmarks && landmarks.length > 0 && (now - st.lastAiUpdateTime < 1500));

    // CALIBRAÇÃO
    if (st.phase === 'calibrating') {
      const evalRes = Model.evaluateSequentialCalibration(personDetected ? landmarks : null);
      View.renderArenaFrame(Model, videoEl, personDetected, null);

      // Calibração rápida de Corpo Inteiro. Na Arena é só orientação:
      // entra em menos de 1s mesmo com corpo parcial, porque o jogo não
      // pode travar esperando enquadramento perfeito.
      if (st.segmentMode === 'full_body') {
        View.renderCalibrationBadges(Model);
        if (st.focusMode === 'arena_balls') {
          const elapsed = now - (st.calibrationStartedAt || now);
          const pct = Math.min(100, Math.round((elapsed / 700) * 100));
          View.updateCalibrationProgress(pct, evalRes.hint, true);
          if (elapsed >= 700) {
            const dim = View.getCanvasDimensions();
            Model.capturePosturalBaseline('Arena das Bolas — Corpo Todo', dim.w, dim.h);
            View.playTone(st.audioEnabled, [523.25, 659.25, 880], 'sine', 0.06, 0.14);
            unlockAndStartGameplay();
            renderFrameId = requestAnimationFrame(() => renderLoop(epoch));
            return;
          }
          renderFrameId = requestAnimationFrame(() => renderLoop(epoch));
          return;
        }
        if (evalRes.stepOk) {
          if (st.calibHoldStart === 0) st.calibHoldStart = now;
          const heldMs = now - st.calibHoldStart;
          const pct = Math.min(100, Math.round((heldMs / 750) * 100));
          View.updateCalibrationProgress(pct, evalRes.hint, true);

          if (heldMs >= 750) {
            const dim = View.getCanvasDimensions();
            Model.capturePosturalBaseline(st.focusMode === 'arena_balls' ? 'Arena das Bolas — Corpo Todo' : 'Rastreio Básico Corpo Inteiro (Cabeça, Tronco e Membros)', dim.w, dim.h);
            View.playTone(st.audioEnabled, [523.25, 659.25, 880], 'sine', 0.06, 0.14);
            unlockAndStartGameplay();
            renderFrameId = requestAnimationFrame(() => renderLoop(epoch));
            return;
          }
        } else {
          st.calibHoldStart = 0;
          View.updateCalibrationProgress(0, evalRes.hint, false);
        }
        renderFrameId = requestAnimationFrame(() => renderLoop(epoch));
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
            renderFrameId = requestAnimationFrame(() => renderLoop(epoch));
            return;
          }
        }
      } else {
        st.calibHoldStart = 0;
        st.calibAnchor = null;
        View.updateCalibrationProgress(basePct, evalRes.hint, false);
      }

      renderFrameId = requestAnimationFrame(() => renderLoop(epoch));
      return;
    }

    const dim = View.getCanvasDimensions();

    // JOGO ATIVO: DESLOCAMENTO LATERAL ANTIGO (standby, sem reativar o
    // ritmo rápido que lagou). A Arena também é corpo todo, mas segue pelo
    // caminho das bolas/mãos abaixo, sem metade vermelha.
    if (st.segmentMode === 'full_body' && st.focusMode !== 'arena_balls') {
      if (personDetected) {
        const zoneRes = Model.evaluateFullBodyZonePosition(landmarks, dim.w);
        if (zoneRes && zoneRes.status === 'zone_cleared') {
          View.playTone(st.audioEnabled, [620, 880], 'sine', 0.05, 0.12);
          View.updateSessionHud(st);
        }
      }
      View.renderArenaFrame(Model, videoEl, personDetected, null);
      renderFrameId = requestAnimationFrame(() => renderLoop(epoch));
      return;
    }

    // JOGO ATIVO: ARENA CORPO TODO OU MEMBROS SUPERIORES
    if (personDetected && st.segmentMode === 'upper_body') {
      Model.evaluateLivePosturalCompensations(landmarks);
    }

    const isWaveGame = typeof Model.isWave1Mode === 'function' &&
      Model.isWave1Mode() && st.focusMode !== 'treasure_midline';
    if (isWaveGame) {
      const events = Model.updateWave1Game(personDetected ? landmarks : null, dim.w, dim.h, now);
      events.forEach(ev => {
        if (ev.type === 'score' || ev.type === 'complete') {
          View.playTone(st.audioEnabled, [620, 880], 'sine', 0.05, 0.12);
          if (ev.type === 'complete') scheduleFinishAfterWaveComplete();
        } else if (ev.type === 'arena_rebound') {
          View.playTone(st.audioEnabled, [330, 494], 'triangle', 0.045, 0.10);
        } else if (ev.type === 'arena_life_lost') {
          View.playTone(st.audioEnabled, [330, 262], 'sine', 0.07, 0.12);
          View.updateSessionHud(st);
        } else if (ev.type === 'arena_missed') {
          View.playTone(st.audioEnabled, [392, 330], 'sine', 0.05, 0.09);
        } else if (ev.type === 'arena_wall_miss') {
          View.playTone(st.audioEnabled, [247], 'sine', 0.035, 0.07);
        } else if (ev.type === 'arena_defeat') {
          View.playTone(st.audioEnabled, [392, 330, 262], 'sine', 0.08, 0.18);
          View.updateSessionHud(st);
          View.updateArenaOutcome(st);
        } else if (ev.type === 'arena_victory') {
          View.playTone(st.audioEnabled, [523.25, 659.25, 783.99, 1046.5], 'triangle', 0.09, 0.22);
          View.updateSessionHud(st);
          View.updateArenaOutcome(st);
        } else if (ev.type === 'phase' && (ev.phase === 'arena_map_clear' || ev.phase === 'arena_phase_clear')) {
          View.playTone(st.audioEnabled, [523, 659, 784], 'triangle', 0.07, 0.16);
        } else if (ev.type === 'gentle') {
          View.playTone(st.audioEnabled, [300, 260], 'sine', 0.07, 0.10);
        } else if (ev.type === 'phase' && st.focusMode === 'statue') {
          View.playTone(st.audioEnabled, ev.phase === 'freeze' ? [392, 330] : [523, 659], 'triangle', 0.08, 0.16);
        } else if (ev.type === 'confirm-ready') {
          View.playTone(st.audioEnabled, [880], 'sine', 0.08, 0.14);
        }
      });
      if (events.length || now - lastWaveHudUpdate > 500) {
        lastWaveHudUpdate = now;
        View.updateSessionHud(st);
        syncTherapistConfirmButton();
      }
    }

    let actionHandledThisFrame = false;

    View.renderArenaFrame(Model, videoEl, personDetected, (eff, axisX, hitPad) => {
      if (isWaveGame || actionHandledThisFrame || !st.target) return;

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

    renderFrameId = requestAnimationFrame(() => renderLoop(epoch));
  }

  window.addEventListener('resize', () => {
    // Degrau que exige resize vale na próxima calibração/sessão. Durante
    // a partida (e principalmente gravando), o canvas não muda de tamanho.
    if (Model.state.phase === 'calibrating') {
      View.resizeCanvas(Model, videoEl);
    }
  });

  // =========================================================================
  // INICIALIZAÇÃO
  // =========================================================================
  refreshDeviceProfile(false);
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
