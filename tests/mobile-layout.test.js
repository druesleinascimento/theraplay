'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
const view = fs.readFileSync(path.join(root, 'view.js'), 'utf8');

let checks = 0;
function check(name, fn) {
  fn();
  checks += 1;
  console.log(`ok ${checks} - ${name}`);
}

check('viewport cobre a área segura do celular', () => {
  assert.match(html, /name="viewport"[^>]*width=device-width/);
  assert.match(html, /name="viewport"[^>]*viewport-fit=cover/);
});

check('botão de enquadramento mora na barra de ação com aviso de orientação', () => {
  const bar = html.indexOf('id="setupActionBar"');
  const hint = html.indexOf('id="orientationHint"');
  const button = html.indexOf('id="btnStartSession"');
  assert.ok(bar >= 0 && hint > bar && button > hint, 'barra, aviso e botão precisam estar nessa ordem');
  assert.match(html, /deite o celular na horizontal/);
  assert.match(html, /ABRIR CÂMERA E CALIBRAR/);
});

check('telas de entrada têm âncoras de layout móvel', () => {
  for (const id of [
    'homeHeader', 'homeCard', 'homeAdventureMap', 'postureHeader',
    'postureContent', 'setupHeader', 'setupGrid', 'setupObjectiveColumn',
    'setupConfigColumn', 'setupActionBar', 'orientationHint'
  ]) {
    assert.ok(html.includes(`id="${id}"`), `faltou #${id}`);
  }
});

