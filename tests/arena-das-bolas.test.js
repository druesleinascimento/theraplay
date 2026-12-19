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
function viewHtmlTopClean(html, js) { return html.indexOf('hudLives') < html.indexOf('hudMap') && html.indexOf('hudMap') < html.indexOf('btnStopSession') && js.includes("promptBox.classList.add('hidden')") && js.includes('const y = h - pipH - 12'); }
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
  Model.state.adventure = { arenaStars: 0, arenaPhaseIndex: 0, arenaMapIndex: 0, arenaCycle: 1, arenaMapsCompleted: 0, arenaCompleted: false };
  Model.updateDrawRect(W, H, W, H);
  Object.assign(Model.state.therapistConfig, {
    presentation: 'universal', lightweight: false, side: 'right', position: 'seated',
    difficulty: 'normal', arenaProgression: 'constant', loadType: 'sem carga', loadValue: '', sets: 1, reps: 1,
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
function forceBlockHit(lm, now, keepGolden = false) {
  const g = Model.state.wave1;
  let ball = g.arenaBalls[0];
  if (!ball) {
    // Só acontece se a fase anterior acabou de limpar as bolas; os testes
    // chamam esta função apenas dentro de uma fase ativa.
    throw new Error('sem bola para forçar acerto');
  }
  ball.state = 'outgoing';
  ball.z = 0.05;
  if (!keepGolden) ball.golden = false;
  g.arenaStreak = 0;
  ball.targetBlock = g.arenaBlocks.find(block => block.active);
  ball.returnAimX = ball.targetBlock.x;
  ball.returnAimY = ball.targetBlock.y;
  ball.returnSpeedFactor = 1;
  ball.fromX = ball.x;
  ball.fromY = ball.y;
  return Model.updateWave1Game(lm, W, H, now);
}

// Mapa: cinco ambientes da mesma Arena, todos por meta de pontos.
ok(Model.ADVENTURE_WORLDS.length === 5, 'mapa tem 5 mundos');
ok(Model.ADVENTURE_WORLDS.every(w => w.playable) && Model.ADVENTURE_WORLDS.map(w => w.goal).join(',') === '10,15,20,25,30', 'cinco mapas jogáveis com metas 10/15/20/25/30');
ok(Model.ARENA_MAP_GOALS.join(',') === '10,15,20,25,30' && Model.ARENA_JOURNEY_GOAL === 100 && Model.ARENA_MAX_LIVES === 5, 'jornada finita soma 100 e começa com 5 vidas');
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
  ok(blocks.every(b => b.y >= H * 0.29 && b.w <= 58 && b.h <= 42), `${message}: fila distante e menor que o boneco, abaixo do HUD`);
  ok(blocks.every((b, i) => b.row === 0 && b.queueOrder === i + 1 && (i === 0 || b.x > blocks[i - 1].x)), `${message}: alvos enfileirados em ordem, sem espalhar`);
  ok(blocks.every(b => b.y < H * 0.62), `${message}: parede de blocos fica atrás do boneco, não sobre ele`);
}
assertBlocksClear('mapa 1');

// Universal é a base; TheraKids é camada infantil; arcade é adolescente/adulto.
lm = setup();
Model.startWave1Game(W, H, 0);
ok(Model.state.wave1.arenaMapIndex === 0 && Model.state.wave1.arenaBalls.length === 1, 'Arena começa no mapa 1 com uma bola');
ok(Model.state.wave1.prompt.includes('Rebata') && Model.state.wave1.prompt.includes('Mire com a posição') && Model.getArenaProgress().lives === 5, 'missão universal é curta; mapa/pontos/vidas ficam no HUD separado');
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
for (let i = 0; i < 30 && Model.state.wave1.arenaMapPoints === 0; i++) {
  now += 50;
  Model.updateWave1Game(lm, W, H, now);
}
ok(Model.state.wave1.arenaMapPoints === 1 && Model.state.score >= 1, 'bola acerta alvo, pontua e volta ao jogo');
ok(Model.state.wave1.arenaFragments.length === 0, 'régua baixa nasce sem fragmentos para proteger 60 fps');

// Bola que passa: feedback gentil, sequência zera, ponto não cai.
const scoreBeforeMiss = Model.state.score;
ball = Model.state.wave1.arenaBalls[0];
ball.state = 'incoming'; ball.z = 1.11; ball.interceptX = 720; ball.interceptY = 320;
Model.state.wave1.arenaStreak = 2;
setArm(lm, 'right', [650, 360], [620, 470]);
now += 50;
const missEvents = Model.updateWave1Game(lm, W, H, now);
ok(Model.state.score === scoreBeforeMiss && Model.state.wave1.arenaStreak === 0, 'bola que passa não retira ponto');
ok(missEvents.some(e => e.type === 'arena_missed' && e.passedPlayer) && missEvents.some(e => e.type === 'arena_life_lost' && e.arenaLives === 4), 'bola que passa consome exatamente 1 vida e gera nova chance');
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

// Progressão finita por pontuação: metas crescem, Constante não acelera,
// transição dura ~3,5s e vencer os planetas encerra sem Volta 2.
lm = setup({ side: 'right', difficulty: 'normal', arenaProgression: 'constant' });
Model.startWave1Game(W, H, 0);
now = 0;
function completeCurrentMap() {
  const g = Model.state.wave1;
  let guard = 0;
  while (g.phase === 'playing' && g.arenaMapPoints < g.arenaMapGoal && guard < 40) {
    now += 50;
    forceBlockHit(lm, now);
    guard += 1;
  }
}
function enterNextMap() {
  now = Model.state.wave1.phaseEndsAt + 1;
  Model.updateWave1Game(lm, W, H, now);
}
const constantStart = Model.getArenaProgress();
ok(constantStart.points === 0 && constantStart.goal === 10 && constantStart.progressionLabel === 'Constante', 'Constante começa em 0/10 no mapa 1');
Model.state.wave1.arenaLives = 3;
completeCurrentMap();
ok(Model.state.wave1.phase === 'phase_clear' && Model.state.wave1.arenaMapIndex === 0 && Model.state.wave1.arenaTransition.toIndex === 1, '10 pontos celebram e apontam para o mapa 2');
ok(Model.state.wave1.phaseEndsAt - now >= 3400 && Model.state.wave1.phaseEndsAt - now <= 3600, 'transição entre mapas dura aproximadamente 3,5 segundos');
ok(Model.state.wave1.arenaLives === 4 && Model.state.wave1.arenaTransition.recoveredLife, 'completar mapa recupera 1 vida');
ok(Model.state.wave1.arenaBalls.length === 0, 'durante a transição não nascem bolas');
const livesDuringTransition = Model.state.wave1.arenaLives;
Model.updateWave1Game(lm, W, H, now + 1700);
ok(Model.state.wave1.phase === 'phase_clear' && Model.state.wave1.arenaLives === livesDuringTransition && Model.state.wave1.arenaBalls.length === 0,
  'no meio da transição ninguém perde vida nem recebe bola');
ok(Model.state.score === 10, 'pontuação total soma os 10 pontos do mapa');
enterNextMap();
let progress = Model.getArenaProgress();
ok(progress.mapName === 'Tanque Azul' && progress.goal === 15 && progress.points === 0 && Model.state.wave1.arenaBlocks.length === 10, 'mapa 2 entra com meta 15, ambiente novo e fila renovada');
ok(Model.state.wave1.arenaBalls[0].state === 'waiting' && Model.state.wave1.arenaBalls[0].readyAt - now >= 600,
  'novo mapa tem respiro claro antes da primeira bola');
assertBlocksClear('mapa 2');
ok(progress.speedMultiplier === constantStart.speedMultiplier && progress.maxBalls === constantStart.maxBalls && progress.spawnMs === constantStart.spawnMs,
  'Constante mantém velocidade, bolas e ritmo entre mapas');
for (let map = 2; map <= 4; map++) {
  completeCurrentMap();
  enterNextMap();
  progress = Model.getArenaProgress();
  ok(progress.mapNumber === map + 1 && progress.goal === [10, 15, 20, 25, 30][map] && progress.speedMultiplier === constantStart.speedMultiplier,
    `Constante segue igual e meta cresce ao entrar no mapa ${map + 1}`);
}
ok(progress.mapNumber === 5 && progress.mapName === 'Estação Orbital' && progress.goal === 30,
  'chegar aos planetas exige atravessar os quatro mapas anteriores');
completeCurrentMap();
progress = Model.getArenaProgress();
ok(Model.state.wave1.phase === 'complete' && progress.outcome === 'victory' && progress.mapNumber === 5,
  'vencer os planetas encerra a jornada, sem volta infinita');
ok(Model.state.score === 100 && progress.totalScore === 100 && Model.state.wave1.arenaBalls.length === 0,
  'vitória fecha a jornada em 100 pontos e para de lançar bolas');
ok(Model.state.wave1.arenaStars >= 1 && Model.state.wave1.arenaStars <= 3, 'vitória entrega estrelas conforme vidas restantes');
now += 5000;
Model.updateWave1Game(lm, W, H, now);
ok(Model.state.wave1.phase === 'complete' && Model.state.wave1.arenaMapIndex === 4 && storageWrites === 0,
  'depois da vitória não volta ao mapa 1 e progresso fica só na memória');

// Sobra de bônus não se perde: 9 pontos + alvo com bônus fecha o mapa e
// o ponto excedente já entra no próximo.
lm = setup({ side: 'right', difficulty: 'normal', arenaProgression: 'constant' });
Model.startWave1Game(W, H, 0);
now = 0;
for (let i = 0; i < 9; i++) { now += 50; forceBlockHit(lm, now); }
ball = Model.state.wave1.arenaBalls[0];
ball.golden = true;
Model.state.wave1.arenaStreak = 2;
now += 50;
ball.state = 'outgoing'; ball.z = 0.05;
ball.targetBlock = Model.state.wave1.arenaBlocks.find(block => block.active);
ball.returnAimX = ball.targetBlock.x; ball.returnAimY = ball.targetBlock.y;
Model.updateWave1Game(lm, W, H, now);
ok(Model.state.wave1.phase === 'phase_clear' && Model.state.wave1.arenaPendingCarryPoints > 0, 'bônus que passa da meta vira sobra para o próximo mapa');
enterNextMap();
ok(Model.getArenaProgress().points === Model.state.wave1.arenaMapPoints && Model.getArenaProgress().points > 0, 'sobra de pontos entra no mapa seguinte');

// Parede se renova se os blocos acabarem antes da meta.
lm = setup({ side: 'right', difficulty: 'normal' });
Model.startWave1Game(W, H, 0);
Model.state.wave1.arenaBlocks.forEach((block, idx) => { block.active = idx === 0; });
forceBlockHit(lm, 50);
ok(Model.state.wave1.arenaBlocks.filter(block => block.active).length === 10 && Model.state.wave1.arenaWallRenewals >= 1,
  'parede de blocos se renova para alcançar a meta');

// Crescente: sobe suave e previsível a cada mapa, com teto seguro.
lm = setup({ side: 'right', difficulty: 'normal', arenaProgression: 'crescente' });
Model.startWave1Game(W, H, 0);
now = 0;
const crescenteStart = Model.getArenaProgress();
ok(crescenteStart.progressionLabel === 'Crescente' && crescenteStart.crescenteLevel === 0, 'Crescente começa no nível base');
completeCurrentMap(); enterNextMap();
progress = Model.getArenaProgress();
ok(progress.crescenteLevel === 1 && Math.abs(progress.speedMultiplier - 1.05) < 0.001 && progress.spawnMs < crescenteStart.spawnMs,
  'Crescente acelera 5% e reduz respiro no mapa 2');
completeCurrentMap(); enterNextMap();
progress = Model.getArenaProgress();
ok(progress.crescenteLevel === 2 && Math.abs(progress.speedMultiplier - 1.10) < 0.001 && progress.maxBalls === crescenteStart.maxBalls + 1,
  'Crescente adiciona uma bola a cada dois mapas');
Model.state.wave1.arenaMapsCompleted = 20;
progress = Model.getArenaProgress();
ok(progress.speedMultiplier <= 1.35 && progress.maxBalls <= 4, 'Crescente respeita teto seguro de velocidade e bolas');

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
ok(handFb.speed > 300 && handFb.trail.length === 0, 'feedback registra velocidade; rastro nasce desligado na régua baixa');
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
ok(Model.state.wave1.arenaHandFeedback.right.trail.length === 0, 'modo leve corta rastro da mão e mantém só o anel discreto');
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
ok(secondBallAt('normal', 1100) === 2, 'normal: segunda bola entra escalonada no mapa 1');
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
while (Model.state.wave1.arenaMapPoints === 0 && returnMs < 3000) {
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

// Transição longa o bastante para ler o mapa e celebrar a conquista.
lm = setup({ side: 'right', difficulty: 'normal' });
Model.startWave1Game(W, H, 0);
now = 0;
completeCurrentMap();
ok(Model.state.wave1.phaseEndsAt - now >= 3400 && Model.state.wave1.phaseEndsAt - now <= 3600,
  'transição entre mapas dura aproximadamente 3,5 segundos');

// Bola dourada ocasional dá bônus sem mudar a regra da mão.
lm = setup({ side: 'right', difficulty: 'normal' });
Model.startWave1Game(W, H, 0);
ball = Model.state.wave1.arenaBalls[0];
ball.golden = true;
const scoreBeforeGolden = Model.state.score;
forceBlockHit(lm, 50, true);
ok(Model.state.score >= scoreBeforeGolden + 2 && Model.state.wave1.arenaMapPoints >= 2, 'bola dourada vale ponto do alvo + bônus');
ok(Model.state.floatingTexts.some(item => item.text === '+1 ★'), 'bônus da bola dourada aparece de forma sutil');


// Mapa, cenário, boneco e fluxo sem travas.
ok(Model.ADVENTURE_MAP.worlds.length === 5, 'mapa tem trilha de 5 mundos');
ok(Model.ADVENTURE_WORLDS.map(w => w.environment).join(',') === 'arena,tank,river,trail,orbital', 'mapas mudam ambiente na sequência combinada');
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
ok(indexHtml.includes('Arena por pontuação') && indexHtml.includes('10 • 15 • 20 • 25 • 30') && indexHtml.includes('5 vidas') && indexHtml.includes('cfgArenaProgression'), 'setup mostra jornada finita, vidas e Constante/Crescente');
ok(viewJs.includes('Mapa da aventura') && viewJs.includes('adventure-world') && viewJs.includes('meta de ${world.goal} pontos'), 'setup mostra mapa de verdade com meta de cada mundo');
ok(viewJs.includes('drawArenaMapOverlay') && viewJs.includes('arenaTransition') && viewJs.includes('CONQUISTA DESBLOQUEADA'), 'transição longa mostra caminho, próximo mapa e conquista dos planetas');
ok(viewJs.includes('Corredor fechado com profundidade') && viewJs.includes('Parede final onde mora a parede de blocos'), 'cenário é corredor com parede de blocos no fundo');
ok(viewJs.includes('drawArenaAvatar') && viewJs.includes('Silhueta humana de costas') && viewJs.includes('drawArenaCameraPip'), 'jogador vira silhueta humana de costas e PiP fica opcional');
ok(viewJs.includes('options.blocks !== false') && viewJs.includes('drawArenaGame(st, w, h, { balls: false'), 'blocos ficam atrás do boneco e bolas passam na frente');
ok(!modelJs.includes('arena_paused_out_of_frame') && !modelJs.includes('arena_paused_no_hands'), 'modelo não pausa mais a Arena por enquadramento ou mãos');
ok(controllerJs.includes('elapsed >= 700') && controllerJs.includes('jogo não') && !controllerJs.includes('arena_paused_out_of_frame'), 'entrada da Arena é orientação rápida, sem barreira');
ok(viewJs.includes('arenaScenarioCache') && viewJs.includes('Fluidez primeiro') && viewJs.includes('arenaEnvironment(st)'), 'cenário cacheado por ambiente/tamanho/qualidade');
ok(controllerJs.includes("st.focusMode !== 'arena_balls'") && controllerJs.includes('Arena NÃO roda por tempo'), 'timer não encerra a Arena; segue nos outros jogos');
ok(indexHtml.includes('hudLives') && indexHtml.includes('hudMap') && viewHtmlTopClean(indexHtml, viewJs), 'HUD separa vidas, pontos/meta e mapa no topo');
ok(indexHtml.includes('Constante — só muda o ambiente') && indexHtml.includes('Crescente — acelera a cada mapa'), 'painel usa os nomes Constante e Crescente');
ok(viewJs.includes('arenaPipCache') && viewJs.includes('pipIntervalMs') && indexHtml.includes('cfgShowCameraPip') && !indexHtml.includes('id="cfgShowCameraPip" type="checkbox" class="w-4 h-4 accent-emerald-400" checked'), 'PiP fora da gameplay por padrão, com opção desligada do terapeuta');
ok(controllerJs.includes('recordFrameTime'), 'qualidade adaptativa mede tempo de quadro');
ok(viewJs.includes('const y = Math.max(84, h - 112)'), 'aviso de enquadramento fica embaixo, longe do topo');

// Otimização máxima: desenho, corpo e bolas têm ritmos separados.
// Personagem interpola entre leituras com previsão curta e limitada.
lm = setup({ side: 'right', difficulty: 'normal' });
const poseA = baseLandmarks();
const poseB = baseLandmarks();
poseB[16].x += 0.08;
poseB[16].y -= 0.04;
Model.updateSmoothedLandmarks(poseA, 1000);
Model.updateSmoothedLandmarks(poseB, 1040);
const interpolated = Model.getInterpolatedLandmarks(1060);
ok(Model.state.poseFps >= 20 && Model.state.poseFps <= 30, 'HUD separa leituras do corpo por segundo do FPS de desenho');
ok(interpolated[16].x > Model.state.smoothedLandmarks[16].x && interpolated[16].x - Model.state.smoothedLandmarks[16].x <= 0.046,
  'personagem/mãos interpolam entre leituras sem fugir');
const staleInterpolated = Model.getInterpolatedLandmarks(1400);
ok(Math.abs(staleInterpolated[16].x - interpolated[16].x) < 0.02, 'previsão para quando a leitura do corpo fica velha');
ok(indexHtml.includes('hudPoseFps') && indexHtml.includes('hudGeneratedFps') && viewJs.includes('D${budget.rung}/${budget.ceiling} ${budget.direction}'),
  'HUD discreto separa desenho, corpo real, gerados, degrau e direção');
ok(controllerJs.includes('framePacingDecision(now, lastRenderFrameAt)') &&
  controllerJs.includes('recordPresentedFrame(now, st.lastAiUpdateTime || 0)') &&
  controllerJs.includes('const landmarks = st.smoothedLandmarks;') &&
  viewJs.includes('getInterpolatedLandmarks(performance.now())'),
  'apresentação mira 60, contato usa leitura real e geração completa só o desenho');
ok(controllerJs.includes('aiInputCanvas.width !== targetWidth'), 'canvas de leitura não é realocado a cada quadro');

// Bolas contínuas: quadro irregular anda pela distância do tempo real,
// sem salto nem câmera lenta, e sem duplicar vida/evento.
function ballDistanceAfter(frames) {
  const localLm = setup({ side: 'right', difficulty: 'normal' });
  Model.startWave1Game(W, H, 0);
  const localBall = Model.state.wave1.arenaBalls[0];
  localBall.state = 'incoming';
  localBall.z = 0.10;
  localBall.requiredSide = 'left';
  let t = 0;
  frames.forEach(dt => { t += dt; Model.updateWave1Game(localLm, W, H, t); });
  return { z: localBall.z, lives: Model.state.wave1.arenaLives, state: localBall.state };
}
const regularBalls = ballDistanceAfter([16.7, 16.7, 16.7, 16.7, 16.7, 16.7]);
const irregularBalls = ballDistanceAfter([5, 45, 8, 32, 10.2]);
ok(Math.abs(regularBalls.z - irregularBalls.z) < 0.012, 'bolas andam contínuas sob quadros irregulares');
ok(regularBalls.lives === 5 && irregularBalls.lives === 5, 'passos estáveis não duplicam perda de vida');

// Visual: proximidade por cor/alpha e volta transparente.
const farVisual = Model.arenaBallVisual({ state: 'incoming', z: 0.05 });
const nearVisual = Model.arenaBallVisual({ state: 'incoming', z: 1.0 });
const outgoingVisual = Model.arenaBallVisual({ state: 'outgoing', z: 0.5 });
ok(farVisual.alpha < nearVisual.alpha && farVisual.shade < nearVisual.shade, 'bola longe clara/apagada e perto escura/saturada');
ok(outgoingVisual.alpha >= 0.50 && outgoingVisual.alpha <= 0.68 && outgoingVisual.outgoing, 'bola rebatida fica levemente transparente até o alvo');
ok(avatar.silhouette === 'human' && avatar.opacity < 1 && avatar.handOpacity === 1, 'personagem humano levemente transparente com mãos legíveis');
ok(viewJs.includes('arenaBallSprite') && viewJs.includes('arenaBlockSprite') && viewJs.includes('arenaSpriteCache'), 'bolas e alvos usam peças pré-desenhadas reaproveitadas');
ok(!viewJs.includes('drawArenaCapsule(a, b, width, color, highlight)'), 'personagem não usa mais cápsula com sombra/highlight caro por quadro');

// Perfil por aparelho: celular/tablet nascem leves; notebook forte não
// fica preso no leve. Arena usa modelo lite no perfil leve, Onda 1 não.
const phoneProfile = Model.detectDeviceProfile({
  width: 780, height: 360, maxTouchPoints: 5, pointerCoarse: true,
  hardwareConcurrency: 8, deviceMemory: 4, qualityMode: 'hd'
});
ok(phoneProfile.key === 'phone' && phoneProfile.initialQualityLevel === 3 &&
  phoneProfile.frameBudgetCeiling === 2 &&
  phoneProfile.cameraWidth === 640 && phoneProfile.cameraHeight === 360 &&
  phoneProfile.cameraFrameRate === 30,
  'A55/celular nasce no degrau 0/Q3, câmera 640x360 a 30, teto de degrau 2');
ok(phoneProfile.modelComplexityArena === 0 && phoneProfile.modelComplexityUpper === 1 &&
  phoneProfile.smoothLandmarksArena === false && phoneProfile.smoothLandmarksUpper === true,
  'Arena celular usa modelo lite sem suavização dupla; MMSS mantém completo');
const tabletProfile = Model.detectDeviceProfile({
  width: 1280, height: 800, maxTouchPoints: 10, pointerCoarse: true,
  hardwareConcurrency: 8, deviceMemory: 4, qualityMode: 'hd'
});
ok(tabletProfile.key === 'tablet' && tabletProfile.initialQualityLevel === 3 &&
  tabletProfile.frameBudgetCeiling === 3,
  'tablet também nasce no degrau 0/Q3, com teto de degrau 3');
const notebookProfile = Model.detectDeviceProfile({
  width: 1280, height: 800, maxTouchPoints: 0, pointerCoarse: false,
  hardwareConcurrency: 8, deviceMemory: 8, qualityMode: 'hd'
});
ok(notebookProfile.key === 'notebook' && notebookProfile.initialQualityLevel === 3 &&
  notebookProfile.frameBudgetCeiling === 4 &&
  notebookProfile.cameraWidth === 640 && notebookProfile.modelComplexityArena === 0,
  'notebook também nasce baixo e só sobe rápido se provar folga, teto de degrau 4');
ok(Model.detectDeviceProfile({
  width: 1280, height: 800, maxTouchPoints: 0, hardwareConcurrency: 2, deviceMemory: 8
}).frameBudgetCeiling === 2, 'notebook fraco tem teto de degrau menor');
ok(Model.detectDeviceProfile({
  width: 1280, height: 800, maxTouchPoints: 0, hardwareConcurrency: 8,
  deviceMemory: 8, manualLightweight: true
}).modelComplexityArena === 0, 'modo leve manual força Arena lite mesmo no notebook');
Model.applyDeviceProfile(phoneProfile);
lm = setup({ side: 'right', difficulty: 'normal' });
ok(Model.state.frameBudget.rung === 0 && Model.state.adaptiveQuality.level === 3 &&
  Model.state.adaptiveQuality.effectsScale === 0 &&
  Model.state.adaptiveQuality.canvasMaxWidth === Math.round(640 * 0.62),
  'celular nasce no degrau mínimo seguro, resolução interna baixa e sem efeitos');
ok(Model.aiInputWidthFor(phoneProfile, 20, 3) === 192 &&
  Model.aiInputWidthFor(phoneProfile, 70, 3) === 192,
  'entrada IA celular nasce em 192 no degrau 0');
ok(Model.aiTargetFps(phoneProfile, 20, 3) === 18 &&
  Model.aiTargetFps(phoneProfile, 70, 3) === 18 &&
  Model.nextAiDelayMs(phoneProfile, 10, 20, 3) >= 12 &&
  Model.nextAiDelayMs(phoneProfile, 60, 70, 3) >= 12,
  'leitura real do corpo nasce leve e sempre deixa respiro para desenho');
ok(Model.recordingSettingsFor(phoneProfile).fps === 20 &&
  Model.recordingSettingsFor(phoneProfile).bitrate === 1000000,
  'gravação celular nasce leve no degrau 0, sem desligar');
Model.applyDeviceProfile(tabletProfile);
lm = setup({ side: 'right', difficulty: 'normal' });
ok(Model.state.frameBudget.rung === 0 && Model.state.adaptiveQuality.level === 3 &&
  Model.state.adaptiveQuality.canvasMaxWidth === Math.round(768 * 0.62),
  'tablet também nasce na régua baixa');
Model.recordFrameTime(55, 50000, 30);
ok(Model.state.frameBudget.rung === 0 && Model.state.frameBudget.direction === 'protegendo 60',
  'quadro muito ruim no tablet protege 60 sem subir');
Model.applyDeviceProfile(notebookProfile);
lm = setup({ side: 'right', difficulty: 'normal' });
Model.state.phase = 'playing';
[16, 17, 18, 33, 50, 17, 16, 18].forEach((ms, idx) => Model.recordFrameTime(ms, 60000 + idx * 50));
Model.updateSmoothedLandmarks(baseLandmarks(), 61000);
Model.updateSmoothedLandmarks(baseLandmarks(), 61040);
Model.updateSmoothedLandmarks(baseLandmarks(), 61100);
const perfSnapshot = Model.getPerfSnapshot();
ok(perfSnapshot.drawMin < perfSnapshot.drawAvg && perfSnapshot.poseMin <= perfSnapshot.poseAvg &&
  perfSnapshot.profileKey === 'notebook',
  'indicador registra média e mínimo recente de desenho e corpo');
ok(controllerJs.includes('modelComplexityArena') && controllerJs.includes('smoothLandmarksArena') &&
  controllerJs.includes('frameRate: { ideal: profile.cameraFrameRate || 30, max: profile.cameraFrameRate || 30 }') &&
  controllerJs.includes('nextAiDelayMs(profile, sendMs, aiSendEmaMs, qualityLevel)') &&
  controllerJs.includes('lastAiVideoTime'),
  'controller aplica câmera/modelo/orçamento por perfil sem fila de quadro velho');
ok(controllerJs.includes('Model.recordingSettingsFor(profile)') &&
  controllerJs.includes('View.getCanvasStream(recording.fps)') &&
  controllerJs.includes('videoBitsPerSecond: bitrate'),
  'gravação usa fps/bitrate do degrau atual sem desligar por padrão');
ok(viewJs.includes('currentArenaDirtyRects') && viewJs.includes('backgroundPixelsRestored') &&
  viewJs.includes('continua único, então a gravação'),
  'fundo estático restaura só pedaços e gravação segue composta');

// Qualidade adaptativa: carga simulada reduz efeitos/PiP/resolução sem
// mudar regra, velocidade ou boneco.
lm = setup({ side: 'right', difficulty: 'normal' });
Model.startWave1Game(W, H, 0);
let qualityNow = 10000;
for (let i = 0; i < 90; i++) {
  qualityNow += 50;
  Model.recordFrameTime(42, qualityNow);
}
ok(Model.state.frameBudget.rung === 0 && Model.state.adaptiveQuality.level === 3, 'quadros lentos mantêm a régua baixa protegendo 60');
ok(Model.state.adaptiveQuality.effectsScale <= 0.25 && Model.state.adaptiveQuality.pipIntervalMs >= 250,
  'sob carga, efeitos e PiP são reduzidos primeiro');
ok(Model.state.adaptiveQuality.canvasMaxWidth <= 1024, 'sob carga, teto de resolução do canvas cai para a próxima calibração');
const progressUnderLoad = Model.getArenaProgress();
ok(progressUnderLoad.speedMultiplier === 1 && progressUnderLoad.maxBalls === 2,
  'qualidade adaptativa não muda velocidade nem número de bolas no Constante');
for (let i = 0; i < 100; i++) {
  qualityNow += 50;
  Model.recordFrameTime(48, qualityNow);
}
ok(Model.state.frameBudget.rung === 0 && Model.state.adaptiveQuality.level === 3 && Model.state.adaptiveQuality.effectsScale === 0,
  'carga persistente fica no degrau mínimo seguro');
forceBlockHit(lm, qualityNow + 50);
ok(Model.state.wave1.arenaFragments.length === 0, 'qualidade mínima automática corta fragmentos sem cortar o ponto');
ok(Model.state.wave1.arenaMapPoints === 1, 'ponto continua contando sob qualidade adaptativa');


// Meta de 60 fps: geração leve completa posições entre leituras reais.
// Desenho apresentado, corpo real e gerados são contados separados.
ok(Model.PRESENTATION_TARGET_FPS === 60 && Model.framePacingDecision(1008.3, 1000).present === false &&
  Model.framePacingDecision(1016.7, 1000).present === true,
  'relógio de apresentação segura rajada acima de 60 em tela rápida');
ok(Model.framePacingDecision(1100, 1000).present === true && Model.framePacingDecision(1100, 1000).missedSlots === 5,
  'engasgo apresenta uma vez e realinha, sem compensar com rajada');
function generatedCountsForPoseFps(poseFps) {
  Model.applyDeviceProfile(phoneProfile);
  setup({ side: 'right', difficulty: 'normal' });
  const poseInterval = 1000 / poseFps;
  for (let i = 0; i <= 60; i++) {
    const t = i * (1000 / 60);
    const poseAt = Math.floor(t / poseInterval) * poseInterval;
    Model.recordPresentedFrame(t, poseAt);
  }
  return Model.getFrameGenerationSnapshot(1000.001);
}
const gen20 = generatedCountsForPoseFps(20);
const gen24 = generatedCountsForPoseFps(24);
const gen30 = generatedCountsForPoseFps(30);
ok(gen20.presentedFps === 60 && gen20.generatedFps === 40,
  'corpo real a 20/s apresenta 60/s com 40 quadros gerados/completados');
ok(gen24.presentedFps === 60 && gen24.generatedFps === 36,
  'corpo real a 24/s apresenta 60/s com 36 quadros gerados/completados');
ok(gen30.presentedFps === 60 && gen30.generatedFps === 30,
  'corpo real a 30/s apresenta 60/s com 30 quadros gerados/completados');
ok(gen30.budgetRung === 0 && gen30.budgetCeiling === 2,
  'indicador de geração também mostra degrau e teto do aparelho');
function monotonicGeneratedPose(poseFps) {
  Model.applyDeviceProfile(phoneProfile);
  setup({ side: 'right', difficulty: 'normal' });
  const poseInterval = 1000 / poseFps;
  const xs = [];
  let reading = 0;
  for (let i = 0; i <= 60; i++) {
    const t = i * (1000 / 60);
    while (reading * poseInterval <= t + 0.001) {
      const pose = baseLandmarks();
      pose[16].x = 0.40 + reading * 0.012;
      Model.updateSmoothedLandmarks(pose, reading * poseInterval);
      reading += 1;
    }
    xs.push(Model.getInterpolatedLandmarks(t)[16].x);
  }
  let monotonic = true;
  let maxStep = 0;
  for (let i = 1; i < xs.length; i++) {
    if (xs[i] + 0.000001 < xs[i - 1]) monotonic = false;
    maxStep = Math.max(maxStep, Math.abs(xs[i] - xs[i - 1]));
  }
  return { monotonic, maxStep };
}
[20, 24, 30].forEach(poseFps => {
  const result = monotonicGeneratedPose(poseFps);
  ok(result.monotonic && result.maxStep < 0.02,
    `leituras a ${poseFps}/s geram apresentação intermediária monotônica sem teleporte`);
});
const hitch50 = ballDistanceAfter([50, 50]);
const hitch100 = ballDistanceAfter([100]);
ok(Math.abs(regularBalls.z - hitch50.z) < 0.012 && Math.abs(regularBalls.z - hitch100.z) < 0.012 &&
  hitch50.lives === 5 && hitch100.lives === 5,
  'engasgos de 50/100 ms não acumulam fila, não aceleram a bola nem duplicam vida');

// Régua toda para baixo e subida aos poucos: janela estável com folga
// real de trabalho, um degrau por vez, espera entre subidas e teto.
function feedFrames(start, end, frameMs = 1000 / 60, workMs = 6) {
  for (let t = start; t <= end; t += 1000 / 60) Model.recordFrameTime(frameMs, t, workMs);
}
Model.applyDeviceProfile(phoneProfile);
lm = setup({ side: 'right', difficulty: 'normal' });
ok(Model.state.frameBudget.rung === 0 && Model.frameBudgetSettings().canvasScale === 0.62 &&
  Model.frameBudgetSettings().effectsScale === 0 && Model.frameBudgetSettings().aiInputWidth === 192,
  'celular nasce no degrau mais leve seguro');
feedFrames(0, 3983);
ok(Model.state.frameBudget.rung === 0, 'celular não sobe antes da janela estável completa');
feedFrames(4000, 4017);
ok(Model.state.frameBudget.rung === 1 && Model.state.frameBudget.direction === 'provando degrau' &&
  Model.state.frameBudget.trialRung === 1 && Model.state.frameBudget.trialFromRung === 0,
  'celular sobe só um degrau com folga e entra em prova do degrau');
feedFrames(4033, 7017);
ok(Model.state.frameBudget.rung === 1 && Model.state.frameBudget.trialRung === null &&
  Model.state.frameBudget.safeRung === 1,
  'degrau que aguenta a prova vira degrau seguro');
feedFrames(7033, 8983);
ok(Model.state.frameBudget.rung === 1, 'espera entre subidas impede oscilação rápida');
feedFrames(9000, 9017);
ok(Model.state.frameBudget.rung === 2, 'celular sobe o segundo degrau após nova janela e espera');
feedFrames(9033, 20000);
ok(Model.state.frameBudget.rung === 2 && Model.state.frameBudget.ceiling === 2,
  'celular respeita o teto seguro do aparelho');
const scansAtCeiling = Model.state.frameBudget.scanCount;
feedFrames(20017, 25000);
ok(Model.state.frameBudget.scanCount > scansAtCeiling && Model.state.frameBudget.direction === 'estável',
  'varredura continua durante toda a partida mesmo já estável no teto');
ok(Model.aiInputWidthFor(phoneProfile, 20, 1) === 256 && Model.aiTargetFps(phoneProfile, 20, 1) === 22 &&
  Model.recordingSettingsFor(phoneProfile).fps === 24,
  'degrau alto do celular libera entrada, leitura e gravação aos poucos');

Model.applyDeviceProfile(tabletProfile);
lm = setup({ side: 'right', difficulty: 'normal' });
feedFrames(0, 13500);
ok(Model.state.frameBudget.rung === 3 && Model.state.frameBudget.ceiling === 3,
  'tablet sobe gradualmente até o teto 3');
Model.applyDeviceProfile(notebookProfile);
lm = setup({ side: 'right', difficulty: 'normal' });
ok(Model.state.frameBudget.rung === 0, 'notebook também nasce na régua baixa');
feedFrames(0, 8000);
ok(Model.state.frameBudget.rung === 4 && Model.state.frameBudget.ceiling === 4,
  'notebook com folga sobe rápido, um degrau por vez, até o teto 4');
ok(Model.frameBudgetSettings().canvasScale === 1 && Model.frameBudgetSettings().effectsScale === 0.35 &&
  Model.recordingSettingsFor(notebookProfile).fps === 30,
  'degrau completo só aparece depois de provar folga');

// Histerese: faixa do meio não sobe nem desce; estouro desce rápido e
// fica protegendo 60 antes de tentar subir de novo.
Model.applyDeviceProfile(notebookProfile);
lm = setup({ side: 'right', difficulty: 'normal' });
feedFrames(0, 10000, 18.5, 12);
ok(Model.state.frameBudget.rung === 0 && Model.state.frameBudget.direction === 'medindo',
  'histerese: sem folga real não sobe, sem estouro não desce');
feedFrames(10017, 14000, 1000 / 60, 6);
ok(Model.state.frameBudget.rung >= 1, 'com folga real sustentada, volta a subir');
const rungBeforeHitch = Model.state.frameBudget.rung;
Model.recordFrameTime(55, 14100, 30);
ok(Model.state.frameBudget.rung < rungBeforeHitch && Model.state.frameBudget.direction === 'protegendo 60' &&
  Model.state.frameBudget.learnedCeiling === null,
  'estouro depois da prova aprovada desce protegendo 60 sem virar teto aprendido');
const protectedRung = Model.state.frameBudget.rung;
feedFrames(14117, 20000, 1000 / 60, 6);
ok(Model.state.frameBudget.rung === protectedRung && Model.state.frameBudget.learnedCeiling === null,
  'depois do pico, fica um tempo protegendo 60 antes de tentar subir');
ok(controllerJs.includes('Model.state.phase === \'calibrating\'') &&
  controllerJs.includes('Degrau que exige resize vale na próxima calibração/sessão'),
  'resize de degrau não muda canvas no meio da partida/gravação');

// Varredura contínua com aprendizado: subir, provar, reprovar, voltar ao
// seguro e não repetir o degrau reprovado a cada poucos segundos.
Model.applyDeviceProfile(phoneProfile);
lm = setup({ side: 'right', difficulty: 'normal' });
feedFrames(0, 4517, 1000 / 60, 8);
ok(Model.state.frameBudget.rung === 1 && Model.state.frameBudget.direction === 'provando degrau',
  'varredura sobe um pouquinho no visual quando acha folga');
Model.recordFrameTime(55, 4600, 30);
ok(Model.state.frameBudget.rung === 0 && Model.state.frameBudget.ceiling === 0 &&
  Model.state.frameBudget.deviceCeiling === 2 && Model.state.frameBudget.learnedCeiling === 0 &&
  Model.state.frameBudget.direction === 'teto aprendido' && Model.state.frameBudget.failedRungs[1] === 1 &&
  Model.state.frameBudget.retryNotBefore >= 34600,
  'queda pós-subida volta ao degrau seguro anterior e marca teto aprendido');
const scansAfterLearned = Model.state.frameBudget.scanCount;
feedFrames(4617, 20000, 1000 / 60, 8);
ok(Model.state.frameBudget.rung === 0 && Model.state.frameBudget.direction === 'teto aprendido' &&
  Model.state.frameBudget.scanCount > scansAfterLearned,
  'varredura continua, mas não repete degrau reprovado em loop');
feedFrames(20017, 34583, 1000 / 60, 8);
ok(Model.state.frameBudget.rung === 0, 'espera longa do teto aprendido ainda segura a nova tentativa');
feedFrames(34600, 35050, 1000 / 60, 8);
ok(Model.state.frameBudget.rung === 1 && Model.state.frameBudget.learnedCeiling === null &&
  Model.state.frameBudget.direction === 'provando degrau',
  'depois da espera longa, varredura pode provar o degrau de novo');

// Folga excepcional sustentada reabre antes da espera longa, mas só
// depois de provar folga de verdade por uma janela longa.
Model.applyDeviceProfile(phoneProfile);
lm = setup({ side: 'right', difficulty: 'normal' });
feedFrames(0, 4517, 1000 / 60, 8);
Model.recordFrameTime(55, 4600, 30);
feedFrames(4617, 15500, 1000 / 60, 6);
ok(Model.state.frameBudget.rung === 0 && Model.state.frameBudget.learnedCeiling === 0,
  'folga excepcional curta ainda não reabre o degrau reprovado');
feedFrames(15517, 18017, 1000 / 60, 6);
ok(Model.state.frameBudget.rung === 1 && Model.state.frameBudget.learnedCeiling === null,
  'folga excepcional sustentada permite nova prova antes da espera longa');

// Pico isolado fora da prova protege 60, mas não vira teto aprendido.
Model.applyDeviceProfile(phoneProfile);
lm = setup({ side: 'right', difficulty: 'normal' });
feedFrames(0, 13500, 1000 / 60, 8);
ok(Model.state.frameBudget.rung === 2 && Model.state.frameBudget.trialRung === null,
  'pico isolado será testado depois da prova aprovada');
Model.recordFrameTime(55, 13600, 30);
ok(Model.state.frameBudget.rung < 2 && Model.state.frameBudget.direction === 'protegendo 60' &&
  Model.state.frameBudget.learnedCeiling === null && Model.state.frameBudget.isolatedDropCount === 1,
  'pico isolado desce protegendo 60 sem condenar o degrau');
feedFrames(13617, 22500, 1000 / 60, 8);
ok(Model.state.frameBudget.rung >= 1 && Model.state.frameBudget.learnedCeiling === null,
  'depois do pico isolado, varredura pode subir de novo');

// Mudança relevante e nova sessão liberam nova varredura/prova.
Model.applyDeviceProfile(phoneProfile);
lm = setup({ side: 'right', difficulty: 'normal' });
feedFrames(0, 4517, 1000 / 60, 8);
Model.recordFrameTime(55, 4600, 30);
Model.noteFrameBudgetContextChange('contexto mudou no teste', 5000);
ok(Model.state.frameBudget.learnedCeiling === null && Model.state.frameBudget.direction === 'medindo',
  'mudança relevante limpa o teto aprendido da sessão');
feedFrames(5017, 16017, 1000 / 60, 8);
ok(Model.state.frameBudget.rung === 1, 'após mudança relevante, varredura prova o degrau de novo');
Model.applyDeviceProfile(phoneProfile);
lm = setup({ side: 'right', difficulty: 'normal' });
ok(Model.state.frameBudget.rung === 0 && Model.state.frameBudget.learnedCeiling === null &&
  Model.state.frameBudget.scanCount === 0,
  'nova sessão nasce na régua baixa e pode varrer de novo');
feedFrames(0, 4517, 1000 / 60, 8);
ok(Model.state.frameBudget.rung === 1, 'nova sessão sobe de novo quando a varredura acha folga');
ok(modelJs.includes('provando degrau') && modelJs.includes('teto aprendido') &&
  viewJs.includes('Varredura contínua de desempenho') && viewJs.includes('teto aprendido'),
  'indicador discreto mostra varredura, prova e teto aprendido sem poluir o topo');



// Vidas, derrota acolhedora e tentar de novo sem recalibrar.
lm = setup({ side: 'right', difficulty: 'normal' });
Model.startWave1Game(W, H, 0);
Model.state.score = 37;
Model.state.wave1.arenaMapPoints = 4;
Model.state.wave1.arenaBestStreak = 6;
Model.state.wave1.arenaLives = 1;
ball = Model.state.wave1.arenaBalls[0];
ball.state = 'incoming'; ball.z = 1.11; ball.missed = false; ball.lifeConsumed = false;
const defeatEvents = Model.updateWave1Game(lm, W, H, 1000);
ok(Model.state.wave1.phase === 'defeated' && Model.state.wave1.arenaOutcome === 'defeat' && Model.state.wave1.arenaLives === 0,
  'zero vidas gera derrota');
ok(defeatEvents.some(e => e.type === 'arena_defeat' && e.mapReached === 1 && e.bestStreak === 6),
  'derrota informa mapa alcançado, pontos e melhor sequência');
ok(Model.state.wave1.arenaBalls.length === 0, 'derrota para de lançar bolas');
Model.updateWave1Game(lm, W, H, 5000);
ok(Model.state.wave1.phase === 'defeated' && Model.state.wave1.arenaBalls.length === 0,
  'depois da derrota nenhuma bola nova nasce sozinha');
const defeatReport = Model.buildAndSaveReport();
ok(defeatReport.arenaOutcome === 'defeat' && defeatReport.arenaLives === 0 && defeatReport.arenaMapReached === 1,
  'tela final/relatório refletem a derrota sem religar relatórios');
Model.restartArenaJourney(W, H, 6000);
ok(Model.state.score === 0 && Model.state.wave1.arenaMapIndex === 0 && Model.state.wave1.arenaLives === 5 && !Model.state.wave1.arenaOutcome,
  'tentar de novo reinicia mapa 1, pontuação e vidas cheias');
ok(Model.state.wave1.phase === 'playing' && Model.state.wave1.arenaBalls.length === 1,
  'tentar de novo volta a jogar sem recalibrar');

// Mão errada que deixa passar perde vida; rebote não perde.
lm = setup({ side: 'right', difficulty: 'normal' });
Model.startWave1Game(W, H, 0);
ball = Model.state.wave1.arenaBalls[0];
ball.state = 'incoming'; ball.z = 0.9; ball.x = 700; ball.y = 300; ball.interceptX = 700; ball.interceptY = 300; ball.r = 44;
putHandOnBall(lm, 'left', ball);
setArm(lm, 'right', [650, 360], [620, 470]);
Model.updateWave1Game(lm, W, H, 50);
ok(ball.state === 'incoming' && Model.state.wave1.arenaLives === 5, 'mão errada sozinha ainda não consome vida');
ball.z = 1.11;
Model.updateWave1Game(lm, W, H, 100);
ok(Model.state.wave1.arenaLives === 4, 'mão errada sem rebote e bola passando consome 1 vida');
ball.state = 'incoming'; ball.z = 0.9; ball.x = 700; ball.y = 300; ball.missed = false; ball.lifeConsumed = false;
putHandOnBall(lm, 'right', ball);
Model.updateWave1Game(lm, W, H, 150);
ok(ball.state === 'outgoing' && Model.state.wave1.arenaLives === 4, 'rebote não consome vida');

// Física dirigida pela mão: posição, contato, direção e força importam.
lm = setup({ side: 'right', difficulty: 'normal' });
Model.startWave1Game(W, H, 0);
const physicsBall = { x: 500, y: 300, r: 40 };
const still = Model.computeArenaReturn(physicsBall, { x: 500, y: 300 }, { vx: 0, vy: 0, speed: 0 }, W, H);
const sweepLeft = Model.computeArenaReturn(physicsBall, { x: 500, y: 300 }, { vx: -700, vy: 0, speed: 700 }, W, H);
const sweepRight = Model.computeArenaReturn(physicsBall, { x: 500, y: 300 }, { vx: 700, vy: 0, speed: 700 }, W, H);
ok(sweepLeft.aimX < still.aimX - 100 && sweepRight.aimX > still.aimX + 100,
  'mão varrendo para esquerda/direita direciona a bola para lados diferentes');
const contactRight = Model.computeArenaReturn(physicsBall, { x: 455, y: 300 }, { vx: 0, vy: 0, speed: 0 }, W, H);
const contactLeft = Model.computeArenaReturn(physicsBall, { x: 545, y: 300 }, { vx: 0, vy: 0, speed: 0 }, W, H);
ok(contactRight.aimX > still.aimX + 40 && contactLeft.aimX < still.aimX - 40,
  'contato lateral empurra a mira para o lado do contato');
const soft = Model.computeArenaReturn(physicsBall, { x: 500, y: 300 }, { vx: 80, vy: 0, speed: 80 }, W, H);
const strong = Model.computeArenaReturn(physicsBall, { x: 500, y: 300 }, { vx: 1000, vy: 0, speed: 1000 }, W, H);
ok(strong.speedFactor > soft.speedFactor && strong.speedFactor <= 1.30 && soft.speedFactor >= 0.92,
  'velocidade da mão influencia a força dentro de limites seguros');
ok(Model.arenaBlockAtAim(Model.state.wave1.arenaBlocks[0].x, Model.state.wave1.arenaBlocks[0].y).queueOrder === 1 &&
   Model.arenaBlockAtAim(Model.state.wave1.arenaBlocks[9].x, Model.state.wave1.arenaBlocks[9].y).queueOrder === 10,
  'mira diferente derruba alvo diferente da fila');
ball = Model.state.wave1.arenaBalls[0];
ball.state = 'outgoing'; ball.z = 0.05; ball.returnAimX = 140; ball.returnAimY = Model.state.wave1.arenaQueueY;
ball.fromX = 500; ball.fromY = 300; ball.golden = false;
const scoreBeforeWall = Model.state.score;
const livesBeforeWall = Model.state.wave1.arenaLives;
const wallEvents = Model.updateWave1Game(lm, W, H, 1000);
ok(ball.state === 'wall_miss' && wallEvents.some(e => e.type === 'arena_wall_miss'),
  'direção ruim bate na parede/fundo sem derrubar alvo');
ok(Model.state.score === scoreBeforeWall && Model.state.wave1.arenaLives === livesBeforeWall,
  'bater na parede não pontua nem consome vida');
Model.updateWave1Game(lm, W, H, 1250);
ok(ball.state === 'waiting' || ball.state === 'incoming', 'depois da parede o jogo continua sem travar');

// Recuperação de vida respeita o teto.
lm = setup({ side: 'right', difficulty: 'normal' });
Model.startWave1Game(W, H, 0);
now = 0;
completeCurrentMap();
ok(Model.state.wave1.arenaLives === 5 && Model.state.wave1.arenaTransition.recoveredLife === false,
  'completar mapa com vidas cheias não passa de 5');

// Performance agressiva: um quadro muito ruim já corta enfeite.
lm = setup({ side: 'right', difficulty: 'normal' });
Model.startWave1Game(W, H, 0);
Model.recordFrameTime(48, 20000, 30);
ok(Model.state.frameBudget.rung === 0 && Model.state.frameBudget.direction === 'protegendo 60',
  'queda forte de FPS protege 60 imediatamente');
ok(!viewJs.includes('Seta de velocidade') && !viewJs.includes('bannerText') && viewJs.includes('anel fino no ponto do contato'),
  'indicador de acerto é sutil, sem seta grande nem faixa duplicada');
ok(indexHtml.includes('arenaOutcomeOverlay') && indexHtml.includes('btnArenaRetry') && indexHtml.includes('btnArenaFinish'),
  'vitória/derrota têm tela final com tentar de novo e encerrar');
ok(controllerJs.includes('restartArenaJourney') && controllerJs.includes('arena_life_lost') && controllerJs.includes('arena_defeat') && controllerJs.includes('arena_victory'),
  'controller liga vidas, vitória, derrota e tentar de novo');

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
    return {
      width: W, height: H, style: {}, getContext: () => fakeCtx(),
      captureStream(fps) { return { source: this, fps }; }
    };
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
  ViewModel.state.wave1.arenaTransition = { fromIndex: 3, toIndex: 4, startedAt: performance.now(), durationMs: 3500, recoveredLife: true, final: true };
  renderCycles('transição celebrada para os planetas', 'playing', fullLm, true, video, 8);
  ViewModel.state.wave1.phase = 'complete';
  ViewModel.state.wave1.arenaOutcome = 'victory';
  ViewModel.state.wave1.arenaMapIndex = 4;
  ViewModel.state.wave1.arenaStars = 3;
  renderCycles('vitória nos planetas sem volta infinita', 'playing', fullLm, true, video, 8);
  ViewModel.state.wave1.phase = 'defeated';
  ViewModel.state.wave1.arenaOutcome = 'defeat';
  ViewModel.state.wave1.arenaLives = 0;
  renderCycles('derrota acolhedora', 'playing', fullLm, true, video, 8);
  for (let mapIndex = 0; mapIndex < 5; mapIndex++) {
    ViewModel.state.wave1.phase = 'playing';
    ViewModel.state.wave1.arenaMapVisible = false;
    ViewModel.state.wave1.arenaMapIndex = mapIndex;
    renderCycles(`ambiente mapa ${mapIndex + 1}`, 'playing', fullLm, true, video, 6);
  }
  ViewModel.state.adaptiveQuality.level = 3;
  ViewModel.state.adaptiveQuality.effectsScale = 0;
  ViewModel.state.adaptiveQuality.pipIntervalMs = 500;
  renderCycles('gameplay qualidade mínima automática', 'playing', fullLm, true, video, 12);

  // Cenário cacheado: segundo quadro reaproveita e continua vivo.
  ViewModel.state.wave1.phase = 'playing';
  ViewModel.state.wave1.arenaMapVisible = false;
  View.resetArenaRenderStats();
  renderCycles('cenário cacheado', 'playing', fullLm, true, video, 20);
  const renderStats = View.getArenaRenderStats();
  ok(renderStats.backgroundFullDraws <= 1 && renderStats.backgroundPartialDraws > 0 &&
    renderStats.backgroundPixelsRestored < 20 * W * H * 0.85,
    'fundo estático não é copiado em tela cheia todo quadro');
  const composedStream = View.getCanvasStream(24);
  ok(composedStream && composedStream.fps === 24 && composedStream.source === elements.gameCanvas,
    'gravação captura o canvas único composto com cenário, boneco e bolas');

  // Falha opcional de desenho é registrada e não mata os quadros seguintes.
  ViewModel.state.renderErrorCount = 0;
  ellipseFailuresLeft = 3;
  renderCycles('recuperação de erro de desenho', 'playing', fullLm, true, video, 10);
  ok(ViewModel.state.renderErrorCount > 0 && ViewModel.state.lastRenderError.includes('boneco'),
    'erro de desenho vira diagnóstico discreto e o jogo continua');

  ok((viewJs.match(/if \(options\.balls !== false\) \{/g) || []).length === 1 && !viewJs.includes('options.lightweight'),
    'feedback das mãos não usa mais variável inexistente');
  ok(controllerJs.includes('arenaCalibrationWatchdog') && controllerJs.includes('950'),
    'calibração da Arena tem saída automática independente do desenho');
  ok(controllerJs.includes('st.wave1 = null') && controllerJs.includes('renderLoopFrame'),
    'calibração limpa estado anterior e loop se recupera de exceção');
  ok(viewJs.includes('safeDraw') && viewJs.includes('Recuperado de erro de desenho'),
    'desenho opcional isolado com diagnóstico visível');
}

console.log(`OK — ${checks} verificações da Arena das Bolas passaram.`);
