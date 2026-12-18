const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

let storageWrites = 0;
const context = {
  console,
  performance,
  URL,
  localStorage: {
    getItem: () => null,
    setItem: () => { storageWrites += 1; },
    removeItem: () => {}
  }
};
context.window = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'model.js'), 'utf8'), context);
const Model = context.window.TheraModel;
const W = 1000;
const H = 700;
let checks = 0;
function ok(condition, message) {
  assert.ok(condition, message);
  checks += 1;
}
function landmarks() {
  return Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.99 }));
}
function setPoint(lm, idx, x, y) {
  lm[idx] = { x: 1 - x / W, y: y / H, visibility: 0.99 };
}
function setArm(lm, side, elbow, wrist) {
  const idx = side === 'right'
    ? { elbow: 14, wrist: 16, finger: 20 }
    : { elbow: 13, wrist: 15, finger: 19 };
  setPoint(lm, idx.elbow, elbow[0], elbow[1]);
  setPoint(lm, idx.wrist, wrist[0], wrist[1]);
  setPoint(lm, idx.finger, wrist[0], wrist[1]);
}
function baseLandmarks() {
  const lm = landmarks();
  setPoint(lm, 0, 500, 110);
  setPoint(lm, 11, 380, 230);
  setPoint(lm, 12, 620, 230);
  setArm(lm, 'left', [350, 360], [380, 470]);
  setArm(lm, 'right', [650, 360], [620, 470]);
  setPoint(lm, 23, 430, 420);
  setPoint(lm, 24, 570, 420);
  setPoint(lm, 25, 420, 550);
  setPoint(lm, 26, 580, 550);
  setPoint(lm, 27, 420, 650);
  setPoint(lm, 28, 580, 650);
  setPoint(lm, 29, 415, 665);
  setPoint(lm, 30, 585, 665);
  setPoint(lm, 31, 405, 675);
  setPoint(lm, 32, 595, 675);
  return lm;
}
function setup(config = {}) {
  Model.state.segmentMode = 'full_body';
  Model.state.focusMode = 'arena_balls';
  Model.state.mirror = true;
  Model.state.adventure = { arenaStars: 0, arenaPhaseIndex: 0, arenaCompleted: false };
  Model.updateDrawRect(W, H, W, H);
  Object.assign(Model.state.therapistConfig, {
    presentation: 'universal', lightweight: false, side: 'right', position: 'seated',
    difficulty: 'normal', loadType: 'sem carga', loadValue: '', sets: 1, reps: 1,
    upSec: 1, holdSec: 1, downSec: 1, restSec: 1
  }, config);
  Model.resetSessionState();
  Model.state.baseline.calibrated = true;
  Model.state.baseline.sternumX = 500;
  Model.state.baseline.sternumY = 288;
  Model.state.baseline.shoulderCenterX = 500;
  Model.state.baseline.shoulderCenterY = 230;
  Model.state.baseline.shoulderWidthPx = 240;
  const lm = baseLandmarks();
  Model.state.smoothedLandmarks = lm;
  return lm;
}
function putHandOnBall(lm, side, ball) {
  // A mão joga nas coordenadas do boneco em escala menor; o teste inverte
  // a projeção para colocar a mão real onde o boneco toca a bola.
  const rawX = W / 2 + (ball.x - W / 2) / 0.54;
  const rawY = H - (H * 0.90 - ball.y) / 0.68;
  setArm(lm, side, side === 'right' ? [650, 360] : [350, 360], [rawX, rawY]);
}
function forceBlockHit(lm, now) {
  const g = Model.state.wave1;
  let ball = g.arenaBalls[0];
  if (!ball) {
    // Só acontece se a fase anterior acabou de limpar as bolas; os testes
    // chamam esta função apenas dentro de uma fase ativa.
    throw new Error('sem bola para forçar acerto');
  }
  ball.state = 'outgoing';
  ball.z = 0.05;
  ball.targetBlock = g.arenaBlocks.find(block => block.active);
  ball.fromX = ball.x;
  ball.fromY = ball.y;
  return Model.updateWave1Game(lm, W, H, now);
}

