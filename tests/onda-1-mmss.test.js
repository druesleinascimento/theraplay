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
  // drawRect = canvas inteiro e espelho ligado: x normalizado é invertido.
  lm[idx] = { x: 1 - x / W, y: y / H, visibility: 0.99 };
}
function baseLandmarks() {
  const lm = landmarks();
  setPoint(lm, 0, 500, 190);
  setPoint(lm, 11, 380, 320); // ombro esquerdo na tela
  setPoint(lm, 12, 620, 320); // ombro direito na tela
  setArm(lm, 'left', [380, 470], [380, 610]);
  setArm(lm, 'right', [620, 470], [620, 610]);
  return lm;
}
function setArm(lm, side, elbow, wrist) {
  const idx = side === 'right'
    ? { elbow: 14, wrist: 16, finger: 20 }
    : { elbow: 13, wrist: 15, finger: 19 };
  setPoint(lm, idx.elbow, elbow[0], elbow[1]);
  setPoint(lm, idx.wrist, wrist[0], wrist[1]);
  setPoint(lm, idx.finger, wrist[0], wrist[1]);
}
function setup(mode, config = {}) {
  Model.state.segmentMode = 'upper_body';
  Model.state.focusMode = mode;
  Model.state.mirror = true;
  Model.updateDrawRect(W, H, W, H);
  Object.assign(Model.state.therapistConfig, {
    presentation: 'kids', side: 'right', position: 'seated', difficulty: 'normal',
    loadType: 'halter', loadValue: '1 kg', sets: 1, reps: 1,
    upSec: 1, holdSec: 1, downSec: 1, restSec: 1
  }, config);
  Model.resetSessionState();
  Model.state.baseline.calibrated = true;
  Model.state.baseline.sternumX = 500;
  Model.state.baseline.sternumY = 378;
  Model.state.baseline.shoulderCenterX = 500;
  Model.state.baseline.shoulderCenterY = 320;
  Model.state.baseline.shoulderWidthPx = 240;
  Model.state.smoothedLandmarks = baseLandmarks();
  return baseLandmarks();
}

// Seleção: 9 jogos novos + 5 modos legados.
const options = Model.SESSION_CONFIGS.upper_body.focusOptions;
ok(options.filter(o => o.wave1).length === 9, 'Onda 1 deve ter 9 jogos');
ok(['midline', 'upper', 'right', 'left', 'bilateral'].every(v => options.some(o => o.value === v)), 'modos legados preservados');
ok(Model.REPORTS_ENABLED === false, 'relatórios continuam desligados');

// A1: tocar permitido pontua; tocar proibido não retira; segurar proibido pontua.
let lm = setup('go_no_go');
Model.startWave1Game(W, H, 0);
Object.assign(Model.state.target, { allowed: true, kind: 'go', x: 700, y: 250, bornAt: 0, expiresAt: 5000 });
setArm(lm, 'right', [620, 470], [700, 250]);
Model.updateWave1Game(lm, W, H, 300);
ok(Model.state.score === 1, 'A1 permitido pontua');
Object.assign(Model.state.target, { allowed: false, kind: 'no_go', x: 700, y: 250, bornAt: 400, expiresAt: 5000 });
Model.updateWave1Game(lm, W, H, 700);
ok(Model.state.score === 1, 'A1 proibido tocado não retira ponto');
Object.assign(Model.state.target, { allowed: false, kind: 'no_go', x: 250, y: 250, bornAt: 800, expiresAt: 1000 });
setArm(lm, 'right', [620, 470], [620, 610]);
Model.updateWave1Game(lm, W, H, 1001);
ok(Model.state.score === 2, 'A1 segurar diante do proibido pontua');

// A2: congelar pontua; mover além da tolerância impede o ponto daquela rodada.
lm = setup('statue');
Model.startWave1Game(W, H, 0);
Model.updateWave1Game(lm, W, H, Model.state.wave1.phaseEndsAt + 1);
const freezeEnd = Model.state.wave1.phaseEndsAt;
Model.updateWave1Game(lm, W, H, freezeEnd + 1);
ok(Model.state.score === 1, 'A2 congelamento sustentado pontua');
Model.updateWave1Game(lm, W, H, Model.state.wave1.phaseEndsAt + 1); // entra em freeze
setArm(lm, 'right', [620, 470], [820, 610]);
Model.updateWave1Game(lm, W, H, Model.state.wave1.phaseStartedAt + 100);
Model.updateWave1Game(lm, W, H, Model.state.wave1.phaseEndsAt + 1);
ok(Model.state.score === 1, 'A2 movimento grande não pontua');

// B1/B2/B3: ciclo completo posição inicial -> alvo -> pausa -> retorno.
function strengthCycle(mode, ready, target) {
  const l = setup(mode);
  Model.startWave1Game(W, H, 0);
  setArm(l, 'right', ready[0], ready[1]);
  Model.updateWave1Game(l, W, H, 10);
  ok(Model.state.wave1.phase === 'moving', `${mode} sai da posição inicial`);
  setArm(l, 'right', target[0], target[1]);
  Model.updateWave1Game(l, W, H, 800);
  ok(Model.state.wave1.phase === 'hold', `${mode} entra na sustentação`);
  Model.updateWave1Game(l, W, H, 1900);
  ok(Model.state.wave1.phase === 'lowering', `${mode} entra no retorno`);
  setArm(l, 'right', ready[0], ready[1]);
  Model.updateWave1Game(l, W, H, 2700);
  ok(Model.state.score === 1, `${mode} completa repetição e pontua`);
  ok(Model.state.wave1.phase === 'complete', `${mode} conclui série configurada`);
}
strengthCycle('shoulder_strength', [[620, 470], [620, 610]], [[620, 470], [700, 170]]);
strengthCycle('biceps_strength', [[620, 470], [620, 610]], [[620, 470], [555, 355]]);
strengthCycle('triceps_strength', [[620, 220], [500, 190]], [[620, 220], [620, 80]]);

