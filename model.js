window.TheraModel = (function () {
  const SESSION_CONFIGS = {
    upper_body: {
      badge: 'Cintura pra Cima (Sentado)',
      calibTitle: 'Trava Postural: Cintura pra Cima',
      focusOptions: [
        {
          value: 'bilateral',
          title: 'Alcance Bilateral Livre',
          desc: 'Alvos verdes superiores distribuídos amplamente acima da linha do quadril.'
        },
        {
          value: 'midline',
          title: 'Cruzamento de Linha Média',
          desc: 'Alterna os lados para estimular alcance contralateral e rotação de tronco.'
        },
        {
          value: 'upper',
          title: 'Elevação Acima dos Ombros',
          desc: 'Posiciona os alvos acima da linha biacromial calibrada para amplitude de flexão/abdução.'
        },
        {
          value: 'right',
          title: 'Foco Hemicorpo Direito',
          desc: 'Concentra os estímulos no campo motor direito do paciente.'
        },
        {
          value: 'left',
          title: 'Foco Hemicorpo Esquerdo',
          desc: 'Concentra os estímulos no campo motor esquerdo do paciente.'
        }
      ]
    },
    lower_body: {
      badge: 'Cintura pra Baixo (Do Ílio pra Baixo)',
      calibTitle: 'Trava Postural: Do Ílio pra Baixo',
      focusOptions: [
        {
          value: 'lower_bilateral',
          title: 'Alcance Bilateral Baixo (Pés)',
          desc: 'Alvos âmbar próximos ao solo para agilidade e passos laterais seguros.'
        },
        {
          value: 'knee_lift',
          title: 'Elevação de Joelho (Marcha)',
          desc: 'Alvos na altura calibrada dos joelhos para estimular flexão de quadril.'
        },
        {
          value: 'right',
          title: 'Foco Membro Inferior Direito',
          desc: 'Concentra os estímulos no membro inferior direito.'
        },
        {
          value: 'left',
          title: 'Foco Membro Inferior Esquerdo',
          desc: 'Concentra os estímulos no membro inferior esquerdo.'
        }
      ]
    },
    full_body: {
      badge: 'Corpo Inteiro (Mãos Alto + Pés Baixo)',
      calibTitle: 'Trava Postural: Corpo Inteiro',
      focusOptions: [
        {
          value: 'full_alternating',
          title: 'Alternado: Mão (Alto) e Pé (Baixo)',
          desc: 'Alvos verdes nascem altos para as mãos; alvos âmbar nascem baixos para os pés (anti-queda).'
        },
        {
          value: 'full_midline',
          title: 'Cruzamento de Linha Média Global',
          desc: 'Alterna hemicorpos com alvos altos para MMSS e baixos para MMII.'
        },
        {
          value: 'full_upper_only',
          title: 'Somente Alvos Superiores (Mão)',
          desc: 'Mantém rastreio de corpo inteiro com estímulos exclusivos para membros superiores.'
        },
        {
          value: 'full_lower_only',
          title: 'Somente Alvos Inferiores (Pé)',
          desc: 'Mantém rastreio de corpo inteiro com estímulos baixos exclusivos para os pés.'
        }
      ]
    }
  };

  const state = {
    durationSec: 60,
    segmentMode: 'upper_body',
    focusMode: 'bilateral',
    qualityMode: 'ultra',
    cameraFacing: 'user',
    targetScale: 0.098,
    projectorMode: false,
    mirror: true,
    audioEnabled: true,
    patientName: '',

    phase: 'idle', // 'idle' | 'calibrating' | 'playing'
    remainingSec: 60,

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

    score: 0,
    target: null,
    targetSpawnTime: 0,
    targetCount: 0,
    particles: [],
    shockwaves: [],
    floatingTexts: [],
    smoothedLandmarks: null,
    lastAiUpdateTime: 0,

    ecoThrottle: false,
    lowFpsStreak: 0,
    currentFps: 0,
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
    }
  };

  function updateDrawRect(canvasW, canvasH, videoW, videoH) {
    const vw = videoW || 320;
    const vh = videoH || 240;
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
    return Math.max(22, Math.round(minDim * state.targetScale * boost));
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
        prev.x += (curr.x - prev.x) * 0.62;
        prev.y += (curr.y - prev.y) * 0.62;
        prev.visibility = curr.visibility;
      }
    }
    state.lastAiUpdateTime = performance.now();
  }

  function isPointVisible(landmarks, idx, minVis = 0.5) {
    const lm = landmarks[idx];
    if (!lm) return false;
    return (lm.visibility === undefined || lm.visibility >= minVis) &&
      lm.x >= 0.02 && lm.x <= 0.98 && lm.y >= 0.02 && lm.y <= 0.98;
  }

  function evaluatePosturalLock(landmarks) {
    if (!landmarks || landmarks.length === 0) {
      state.calibStatus = { head: false, trunk: false, upper: false, pelvis: false, lower: false, allRequiredOk: false };
      return state.calibStatus;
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

    state.calibStatus = { head, trunk, upper, pelvis, lower, allRequiredOk };
    return state.calibStatus;
  }

  function capturePosturalBaseline(methodLabel, canvasW, canvasH) {
    const lm = state.smoothedLandmarks;
    const hasShoulders = lm && lm[11] && lm[12];
    const hasHips = lm && lm[23] && lm[24];
    const hasKnees = lm && lm[25] && lm[26];

    state.baseline = {
      calibrated: Boolean(hasShoulders || hasHips),
      method: methodLabel,
      shoulderCenterX: hasShoulders ? (toScreenX(lm[11].x) + toScreenX(lm[12].x)) / 2 : canvasW * 0.5,
      shoulderCenterY: hasShoulders ? (toScreenY(lm[11].y) + toScreenY(lm[12].y)) / 2 : canvasH * 0.34,
      shoulderWidthPx: hasShoulders ? Math.round(Math.abs(toScreenX(lm[11].x) - toScreenX(lm[12].x))) : 0,
      hipCenterX: hasHips ? (toScreenX(lm[23].x) + toScreenX(lm[24].x)) / 2 : canvasW * 0.5,
      hipCenterY: hasHips ? (toScreenY(lm[23].y) + toScreenY(lm[24].y)) / 2 : canvasH * 0.54,
      kneeCenterY: hasKnees ? (toScreenY(lm[25].y) + toScreenY(lm[26].y)) / 2 : canvasH * 0.72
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
    state.remainingSec = state.durationSec;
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
  }

  function spawnTarget(canvasW, canvasH) {
    const radius = getProportionalTargetRadius(canvasW, canvasH);
    const marginX = Math.max(48, radius + 18);
    const marginTop = Math.max(66, radius + 24);
    const marginBottom = Math.max(32, radius + 14);

    state.targetCount += 1;

    let limbType = 'upper';
    let label = 'MÃO';
    let allowKnee = false;
    let promptText = 'Alvo Verde: Toque com a MÃO';

    if (state.segmentMode === 'upper_body') {
      limbType = 'upper';
      label = 'MÃO';
    } else if (state.segmentMode === 'lower_body') {
      limbType = 'lower';
      allowKnee = (state.focusMode === 'knee_lift');
      label = allowKnee ? 'JOELHO' : 'PÉ';
      promptText = allowKnee ? 'Alvo Âmbar: Eleve o JOELHO' : 'Alvo Âmbar (Baixo): Toque com o PÉ';
    } else {
      if (state.focusMode === 'full_upper_only') {
        limbType = 'upper';
        label = 'MÃO';
      } else if (state.focusMode === 'full_lower_only') {
        limbType = 'lower';
        label = 'PÉ';
        promptText = 'Alvo Âmbar (Baixo): Toque com o PÉ';
      } else {
        limbType = (state.targetCount % 2 === 1) ? 'upper' : 'lower';
        label = limbType === 'upper' ? 'MÃO' : 'PÉ';
        promptText = limbType === 'upper'
          ? 'Alvo Verde (Alto): Toque com a MÃO'
          : 'Alvo Âmbar (Baixo): Toque com o PÉ';
      }
    }

    const refMidX = state.baseline.calibrated ? state.baseline.shoulderCenterX : (canvasW * 0.5);
    const refShoulderY = state.baseline.calibrated ? state.baseline.shoulderCenterY : (canvasH * 0.36);
    const refHipY = state.baseline.calibrated ? state.baseline.hipCenterY : (canvasH * 0.54);
    const refKneeY = state.baseline.calibrated ? state.baseline.kneeCenterY : (canvasH * 0.72);

    let minX = marginX;
    let maxX = canvasW - marginX;
    let minY = marginTop;
    let maxY = canvasH - marginBottom;

    if (limbType === 'upper') {
      minY = marginTop;
      maxY = state.baseline.calibrated
        ? Math.max(marginTop + 36, Math.min(canvasH * 0.56, refHipY - radius - 8))
        : (canvasH * 0.52);

      if (state.focusMode === 'upper') {
        maxY = Math.max(marginTop + 26, Math.min(canvasH * 0.46, refShoulderY - 8));
      } else if (state.focusMode === 'right') {
        minX = Math.max(marginX, refMidX + 20);
      } else if (state.focusMode === 'left') {
        maxX = Math.min(canvasW - marginX, refMidX - 20);
      } else if (state.focusMode === 'midline' || state.focusMode === 'full_midline') {
        if (state.targetCount % 2 === 1) maxX = Math.min(canvasW - marginX, refMidX - 24);
        else minX = Math.max(marginX, refMidX + 24);
      }
    } else {
      if (state.segmentMode === 'lower_body' && state.focusMode === 'knee_lift') {
        minY = Math.max(marginTop, refHipY + 12);
        maxY = Math.max(minY + 24, refKneeY);
      } else {
        const safeLowStart = state.baseline.calibrated
          ? Math.max(canvasH * 0.66, refKneeY + 10)
          : (canvasH * 0.70);
        minY = Math.min(canvasH - marginBottom - 26, safeLowStart);
        maxY = canvasH - marginBottom;
      }

      if (state.focusMode === 'right') {
        minX = Math.max(marginX, refMidX + 18);
      } else if (state.focusMode === 'left') {
        maxX = Math.min(canvasW - marginX, refMidX - 18);
      } else if (state.focusMode === 'full_midline') {
        if (state.targetCount % 2 === 1) maxX = Math.min(canvasW - marginX, refMidX - 24);
        else minX = Math.max(marginX, refMidX + 24);
      }
    }

    if (maxX <= minX) { minX = marginX; maxX = canvasW - marginX; }
    if (maxY <= minY) { maxY = canvasH - marginBottom; minY = Math.max(marginTop, maxY - 35); }

    let x = minX + Math.random() * (maxX - minX);
    let y = minY + Math.random() * (maxY - minY);
    if (state.target && Math.hypot(x - state.target.x, y - state.target.y) < radius * 2.1) {
      x = canvasW - x;
    }

    state.target = { limbType, label, allowKnee, promptText, x, y, r: radius, pulse: 0 };
    state.targetSpawnTime = performance.now();
    return state.target;
  }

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

  function getBodyAxisX(landmarks, canvasW) {
    const lSh = landmarks[11], rSh = landmarks[12];
    if (lSh && rSh && lSh.visibility > 0.4 && rSh.visibility > 0.4) {
      return (toScreenX(lSh.x) + toScreenX(rSh.x)) / 2;
    }
    const lHip = landmarks[23], rHip = landmarks[24];
    if (lHip && rHip && lHip.visibility > 0.4 && rHip.visibility > 0.4) {
      return (toScreenX(lHip.x) + toScreenX(rHip.x)) / 2;
    }
    return state.baseline.calibrated ? state.baseline.hipCenterX : (canvasW / 2);
  }

  function registerHit(effector, midlineX, canvasW, canvasH) {
    const t = state.target;
    if (!t) return null;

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

    const isTop = t.y < canvasH / 2;
    const isLeft = t.x < canvasW / 2;
    if (isTop && isLeft) state.metrics.zones.supEsq += 1;
    else if (isTop && !isLeft) state.metrics.zones.supDir += 1;
    else if (!isTop && isLeft) state.metrics.zones.infEsq += 1;
    else state.metrics.zones.infDir += 1;

    const burstColor = t.limbType === 'upper' ? '#4ade80' : '#fbbf24';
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
    return { hitLimb, reactionMs, crossed };
  }

  function avg(arr) {
    return (!arr || arr.length === 0) ? 0 : Math.round(arr.reduce((a, b) => a + b, 0) / arr.length);
  }

  function buildAndSaveReport() {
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
    let extraLabel = 'Linha Média';
    let extraValue = String(state.metrics.midlineCrossings);

    if (state.segmentMode === 'full_body') {
      segmentBreakdown += `\n- Acertos por Segmento: MMSS / Mãos (${state.metrics.hitsUpper}) | MMII / Pés (${state.metrics.hitsLower})`;
      extraLabel = 'Mãos / Pés';
      extraValue = `${state.metrics.hitsUpper} / ${state.metrics.hitsLower}`;
    }

    const reportText = `RELATÓRIO DE INTERVENÇÃO FISIOTERAPÊUTICA INTERATIVA (THERAPLAY)\nData/Hora: ${dateStr}\nPaciente: ${state.patientName}\nEnquadramento: ${segLabel}\nCalibração Postural Pré-Sessão: ${calibSummary}\nTempo Efetivo de Atividade: ${elapsedSec}s (Configurado: ${state.durationSec}s)\n\nINDICADORES BIOMECÂNICOS E VISOMOTORES:\n- Alcances/Acertos Totais: ${state.score} (${(state.score / (elapsedSec / 60)).toFixed(1)} alcances/min)\n- Tempo Médio de Reação Global: ${avgAll ? avgAll + ' ms' : 'N/A'}\n- Desempenho Lado Direito: ${state.metrics.hitsRight} acertos (Reação média: ${avgRight ? avgRight + ' ms' : 'N/A'})\n- Desempenho Lado Esquerdo: ${state.metrics.hitsLeft} acertos (Reação média: ${avgLeft ? avgLeft + ' ms' : 'N/A'})\n- Índice de Simetria Bilateral: ${totalSideHits ? symmetryPct + '%' : 'N/A'}\n${segmentBreakdown}\n- Distribuição Espacial: Sup. Esq (${z.supEsq}) | Sup. Dir (${z.supDir}) | Inf. Esq (${z.infEsq}) | Inf. Dir (${z.infDir})`;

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

    return {
      score: state.score,
      avgAll,
      symmetryPct,
      totalSideHits,
      hitsRight: state.metrics.hitsRight,
      hitsLeft: state.metrics.hitsLeft,
      extraLabel,
      extraValue,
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
    evaluatePosturalLock,
    capturePosturalBaseline,
    resetSessionState,
    spawnTarget,
    getActiveEffectors,
    getBodyAxisX,
    registerHit,
    buildAndSaveReport,
    getHistory,
    clearHistory
  };
})();