// Mapa: Arena jogável, demais mundos honestamente em breve.
ok(Model.ADVENTURE_WORLDS.length === 5, 'mapa tem 5 mundos');
ok(Model.ADVENTURE_WORLDS[0].playable && Model.ADVENTURE_WORLDS.slice(1).every(w => !w.playable), 'só Arena está jogável nesta etapa');
ok(Model.SESSION_CONFIGS.full_body.focusOptions[0].value === 'arena_balls' && Model.SESSION_CONFIGS.full_body.focusOptions[0].adventure, 'Arena aparece como aventura de corpo todo');
ok(!Model.SESSION_CONFIGS.upper_body.focusOptions.some(o => o.value === 'arena_balls'), 'Arena saiu da seleção MMSS');
ok(Model.SESSION_CONFIGS.full_body.focusOptions.some(o => o.value === 'lateral_dodge'), 'deslocamento lateral antigo continua preservado em standby');
ok(Model.SESSION_CONFIGS.upper_body.focusOptions.filter(o => o.wave1).length === 9, 'Onda 1 continua com 9 jogos');
ok(Model.REPORTS_ENABLED === false, 'relatórios continuam desligados');

// Enquadramento de corpo todo: em pé pede pés; sentado não pune pé fora.
let lm = setup({ position: 'standing' });
ok(Model.getBasicFullBodyMetrics(lm).framedOk, 'em pé com cabeça, tronco, quadril, joelhos e pés enquadra');
lm[27].visibility = 0.05; lm[28].visibility = 0.05;
lm[29].visibility = 0.05; lm[30].visibility = 0.05;
lm[31].visibility = 0.05; lm[32].visibility = 0.05;
let framing = Model.getBasicFullBodyMetrics(lm);
ok(!framing.framedOk && framing.missing.includes('pés'), 'em pé sem pés pede afastar/mostrar os pés');
let calib = Model.evaluateSequentialCalibration(lm);
ok(calib.stepOk && calib.hint.includes('pés') && calib.hint.includes('sem travar'), 'calibração em pé orienta mostrar os pés sem travar a entrada');
Model.state.therapistConfig.position = 'seated';
framing = Model.getBasicFullBodyMetrics(lm);
ok(framing.framedOk, 'sentado enquadra sem exigir pés');
calib = Model.evaluateSequentialCalibration(lm);
ok(calib.stepOk && calib.hint.includes('Entrando'), 'calibração sentada entra sem barreira');
calib = Model.evaluateSequentialCalibration(null);
ok(calib.stepOk && calib.hint.includes('sem travar'), 'sem rastreio a Arena também não trava na entrada');

// Alvos fora do topo e do centro, em todas as fases.
lm = setup();
Model.startWave1Game(W, H, 0);
function assertBlocksClear(message) {
  const blocks = Model.state.wave1.arenaBlocks;
  const wall = Model.state.wave1.arenaBackWall;
  ok(wall && blocks.every(b => b.x >= wall.x && b.x <= wall.x + wall.w && b.y >= wall.y && b.y <= wall.y + wall.h), `${message}: blocos ficam na parede do fundo do corredor`);
  ok(blocks.every(b => b.y >= H * 0.24 && b.w <= 74 && b.h <= 42), `${message}: blocos distantes e menores que o boneco, sem parede grande no topo`);
  ok(blocks.every(b => b.y < H * 0.62), `${message}: parede de blocos fica atrás do boneco, não sobre ele`);
}
assertBlocksClear('fase 1.1');

// Universal é a base; TheraKids é camada infantil; arcade é adolescente/adulto.
lm = setup();
Model.startWave1Game(W, H, 0);
ok(Model.state.wave1.arenaPhaseIndex === 0 && Model.state.wave1.arenaBalls.length === 1, 'Arena começa na fase 1.1 com uma bola');
ok(Model.state.wave1.prompt.includes('Fase 1.1') && Model.state.wave1.prompt.includes('Rebata'), 'missão universal clara');
ok(!Model.state.wave1.prompt.includes('bolinha'), 'universal não usa linguagem infantilizada');
lm = setup({ presentation: 'kids' });
Model.startWave1Game(W, H, 0);
ok(Model.state.wave1.prompt.includes('bolinha'), 'TheraKids usa linguagem infantil');
lm = setup({ presentation: 'arcade' });
Model.startWave1Game(W, H, 0);
ok(Model.state.wave1.prompt.includes('REBATA'), 'arcade usa linguagem adolescente/adulto');

