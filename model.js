window.TheraModel = (function () {
  // =====================================================================
  // RELATÓRIOS NA VERSÃO ALPHA: DESLIGADOS (decisão do Ueslei, 2026-12-08)
  // O relatório completo da sessão e o histórico só voltam numa versão
  // futura, quando forem calibrados com o critério clínico dele.
  // Para religar, basta trocar o valor abaixo para true: toda a lógica
  // original de relatório/histórico está intacta atrás deste interruptor.
  // =====================================================================
  const REPORTS_ENABLED = false;

  const SESSION_CONFIGS = {
    upper_body: {
      badge: 'Cintura pra Cima (Membros Superiores)',
      calibTitle: 'Bloqueio Sequencial em 5 Etapas (Axial + MMSS)',
      focusHint: 'Onda 1 MMSS + modos clássicos',
      showTargetSize: true,
      focusOptions: [
        { value: 'go_no_go', title: 'A1 • Vai ou não vai', desc: 'Controle inibitório: tocar no alvo permitido e segurar a mão diante do proibido.', strictLock: true, lockLabel: 'INIBIÇÃO', wave1: true },
        { value: 'statue', title: 'A2 • Estátua', desc: 'Mover os braços no sinal verde e congelar quando a estátua aparecer.', strictLock: false, lockLabel: 'PARAR', wave1: true },
        { value: 'shoulder_strength', title: 'B1 • Eleva e segura (ombro)', desc: 'Força de ombro com carga prescrita: elevar, sustentar e descer devagar.', strictLock: true, lockLabel: 'CARGA', wave1: true, strength: true },
        { value: 'biceps_strength', title: 'B2 • Sobe e desce devagar (bíceps)', desc: 'Flexão de cotovelo com carga, pausa e retorno controlado.', strictLock: true, lockLabel: 'CARGA', wave1: true, strength: true },
        { value: 'triceps_strength', title: 'B3 • Estica lá em cima (tríceps)', desc: 'Extensão de cotovelo acima da cabeça, pausa e retorno controlado.', strictLock: true, lockLabel: 'CARGA', wave1: true, strength: true },
        { value: 'forearm_rotation', title: 'B4 • Gira e segura (pronação/supinação)', desc: 'Palma para cima e para baixo com carga leve; terapeuta confirma cada repetição.', strictLock: true, lockLabel: 'ASSISTIDO', wave1: true, strength: true },
        { value: 'treasure_midline', title: 'C1 • Tesouro do outro lado', desc: 'Cruzar a linha média para pegar o tesouro com a mão oposta.', strictLock: true, lockLabel: 'CRUZAR', wave1: true },
        { value: 'crossed_arc', title: 'C2 • Arco cruzado', desc: 'Seguir a trilha em arco atravessando o corpo até completar o percurso.', strictLock: true, lockLabel: 'TRILHA', wave1: true },
        { value: 'hold_reach', title: 'D1 • Uma segura, a outra alcança', desc: 'Uma mão sustenta a zona enquanto a outra busca os alvos; depois troca.', strictLock: true, lockLabel: 'BILATERAL', wave1: true },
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
    full_body: {
      badge: 'Aventura • Corpo Todo',
      calibTitle: 'Arena das Bolas: Enquadramento de Corpo Todo',
      focusHint: 'Mapa da aventura • rastreio de corpo todo',
      showTargetSize: true,
      focusOptions: [
        { value: 'arena_balls', title: '🏐 Arena das Bolas • Mapas por pontos', desc: 'Jornada finita de 100 pontos em 5 mapas, com 5 vidas: cada bolinha perdida consome uma vida e os planetas são a conquista final.', strictLock: true, lockLabel: 'CORPO TODO', adventure: true },
        {
          value: 'lateral_dodge',
          title: 'Zona Segura Lateral (Alternado Dir. ↔ Esq.)',
          desc: 'Metade da tela fica vermelha. O paciente deve deslocar todo o corpo para o lado seguro (alternando direita e esquerda).',
          strictLock: true,
          lockLabel: 'DIR. ↔ ESQ.'
        },
        {
          value: 'lateral_random',
          title: 'Zona Segura Lateral (Aleatório Dir. / Esq.)',
          desc: 'Metade da tela fica vermelha de forma imprevisível entre lado direito e esquerdo.',
          strictLock: true,
          lockLabel: 'ALEATÓRIO'
        }
      ]
    },
    lower_body: {
      badge: 'Cintura pra Baixo (Em breve)',
      calibTitle: 'Trava Postural: Cintura pra Baixo',
      focusHint: '',
      showTargetSize: true,
      focusOptions: []
    }
  };

  // A Arena não roda por tempo nem é infinita: é uma jornada finita de
  // 100 pontos. As metas crescem para chegar aos planetas ser conquista;
  // isso alonga o caminho, mas não acelera o jogo no modo Constante.
  // Dificuldade só sobe se o terapeuta escolher "Crescente".
  const ARENA_MAP_GOALS = [10, 15, 20, 25, 30];
  const ARENA_MAP_GOAL = ARENA_MAP_GOALS[0];
  const ARENA_JOURNEY_GOAL = ARENA_MAP_GOALS.reduce((sum, goal) => sum + goal, 0);
  const ARENA_MAX_LIVES = 5;
  const ARENA_TRANSITION_MS = 3500;
  const ARENA_ENTRY_DELAY_MS = 650;
  const ADVENTURE_WORLDS = [
    { id: 'arena_balls', number: 1, name: 'Arena das Bolas', icon: '🏐', desc: 'Corredor clássico • meta de 10 pontos', playable: true, environment: 'arena', goal: ARENA_MAP_GOALS[0] },
    { id: 'blue_tank', number: 2, name: 'Tanque Azul', icon: '🫧', desc: 'Água e bolhas • meta de 15 pontos', playable: true, environment: 'tank', goal: ARENA_MAP_GOALS[1] },
    { id: 'living_river', number: 3, name: 'Rio Vivo', icon: '🛶', desc: 'Rio e mata • meta de 20 pontos', playable: true, environment: 'river', goal: ARENA_MAP_GOALS[2] },
    { id: 'reflex_trail', number: 4, name: 'Trilha do Reflexo', icon: '🌲', desc: 'Floresta • meta de 25 pontos', playable: true, environment: 'trail', goal: ARENA_MAP_GOALS[3] },
    { id: 'orbital_station', number: 5, name: 'Estação Orbital', icon: '🌌', desc: 'Fase dos planetas • meta final de 30 pontos', playable: true, environment: 'orbital', goal: ARENA_MAP_GOALS[4], final: true }
  ];

  // Mapa da aventura: trilha de mundos + nós das fases da Arena. As
  // coordenadas são relativas (0–1) para a tela de mapa desenhar o caminho
  // sem depender do tamanho do aparelho. Progresso é só da sessão/página.
  const ADVENTURE_MAP = {
    worlds: [
      { id: 'arena_balls', x: 0.16, y: 0.62 },
      { id: 'blue_tank', x: 0.34, y: 0.34 },
      { id: 'living_river', x: 0.52, y: 0.58 },
      { id: 'reflex_trail', x: 0.70, y: 0.30 },
      { id: 'orbital_station', x: 0.88, y: 0.52 }
    ],
    // Nós antigos mantidos só como referência visual de compatibilidade;
    // a progressão vigente é por mapa/pontos, não por fase curta.
    arenaPhases: ARENA_MAP_GOALS.map((goal, idx) => ({
      id: String(goal), name: `${goal} pontos`, x: 0.07 + idx * 0.18, y: 0.82
    }))
  };

  const CALIB_STEPS = [
    {
      index: 1,
      key: 'cervical',
      shortLabel: '1. Nariz',
      title: 'Etapa 1/5 • Trava Cervical (Nariz)',
      instruction: 'Centralize a cabeça na silhueta e mantenha o nariz alinhado sem inclinar o pescoço.'
    },
    {
      index: 2,
      key: 'thoracic',
      shortLabel: '2. Esterno',
      title: 'Etapa 2/5 • Trava Torácica (Esterno)',
      instruction: 'Mantenha o tronco ereto alinhando o centro do peito (esterno) na vertical abaixo do nariz.'
    },
    {
      index: 3,
      key: 'shoulders',
      shortLabel: '3. Ombros',
      title: 'Etapa 3/5 • Trava nos Ombros',
      instruction: 'Posicione e nivele os dois ombros na linha da silhueta sem elevar os trapézios.'
    },
    {
      index: 4,
      key: 'elbows',
      shortLabel: '4. Cotovelos',
      title: 'Etapa 4/5 • Trava nos Cotovelos (90°)',
      instruction: 'Posicione os cotovelos nos círculos abaixo da linha dos ombros formando ângulo de 90°.'
    },
    {
      index: 5,
      key: 'hands',
      shortLabel: '5. Mãos',
      title: 'Etapa 5/5 • Trava nas Mãos',
      instruction: 'Eleve as duas mãos abertas na vertical acima dos cotovelos para concluir o bloqueio.'
    }
  ];

  const CALIB_STEPS_FULL = [
    { index: 1, key: 'head', shortLabel: '1. Cabeça' },
    { index: 2, key: 'trunk', shortLabel: '2. Tronco e quadril' },
    { index: 3, key: 'limbs', shortLabel: '3. Pernas e mãos' }
  ];

  const state = {
    durationSec: 60,
    segmentMode: 'full_body',
    focusMode: 'arena_balls',
    qualityMode: 'hd',
    cameraFacing: 'user',
    targetScale: 0.098,
    recordSession: true,
    sessionCode: '',
    projectorMode: false,
    mirror: true,
    audioEnabled: true,
    patientName: '',

    phase: 'idle',
    remainingSec: 60,

    isRecording: false,
    recordedVideo: {
      url: null,
      blob: null,
      mimeType: '',
      ext: 'webm',
      sizeMb: '0.0',
      filename: ''
    },

    calibStepIndex: 1,
    calibHoldStart: 0,
    calibHoldRequiredMs: 850,
    calibAnchor: null,
    calibStatus: {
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
      hint: ''
    },

    baseline: {
      calibrated: false,
      method: 'Bloqueio Sequencial (5 Etapas)',
      noseX: 0,
      noseY: 0,
      headRollDeg: 0,
      sternumX: 0,
      sternumY: 0,
      axialDistPx: 0,
      rShoulderX: 0,
      rShoulderY: 0,
      lShoulderX: 0,
      lShoulderY: 0,
      shoulderCenterX: 0,
      shoulderCenterY: 0,
      shoulderWidthPx: 0,
      rElbowX: 0,
      rElbowY: 0,
      lElbowX: 0,
      lElbowY: 0,
      rElbowAngleDeg: 90,
      lElbowAngleDeg: 90,
      rWristX: 0,
      rWristY: 0,
      lWristX: 0,
      lWristY: 0,
      geomNorm: null
    },

    therapistConfig: {
      presentation: 'universal',
      lightweight: false,
      side: 'alternating',
      position: 'seated',
      difficulty: 'normal',
      arenaProgression: 'constant',
      showCameraPip: false,
      loadType: 'halter',
      loadValue: '',
      sets: 2,
      reps: 8,
      upSec: 2,
      holdSec: 3,
      downSec: 3,
      restSec: 30
    },
    wave1: null,
    adventure: { arenaStars: 0, arenaPhaseIndex: 0, arenaMapIndex: 0, arenaCycle: 1, arenaMapsCompleted: 0, arenaCompleted: false, arenaLives: ARENA_MAX_LIVES, arenaMaxLives: ARENA_MAX_LIVES, arenaOutcome: null, arenaBestStreak: 0, arenaMapReached: 1 },

    score: 0,
    target: null,
    zoneChallenge: null,
    targetSpawnTime: 0,
    targetCount: 0,
    particles: [],
    shockwaves: [],
    floatingTexts: [],
    smoothedLandmarks: null,
    lastAiUpdateTime: 0,
    poseFps: 0,
    poseIntervalMs: 0,
    poseInterpolation: null,
    // Geração leve de quadros: apresentação mira 60/s completando posições
    // entre leituras reais do corpo. Quadro gerado nunca é leitura real.
    frameGeneration: null,
    frameBudget: null,

    lastWrongWarnTime: 0,
    wrongLimbBanner: null,

    livePostureWarning: '',
    postureAlertCooldowns: {
      head: 0,
      trunkLat: 0,
      trunkAnt: 0,
      shoulderR: 0,
      shoulderL: 0,
      wristR: 0,
      wristL: 0
    },

    ecoThrottle: false,
    deviceProfile: null,
    poseSmoothingMode: 'mediapipe',
    sessionStartedAt: 0,
    // Qualidade adaptativa: o jogo mede o tempo de quadro e simplifica
    // efeitos antes de encostar em bola, boneco ou rastreio.
    adaptiveQuality: {
      level: 0,
      label: 'Completa',
      frameMsAvg: 16.7,
      slowStreak: 0,
      fastStreak: 0,
      lastChangeAt: 0,
      effectsScale: 0.35,
      pipIntervalMs: 200,
      canvasMaxWidth: 1024,
      canvasMaxHeight: 640
    },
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
      aiInputRes: '320×180',
      aiLatencySamples: [],
      poseFpsSamples: [],
      recentFrameMs: [],
      recentPoseFps: [],
      recentPresentedAt: [],
      recentGeneratedAt: [],
      presentedFrames: 0,
      generatedFrames: 0,
      profileLabel: 'Notebook',
      poseModelLabel: 'Corpo completo',
      recordingLabel: '30 fps',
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
      zones: { supEsq: 0, supDir: 0, infEsq: 0, infDir: 0 },
      posture: {
        headTiltEpisodes: 0,
        headMaxTiltDeg: 0,
        headTiltSamples: [],
        trunkLateralEpisodes: 0,
        trunkMaxLateralDeg: 0,
        trunkAnteriorEpisodes: 0,
        trunkMaxAnteriorPct: 0,
        shoulderElevRightEpisodes: 0,
        shoulderElevLeftEpisodes: 0,
        shoulderMaxElevPct: 0,
        elbowReachAnglesRight: [],
        elbowReachAnglesLeft: [],
        wristDevRightEpisodes: 0,
        wristDevLeftEpisodes: 0,
        wristMaxDevDeg: 0
      }
    }
  };

  function clearRecordedVideo() {
    if (state.recordedVideo && state.recordedVideo.url) {
      try {
        URL.revokeObjectURL(state.recordedVideo.url);
      } catch (e) {}
    }
    state.isRecording = false;
    state.recordedVideo = {
      url: null,
      blob: null,
      mimeType: '',
      ext: 'webm',
      sizeMb: '0.0',
      filename: ''
    };
  }

  // Código de sessão: identificador ADICIONAL da sessão, usado junto ao
  // nome do paciente na marca d'água e no nome do arquivo do vídeo, e no
  // histórico salvo (A2). Não substitui o nome do paciente.
  function ensureSessionCode() {
    if (!state.sessionCode) {
      const now = new Date();
      const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
      const suffix = (Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36)).toUpperCase().slice(-4);
      state.sessionCode = `TP-${ymd}-${suffix}`;
    }
    return state.sessionCode;
  }

  function setRecordedVideo(blob, mimeType) {
    clearRecordedVideo();
    if (!blob || blob.size === 0) return;

    const ext = (mimeType && mimeType.toLowerCase().includes('mp4')) ? 'mp4' : 'webm';
    // Nome do paciente no nome do arquivo (comportamento original,
    // restaurado a pedido do Ueslei): ele organiza e compara as gravações
    // por paciente — todos com TCLE assinado. O código da sessão entra
    // apenas como complemento, sem substituir o nome.
    const safePatient = (state.patientName || 'Paciente')
      .trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'Paciente';
    const sessionCode = ensureSessionCode();

    const now = new Date();
    const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}h${String(now.getMinutes()).padStart(2, '0')}`;
    const filename = `TheraPlay_${safePatient}_${sessionCode}_${stamp}.${ext}`;
    const sizeMb = Math.max(0.1, blob.size / (1024 * 1024)).toFixed(1);

    state.recordedVideo = {
      url: URL.createObjectURL(blob),
      blob,
      mimeType: mimeType || blob.type || 'video/webm',
      ext,
      sizeMb,
      filename
    };
  }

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

  // A6 (auditoria): a baseline postural também é guardada em coordenadas
  // normalizadas (0–1). Se a geometria mudar no meio da sessão (resize,
  // girar o aparelho, tela cheia, projetor), os pixels são recalculados a
  // partir das coordenadas normalizadas em vez de comparar contra uma
  // baseline de outra geometria.
  function toNormX(px) {
    const r = state.drawRect;
    const t = (px - r.x) / (r.w || 1);
    return state.mirror ? 1 - t : t;
  }

  function toNormY(py) {
    const r = state.drawRect;
    return (py - r.y) / (r.h || 1);
  }

  function storeBaselineNorm() {
    const b = state.baseline;
    if (!b.calibrated) {
      b.geomNorm = null;
      return;
    }
    b.geomNorm = {
      nose: { x: toNormX(b.noseX), y: toNormY(b.noseY) },
      sternum: { x: toNormX(b.sternumX), y: toNormY(b.sternumY) },
      rShoulder: { x: toNormX(b.rShoulderX), y: toNormY(b.rShoulderY) },
      lShoulder: { x: toNormX(b.lShoulderX), y: toNormY(b.lShoulderY) },
      rElbow: { x: toNormX(b.rElbowX), y: toNormY(b.rElbowY) },
      lElbow: { x: toNormX(b.lElbowX), y: toNormY(b.lElbowY) },
      rWrist: { x: toNormX(b.rWristX), y: toNormY(b.rWristY) },
      lWrist: { x: toNormX(b.lWristX), y: toNormY(b.lWristY) },
      shoulderWidthNorm: b.shoulderWidthPx / (state.drawRect.w || 1),
      axialDistNorm: b.axialDistPx / (state.drawRect.h || 1)
    };
  }

  function refreshBaselineGeometry() {
    const b = state.baseline;
    const n = b.geomNorm;
    if (!b.calibrated || !n) return false;
    b.noseX = toScreenX(n.nose.x);
    b.noseY = toScreenY(n.nose.y);
    b.sternumX = toScreenX(n.sternum.x);
    b.sternumY = toScreenY(n.sternum.y);
    b.rShoulderX = toScreenX(n.rShoulder.x);
    b.rShoulderY = toScreenY(n.rShoulder.y);
    b.lShoulderX = toScreenX(n.lShoulder.x);
    b.lShoulderY = toScreenY(n.lShoulder.y);
    b.rElbowX = toScreenX(n.rElbow.x);
    b.rElbowY = toScreenY(n.rElbow.y);
    b.lElbowX = toScreenX(n.lElbow.x);
    b.lElbowY = toScreenY(n.lElbow.y);
    b.rWristX = toScreenX(n.rWrist.x);
    b.rWristY = toScreenY(n.rWrist.y);
    b.lWristX = toScreenX(n.lWrist.x);
    b.lWristY = toScreenY(n.lWrist.y);
    b.shoulderCenterX = (b.rShoulderX + b.lShoulderX) / 2;
    b.shoulderCenterY = (b.rShoulderY + b.lShoulderY) / 2;
    b.shoulderWidthPx = Math.max(1, Math.round(n.shoulderWidthNorm * (state.drawRect.w || 1)));
    b.axialDistPx = Math.max(40, n.axialDistNorm * (state.drawRect.h || 1));
    return true;
  }

  function getProportionalTargetRadius(canvasW, canvasH) {
    const minDim = Math.min(canvasW, canvasH);
    const boost = state.projectorMode ? 1.12 : 1.0;
    return Math.max(24, Math.round(minDim * state.targetScale * boost));
  }

  function ensurePoseBuffer(buffer, length) {
    if (!buffer || buffer.length !== length) {
      return Array.from({ length }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0 }));
    }
    return buffer;
  }
  function copyPoseInto(target, source) {
    for (let i = 0; i < source.length; i++) {
      const from = source[i] || {};
      const to = target[i];
      to.x = typeof from.x === 'number' ? from.x : 0.5;
      to.y = typeof from.y === 'number' ? from.y : 0.5;
      to.z = typeof from.z === 'number' ? from.z : 0;
      to.visibility = typeof from.visibility === 'number' ? from.visibility : 1;
    }
    return target;
  }
  function updateSmoothedLandmarks(raw, nowArg) {
    const now = typeof nowArg === 'number' ? nowArg : performance.now();
    if (!raw || raw.length === 0) {
      state.smoothedLandmarks = null;
      state.poseInterpolation = null;
      state.poseFps = 0;
      state.poseIntervalMs = 0;
      return;
    }
    if (!state.smoothedLandmarks || state.smoothedLandmarks.length !== raw.length) {
      state.smoothedLandmarks = raw.map(lm => ({ ...lm }));
    } else {
      for (let i = 0; i < raw.length; i++) {
        const prev = state.smoothedLandmarks[i];
        const curr = raw[i];
        const vis = curr.visibility !== undefined ? curr.visibility : 1;
        if (vis >= 0.38) {
          // Menos suavização pesada: a interpolação entre leituras cuida da
          // continuidade; aqui preservamos resposta da mão ao gesto. Quando
          // o perfil leve desliga a suavização do MediaPipe, a nossa fica
          // um pouco mais firme para não trocar atraso por tremedeira.
          const localOnly = state.poseSmoothingMode === 'local';
          const alpha = (i >= 13 && i <= 28)
            ? (localOnly ? 0.62 : 0.72)
            : (localOnly ? 0.50 : 0.58);
          prev.x += (curr.x - prev.x) * alpha;
          prev.y += (curr.y - prev.y) * alpha;
          prev.visibility = prev.visibility * 0.25 + vis * 0.75;
        } else {
          prev.visibility = prev.visibility * 0.70;
        }
      }
    }
    let interp = state.poseInterpolation;
    if (!interp || !interp.current || interp.current.length !== raw.length) {
      interp = state.poseInterpolation = {
        previous: ensurePoseBuffer(null, raw.length),
        current: ensurePoseBuffer(null, raw.length),
        output: ensurePoseBuffer(null, raw.length),
        previousAt: 0,
        currentAt: 0,
        intervalMs: 0
      };
      copyPoseInto(interp.previous, state.smoothedLandmarks);
      copyPoseInto(interp.current, state.smoothedLandmarks);
      copyPoseInto(interp.output, state.smoothedLandmarks);
      interp.previousAt = now;
      interp.currentAt = now;
      interp.outputAt = now;
    } else {
      const interval = now - interp.currentAt;
      if (interval > 4 && interval < 1000) {
        interp.intervalMs = interp.intervalMs
          ? interp.intervalMs * 0.72 + interval * 0.28
          : interval;
        state.poseIntervalMs = interp.intervalMs;
        state.poseFps = Math.round(1000 / Math.max(1, interp.intervalMs));
        if (state.phase === 'playing' && state.perf.poseFpsSamples.length < 600) {
          state.perf.poseFpsSamples.push(state.poseFps);
        }
        state.perf.recentPoseFps.push(state.poseFps);
        if (state.perf.recentPoseFps.length > 180) {
          state.perf.recentPoseFps.splice(0, state.perf.recentPoseFps.length - 180);
        }
      }
      const oldPrevious = interp.previous;
      interp.previous = interp.current;
      interp.previousAt = interp.currentAt;
      interp.current = ensurePoseBuffer(oldPrevious, raw.length);
      copyPoseInto(interp.current, state.smoothedLandmarks);
      interp.currentAt = now;
    }
    state.lastAiUpdateTime = now;
  }
  // O desenho pode rodar a 60 fps enquanto o corpo chega a 15-30 leituras/s.
  // Sem isto, o boneco anda em degraus e a sensação é <30 mesmo com FPS alto.
  // Previsão curta e limitada: completa o caminho entre leituras sem inventar
  // gesto, sem atraso de interpolação e sem fugir quando o rastreio some.
  function getInterpolatedLandmarks(nowArg) {
    const interp = state.poseInterpolation;
    if (!interp || !interp.current) return state.smoothedLandmarks;
    const now = typeof nowArg === 'number' ? nowArg : performance.now();
    const elapsed = Math.max(0, now - interp.currentAt);
    const interval = Math.max(16, Math.min(100, interp.intervalMs || 33));
    const presentedDt = Math.max(0, Math.min(50, now - (interp.outputAt || now)));
    // Previsão curta: completa no máximo um intervalo de leitura e para
    // quando a leitura fica velha. O limitador de passo abaixo impede
    // teleporte/borracha quando a próxima leitura corrige a previsão.
    const predictMs = elapsed > 220 ? 0 : Math.min(elapsed, interval, 52);
    const amount = (predictMs / interval) * 0.90;
    for (let i = 0; i < interp.current.length; i++) {
      const prev = interp.previous[i] || interp.current[i];
      const curr = interp.current[i];
      const out = interp.output[i];
      const maxPredict = (i >= 13 && i <= 28) ? 0.045 : 0.030;
      let desiredX = curr.x + Math.max(-maxPredict, Math.min(maxPredict, (curr.x - prev.x) * amount));
      let desiredY = curr.y + Math.max(-maxPredict, Math.min(maxPredict, (curr.y - prev.y) * amount));
      desiredX = Math.max(0, Math.min(1, desiredX));
      desiredY = Math.max(0, Math.min(1, desiredY));
      if (presentedDt > 0 && interp.outputAt) {
        const speedX = Math.abs(curr.x - prev.x) / interval;
        const speedY = Math.abs(curr.y - prev.y) / interval;
        const allowanceX = Math.min(0.09, Math.max(0.004, speedX * presentedDt * 1.45 + 0.0025));
        const allowanceY = Math.min(0.09, Math.max(0.004, speedY * presentedDt * 1.45 + 0.0025));
        out.x += Math.max(-allowanceX, Math.min(allowanceX, desiredX - out.x));
        out.y += Math.max(-allowanceY, Math.min(allowanceY, desiredY - out.y));
      } else {
        out.x = desiredX;
        out.y = desiredY;
      }
      out.z = curr.z || 0;
      out.visibility = curr.visibility;
    }
    interp.outputAt = now;
    return interp.output;
  }

  // -------------------------------------------------------------------
  // Geração leve de quadros + escada de orçamento (meta: 60 fps)
  // -------------------------------------------------------------------
  // Régua toda para baixo primeiro: todo aparelho nasce no degrau 0.
  // Durante toda a partida, varreduras curtas miram 60: com folga real
  // sobe um pouquinho no visual e prova o degrau; se perder desempenho
  // logo depois de subir, volta ao degrau seguro e aprende esse teto na
  // sessão, sem ficar tentando o mesmo degrau a cada poucos segundos.
  const PRESENTATION_TARGET_FPS = 60;
  const PRESENTATION_FRAME_MS = 1000 / PRESENTATION_TARGET_FPS;
  const FRAME_BUDGET_RUNGS = [
    { rung: 0, label: 'Mínimo seguro', canvasScale: 0.62, effectsScale: 0, pipIntervalMs: 1000, aiInputWidth: 192, poseTargetFps: 18, recordFps: 20, recordBitrate: 1000000, hudIntervalMs: 1000, characterDetail: 'mínimo' },
    { rung: 1, label: 'Leve', canvasScale: 0.72, effectsScale: 0, pipIntervalMs: 750, aiInputWidth: 224, poseTargetFps: 20, recordFps: 20, recordBitrate: 1200000, hudIntervalMs: 750, characterDetail: 'simples' },
    { rung: 2, label: 'Equilibrado leve', canvasScale: 0.82, effectsScale: 0.08, pipIntervalMs: 500, aiInputWidth: 256, poseTargetFps: 22, recordFps: 24, recordBitrate: 1400000, hudIntervalMs: 500, characterDetail: 'simples' },
    { rung: 3, label: 'Bonito contido', canvasScale: 0.92, effectsScale: 0.18, pipIntervalMs: 333, aiInputWidth: 288, poseTargetFps: 24, recordFps: 24, recordBitrate: 1800000, hudIntervalMs: 500, characterDetail: 'normal' },
    { rung: 4, label: 'Completo', canvasScale: 1, effectsScale: 0.35, pipIntervalMs: 200, aiInputWidth: 320, poseTargetFps: 30, recordFps: 30, recordBitrate: 2500000, hudIntervalMs: 500, characterDetail: 'normal' }
  ];
  function frameBudgetCeilingFor(profile) {
    const p = profile || state.deviceProfile || {};
    if (typeof p.frameBudgetCeiling === 'number') return Math.max(0, Math.min(4, p.frameBudgetCeiling));
    if (p.key === 'phone') return 2;
    if (p.key === 'tablet' || p.key === 'notebook_light') return 3;
    if (p.key === 'notebook_balanced') return 3;
    return 4;
  }
  function effectiveFrameBudgetCeiling(budget) {
    const deviceCeiling = typeof budget.deviceCeiling === 'number'
      ? budget.deviceCeiling
      : (typeof budget.ceiling === 'number' ? budget.ceiling : 4);
    const learned = typeof budget.learnedCeiling === 'number'
      ? budget.learnedCeiling
      : deviceCeiling;
    return Math.max(0, Math.min(deviceCeiling, learned));
  }
  function ensureFrameBudget(profile) {
    const p = profile || state.deviceProfile || {};
    if (!state.frameBudget || state.frameBudget.profileKey !== (p.key || 'notebook')) {
      const deviceCeiling = frameBudgetCeilingFor(p);
      state.frameBudget = {
        profileKey: p.key || 'notebook',
        rung: 0,
        // ceiling é o teto efetivo da varredura; deviceCeiling é o teto
        // máximo do aparelho e learnedCeiling é o que a sessão aprendeu.
        ceiling: deviceCeiling,
        deviceCeiling,
        learnedCeiling: null,
        safeRung: 0,
        trialRung: null,
        trialFromRung: null,
        trialStartedAt: 0,
        trialUntil: 0,
        failedRungs: {},
        lastFailedRung: null,
        retryNotBefore: 0,
        exceptionalSince: null,
        scanCount: 0,
        lastScanAt: null,
        nextScanAt: null,
        lastScanDecision: 'medindo',
        isolatedDropCount: 0,
        direction: 'medindo',
        reason: 'nasceu no degrau mais leve; varredura contínua mirando 60',
        stableSince: null,
        lastChangeAt: 0,
        protectUntil: 0,
        overStreak: 0,
        workMsAvg: 0,
        frameMsAvg: PRESENTATION_FRAME_MS
      };
    } else {
      const budget = state.frameBudget;
      budget.deviceCeiling = frameBudgetCeilingFor(p);
      if (typeof budget.learnedCeiling !== 'number') budget.learnedCeiling = null;
      if (typeof budget.safeRung !== 'number') budget.safeRung = budget.rung || 0;
      if (!budget.failedRungs) budget.failedRungs = {};
      budget.ceiling = effectiveFrameBudgetCeiling(budget);
      budget.rung = Math.min(budget.rung, budget.ceiling);
    }
    return state.frameBudget;
  }
  function resetFrameBudget(profile) {
    // Nova sessão/perfil pode varrer de novo: o teto aprendido é só da
    // sessão anterior e não condena o aparelho para sempre.
    state.frameBudget = null;
    return ensureFrameBudget(profile);
  }
  function noteFrameBudgetContextChange(reason, now) {
    // Mudança relevante (nova calibração/sessão, troca de modo/perfil)
    // libera uma nova prova do degrau reprovado, sem apagar a régua atual.
    const budget = ensureFrameBudget();
    const at = typeof now === 'number' ? now : performance.now();
    budget.learnedCeiling = null;
    budget.retryNotBefore = 0;
    budget.exceptionalSince = null;
    budget.trialRung = null;
    budget.trialFromRung = null;
    budget.trialUntil = 0;
    budget.ceiling = effectiveFrameBudgetCeiling(budget);
    budget.direction = 'medindo';
    budget.reason = reason || 'contexto mudou; varredura pode provar degrau de novo';
    budget.stableSince = null;
    budget.lastChangeAt = at;
    syncQualityFromBudget();
    return budget;
  }
  function frameBudgetSettings(profile) {
    const budget = ensureFrameBudget(profile);
    return {
      ...FRAME_BUDGET_RUNGS[budget.rung],
      ceiling: budget.ceiling,
      deviceCeiling: budget.deviceCeiling,
      learnedCeiling: budget.learnedCeiling,
      safeRung: budget.safeRung,
      trialRung: budget.trialRung,
      direction: budget.direction,
      reason: budget.reason
    };
  }
  function syncQualityFromBudget() {
    const budget = ensureFrameBudget();
    const settings = FRAME_BUDGET_RUNGS[budget.rung];
    const q = state.adaptiveQuality || (state.adaptiveQuality = {});
    const profile = state.deviceProfile || {};
    const capW = profile.key === 'phone' ? 640 : (profile.key === 'tablet' || profile.key === 'notebook_light' ? 768 : 1024);
    const capH = profile.key === 'phone' ? 400 : (profile.key === 'tablet' || profile.key === 'notebook_light' ? 480 : 640);
    q.level = Math.max(0, Math.min(3, 3 - budget.rung));
    q.label = settings.label;
    q.effectsScale = settings.effectsScale;
    q.pipIntervalMs = settings.pipIntervalMs;
    q.canvasMaxWidth = Math.round(capW * settings.canvasScale);
    q.canvasMaxHeight = Math.round(capH * settings.canvasScale);
    q.floorLevel = 0;
    q.profileKey = profile.key || 'notebook';
    return q;
  }
  function setFrameBudgetRung(rung, now, direction, reason) {
    const budget = ensureFrameBudget();
    budget.ceiling = effectiveFrameBudgetCeiling(budget);
    const next = Math.max(0, Math.min(budget.ceiling, rung | 0));
    const changed = next !== budget.rung;
    budget.rung = next;
    budget.direction = direction;
    budget.reason = reason;
    budget.lastScanDecision = direction;
    budget.stableSince = null;
    budget.overStreak = 0;
    if (changed) budget.lastChangeAt = now;
    if (direction === 'protegendo 60') budget.protectUntil = now + 8000;
    syncQualityFromBudget();
    state.ecoThrottle = next <= 1;
    if (next <= 1) state.perf.ecoActivated = true;
    return changed;
  }
  function framePacingDecision(now, lastPresentedAt) {
    const at = typeof now === 'number' ? now : performance.now();
    const last = typeof lastPresentedAt === 'number' ? lastPresentedAt : 0;
    if (!last) return { present: true, waitMs: 0, missedSlots: 0, targetFps: PRESENTATION_TARGET_FPS };
    const elapsed = at - last;
    // Telas de 90/120 Hz: não apresentar rajada acima da meta; esperar o
    // próximo encaixe de 60. Atraso grande apresenta uma vez e realinha,
    // sem tentar compensar com quadros colados.
    if (elapsed < PRESENTATION_FRAME_MS - 1.5) {
      return { present: false, waitMs: Math.max(0, PRESENTATION_FRAME_MS - elapsed), missedSlots: 0, targetFps: PRESENTATION_TARGET_FPS };
    }
    return {
      present: true,
      waitMs: 0,
      missedSlots: Math.max(0, Math.floor(elapsed / PRESENTATION_FRAME_MS) - 1),
      targetFps: PRESENTATION_TARGET_FPS
    };
  }
  function ensureFrameGeneration() {
    if (!state.frameGeneration) {
      state.frameGeneration = {
        targetFps: PRESENTATION_TARGET_FPS,
        lastPresentedAt: 0,
        lastPoseAtSeen: 0,
        presented: 0,
        generated: 0,
        lastGenerated: false
      };
    }
    return state.frameGeneration;
  }
  function recordPresentedFrame(nowArg, poseAtArg) {
    const now = typeof nowArg === 'number' ? nowArg : performance.now();
    const poseAt = typeof poseAtArg === 'number' ? poseAtArg : (state.lastAiUpdateTime || 0);
    const gen = ensureFrameGeneration();
    const generated = gen.presented > 0 && poseAt === gen.lastPoseAtSeen;
    gen.presented += 1;
    if (generated) gen.generated += 1;
    gen.lastGenerated = generated;
    gen.lastPresentedAt = now;
    if (poseAt !== gen.lastPoseAtSeen) gen.lastPoseAtSeen = poseAt;
    state.perf.presentedFrames = gen.presented;
    state.perf.generatedFrames = gen.generated;
    state.perf.recentPresentedAt.push(now);
    if (generated) state.perf.recentGeneratedAt.push(now);
    const cutoff = now - 1000;
    while (state.perf.recentPresentedAt.length && state.perf.recentPresentedAt[0] <= cutoff) state.perf.recentPresentedAt.shift();
    while (state.perf.recentGeneratedAt.length && state.perf.recentGeneratedAt[0] <= cutoff) state.perf.recentGeneratedAt.shift();
    return getFrameGenerationSnapshot(now);
  }
  function getFrameGenerationSnapshot(nowArg) {
    const now = typeof nowArg === 'number' ? nowArg : performance.now();
    const gen = ensureFrameGeneration();
    const cutoff = now - 1000;
    const presentedFps = (state.perf.recentPresentedAt || []).filter(t => t > cutoff && t <= now).length;
    const generatedFps = (state.perf.recentGeneratedAt || []).filter(t => t > cutoff && t <= now).length;
    const budget = ensureFrameBudget();
    return {
      targetFps: PRESENTATION_TARGET_FPS,
      presentedFps,
      generatedFps,
      presented: gen.presented,
      generated: gen.generated,
      lastGenerated: gen.lastGenerated,
      budgetRung: budget.rung,
      budgetCeiling: budget.ceiling,
      budgetDeviceCeiling: budget.deviceCeiling,
      budgetLearnedCeiling: budget.learnedCeiling,
      budgetSafeRung: budget.safeRung,
      budgetTrialRung: budget.trialRung,
      budgetScanCount: budget.scanCount || 0,
      budgetDirection: budget.direction,
      budgetReason: budget.reason
    };
  }
  function recordingSettingsFor(profile) {
    const p = profile || currentDeviceProfile();
    const settings = frameBudgetSettings(p);
    return {
      fps: Math.min(p.recordFps || 30, settings.recordFps),
      bitrate: Math.min(p.recordBitrate || 2500000, settings.recordBitrate),
      rung: settings.rung
    };
  }

  function isPointVisible(landmarks, idx, minVis = 0.48) {
    const lm = landmarks[idx];
    if (!lm) return false;
    return (lm.visibility === undefined || lm.visibility >= minVis) &&
      lm.x >= 0.01 && lm.x <= 0.99 && lm.y >= 0.01 && lm.y <= 0.99;
  }

  // C1 (auditoria): os landmarks do MediaPipe são normalizados por eixo
  // (x ÷ largura, y ÷ altura), o que distorce ângulos calculados direto
  // nesse espaço. Convertemos os três pontos para coordenadas de tela
  // (toScreenX/toScreenY, que usam a drawRect com o aspecto real do vídeo)
  // antes de calcular — assim o grau exibido corresponde ao ângulo no plano
  // da imagem. Todos os chamadores passam landmarks normalizados.
  function computeJointAngleDeg(a, b, c) {
    const ax = toScreenX(a.x), ay = toScreenY(a.y);
    const bx = toScreenX(b.x), by = toScreenY(b.y);
    const cx = toScreenX(c.x), cy = toScreenY(c.y);
    const v1x = ax - bx;
    const v1y = ay - by;
    const v2x = cx - bx;
    const v2y = cy - by;
    const mag1 = Math.hypot(v1x, v1y);
    const mag2 = Math.hypot(v2x, v2y);
    if (mag1 < 1e-5 || mag2 < 1e-5) return 0;
    const cosTheta = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (mag1 * mag2)));
    return (Math.acos(cosTheta) * 180) / Math.PI;
  }

  function computeVectorAngleDeg(v1x, v1y, v2x, v2y) {
    const mag1 = Math.hypot(v1x, v1y);
    const mag2 = Math.hypot(v2x, v2y);
    if (mag1 < 1e-5 || mag2 < 1e-5) return 0;
    const cosTheta = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (mag1 * mag2)));
    return (Math.acos(cosTheta) * 180) / Math.PI;
  }

  function getAxialSkeletonPoints(landmarks) {
    if (!landmarks || landmarks.length === 0) return null;

    const noseOk = isPointVisible(landmarks, 0, 0.50);
    const lShOk = isPointVisible(landmarks, 11, 0.48);
    const rShOk = isPointVisible(landmarks, 12, 0.48);

    const nose = noseOk
      ? {
          normX: landmarks[0].x,
          normY: landmarks[0].y,
          x: toScreenX(landmarks[0].x),
          y: toScreenY(landmarks[0].y)
        }
      : null;

    let headRollDeg = 0;
    if (isPointVisible(landmarks, 2, 0.45) && isPointVisible(landmarks, 5, 0.45)) {
      const dx = toScreenX(landmarks[2].x) - toScreenX(landmarks[5].x);
      const dy = toScreenY(landmarks[2].y) - toScreenY(landmarks[5].y);
      headRollDeg = Math.abs((Math.atan2(dy, Math.abs(dx) || 1) * 180) / Math.PI);
    }

    let sternum = null;
    let shoulderMid = null;
    let shSpanNorm = 0;

    if (lShOk && rShOk) {
      const shMidNormX = (landmarks[11].x + landmarks[12].x) / 2;
      const shMidNormY = (landmarks[11].y + landmarks[12].y) / 2;
      shSpanNorm = Math.max(0.08, Math.abs(landmarks[11].x - landmarks[12].x));
      const sternumNormY = Math.min(0.95, shMidNormY + shSpanNorm * 0.24);

      shoulderMid = {
        normX: shMidNormX,
        normY: shMidNormY,
        x: toScreenX(shMidNormX),
        y: toScreenY(shMidNormY)
      };

      sternum = {
        normX: shMidNormX,
        normY: sternumNormY,
        x: toScreenX(shMidNormX),
        y: toScreenY(sternumNormY)
      };
    }

    return { nose, headRollDeg, sternum, shoulderMid, shSpanNorm };
  }

  function getBasicFullBodyMetrics(landmarks) {
    if (!landmarks || landmarks.length === 0) return null;

    const position = state.therapistConfig && state.therapistConfig.position === 'standing'
      ? 'standing' : 'seated';
    const isArena = state.focusMode === 'arena_balls';
    const inFrame = (idx, minVisibility = 0.35) => {
      const lm = landmarks[idx];
      return Boolean(lm && isPointVisible(landmarks, idx, minVisibility) &&
        lm.x >= 0.025 && lm.x <= 0.975 && lm.y >= 0.015 && lm.y <= 0.985);
    };

    const headOk = inFrame(0, 0.42);
    const lShOk = inFrame(11, 0.42);
    const rShOk = inFrame(12, 0.42);
    const lHipOk = inFrame(23, 0.38);
    const rHipOk = inFrame(24, 0.38);
    const shouldersOk = lShOk && rShOk;
    const hipsOk = lHipOk && rHipOk;
    const trunkOk = shouldersOk && hipsOk;

    const handsOk = inFrame(15, 0.34) && inFrame(16, 0.34);
    const kneesOk = inFrame(25, 0.34) && inFrame(26, 0.34);
    const leftFootOk = inFrame(27, 0.30) || inFrame(29, 0.30) || inFrame(31, 0.30);
    const rightFootOk = inFrame(28, 0.30) || inFrame(30, 0.30) || inFrame(32, 0.30);
    const anklesOk = inFrame(27, 0.32) && inFrame(28, 0.32);
    const feetOk = leftFootOk && rightFootOk;

    // Arena é corpo todo, mas respeita a posição escolhida pelo terapeuta:
    // em pé pede cabeça→pés; sentado pede cabeça, tronco/quadril, mãos e
    // joelhos, sem transformar pé fora do quadro em punição. Os modos
    // laterais antigos mantêm o critério frouxo original e seguem standby.
    let limbsOk;
    let framedOk;
    const missing = [];
    if (isArena && position === 'standing') {
      limbsOk = kneesOk && feetOk;
      framedOk = headOk && trunkOk && limbsOk;
      if (!headOk) missing.push('cabeça');
      if (!shouldersOk) missing.push('ombros');
      if (!hipsOk) missing.push('quadril');
      if (!kneesOk) missing.push('joelhos');
      if (!feetOk) missing.push('pés');
    } else if (isArena) {
      limbsOk = handsOk && kneesOk;
      framedOk = headOk && trunkOk && limbsOk;
      if (!headOk) missing.push('cabeça');
      if (!shouldersOk) missing.push('ombros');
      if (!hipsOk) missing.push('quadril');
      if (!handsOk) missing.push('mãos');
      if (!kneesOk) missing.push('joelhos');
    } else {
      const limbIndices = [15, 16, 25, 26, 27, 28];
      limbsOk = limbIndices.filter(idx => isPointVisible(landmarks, idx, 0.40)).length >= 1;
      framedOk = headOk && shouldersOk && limbsOk;
      if (!headOk) missing.push('cabeça');
      if (!shouldersOk) missing.push('tronco');
      if (!limbsOk) missing.push('membros');
    }

    const coreIndices = [0, 11, 12, 23, 24].filter(idx => inFrame(idx, 0.34));
    const limbIndices = [13, 14, 15, 16, 25, 26, 27, 28, 29, 30, 31, 32]
      .filter(idx => inFrame(idx, 0.30));
    const corePoints = coreIndices.map(idx => ({ x: toScreenX(landmarks[idx].x), y: toScreenY(landmarks[idx].y) }));
    const allPoints = [...corePoints,
      ...limbIndices.map(idx => ({ x: toScreenX(landmarks[idx].x), y: toScreenY(landmarks[idx].y) }))];

    if (corePoints.length === 0) {
      return {
        headOk, shouldersOk, hipsOk, trunkOk, handsOk, kneesOk, anklesOk, feetOk,
        limbsOk, framedOk: false, missing, position, isArena,
        corePoints: [], allPoints: [], centerX: 0, centerY: 0
      };
    }

    const centerX = corePoints.reduce((acc, p) => acc + p.x, 0) / corePoints.length;
    const centerY = corePoints.reduce((acc, p) => acc + p.y, 0) / corePoints.length;

    return {
      headOk, shouldersOk, hipsOk, trunkOk, handsOk, kneesOk, anklesOk, feetOk,
      limbsOk, framedOk, missing, position, isArena,
      corePoints, allPoints, centerX, centerY
    };
  }

  function evaluateSequentialCalibration(landmarks) {
    const st = state.calibStatus;

    if (state.segmentMode === 'full_body') {
      const isArena = state.focusMode === 'arena_balls';
      const standing = state.therapistConfig && state.therapistConfig.position === 'standing';
      if (!landmarks || landmarks.length === 0) {
        st.head = false;
        st.trunk = false;
        st.limbs = false;
        st.currentStepOk = false;
        st.hint = isArena
          ? 'Entrando sem travar — fique de frente e mostre o corpo todo se der.'
          : 'Posicione o paciente de frente para a câmera mostrando cabeça, tronco e membros.';
        st.currentStepOk = isArena;
        return { stepMeta: null, stepOk: isArena, anchorPt: null, hint: st.hint };
      }

      const fb = getBasicFullBodyMetrics(landmarks);
      st.head = Boolean(fb && fb.headOk);
      st.trunk = Boolean(fb && fb.trunkOk);
      st.limbs = Boolean(fb && fb.limbsOk);
      const framedOk = Boolean(fb && fb.framedOk);
      // Arena não trava: enquadramento é orientação rápida, não barreira.
      // Mesmo com corpo parcial, o boneco mostra o que a câmera vê e o
      // jogo entra; durante a partida a bola passa no erro sem congelar.
      const allOk = isArena ? true : framedOk;
      st.currentStepOk = allOk;

      if (isArena) {
        const missing = fb && fb.missing.length ? fb.missing.join(', ') : '';
        st.hint = framedOk
          ? 'Corpo todo enquadrado! Entrando no corredor...'
          : `Entrando sem travar — se der, mostre: ${missing || 'corpo todo'}.`;
      } else if (allOk) {
        st.hint = 'Cabeça, tronco e membros detectados! Iniciando atividade...';
      } else if (!st.head) {
        st.hint = 'Enquadre a cabeça do paciente na imagem.';
      } else if (!st.trunk) {
        st.hint = 'Afaste um pouco para enquadrar o tronco (ombros e quadril).';
      } else {
        st.hint = 'Mostre os membros (braços ou pernas) no campo da câmera.';
      }

      const anchorPt = fb ? { x1: fb.centerX, y1: fb.centerY, x2: fb.centerX, y2: fb.centerY } : null;
      return { stepMeta: null, stepOk: allOk, anchorPt, hint: st.hint };
    }

    const stepMeta = CALIB_STEPS[state.calibStepIndex - 1] || CALIB_STEPS[0];

    if (!landmarks || landmarks.length === 0) {
      st.currentStepOk = false;
      st.hint = stepMeta.instruction;
      return {
        stepMeta,
        stepOk: false,
        anchorPt: null,
        hint: st.hint
      };
    }

    const axial = getAxialSkeletonPoints(landmarks);
    const lShOk = isPointVisible(landmarks, 11, 0.50);
    const rShOk = isPointVisible(landmarks, 12, 0.50);
    const lElOk = isPointVisible(landmarks, 13, 0.50);
    const rElOk = isPointVisible(landmarks, 14, 0.50);
    const lWrOk = isPointVisible(landmarks, 15, 0.50);
    const rWrOk = isPointVisible(landmarks, 16, 0.50);
    const shSpan = (axial && axial.shSpanNorm > 0) ? axial.shSpanNorm : 0.26;

    let stepOk = false;
    let anchorPt = null;
    let hint = stepMeta.instruction;

    if (state.calibStepIndex === 1) {
      if (axial && axial.nose) {
        const noseCenteredX = Math.abs(axial.nose.normX - 0.5) <= 0.14;
        // Zona vertical do nariz combinando com a nova silhueta (proporções
        // da foto do Ueslei): o guia do nariz fica 0,65×span acima dos
        // ombros, o que na imagem cai em ~0,20 da altura (16:9) a ~0,27
        // (4:3). O limite antigo (0,22) reprovaria quem encaixasse o nariz
        // exatamente no guia em tela larga; ampliado para 0,16.
        const noseZoneY = axial.nose.normY >= 0.16 && axial.nose.normY <= 0.52;
        const headLevel = axial.headRollDeg <= 10;
        stepOk = noseCenteredX && noseZoneY && headLevel;
        anchorPt = { x1: axial.nose.x, y1: axial.nose.y, x2: axial.nose.x, y2: axial.nose.y };

        if (!noseCenteredX || !noseZoneY) {
          hint = 'Centralize o rosto no contorno da cabeça (região do nariz).';
        } else if (!headLevel) {
          hint = 'Endireite a cabeça: evite inclinar lateralmente para travar a cervical.';
        } else {
          hint = 'Nariz centralizado! Mantenha imóvel para travar a cervical...';
        }
      } else {
        hint = 'Posicione o rosto de frente para a câmera.';
      }
    } else if (state.calibStepIndex === 2) {
      if (axial && axial.sternum) {
        const refNoseX = state.baseline.noseX || toScreenX(0.5);
        const plumbOffsetPx = Math.abs(axial.sternum.x - refNoseX);
        const maxPlumbTolPx = Math.max(26, state.drawRect.w * 0.045);
        const sternumZoneY = axial.sternum.normY >= 0.40 && axial.sternum.normY <= 0.72;

        stepOk = (plumbOffsetPx <= maxPlumbTolPx) && sternumZoneY;
        anchorPt = { x1: axial.sternum.x, y1: axial.sternum.y, x2: axial.sternum.x, y2: axial.sternum.y };

        if (!sternumZoneY) {
          hint = 'Enquadre o tórax na silhueta para localizar o esterno.';
        } else if (plumbOffsetPx > maxPlumbTolPx) {
          hint = 'Alinhe o centro do peito (ponto de referência estimado entre os ombros) na vertical abaixo do nariz.';
        } else {
          hint = 'Eixo Nariz ↔ Referência do Tórax em prumo! Mantenha imóvel para travar o tórax...';
        }
      } else {
        hint = 'Mostre os ombros e o tórax para rastrear o esterno.';
      }
    } else if (state.calibStepIndex === 3) {
      if (lShOk && rShOk) {
        const tilt = Math.abs(landmarks[11].y - landmarks[12].y);
        const levelOk = tilt <= shSpan * 0.14;
        stepOk = levelOk;
        anchorPt = {
          x1: toScreenX(landmarks[12].x),
          y1: toScreenY(landmarks[12].y),
          x2: toScreenX(landmarks[11].x),
          y2: toScreenY(landmarks[11].y)
        };

        if (!levelOk) {
          hint = 'Nivele os dois ombros na horizontal (relaxe os trapézios).';
        } else {
          hint = 'Ombros nivelados! Mantenha imóvel para travar a cintura escapular...';
        }
      } else {
        hint = 'Mantenha os dois ombros visíveis dentro da silhueta.';
      }
    } else if (state.calibStepIndex === 4) {
      if (lShOk && rShOk && lElOk && rElOk && lWrOk && rWrOk) {
        const rSh = landmarks[12], rEl = landmarks[14], rWr = landmarks[16];
        const lSh = landmarks[11], lEl = landmarks[13], lWr = landmarks[15];

        const rHeightOk = (rEl.y >= rSh.y - shSpan * 0.08) && (rEl.y <= rSh.y + shSpan * 0.95);
        const lHeightOk = (lEl.y >= lSh.y - shSpan * 0.08) && (lEl.y <= lSh.y + shSpan * 0.95);
        const rAngle = computeJointAngleDeg(rSh, rEl, rWr);
        const lAngle = computeJointAngleDeg(lSh, lEl, lWr);
        const anglesOk = (rAngle >= 60 && rAngle <= 120) && (lAngle >= 60 && lAngle <= 120);

        stepOk = rHeightOk && lHeightOk && anglesOk;
        anchorPt = {
          x1: toScreenX(rEl.x),
          y1: toScreenY(rEl.y),
          x2: toScreenX(lEl.x),
          y2: toScreenY(lEl.y)
        };

        if (!rHeightOk || !lHeightOk) {
          hint = 'Posicione os cotovelos nos círculos ligeiramente abaixo da linha dos ombros.';
        } else if (!anglesOk) {
          hint = 'Dobre os cotovelos formando ângulo próximo a 90°.';
        } else {
          hint = 'Cotovelos posicionados a 90°! Mantenha imóvel para travar...';
        }
      } else {
        hint = 'Enquadre ombros, cotovelos e antebraços na silhueta.';
      }
    } else if (state.calibStepIndex === 5) {
      if (lElOk && rElOk && lWrOk && rWrOk) {
        const rEl = landmarks[14], rWr = landmarks[16];
        const lEl = landmarks[13], lWr = landmarks[15];

        const rAbove = rWr.y < (rEl.y - shSpan * 0.25);
        const lAbove = lWr.y < (lEl.y - shSpan * 0.25);
        const rPlumb = Math.abs(rWr.x - rEl.x) <= shSpan * 0.34;
        const lPlumb = Math.abs(lWr.x - lEl.x) <= shSpan * 0.34;

        stepOk = rAbove && lAbove && rPlumb && lPlumb;
        anchorPt = {
          x1: toScreenX(rWr.x),
          y1: toScreenY(rWr.y),
          x2: toScreenX(lWr.x),
          y2: toScreenY(lWr.y)
        };

        if (!rAbove || !lAbove) {
          hint = 'Eleve as duas mãos até os marcadores superiores da silhueta.';
        } else if (!rPlumb || !lPlumb) {
          hint = 'Alinhe os antebraços na vertical exatamente acima dos cotovelos.';
        } else {
          hint = 'Mãos alinhadas! Concluindo bloqueio completo...';
        }
      } else {
        hint = 'Mantenha as duas mãos abertas visíveis na parte superior.';
      }
    }

    st.currentStepOk = stepOk;
    st.hint = hint;

    return { stepMeta, stepOk, anchorPt, hint };
  }

  function commitCurrentCalibrationStep(landmarks) {
    const axial = landmarks ? getAxialSkeletonPoints(landmarks) : null;
    const step = state.calibStepIndex;

    if (step === 1 && axial && axial.nose) {
      state.baseline.noseX = axial.nose.x;
      state.baseline.noseY = axial.nose.y;
      state.baseline.headRollDeg = axial.headRollDeg;
      state.calibStatus.cervical = true;
    } else if (step === 2 && axial && axial.sternum) {
      state.baseline.sternumX = axial.sternum.x;
      state.baseline.sternumY = axial.sternum.y;
      state.baseline.axialDistPx = Math.max(40, Math.abs(state.baseline.sternumY - state.baseline.noseY));
      state.calibStatus.thoracic = true;
    } else if (step === 3 && landmarks && landmarks[11] && landmarks[12]) {
      state.baseline.rShoulderX = toScreenX(landmarks[12].x);
      state.baseline.rShoulderY = toScreenY(landmarks[12].y);
      state.baseline.lShoulderX = toScreenX(landmarks[11].x);
      state.baseline.lShoulderY = toScreenY(landmarks[11].y);
      state.baseline.shoulderCenterX = (state.baseline.rShoulderX + state.baseline.lShoulderX) / 2;
      state.baseline.shoulderCenterY = (state.baseline.rShoulderY + state.baseline.lShoulderY) / 2;
      state.baseline.shoulderWidthPx = Math.max(60, Math.round(Math.abs(state.baseline.lShoulderX - state.baseline.rShoulderX)));
      state.calibStatus.shoulders = true;
    } else if (step === 4 && landmarks && landmarks[13] && landmarks[14]) {
      state.baseline.rElbowX = toScreenX(landmarks[14].x);
      state.baseline.rElbowY = toScreenY(landmarks[14].y);
      state.baseline.lElbowX = toScreenX(landmarks[13].x);
      state.baseline.lElbowY = toScreenY(landmarks[13].y);
      if (landmarks[12] && landmarks[16]) {
        state.baseline.rElbowAngleDeg = Math.round(computeJointAngleDeg(landmarks[12], landmarks[14], landmarks[16]));
      }
      if (landmarks[11] && landmarks[15]) {
        state.baseline.lElbowAngleDeg = Math.round(computeJointAngleDeg(landmarks[11], landmarks[13], landmarks[15]));
      }
      state.calibStatus.elbows = true;
    } else if (step === 5 && landmarks && landmarks[15] && landmarks[16]) {
      state.baseline.rWristX = toScreenX(landmarks[16].x);
      state.baseline.rWristY = toScreenY(landmarks[16].y);
      state.baseline.lWristX = toScreenX(landmarks[15].x);
      state.baseline.lWristY = toScreenY(landmarks[15].y);
      state.calibStatus.hands = true;
      state.calibStatus.allRequiredOk = true;
      state.baseline.calibrated = true;
      state.baseline.method = 'Bloqueio Sequencial em 5 Etapas';
      storeBaselineNorm();
      return true;
    }

    if (state.calibStepIndex < 5) {
      state.calibStepIndex += 1;
      state.calibHoldStart = 0;
      state.calibAnchor = null;
      state.calibStatus.currentStepOk = false;
    }
    return false;
  }

  function capturePosturalBaseline(methodLabel, canvasW, canvasH) {
    const lm = state.smoothedLandmarks;
    const axial = lm ? getAxialSkeletonPoints(lm) : null;
    const hasShoulders = lm && lm[11] && lm[12];

    const shCenterX = axial && axial.shoulderMid ? axial.shoulderMid.x : canvasW * 0.5;
    const shCenterY = axial && axial.shoulderMid ? axial.shoulderMid.y : canvasH * 0.50;
    const noseX = axial && axial.nose ? axial.nose.x : shCenterX;
    const noseY = axial && axial.nose ? axial.nose.y : canvasH * 0.37;
    const sternumX = axial && axial.sternum ? axial.sternum.x : shCenterX;
    const sternumY = axial && axial.sternum ? axial.sternum.y : canvasH * 0.56;
    const shWidth = hasShoulders ? Math.max(60, Math.round(Math.abs(toScreenX(lm[11].x) - toScreenX(lm[12].x)))) : Math.round(canvasW * 0.25);

    state.baseline = {
      calibrated: Boolean(hasShoulders && axial && axial.nose && axial.sternum),
      method: methodLabel,
      noseX,
      noseY,
      headRollDeg: axial ? axial.headRollDeg : 0,
      sternumX,
      sternumY,
      axialDistPx: Math.max(40, Math.abs(sternumY - noseY)),
      rShoulderX: hasShoulders ? toScreenX(lm[12].x) : shCenterX - shWidth / 2,
      rShoulderY: hasShoulders ? toScreenY(lm[12].y) : shCenterY,
      lShoulderX: hasShoulders ? toScreenX(lm[11].x) : shCenterX + shWidth / 2,
      lShoulderY: hasShoulders ? toScreenY(lm[11].y) : shCenterY,
      shoulderCenterX: shCenterX,
      shoulderCenterY: shCenterY,
      shoulderWidthPx: shWidth,
      rElbowX: lm && lm[14] ? toScreenX(lm[14].x) : canvasW * 0.20,
      // Reserva na mesma proporção da silhueta nova (foto): cotovelo a
      // 0,38×largura-dos-ombros abaixo do centro dos ombros.
      rElbowY: lm && lm[14] ? toScreenY(lm[14].y) : shCenterY + shWidth * 0.38,
      lElbowX: lm && lm[13] ? toScreenX(lm[13].x) : canvasW * 0.80,
      lElbowY: lm && lm[13] ? toScreenY(lm[13].y) : shCenterY + shWidth * 0.38,
      rElbowAngleDeg: 90,
      lElbowAngleDeg: 90,
      rWristX: lm && lm[16] ? toScreenX(lm[16].x) : canvasW * 0.20,
      rWristY: lm && lm[16] ? toScreenY(lm[16].y) : canvasH * 0.28,
      lWristX: lm && lm[15] ? toScreenX(lm[15].x) : canvasW * 0.80,
      lWristY: lm && lm[15] ? toScreenY(lm[15].y) : canvasH * 0.28,
      geomNorm: null
    };
    storeBaselineNorm();
  }

  function evaluateLivePosturalCompensations(landmarks) {
    if (state.segmentMode === 'full_body') {
      state.livePostureWarning = '';
      return;
    }
    if (!state.baseline.calibrated || !landmarks) {
      state.livePostureWarning = '';
      return;
    }

    // A6: revalida a baseline contra a geometria atual antes de comparar.
    refreshBaselineGeometry();

    const now = performance.now();
    const axial = getAxialSkeletonPoints(landmarks);
    const shWidth = Math.max(80, state.baseline.shoulderWidthPx || 180);
    const pm = state.metrics.posture;
    const cd = state.postureAlertCooldowns;
    const warnings = [];

    if (axial && axial.nose && axial.sternum) {
      const dxHead = Math.abs(axial.nose.x - axial.sternum.x);
      const dyHead = Math.max(35, axial.sternum.y - axial.nose.y);
      const headLatDeg = Math.round((Math.atan2(dxHead, dyHead) * 180) / Math.PI);
      const effectiveHeadDeg = Math.max(headLatDeg, Math.round(axial.headRollDeg));

      if (effectiveHeadDeg > 11) {
        pm.headTiltSamples.push(effectiveHeadDeg);
        if (effectiveHeadDeg > pm.headMaxTiltDeg) pm.headMaxTiltDeg = effectiveHeadDeg;
        if (now - cd.head > 2200) {
          cd.head = now;
          pm.headTiltEpisodes += 1;
        }
        warnings.push(`Inclinação lateral de cabeça (${effectiveHeadDeg}°)`);
      }

      const trunkShiftX = Math.abs(axial.sternum.x - state.baseline.sternumX);
      // A4 (auditoria): isto é um ÍNDICE ad hoc (deslocamento ÷ largura dos
      // ombros × 1,4), não um ângulo anatômico de tronco. Não usar "°".
      const trunkLatIndex = Math.round((Math.atan2(trunkShiftX, shWidth * 1.4) * 180) / Math.PI);
      if (trunkShiftX > shWidth * 0.17) {
        if (trunkLatIndex > pm.trunkMaxLateralDeg) pm.trunkMaxLateralDeg = trunkLatIndex;
        if (now - cd.trunkLat > 2200) {
          cd.trunkLat = now;
          pm.trunkLateralEpisodes += 1;
        }
        warnings.push(`Desvio lateral de tronco (índice ${trunkLatIndex})`);
      }

      if (isPointVisible(landmarks, 11, 0.48) && isPointVisible(landmarks, 12, 0.48)) {
        const liveShWidth = Math.abs(toScreenX(landmarks[11].x) - toScreenX(landmarks[12].x));
        const widthExpansionPct = Math.round(((liveShWidth - shWidth) / shWidth) * 100);
        const sternumDropPx = axial.sternum.y - state.baseline.sternumY;

        if (widthExpansionPct > 16 && sternumDropPx > shWidth * 0.08) {
          if (widthExpansionPct > pm.trunkMaxAnteriorPct) pm.trunkMaxAnteriorPct = widthExpansionPct;
          if (now - cd.trunkAnt > 2400) {
            cd.trunkAnt = now;
            pm.trunkAnteriorEpisodes += 1;
          }
          // A4: esta métrica mede expansão aparente da largura dos ombros +
          // queda do ponto de referência do tórax — não inclinação anterior.
          warnings.push('Possível aproximação anterior do tronco (índice por largura dos ombros — mantenha costas apoiadas)');
        }
      }
    }

    if (isPointVisible(landmarks, 12, 0.48)) {
      const rShY = toScreenY(landmarks[12].y);
      const elevR = state.baseline.rShoulderY - rShY;
      if (elevR > shWidth * 0.15) {
        const pct = Math.round((elevR / shWidth) * 100);
        if (pct > pm.shoulderMaxElevPct) pm.shoulderMaxElevPct = pct;
        if (now - cd.shoulderR > 2200) {
          cd.shoulderR = now;
          pm.shoulderElevRightEpisodes += 1;
        }
        warnings.push('Elevação compensatória de Ombro Direito');
      }
    }
    if (isPointVisible(landmarks, 11, 0.48)) {
      const lShY = toScreenY(landmarks[11].y);
      const elevL = state.baseline.lShoulderY - lShY;
      if (elevL > shWidth * 0.15) {
        const pct = Math.round((elevL / shWidth) * 100);
        if (pct > pm.shoulderMaxElevPct) pm.shoulderMaxElevPct = pct;
        if (now - cd.shoulderL > 2200) {
          cd.shoulderL = now;
          pm.shoulderElevLeftEpisodes += 1;
        }
        warnings.push('Elevação compensatória de Ombro Esquerdo');
      }
    }

    const checkWrist = (elIdx, wrIdx, idxFinger, pinkyIdx, side) => {
      if (!isPointVisible(landmarks, elIdx, 0.48) || !isPointVisible(landmarks, wrIdx, 0.48)) return;
      const hasIdx = isPointVisible(landmarks, idxFinger, 0.45);
      const hasPinky = isPointVisible(landmarks, pinkyIdx, 0.45);
      if (!hasIdx && !hasPinky) return;

      const elX = toScreenX(landmarks[elIdx].x), elY = toScreenY(landmarks[elIdx].y);
      const wrX = toScreenX(landmarks[wrIdx].x), wrY = toScreenY(landmarks[wrIdx].y);
      const handX = hasIdx && hasPinky
        ? (toScreenX(landmarks[idxFinger].x) + toScreenX(landmarks[pinkyIdx].x)) / 2
        : toScreenX(landmarks[hasIdx ? idxFinger : pinkyIdx].x);
      const handY = hasIdx && hasPinky
        ? (toScreenY(landmarks[idxFinger].y) + toScreenY(landmarks[pinkyIdx].y)) / 2
        : toScreenY(landmarks[hasIdx ? idxFinger : pinkyIdx].y);

      const devDeg = Math.round(computeVectorAngleDeg(wrX - elX, wrY - elY, handX - wrX, handY - wrY));
      if (devDeg > 26 && devDeg < 110) {
        if (devDeg > pm.wristMaxDevDeg) pm.wristMaxDevDeg = devDeg;
        if (side === 'right' && now - cd.wristR > 2400) {
          cd.wristR = now;
          pm.wristDevRightEpisodes += 1;
        } else if (side === 'left' && now - cd.wristL > 2400) {
          cd.wristL = now;
          pm.wristDevLeftEpisodes += 1;
        }
      }
    };

    checkWrist(14, 16, 20, 18, 'right');
    checkWrist(13, 15, 19, 17, 'left');

    state.livePostureWarning = warnings.length > 0 ? warnings[0] : '';
  }

  function recordReachElbowAngle(side, landmarks) {
    if (!landmarks) return;
    const pm = state.metrics.posture;
    if (side === 'right' && isPointVisible(landmarks, 12, 0.45) && isPointVisible(landmarks, 14, 0.45) && isPointVisible(landmarks, 16, 0.45)) {
      const deg = Math.round(computeJointAngleDeg(landmarks[12], landmarks[14], landmarks[16]));
      if (deg >= 30 && deg <= 180) pm.elbowReachAnglesRight.push(deg);
    } else if (side === 'left' && isPointVisible(landmarks, 11, 0.45) && isPointVisible(landmarks, 13, 0.45) && isPointVisible(landmarks, 15, 0.45)) {
      const deg = Math.round(computeJointAngleDeg(landmarks[11], landmarks[13], landmarks[15]));
      if (deg >= 30 && deg <= 180) pm.elbowReachAnglesLeft.push(deg);
    }
  }

  function resetSessionState() {
    clearRecordedVideo();
    state.sessionCode = '';
    ensureSessionCode();
    state.score = 0;
    state.targetCount = 0;
    state.target = null;
    state.wave1 = null;
    state.adventure = {
      arenaStars: 0, arenaPhaseIndex: 0, arenaMapIndex: 0, arenaCycle: 1,
      arenaMapsCompleted: 0, arenaCompleted: false,
      arenaLives: ARENA_MAX_LIVES, arenaMaxLives: ARENA_MAX_LIVES,
      arenaOutcome: null, arenaBestStreak: 0, arenaMapReached: 1
    };
    state.zoneChallenge = null;
    state.particles = [];
    state.shockwaves = [];
    state.floatingTexts = [];
    state.ecoThrottle = false;
    state.sessionStartedAt = performance.now();
    // O perfil do aparelho manda desde o primeiro quadro: celular/tablet
    // já nascem leves, sem esperar segundos ruins para a adaptação agir.
    applyDeviceProfile(state.deviceProfile || detectDeviceProfile({}), { initial: true });
    state.lowFpsStreak = 0;
    state.calibHoldStart = 0;
    state.calibAnchor = null;
    state.lastWrongWarnTime = -10000;
    state.wrongLimbBanner = null;
    state.livePostureWarning = '';
    state.postureAlertCooldowns = {
      head: 0,
      trunkLat: 0,
      trunkAnt: 0,
      shoulderR: 0,
      shoulderL: 0,
      wristR: 0,
      wristL: 0
    };
    state.remainingSec = state.durationSec;

    state.perf.fpsSamples = [];
    state.perf.minFps = 0;
    state.perf.maxFps = 0;
    state.perf.frameDropsBelow30 = 0;
    state.perf.frameDropsBelow24 = 0;
    state.perf.ecoActivated = false;
    state.perf.aiLatencySamples = [];
    state.perf.poseFpsSamples = [];
    state.perf.recentFrameMs = [];
    state.perf.recentPoseFps = [];
    state.perf.recentPresentedAt = [];
    state.perf.recentGeneratedAt = [];
    state.perf.presentedFrames = 0;
    state.perf.generatedFrames = 0;
    state.frameGeneration = null;
    state.poseFps = 0;
    state.poseIntervalMs = 0;
    state.poseInterpolation = null;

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
      zones: { supEsq: 0, supDir: 0, infEsq: 0, infDir: 0 },
      posture: {
        headTiltEpisodes: 0,
        headMaxTiltDeg: 0,
        headTiltSamples: [],
        trunkLateralEpisodes: 0,
        trunkMaxLateralDeg: 0,
        trunkAnteriorEpisodes: 0,
        trunkMaxAnteriorPct: 0,
        shoulderElevRightEpisodes: 0,
        shoulderElevLeftEpisodes: 0,
        shoulderMaxElevPct: 0,
        elbowReachAnglesRight: [],
        elbowReachAnglesLeft: [],
        wristDevRightEpisodes: 0,
        wristDevLeftEpisodes: 0,
        wristMaxDevDeg: 0
      }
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

  // Perfil por aparelho: a revisão anterior melhorou no notebook, mas
  // celular/tablet continuaram disputando câmera, rastreio, desenho e
  // gravação. Aqui o aparelho fraco já nasce leve; o forte não é preso.
  function deviceProfileBase(key, label, shortLabel, frameBudgetCeiling, extra = {}) {
    return {
      key,
      label,
      shortLabel,
      // Todo mundo nasce na régua mais baixa: degrau 0 / Q3. O perfil só
      // define até onde pode subir depois de provar folga.
      initialQualityLevel: 3,
      qualityFloor: 0,
      frameBudgetCeiling,
      stableWindowMs: 4000,
      upCooldownMs: 5000,
      // Varredura contínua: janela curta de decisão durante toda a
      // partida, prova depois de subir e espera longa/progressiva se o
      // degrau novo derrubar o desempenho.
      scanIntervalMs: 500,
      trialWindowMs: 3000,
      learnedRetryBaseMs: 30000,
      learnedRetryMaxMs: 120000,
      exceptionalWindowMs: 12000,
      lightweight: frameBudgetCeiling <= 2,
      cameraWidth: 640,
      cameraHeight: 360,
      cameraFrameRate: 30,
      aiInputWidth: 256,
      aiInputMinWidth: 192,
      poseTargetFps: 24,
      poseMinYieldMs: 12,
      modelComplexityArena: 0,
      modelComplexityUpper: 1,
      smoothLandmarksArena: false,
      smoothLandmarksUpper: true,
      recordFps: 24,
      recordBitrate: 1400000,
      ...extra
    };
  }
  function detectDeviceProfile(env = {}) {
    if (env && env.key && typeof env.initialQualityLevel === 'number') return { ...env };
    const width = Number(env.width) || 1280;
    const height = Number(env.height) || 800;
    const shortest = Math.min(width, height);
    const longest = Math.max(width, height);
    const touch = Number(env.maxTouchPoints) > 0 || env.pointerCoarse === true;
    const cores = Number(env.hardwareConcurrency) || 0;
    const memory = Number(env.deviceMemory) || 0;
    const manualLightweight = env.manualLightweight === true;
    const qualityMode = env.qualityMode || state.qualityMode || 'hd';

    let profile;
    const strongTouchNotebook = touch && longest >= 1280 && shortest >= 700 &&
      cores >= 8 && memory >= 8;
    if (touch && !strongTouchNotebook && shortest < 600) {
      profile = deviceProfileBase('phone', 'Celular leve', 'Celular', 2, { stableWindowMs: 4000, upCooldownMs: 5000 });
    } else if (touch && !strongTouchNotebook) {
      profile = deviceProfileBase('tablet', 'Tablet leve', 'Tablet', 3, {
        stableWindowMs: 3500, upCooldownMs: 4500, recordBitrate: 1800000
      });
    } else if ((cores > 0 && cores <= 2) || (memory > 0 && memory <= 2)) {
      profile = deviceProfileBase('notebook_light', 'Notebook leve', 'Notebook', 2, {
        stableWindowMs: 3500, upCooldownMs: 4500, recordBitrate: 1400000
      });
    } else if ((cores > 0 && cores <= 4) || (memory > 0 && memory <= 4)) {
      profile = deviceProfileBase('notebook_balanced', 'Notebook equilibrado', 'Notebook', 3, {
        stableWindowMs: 2500, upCooldownMs: 3500, scanIntervalMs: 500, trialWindowMs: 2000,
        aiInputWidth: 288, poseTargetFps: 24, poseMinYieldMs: 10,
        recordFps: 24, recordBitrate: 1800000
      });
    } else {
      profile = deviceProfileBase('notebook', 'Notebook', 'Notebook', 4, {
        lightweight: false,
        stableWindowMs: 1500, upCooldownMs: 2000, scanIntervalMs: 250, trialWindowMs: 1500,
        aiInputWidth: 320, poseTargetFps: 30, poseMinYieldMs: 8,
        recordFps: 30, recordBitrate: 2500000
      });
    }

    if (manualLightweight) {
      profile = {
        ...profile,
        key: profile.key.endsWith('_manual_light') ? profile.key : `${profile.key}_manual_light`,
        label: profile.label.includes('leve manual') ? profile.label : `${profile.label} leve manual`,
        initialQualityLevel: 3,
        qualityFloor: 0,
        frameBudgetCeiling: Math.min(2, profile.frameBudgetCeiling),
        lightweight: true,
        cameraWidth: 640,
        cameraHeight: 360,
        aiInputWidth: Math.min(256, profile.aiInputWidth),
        aiInputMinWidth: 192,
        poseTargetFps: Math.min(24, profile.poseTargetFps),
        poseMinYieldMs: Math.max(12, profile.poseMinYieldMs),
        modelComplexityArena: 0,
        smoothLandmarksArena: false,
        recordFps: Math.min(24, profile.recordFps),
        recordBitrate: Math.min(1400000, profile.recordBitrate)
      };
    }
    return profile;
  }
  function applyDeviceProfile(envOrProfile, options = {}) {
    const profile = detectDeviceProfile(envOrProfile || {});
    state.deviceProfile = profile;
    state.perf.profileLabel = profile.label;
    if (!options.preserveQuality || !state.frameBudget || state.frameBudget.profileKey !== profile.key) {
      resetFrameBudget(profile);
    } else {
      ensureFrameBudget(profile);
    }
    syncQualityFromBudget();
    const rec = recordingSettingsFor(profile);
    state.perf.recordingLabel = `${rec.fps} fps`;
    if (state.adaptiveQuality) {
      state.adaptiveQuality.frameMsAvg = PRESENTATION_FRAME_MS;
      state.adaptiveQuality.lastChangeAt = 0;
    }
    return profile;
  }
  function currentDeviceProfile() {
    return state.deviceProfile || applyDeviceProfile({});
  }
  // Orçamento de leitura do corpo: mirar 24 leituras/s no celular/tablet
  // (30 no notebook), sempre deixando respiro para o desenho. Se a leitura
  // demorar muito, o alvo cai em vez de saturar o aparelho; a interpolação
  // completa o movimento entre leituras.
  function aiTargetFps(profile, aiLatencyMs, qualityLevel) {
    const p = profile || currentDeviceProfile();
    const settings = frameBudgetSettings(p);
    let target = Math.min(p.poseTargetFps || 24, settings.poseTargetFps);
    const latency = Number(aiLatencyMs) || 0;
    if (latency > 65) target = Math.min(target, 18);
    else if (latency > 48) target = Math.min(target, 20);
    else if (latency > 38 && p.lightweight) target = Math.min(target, 22);
    return Math.max(15, target);
  }
  function nextAiDelayMs(profile, sendMs, aiLatencyMs, qualityLevel) {
    const p = profile || currentDeviceProfile();
    const target = aiTargetFps(p, aiLatencyMs, qualityLevel);
    const periodMs = 1000 / target;
    const spent = Math.max(0, Number(sendMs) || 0);
    const minYield = p.poseMinYieldMs || 10;
    if (spent >= periodMs) return Math.max(minYield, Math.min(24, minYield + 6));
    return Math.max(minYield, Math.round(periodMs - spent));
  }
  function aiInputWidthFor(profile, aiLatencyMs, qualityLevel) {
    const p = profile || currentDeviceProfile();
    const latency = Number(aiLatencyMs) || 0;
    const settings = frameBudgetSettings(p);
    let width = Math.min(p.aiInputWidth || 256, settings.aiInputWidth);
    if (latency > 55) width = Math.min(width, p.aiInputMinWidth || 192);
    return width;
  }

  // Q continua existindo como leitura rápida, mas quem manda é a escada
  // de degraus: Q3 = degrau 0 (mais leve), Q0 = degrau alto.
  const ADAPTIVE_QUALITY_LEVELS = [
    { level: 0, label: 'Completa', effectsScale: 0.35, pipIntervalMs: 200, canvasMaxWidth: 1024, canvasMaxHeight: 640 },
    { level: 1, label: 'Equilibrada', effectsScale: 0.15, pipIntervalMs: 333, canvasMaxWidth: 896, canvasMaxHeight: 560 },
    { level: 2, label: 'Leve automática', effectsScale: 0, pipIntervalMs: 500, canvasMaxWidth: 768, canvasMaxHeight: 480 },
    { level: 3, label: 'Mínima automática', effectsScale: 0, pipIntervalMs: 1000, canvasMaxWidth: 640, canvasMaxHeight: 400 }
  ];
  function applyAdaptiveQualityLevel(level, now, options = {}) {
    const rung = Math.max(0, Math.min(3, 3 - (level | 0)));
    return setFrameBudgetRung(rung, typeof now === 'number' ? now : performance.now(),
      options.initial ? 'medindo' : 'estável', 'qualidade ajustada pela escada de 60 fps');
  }
  function adaptiveQualityLevel() {
    syncQualityFromBudget();
    return state.adaptiveQuality ? state.adaptiveQuality.level || 0 : 3;
  }
  function arenaEffectsScale() {
    if (waveCfg().lightweight) return 0;
    return frameBudgetSettings().effectsScale;
  }
  // Varredura contínua com orçamento rígido de 16,7 ms e aprendizado:
  // - janelas curtas e regulares durante toda a partida miram 60;
  // - com folga real, sobe um pouquinho no visual e entra em prova;
  // - se a prova derrubar o desempenho, volta ao degrau seguro anterior
  //   e marca teto aprendido da sessão, com espera longa/progressiva;
  // - pico isolado fora da prova desce/protege, mas não condena o degrau;
  // - faixa do meio não muda nada, para não oscilar.
  // Nunca altera velocidade da bola, vidas ou regra do jogo. Resolução
  // interna que exige resize continua valendo só na próxima
  // calibração/sessão; efeitos/detalhe/PiP/HUD seguros mudam na partida.
  function frameBudgetScanDue(budget, profile, at) {
    const interval = Math.max(100, profile.scanIntervalMs || 500);
    if (typeof budget.nextScanAt !== 'number') {
      budget.lastScanAt = at;
      budget.nextScanAt = at + interval;
      budget.scanCount = (budget.scanCount || 0) + 1;
      return true;
    }
    if (at >= budget.nextScanAt) {
      budget.lastScanAt = at;
      // Grade fixa de varredura: avança pelos encaixes vencidos sem
      // derivar alguns ms a cada janela e sem rajada de decisões.
      do { budget.nextScanAt += interval; } while (budget.nextScanAt <= at);
      budget.scanCount = (budget.scanCount || 0) + 1;
      return true;
    }
    return false;
  }
  function completeFrameBudgetTrial(budget, at) {
    if (typeof budget.trialRung !== 'number' || at <= (budget.trialUntil || 0)) return false;
    budget.safeRung = Math.max(budget.safeRung || 0, budget.trialRung);
    budget.trialRung = null;
    budget.trialFromRung = null;
    budget.trialStartedAt = 0;
    budget.trialUntil = 0;
    budget.direction = budget.rung >= budget.ceiling ? 'estável' : 'medindo';
    budget.reason = budget.rung >= budget.ceiling
      ? 'degrau provado; estável no teto seguro'
      : 'degrau provado; varredura continua mirando 60';
    budget.lastScanDecision = budget.direction;
    return true;
  }
  function failFrameBudgetTrial(budget, profile, at) {
    const failedRung = budget.trialRung;
    const safeRung = Math.max(0, Math.min(failedRung - 1,
      typeof budget.trialFromRung === 'number' ? budget.trialFromRung : budget.safeRung || 0));
    budget.failedRungs = budget.failedRungs || {};
    budget.failedRungs[failedRung] = (budget.failedRungs[failedRung] || 0) + 1;
    const failures = budget.failedRungs[failedRung];
    const baseWait = profile.learnedRetryBaseMs || 30000;
    const maxWait = profile.learnedRetryMaxMs || 120000;
    const waitMs = Math.min(maxWait, baseWait * Math.pow(2, failures - 1));
    budget.learnedCeiling = safeRung;
    budget.safeRung = safeRung;
    budget.lastFailedRung = failedRung;
    budget.retryNotBefore = at + waitMs;
    budget.exceptionalSince = null;
    budget.trialRung = null;
    budget.trialFromRung = null;
    budget.trialStartedAt = 0;
    budget.trialUntil = 0;
    budget.ceiling = effectiveFrameBudgetCeiling(budget);
    setFrameBudgetRung(safeRung, at, 'teto aprendido',
      `degrau ${failedRung} derrubou o desempenho na prova; voltou ao degrau seguro ${safeRung} e só tenta de novo após espera longa, folga excepcional sustentada, mudança relevante ou nova sessão`);
    budget.protectUntil = at + 8000;
    return true;
  }
  function recordFrameTime(frameMs, now, workMs) {
    if (!Number.isFinite(frameMs) || frameMs <= 0 || frameMs > 250) return state.adaptiveQuality;
    const at = typeof now === 'number' ? now : performance.now();
    const profile = currentDeviceProfile();
    const budget = ensureFrameBudget(profile);
    const scanDue = frameBudgetScanDue(budget, profile, at);
    const q = syncQualityFromBudget();
    q.frameMsAvg = (q.frameMsAvg || PRESENTATION_FRAME_MS) * 0.78 + frameMs * 0.22;
    budget.frameMsAvg = q.frameMsAvg;
    if (Number.isFinite(workMs) && workMs >= 0) {
      budget.workMsAvg = budget.workMsAvg ? budget.workMsAvg * 0.78 + workMs * 0.22 : workMs;
    }
    state.perf.recentFrameMs.push(frameMs);
    if (state.perf.recentFrameMs.length > 180) {
      state.perf.recentFrameMs.splice(0, state.perf.recentFrameMs.length - 180);
    }

    completeFrameBudgetTrial(budget, at);
    const trialActive = typeof budget.trialRung === 'number' && budget.rung === budget.trialRung;
    const severe = frameMs >= 34 || q.frameMsAvg >= 27 || budget.workMsAvg >= 22;
    const over = frameMs > 20.5 || q.frameMsAvg > 18.5 || budget.workMsAvg > 15.5;
    if (severe || over) {
      budget.overStreak = (budget.overStreak || 0) + 1;
      budget.stableSince = null;
      budget.exceptionalSince = null;
      if (severe || budget.overStreak >= 2) {
        if (trialActive) {
          // Perdeu desempenho logo depois de subir: não é pico qualquer.
          // Volta ao seguro anterior e aprende o teto desta sessão.
          failFrameBudgetTrial(budget, profile, at);
        } else {
          const drop = severe && (frameMs >= 50 || q.frameMsAvg >= 34) ? 2 : 1;
          const isolated = severe && budget.overStreak === 1;
          if (isolated) budget.isolatedDropCount = (budget.isolatedDropCount || 0) + 1;
          const nextRung = Math.max(0, budget.rung - drop);
          budget.safeRung = Math.min(budget.safeRung || 0, nextRung);
          setFrameBudgetRung(nextRung, at, 'protegendo 60',
            isolated
              ? 'pico isolado estourou o orçamento; desceu para proteger 60 sem condenar o degrau'
              : 'quadros acima do orçamento de 60 fps; desceu para proteger 60');
        }
      } else if (trialActive) {
        budget.direction = 'provando degrau';
        budget.reason = `provando degrau ${budget.trialRung}; quadro acima do orçamento, observando a prova`;
        budget.lastScanDecision = budget.direction;
        budget.protectUntil = Math.max(budget.protectUntil || 0, at + 2000);
      } else {
        budget.direction = 'protegendo 60';
        budget.reason = 'quadro acima do orçamento; observando antes de descer';
        budget.lastScanDecision = budget.direction;
        budget.protectUntil = Math.max(budget.protectUntil || 0, at + 2000);
      }
      return syncQualityFromBudget();
    }

    budget.overStreak = 0;
    const hasHeadroom = q.frameMsAvg <= 17.4 && frameMs <= 19.5 &&
      budget.workMsAvg > 0 && budget.workMsAvg <= 10.5;
    const exceptionalHeadroom = q.frameMsAvg <= 17.0 && frameMs <= 18.5 &&
      budget.workMsAvg > 0 && budget.workMsAvg <= 6.5;
    if (exceptionalHeadroom) {
      if (typeof budget.exceptionalSince !== 'number') budget.exceptionalSince = at;
    } else {
      budget.exceptionalSince = null;
    }

    if (!hasHeadroom) {
      // Faixa de histerese: nem sobe nem desce. Sem folga comprovada,
      // a janela de subida recomeça, mas a varredura continua.
      budget.stableSince = null;
      if (trialActive) {
        budget.direction = 'provando degrau';
        budget.reason = `provando degrau ${budget.trialRung}; ainda sem folga para nova subida`;
      } else if (typeof budget.learnedCeiling === 'number' && budget.rung >= budget.learnedCeiling) {
        budget.direction = 'teto aprendido';
        budget.reason = `teto aprendido no degrau ${budget.learnedCeiling}; varredura segue sem repetir o degrau reprovado`;
      } else if (at >= (budget.protectUntil || 0)) {
        budget.direction = budget.rung >= budget.ceiling ? 'estável' : 'medindo';
        budget.reason = budget.rung >= budget.ceiling
          ? 'no teto seguro deste aparelho; varredura continua'
          : 'sem folga suficiente para subir; varredura continua';
      }
      budget.lastScanDecision = budget.direction;
      return syncQualityFromBudget();
    }

    if (typeof budget.stableSince !== 'number') budget.stableSince = at;
    const stableWindowMs = profile.stableWindowMs || 4000;
    const upCooldownMs = profile.upCooldownMs || 5000;
    const sinceChange = budget.lastChangeAt ? at - budget.lastChangeAt : Infinity;

    // Teto aprendido só reabre depois da espera longa/progressiva ou de
    // folga excepcional sustentada. Isso evita o vai-e-volta visual de
    // tentar o mesmo degrau a cada poucos segundos.
    if (typeof budget.learnedCeiling === 'number' && scanDue) {
      const exceptionalWindowMs = profile.exceptionalWindowMs || 12000;
      const exceptionalSustained = typeof budget.exceptionalSince === 'number' &&
        at - budget.exceptionalSince >= exceptionalWindowMs;
      if (at >= (budget.retryNotBefore || 0) || exceptionalSustained) {
        const reopenedByExceptional = exceptionalSustained && at < (budget.retryNotBefore || 0);
        budget.learnedCeiling = null;
        budget.retryNotBefore = 0;
        budget.ceiling = effectiveFrameBudgetCeiling(budget);
        budget.direction = 'medindo';
        budget.reason = reopenedByExceptional
          ? 'folga excepcional sustentada; varredura pode provar o degrau de novo'
          : 'espera do teto aprendido terminou; varredura pode provar o degrau de novo';
        budget.lastScanDecision = budget.direction;
      }
    }

    const learnedBlocksRise = typeof budget.learnedCeiling === 'number' &&
      budget.rung >= budget.learnedCeiling;
    if (scanDue && !trialActive && !learnedBlocksRise &&
        budget.rung < budget.ceiling &&
        at - budget.stableSince >= stableWindowMs &&
        sinceChange >= upCooldownMs &&
        at >= (budget.protectUntil || 0)) {
      const fromRung = budget.rung;
      const nextRung = fromRung + 1;
      setFrameBudgetRung(nextRung, at, 'subindo',
        'varredura achou folga real; subiu um pouquinho no visual e vai provar o degrau');
      budget.safeRung = Math.max(0, Math.min(budget.safeRung || 0, fromRung));
      budget.trialRung = nextRung;
      budget.trialFromRung = fromRung;
      budget.trialStartedAt = at;
      budget.trialUntil = at + (profile.trialWindowMs || 3000);
      // A janela estável recomeça na prova: nova subida só depois de
      // provar este degrau, cumprir a espera e achar folga de novo.
      budget.stableSince = at;
    } else if (trialActive) {
      // O quadro da subida mostra “subindo”; os seguintes mostram a prova.
      if (at > (budget.trialStartedAt || 0)) {
        budget.direction = 'provando degrau';
        budget.reason = `provando degrau ${budget.trialRung}; se perder desempenho, volta ao degrau seguro ${budget.trialFromRung}`;
        budget.lastScanDecision = budget.direction;
      }
    } else if (learnedBlocksRise) {
      budget.direction = 'teto aprendido';
      budget.reason = `teto aprendido no degrau ${budget.learnedCeiling}; aguardando espera longa ou folga excepcional sustentada`;
      budget.lastScanDecision = budget.direction;
    } else if (at >= (budget.protectUntil || 0)) {
      budget.direction = budget.rung >= budget.ceiling ? 'estável' : 'medindo';
      budget.reason = budget.rung >= budget.ceiling
        ? 'estável no teto seguro; varredura continua mirando 60'
        : 'varredura com folga; aguardando janela para subir um pouquinho';
      budget.lastScanDecision = budget.direction;
    }
    return syncQualityFromBudget();
  }

  function percentile(values, ratio) {
    if (!values.length) return 0;
    const sorted = [...values].sort((a, b) => a - b);
    const idx = Math.max(0, Math.min(sorted.length - 1, Math.floor(ratio * sorted.length)));
    return sorted[idx];
  }
  function getPerfSnapshot() {
    const frameMs = state.perf.recentFrameMs || [];
    const pose = state.perf.recentPoseFps || [];
    const avgFrameMs = frameMs.length
      ? frameMs.reduce((a, b) => a + b, 0) / frameMs.length
      : 0;
    const drawAvg = avgFrameMs ? Math.round(1000 / avgFrameMs) : (state.currentFps || 0);
    const drawMin = frameMs.length ? Math.round(1000 / Math.max(1, percentile(frameMs, 0.95))) : drawAvg;
    const poseAvg = pose.length
      ? Math.round(pose.reduce((a, b) => a + b, 0) / pose.length)
      : (state.poseFps || 0);
    const poseMin = pose.length ? Math.round(percentile(pose, 0.05)) : poseAvg;
    const profile = currentDeviceProfile();
    const generation = getFrameGenerationSnapshot();
    const budget = ensureFrameBudget(profile);
    return {
      drawAvg,
      drawMin,
      poseAvg,
      poseMin,
      presentedFps: generation.presentedFps,
      generatedFps: generation.generatedFps,
      generatedFrames: generation.generated,
      budgetRung: budget.rung,
      budgetCeiling: budget.ceiling,
      budgetDeviceCeiling: budget.deviceCeiling,
      budgetLearnedCeiling: budget.learnedCeiling,
      budgetSafeRung: budget.safeRung,
      budgetTrialRung: budget.trialRung,
      budgetScanCount: budget.scanCount || 0,
      budgetDirection: budget.direction,
      budgetReason: budget.reason,
      frameWorkMsAvg: Math.round((budget.workMsAvg || 0) * 10) / 10,
      profileKey: profile.key,
      profileLabel: profile.label,
      profileShortLabel: profile.shortLabel,
      qualityLevel: adaptiveQualityLevel(),
      qualityLabel: state.adaptiveQuality ? state.adaptiveQuality.label : 'Completa',
      cameraRes: state.perf.actualCameraRes,
      aiInputRes: state.perf.aiInputRes,
      poseModelLabel: state.perf.poseModelLabel,
      recordingLabel: state.perf.recordingLabel
    };
  }

  function getPerfSummary() {
    const samples = state.perf.fpsSamples;
    const avgFps = samples.length > 0
      ? Math.round(samples.reduce((a, b) => a + b, 0) / samples.length)
      : state.currentFps;
    const minFps = state.perf.minFps || avgFps;
    const maxFps = state.perf.maxFps || avgFps;
    const avgPoseFps = state.perf.poseFpsSamples && state.perf.poseFpsSamples.length > 0
      ? Math.round(state.perf.poseFpsSamples.reduce((a, b) => a + b, 0) / state.perf.poseFpsSamples.length)
      : (state.poseFps || 0);
    const avgAiMs = state.perf.aiLatencySamples.length > 0
      ? Math.round(state.perf.aiLatencySamples.reduce((a, b) => a + b, 0) / state.perf.aiLatencySamples.length)
      : 0;
    const snapshot = getPerfSnapshot();

    const statusLabel = avgFps >= 57
      ? 'Perto da meta de 60 fps'
      : (avgFps >= 45 ? 'Abaixo da meta de 60 fps' : 'Sobrecarga / protegendo 60');

    const logText = [
      'REGISTRO TÉCNICO DE DESEMPENHO — THERAPLAY',
      `Data/Hora: ${new Date().toLocaleString('pt-BR')}`,
      `Status Geral: ${statusLabel}`,
      `FPS Médio: ${avgFps} FPS (Mín: ${minFps} | Máx: ${maxFps})`,
      `Quedas < 30 FPS: ${state.perf.frameDropsBelow30}s | Quedas < 24 FPS: ${state.perf.frameDropsBelow24}s`,
      `Downgrade / Modo Eco Ativado: ${state.perf.ecoActivated ? 'SIM' : 'NÃO'}`,
      `Perfil do Aparelho: ${snapshot.profileLabel}`,
      `Qualidade Adaptativa: ${state.adaptiveQuality ? state.adaptiveQuality.label : 'Completa'} (nível ${adaptiveQualityLevel()})`,
      `Meta de Apresentação: 60 fps (geração leve completa posições entre leituras)`,
      `Desenho Apresentado Recente: média ${snapshot.drawAvg} fps | mínimo recente ${snapshot.drawMin} fps`,
      `Corpo Real Recente: média ${snapshot.poseAvg} leituras/s | mínimo recente ${snapshot.poseMin} leituras/s`,
      `Quadros Gerados/Completados: ${snapshot.generatedFps}/s recentes | ${snapshot.generatedFrames} na sessão (não são leituras reais do corpo)`,
      `Varredura de Desempenho: degrau ${snapshot.budgetRung}/${snapshot.budgetCeiling} (teto do aparelho ${snapshot.budgetDeviceCeiling}${typeof snapshot.budgetLearnedCeiling === 'number' ? `, teto aprendido ${snapshot.budgetLearnedCeiling}` : ''}) • ${snapshot.budgetDirection} • ${snapshot.budgetScanCount} varreduras • ${snapshot.budgetReason}`,
      `Trabalho Médio do Quadro: ${snapshot.frameWorkMsAvg} ms (orçamento 16,7 ms)`,
      `Modelo do Corpo: ${snapshot.poseModelLabel}`,
      `Gravação Configurada: ${snapshot.recordingLabel}`,
      `Gravação de Vídeo: ${state.recordedVideo.url ? `Ativa (${state.recordedVideo.ext.toUpperCase()} • ${state.recordedVideo.sizeMb} MB)` : 'Desativada'}`,
      `Qualidade Configurada: ${state.perf.configuredQuality}`,
      `Câmera Utilizada: ${state.perf.cameraFacingLabel}`,
      `Resolução Real da Câmera: ${state.perf.actualCameraRes}`,
      `Resolução do Canvas Visual: ${state.perf.canvasRenderRes}`,
      `Resolução Entrada IA (Offscreen): ${state.perf.aiInputRes}`,
      `Latência Média da IA (Pose): ${avgAiMs ? avgAiMs + ' ms/frame' : 'N/A'}`,
      `Leituras do Corpo: ${avgPoseFps ? avgPoseFps + ' leituras/s' : 'N/A'} (desenho e corpo têm ritmos diferentes)`
    ].join('\n');

    return {
      statusLabel,
      avgFps,
      minFps,
      maxFps,
      drops30: state.perf.frameDropsBelow30,
      drops24: state.perf.frameDropsBelow24,
      ecoActivated: state.perf.ecoActivated,
      adaptiveQualityLevel: adaptiveQualityLevel(),
      adaptiveQualityLabel: state.adaptiveQuality ? state.adaptiveQuality.label : 'Completa',
      poseFps: avgPoseFps,
      drawAvg: snapshot.drawAvg,
      drawMin: snapshot.drawMin,
      poseAvg: snapshot.poseAvg,
      poseMin: snapshot.poseMin,
      presentedFps: snapshot.presentedFps,
      generatedFps: snapshot.generatedFps,
      generatedFrames: snapshot.generatedFrames,
      budgetRung: snapshot.budgetRung,
      budgetCeiling: snapshot.budgetCeiling,
      budgetDeviceCeiling: snapshot.budgetDeviceCeiling,
      budgetLearnedCeiling: snapshot.budgetLearnedCeiling,
      budgetSafeRung: snapshot.budgetSafeRung,
      budgetTrialRung: snapshot.budgetTrialRung,
      budgetScanCount: snapshot.budgetScanCount,
      budgetDirection: snapshot.budgetDirection,
      budgetReason: snapshot.budgetReason,
      frameWorkMsAvg: snapshot.frameWorkMsAvg,
      profileKey: snapshot.profileKey,
      profileLabel: snapshot.profileLabel,
      poseModelLabel: snapshot.poseModelLabel,
      recordingLabel: snapshot.recordingLabel,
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

  function spawnZoneChallenge() {
    state.targetCount += 1;

    let safeSide = 'right';
    if (state.focusMode === 'lateral_random') {
      safeSide = Math.random() < 0.5 ? 'right' : 'left';
      if (state.zoneChallenge && state.zoneChallenge.safeSide === safeSide && Math.random() < 0.65) {
        safeSide = safeSide === 'right' ? 'left' : 'right';
      }
    } else {
      safeSide = (state.targetCount % 2 === 1) ? 'right' : 'left';
    }

    const safeScreenHalf = state.mirror
      ? (safeSide === 'right' ? 'right' : 'left')
      : (safeSide === 'right' ? 'left' : 'right');
    const dangerScreenHalf = safeScreenHalf === 'right' ? 'left' : 'right';

    const safeLabel = safeSide === 'right' ? 'LADO DIREITO' : 'LADO ESQUERDO';
    const promptText = `Saia do vermelho! Vá para o ${safeLabel}`;

    state.zoneChallenge = {
      safeSide,
      safeScreenHalf,
      dangerScreenHalf,
      safeLabel,
      promptText,
      holdStart: 0,
      holdRequiredMs: 550,
      holdProgress: 0,
      inSafeZone: false
    };
    state.targetSpawnTime = performance.now();
    return state.zoneChallenge;
  }

  function evaluateFullBodyZonePosition(landmarks, canvasW) {
    const zc = state.zoneChallenge;
    if (!zc || !landmarks) return null;

    const fb = getBasicFullBodyMetrics(landmarks);
    if (!fb || fb.corePoints.length === 0) {
      zc.inSafeZone = false;
      zc.holdStart = 0;
      zc.holdProgress = 0;
      return { status: 'tracking_lost' };
    }

    const midX = canvasW / 2;
    const edgeBuffer = 16;

    const coreInSafe = zc.safeScreenHalf === 'right'
      ? fb.corePoints.every(p => p.x > midX + edgeBuffer)
      : fb.corePoints.every(p => p.x < midX - edgeBuffer);

    const avgAllX = fb.allPoints.reduce((acc, p) => acc + p.x, 0) / fb.allPoints.length;
    const bodyMassInSafe = zc.safeScreenHalf === 'right'
      ? avgAllX > midX + 28
      : avgAllX < midX - 28;

    const isSafe = coreInSafe && bodyMassInSafe;
    zc.inSafeZone = isSafe;

    const now = performance.now();
    if (!isSafe) {
      zc.holdStart = 0;
      zc.holdProgress = 0;
      return { status: 'in_danger', centerX: fb.centerX, centerY: fb.centerY };
    }

    if (zc.holdStart === 0) {
      zc.holdStart = now;
    }

    const heldMs = now - zc.holdStart;
    zc.holdProgress = Math.min(1, heldMs / zc.holdRequiredMs);

    if (heldMs >= zc.holdRequiredMs) {
      const reactionMs = Math.min(12000, Math.max(200, Math.round(now - state.targetSpawnTime)));
      const clearedSide = zc.safeSide;
      const clearedLabel = clearedSide === 'right' ? 'Lado Direito' : 'Lado Esquerdo';

      state.score += 1;
      state.metrics.reactionTimesAll.push(reactionMs);

      if (clearedSide === 'right') {
        state.metrics.hitsRight += 1;
        state.metrics.reactionTimesRight.push(reactionMs);
      } else {
        state.metrics.hitsLeft += 1;
        state.metrics.reactionTimesLeft.push(reactionMs);
      }

      const burstColor = clearedSide === 'left' ? '#38bdf8' : '#4ade80';
      state.shockwaves.push({ x: fb.centerX, y: fb.centerY, r: 28, alpha: 0.95, color: burstColor });

      if (!state.ecoThrottle) {
        for (let i = 0; i < 12; i++) {
          const angle = (Math.PI * 2 * i) / 12;
          const speed = 2.4 + Math.random() * 4.0;
          state.particles.push({
            x: fb.centerX,
            y: fb.centerY,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            alpha: 1,
            color: burstColor
          });
        }
      }

      state.floatingTexts.push({
        x: fb.centerX,
        y: fb.centerY - 24,
        text: `+1 ${clearedLabel}! (${reactionMs}ms)`,
        alpha: 1,
        color: burstColor
      });

      spawnZoneChallenge();
      return { status: 'zone_cleared', reactionMs, clearedSide };
    }

    return { status: 'holding_safe', progress: zc.holdProgress, centerX: fb.centerX, centerY: fb.centerY };
  }

  // =====================================================================
  // ONDA 1 MMSS (aprovada por Ueslei em 2026-12-15)
  // Regras dos 9 jogos reaproveitando landmarks, calibração, pontuação e
  // gravação existentes. A câmera não mede força nem rotação do antebraço:
  // carga é prescrição do terapeuta e B4 é confirmado por ele.
  // =====================================================================
  const WAVE1_MODES = new Set([
    'go_no_go', 'statue', 'shoulder_strength', 'biceps_strength',
    'triceps_strength', 'forearm_rotation', 'treasure_midline',
    'crossed_arc', 'hold_reach', 'arena_balls'
  ]);
  const STRENGTH_MODES = new Set([
    'shoulder_strength', 'biceps_strength', 'triceps_strength', 'forearm_rotation'
  ]);

  function isWave1Mode(mode) { return WAVE1_MODES.has(mode || state.focusMode); }
  function isStrengthMode(mode) { return STRENGTH_MODES.has(mode || state.focusMode); }
  function waveCfg() { return state.therapistConfig || {}; }
  function clampWaveNum(value, min, max, fallback) {
    const n = Number(value);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
  }
  function otherSide(side) { return side === 'right' ? 'left' : 'right'; }
  function sideName(side) { return side === 'right' ? 'mão direita' : 'mão esquerda'; }
  function sideShort(side) { return side === 'right' ? 'MÃO DIR.' : 'MÃO ESQ.'; }
  function chooseWaveSide(index) {
    const side = waveCfg().side;
    if (side === 'right' || side === 'left') return side;
    if (side === 'bilateral') return 'bilateral';
    return index % 2 === 0 ? 'right' : 'left';
  }
  function waveText(kids, arcade) {
    const presentation = waveCfg().presentation;
    if (presentation === 'arcade') return arcade;
    if (presentation === 'kids') return kids;
    // Aventura principal universal/família: linguagem clara e animada,
    // sem a camada infantil extra do TheraKids.
    return String(kids).replace(/^[\p{Extended_Pictographic}\uFE0F\s]+/u, '');
  }
  function presentationText(universal, kids, arcade) {
    const presentation = waveCfg().presentation;
    if (presentation === 'kids') return kids;
    if (presentation === 'arcade') return arcade;
    return universal;
  }
  function isLightweightMode() {
    return !!(waveCfg().lightweight || ensureFrameBudget().rung < 3);
  }
  function setWavePrompt(prompt, label, progress) {
    if (!state.wave1) return;
    state.wave1.prompt = prompt;
    if (label) state.wave1.label = label;
    if (typeof progress === 'number') state.wave1.progress = Math.max(0, Math.min(1, progress));
  }
  function awardWavePoint(x, y, text, side, events) {
    state.score += 1;
    state.metrics.hitsUpper += 1;
    if (side === 'right') state.metrics.hitsRight += 1;
    if (side === 'left') state.metrics.hitsLeft += 1;
    const color = waveCfg().presentation === 'arcade' ? '#a3e635' : '#4ade80';
    const effectsScale = arenaEffectsScale();
    if (effectsScale > 0) state.shockwaves.push({ x, y, r: 30, alpha: 0.95, color });
    if (effectsScale > 0) {
      const particleCount = Math.max(1, Math.round(5 * effectsScale));
      for (let i = 0; i < particleCount; i++) {
        const angle = (Math.PI * 2 * i) / particleCount;
        state.particles.push({
          x, y, vx: Math.cos(angle) * 3.2, vy: Math.sin(angle) * 3.2,
          alpha: 1, color
        });
      }
    }
    state.floatingTexts.push({ x, y: y - 18, text: text || '+1', alpha: 1, color });
    if (state.floatingTexts.length > 5) state.floatingTexts.splice(0, state.floatingTexts.length - 5);
    if (events) events.push({ type: 'score', score: state.score });
  }
  function gentleWaveFeedback(x, y, text, events) {
    state.floatingTexts.push({ x, y: y - 18, text, alpha: 1, color: '#fda4af' });
    state.wrongLimbBanner = { text, until: performance.now() + 1400 };
    if (events) events.push({ type: 'gentle', text });
  }
  function getWaveHands(landmarks) {
    if (!landmarks || landmarks.length < 21) return { right: null, left: null };
    const build = (side, shIdx, elIdx, wrIdx, idxIdx) => {
      if (!isPointVisible(landmarks, shIdx, 0.42) ||
          !isPointVisible(landmarks, elIdx, 0.42) ||
          !isPointVisible(landmarks, wrIdx, 0.42)) return null;
      const wrist = landmarks[wrIdx];
      const finger = isPointVisible(landmarks, idxIdx, 0.40) ? landmarks[idxIdx] : wrist;
      return {
        side,
        x: (toScreenX(wrist.x) + toScreenX(finger.x)) / 2,
        y: (toScreenY(wrist.y) + toScreenY(finger.y)) / 2,
        shoulder: { x: toScreenX(landmarks[shIdx].x), y: toScreenY(landmarks[shIdx].y) },
        elbow: { x: toScreenX(landmarks[elIdx].x), y: toScreenY(landmarks[elIdx].y) },
        wrist: { x: toScreenX(wrist.x), y: toScreenY(wrist.y) },
        angle: computeJointAngleDeg(landmarks[shIdx], landmarks[elIdx], landmarks[wrIdx])
      };
    };
    return {
      right: build('right', 12, 14, 16, 20),
      left: build('left', 11, 13, 15, 19)
    };
  }
  // Boneco da Arena: a câmera capta o corpo todo, mas quem joga na tela
  // é um avatar pseudo-3D em escala menor, de costas para a câmera do
  // jogo, dentro do corredor. Projetamos os pontos rastreados para uma
  // caixa menor no centro-inferior da arena; assim mão, bola e boneco
  // compartilham as mesmas coordenadas e o centro não vira uma foto
  // gigante do paciente. Sem motor 3D: volume vem do desenho no canvas.
  const ARENA_AVATAR_POINTS = {
    nose: 0, leftEar: 7, rightEar: 8,
    leftShoulder: 11, rightShoulder: 12,
    leftElbow: 13, rightElbow: 14,
    leftWrist: 15, rightWrist: 16,
    leftIndex: 19, rightIndex: 20,
    leftHip: 23, rightHip: 24,
    leftKnee: 25, rightKnee: 26,
    leftAnkle: 27, rightAnkle: 28,
    leftHeel: 29, rightHeel: 30,
    leftFoot: 31, rightFoot: 32
  };
  function arenaAvatarBox(canvasW, canvasH) {
    const scaleX = 0.54;
    const scaleY = 0.68;
    return {
      x: canvasW * 0.23,
      y: canvasH * 0.20,
      w: canvasW * scaleX,
      h: canvasH * scaleY,
      centerX: canvasW * 0.50,
      floorY: canvasH * 0.90,
      scaleX,
      scaleY,
      scale: Math.min(scaleX, scaleY)
    };
  }
  function projectArenaAvatarPoint(rawX, rawY, canvasW, canvasH) {
    const box = arenaAvatarBox(canvasW, canvasH);
    return {
      x: box.centerX + (rawX - canvasW / 2) * box.scaleX,
      y: box.floorY - (canvasH - rawY) * box.scaleY
    };
  }
  function getArenaAvatar(landmarks, canvasW, canvasH) {
    const box = arenaAvatarBox(canvasW, canvasH);
    const points = {};
    let visibleCount = 0;
    Object.entries(ARENA_AVATAR_POINTS).forEach(([name, idx]) => {
      const lm = landmarks && landmarks[idx];
      if (!lm || !isPointVisible(landmarks, idx, 0.22)) {
        points[name] = null;
        return;
      }
      const projected = projectArenaAvatarPoint(toScreenX(lm.x), toScreenY(lm.y), canvasW, canvasH);
      points[name] = { ...projected, visibility: lm.visibility || 0, index: idx };
      visibleCount += 1;
    });
    const midpoint = (a, b) => (a && b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : (a || b || null));
    points.head = points.nose || midpoint(points.leftEar, points.rightEar);
    points.neck = midpoint(points.leftShoulder, points.rightShoulder);
    points.pelvis = midpoint(points.leftHip, points.rightHip);
    points.leftHand = midpoint(points.leftWrist, points.leftIndex) || points.leftWrist;
    points.rightHand = midpoint(points.rightWrist, points.rightIndex) || points.rightWrist;
    const coreVisible = ['head', 'leftShoulder', 'rightShoulder', 'leftHip', 'rightHip']
      .filter(name => points[name]).length;
    return {
      box,
      points,
      visibleCount,
      coreVisible,
      hasBody: visibleCount >= 5,
      headToFeet: Boolean(points.head && (points.leftFoot || points.rightFoot || points.leftAnkle || points.rightAnkle)),
      scale: box.scale,
      backView: true,
      silhouette: 'human',
      opacity: 0.86,
      handOpacity: 1
    };
  }
  function getArenaHands(landmarks, canvasW, canvasH) {
    const avatar = getArenaAvatar(landmarks, canvasW, canvasH);
    const build = side => {
      const hand = side === 'right' ? avatar.points.rightHand : avatar.points.leftHand;
      const wrist = side === 'right' ? avatar.points.rightWrist : avatar.points.leftWrist;
      const elbow = side === 'right' ? avatar.points.rightElbow : avatar.points.leftElbow;
      const shoulder = side === 'right' ? avatar.points.rightShoulder : avatar.points.leftShoulder;
      if (!hand || !wrist) return null;
      return {
        side,
        x: hand.x,
        y: hand.y,
        shoulder: shoulder || hand,
        elbow: elbow || hand,
        wrist,
        angle: 90
      };
    };
    return { right: build('right'), left: build('left'), avatar };
  }
  function arenaStageFrame(canvasW, canvasH) {
    const box = arenaAvatarBox(canvasW, canvasH);
    return {
      centerX: box.centerX,
      shoulderY: canvasH * 0.43,
      shoulderWidth: Math.max(92, canvasW * 0.17),
      floorY: box.floorY,
      backWall: {
        x: canvasW * 0.285,
        y: canvasH * 0.205,
        w: canvasW * 0.43,
        h: canvasH * 0.43
      },
      canvasW,
      canvasH
    };
  }

  function getWaveFrame(canvasW, canvasH) {
    if (state.focusMode === 'arena_balls') return arenaStageFrame(canvasW, canvasH);
    const b = state.baseline;
    const centerX = b.calibrated ? b.sternumX : canvasW / 2;
    const shoulderY = b.calibrated ? b.shoulderCenterY : canvasH * 0.46;
    const shoulderWidth = b.calibrated && b.shoulderWidthPx > 20
      ? b.shoulderWidthPx
      : Math.max(120, canvasW * 0.28);
    return { centerX, shoulderY, shoulderWidth, canvasW, canvasH };
  }
  function anatomicalScreenSign(side) {
    // Com espelho ligado, a mão direita do paciente aparece à direita.
    const rightSign = state.mirror ? 1 : -1;
    return side === 'right' ? rightSign : -rightSign;
  }
  function waveTargetRadius(canvasW, canvasH) {
    return getProportionalTargetRadius(canvasW, canvasH);
  }

  function spawnGoNoGo(canvasW, canvasH, now) {
    const g = state.wave1;
    const difficulty = waveCfg().difficulty;
    const forbiddenRatio = difficulty === 'easy' ? 0.25 : (difficulty === 'hard' ? 0.50 : 0.35);
    const windowMs = difficulty === 'easy' ? 2800 : (difficulty === 'hard' ? 1850 : 2300);
    g.round += 1;
    g.currentSide = chooseWaveSide(g.round - 1);
    const allowed = Math.random() >= forbiddenRatio;
    const r = waveTargetRadius(canvasW, canvasH);
    const marginX = Math.max(64, r + 24);
    const marginTop = Math.max(92, r + 34);
    const maxY = Math.max(marginTop + 30, canvasH * 0.72);
    state.target = {
      kind: allowed ? 'go' : 'no_go',
      allowed,
      symbol: allowed ? '✓' : '✕',
      shape: allowed ? 'circle' : 'octagon',
      requiredSide: g.currentSide === 'bilateral' ? null : g.currentSide,
      label: allowed ? 'VAI!' : 'NÃO VAI',
      fullLimbName: g.currentSide === 'bilateral' ? 'Mão' : sideName(g.currentSide),
      promptText: allowed
        ? waveText('⭐ Toque no alvo verde!', 'ALVO LIBERADO — TOQUE!')
        : waveText('✋ Segura a mão... não toca!', 'ALVO BLOQUEADO — SEGURE!'),
      x: marginX + Math.random() * Math.max(1, canvasW - marginX * 2),
      y: marginTop + Math.random() * Math.max(1, maxY - marginTop),
      r,
      pulse: 0,
      bornAt: now,
      expiresAt: now + windowMs
    };
    g.phase = 'target';
    g.phaseStartedAt = now;
    g.phaseEndsAt = state.target.expiresAt;
    setWavePrompt(state.target.promptText, allowed ? 'VAI ✓' : 'NÃO VAI ✕', 0);
    return state.target;
  }

  function strengthSides() {
    const side = state.wave1.currentSide;
    return side === 'bilateral' ? ['right', 'left'] : [side];
  }
  function updateStrengthTargets(canvasW, canvasH) {
    const g = state.wave1;
    const frame = getWaveFrame(canvasW, canvasH);
    const r = waveTargetRadius(canvasW, canvasH);
    g.targets = strengthSides().map(side => {
      const sign = anatomicalScreenSign(side);
      let x = frame.centerX + sign * frame.shoulderWidth * 0.72;
      let y = frame.shoulderY - frame.shoulderWidth * 0.78;
      let label = 'SEGURA';
      if (state.focusMode === 'biceps_strength') {
        x = frame.centerX + sign * frame.shoulderWidth * 0.48;
        y = frame.shoulderY + frame.shoulderWidth * 0.10;
        label = 'SOBE';
      } else if (state.focusMode === 'triceps_strength') {
        x = frame.centerX + sign * frame.shoulderWidth * 0.38;
        y = frame.shoulderY - frame.shoulderWidth * 1.02;
        label = 'ESTICA';
      }
      return {
        kind: 'strength_zone', side, requiredSide: side, label,
        fullLimbName: sideName(side),
        x: Math.max(r + 12, Math.min(canvasW - r - 12, x)),
        y: Math.max(r + 70, Math.min(canvasH - r - 12, y)),
        r, pulse: 0, symbol: '◎', shape: 'ring'
      };
    });
    state.target = g.targets[0] || null;
  }
  function strengthPrompt() {
    const g = state.wave1;
    const cfg = waveCfg();
    const load = [cfg.loadType, cfg.loadValue].filter(Boolean).join(' ');
    const dose = `Série ${g.set}/${g.totalSets} • Rep. ${g.rep}/${g.totalReps}${load ? ' • ' + load : ''}`;
    const sideText = g.currentSide === 'bilateral' ? 'as duas mãos' : sideName(g.currentSide);
    if (g.phase === 'rest') return `Descanso... ${dose}`;
    if (g.phase === 'complete') return waveText('🎉 Treino completo! Muito bem!', 'MISSÃO DE FORÇA COMPLETA!');
    if (state.focusMode === 'forearm_rotation') {
      const command = g.command === 'supination' ? 'PALMA PARA CIMA' : 'PALMA PARA BAIXO';
      if (g.phase === 'awaiting_confirmation') return `Terapeuta: confirme a repetição • ${dose}`;
      return `${command} com ${sideText} e segura • ${dose}`;
    }
    const action = {
      ready: state.focusMode === 'triceps_strength' ? 'Prepare: cotovelo dobrado lá em cima' : 'Prepare na posição inicial',
      moving: state.focusMode === 'biceps_strength' ? 'Sobe devagar' :
        (state.focusMode === 'triceps_strength' ? 'Estica lá em cima' : 'Eleva devagar'),
      hold: 'Segura... isso!',
      lowering: 'Desce devagar'
    }[g.phase] || 'Vamos lá';
    return `${action} com ${sideText} • ${dose}`;
  }
  function beginStrengthPhase(phase, now) {
    const g = state.wave1;
    g.phase = phase;
    g.phaseStartedAt = now;
    g.holdStartedAt = 0;
    setWavePrompt(strengthPrompt(), g.currentSide === 'bilateral' ? 'DUAS MÃOS' : sideShort(g.currentSide), 0);
  }
  function completeStrengthRep(now, canvasW, canvasH, events) {
    const g = state.wave1;
    const frame = getWaveFrame(canvasW, canvasH);
    awardWavePoint(frame.centerX, frame.shoulderY - frame.shoulderWidth * 0.55,
      waveText('+1 Muito bem!', '+1 REPETIÇÃO'), g.currentSide === 'bilateral' ? null : g.currentSide, events);
    g.rep += 1;
    if (g.rep > g.totalReps) {
      if (g.set < g.totalSets) {
        g.set += 1;
        g.rep = 1;
        g.currentSide = chooseWaveSide((g.set - 1) * g.totalReps);
        beginStrengthPhase('rest', now);
        g.phaseEndsAt = now + clampWaveNum(waveCfg().restSec, 0, 180, 30) * 1000;
      } else {
        beginStrengthPhase('complete', now);
        state.target = null;
        g.targets = [];
        events.push({ type: 'complete' });
      }
    } else {
      g.currentSide = chooseWaveSide((g.set - 1) * g.totalReps + g.rep - 1);
      if (state.focusMode === 'forearm_rotation') {
        g.command = g.rep % 2 === 1 ? 'supination' : 'pronation';
        beginStrengthPhase('command', now);
        g.phaseEndsAt = now + 1200;
      } else {
        beginStrengthPhase('ready', now);
      }
    }
    if (g.phase !== 'complete') updateStrengthTargets(canvasW, canvasH);
  }
  function strengthCondition(hands, canvasW, canvasH, stage) {
    const frame = getWaveFrame(canvasW, canvasH);
    return strengthSides().every(side => {
      const hand = hands[side];
      if (!hand) return false;
      if (state.focusMode === 'shoulder_strength') {
        if (stage === 'ready' || stage === 'lowering') return hand.y > frame.shoulderY + frame.shoulderWidth * 0.10;
        if (stage === 'moving') return hand.y < frame.shoulderY - frame.shoulderWidth * 0.42;
        if (stage === 'hold') return hand.y < frame.shoulderY - frame.shoulderWidth * 0.28;
      }
      if (state.focusMode === 'biceps_strength') {
        if (stage === 'ready' || stage === 'lowering') return hand.angle > 125;
        if (stage === 'moving') return hand.angle < 80;
        if (stage === 'hold') return hand.angle < 95;
      }
      if (state.focusMode === 'triceps_strength') {
        const overhead = hand.y < frame.shoulderY - frame.shoulderWidth * 0.18;
        if (stage === 'ready' || stage === 'lowering') return overhead && hand.angle < 108;
        if (stage === 'moving') return overhead && hand.angle > 140;
        if (stage === 'hold') return overhead && hand.angle > 130;
      }
      return false;
    });
  }

  function createCrossedArc(canvasW, canvasH) {
    const g = state.wave1;
    g.route += 1;
    g.currentSide = chooseWaveSide(g.route - 1);
    if (g.currentSide === 'bilateral') g.currentSide = g.route % 2 ? 'right' : 'left';
    const frame = getWaveFrame(canvasW, canvasH);
    const sign = anatomicalScreenSign(g.currentSide);
    const far = frame.shoulderWidth * 0.95;
    const near = frame.shoulderWidth * 0.42;
    const top = frame.shoulderY - frame.shoulderWidth * 0.82;
    const mid = frame.shoulderY - frame.shoulderWidth * 0.28;
    const low = frame.shoulderY + frame.shoulderWidth * 0.42;
    const raw = [
      { x: frame.centerX + sign * far, y: low },
      { x: frame.centerX + sign * near, y: mid },
      { x: frame.centerX, y: top },
      { x: frame.centerX - sign * near, y: mid },
      { x: frame.centerX - sign * far, y: low }
    ];
    const r = waveTargetRadius(canvasW, canvasH);
    g.path = raw.map(p => ({
      x: Math.max(r + 12, Math.min(canvasW - r - 12, p.x)),
      y: Math.max(r + 72, Math.min(canvasH - r - 12, p.y))
    }));
    g.pathIndex = 0;
    updateCrossedArcTarget(canvasW, canvasH);
    setWavePrompt(
      waveText(`🌈 Segue o arco com a ${sideName(g.currentSide)}!`, `SIGA A TRILHA — ${sideShort(g.currentSide)}`),
      sideShort(g.currentSide), 0
    );
  }
  function updateCrossedArcTarget(canvasW, canvasH) {
    const g = state.wave1;
    const point = g.path[g.pathIndex];
    if (!point) { state.target = null; return; }
    state.target = {
      kind: 'arc_checkpoint', requiredSide: g.currentSide,
      label: String(g.pathIndex + 1), symbol: '★', shape: 'circle',
      fullLimbName: sideName(g.currentSide),
      promptText: g.prompt, x: point.x, y: point.y,
      r: Math.max(30, waveTargetRadius(canvasW, canvasH) * 0.82), pulse: 0
    };
  }

  function spawnHoldReachTarget(canvasW, canvasH) {
    const g = state.wave1;
    const frame = getWaveFrame(canvasW, canvasH);
    const r = waveTargetRadius(canvasW, canvasH);
    const holdSign = anatomicalScreenSign(g.holdSide);
    g.holdZone = {
      kind: 'hold_zone', side: g.holdSide, requiredSide: g.holdSide,
      label: 'SEGURA', symbol: '✋', shape: 'ring',
      x: Math.max(r + 14, Math.min(canvasW - r - 14, frame.centerX + holdSign * frame.shoulderWidth * 0.82)),
      y: Math.max(r + 78, frame.shoulderY - frame.shoulderWidth * 0.18),
      r: Math.max(38, r * 1.05), pulse: 0
    };
    const reachSign = anatomicalScreenSign(g.reachSide);
    const minX = reachSign > 0 ? frame.centerX + 24 : Math.max(r + 18, frame.centerX - frame.shoulderWidth * 1.25);
    const maxX = reachSign > 0 ? Math.min(canvasW - r - 18, frame.centerX + frame.shoulderWidth * 1.25) : frame.centerX - 24;
    const minY = Math.max(r + 78, frame.shoulderY - frame.shoulderWidth * 0.95);
    const maxY = Math.min(canvasH - r - 18, frame.shoulderY + frame.shoulderWidth * 0.45);
    state.target = {
      kind: 'reach_target', requiredSide: g.reachSide, label: 'PEGA!',
      symbol: '★', shape: 'circle', fullLimbName: sideName(g.reachSide),
      promptText: g.prompt,
      x: minX + Math.random() * Math.max(1, maxX - minX),
      y: minY + Math.random() * Math.max(1, Math.max(minY + 1, maxY) - minY),
      r, pulse: 0
    };
    g.targets = [g.holdZone, state.target];
  }
  function setHoldReachRoles(holdSide, canvasW, canvasH) {
    const g = state.wave1;
    g.holdSide = holdSide;
    g.reachSide = otherSide(holdSide);
    g.reachesInRole = 0;
    setWavePrompt(
      waveText(`✋ ${sideName(g.holdSide)} segura • ${sideName(g.reachSide)} pega!`,
        `${sideShort(g.holdSide)} SEGURA • ${sideShort(g.reachSide)} ALCANÇA`),
      'BILATERAL', 0
    );
    spawnHoldReachTarget(canvasW, canvasH);
  }

  // ARENA_PHASES descreve os cinco mapas da jornada finita. Não há fim
  // por tempo nem volta infinita; metas maiores pedem mais pontos e a
  // parede se renova se precisar.
  const ARENA_BASE_SPEED = 0.37;
  const ARENA_PHASES = ADVENTURE_WORLDS.map(world => ({
    id: world.id, name: world.name, goal: world.goal,
    maxBalls: 2, speed: ARENA_BASE_SPEED, environment: world.environment
  }));
  const ARENA_RHYTHM = {
    easy:   { incoming: 0.78, outgoing: 0.84, spawnMs: 1450, missMs: 260, hitMs: 140, phaseMs: ARENA_TRANSITION_MS },
    normal: { incoming: 1.00, outgoing: 1.00, spawnMs: 1050, missMs: 180, hitMs: 80,  phaseMs: ARENA_TRANSITION_MS },
    hard:   { incoming: 1.18, outgoing: 1.12, spawnMs: 820,  missMs: 120, hitMs: 40,  phaseMs: ARENA_TRANSITION_MS }
  };
  function arenaProgressionMode() {
    const g = state.wave1;
    const mode = (g && g.arenaProgressionMode) || waveCfg().arenaProgression;
    return mode === 'crescente' ? 'crescente' : 'constant';
  }
  function arenaProgressionLabel() {
    return arenaProgressionMode() === 'crescente' ? 'Crescente' : 'Constante';
  }
  function arenaMapIndex() {
    const g = state.wave1;
    const raw = g && typeof g.arenaMapIndex === 'number' ? g.arenaMapIndex : 0;
    return Math.max(0, Math.min(ADVENTURE_WORLDS.length - 1, Math.floor(raw)));
  }
  function arenaMap() { return ADVENTURE_WORLDS[arenaMapIndex()]; }
  function arenaPhase() { return ARENA_PHASES[arenaMapIndex()]; }
  function arenaGoalForIndex(index) {
    const safeIndex = Math.max(0, Math.min(ARENA_MAP_GOALS.length - 1, Math.floor(index || 0)));
    return ARENA_MAP_GOALS[safeIndex];
  }
  function arenaLives() {
    const g = state.wave1 || {};
    const lives = typeof g.arenaLives === 'number' ? g.arenaLives : ARENA_MAX_LIVES;
    return Math.max(0, Math.min(ARENA_MAX_LIVES, Math.floor(lives)));
  }
  function syncArenaAdventure() {
    const g = state.wave1;
    if (!g || !state.adventure) return;
    state.adventure.arenaStars = g.arenaStars || 0;
    state.adventure.arenaMapIndex = arenaMapIndex();
    state.adventure.arenaPhaseIndex = arenaMapIndex();
    state.adventure.arenaCycle = 1;
    state.adventure.arenaMapsCompleted = g.arenaMapsCompleted || 0;
    state.adventure.arenaCompleted = g.arenaOutcome === 'victory';
    state.adventure.arenaLives = arenaLives();
    state.adventure.arenaMaxLives = ARENA_MAX_LIVES;
    state.adventure.arenaOutcome = g.arenaOutcome || null;
    state.adventure.arenaBestStreak = g.arenaBestStreak || 0;
    state.adventure.arenaMapReached = Math.max(
      state.adventure.arenaMapReached || 1,
      arenaMap().number
    );
  }
  function arenaJourneyPoints() {
    return Math.max(0, Math.min(ARENA_JOURNEY_GOAL, state.score || 0));
  }
  function arenaCrescenteLevel() {
    if (arenaProgressionMode() !== 'crescente') return 0;
    const g = state.wave1 || {};
    const completed = typeof g.arenaMapsCompleted === 'number'
      ? g.arenaMapsCompleted
      : arenaMapIndex();
    return Math.max(0, completed);
  }
  function arenaSpeedMultiplier() {
    // Crescente: +5% por mapa concluído, com teto seguro de +35%.
    return 1 + Math.min(0.35, arenaCrescenteLevel() * 0.05);
  }
  function arenaRhythm() {
    const base = ARENA_RHYTHM[waveCfg().difficulty] || ARENA_RHYTHM.normal;
    const level = arenaCrescenteLevel();
    if (!level) return base;
    const spawnScale = 1 - Math.min(0.25, level * 0.04);
    return {
      ...base,
      outgoing: base.outgoing * (1 + Math.min(0.20, level * 0.03)),
      spawnMs: Math.round(base.spawnMs * spawnScale)
    };
  }
  function arenaDifficultyMultiplier() {
    return arenaRhythm().incoming * arenaSpeedMultiplier();
  }
  function arenaSpeed() { return ARENA_BASE_SPEED; }
  function arenaMaxBallsForPhase() {
    const difficulty = waveCfg().difficulty;
    const base = difficulty === 'hard' ? 3 : 2;
    if (arenaProgressionMode() !== 'crescente') return base;
    const extra = Math.floor(arenaCrescenteLevel() / 2);
    const cap = difficulty === 'easy' ? 3 : 4;
    return Math.min(cap, base + extra);
  }
  function getArenaProgress() {
    const g = state.wave1 || {};
    const map = arenaMap();
    const rhythm = arenaRhythm();
    return {
      mapIndex: arenaMapIndex(),
      mapNumber: map.number,
      mapId: map.id,
      mapName: map.name,
      environment: map.environment,
      points: g.arenaMapPoints || 0,
      goal: g.arenaMapGoal || arenaGoalForIndex(arenaMapIndex()),
      totalScore: arenaJourneyPoints(),
      journeyGoal: ARENA_JOURNEY_GOAL,
      lives: arenaLives(),
      maxLives: ARENA_MAX_LIVES,
      outcome: g.arenaOutcome || null,
      bestStreak: g.arenaBestStreak || 0,
      cycle: 1,
      mapsCompleted: g.arenaMapsCompleted || 0,
      progression: arenaProgressionMode(),
      progressionLabel: arenaProgressionLabel(),
      crescenteLevel: arenaCrescenteLevel(),
      speed: arenaSpeed(),
      speedMultiplier: arenaDifficultyMultiplier(),
      maxBalls: arenaMaxBallsForPhase(),
      spawnMs: rhythm.spawnMs,
      queueCurrentId: currentArenaQueueBlock() ? currentArenaQueueBlock().id : null,
      queueCurrentOrder: currentArenaQueueBlock() ? currentArenaQueueBlock().queueOrder : null
    };
  }
  function arenaRequiredSideForBall(seq) {
    const side = waveCfg().side;
    if (side === 'right' || side === 'left') return side;
    if (side === 'bilateral') return null;
    return seq % 2 === 0 ? 'right' : 'left';
  }
  function arenaPrompt() {
    const progress = getArenaProgress();
    const side = waveCfg().side;
    const handText = side === 'bilateral'
      ? 'qualquer mão'
      : (side === 'right' || side === 'left' ? sideName(side) : 'a mão indicada na bola');
    const mission = presentationText(
      `Rebata com ${handText} e derrube os alvos!`,
      `🏐 Rebate a bolinha com ${handText}!`,
      `REBATA COM ${handText.toUpperCase()} — DERRUBE OS ALVOS`
    );
    return `${mission} Mire com a posição e o movimento da mão.`;
  }
  function updateArenaPrompt() {
    const g = state.wave1;
    if (!g) return;
    const progress = getArenaProgress();
    const nextBlock = currentArenaQueueBlock();
    g.arenaNextBlockId = nextBlock ? nextBlock.id : null;
    g.progress = Math.max(0, Math.min(1, progress.points / Math.max(1, progress.goal)));
    // Caminho quente: só remontar o texto quando algo visível muda.
    const key = `${progress.mapIndex}|${progress.points}|${progress.totalScore}|${progress.lives}|${progress.outcome || ''}|${progress.progression}|${waveCfg().side}|${waveCfg().presentation}`;
    if (g.arenaPromptKey !== key) {
      g.arenaPromptKey = key;
      setWavePrompt(arenaPrompt(), `MAPA ${progress.mapNumber} • ${progress.points}/${progress.goal}`, g.progress);
    } else {
      g.label = `MAPA ${progress.mapNumber} • ${progress.points}/${progress.goal}`;
    }
  }
  function arenaQueueY(canvasW, canvasH) {
    const wall = arenaStageFrame(canvasW, canvasH).backWall;
    return Math.max(wall.y + 58, canvasH * 0.31);
  }
  function createArenaBlocks(canvasW, canvasH) {
    const g = state.wave1;
    const wall = arenaStageFrame(canvasW, canvasH).backWall;
    const total = 10;
    const queueW = wall.w * 0.94;
    const cellW = queueW / total;
    const blockW = Math.max(22, Math.min(58, cellW * 0.82));
    const blockH = Math.max(24, Math.min(42, canvasH * 0.062));
    const queueY = arenaQueueY(canvasW, canvasH);
    g.arenaBlockGeneration = (g.arenaBlockGeneration || 0) + 1;
    const generation = g.arenaBlockGeneration;
    // Fila única e legível no fundo: ordem 1→10, sem competir com o HUD.
    // O primeiro ativo é o alvo atual; os próximos ficam visíveis em ordem.
    g.arenaBlocks = Array.from({ length: total }, (_, i) => ({
      id: generation * 100 + i,
      kind: 'arena_block',
      x: wall.x + (wall.w - queueW) / 2 + cellW * (i + 0.5),
      y: queueY,
      r: Math.max(12, Math.min(22, blockH * 0.52)),
      w: blockW,
      h: blockH,
      col: i,
      row: 0,
      queueIndex: i,
      queueOrder: i + 1,
      side: i < total / 2 ? 'left' : 'right',
      active: true,
      label: String(i + 1),
      symbol: '★',
      shape: 'block',
      requiredSide: null,
      pulse: 0
    }));
    g.arenaBackWall = wall;
    g.arenaQueueY = queueY;
    g.targets = g.arenaBlocks;
    const current = currentArenaQueueBlock();
    g.arenaNextBlockId = current ? current.id : null;
  }
  function ensureArenaBlocks(canvasW, canvasH) {
    const g = state.wave1;
    if (!g || g.phase !== 'playing') return;
    if (!Array.isArray(g.arenaBlocks) || !g.arenaBlocks.some(block => block.active)) {
      createArenaBlocks(canvasW, canvasH);
      g.arenaWallRenewals = (g.arenaWallRenewals || 0) + 1;
    }
  }
  function resetArenaBall(ball, canvasW, canvasH, now, delayMs) {
    const g = state.wave1;
    const frame = getWaveFrame(canvasW, canvasH);
    ball.seq = g.arenaBallSeq;
    g.arenaBallSeq += 1;
    ball.requiredSide = arenaRequiredSideForBall(ball.seq);
    const handSide = ball.requiredSide || (ball.seq % 2 === 0 ? 'right' : 'left');
    const sign = anatomicalScreenSign(handSide);
    const lateral = frame.shoulderWidth * (0.30 + ((ball.seq * 37) % 62) / 100);
    const vertical = frame.shoulderWidth * (-0.72 + ((ball.seq * 29) % 112) / 100);
    ball.interceptX = Math.max(canvasW * 0.18, Math.min(canvasW * 0.82, frame.centerX + sign * lateral));
    ball.interceptY = Math.max(canvasH * 0.24, Math.min(canvasH * 0.78, frame.shoulderY + vertical));
    // Nasce na parede do fundo e vem pelo corredor em direção ao boneco.
    ball.originX = frame.backWall.x + frame.backWall.w * (0.24 + ((ball.seq * 31) % 53) / 100);
    ball.originY = frame.backWall.y + frame.backWall.h * (0.28 + ((ball.seq * 17) % 42) / 100);
    ball.x = ball.originX;
    ball.y = ball.originY;
    ball.z = 0.02;
    ball.r = 10;
    ball.missed = false;
    ball.passedPlayer = false;
    ball.lifeConsumed = false;
    // Curva lateral suave: desvia no caminho e volta para o ponto de rebote,
    // então anima a trajetória sem mudar a regra da mão indicada.
    ball.curvePx = (((ball.seq * 53) % 81) - 40) / 40 * Math.min(54, canvasW * 0.045);
    ball.golden = ball.seq > 0 && ball.seq % 5 === 4;
    ball.interceptR = Math.max(34, Math.min(58, canvasW * 0.045));
    ball.state = delayMs > 0 ? 'waiting' : 'incoming';
    ball.readyAt = now + (delayMs || 0);
    ball.targetBlock = null;
    ball.returnAimX = null;
    ball.returnAimY = null;
    ball.returnSpeedFactor = 1;
    ball.returnDirection = null;
    ball.wallMissUntil = 0;
    ball.fromX = ball.x;
    ball.fromY = ball.y;
    ball.trail = [];
    return ball;
  }
  function spawnArenaBall(canvasW, canvasH, now, delayMs) {
    const ball = { id: state.wave1.arenaBallSeq + 1000 };
    resetArenaBall(ball, canvasW, canvasH, now, delayMs);
    state.wave1.arenaBalls.push(ball);
    return ball;
  }
  function setupArenaMap(canvasW, canvasH, now, carryPoints, options = {}) {
    const g = state.wave1;
    g.arenaMapIndex = arenaMapIndex();
    g.arenaPhaseIndex = g.arenaMapIndex;
    g.arenaMapGoal = arenaGoalForIndex(g.arenaMapIndex);
    g.arenaMapPoints = Math.max(0, Math.min(g.arenaMapGoal - 1, carryPoints || 0));
    g.arenaPhaseHits = g.arenaMapPoints;
    g.arenaPendingCarryPoints = 0;
    g.arenaCycle = 1;
    if (typeof g.arenaLives !== 'number') g.arenaLives = ARENA_MAX_LIVES;
    g.arenaLives = Math.max(0, Math.min(ARENA_MAX_LIVES, g.arenaLives));
    g.phase = 'playing';
    g.phaseStartedAt = now;
    g.phaseEndsAt = 0;
    g.arenaBalls = [];
    const firstBallDelayMs = Math.max(0, options.firstBallDelayMs || 0);
    g.arenaSpawnAt = now + firstBallDelayMs + arenaRhythm().spawnMs;
    g.arenaPausedNoHands = false;
    g.arenaPausedOutOfFrame = false;
    g.arenaFraming = null;
    g.arenaFramingWarning = '';
    g.arenaMapVisible = false;
    g.arenaTransition = null;
    g.arenaPromptKey = '';
    g.arenaLastUpdateAt = now;
    state.target = null;
    createArenaBlocks(canvasW, canvasH);
    g.arenaMaxBalls = arenaMaxBallsForPhase();
    spawnArenaBall(canvasW, canvasH, now, firstBallDelayMs);
    g.currentSide = waveCfg().side === 'bilateral' || g.arenaMaxBalls > 1
      ? 'bilateral'
      : (g.arenaBalls[0].requiredSide || 'right');
    syncArenaAdventure();
    updateArenaPrompt();
  }
  function setupArenaPhase(canvasW, canvasH, now) {
    setupArenaMap(canvasW, canvasH, now, 0);
  }
  function currentArenaQueueBlock() {
    const g = state.wave1;
    if (!g || !Array.isArray(g.arenaBlocks)) return null;
    return g.arenaBlocks.find(block => block.active) || null;
  }
  function chooseArenaBlock() {
    // Compatibilidade: o sistema não escolhe mais o destino da bola.
    // Isto só informa qual é o alvo atual da fila para destaque sutil.
    return currentArenaQueueBlock();
  }
  function clampArena(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }
  // Física dirigida pela mão, em linguagem simples:
  // - onde a bola encosta na mão empurra a mira para esse lado;
  // - mão varrendo para esquerda/direita leva a bola para esse lado;
  // - mão mais rápida devolve mais forte, dentro de limite seguro;
  // - mão subindo/desendo mexe um pouco na altura da mira.
  // O alvo derrubado é o que estiver no caminho dessa mira. Se mirar
  // entre alvos ou para fora da fila, bate na parede e não pontua.
  function computeArenaReturn(ball, hand, handFeedback, canvasW, canvasH) {
    const fb = handFeedback || {};
    const vx = typeof fb.vx === 'number' ? fb.vx : 0;
    const vy = typeof fb.vy === 'number' ? fb.vy : 0;
    const speed = typeof fb.speed === 'number' ? fb.speed : Math.hypot(vx, vy);
    const contactOffset = clampArena((ball.x - hand.x) / Math.max(34, (ball.r || 24) + 34), -1, 1);
    const vxNorm = clampArena(vx / 900, -1, 1);
    const vyNorm = clampArena(vy / 900, -1, 1);
    const handFromCenter = clampArena((hand.x - canvasW / 2) / Math.max(1, canvasW / 2), -1, 1);
    // O plano do jogador é mais largo que a parede do fundo: a posição
    // do contato é comprimida pela perspectiva antes de somar o gesto.
    const aimX = clampArena(
      canvasW / 2 + (ball.x - canvasW / 2) * 0.48
        + contactOffset * canvasW * 0.13 + vxNorm * canvasW * 0.20
        + handFromCenter * canvasW * 0.04,
      canvasW * 0.14, canvasW * 0.86
    );
    const queueY = arenaQueueY(canvasW, canvasH);
    const aimY = clampArena(queueY + vyNorm * canvasH * 0.055, queueY - canvasH * 0.075, queueY + canvasH * 0.075);
    const speedFactor = clampArena(0.92 + Math.min(1, speed / 1100) * 0.38, 0.92, 1.30);
    return {
      aimX, aimY, contactOffset, handVx: vx, handVy: vy, handSpeed: speed,
      vxNorm, vyNorm, speedFactor,
      direction: aimX < canvasW * 0.42 ? 'left' : (aimX > canvasW * 0.58 ? 'right' : 'center')
    };
  }
  function arenaBlockAtAim(aimX, aimY) {
    const g = state.wave1;
    if (!g || !Array.isArray(g.arenaBlocks)) return null;
    let best = null;
    let bestDistance = Infinity;
    g.arenaBlocks.forEach(block => {
      if (!block.active) return;
      const dx = Math.abs(aimX - block.x);
      const dy = Math.abs(aimY - block.y);
      if (dx <= (block.w || 40) / 2 + 7 && dy <= (block.h || 32) / 2 + 9) {
        const distance = dx + dy;
        if (distance < bestDistance) { best = block; bestDistance = distance; }
      }
    });
    return best;
  }
  function arenaVictoryStars() {
    const lives = arenaLives();
    if (lives >= 4) return 3;
    if (lives >= 2) return 2;
    return 1;
  }
  function finishArenaMap(now, events) {
    const g = state.wave1;
    const completedIndex = arenaMapIndex();
    const completedMap = arenaMap();
    const goal = arenaGoalForIndex(completedIndex);
    const carry = Math.max(0, (g.arenaMapPoints || 0) - goal);
    g.arenaMapsCompleted = Math.min(ADVENTURE_WORLDS.length, (g.arenaMapsCompleted || 0) + 1);
    g.arenaBalls = [];
    g.arenaMapVisible = true;
    g.arenaPromptKey = '';

    const effectsScale = arenaEffectsScale();
    if (effectsScale > 0) {
      const colors = ['#f97316', '#0284c7', '#16a34a', '#facc15', '#ec4899'];
      const count = Math.max(3, Math.round((completedIndex === ADVENTURE_WORLDS.length - 1 ? 26 : 16) * effectsScale));
      for (let i = 0; i < count; i++) {
        state.particles.push({
          x: 120 + (i * 53) % 760,
          y: 90 + (i % 4) * 18,
          vx: ((i % 7) - 3) * 0.9,
          vy: 1.2 + (i % 5) * 0.35,
          alpha: 1,
          color: colors[i % colors.length]
        });
      }
      if (state.particles.length > 48) state.particles.splice(0, state.particles.length - 48);
    }

    if (completedIndex >= ADVENTURE_WORLDS.length - 1) {
      g.arenaOutcome = 'victory';
      g.arenaStars = arenaVictoryStars();
      g.phase = 'complete';
      g.phaseStartedAt = now;
      g.phaseEndsAt = 0;
      g.progress = 1;
      g.arenaPendingCarryPoints = 0;
      g.arenaTransition = null;
      syncArenaAdventure();
      setWavePrompt(
        presentationText(
          'Você conquistou a fase dos planetas!',
          '🌌 Você venceu a jornada e chegou aos planetas!',
          'JORNADA COMPLETA — PLANETAS CONQUISTADOS'
        ),
        `JORNADA ${arenaJourneyPoints()}/${ARENA_JOURNEY_GOAL}`, 1
      );
      events.push({
        type: 'arena_victory',
        completedMapId: completedMap.id,
        arenaMapIndex: completedIndex,
        arenaMapsCompleted: g.arenaMapsCompleted,
        arenaStars: g.arenaStars,
        arenaLives: arenaLives(),
        totalScore: arenaJourneyPoints(),
        journeyGoal: ARENA_JOURNEY_GOAL,
        bestStreak: g.arenaBestStreak || 0
      });
      return;
    }

    const livesBefore = arenaLives();
    g.arenaLives = Math.min(ARENA_MAX_LIVES, livesBefore + 1);
    const recoveredLife = g.arenaLives > livesBefore;
    const nextIndex = completedIndex + 1;
    const nextMap = ADVENTURE_WORLDS[nextIndex];
    g.arenaPendingCarryPoints = carry;
    g.arenaStars = Math.min(3, g.arenaMapsCompleted);
    g.phase = 'phase_clear';
    g.phaseStartedAt = now;
    g.phaseEndsAt = now + ARENA_TRANSITION_MS;
    g.progress = 1;
    g.arenaTransition = {
      fromIndex: completedIndex,
      toIndex: nextIndex,
      completedMapId: completedMap.id,
      nextMapId: nextMap.id,
      nextMapName: nextMap.name,
      nextGoal: arenaGoalForIndex(nextIndex),
      recoveredLife,
      lives: arenaLives(),
      maxLives: ARENA_MAX_LIVES,
      startedAt: now,
      endsAt: g.phaseEndsAt,
      durationMs: ARENA_TRANSITION_MS,
      finalPlanet: !!nextMap.final
    };
    syncArenaAdventure();
    const lifeText = recoveredLife ? ' • +1 vida ❤️' : ' • Vidas cheias ❤️';
    const planetText = nextMap.final ? ' • A fase dos planetas é a conquista final!' : '';
    setWavePrompt(
      presentationText(
        `Mapa completo! ${completedMap.name} → ${nextMap.name} • Meta ${arenaGoalForIndex(nextIndex)} pontos${lifeText}${planetText}`,
        `⭐ Mapa completo! Vamos para ${nextMap.name}! Meta ${arenaGoalForIndex(nextIndex)} pontos${lifeText}${planetText}`,
        `MAPA COMPLETO — ${nextMap.name.toUpperCase()} • META ${arenaGoalForIndex(nextIndex)}${lifeText.toUpperCase()}`
      ),
      `MAPA ${nextMap.number} • ${carry}/${arenaGoalForIndex(nextIndex)}`, 1
    );
    events.push({
      type: 'phase', phase: 'arena_map_clear',
      completedMapId: completedMap.id, nextMapId: nextMap.id,
      arenaMapIndex: completedIndex, nextMapIndex: nextIndex,
      arenaMapsCompleted: g.arenaMapsCompleted, arenaStars: g.arenaStars,
      arenaLives: arenaLives(), recoveredLife,
      transitionMs: ARENA_TRANSITION_MS,
      totalScore: arenaJourneyPoints(), journeyGoal: ARENA_JOURNEY_GOAL
    });
  }
  function finishArenaPhase(now, events) { finishArenaMap(now, events); }
  function hitArenaBlock(ball, canvasW, canvasH, now, events, hitBlock) {
    const g = state.wave1;
    const block = hitBlock || ball.targetBlock;
    if (!block || !block.active) return;
    block.active = false;
    block.brokenAt = now;
    addArenaImpactRing(block.x, block.y, now, 'target');
    const effectsScale = arenaEffectsScale();
    if (effectsScale > 0) {
      const fragmentCount = Math.max(2, Math.round(5 * effectsScale));
      for (let i = 0; i < fragmentCount; i++) {
        const angle = (Math.PI * 2 * i) / fragmentCount;
        g.arenaFragments.push({
          x: block.x, y: block.y,
          vx: Math.cos(angle) * (55 + i * 7),
          vy: Math.sin(angle) * 55 - 35,
          r: Math.max(4, block.r * 0.16),
          alpha: 1,
          bornAt: now
        });
      }
      if (g.arenaFragments.length > 20) g.arenaFragments.splice(0, g.arenaFragments.length - 20);
    }
    g.arenaStreak += 1;
    g.arenaBestStreak = Math.max(g.arenaBestStreak || 0, g.arenaStreak);
    let pointsEarned = 0;
    const awardArenaPoint = (x, y, text) => {
      if (arenaJourneyPoints() + pointsEarned >= ARENA_JOURNEY_GOAL) return;
      pointsEarned += 1;
      awardWavePoint(x, y, text, ball.requiredSide, events);
    };
    awardArenaPoint(block.x, block.y - block.r - 8, '+1');
    if (ball.golden) awardArenaPoint(block.x, block.y - block.r - 24, '+1 ★');
    if (g.arenaStreak > 0 && g.arenaStreak % 3 === 0) {
      awardArenaPoint(block.x, block.y + block.r + 14, '+1');
    }
    g.arenaMapPoints = (g.arenaMapPoints || 0) + pointsEarned;
    g.arenaPhaseHits = g.arenaMapPoints;
    if (g.arenaMapPoints >= arenaGoalForIndex(arenaMapIndex())) {
      finishArenaMap(now, events);
      return;
    }
    ensureArenaBlocks(canvasW, canvasH);
    const current = currentArenaQueueBlock();
    g.arenaNextBlockId = current ? current.id : null;
    updateArenaPrompt();
    resetArenaBall(ball, canvasW, canvasH, now, arenaRhythm().hitMs);
  }
  function finishArenaDefeat(now, events) {
    const g = state.wave1;
    const map = arenaMap();
    g.arenaOutcome = 'defeat';
    g.arenaLives = 0;
    g.phase = 'defeated';
    g.phaseStartedAt = now;
    g.phaseEndsAt = 0;
    g.arenaBalls = [];
    g.arenaMapVisible = false;
    g.arenaTransition = null;
    g.arenaStars = Math.min(3, g.arenaMapsCompleted || 0);
    g.arenaPromptKey = '';
    syncArenaAdventure();
    setWavePrompt(
      presentationText(
        `Fim da jornada por agora. Você chegou ao mapa ${map.number}, ${map.name}.`,
        `⭐ Boa tentativa! Você chegou ao mapa ${map.number}. Vamos tentar de novo?`,
        `FIM DA JORNADA — MAPA ${map.number} • ${map.name.toUpperCase()}`
      ),
      `JORNADA ${arenaJourneyPoints()}/${ARENA_JOURNEY_GOAL}`, g.progress || 0
    );
    events.push({
      type: 'arena_defeat',
      arenaMapIndex: arenaMapIndex(),
      mapReached: map.number,
      mapName: map.name,
      arenaMapsCompleted: g.arenaMapsCompleted || 0,
      arenaStars: g.arenaStars,
      arenaLives: 0,
      totalScore: arenaJourneyPoints(),
      journeyGoal: ARENA_JOURNEY_GOAL,
      bestStreak: g.arenaBestStreak || 0
    });
  }
  function loseArenaLife(ball, now, events) {
    const g = state.wave1;
    if (!g || g.phase !== 'playing' || !ball || ball.lifeConsumed) return false;
    ball.lifeConsumed = true;
    g.arenaLives = Math.max(0, arenaLives() - 1);
    const lives = arenaLives();
    state.floatingTexts.push({
      x: ball.interceptX || ball.x,
      y: Math.max(54, (ball.interceptY || ball.y) - 54),
      text: lives > 0 ? `-1 vida ❤️ ${lives}/${ARENA_MAX_LIVES}` : 'Última vida perdida 💔',
      alpha: 1,
      color: '#fb7185'
    });
    if (state.floatingTexts.length > 5) state.floatingTexts.splice(0, state.floatingTexts.length - 5);
    addArenaImpactRing(ball.interceptX || ball.x, ball.interceptY || ball.y, now, 'life_lost');
    syncArenaAdventure();
    events.push({
      type: 'arena_life_lost',
      arenaLives: lives,
      arenaMaxLives: ARENA_MAX_LIVES,
      totalScore: arenaJourneyPoints()
    });
    if (lives <= 0) finishArenaDefeat(now, events);
    return true;
  }
  function arenaBallVisual(ball) {
    if (!ball) return { alpha: 1, proximity: 0, shade: 0, outgoing: false };
    const proximity = Math.max(0, Math.min(1, typeof ball.z === 'number' ? ball.z : 0));
    if (ball.state === 'outgoing') {
      return { alpha: 0.58, proximity, shade: 0.18, outgoing: true };
    }
    if (ball.state === 'wall_miss') {
      return { alpha: 0.62, proximity: 0, shade: 0.10, outgoing: true };
    }
    if (ball.state === 'passing') {
      return { alpha: 0.78, proximity: 1, shade: 1, outgoing: false };
    }
    // Longe: mais clara/apagada. Perto: mais escura, saturada e definida.
    return {
      alpha: 0.70 + proximity * 0.30,
      proximity,
      shade: proximity,
      outgoing: false
    };
  }
  function updateArenaHandFeedback(hands, now) {
    const g = state.wave1;
    if (!g.arenaHandFeedback) {
      g.arenaHandFeedback = {
        right: { x: null, y: null, vx: 0, vy: 0, speed: 0, angle: 0, trail: [], lastAt: 0 },
        left: { x: null, y: null, vx: 0, vy: 0, speed: 0, angle: 0, trail: [], lastAt: 0 }
      };
    }
    if (!Array.isArray(g.arenaImpactRings)) g.arenaImpactRings = [];
    // Compactação no lugar: sem criar lista nova a cada quadro.
    let ringWrite = 0;
    for (let i = 0; i < g.arenaImpactRings.length; i++) {
      if (now - g.arenaImpactRings[i].bornAt < 300) g.arenaImpactRings[ringWrite++] = g.arenaImpactRings[i];
    }
    g.arenaImpactRings.length = ringWrite;

    ['right', 'left'].forEach(side => {
      const hand = hands && hands[side];
      const fb = g.arenaHandFeedback[side];
      if (!hand) {
        fb.speed = 0;
        fb.vx = 0;
        fb.vy = 0;
        if (now - fb.lastAt > 350) fb.trail = [];
        return;
      }
      const dt = fb.lastAt ? Math.max(0.008, Math.min(0.08, (now - fb.lastAt) / 1000)) : 0;
      const jump = typeof fb.x === 'number' ? Math.hypot(hand.x - fb.x, hand.y - fb.y) : 0;
      if (jump > 170) {
        // Salto de rastreio não é gesto: não pode virar força/direção falsa.
        fb.vx = 0; fb.vy = 0; fb.speed = 0; fb.trail = [];
      } else if (dt > 0 && typeof fb.x === 'number') {
        const rawVx = (hand.x - fb.x) / dt;
        const rawVy = (hand.y - fb.y) / dt;
        // Suaviza sem esconder o gesto: a seta/rastro mostram direção e
        // velocidade percebida, sem virar medição clínica.
        fb.vx = fb.vx * 0.45 + rawVx * 0.55;
        fb.vy = fb.vy * 0.45 + rawVy * 0.55;
        fb.speed = Math.hypot(fb.vx, fb.vy);
        fb.angle = Math.atan2(fb.vy, fb.vx);
      }
      fb.x = hand.x;
      fb.y = hand.y;
      fb.lastAt = now;
      const maxTrail = isLightweightMode() ? 0 : (adaptiveQualityLevel() === 1 ? 2 : 4);
      const last = fb.trail[fb.trail.length - 1];
      if (!last || Math.hypot(hand.x - last.x, hand.y - last.y) >= 7) {
        fb.trail.push({ x: hand.x, y: hand.y, at: now });
      }
      while (fb.trail.length > maxTrail) fb.trail.shift();
    });
    return g.arenaHandFeedback;
  }
  function addArenaImpactRing(x, y, now, kind) {
    const g = state.wave1;
    if (!Array.isArray(g.arenaImpactRings)) g.arenaImpactRings = [];
    g.arenaImpactRings.push({ x, y, bornAt: now, kind: kind || 'rebound' });
    if (g.arenaImpactRings.length > 4) g.arenaImpactRings.splice(0, g.arenaImpactRings.length - 4);
  }
  function updateArenaBallsStep(hands, canvasW, canvasH, now, events, landmarks, visualHands) {
    const g = state.wave1;
    const fragmentDt = Math.max(0, Math.min(0.05, (now - (typeof g.arenaLastUpdateAt === 'number' ? g.arenaLastUpdateAt : now)) / 1000));
    if (Array.isArray(g.arenaFragments) && g.arenaFragments.length) {
      let write = 0;
      for (let i = 0; i < g.arenaFragments.length; i++) {
        const fragment = g.arenaFragments[i];
        fragment.x += fragment.vx * fragmentDt;
        fragment.y += fragment.vy * fragmentDt;
        fragment.vy += 260 * fragmentDt;
        fragment.alpha -= fragmentDt * 1.8;
        if (fragment.alpha > 0.05) g.arenaFragments[write++] = fragment;
      }
      g.arenaFragments.length = write;
    }
    if (g.phase === 'phase_clear') {
      g.arenaLastUpdateAt = now;
      if (now >= g.phaseEndsAt) {
        const transition = g.arenaTransition || {};
        const nextIndex = typeof transition.toIndex === 'number'
          ? transition.toIndex
          : Math.min(ADVENTURE_WORLDS.length - 1, arenaMapIndex() + 1);
        g.arenaMapIndex = nextIndex;
        g.arenaPhaseIndex = nextIndex;
        setupArenaMap(canvasW, canvasH, now, g.arenaPendingCarryPoints || 0, {
          firstBallDelayMs: ARENA_ENTRY_DELAY_MS
        });
        events.push({
          type: 'phase', phase: 'arena_next_map',
          arenaMapIndex: g.arenaMapIndex, arenaCycle: 1,
          arenaLives: arenaLives(), firstBallDelayMs: ARENA_ENTRY_DELAY_MS
        });
      }
      return;
    }
    if (g.phase === 'complete' || g.phase === 'defeated') {
      g.arenaLastUpdateAt = now;
      return;
    }

    if (!g.arenaInSubstep || g.arenaSubstepIndex === 0) updateArenaHandFeedback(visualHands || hands, now);

    // NÃO TRAVA: enquadramento/mãos viram aviso pequeno lateral. A bola
    // continua vindo; se ninguém rebater, ela passa pelo boneco sem acerto
    // e a próxima entra no ritmo. Nada de pausa por rastreio.
    const framing = landmarks ? getBasicFullBodyMetrics(landmarks) : null;
    g.arenaFraming = framing;
    g.arenaPausedNoHands = false;
    g.arenaPausedOutOfFrame = false;
    const requiredHandsPresent = waveCfg().side === 'right' || waveCfg().side === 'left'
      ? !!hands[waveCfg().side]
      : !!(hands.right || hands.left);
    const missing = framing && framing.missing && framing.missing.length
      ? framing.missing.join(', ') : '';
    g.arenaFramingWarning = !landmarks
      ? 'Sem rastreio agora • jogo continua'
      : (!framing.framedOk
        ? `Mostre ${missing || 'o corpo todo'} • jogo continua`
        : (!requiredHandsPresent ? 'Mostre as mãos • jogo continua' : ''));

    const dt = Math.max(0, Math.min(0.05, (now - (typeof g.arenaLastUpdateAt === 'number' ? g.arenaLastUpdateAt : now)) / 1000));
    g.arenaLastUpdateAt = now;
    ensureArenaBlocks(canvasW, canvasH);
    g.arenaMaxBalls = arenaMaxBallsForPhase();
    if (g.arenaBalls.length < g.arenaMaxBalls && now >= g.arenaSpawnAt) {
      spawnArenaBall(canvasW, canvasH, now, 0);
      g.arenaSpawnAt = now + arenaRhythm().spawnMs;
    }

    const nearRadius = Math.max(28, Math.min(46, canvasW * 0.038));
    for (let ballIndex = 0; ballIndex < g.arenaBalls.length; ballIndex++) {
      const ball = g.arenaBalls[ballIndex];
      if (!ball || g.phase !== 'playing') break;
      if (ball.state === 'waiting') {
        if (now >= ball.readyAt) ball.state = 'incoming';
        continue;
      }
      const trailLimit = isLightweightMode() ? 0 : (adaptiveQualityLevel() === 1 ? 2 : 4);
      if (trailLimit > 0 && ball.state !== 'waiting') {
        ball.trail.push({ x: ball.x, y: ball.y, r: Math.max(3, ball.r * 0.45) });
        while (ball.trail.length > trailLimit) ball.trail.shift();
      } else if (ball.trail.length) {
        ball.trail.length = 0;
      }

      if (ball.state === 'incoming') {
        // Aceleração perceptível ao se aproximar: sai do fundo com leitura
        // tranquila e chega com energia, sem encurtar demais a janela.
        const approachBoost = 0.78 + Math.max(0, Math.min(1, ball.z)) * 0.55;
        ball.z += arenaSpeed() * arenaDifficultyMultiplier() * approachBoost * dt;
        const depth = Math.max(0, Math.min(1.42, ball.z));
        const travel = Math.pow(Math.min(1, depth), 1.08);
        const beyond = Math.max(0, depth - 1);
        ball.x = (ball.originX || canvasW / 2) + (ball.interceptX - (ball.originX || canvasW / 2)) * travel
          + Math.sin(Math.min(1, depth) * Math.PI) * (ball.curvePx || 0)
          + (ball.interceptX - canvasW / 2) * beyond * 0.55;
        ball.y = (ball.originY || canvasH * 0.40) + (ball.interceptY - (ball.originY || canvasH * 0.40)) * travel
          + beyond * canvasH * 0.34;
        ball.r = 9 + (nearRadius - 9) * Math.pow(Math.min(1, depth), 1.25) + beyond * 18;
        ball.interceptR = nearRadius + 20;

        if (ball.z >= 0.74 && ball.z <= 1.08) {
          const allowedSides = ball.requiredSide ? [ball.requiredSide] : ['right', 'left'];
          const correctHand = allowedSides.map(side => hands[side]).filter(Boolean)
            .find(hand => Math.hypot(hand.x - ball.x, hand.y - ball.y) <= ball.r + 34);
          if (correctHand) {
            const handFb = g.arenaHandFeedback && g.arenaHandFeedback[correctHand.side];
            const physics = computeArenaReturn(ball, correctHand, handFb, canvasW, canvasH);
            ball.state = 'outgoing';
            ball.impactUntil = now + 110;
            ball.fromX = ball.x;
            ball.fromY = ball.y;
            ball.returnAimX = physics.aimX;
            ball.returnAimY = physics.aimY;
            ball.returnSpeedFactor = physics.speedFactor;
            ball.returnDirection = physics.direction;
            ball.returnContactOffset = physics.contactOffset;
            ball.returnHandVx = physics.handVx;
            ball.returnHandVy = physics.handVy;
            ball.targetBlock = null;
            addArenaImpactRing(ball.x, ball.y, now, 'rebound');
            events.push({
              type: 'arena_rebound', side: correctHand.side,
              handSpeed: Math.round(physics.handSpeed),
              handVx: Math.round(physics.handVx), handVy: Math.round(physics.handVy),
              contactOffset: physics.contactOffset,
              aimX: physics.aimX, aimY: physics.aimY,
              direction: physics.direction, speedFactor: physics.speedFactor
            });
            continue;
          }
          const wrongSide = ball.requiredSide ? otherSide(ball.requiredSide) : null;
          const wrongHand = wrongSide ? hands[wrongSide] : null;
          if (wrongHand && Math.hypot(wrongHand.x - ball.x, wrongHand.y - ball.y) <= ball.r + 34 &&
              now - g.lastFeedbackAt > 1100) {
            g.lastFeedbackAt = now;
            addArenaImpactRing(wrongHand.x, wrongHand.y, now, 'wrong_hand');
            state.wrongLimbBanner = {
              text: presentationText(`Use a ${sideName(ball.requiredSide)}`, `Usa a ${sideName(ball.requiredSide)}!`, `USE A ${sideShort(ball.requiredSide)}`),
              until: now + 1100
            };
            events.push({ type: 'gentle', text: state.wrongLimbBanner.text });
          }
        }
        if (ball.z > 1.10 && !ball.missed) {
          // Erro não trava nem retira ponto: a bola passa pelo jogador,
          // consome exatamente uma vida e, se ainda houver vidas, a
          // próxima já fica agendada.
          ball.missed = true;
          ball.passedPlayer = true;
          ball.state = 'passing';
          g.arenaStreak = 0;
          g.arenaSpawnAt = Math.min(g.arenaSpawnAt || now, now + 260);
          addArenaImpactRing(ball.interceptX, ball.interceptY, now, 'miss');
          const livesBefore = arenaLives();
          loseArenaLife(ball, now, events);
          events.push({
            type: 'arena_missed', passedPlayer: true,
            livesBefore, arenaLives: arenaLives()
          });
          if (g.phase !== 'playing') break;
        }
      } else if (ball.state === 'passing') {
        ball.z += arenaSpeed() * arenaDifficultyMultiplier() * 1.45 * dt;
        const beyond = Math.max(0, ball.z - 1);
        ball.x = ball.interceptX + (ball.interceptX - canvasW / 2) * beyond * 0.55
          + Math.sin(Math.min(1, ball.z) * Math.PI) * (ball.curvePx || 0) * 0.25;
        ball.y = ball.interceptY + beyond * canvasH * 0.34;
        ball.r = nearRadius + beyond * 42;
        if (ball.z >= 1.42 || ball.y - ball.r > canvasH + 24) {
          resetArenaBall(ball, canvasW, canvasH, now, Math.min(140, arenaRhythm().missMs));
        }
      } else if (ball.state === 'outgoing') {
        // A volta segue a mira criada pela mão no contato. Nada de
        // teleporte para alvo escolhido pelo sistema.
        ball.z -= 1.05 * arenaRhythm().outgoing * (ball.returnSpeedFactor || 1) * dt;
        const depth = Math.max(0, Math.min(1, ball.z));
        const aimX = typeof ball.returnAimX === 'number' ? ball.returnAimX : canvasW / 2;
        const aimY = typeof ball.returnAimY === 'number' ? ball.returnAimY : arenaQueueY(canvasW, canvasH);
        ball.x = aimX + (ball.fromX - aimX) * depth;
        ball.y = aimY + (ball.fromY - aimY) * depth
          - Math.sin((1 - depth) * Math.PI) * Math.min(18, canvasH * 0.025);
        ball.r = Math.max(9, nearRadius * (0.30 + depth * 0.70));
        if (ball.z <= 0.06) {
          const hitBlock = arenaBlockAtAim(aimX, aimY);
          if (hitBlock) {
            ball.targetBlock = hitBlock;
            hitArenaBlock(ball, canvasW, canvasH, now, events, hitBlock);
          } else {
            ball.state = 'wall_miss';
            ball.wallMissUntil = now + 190;
            ball.x = aimX;
            ball.y = aimY;
            ball.r = Math.max(8, nearRadius * 0.30);
            g.arenaStreak = 0;
            addArenaImpactRing(aimX, aimY, now, 'wall');
            events.push({ type: 'arena_wall_miss', aimX, aimY, direction: ball.returnDirection });
          }
        }
      } else if (ball.state === 'wall_miss') {
        if (now >= (ball.wallMissUntil || 0)) {
          resetArenaBall(ball, canvasW, canvasH, now, arenaRhythm().hitMs);
        }
      }
    }
    updateArenaPrompt();
  }

  // Passo estável das bolas: quadro irregular vira vários passinhos iguais,
  // em vez de um salto. O desenho pode variar; a física anda por tempo real.
  function updateArenaBalls(hands, canvasW, canvasH, now, events, landmarks) {
    const g = state.wave1;
    // Contato usa a melhor leitura real (hands/landmarks). A mão gerada
    // só alimenta velocidade/direção visual, sem inventar acerto.
    let visualHands = hands;
    if (state.poseInterpolation && landmarks === state.smoothedLandmarks &&
        now - (state.poseInterpolation.currentAt || 0) <= 220) {
      visualHands = getArenaHands(getInterpolatedLandmarks(now), canvasW, canvasH);
    }
    if (!g || g.phase !== 'playing' || typeof g.arenaLastUpdateAt !== 'number') {
      updateArenaBallsStep(hands, canvasW, canvasH, now, events, landmarks, visualHands);
      return;
    }
    const elapsed = Math.max(0, Math.min(120, now - g.arenaLastUpdateAt));
    const stepMs = 1000 / 120;
    const steps = Math.max(1, Math.ceil(elapsed / stepMs));
    const startAt = now - elapsed;
    g.arenaInSubstep = true;
    try {
      for (let i = 1; i <= steps; i++) {
        g.arenaSubstepIndex = i - 1;
        updateArenaBallsStep(hands, canvasW, canvasH, startAt + (elapsed * i / steps), events, landmarks, visualHands);
        if (g.phase !== 'playing') break;
      }
    } finally {
      g.arenaInSubstep = false;
      g.arenaSubstepIndex = 0;
      g.arenaLastUpdateAt = now;
    }
  }

  function startWave1Game(canvasW, canvasH, now) {
    now = typeof now === 'number' ? now : performance.now();
    const cfg = waveCfg();
    state.wave1 = {
      mode: state.focusMode,
      phase: 'ready',
      phaseStartedAt: now,
      phaseEndsAt: 0,
      prompt: '',
      label: 'ONDA 1',
      progress: 0,
      round: 0,
      route: 0,
      currentSide: chooseWaveSide(0),
      targets: [],
      path: [],
      pathIndex: 0,
      holdZone: null,
      holdSide: null,
      reachSide: null,
      reachesInRole: 0,
      holdInside: false,
      freezeHands: null,
      freezeFailed: false,
      set: 1,
      rep: 1,
      totalSets: Math.round(clampWaveNum(cfg.sets, 1, 10, 2)),
      totalReps: Math.round(clampWaveNum(cfg.reps, 1, 30, 8)),
      command: 'supination',
      awaitingConfirmation: false,
      arenaPhaseIndex: 0,
      arenaMapIndex: 0,
      arenaMapPoints: 0,
      arenaMapGoal: ARENA_MAP_GOALS[0],
      arenaCycle: 1,
      arenaMapsCompleted: 0,
      arenaLives: ARENA_MAX_LIVES,
      arenaMaxLives: ARENA_MAX_LIVES,
      arenaOutcome: null,
      arenaTransition: null,
      arenaPendingCarryPoints: 0,
      arenaProgressionMode: cfg.arenaProgression === 'crescente' ? 'crescente' : 'constant',
      arenaPhaseHits: 0,
      arenaBlockGeneration: 0,
      arenaWallRenewals: 0,
      arenaPromptKey: '',
      arenaBalls: [],
      arenaBlocks: [],
      arenaBallSeq: 0,
      arenaMaxBalls: 1,
      arenaSpawnAt: 0,
      arenaStreak: 0,
      arenaBestStreak: 0,
      arenaStars: 0,
      arenaPausedNoHands: false,
      arenaPausedOutOfFrame: false,
      arenaFraming: null,
      arenaFramingWarning: '',
      arenaMapVisible: false,
      arenaBackWall: null,
      arenaHandFeedback: null,
      arenaImpactRings: [],
      arenaFragments: [],
      arenaLastUpdateAt: now,
      lastFeedbackAt: 0,
      lastUpdateAt: now
    };
    const g = state.wave1;
    if (state.focusMode === 'arena_balls') {
      setupArenaMap(canvasW, canvasH, now, 0);
    } else if (state.focusMode === 'go_no_go') {
      spawnGoNoGo(canvasW, canvasH, now);
    } else if (state.focusMode === 'statue') {
      g.phase = 'move';
      g.phaseEndsAt = now + (cfg.difficulty === 'hard' ? 3000 : 4200);
      state.target = null;
      setWavePrompt(waveText('🎵 Mexe os braços!', 'MOVA OS BRAÇOS'), 'MOVIMENTO', 0);
    } else if (isStrengthMode()) {
      if (state.focusMode === 'forearm_rotation') {
        beginStrengthPhase('command', now);
        g.phaseEndsAt = now + 1200;
      } else {
        beginStrengthPhase('ready', now);
      }
      updateStrengthTargets(canvasW, canvasH);
    } else if (state.focusMode === 'crossed_arc') {
      createCrossedArc(canvasW, canvasH);
    } else if (state.focusMode === 'hold_reach') {
      const firstHold = cfg.side === 'left' ? 'left' : 'right';
      setHoldReachRoles(firstHold, canvasW, canvasH);
    }
    return state.target;
  }

  function restartArenaJourney(canvasW, canvasH, now) {
    now = typeof now === 'number' ? now : performance.now();
    state.focusMode = 'arena_balls';
    state.segmentMode = 'full_body';
    state.score = 0;
    state.targetCount = 0;
    state.target = null;
    state.particles = [];
    state.shockwaves = [];
    state.floatingTexts = [];
    state.sessionStartedAt = now;
    state.adventure = {
      arenaStars: 0, arenaPhaseIndex: 0, arenaMapIndex: 0, arenaCycle: 1,
      arenaMapsCompleted: 0, arenaCompleted: false,
      arenaLives: ARENA_MAX_LIVES, arenaMaxLives: ARENA_MAX_LIVES,
      arenaOutcome: null, arenaBestStreak: 0, arenaMapReached: 1
    };
    if (state.metrics) {
      state.metrics.reactionTimesAll = [];
      state.metrics.reactionTimesRight = [];
      state.metrics.reactionTimesLeft = [];
      state.metrics.hitsRight = 0;
      state.metrics.hitsLeft = 0;
      state.metrics.hitsUpper = 0;
      state.metrics.hitsLower = 0;
      state.metrics.midlineCrossings = 0;
      state.metrics.wrongLimbAttempts = 0;
    }
    startWave1Game(canvasW, canvasH, now);
    return getArenaProgress();
  }

  function updateGoNoGo(hands, canvasW, canvasH, now, events) {
    const t = state.target;
    if (!t) { spawnGoNoGo(canvasW, canvasH, now); return; }
    if (!hands.right && !hands.left) {
      // Sem rastreamento não há decisão clínica: pausa a janela em vez de
      // premiar "segurar" quando a câmera simplesmente perdeu o paciente.
      const delta = Math.max(0, Math.min(100, now - (state.wave1.lastUpdateAt || now)));
      t.bornAt += delta;
      t.expiresAt += delta;
      setWavePrompt('Volte para a câmera 👀', 'SEM RASTREIO', state.wave1.progress);
      return;
    }
    state.wave1.progress = Math.max(0, Math.min(1, (now - t.bornAt) / Math.max(1, t.expiresAt - t.bornAt)));
    if (now >= t.expiresAt) {
      if (!t.allowed) {
        awardWavePoint(t.x, t.y, waveText('+1 Você segurou!', '+1 CONTROLE'), t.requiredSide, events);
      } else {
        gentleWaveFeedback(t.x, t.y, waveText('Quase! O próximo é seu ⭐', 'ALVO PERDIDO — PRÓXIMO!'), events);
      }
      spawnGoNoGo(canvasW, canvasH, now);
      return;
    }
    if (now - t.bornAt < 220) return;
    const candidates = t.requiredSide ? [hands[t.requiredSide]] : [hands.right, hands.left];
    const touched = candidates.filter(Boolean).some(hand => Math.hypot(hand.x - t.x, hand.y - t.y) <= t.r + 14);
    if (!touched) return;
    if (t.allowed) {
      awardWavePoint(t.x, t.y, waveText('+1 Isso!', '+1 ALVO'), t.requiredSide, events);
    } else {
      gentleWaveFeedback(t.x, t.y, waveText('Ops! Esse era de segurar ✋', 'BLOQUEADO — SEGURE A MÃO'), events);
    }
    spawnGoNoGo(canvasW, canvasH, now);
  }

  function updateStatue(hands, canvasW, canvasH, now, events) {
    const g = state.wave1;
    const difficulty = waveCfg().difficulty;
    const total = Math.max(1, g.phaseEndsAt - g.phaseStartedAt);
    g.progress = Math.max(0, Math.min(1, (now - g.phaseStartedAt) / total));
    if (g.phase === 'move' && now >= g.phaseEndsAt) {
      g.phase = 'freeze';
      g.phaseStartedAt = now;
      g.phaseEndsAt = now + (difficulty === 'easy' ? 2600 : (difficulty === 'hard' ? 4200 : 3400));
      g.freezeFailed = false;
      g.freezeHands = {
        right: hands.right ? { x: hands.right.x, y: hands.right.y } : null,
        left: hands.left ? { x: hands.left.x, y: hands.left.y } : null
      };
      setWavePrompt(waveText('🧊 ESTÁTUA! Congela!', 'ESTÁTUA — NÃO MOVA'), 'ESTÁTUA', 0);
      events.push({ type: 'phase', phase: 'freeze' });
      return;
    }
    if (g.phase === 'freeze') {
      const frame = getWaveFrame(canvasW, canvasH);
      const tolerance = Math.max(46, frame.shoulderWidth * 0.30);
      ['right', 'left'].forEach(side => {
        if (!g.freezeHands[side] && hands[side]) {
          g.freezeHands[side] = { x: hands[side].x, y: hands[side].y };
        }
        if (g.freezeHands[side] && hands[side]) {
          const moved = Math.hypot(hands[side].x - g.freezeHands[side].x, hands[side].y - g.freezeHands[side].y);
          if (moved > tolerance && !g.freezeFailed) {
            g.freezeFailed = true;
            gentleWaveFeedback(frame.centerX, frame.shoulderY - frame.shoulderWidth * 0.6,
              waveText('Quase! Congela de novo 🧊', 'MOVIMENTO DETECTADO'), events);
          }
        }
      });
      if (now >= g.phaseEndsAt) {
        if (!g.freezeFailed && (hands.right || hands.left)) {
          awardWavePoint(frame.centerX, frame.shoulderY - frame.shoulderWidth * 0.6,
            waveText('+1 Estátua perfeita!', '+1 CONGELAMENTO'), null, events);
        }
        g.phase = 'move';
        g.phaseStartedAt = now;
        g.phaseEndsAt = now + (difficulty === 'hard' ? 2800 + Math.random() * 1600 : 3800 + Math.random() * 1400);
        setWavePrompt(waveText('🎵 Mexe os braços!', 'MOVA OS BRAÇOS'), 'MOVIMENTO', 0);
        events.push({ type: 'phase', phase: 'move' });
      }
    }
  }

  function updateStrength(hands, canvasW, canvasH, now, events) {
    const g = state.wave1;
    const cfg = waveCfg();
    updateStrengthTargets(canvasW, canvasH);
    if (g.phase === 'complete') { setWavePrompt(strengthPrompt(), 'COMPLETO', 1); return; }
    if (g.phase === 'rest') {
      const total = Math.max(1, g.phaseEndsAt - g.phaseStartedAt);
      g.progress = Math.max(0, Math.min(1, (now - g.phaseStartedAt) / total));
      const left = Math.max(0, Math.ceil((g.phaseEndsAt - now) / 1000));
      setWavePrompt(`${strengthPrompt()} • ${left}s`, 'DESCANSO', g.progress);
      if (now >= g.phaseEndsAt) {
        if (state.focusMode === 'forearm_rotation') {
          beginStrengthPhase('command', now);
          g.phaseEndsAt = now + 1200;
        } else beginStrengthPhase('ready', now);
        events.push({ type: 'phase', phase: g.phase });
      }
      return;
    }
    if (state.focusMode === 'forearm_rotation') {
      if (g.phase === 'command' && now >= g.phaseEndsAt) {
        beginStrengthPhase('sustain', now);
        g.phaseEndsAt = now + clampWaveNum(cfg.holdSec, 0.5, 15, 3) * 1000;
        events.push({ type: 'phase', phase: 'sustain' });
      } else if (g.phase === 'sustain') {
        const total = Math.max(1, g.phaseEndsAt - g.phaseStartedAt);
        g.progress = Math.max(0, Math.min(1, (now - g.phaseStartedAt) / total));
        if (now >= g.phaseEndsAt) {
          beginStrengthPhase('awaiting_confirmation', now);
          g.awaitingConfirmation = true;
          events.push({ type: 'confirm-ready' });
        }
      }
      setWavePrompt(strengthPrompt(), g.currentSide === 'bilateral' ? 'DUAS MÃOS' : sideShort(g.currentSide), g.progress);
      return;
    }

    const elapsed = now - g.phaseStartedAt;
    if (g.phase === 'ready') {
      g.progress = 0;
      if (strengthCondition(hands, canvasW, canvasH, 'ready')) {
        beginStrengthPhase('moving', now);
        events.push({ type: 'phase', phase: 'moving' });
      }
    } else if (g.phase === 'moving') {
      const minMs = clampWaveNum(cfg.upSec, 0.5, 10, 2) * 650;
      g.progress = Math.max(0, Math.min(1, elapsed / Math.max(1, clampWaveNum(cfg.upSec, 0.5, 10, 2) * 1000)));
      if (strengthCondition(hands, canvasW, canvasH, 'moving') && elapsed >= minMs) {
        beginStrengthPhase('hold', now);
        g.phaseEndsAt = now + clampWaveNum(cfg.holdSec, 0.5, 15, 3) * 1000;
        events.push({ type: 'phase', phase: 'hold' });
      }
    } else if (g.phase === 'hold') {
      const total = Math.max(1, g.phaseEndsAt - g.phaseStartedAt);
      g.progress = Math.max(0, Math.min(1, elapsed / total));
      if (!strengthCondition(hands, canvasW, canvasH, 'hold')) {
        // Pausa a contagem sem punir: volta ao início da sustentação.
        g.phaseStartedAt = now;
        g.phaseEndsAt = now + clampWaveNum(cfg.holdSec, 0.5, 15, 3) * 1000;
        g.progress = 0;
        setWavePrompt(waveText('Volta pra zona e segura 💪', 'RETORNE À ZONA E SUSTENTE'), g.label, 0);
        return;
      }
      if (now >= g.phaseEndsAt) {
        beginStrengthPhase('lowering', now);
        events.push({ type: 'phase', phase: 'lowering' });
      }
    } else if (g.phase === 'lowering') {
      const downMs = clampWaveNum(cfg.downSec, 0.5, 10, 3) * 1000;
      g.progress = Math.max(0, Math.min(1, elapsed / downMs));
      if (strengthCondition(hands, canvasW, canvasH, 'lowering') && elapsed >= downMs * 0.65) {
        completeStrengthRep(now, canvasW, canvasH, events);
        return;
      }
    }
    setWavePrompt(strengthPrompt(), g.currentSide === 'bilateral' ? 'DUAS MÃOS' : sideShort(g.currentSide), g.progress);
  }

  function updateCrossedArc(hands, canvasW, canvasH, now, events) {
    const g = state.wave1;
    const t = state.target;
    const hand = hands[g.currentSide];
    if (!t || !hand) return;
    if (Math.hypot(hand.x - t.x, hand.y - t.y) > t.r + 14) return;
    g.pathIndex += 1;
    g.progress = g.pathIndex / Math.max(1, g.path.length);
    if (g.pathIndex >= g.path.length) {
      awardWavePoint(t.x, t.y, waveText('+1 Arco completo! 🌈', '+1 TRILHA COMPLETA'), g.currentSide, events);
      createCrossedArc(canvasW, canvasH);
    } else {
      state.floatingTexts.push({ x: t.x, y: t.y - 16, text: '✓', alpha: 1, color: '#4ade80' });
      updateCrossedArcTarget(canvasW, canvasH);
      events.push({ type: 'checkpoint', index: g.pathIndex });
    }
  }

  function updateHoldReach(hands, canvasW, canvasH, now, events) {
    const g = state.wave1;
    const holdHand = hands[g.holdSide];
    const reachHand = hands[g.reachSide];
    g.holdInside = !!(holdHand && g.holdZone &&
      Math.hypot(holdHand.x - g.holdZone.x, holdHand.y - g.holdZone.y) <= g.holdZone.r + 12);
    if (!reachHand || !state.target) return;
    const touched = Math.hypot(reachHand.x - state.target.x, reachHand.y - state.target.y) <= state.target.r + 14;
    if (!touched) return;
    if (!g.holdInside) {
      if (now - g.lastFeedbackAt > 1200) {
        g.lastFeedbackAt = now;
        gentleWaveFeedback(g.holdZone.x, g.holdZone.y,
          waveText(`Segura com a ${sideName(g.holdSide)} ✋`, `${sideShort(g.holdSide)} NA ZONA!`), events);
      }
      return;
    }
    awardWavePoint(state.target.x, state.target.y, waveText('+1 Pegou!', '+1 ALCANCE'), g.reachSide, events);
    g.reachesInRole += 1;
    if (g.reachesInRole >= 3 && waveCfg().side !== 'right' && waveCfg().side !== 'left') {
      setHoldReachRoles(g.reachSide, canvasW, canvasH);
      events.push({ type: 'phase', phase: 'swap_roles' });
    } else {
      spawnHoldReachTarget(canvasW, canvasH);
    }
  }

  function updateWave1Game(landmarks, canvasW, canvasH, now) {
    if (!isWave1Mode() || state.focusMode === 'treasure_midline') return [];
    now = typeof now === 'number' ? now : performance.now();
    if (!state.wave1 || state.wave1.mode !== state.focusMode) {
      startWave1Game(canvasW, canvasH, now);
    }
    const events = [];
    const hands = state.focusMode === 'arena_balls'
      ? getArenaHands(landmarks, canvasW, canvasH)
      : getWaveHands(landmarks);
    const previousUpdateAt = state.wave1.lastUpdateAt || now;
    state.wave1.lastUpdateAt = previousUpdateAt;
    // updateGoNoGo usa lastUpdateAt para pausar sem rastreio; atualiza depois.
    const markUpdated = () => { if (state.wave1) state.wave1.lastUpdateAt = now; };
    if (state.focusMode === 'arena_balls') updateArenaBalls(hands, canvasW, canvasH, now, events, landmarks);
    else if (state.focusMode === 'go_no_go') updateGoNoGo(hands, canvasW, canvasH, now, events);
    else if (state.focusMode === 'statue') updateStatue(hands, canvasW, canvasH, now, events);
    else if (isStrengthMode()) updateStrength(hands, canvasW, canvasH, now, events);
    else if (state.focusMode === 'crossed_arc') updateCrossedArc(hands, canvasW, canvasH, now, events);
    else if (state.focusMode === 'hold_reach') updateHoldReach(hands, canvasW, canvasH, now, events);
    markUpdated();
    return events;
  }

  function confirmWave1Therapist(canvasW, canvasH, now) {
    if (state.focusMode !== 'forearm_rotation' || !state.wave1 ||
        state.wave1.phase !== 'awaiting_confirmation') return [];
    now = typeof now === 'number' ? now : performance.now();
    const events = [];
    state.wave1.awaitingConfirmation = false;
    completeStrengthRep(now, canvasW || state.drawRect.w, canvasH || state.drawRect.h, events);
    return events;
  }

  function spawnTarget(canvasW, canvasH) {
    if (isWave1Mode() && state.focusMode !== 'treasure_midline') {
      return startWave1Game(canvasW, canvasH, performance.now());
    }
    if (state.segmentMode === 'full_body') {
      return spawnZoneChallenge();
    }

    const radius = getProportionalTargetRadius(canvasW, canvasH);
    const marginX = Math.max(54, radius + 22);
    const marginTop = Math.max(82, radius + 30);
    const marginBottom = Math.max(36, radius + 16);

    state.targetCount += 1;

    const limbType = 'upper';
    let requiredSide = null;

    if (state.focusMode === 'treasure_midline') {
      const side = waveCfg().side;
      requiredSide = (side === 'right' || side === 'left')
        ? side
        : (state.targetCount % 2 === 1 ? 'right' : 'left');
    } else if (state.focusMode === 'midline' || state.focusMode === 'upper') {
      requiredSide = (state.targetCount % 2 === 1) ? 'right' : 'left';
    } else if (state.focusMode === 'right') {
      requiredSide = 'right';
    } else if (state.focusMode === 'left') {
      requiredSide = 'left';
    }

    const refMidX = state.baseline.calibrated ? state.baseline.sternumX : (canvasW * 0.5);
    const refShoulderY = state.baseline.calibrated ? state.baseline.shoulderCenterY : (canvasH * 0.50);
    const refSternumY = state.baseline.calibrated ? state.baseline.sternumY : (canvasH * 0.56);

    const anatomicalRightOnRight = state.mirror;
    const screenSideForRightLimb = anatomicalRightOnRight ? 'right' : 'left';
    const screenSideForLeftLimb = anatomicalRightOnRight ? 'left' : 'right';

    let desiredScreenSide = null;
    if (state.focusMode === 'midline' || state.focusMode === 'treasure_midline') {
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
      ? Math.max(marginTop + 40, Math.min(canvasH - marginBottom, refSternumY + 60))
      : (canvasH * 0.68);

    if (state.focusMode === 'upper') {
      maxY = Math.max(marginTop + 26, Math.min(canvasH * 0.48, refShoulderY - 12));
    }

    if (maxX <= minX) { minX = marginX; maxX = canvasW - marginX; }
    if (maxY <= minY) { maxY = canvasH - marginBottom; }

    let x = minX + Math.random() * (maxX - minX);
    let y = minY + Math.random() * (maxY - minY);
    if (state.target && Math.hypot(x - state.target.x, y - state.target.y) < radius * 2.0 && !desiredScreenSide) {
      x = canvasW - x;
    }

    const isTreasure = state.focusMode === 'treasure_midline';
    const label = isTreasure ? '★ TESOURO' : (requiredSide === 'right' ? 'MÃO DIR.' : (requiredSide === 'left' ? 'MÃO ESQ.' : 'MÃO'));
    const fullLimbName = getLimbDisplayName(limbType, requiredSide);
    const isCrossing = (state.focusMode === 'midline' || isTreasure);
    const promptText = isTreasure
      ? waveText(`⭐ Pegue o tesouro do outro lado com a ${fullLimbName.toLowerCase()}!`, `TESOURO — CRUZE COM A ${fullLimbName.toUpperCase()}`)
      : (isCrossing
        ? `Cruze o eixo Nariz-Esterno com: ${fullLimbName.toUpperCase()}`
        : `Toque o alvo com: ${fullLimbName.toUpperCase()}`);

    state.target = {
      kind: isTreasure ? 'treasure' : 'legacy',
      symbol: isTreasure ? '★' : '',
      shape: 'circle',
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
    if (state.baseline.calibrated) {
      return state.baseline.sternumX;
    }
    const axial = getAxialSkeletonPoints(landmarks);
    if (axial && axial.sternum) {
      return axial.sternum.x;
    }
    return canvasW / 2;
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

    recordReachElbowAngle(effector.side, state.smoothedLandmarks);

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
      text: t.kind === 'treasure' ? '+1 Tesouro! ⭐' : (crossed ? `+1 Cruzamento (${reactionMs}ms)` : `+1 ${t.label} (${reactionMs}ms)`),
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

  // A2 (auditoria): histórico local minimizado — sem nome do paciente,
  // no máximo 10 sessões e expiração automática em 30 dias.
  const HISTORY_KEY = 'theraplay_sessions_v1';
  const HISTORY_MAX_ITEMS = 10;
  const HISTORY_TTL_MS = 30 * 24 * 60 * 60 * 1000;

  function getPatientInitials(name) {
    const parts = (name || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '';
    const first = parts[0].charAt(0).toUpperCase();
    const last = parts.length > 1 ? parts[parts.length - 1].charAt(0).toUpperCase() : '';
    return last ? `${first}.${last}.` : `${first}.`;
  }

  function getPatientStorageLabel() {
    const initials = getPatientInitials(state.patientName);
    const code = ensureSessionCode();
    return initials ? `${initials} • ${code}` : code;
  }

  function redactReportForStorage(reportText) {
    const name = (state.patientName || '').trim();
    if (!name) return reportText;
    return reportText.split(name).join(getPatientStorageLabel());
  }

  function pruneHistoryList(list) {
    const nowTs = Date.now();
    return (Array.isArray(list) ? list : [])
      .filter(item => item && (typeof item.ts !== 'number' || nowTs - item.ts <= HISTORY_TTL_MS))
      .slice(0, HISTORY_MAX_ITEMS);
  }

  function saveHistoryEntry(entry, reportText, dateStr) {
    // Alpha: com os relatórios desligados (REPORTS_ENABLED), nada é
    // gravado no histórico — nem por este caminho nem por outro chamador.
    if (!REPORTS_ENABLED) return;
    try {
      const list = pruneHistoryList(JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]'));
      list.unshift({
        ts: Date.now(),
        date: dateStr,
        patient: getPatientStorageLabel(),
        score: entry.score,
        avgMs: entry.avgMs,
        symmetry: entry.symmetry,
        crossings: entry.crossings,
        report: redactReportForStorage(reportText)
      });
      localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, HISTORY_MAX_ITEMS)));
    } catch (e) {}
  }

  function buildAndSaveReport() {
    const elapsedSec = state.focusMode === 'arena_balls' && state.sessionStartedAt
      ? Math.max(1, Math.round((performance.now() - state.sessionStartedAt) / 1000))
      : Math.max(1, state.durationSec - Math.max(0, state.remainingSec));
    const avgAll = avg(state.metrics.reactionTimesAll);
    const avgRight = avg(state.metrics.reactionTimesRight);
    const avgLeft = avg(state.metrics.reactionTimesLeft);
    const totalSideHits = state.metrics.hitsRight + state.metrics.hitsLeft;
    const symmetryPct = totalSideHits > 0
      ? Math.round((Math.min(state.metrics.hitsRight, state.metrics.hitsLeft) / Math.max(state.metrics.hitsRight, state.metrics.hitsLeft)) * 100)
      : 100;

    const displayPatient = (state.patientName && state.patientName.trim()) ? state.patientName.trim() : 'Não identificado';
    const dateStr = new Date().toLocaleString('pt-BR');

    // Alpha (REPORTS_ENABLED = false): NÃO monta o texto do relatório e
    // NÃO salva nada no histórico. Devolve só o resumo simples da partida
    // (acertos, reação média, simetria) para os cartões da tela de
    // encerramento — o caminho completo abaixo fica intacto para quando
    // o interruptor for religado.
    if (!REPORTS_ENABLED) {
      const isFullBodyOff = state.segmentMode === 'full_body';
      let extraLabelOff;
      let extraValueOff;
      if (isFullBodyOff) {
        extraLabelOff = 'Ritmo / Min';
        extraValueOff = (state.score / (elapsedSec / 60)).toFixed(1);
      } else if (state.focusMode === 'midline') {
        extraLabelOff = 'Linha Média';
        extraValueOff = String(state.metrics.midlineCrossings);
      } else {
        const pmOff = state.metrics.posture;
        extraLabelOff = 'Compensações';
        extraValueOff = String(
          pmOff.headTiltEpisodes +
          pmOff.trunkLateralEpisodes +
          pmOff.trunkAnteriorEpisodes +
          pmOff.shoulderElevRightEpisodes +
          pmOff.shoulderElevLeftEpisodes +
          pmOff.wristDevRightEpisodes +
          pmOff.wristDevLeftEpisodes
        );
      }
      return {
        score: state.score,
        avgAll,
        symmetryPct,
        totalSideHits,
        hitsRight: state.metrics.hitsRight,
        hitsLeft: state.metrics.hitsLeft,
        sideLabelLeft: isFullBodyOff && state.focusMode !== 'arena_balls' ? 'Lado Esquerdo' : 'Mão Esquerda',
        sideLabelRight: isFullBodyOff && state.focusMode !== 'arena_balls' ? 'Lado Direito' : 'Mão Direita',
        extraLabel: extraLabelOff,
        extraValue: extraValueOff,
        arenaStars: state.adventure ? state.adventure.arenaStars : 0,
        arenaPhaseIndex: state.adventure ? state.adventure.arenaPhaseIndex : 0,
        arenaMapIndex: state.adventure ? state.adventure.arenaMapIndex : 0,
        arenaCycle: 1,
        arenaMapsCompleted: state.adventure ? state.adventure.arenaMapsCompleted : 0,
        arenaOutcome: state.wave1 && state.focusMode === 'arena_balls'
          ? (state.wave1.arenaOutcome || null)
          : (state.adventure ? state.adventure.arenaOutcome || null : null),
        arenaLives: state.wave1 && state.focusMode === 'arena_balls'
          ? arenaLives()
          : (state.adventure ? state.adventure.arenaLives : ARENA_MAX_LIVES),
        arenaMaxLives: ARENA_MAX_LIVES,
        arenaJourneyGoal: ARENA_JOURNEY_GOAL,
        arenaMapReached: state.wave1 && state.focusMode === 'arena_balls'
          ? arenaMap().number
          : (state.adventure ? state.adventure.arenaMapReached || 1 : 1),
        arenaMapName: state.wave1 && state.focusMode === 'arena_balls'
          ? arenaMap().name
          : '',
        arenaBestStreak: state.wave1 && state.focusMode === 'arena_balls'
          ? (state.wave1.arenaBestStreak || 0)
          : (state.adventure ? state.adventure.arenaBestStreak || 0 : 0),
        reportText: ''
      };
    }

    if (state.segmentMode === 'full_body' && state.focusMode !== 'arena_balls') {
      const reportText = `RELATÓRIO DE INTERVENÇÃO FISIOTERAPÊUTICA INTERATIVA (THERAPLAY)
Data/Hora: ${dateStr}
Paciente: ${displayPatient}
Enquadramento: Corpo Inteiro (Rastreio Básico: Cabeça, Tronco e Membros)
Atividade: Desvio Lateral — Zona Vermelha vs. Área Segura (Direita / Esquerda)
Tempo Efetivo de Atividade: ${elapsedSec}s (Configurado: ${state.durationSec}s)

INDICADORES DE DESLOCAMENTO LATERAL E AGILIDADE:
- Deslocamentos Validados (Acertos): ${state.score} (${(state.score / (elapsedSec / 60)).toFixed(1)} deslocamentos/min)
- Tempo Médio de Deslocamento e Estabilização: ${avgAll ? avgAll + ' ms' : 'N/A'}
- Deslocamentos para Lado Direito: ${state.metrics.hitsRight} acertos (Tempo médio: ${avgRight ? avgRight + ' ms' : 'N/A'})
- Deslocamentos para Lado Esquerdo: ${state.metrics.hitsLeft} acertos (Tempo médio: ${avgLeft ? avgLeft + ' ms' : 'N/A'})
- Índice de Simetria Lateral (Dir. vs. Esq.): ${totalSideHits ? symmetryPct + '%' : 'N/A'}`;

      saveHistoryEntry({ score: state.score, avgMs: avgAll, symmetry: symmetryPct, crossings: state.score }, reportText, dateStr);

      return {
        score: state.score,
        avgAll,
        symmetryPct,
        totalSideHits,
        hitsRight: state.metrics.hitsRight,
        hitsLeft: state.metrics.hitsLeft,
        sideLabelLeft: 'Lado Esquerdo',
        sideLabelRight: 'Lado Direito',
        extraLabel: 'Ritmo / Min',
        extraValue: (state.score / (elapsedSec / 60)).toFixed(1),
        reportText
      };
    }

    const z = state.metrics.zones;
    const pm = state.metrics.posture;

    const calibSummary = state.baseline.calibrated
      ? `${state.baseline.method} (Largura biacromial: ${state.baseline.shoulderWidthPx}px)`
      : state.baseline.method;

    const avgHeadDeg = avg(pm.headTiltSamples);
    const avgElbowR = avg(pm.elbowReachAnglesRight);
    const avgElbowL = avg(pm.elbowReachAnglesLeft);

    const totalCompEpisodes =
      pm.headTiltEpisodes +
      pm.trunkLateralEpisodes +
      pm.trunkAnteriorEpisodes +
      pm.shoulderElevRightEpisodes +
      pm.shoulderElevLeftEpisodes +
      pm.wristDevRightEpisodes +
      pm.wristDevLeftEpisodes;

    const posturalBlock = [
      'ANÁLISE POSTURAL E COMPENSAÇÕES INTRA-SESSÃO (EIXO AXIAL + MMSS):',
      'Nota: as métricas posturais abaixo são ÍNDICES estimados por câmera 2D, sem validação clínica/goniométrica. O ponto de referência do tórax é estimado entre os ombros (não é o esterno anatômico) e os índices de tronco não são ângulos anatômicos.',
      `- Cabeça / Cervical (Lateralidade): ${pm.headTiltEpisodes} episódio(s) de inclinação lateral (Média: ${avgHeadDeg ? avgHeadDeg + '°' : '0°'} | Máx: ${pm.headMaxTiltDeg}°)`,
      `- Tronco (Desvio Lateral — índice, não ângulo): ${pm.trunkLateralEpisodes} episódio(s) de desvio lateral do eixo Nariz–Referência do Tórax (Índice máx: ${pm.trunkMaxLateralDeg} un. arb.)`,
      `- Tronco (Aproximação Anterior — índice): ${pm.trunkAnteriorEpisodes} episódio(s) — índice = expansão aparente da largura dos ombros + queda do ponto de referência do tórax, NÃO inclinação anterior medida (Índice máx: ${pm.trunkMaxAnteriorPct}%)`,
      `- Ombros (Elevação Compensatória): Dir. ${pm.shoulderElevRightEpisodes}x | Esq. ${pm.shoulderElevLeftEpisodes}x (Elevação máx: ${pm.shoulderMaxElevPct}%)`,
      `- Cotovelos (Extensão média no alcance, plano da imagem): Dir. ${avgElbowR ? avgElbowR + '°' : 'N/A'} | Esq. ${avgElbowL ? avgElbowL + '°' : 'N/A'}`,
      `- Mãos / Punhos (Desvio radial/ulnar): Dir. ${pm.wristDevRightEpisodes}x | Esq. ${pm.wristDevLeftEpisodes}x (Desvio máx: ${pm.wristMaxDevDeg}°)`
    ].join('\n');

    const reportText = `RELATÓRIO DE INTERVENÇÃO FISIOTERAPÊUTICA INTERATIVA (THERAPLAY)
Data/Hora: ${dateStr}
Paciente: ${displayPatient}
Enquadramento: Membros Superiores (Bloqueio Cervical/Nariz, Torácico — ponto de referência estimado entre os ombros, Ombros, Cotovelos e Mãos)
Calibração Postural Pré-Sessão: ${calibSummary}
Tempo Efetivo de Atividade: ${elapsedSec}s (Configurado: ${state.durationSec}s)

INDICADORES BIOMECÂNICOS E VISOMOTORES:
- Alcances/Acertos Validados: ${state.score} (${(state.score / (elapsedSec / 60)).toFixed(1)} alcances/min)
- Tempo Médio de Reação Global: ${avgAll ? avgAll + ' ms' : 'N/A'}
- Desempenho Mão Direita: ${state.metrics.hitsRight} acertos (Reação média: ${avgRight ? avgRight + ' ms' : 'N/A'})
- Desempenho Mão Esquerda: ${state.metrics.hitsLeft} acertos (Reação média: ${avgLeft ? avgLeft + ' ms' : 'N/A'})
- Índice de Simetria Bilateral: ${totalSideHits ? symmetryPct + '%' : 'N/A'}
- Cruzamentos de Linha Média (Nariz ↔ Referência do Tórax): ${state.metrics.midlineCrossings}
- Tentativas com Mão Incorreta (Bloqueadas): ${state.metrics.wrongLimbAttempts}
- Distribuição Espacial: Sup. Esq (${z.supEsq}) | Sup. Dir (${z.supDir}) | Inf. Esq (${z.infEsq}) | Inf. Dir (${z.infDir})

${posturalBlock}`;

    saveHistoryEntry({ score: state.score, avgMs: avgAll, symmetry: symmetryPct, crossings: state.metrics.midlineCrossings }, reportText, dateStr);

    return {
      score: state.score,
      avgAll,
      symmetryPct,
      totalSideHits,
      hitsRight: state.metrics.hitsRight,
      hitsLeft: state.metrics.hitsLeft,
      sideLabelLeft: 'Mão Esquerda',
      sideLabelRight: 'Mão Direita',
      extraLabel: state.focusMode === 'midline' ? 'Linha Média' : 'Compensações',
      extraValue: state.focusMode === 'midline' ? String(state.metrics.midlineCrossings) : String(totalCompEpisodes),
      reportText
    };
  }

  function getHistory() {
    try {
      const raw = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
      const pruned = pruneHistoryList(raw);
      // Limpeza na abertura: regrava já sem os itens expirados/excedentes.
      if (pruned.length !== (Array.isArray(raw) ? raw.length : 0)) {
        try { localStorage.setItem(HISTORY_KEY, JSON.stringify(pruned)); } catch (e) {}
      }
      return pruned;
    } catch (e) {
      return [];
    }
  }

  function clearHistory() {
    try {
      localStorage.removeItem(HISTORY_KEY);
    } catch (e) {}
  }

  return {
    REPORTS_ENABLED,
    SESSION_CONFIGS,
    ADVENTURE_WORLDS,
    ADVENTURE_MAP,
    ARENA_PHASES,
    ARENA_MAP_GOAL,
    ARENA_MAP_GOALS,
    ARENA_JOURNEY_GOAL,
    ARENA_MAX_LIVES,
    ARENA_TRANSITION_MS,
    ARENA_ENTRY_DELAY_MS,
    CALIB_STEPS,
    CALIB_STEPS_FULL,
    state,
    clearRecordedVideo,
    setRecordedVideo,
    ensureSessionCode,
    refreshBaselineGeometry,
    updateDrawRect,
    toScreenX,
    toScreenY,
    getProportionalTargetRadius,
    updateSmoothedLandmarks,
    getInterpolatedLandmarks,
    arenaBallVisual,
    isPointVisible,
    getAxialSkeletonPoints,
    getBasicFullBodyMetrics,
    getArenaAvatar,
    getArenaHands,
    arenaStageFrame,
    evaluateSequentialCalibration,
    commitCurrentCalibrationStep,
    capturePosturalBaseline,
    evaluateLivePosturalCompensations,
    resetSessionState,
    recordFpsSample,
    recordFrameTime,
    detectDeviceProfile,
    applyDeviceProfile,
    currentDeviceProfile,
    aiTargetFps,
    nextAiDelayMs,
    aiInputWidthFor,
    PRESENTATION_TARGET_FPS,
    FRAME_BUDGET_RUNGS,
    framePacingDecision,
    recordPresentedFrame,
    getFrameGenerationSnapshot,
    frameBudgetSettings,
    resetFrameBudget,
    noteFrameBudgetContextChange,
    recordingSettingsFor,
    getPerfSnapshot,
    getArenaProgress,
    recordAiLatency,
    getPerfSummary,
    spawnTarget,
    spawnZoneChallenge,
    evaluateFullBodyZonePosition,
    getActiveEffectors,
    getBodyAxisX,
    evaluateEffectorContact,
    isWave1Mode,
    isStrengthMode,
    startWave1Game,
    restartArenaJourney,
      computeArenaReturn,
      currentArenaQueueBlock,
      arenaBlockAtAim,
    updateWave1Game,
    confirmWave1Therapist,
    buildAndSaveReport,
    getHistory,
    clearHistory
  };
})();