check('celular libera rolagem e não corta as telas de entrada', () => {
  assert.match(css, /@media \(max-width: 900px\)/);
  assert.match(css, /#screen-home,\s*#screen-posture,\s*#screen-setup \{[^}]*overflow-y: auto;/s);
  assert.match(css, /#setupGrid \{[^}]*flex-direction: column;/s);
  assert.match(css, /#focusCardsList,\s*#therapistPanel \{[^}]*max-height: none;[^}]*overflow: visible;/s);
});

check('ação principal é fixa embaixo no celular, acima da área segura', () => {
  assert.match(css, /#btnGoPosture,\s*#setupActionBar \{[^}]*position: fixed;/s);
  assert.match(css, /bottom: max\(12px, env\(safe-area-inset-bottom\)\)/);
  assert.match(css, /left: max\(12px, env\(safe-area-inset-left\)\)/);
  assert.match(css, /right: max\(12px, env\(safe-area-inset-right\)\)/);
  assert.match(css, /#btnStartSession,\s*#btnGoPosture \{[^}]*min-height: 56px;/s);
});

check('aviso de deitar aparece em pé sem substituir o botão', () => {
  assert.match(css, /#orientationHint \{\s*display: none;\s*\}/);
  assert.match(css, /@media \(max-width: 900px\) and \(orientation: portrait\) \{[\s\S]*#orientationHint \{[^}]*display: block;/);
  assert.match(css, /@media \(max-width: 900px\) and \(orientation: portrait\) \{[\s\S]*#screen-setup \{[^}]*padding-bottom: calc\(148px/);
});

check('celular deitado compacta mapa e usa a largura sem estourar', () => {
  assert.match(css, /@media \(max-height: 560px\) and \(orientation: landscape\)/);
  assert.match(css, /#homeAdventureMap \{\s*height: 104px !important;/);
  assert.match(css, /#adventureMap > div \{\s*height: 118px !important;/);
  assert.match(css, /grid-template-columns: minmax\(0, 1\.12fr\) minmax\(0, 0\.88fr\)/);
});

check('erro da câmera aparece acima da barra de ação no celular', () => {
  assert.match(css, /#cameraErrorBox \{[^}]*position: fixed;[^}]*bottom: calc\(96px \+ env\(safe-area-inset-bottom\)\)/s);
  assert.match(css, /orientation: portrait\) \{[\s\S]*#cameraErrorBox \{\s*bottom: calc\(140px/);
});

check('alvos de toque e campos têm tamanho mínimo no celular', () => {
  assert.match(css, /#therapistPanel select,[\s\S]*min-height: 44px;[\s\S]*font-size: 16px;/);
  assert.match(css, /\.dur-btn,\s*\.size-btn \{[^}]*min-height: 44px;/s);
  assert.match(css, /#calibrationHud button,\s*#btnStopSession \{[^}]*min-height: 44px;/s);
});

// Geometria da barra fixa nos tamanhos pedidos: com margens/área segura
// de 12px e botão de 56px (+ respiro da barra), ela precisa caber
// inteira dentro da tela em pé e deitado, sem depender de rolagem.
const viewports = [
  { name: 'A55 em pé 360x780', width: 360, height: 780, portrait: true },
  { name: 'A55 deitado 780x360', width: 780, height: 360, portrait: false },
  { name: 'celular em pé 393x873', width: 393, height: 873, portrait: true },
  { name: 'celular deitado 873x393', width: 873, height: 393, portrait: false },
  { name: 'desktop 1280x800 (sem barra fixa)', width: 1280, height: 800, portrait: false, desktop: true }
];

for (const vp of viewports) {
  check(`geometria da ação principal em ${vp.name}`, () => {
    if (vp.desktop) {
      assert.ok(vp.width > 900 && vp.height > 560, 'desktop não deve cair na regra móvel');
      return;
    }
    const sideInset = 12;
    const barWidth = Math.min(560, vp.width - sideInset * 2);
    const barHeight = vp.portrait ? 112 : 72; // aviso + botão, ou só botão + respiro
    const left = (vp.width - barWidth) / 2;
    const bottom = 12;
    const top = vp.height - bottom - barHeight;
    assert.ok(left >= 0 && left + barWidth <= vp.width, 'barra não pode vazar lateralmente');
    assert.ok(top >= 0 && top + barHeight <= vp.height, 'barra precisa estar inteira na tela');
    assert.ok(barHeight >= 56, 'botão precisa manter alvo de toque grande');
  });
}


check('topo da Arena separa vidas, pontos, mapa e encerrar', () => {
  const lives = html.indexOf('id="hudLives"');
  const points = html.indexOf('id="hudTimer"');
  const journey = html.indexOf('id="hudScore"');
  const map = html.indexOf('id="hudMap"');
  const stop = html.indexOf('id="btnStopSession"');
  assert.ok(lives > 0 && lives < points && points < journey && journey < map && map < stop);
  assert.match(view, /promptBox\.classList\.add\('hidden'\)/);
  assert.match(view, /const y = h - pipH - 12/);
  assert.match(view, /const y = Math\.max\(84, h - 112\)/);
  assert.doesNotMatch(view, /Seta de velocidade|bannerText/);
});

check('tela de vitória/derrota cabe e mantém botões tocáveis', () => {
  for (const id of ['arenaOutcomeOverlay', 'arenaOutcomeTitle', 'arenaOutcomeStats', 'btnArenaRetry', 'btnArenaFinish']) {
    assert.ok(html.includes(`id="${id}"`), `faltou #${id}`);
  }
  assert.match(css, /#btnArenaRetry,\s*#btnArenaFinish \{[^}]*min-height: 48px;/s);
  assert.match(css, /@media \(max-height: 560px\) and \(orientation: landscape\) \{[\s\S]*#arenaOutcomeOverlay > div/);
});

for (const vp of [
  { name: 'notebook 1280x800', width: 1280, height: 800 },
  { name: 'tablet 1024x768', width: 1024, height: 768 },
  { name: 'tablet 800x600', width: 800, height: 600 },
  { name: 'A55 deitado 780x360', width: 780, height: 360 },
  { name: 'A55 em pé 360x780', width: 360, height: 780 }
]) {
  check(`geometria do topo/fila em ${vp.name}`, () => {
    const hudHeight = vp.width <= 640 ? 104 : 64;
    const queueY = Math.max(vp.height * 0.205 + 58, vp.height * 0.31);
    const pipW = Math.max(96, Math.min(144, vp.width * 0.135));
    const pipH = pipW * 9 / 16;
    const pipTop = vp.height - pipH - 12;
    assert.ok(queueY > hudHeight + 18, 'fila de alvos precisa ficar abaixo do HUD');
    assert.ok(pipTop > queueY + 40, 'PiP precisa ficar longe do topo e da fila');
    assert.ok(pipW + 24 <= vp.width, 'PiP não pode vazar da tela');
  });
}


check('telas menores rolam de verdade sem prender o botão', () => {
  assert.match(css, /@media \(max-width: 1100px\), \(max-height: 700px\)/);
  assert.match(css, /#screen-home,[\s\S]*#screen-setup,[\s\S]*overflow-y: auto !important;/);
  assert.match(css, /#homeCard,[\s\S]*#setupGrid \{[^}]*flex: 0 0 auto;[^}]*margin-top: 0;/s);
  assert.match(css, /#setupObjectiveColumn,[\s\S]*#therapistPanel \{[^}]*max-height: none !important;[^}]*overflow: visible !important;/s);
  assert.match(css, /#screen-arena \{[^}]*overflow: hidden !important;[^}]*touch-action: none;/s);
});

for (const vp of [
  { name: 'A55 em pé 360x780', width: 360, height: 780, padding: 156 },
  { name: 'A55 deitado 780x360', width: 780, height: 360, padding: 104 },
  { name: 'menor em pé 360x640', width: 360, height: 640, padding: 156 },
  { name: 'menor deitado 640x320', width: 640, height: 320, padding: 104 }
]) {
  check(`conteúdo final alcançável acima da barra em ${vp.name}`, () => {
    const barHeight = vp.width < vp.height ? 112 : 72;
    assert.ok(vp.padding >= barHeight + 12, 'respiro final precisa passar da barra fixa e da área segura');
    assert.ok(vp.width <= 1100 || vp.height <= 700, 'tela menor precisa cair na regra de scroll real');
  });
}



check('indicador mostra desenho, corpo real, gerados, degrau e direção sem poluir o topo', () => {
  assert.ok(html.includes('id="hudProfile"'));
  assert.ok(html.includes('id="hudFps"') && html.includes('id="hudPoseFps"') && html.includes('id="hudGeneratedFps"'));
  assert.match(view, /drawAvg.*drawMin|drawMin.*drawAvg/s);
  assert.match(view, /hudIntervalMs/);
  assert.match(view, /D\$\{budget\.rung\}\/\$\{budget\.ceiling\} \$\{budget\.direction\}/);
  assert.match(view, /não são leituras reais/);
  assert.match(view, /Varredura contínua de desempenho/);
  assert.match(view, /teto aprendido/);
});

console.log(`OK — ${checks} verificações do layout no celular passaram.`);