// Mão errada não rebate nem pune; mão certa rebate e derruba alvo.
lm = setup({ side: 'right' });
Model.startWave1Game(W, H, 0);
let ball = Model.state.wave1.arenaBalls[0];
ball.state = 'incoming'; ball.z = 0.9; ball.x = 700; ball.y = 300; ball.interceptX = 700; ball.interceptY = 300; ball.r = 44;
putHandOnBall(lm, 'left', ball);
setArm(lm, 'right', [650, 360], [620, 470]);
Model.updateWave1Game(lm, W, H, 50);
ok(ball.state === 'incoming' && Model.state.score === 0, 'mão errada não rebate e não retira ponto');
putHandOnBall(lm, 'right', ball);
setArm(lm, 'left', [350, 360], [380, 470]);
const reboundEvents = Model.updateWave1Game(lm, W, H, 100);
ok(ball.state === 'outgoing' && reboundEvents.some(e => e.type === 'arena_rebound'), 'mão certa rebate a bola');
let now = 100;
for (let i = 0; i < 30 && Model.state.wave1.arenaPhaseHits === 0; i++) {
  now += 50;
  Model.updateWave1Game(lm, W, H, now);
}
ok(Model.state.wave1.arenaPhaseHits === 1 && Model.state.score >= 1, 'bola acerta alvo, pontua e volta ao jogo');
ok(Model.state.wave1.arenaFragments.length > 0, 'alvo quebra em fragmentos no modo normal');

// Bola que passa: feedback gentil, sequência zera, ponto não cai.
const scoreBeforeMiss = Model.state.score;
ball = Model.state.wave1.arenaBalls[0];
ball.state = 'incoming'; ball.z = 1.11; ball.interceptX = 720; ball.interceptY = 320;
Model.state.wave1.arenaStreak = 2;
setArm(lm, 'right', [650, 360], [620, 470]);
now += 50;
const missEvents = Model.updateWave1Game(lm, W, H, now);
ok(Model.state.score === scoreBeforeMiss && Model.state.wave1.arenaStreak === 0, 'bola que passa não retira ponto');
ok(missEvents.some(e => e.type === 'arena_missed' && e.passedPlayer), 'bola que passa pelo jogador gera nova chance');
ok(ball.state === 'passing' && ball.passedPlayer, 'no erro a bola continua passando pelo boneco, sem sumir nem travar');
const passingZ = ball.z;
now += 50;
Model.updateWave1Game(lm, W, H, now);
ok(ball.z > passingZ && ball.y > ball.interceptY, 'bola do erro atravessa o plano do jogador e sai de cena');

// Fora do enquadramento/sem mãos: NÃO TRAVA. Aviso pequeno, bola segue,
// passa sem acerto e a próxima entra.
ball = Model.state.wave1.arenaBalls[0];
ball.state = 'incoming'; ball.z = 0.55; ball.missed = false; ball.passedPlayer = false;
const zBeforeNoFrame = ball.z;
const scoreBeforeNoFrame = Model.state.score;
now += 50;
Model.updateWave1Game(null, W, H, now);
ok(ball.z > zBeforeNoFrame && !Model.state.wave1.arenaPausedOutOfFrame, 'fora do enquadramento a bola continua, sem pausa');
ok(Model.state.score === scoreBeforeNoFrame && Model.state.wave1.arenaFramingWarning.includes('jogo continua'), 'aviso de enquadramento é pequeno e não pune');
Model.state.therapistConfig.position = 'standing';
lm[15].visibility = 0.05; lm[16].visibility = 0.05; lm[19].visibility = 0.05; lm[20].visibility = 0.05;
ball.state = 'incoming'; ball.z = 0.55; ball.missed = false; ball.passedPlayer = false;
const zBeforeNoHands = ball.z;
now += 50;
Model.updateWave1Game(lm, W, H, now);
ok(ball.z > zBeforeNoHands && !Model.state.wave1.arenaPausedNoHands, 'sem mãos a bola continua, sem pausa');
ok(Model.state.wave1.arenaFramingWarning.includes('jogo continua'), 'sem mãos só aparece aviso lateral, sem travar');
lm[15].visibility = 0.99; lm[16].visibility = 0.99; lm[19].visibility = 0.99; lm[20].visibility = 0.99;
Model.state.therapistConfig.position = 'seated';
// Sem rebote, a bola atravessa e depois reposiciona para a próxima.
ball.state = 'incoming'; ball.z = 1.09; ball.missed = false; ball.passedPlayer = false;
setArm(lm, 'right', [650, 360], [620, 470]);
now += 50;
Model.updateWave1Game(lm, W, H, now);
ok(ball.state === 'passing' && ball.passedPlayer, 'sem rebote a bola passa pelo jogador');
for (let i = 0; i < 20 && ball.state === 'passing'; i++) {
  now += 50;
  Model.updateWave1Game(lm, W, H, now);
}
ok(ball.state === 'waiting' || ball.state === 'incoming', 'depois de passar, a próxima bola já vem');