// B1 bilateral exige as duas mãos.
lm = setup('shoulder_strength', { side: 'bilateral' });
Model.startWave1Game(W, H, 0);
Model.updateWave1Game(lm, W, H, 10);
setArm(lm, 'right', [620, 470], [700, 170]);
Model.updateWave1Game(lm, W, H, 900);
ok(Model.state.wave1.phase === 'moving', 'B1 bilateral não sustenta com uma mão só');
setArm(lm, 'left', [380, 470], [300, 170]);
Model.updateWave1Game(lm, W, H, 1000);
ok(Model.state.wave1.phase === 'hold', 'B1 bilateral sustenta com as duas mãos');

// B4: comando -> sustentação -> confirmação; alterna palma e respeita descanso/série.
lm = setup('forearm_rotation', { side: 'alternating', sets: 2, reps: 1, holdSec: 1, restSec: 1 });
Model.startWave1Game(W, H, 0);
ok(Model.state.wave1.command === 'supination', 'B4 começa palma para cima');
ok(Model.confirmWave1Therapist(W, H, 100).length === 0, 'B4 não confirma antes da sustentação');
Model.updateWave1Game(lm, W, H, 1300);
ok(Model.state.wave1.phase === 'sustain', 'B4 entra na sustentação');
Model.updateWave1Game(lm, W, H, 2400);
ok(Model.state.wave1.phase === 'awaiting_confirmation', 'B4 aguarda terapeuta');
Model.confirmWave1Therapist(W, H, 2500);
ok(Model.state.score === 1 && Model.state.wave1.phase === 'rest', 'B4 confirma, pontua e descansa entre séries');
Model.updateWave1Game(lm, W, H, 3600);
ok(Model.state.wave1.phase === 'command' && Model.state.wave1.currentSide === 'left', 'B4 troca de lado na série seguinte');

// C1: tesouro exige mão oposta ao lado do alvo.
lm = setup('treasure_midline', { side: 'right' });
Model.spawnTarget(W, H);
ok(Model.state.target.requiredSide === 'right' && Model.state.target.x < 500, 'C1 alvo fica do lado oposto à mão direita');
const treasure = { ...Model.state.target };
const wrong = Model.evaluateEffectorContact({ x: treasure.x, y: treasure.y, side: 'left', limbGroup: 'upper' }, 500, 14, W, H);
ok(wrong.status === 'wrong_limb' && Model.state.score === 0, 'C1 bloqueia mão errada sem punir');
const hit = Model.evaluateEffectorContact({ x: treasure.x, y: treasure.y, side: 'right', limbGroup: 'upper' }, 500, 14, W, H);
ok(hit.status === 'hit' && Model.state.score === 1, 'C1 cruzamento pontua');

// C2: checkpoints em ordem e ponto só ao completar o arco.
lm = setup('crossed_arc', { side: 'alternating' });
Model.startWave1Game(W, H, 0);
for (let i = 0; i < 5; i++) {
  const t = Model.state.target;
  setArm(lm, 'right', [620, 470], [t.x, t.y]);
  Model.updateWave1Game(lm, W, H, 100 + i * 100);
}
ok(Model.state.score === 1, 'C2 completa percurso e pontua');
ok(Model.state.wave1.currentSide === 'left', 'C2 alterna a mão na rota seguinte');

// D1: alcance só conta com a outra mão segurando; troca papéis após 3 alcances.
lm = setup('hold_reach', { side: 'alternating' });
Model.startWave1Game(W, H, 0);
ok(Model.state.wave1.holdSide === 'right' && Model.state.wave1.reachSide === 'left', 'D1 papéis iniciais');
let target = Model.state.target;
setArm(lm, 'left', [380, 470], [target.x, target.y]);
setArm(lm, 'right', [620, 470], [620, 610]);
Model.updateWave1Game(lm, W, H, 100);
ok(Model.state.score === 0, 'D1 não pontua sem segurar a zona');
for (let i = 0; i < 3; i++) {
  const hold = Model.state.wave1.holdZone;
  target = Model.state.target;
  setArm(lm, 'right', [620, 470], [hold.x, hold.y]);
  setArm(lm, 'left', [380, 470], [target.x, target.y]);
  Model.updateWave1Game(lm, W, H, 2000 + i * 100);
}
ok(Model.state.score === 3, 'D1 pontua alcances com sustentação');
ok(Model.state.wave1.holdSide === 'left' && Model.state.wave1.reachSide === 'right', 'D1 troca papéis');

// Legado + alpha: relatório não grava histórico.
lm = setup('midline');
Model.spawnTarget(W, H);
ok(Model.state.target && Model.state.target.requiredSide, 'modo legado linha média continua gerando alvo');
const report = Model.buildAndSaveReport();
ok(report.reportText === '' && storageWrites === 0, 'alpha não monta relatório nem grava histórico');

console.log(`OK — ${checks} verificações da Onda 1 MMSS passaram.`);
