window.TheraModel = (function () {
  const SESSION_CONFIGS = {
    upper_body: {
      badge: 'Cintura pra Cima (Membros Superiores)',
      calibTitle: 'Trava Postural: Membros Superiores (90°/90°)',
      focusOptions: [
        {
          value: 'midline',
          title: 'Cruzamento de Linha Média (Trava Contralateral)',
          desc: 'Alvo no lado esquerdo exige Mão Direita; alvo no lado direito exige Mão Esquerda.',
          strictLock: true,
          lockLabel: 'TRAVA DE MÃO'
        },
        {
          value: 'upper',
          title: 'Elevação Acima dos Ombros (Alternada)',
          desc: 'Alvos acima da linha biacromial alternando Mão Direita e Mão Esquerda.',
          strictLock: true,
          lockLabel: 'TRAVA DE MÃO'
        },
        {
          value: 'right',
          title: 'Foco Hemicorpo Direito (Exclusivo)',
          desc: 'Valida apenas alcances executados com a Mão Direita.',
          strictLock: true,
          lockLabel: 'SÓ MÃO DIR.'
        },
        {
          value: 'left',
          title: 'Foco Hemicorpo Esquerdo (Exclusivo)',
          desc: 'Valida apenas alcances executados com a Mão Esquerda.',
          strictLock: true,
          lockLabel: 'SÓ MÃO ESQ.'
        },
        {
          value: 'bilateral',
          title: 'Alcance Bilateral Livre',
          desc: 'Alvos superiores livres para qualquer uma das mãos.',
          strictLock: false,
          lockLabel: 'LIVRE'
        }
      ]
    },
    lower_body: {
      badge: 'Cintura pra Baixo (Em breve)',
      calibTitle: 'Trava Postural: Cintura pra Baixo',
      focusOptions: []
    },
    full_body: {
      badge: 'Corpo Inteiro (Em breve)',
      calibTitle: 'Trava Postural: Corpo Inteiro',
      focusOptions: []
    }
  };

  const state = {
    durationSec: 60,
    segmentMode: 'upper_body',
    focusMode: 'midline',
    qualityMode: 'hd',
    cameraFacing: 'user',
    targetScale: 0.098,
    projectorMode: false,
    mirror: true,
    audioEnabled: true,
    patientName: '',

    phase: 'idle',
    remainingSec: 60,

    calibHoldStart: 0,
    calibHoldRequiredMs: 1500,
    calibStatus: {
      head: false,
      sternum: false,
      navel: false,
      rElbow: false,
      lElbow: false,
      rHand: false,
      lHand: false,
      arms90: false,
      allRequiredOk: false,
      hint: ''
    },
    baseline: {
      calibrated: false,
      method: 'Automática',
      shoulderCenterX: 0,
      shoulderCenterY: 0,
      sternumX: 0,
      sternumY: 0,
      navelX: 0,
      navelY: 0,
      shoulderWidthPx: 0,
      hipCenterX: 0,
      hipCenterY: 0,
      kneeCenterY: 0
    },

    score: 0,
    target: null,
    targetSpawnTime: 0,
    targetCount: 0,
    particles: [],
    shockwaves: [],
    floatingTexts: [],
    smoothedLandmarks: null,
    lastAiUpdateTime: 0,

    lastWrongWarnTime: 0,
    wrongLimbBanner: null,

    ecoThrottle: false,
    lowFpsStreak: 0,
    currentFps: 60,
    drawRect: { x: 0, y: 0, w: 640, h: 480 },

    perf: {
      fpsSamples: [],
      minFps: 0,
      maxFps: 0,
      frameDropsBelow30: 0,
      frameDropsBelow24: 0,
      ecoActivated: false,
      configuredQuality: 'HD Nítido (720p)',
      actualCameraRes: '--',
      canvasRenderRes: '--',
      aiInputRes: '384×216',
      aiLatencySamples: [],
      cameraFacingLabel: 'Frontal (Selfie)'
    },

    metrics: {
      reactionTimesAll: [],
      reactionTimesRight: [],
      reactionTimesLeft: [],
      hitsRight: 0,
      hitsLeft: 0,
      hitsUpper: 0,
      hitsLower: 0,
      midlineCrossings: 0,
      wrongLimbAttempts: 0,
      zones: { supEsq: 0, supDir: 0, infEsq: 0, infDir: 0 }
    }
  };

  function updateDrawRect(canvasW, canvasH, videoW, videoH) {
    const vw = videoW || 1280;
    const vh = videoH || 720;
    const vAspect = vw / vh;
    const cAspect = canvasW / canvasH;
    if (cAspect > vAspect) {
      const drawH = canvasW / vAspect;
      state.drawRect = { x: 0, y: (canvasH - drawH) / 2, w: canvasW, h: drawH };
    } else {
      const drawW = canvasH * vAspect;
      state.drawRect = { x: (canvasW - drawW) / 2, y: 0, w: drawW, h: canvasH };
    }
  }

  function toScreenX(normX) {
    const r = state.drawRect;
    return r.x + (state.mirror ? (1 - normX) : normX) * r.w;
  }

  function toScreenY(normY) {
    return state.drawRect.y + normY * state.drawRect.h;
  }

  function getProportionalTargetRadius(canvasW, canvasH) {
    const minDim = Math.min(canvasW, canvasH);
    const boost = state.projectorMode ? 1.12 : 1.0;
    return Math.max(24, Math.round(minDim * state.targetScale * boost));
  }

  function updateSmoothedLandmarks(raw) {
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
        const vis = curr.visibility !== undefined ? curr.visibility : 1;
        // Só atualiza posição se o ponto tiver confiança mínima; caso contrário mantém e atenua visibilidade
        if (vis >= 0.35) {
          const alpha = (i >= 13 && i <= 22) ? 0.58 : 0.45;
          prev.x += (curr.x - prev.x) * alpha;
          prev.y += (curr.y - prev.y) * alpha;
          prev.visibility = prev.visibility * 0.3 + vis * 0.7;
        } else {
          prev.visibility = prev.visibility * 0.75;
        }
      }
    }
    state.lastAiUpdateTime = performance.now();
  }

  function isPointVisible(landmarks, idx, minVis = 0.48) {
    const lm = landmarks[idx];
    if (!lm) return false;
    return (lm.visibility === undefined || lm.visibility >= minVis) &&
      lm.x >= 0.02 && lm.x <= 0.98 && lm.y >= 0.02 && lm.y <= 0.98;
  }

  // Pontos anatômicos superiores ancorados na cintura escapular e cabeça (sem saltos de quadril cortado)
  function getUpperAnatomicalPoints(landmarks) {
    if (!landmarks || landmarks.length === 0) return null;
    const headLm = landmarks[0];
    const lSh = landmarks[11];
    const rSh = landmarks[12];
    const lHip = landmarks[23];
    const rHip = landmarks[24];

    const hasShoulders = isPointVisible(landmarks, 11, 0.48) && isPointVisible(landmarks, 12, 0.48);
    const hasReliableHips = isPointVisible(landmarks, 23, 0.68) && isPointVisible(landmarks, 24, 0.68) &&
      lHip.y <= 0.90 && rHip.y <= 0.90;

    let sternum = null;
    let navel = null;

    if (hasShoulders) {
      const shMidX = (lSh.x + rSh.x) / 2;
      const shMidY = (lSh.y + rSh.y) / 2;
      const shWidth = Math.max(0.08, Math.abs(lSh.x - rSh.x));

      // Linha do esterno: centro do tórax logo abaixo da fúrcula esternal
      const sternumNormY = Math.min(0.94, shMidY + shWidth * 0.24);
      sternum = {
        x: toScreenX(shMidX),
        y: toScreenY(sternumNormY),
        ok: true
      };

      // Umbigo / Barriga: projeção anatômica estável a partir dos ombros (blenda quadril só se muito nítido)
      let navNormX = shMidX;
      let navNormY = shMidY + shWidth * 1.05;

      if (hasReliableHips) {
        const hipMidX = (lHip.x + rHip.x) / 2;
        const hipMidY = (lHip.y + rHip.y) / 2;
        navNormX = shMidX + (hipMidX - shMidX) * 0.72;
        navNormY = navNormY * 0.5 + (shMidY + (hipMidY - shMidY) * 0.72) * 0.5;
      }

      navel = {
        x: toScreenX(navNormX),
        y: toScreenY(Math.min(0.96, navNormY)),
        ok: navNormY <= 0.96
      };
    }

    const head = isPointVisible(landmarks, 0, 0.48)
      ? { x: toScreenX(headLm.x), y: toScreenY(headLm.y), ok: true }
      : null;

    return { head, sternum, navel };
  }

  // Valida separadamente Cotovelo Dir/Esq (abdução ~90°) e Mão Dir/Esq (elevação ~90° acima do cotovelo)
  function evaluateArms90Position(landmarks) {
    const lShOk = isPointVisible(landmarks, 11, 0.48);
    const rShOk = isPointVisible(landmarks, 12, 0.48);
    const lElOk = isPointVisible(landmarks, 13, 0.48);
    const rElOk = isPointVisible(landmarks, 14, 0.48);
    const lWrOk = isPointVisible(landmarks, 15, 0.48);
    const rWrOk = isPointVisible(landmarks, 16, 0.48);

    const lSh = landmarks[11], rSh = landmarks[12];
    const lEl = landmarks[13], rEl = landmarks[14];
    const lWr = landmarks[15], rWr = landmarks[16];

    const shSpan = (lShOk && rShOk) ? Math.max(0.08, Math.abs(lSh.x - rSh.x)) : 0.22;

    const rElbow = rShOk && rElOk && (Math.abs(rEl.y - rSh.y) <= shSpan * 0.90);
    const lElbow = lShOk && lElOk && (Math.abs(lEl.y - lSh.y) <= shSpan * 0.90);

    const rHand = rElOk && rWrOk && (rWr.y < rEl.y - shSpan * 0.12);
    const lHand = lElOk && lWrOk && (lWr.y < lEl.y - shSpan * 0.12);

    let reason = '';
    if (!rElbow || !lElbow) {
      reason = 'Alinhe os cotovelos direito e esquerdo na altura dos ombros (90°).';
    } else if (!rHand || !lHand) {
      reason = 'Eleve as duas mãos acima dos cotovelos (posição mãos ao alto 90°).';
    }

    return {
      ok: rElbow && lElbow && rHand && lHand,
      rElbow,
      lElbow,
      rHand,
      lHand,
      reason
    };
  }

  function evaluatePosturalLock(landmarks) {
    if (!landmarks || landmarks.length === 0) {
      state.calibStatus = {
        head: false,
        sternum: false,
        navel: false,
        rElbow: false,
        lElbow: false,
        rHand: false,
        lHand: false,
        arms90: false,
        allRequiredOk: false,
        hint: 'Posicione o paciente à frente da câmera seguindo os guias na tela.'
      };
      return state.calibStatus;
    }

    const upperPts = getUpperAnatomicalPoints(landmarks);
    const head = Boolean(upperPts && upperPts.head && upperPts.head.ok);
    const sternum = Boolean(upperPts && upperPts.sternum && upperPts.sternum.ok);
    const navel = Boolean(upperPts && upperPts.navel && upperPts.navel.ok);
    const armsCheck = evaluateArms90Position(landmarks);

    const allRequiredOk = head && sternum && navel && armsCheck.ok;

    let hint = '';
    if (!head) hint = 'Enquadre a cabeça no marcador superior.';
    else if (!sternum) hint = 'Alinhe os ombros para detectar a linha do esterno.';
    else if (!navel) hint = 'Afaste um pouco para enquadrar a região do umbigo/barriga.';
    else if (!armsCheck.ok) hint = armsCheck.reason;

    state.calibStatus = {
      head,
      sternum,
      navel,
      rElbow: armsCheck.rElbow,
      lElbow: armsCheck.lElbow,
      rHand: armsCheck.rHand,
      lHand: armsCheck.lHand,
      arms90: armsCheck.ok,
      allRequiredOk,
      hint
    };
    return state.calibStatus;
  }

  function capturePosturalBaseline(methodLabel, canvasW, canvasH) {
    const lm = state.smoothedLandmarks;
    const hasShoulders = lm && lm[11] && lm[12];
    const upperPts = lm ? getUpperAnatomicalPoints(lm) : null;

    const shCenterX = hasShoulders ? (toScreenX(lm[11].x) + toScreenX(lm[12].x)) / 2 : canvasW * 0.5;
    const shCenterY = hasShoulders ? (toScreenY(lm[11].y) + toScreenY(lm[12].y)) / 2 : canvasH * 0.34;

    state.baseline = {
      calibrated: Boolean(hasShoulders),
      method: methodLabel,
      shoulderCenterX: shCenterX,
      shoulderCenterY: shCenterY,
      sternumX: (upperPts && upperPts.sternum) ? upperPts.sternum.x : shCenterX,
      sternumY: (upperPts && upperPts.sternum) ? upperPts.sternum.y : canvasH * 0.42,
      navelX: (upperPts && upperPts.navel) ? upperPts.navel.x : shCenterX,
      navelY: (upperPts && upperPts.navel) ? upperPts.navel.y : canvasH * 0.64,
      shoulderWidthPx: hasShoulders ? Math.round(Math.abs(toScreenX(lm[11].x) - toScreenX(lm[12].x))) : 0,
      hipCenterX: shCenterX,
      hipCenterY: canvasH * 0.68,
      kneeCenterY: canvasH * 0.82
    };
  }

  function resetSessionState() {
    state.score = 0;
    state.targetCount = 0;
    state.particles = [];
    state.shockwaves = [];
    state.floatingTexts = [];
    state.ecoThrottle = false;
    state.lowFpsStreak = 0;
    state.calibHoldStart = 0;
    state.lastWrongWarnTime = 0;
    state.wrongLimbBanner = null;
    state.remainingSec = state.durationSec;

    state.perf.fpsSamples = [];
    state.perf.minFps = 0;
    state.perf.maxFps = 0;
    state.perf.frameDropsBelow30 = 0;
    state.perf.frameDropsBelow24 = 0;
    state.perf.ecoActivated = false;
    state.perf.aiLatencySamples = [];

    state.metrics = {
      reactionTimesAll: [],
      reactionTimesRight: [],
      reactionTimesLeft: [],
      hitsRight: 0,
      hitsLeft: 0,
      hitsUpper: 0,
      hitsLower: 0,
      midlineCrossings: 0,
      wrongLimbAttempts: 0,
      zones: { supEsq: 0, supDir: 0, infEsq: 0, infDir: 0 }
    };
  }

  function recordFpsSample(fps) {
    if (state.phase !== 'playing') return;
    state.perf.fpsSamples.push(fps);
    if (state.perf.minFps === 0 || fps < state.perf.minFps) state.perf.minFps = fps;
    if (fps > state.perf.maxFps) state.perf.maxFps = fps;
    if (fps < 30) state.perf.frameDropsBelow30 += 1;
    if (fps < 24) state.perf.frameDropsBelow24 += 1;
    if (state.ecoThrottle) state.perf.ecoActivated = true;
  }

  function recordAiLatency(ms) {
    if (state.phase !== 'playing') return;
    if (state.perf.aiLatencySamples.length < 600) {
      state.perf.aiLatencySamples.push(Math.round(ms));
    }
  }

  function getPerfSummary() {
    const samples = state.perf.fpsSamples;
    const avgFps = samples.length > 0
      ? Math.round(samples.reduce((a, b) => a + b, 0) / samples.length)
      : state.currentFps;
    const minFps = state.perf.minFps || avgFps;
    const maxFps = state.perf.maxFps || avgFps;
    const avgAiMs = state.perf.aiLatencySamples.length > 0
      ? Math.round(state.perf.aiLatencySamples.reduce((a, b) => a + b, 0) / state.perf.aiLatencySamples.length)
      : 0;

    const statusLabel = (avgFps >= 45 && !state.perf.ecoActivated)
      ? 'Fluido (Sem Downgrade)'
      : (avgFps >= 28 ? 'Estável (Moderado)' : 'Sobrecarga Detectada');

    const logText = [
      'REGISTRO TÉCNICO DE DESEMPENHO — THERAPLAY',
      `Data/Hora: ${new Date().toLocaleString('pt-BR')}`,
      `Status Geral: ${statusLabel}`,
      `FPS Médio: ${avgFps} FPS (Mín: ${minFps} | Máx: ${maxFps})`,
      `Quedas < 30 FPS: ${state.perf.frameDropsBelow30}s | Quedas < 24 FPS: ${state.perf.frameDropsBelow24}s`,
      `Downgrade / Modo Eco Ativado: ${state.perf.ecoActivated ? 'SIM' : 'NÃO'}`,
      `Qualidade Configurada: ${state.perf.configuredQuality}`,
      `Câmera Utilizada: ${state.perf.cameraFacingLabel}`,
      `Resolução Real da Câmera: ${state.perf.actualCameraRes}`,
      `Resolução do Canvas Visual: ${state.perf.canvasRenderRes}`,
      `Resolução Entrada IA (Offscreen): ${state.perf.aiInputRes}`,
      `Latência Média da IA (Pose): ${avgAiMs ? avgAiMs + ' ms/frame' : 'N/A'}`
    ].join('\n');

    return {
      statusLabel,
      avgFps,
      minFps,
      maxFps,
      drops30: state.perf.frameDropsBelow30,
      drops24: state.perf.frameDropsBelow24,
      ecoActivated: state.perf.ecoActivated,
      configuredQuality: state.perf.configuredQuality,
      cameraFacingLabel: state.perf.cameraFacingLabel,
      actualCameraRes: state.perf.actualCameraRes,
      canvasRenderRes: state.perf.canvasRenderRes,
      aiInputRes: state.perf.aiInputRes,
      avgAiMs,
      logText
    };
  }

  function getLimbDisplayName(limbType, side) {
    if (limbType === 'upper') {
      if (side === 'right') return 'Mão Direita';
      if (side === 'left') return 'Mão Esquerda';
      return 'Mão';
    }
    return 'Mão';
  }

  function spawnTarget(canvasW, canvasH) {
    const radius = getProportionalTargetRadius(canvasW, canvasH);
    const marginX = Math.max(54, radius + 22);
    const marginTop = Math.max(82, radius + 30);
    const marginBottom = Math.max(36, radius + 16);

    state.targetCount += 1;

    const limbType = 'upper';
    let requiredSide = null;

    if (state.focusMode === 'midline' || state.focusMode === 'upper') {
      requiredSide = (state.targetCount % 2 === 1) ? 'right' : 'left';
    } else if (state.focusMode === 'right') {
      requiredSide = 'right';
    } else if (state.focusMode === 'left') {
      requiredSide = 'left';
    }

    const refMidX = state.baseline.calibrated ? state.baseline.sternumX : (canvasW * 0.5);
    const refShoulderY = state.baseline.calibrated ? state.baseline.shoulderCenterY : (canvasH * 0.36);
    const refNavelY = state.baseline.calibrated ? state.baseline.navelY : (canvasH * 0.62);

    const anatomicalRightOnRight = state.mirror;
    const screenSideForRightLimb = anatomicalRightOnRight ? 'right' : 'left';
    const screenSideForLeftLimb = anatomicalRightOnRight ? 'left' : 'right';

    let desiredScreenSide = null;
    if (state.focusMode === 'midline') {
      desiredScreenSide = (requiredSide === 'right') ? screenSideForLeftLimb : screenSideForRightLimb;
    } else if (requiredSide === 'right') {
      desiredScreenSide = screenSideForRightLimb;
    } else if (requiredSide === 'left') {
      desiredScreenSide = screenSideForLeftLimb;
    }

    let minX = marginX;
    let maxX = canvasW - marginX;
    if (desiredScreenSide === 'right') {
      minX = Math.max(marginX, refMidX + 26);
    } else if (desiredScreenSide === 'left') {
      maxX = Math.min(canvasW - marginX, refMidX - 26);
    }

    const minY = marginTop;
    let maxY = state.baseline.calibrated
      ? Math.max(marginTop + 40, Math.min(canvasH - marginBottom, refNavelY + 10))
      : (canvasH * 0.62);

    if (state.focusMode === 'upper') {
      maxY = Math.max(marginTop + 26, Math.min(canvasH * 0.45, refShoulderY - 6));
    }

    if (maxX <= minX) { minX = marginX; maxX = canvasW - marginX; }
    if (maxY <= minY) { maxY = canvasH - marginBottom; }

    let x = minX + Math.random() * (maxX - minX);
    let y = minY + Math.random() * (maxY - minY);
    if (state.target && Math.hypot(x - state.target.x, y - state.target.y) < radius * 2.0 && !desiredScreenSide) {
      x = canvasW - x;
    }

    const label = requiredSide === 'right' ? 'MÃO DIR.' : (requiredSide === 'left' ? 'MÃO ESQ.' : 'MÃO');
    const fullLimbName = getLimbDisplayName(limbType, requiredSide);
    const isCrossing = (state.focusMode === 'midline');
    const promptText = isCrossing
      ? `Cruze a linha do esterno com: ${fullLimbName.toUpperCase()}`
      : `Toque o alvo com: ${fullLimbName.toUpperCase()}`;

    state.target = {
      limbType,
      requiredSide,
      allowKnee: false,
      label,
      fullLimbName,
      promptText,
      x,
      y,
      r: radius,
      pulse: 0
    };
    state.targetSpawnTime = performance.now();
    return state.target;
  }

  function getActiveEffectors(landmarks) {
    const effectors = [];
    const add = (idx, side, limbGroup) => {
      const lm = landmarks[idx];
      if (lm && (lm.visibility === undefined || lm.visibility > 0.48)) {
        effectors.push({ x: toScreenX(lm.x), y: toScreenY(lm.y), side, limbGroup, isKnee: false });
      }
    };

    add(16, 'right', 'upper');
    add(20, 'right', 'upper');
    add(15, 'left', 'upper');
    add(19, 'left', 'upper');

    return effectors;
  }

  function getBodyAxisX(landmarks, canvasW) {
    const upperPts = getUpperAnatomicalPoints(landmarks);
    if (upperPts && upperPts.sternum) {
      return upperPts.sternum.x;
    }
    return state.baseline.calibrated ? state.baseline.sternumX : (canvasW / 2);
  }

  function evaluateEffectorContact(effector, midlineX, hitPad, canvasW, canvasH) {
    const t = state.target;
    if (!t) return null;

    const dist = Math.hypot(effector.x - t.x, effector.y - t.y);
    if (dist > t.r + hitPad) return null;

    const sideAllowed = !t.requiredSide || effector.side === t.requiredSide;

    if (!sideAllowed) {
      const now = performance.now();
      if (now - state.lastWrongWarnTime > 950) {
        state.lastWrongWarnTime = now;
        state.metrics.wrongLimbAttempts += 1;
        const warnText = `Use: ${t.fullLimbName}!`;
        state.wrongLimbBanner = {
          text: warnText,
          until: now + 1500,
          requiredSide: t.requiredSide,
          requiredLimb: t.limbType
        };
        state.floatingTexts.push({
          x: t.x,
          y: t.y - t.r - 8,
          text: warnText,
          alpha: 1,
          color: '#fb7185'
        });
        return { status: 'wrong_limb', warnText };
      }
      return { status: 'ignored' };
    }

    const reactionMs = Math.min(10000, Math.max(120, Math.round(performance.now() - state.targetSpawnTime)));
    state.score += 1;
    state.wrongLimbBanner = null;
    state.metrics.reactionTimesAll.push(reactionMs);
    state.metrics.hitsUpper += 1;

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

    const isTop = t.y < canvasH / 2;
    const isLeft = t.x < canvasW / 2;
    if (isTop && isLeft) state.metrics.zones.supEsq += 1;
    else if (isTop && !isLeft) state.metrics.zones.supDir += 1;
    else if (!isTop && isLeft) state.metrics.zones.infEsq += 1;
    else state.metrics.zones.infDir += 1;

    const burstColor = t.requiredSide === 'left' ? '#38bdf8' : '#4ade80';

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

    const hitLimb = t.limbType;
    spawnTarget(canvasW, canvasH);
    return { status: 'hit', hitLimb, reactionMs, crossed };
  }

  function avg(arr) {
    return (!arr || arr.length === 0) ? 0 : Math.round(arr.reduce((a, b) => a + b, 0) / arr.length);
  }

  function buildAndSaveReport() {
    const elapsedSec = Math.max(1, state.durationSec - Math.max(0, state.remainingSec));
    const avgAll = avg(state.metrics.reactionTimesAll);
    const avgRight = avg(state.metrics.reactionTimesRight);
    const avgLeft = avg(state.metrics.reactionTimesLeft);
    const totalSideHits = state.metrics.hitsRight + state.metrics.hitsLeft;
    const symmetryPct = totalSideHits > 0
      ? Math.round((Math.min(state.metrics.hitsRight, state.metrics.hitsLeft) / Math.max(state.metrics.hitsRight, state.metrics.hitsLeft)) * 100)
      : 100;

    const displayPatient = (state.patientName && state.patientName.trim()) ? state.patientName.trim() : 'Não identificado';
    const z = state.metrics.zones;
    const dateStr = new Date().toLocaleString('pt-BR');
    const calibSummary = state.baseline.calibrated
      ? `${state.baseline.method} (Largura biacromial: ${state.baseline.shoulderWidthPx}px)`
      : state.baseline.method;

    const segmentBreakdown = `- Cruzamentos da Linha do Esterno Executados: ${state.metrics.midlineCrossings}\n- Tentativas com Mão Incorreta (Bloqueadas): ${state.metrics.wrongLimbAttempts}`;

    const reportText = `RELATÓRIO DE INTERVENÇÃO FISIOTERAPÊUTICA INTERATIVA (THERAPLAY)\nData/Hora: ${dateStr}\nPaciente: ${displayPatient}\nEnquadramento: Membros Superiores (Cabeça, Linha do Esterno, Umbigo e MMSS 90°/90°)\nCalibração Postural Pré-Sessão: ${calibSummary}\nTempo Efetivo de Atividade: ${elapsedSec}s (Configurado: ${state.durationSec}s)\n\nINDICADORES BIOMECÂNICOS E VISOMOTORES:\n- Alcances/Acertos Validados: ${state.score} (${(state.score / (elapsedSec / 60)).toFixed(1)} alcances/min)\n- Tempo Médio de Reação Global: ${avgAll ? avgAll + ' ms' : 'N/A'}\n- Desempenho Mão Direita: ${state.metrics.hitsRight} acertos (Reação média: ${avgRight ? avgRight + ' ms' : 'N/A'})\n- Desempenho Mão Esquerda: ${state.metrics.hitsLeft} acertos (Reação média: ${avgLeft ? avgLeft + ' ms' : 'N/A'})\n- Índice de Simetria Bilateral: ${totalSideHits ? symmetryPct + '%' : 'N/A'}\n${segmentBreakdown}\n- Distribuição Espacial: Sup. Esq (${z.supEsq}) | Sup. Dir (${z.supDir}) | Inf. Esq (${z.infEsq}) | Inf. Dir (${z.infDir})`;

    try {
      const list = JSON.parse(localStorage.getItem('theraplay_sessions_v1') || '[]');
      list.unshift({
        date: dateStr,
        patient: displayPatient,
        score: state.score,
        avgMs: avgAll,
        symmetry: symmetryPct,
        crossings: state.metrics.midlineCrossings,
        report: reportText
      });
      localStorage.setItem('theraplay_sessions_v1', JSON.stringify(list.slice(0, 50)));
    } catch (e) {}

    return {
      score: state.score,
      avgAll,
      symmetryPct,
      totalSideHits,
      hitsRight: state.metrics.hitsRight,
      hitsLeft: state.metrics.hitsLeft,
      extraLabel: 'Linha Média',
      extraValue: String(state.metrics.midlineCrossings),
      reportText
    };
  }

  function getHistory() {
    try {
      return JSON.parse(localStorage.getItem('theraplay_sessions_v1') || '[]');
    } catch (e) {
      return [];
    }
  }

  function clearHistory() {
    try {
      localStorage.removeItem('theraplay_sessions_v1');
    } catch (e) {}
  }

  return {
    SESSION_CONFIGS,
    state,
    updateDrawRect,
    toScreenX,
    toScreenY,
    getProportionalTargetRadius,
    updateSmoothedLandmarks,
    isPointVisible,
    getUpperAnatomicalPoints,
    evaluatePosturalLock,
    capturePosturalBaseline,
    resetSessionState,
    recordFpsSample,
    recordAiLatency,
    getPerfSummary,
    spawnTarget,
    getActiveEffectors,
    getBodyAxisX,
    evaluateEffectorContact,
    buildAndSaveReport,
    getHistory,
    clearHistory
  };
})();