// Progressão 1.1 -> 1.2 -> 1.3 -> celebração -> completa, com estrelas.
lm = setup({ side: 'right', difficulty: 'normal' });
Model.startWave1Game(W, H, 0);
now = 0;
function completeCurrentPhase() {
  const g = Model.state.wave1;
  const goal = [4, 5, 6, 8][g.arenaPhaseIndex];
  while (g.arenaPhaseHits < goal) {
    now += 50;
    forceBlockHit(lm, now);
  }
}
completeCurrentPhase();
ok(Model.state.wave1.phase === 'phase_clear' && Model.state.wave1.arenaStars === 1, 'completar 1.1 dá 1 estrela');
now = Model.state.wave1.phaseEndsAt + 1;
Model.updateWave1Game(lm, W, H, now);
ok(Model.state.wave1.arenaPhaseIndex === 1 && Model.state.wave1.arenaBlocks.length === 5, 'avança para 1.2 alvos cruzados');
assertBlocksClear('fase 1.2');
// Na 1.2, rebote da mão direita escolhe alvo do lado oposto da tela.
ball = Model.state.wave1.arenaBalls[0];
ball.state = 'incoming'; ball.z = 0.9; ball.x = 700; ball.y = 300; ball.interceptX = 700; ball.interceptY = 300; ball.r = 44; ball.requiredSide = 'right';
putHandOnBall(lm, 'right', ball);
now += 50;
Model.updateWave1Game(lm, W, H, now);
ok(ball.targetBlock && ball.targetBlock.x < W / 2, '1.2 manda a bola para alvo cruzado');
completeCurrentPhase();
ok(Model.state.wave1.arenaStars === 2, 'completar 1.2 dá 2 estrelas');
now = Model.state.wave1.phaseEndsAt + 1;
Model.updateWave1Game(lm, W, H, now);
ok(Model.state.wave1.arenaPhaseIndex === 2, 'avança para 1.3 chuva controlada');
for (let i = 0; i < 50 && Model.state.wave1.arenaBalls.length < 3; i++) {
  now += 50;
  Model.updateWave1Game(lm, W, H, now);
}
ok(Model.state.wave1.arenaBalls.length >= 2 && Model.state.wave1.arenaBalls.length <= 3, '1.3 mantém no máximo 3 bolas');
completeCurrentPhase();
now = Model.state.wave1.phaseEndsAt + 1;
Model.updateWave1Game(lm, W, H, now);
ok(Model.state.wave1.arenaPhaseIndex === 3 && Model.state.wave1.arenaBlocks.length === 8, 'avança para celebração com parede de blocos no fundo');
assertBlocksClear('celebração');
completeCurrentPhase();
ok(Model.state.wave1.phase === 'complete' && Model.state.wave1.arenaStars === 3, 'celebração completa a Arena com 3 estrelas');
ok(Model.state.adventure.arenaStars === 3 && storageWrites === 0, 'progresso fica só na memória, sem localStorage');

// Alternado indica a mão da vez; bilateral aceita qualquer mão.
lm = setup({ side: 'alternating' });
Model.startWave1Game(W, H, 0);
ok(Model.state.wave1.arenaBalls[0].requiredSide === 'right', 'alternado começa indicando mão direita');
ball = Model.state.wave1.arenaBalls[0];
ball.state = 'incoming'; ball.z = 1.11;
for (let t = 50; t <= 700 && !Model.state.wave1.arenaBalls.some(b => b.requiredSide === 'left'); t += 50) Model.updateWave1Game(lm, W, H, t);
ok(Model.state.wave1.arenaBalls.some(b => b.requiredSide === 'left'), 'alternado já traz a próxima bola pedindo a outra mão, sem esperar travar');
lm = setup({ side: 'bilateral' });
Model.startWave1Game(W, H, 0);
ball = Model.state.wave1.arenaBalls[0];
ok(ball.requiredSide === null, 'bilateral não fixa uma mão');
ball.state = 'incoming'; ball.z = 0.9; ball.x = 300; ball.y = 300; ball.interceptX = 300; ball.interceptY = 300; ball.r = 44;
putHandOnBall(lm, 'left', ball);
Model.updateWave1Game(lm, W, H, 50);
ok(ball.state === 'outgoing', 'bilateral aceita a mão esquerda');


// Feedback do movimento: velocidade, direção, rastro e anel de impacto.
lm = setup({ side: 'right' });
Model.startWave1Game(W, H, 0);
setArm(lm, 'right', [650, 360], [560, 430]);
Model.updateWave1Game(lm, W, H, 16);
setArm(lm, 'right', [650, 360], [650, 360]);
Model.updateWave1Game(lm, W, H, 66);
setArm(lm, 'right', [650, 360], [720, 300]);
Model.updateWave1Game(lm, W, H, 116);
let handFb = Model.state.wave1.arenaHandFeedback.right;
ok(handFb.speed > 300 && handFb.trail.length >= 3, 'feedback registra velocidade e rastro curto da mão');
ok(handFb.vx > 0 && handFb.vy < 0, 'feedback registra direção do movimento da mão');
ball = Model.state.wave1.arenaBalls[0];
ball.state = 'incoming'; ball.z = 0.9; ball.x = 619; ball.y = 358; ball.interceptX = 619; ball.interceptY = 358; ball.r = 44;
Model.updateWave1Game(lm, W, H, 166);
ok(ball.state === 'outgoing' && Model.state.wave1.arenaImpactRings.some(r => r.kind === 'rebound'), 'rebote cria anel de impacto na mão');

// Modo leve: sem fragmentos/rastro/partículas de impacto.
lm = setup({ lightweight: true });
Model.startWave1Game(W, H, 0);
ball = Model.state.wave1.arenaBalls[0];
ball.state = 'incoming'; ball.z = 0.9; ball.x = 700; ball.y = 300; ball.interceptX = 700; ball.interceptY = 300; ball.r = 44;
putHandOnBall(lm, 'right', ball);
Model.updateWave1Game(lm, W, H, 50);
ok(ball.trail.length === 0, 'modo leve não desenha rastro da bola');
ok(Model.state.wave1.arenaHandFeedback.right.trail.length <= 2, 'modo leve reduz rastro da mão sem apagar leitura');
ok(Model.state.wave1.arenaImpactRings.length > 0, 'modo leve mantém anel de impacto legível');
forceBlockHit(lm, 100);
ok(Model.state.wave1.arenaFragments.length === 0, 'modo leve não cria fragmentos');
ok(Model.state.particles.length === 0 && Model.state.shockwaves.length === 0, 'modo leve suprime partículas e ondas de impacto');


// Ritmo novo: primeira bola imediata, chegada dinâmica e dificuldade mandando.
function measureArrival(difficulty) {
  const localLm = setup({ side: 'right', difficulty });
  Model.startWave1Game(W, H, 0);
  const first = Model.state.wave1.arenaBalls[0];
  ok(first.state === 'incoming' && first.readyAt === 0, `${difficulty}: primeira bola entra sem espera`);
  setArm(localLm, 'right', [650, 360], [620, 470]);
  setArm(localLm, 'left', [350, 360], [380, 470]);
  let t = 0;
  while (first.z < 0.78 && t < 6000) {
    t += 16;
    Model.updateWave1Game(localLm, W, H, t);
  }
  return { lm: localLm, ball: first, arrivalMs: t };
}
const easyArrival = measureArrival('easy');
const normalArrival = measureArrival('normal');
const hardArrival = measureArrival('hard');
ok(normalArrival.arrivalMs >= 1700 && normalArrival.arrivalMs <= 2400, `normal chega à janela em ritmo de jogo (${normalArrival.arrivalMs}ms)`);
ok(easyArrival.arrivalMs > normalArrival.arrivalMs && easyArrival.arrivalMs <= 3300, `fácil é mais acessível sem ficar parado (${easyArrival.arrivalMs}ms)`);
ok(hardArrival.arrivalMs < normalArrival.arrivalMs && hardArrival.arrivalMs >= 1300, `difícil aperta a chegada (${hardArrival.arrivalMs}ms)`);
ok(Math.abs(normalArrival.ball.curvePx) > 0 && normalArrival.ball.interceptR > normalArrival.ball.r, 'trajetória tem curva e anel de rebote definido');

// Segunda bola escalonada: entra enquanto a primeira ainda está em jogo.
function secondBallAt(difficulty, untilMs) {
  const localLm = setup({ side: 'right', difficulty });
  Model.startWave1Game(W, H, 0);
  for (let t = 16; t <= untilMs; t += 16) Model.updateWave1Game(localLm, W, H, t);
  return Model.state.wave1.arenaBalls.length;
}
ok(secondBallAt('normal', 1100) === 2, 'normal: segunda bola entra escalonada na fase 1.1');
ok(secondBallAt('easy', 1100) === 1 && secondBallAt('easy', 1500) === 2, 'fácil: segunda bola entra com mais respiro');
ok(secondBallAt('hard', 850) === 2, 'difícil: segunda bola entra mais cedo');

// Retorno ao alvo rápido depois do rebote.
lm = setup({ side: 'right', difficulty: 'normal' });
Model.startWave1Game(W, H, 0);
ball = Model.state.wave1.arenaBalls[0];
ball.state = 'incoming'; ball.z = 0.9; ball.x = 700; ball.y = 300; ball.interceptX = 700; ball.interceptY = 300; ball.r = 44;
putHandOnBall(lm, 'right', ball);
Model.updateWave1Game(lm, W, H, 16);
let returnMs = 0;
while (Model.state.wave1.arenaPhaseHits === 0 && returnMs < 3000) {
  returnMs += 16;
  Model.updateWave1Game(lm, W, H, 16 + returnMs);
}
ok(returnMs >= 500 && returnMs <= 1000, `retorno ao alvo é rápido e impactante (${returnMs}ms)`);
ok(ball.readyAt - (16 + returnMs) <= 140, 'depois do acerto a próxima bola quase não espera');

// Erro reposiciona rápido, sem punição.
lm = setup({ side: 'right', difficulty: 'normal' });
Model.startWave1Game(W, H, 0);
ball = Model.state.wave1.arenaBalls[0];
ball.state = 'incoming'; ball.z = 1.11;
Model.updateWave1Game(lm, W, H, 1000);
ok(ball.state === 'passing' && ball.passedPlayer, 'erro faz a bola passar pelo jogador sem acerto');
let passNow = 1000;
for (let i = 0; i < 20 && ball.state === 'passing'; i++) {
  passNow += 50;
  Model.updateWave1Game(lm, W, H, passNow);
}
ok(ball.state === 'waiting' && ball.readyAt - passNow <= 180, 'depois de passar, nova chance entra rápido');
Model.updateWave1Game(lm, W, H, ball.readyAt + 1);
ok(ball.state === 'incoming', 'bola de reposição volta a se aproximar logo após o erro');

// Transição de fase curta e celebrativa.
lm = setup({ side: 'right', difficulty: 'normal' });
Model.startWave1Game(W, H, 0);
now = 0;
completeCurrentPhase();
ok(Model.state.wave1.phaseEndsAt - now <= 950, 'transição entre fases não passa de 950ms no normal');

// Bola dourada ocasional dá bônus sem mudar a regra da mão.
lm = setup({ side: 'right', difficulty: 'normal' });
Model.startWave1Game(W, H, 0);
ball = Model.state.wave1.arenaBalls[0];
ball.golden = true;
const scoreBeforeGolden = Model.state.score;
forceBlockHit(lm, 50);
ok(Model.state.score >= scoreBeforeGolden + 2, 'bola dourada vale ponto do alvo + bônus');
ok(Model.state.floatingTexts.some(item => item.text.includes('dourada')), 'bônus da bola dourada é comunicado na tela');


// Mapa, cenário, boneco e fluxo sem travas.
ok(Model.ADVENTURE_MAP.worlds.length === 5 && Model.ADVENTURE_MAP.arenaPhases.length === 4, 'mapa tem trilha de 5 mundos e 4 nós da Arena');
ok(Model.ADVENTURE_MAP.arenaPhases.map(p => p.id).join(',') === '1.1,1.2,1.3,celebracao', 'mapa mostra fases 1.1, 1.2, 1.3 e celebração');
lm = setup({ position: 'standing' });
const avatar = Model.getArenaAvatar(lm, W, H);
ok(avatar.backView && avatar.scale < 0.7 && avatar.box.w < W * 0.6, 'boneco é pseudo-3D de costas em escala menor');
ok(avatar.points.head && avatar.points.leftHand && avatar.points.rightHand && avatar.points.leftFoot && avatar.points.rightFoot, 'boneco replica cabeça, mãos e pés do rastreio');
ok(avatar.headToFeet && avatar.visibleCount >= 14, 'boneco usa corpo todo, cabeça aos pés');
const avatarHands = Model.getArenaHands(lm, W, H);
ok(avatarHands.right && avatarHands.right.x > W * 0.45 && avatarHands.right.x < W * 0.75, 'mão do jogo acompanha a mão do boneco em escala menor');
lm[31].visibility = 0.05; lm[32].visibility = 0.05; lm[15].visibility = 0.05; lm[19].visibility = 0.05;
const partialAvatar = Model.getArenaAvatar(lm, W, H);
ok(partialAvatar.hasBody && !partialAvatar.points.leftHand, 'boneco degrada com elegância quando um ponto some, sem travar');
ok(Model.getArenaAvatar(null, W, H).visibleCount === 0, 'sem rastreio o boneco vira fantasma e o jogo segue');
const indexHtml = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const controllerJs = fs.readFileSync(path.join(__dirname, '..', 'controller.js'), 'utf8');
const viewJs = fs.readFileSync(path.join(__dirname, '..', 'view.js'), 'utf8');
const modelJs = fs.readFileSync(path.join(__dirname, '..', 'model.js'), 'utf8');
ok(indexHtml.includes('Mapa da aventura') && indexHtml.includes('1. Arena') && indexHtml.includes('Celebração'), 'tela inicial mostra mapa com trilha, mundos e fases');
ok(viewJs.includes('Mapa da aventura') && viewJs.includes('adventure-world') && viewJs.includes('phaseCoords.map(phaseNode)'), 'setup mostra mapa de verdade com mundos e fases');
ok(viewJs.includes('drawArenaMapOverlay') && viewJs.includes('VOCÊ ESTÁ AQUI'), 'fim de fase mostra mapa de progressão');
ok(viewJs.includes('Corredor fechado com profundidade') && viewJs.includes('Parede final onde mora a parede de blocos'), 'cenário é corredor com parede de blocos no fundo');
ok(viewJs.includes('drawArenaAvatar') && viewJs.includes('Cabeça de costas') && viewJs.includes('drawArenaCameraPip'), 'jogador vira boneco de costas e câmera real fica em PiP discreto');
ok(viewJs.includes('options.blocks !== false') && viewJs.includes('drawArenaGame(st, w, h, { balls: false'), 'blocos ficam atrás do boneco e bolas passam na frente');
ok(!modelJs.includes('arena_paused_out_of_frame') && !modelJs.includes('arena_paused_no_hands'), 'modelo não pausa mais a Arena por enquadramento ou mãos');
ok(controllerJs.includes('elapsed >= 700') && controllerJs.includes('jogo não') && !controllerJs.includes('arena_paused_out_of_frame'), 'entrada da Arena é orientação rápida, sem barreira');
ok(viewJs.includes('arenaScenarioCache') && viewJs.includes('Fluidez primeiro'), 'cenário é reaproveitado como imagem pronta para não pesar no navegador');
ok(viewJs.includes('aviso pequeno na lateral') || viewJs.includes('Aviso pequeno na lateral'), 'aviso de enquadramento fica lateral e pequeno');

// Regressão do congelamento relatado por Ueslei em 18/12/2026:
// drawArenaHandFeedback usava `options` inexistente. Na transição
// calibração -> gameplay, o primeiro quadro lançava ReferenceError antes
// de agendar o próximo e a tela morria. Aqui renderizamos quadros de
// verdade (canvas falso) em calibração e gameplay, com/sem rastreio.
{
  let ellipseFailuresLeft = 0;
  function fakeCtx() {
    const gradient = { addColorStop() {} };
    return new Proxy({
      measureText: () => ({ width: 10 }),
      createLinearGradient: () => gradient,
      createRadialGradient: () => gradient,
      ellipse: () => {
        if (ellipseFailuresLeft > 0) {
          ellipseFailuresLeft -= 1;
          throw new Error('falha simulada de desenho');
        }
      }
    }, {
      get: (target, prop) => (prop in target ? target[prop] : () => {}),
      set: (target, prop, value) => { target[prop] = value; return true; }
    });
  }
  function fakeCanvas() {
    return { width: W, height: H, style: {}, getContext: () => fakeCtx() };
  }
  const elements = { gameCanvas: fakeCanvas() };
  const viewContext = {
    console,
    performance,
    URL: { createObjectURL: () => 'blob:teste' },
    Blob: class Blob {},
    btoa: value => Buffer.from(value).toString('base64'),
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    document: {
      getElementById: id => elements[id] || null,
      createElement: tag => (tag === 'canvas'
        ? fakeCanvas()
        : { style: {}, classList: { add() {}, remove() {}, toggle() {} }, appendChild() {} }),
      head: { appendChild() {} }
    }
  };
  viewContext.window = viewContext;
  viewContext.window.location = { href: 'http://local/' };
  vm.createContext(viewContext);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'model.js'), 'utf8'), viewContext);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'view.js'), 'utf8'), viewContext);
  const ViewModel = viewContext.window.TheraModel;
  const View = viewContext.window.TheraView;
  const video = { readyState: 4, videoWidth: 1280, videoHeight: 720 };
  const noVideo = { readyState: 0, videoWidth: 0, videoHeight: 0 };

  function renderCycles(label, phase, landmarksForFrame, detected, videoEl = video, cycles = 12) {
    ViewModel.state.segmentMode = 'full_body';
    ViewModel.state.focusMode = 'arena_balls';
    ViewModel.state.mirror = true;
    ViewModel.state.phase = phase;
    ViewModel.updateDrawRect(W, H, W, H);
    ViewModel.state.smoothedLandmarks = landmarksForFrame;
    ViewModel.state.calibStatus.currentStepOk = detected;
    for (let i = 0; i < cycles; i++) {
      View.renderArenaFrame(ViewModel, videoEl, detected, null);
    }
    ok(true, `${label}: ${cycles} quadros renderizam sem congelar`);
  }

  const fullLm = baseLandmarks();
  // Calibração com wave1 velho da sessão anterior: era rota de morte.
  ViewModel.resetSessionState();
  ViewModel.startWave1Game(W, H, 0);
  renderCycles('calibração com estado anterior', 'calibrating', fullLm, true);
  renderCycles('calibração sem rastreio', 'calibrating', null, false);
  const partialLm = baseLandmarks();
  partialLm.forEach((point, idx) => { if (idx > 16) point.visibility = 0.05; });
  renderCycles('calibração com rastreio parcial', 'calibrating', partialLm, true);

  // Gameplay: o quadro que morria com ReferenceError.
  ViewModel.resetSessionState();
  ViewModel.startWave1Game(W, H, 0);
  renderCycles('gameplay corpo todo', 'playing', fullLm, true, video, 30);
  renderCycles('gameplay sem rastreio', 'playing', null, false, noVideo, 12);
  renderCycles('gameplay rastreio parcial sem PiP', 'playing', partialLm, true, noVideo, 12);

  // Mapa de fim de fase e Arena completa também renderizam em ciclos.
  ViewModel.state.wave1.phase = 'phase_clear';
  ViewModel.state.wave1.arenaMapVisible = true;
  renderCycles('mapa entre fases', 'playing', fullLm, true, video, 8);
  ViewModel.state.wave1.phase = 'complete';
  ViewModel.state.wave1.arenaStars = 3;
  renderCycles('mapa Arena completa', 'playing', fullLm, true, video, 8);

  // Cenário cacheado: segundo quadro reaproveita e continua vivo.
  ViewModel.state.wave1.phase = 'playing';
  ViewModel.state.wave1.arenaMapVisible = false;
  renderCycles('cenário cacheado', 'playing', fullLm, true, video, 20);

  // Falha opcional de desenho é registrada e não mata os quadros seguintes.
  ViewModel.state.renderErrorCount = 0;
  ellipseFailuresLeft = 3;
  renderCycles('recuperação de erro de desenho', 'playing', fullLm, true, video, 10);
  ok(ViewModel.state.renderErrorCount > 0 && ViewModel.state.lastRenderError.includes('boneco'),
    'erro de desenho vira diagnóstico discreto e o jogo continua');

  ok((viewJs.match(/if \(options\.balls !== false\) \(g\.arenaBalls/g) || []).length === 1,
    'feedback das mãos não usa mais variável inexistente');
  ok(controllerJs.includes('arenaCalibrationWatchdog') && controllerJs.includes('950'),
    'calibração da Arena tem saída automática independente do desenho');
  ok(controllerJs.includes('st.wave1 = null') && controllerJs.includes('renderLoopFrame'),
    'calibração limpa estado anterior e loop se recupera de exceção');
  ok(viewJs.includes('safeDraw') && viewJs.includes('Recuperado de erro de desenho'),
    'desenho opcional isolado com diagnóstico visível');
}

console.log(`OK — ${checks} verificações da Arena das Bolas passaram.`);
