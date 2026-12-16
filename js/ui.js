// ============================================================
// ui.js — 画面描画・操作・ターン進行
// ============================================================

const UI = {
  busy: false,
  logLines: [],
  lastResult: null,
};

const $ = sel => document.querySelector(sel);
const sleep = ms => new Promise(r => setTimeout(r, ms));

function el(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
}

// index → グリッド位置 (10x10)
function spaceGrid(idx) {
  if (idx <= 9) return { r: 10, c: 10 - idx };
  if (idx <= 18) return { r: 19 - idx, c: 1 };
  if (idx <= 27) return { r: 1, c: idx - 17 };
  return { r: idx - 26, c: 10 };
}

function sideOf(idx) {
  if (idx <= 9) return 'b';
  if (idx <= 18) return 'l';
  if (idx <= 27) return 't';
  return 'r';
}

// ---- 初期化 ----
function init() {
  Game.newGame();
  UI.logLines = [];
  drainLog();
  buildBoard();
  bindControls();
  renderAll();
  startTurn();
}

// ---- ログ ----
function drainLog() {
  while (Game.events.length) {
    UI.logLines.push(Game.events.shift());
  }
  if (UI.logLines.length > 300) UI.logLines = UI.logLines.slice(-300);
}

// ---- 盤面描画 ----
function buildBoard() {
  const board = $('#board');
  board.innerHTML = '';

  // 中央
  const center = el('div', 'board-center');
  center.innerHTML = `
    <div class="center-logo">🏙️</div>
    <div class="center-title">億万長者</div>
    <div class="center-vs">HUMAN <span>vs</span> MACHINE</div>
    <div class="center-legend">
      <div><span class="dot p0"></span>あなた</div>
      <div><span class="dot p1"></span>機械</div>
    </div>`;
  board.appendChild(center);

  // 36マス
  for (let i = 0; i < 36; i++) {
    const { r, c } = spaceGrid(i);
    const spaceEl = renderSpace(i);
    spaceEl.style.gridArea = `${r} / ${c} / ${r + 1} / ${c + 1}`;
    board.appendChild(spaceEl);
  }
}

function renderSpace(i) {
  const s = BOARD[i];
  const div = el('div', `space ${s.type} side-${sideOf(i)}`);
  div.dataset.idx = i;

  if (s.type === 'corner') {
    div.innerHTML = `
      <div class="corner-icon">${s.icon}</div>
      <div class="corner-name">${s.name}</div>`;
  } else if (s.type === 'lucky') {
    div.innerHTML = `
      <div class="lucky-icon">🎁</div>
      <div class="lucky-name">ラッキー</div>`;
  } else if (s.type === 'prop') {
    const g = GROUPS[s.group];
    const owner = Game.ownership[i];
    const lvl = Game.buildings[i];

    let ownerHtml = '';
    if (owner === 0) ownerHtml = '<div class="owner-badge own">👤</div>';
    else if (owner === 1) ownerHtml = '<div class="owner-badge cpu">🤖</div>';

    let buildHtml = '';
    if (lvl > 0) {
      buildHtml = `<div class="build-ind">${lvl === 5 ? '🏩' : '🏠×' + lvl}</div>`;
    }

    div.innerHTML = `
      <div class="color-strip" style="background:${g.color}"></div>
      <div class="space-name">${g.spots[s.idx]}</div>
      <div class="space-price">¥${fmt(g.prices[s.idx])}</div>
      ${buildHtml}
      ${ownerHtml}`;
  }

  // トークン(プレイヤーの位置)
  const tokens = el('div', 'tokens');
  for (let pi = 0; pi < 2; pi++) {
    if (Game.players[pi] && Game.players[pi].pos === i) {
      const t = el('div', `token p${pi}`, pi === 0 ? '👤' : '🤖');
      tokens.appendChild(t);
    }
  }
  if (tokens.children.length) div.appendChild(tokens);

  // 現在のプレイヤーの位置をハイライト
  if (Game.players[0] && Game.players[0].pos === i) div.classList.add('here-p0');
  if (Game.players[1] && Game.players[1].pos === i) div.classList.add('here-p1');

  return div;
}

// ---- プレイヤーの資産計算 ----
// cash: 手持ち資金, property: 用地+建物の評価額, total: 資産合計
function playerTotals(pi) {
  const p = Game.players[pi];
  let property = 0;
  for (let i = 0; i < 36; i++) {
    if (Game.ownership[i] === pi) {
      property += propertyInfo(i).price;
      property += Game.buildings[i] * propertyInfo(i).house;
    }
  }
  return { cash: p.cash, property, total: p.cash + property };
}

// ---- 資産比較グラフ ----
const CMP_METRICS = [
  { key: 'cash', label: '手持ち資金', icon: '💴' },
  { key: 'property', label: '用地価値', icon: '🏠' },
  { key: 'total', label: '資産合計', icon: '💰' },
];

function renderCompare() {
  const chart = $('#compare-chart');
  if (!chart) return;
  chart.innerHTML = '';

  const totals = [playerTotals(0), playerTotals(1)];

  CMP_METRICS.forEach(m => {
    const max = Math.max(totals[0][m.key], totals[1][m.key], 1);
    const block = el('div', 'cmp-metric');
    block.innerHTML = `
      <div class="cmp-metric-label">${m.icon} ${m.label}</div>
      ${[0, 1].map(pi => {
        const pct = (totals[pi][m.key] / max) * 100;
        return `<div class="cmp-line">
          <span class="cmp-icon">${pi === 0 ? '👤' : '🤖'}</span>
          <div class="cmp-track"><div class="cmp-bar p${pi}" style="width:${pct}%"></div></div>
          <span class="cmp-amount">¥${fmt(totals[pi][m.key])}</span>
        </div>`;
      }).join('')}`;
    chart.appendChild(block);
  });
}

// ---- サイドバネル描画 ----
function renderPanels() {
  for (let pi = 0; pi < 2; pi++) {
    const panel = $(`#panel-${pi}`);
    panel.innerHTML = '';
    const p = Game.players[pi];

    // ヘッダー
    const header = el('div', 'panel-header');
    header.innerHTML = `
      <span class="player-icon">${pi === 0 ? '👤' : '🤖'}</span>
      <span class="player-name">${p.name}</span>
      <span class="player-cash">¥${fmt(p.cash)}</span>`;
    panel.appendChild(header);

    // 資産合計
    const assets = el('div', 'panel-assets', `資産合計: ¥${fmt(playerTotals(pi).total)}`);
    panel.appendChild(assets);

    // 所有用地(グループ別)
    const propsWrap = el('div', 'panel-props');
    const ownedGroups = [...new Set(
      Object.keys(Game.ownership)
        .map(Number)
        .filter(i => Game.ownership[i] === pi)
        .map(i => BOARD[i].group)
    )];

    if (ownedGroups.length === 0) {
      propsWrap.innerHTML = '<div class="no-props">用地を所有していません</div>';
    } else {
      ownedGroups.sort((a, b) => a - b).forEach(gi => {
        const g = GROUPS[gi];
        const groupDiv = el('div', 'prop-group');
        const header = el('div', 'prop-group-header', g.name);
        header.style.background = g.color;
        groupDiv.appendChild(header);

        groupSpots(gi).forEach(idx => {
          if (Game.ownership[idx] !== pi) return;
          const row = el('div', 'prop-row');
          const lvl = Game.buildings[idx];
          const levelLabel = lvl === 0 ? '更地' : lvl === 5 ? 'ホテル' : '家×' + lvl;

          const nameSpan = el('span', 'prop-name', `${g.spots[BOARD[idx].idx]}`);
          const levelSpan = el('span', 'prop-level', levelLabel);
          row.appendChild(nameSpan);
          row.appendChild(levelSpan);

          // 人間プレイヤーのみ建設/売却ボタン
          if (!p.isCPU) {
            const canAct = Game.current === pi && !UI.busy && !Game.over;
            const buildBtn = el('button', 'btn tiny', '建設');
            buildBtn.disabled = !canAct || lvl >= 5 || !Game.canBuild(pi, idx) || p.cash < g.house;
            buildBtn.onclick = () => {
              if (Game.build(pi, idx)) { renderAll(); }
            };
            const sellBtn = el('button', 'btn tiny', '売却');
            sellBtn.disabled = !canAct || lvl <= 0;
            sellBtn.onclick = () => {
              if (Game.sellBuilding(pi, idx)) { renderAll(); }
            };
            row.appendChild(buildBtn);
            row.appendChild(sellBtn);
          }
          groupDiv.appendChild(row);
        });
        propsWrap.appendChild(groupDiv);
      });
    }
    panel.appendChild(propsWrap);

    // 刑務所バッジ
    if (p.inJail) {
      const jail = el('div', 'jail-badge', '🚔 刑務所中');
      panel.appendChild(jail);
    }
  }
}

// ---- ログ描画 ----
function renderLog() {
  drainLog();
  const list = $('#log-list');
  list.innerHTML = UI.logLines.map(l => `<div class="log-line">${l}</div>`).join('');
  list.scrollTop = list.scrollHeight;
}

// ---- コントロール描画 ----
function updateControls() {
  const p = Game.cur();
  const isHumanTurn = !p.isCPU && !Game.over;

  $('#btn-roll').disabled = UI.busy || !isHumanTurn;
  $('#btn-bail').disabled = UI.busy || !isHumanTurn || !Game.players[0].inJail;

  const status = Game.over
    ? 'ゲーム終了'
    : p.isCPU
      ? '🤖 機械のターン...'
      : (Game.players[0].inJail ? '🚔 刑務所: 保釈金を払うか、ダブルを狙ってサイコロを振ろう' : '🎲 サイコロを振って進もう');
  $('#status-text').textContent = status;

  // ターン表示
  const ti = $('#turn-indicator');
  if (Game.over) {
    ti.innerHTML = 'ゲーム終了';
  } else {
    ti.innerHTML = `<b style="color:${p.isCPU ? 'var(--p1)' : 'var(--p0)'}">${p.isCPU ? '🤖 機械' : '👤 あなた'}</b> のターン`;
  }

  // アクティブプレイヤーのパネルをハイライト
  for (let i = 0; i < 2; i++) {
    const panel = $(`#panel-${i}`);
    panel.classList.toggle('active', Game.current === i && !Game.over);
  }
}

function renderAll() {
  buildBoard();
  renderCompare();
  renderPanels();
  renderLog();
  updateControls();
}

// ---- ダイス表示 ----
const DICE_FACES = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
let diceSpinTimer = null;
function showDice(dice) {
  if (!dice) return;
  const d0El = $('#die-0');
  const d1El = $('#die-1');

  // 短い回転アニメーション
  if (diceSpinTimer) clearInterval(diceSpinTimer);
  let spins = 0;
  diceSpinTimer = setInterval(() => {
    d0El.textContent = DICE_FACES[Math.floor(Math.random() * 6)];
    d1El.textContent = DICE_FACES[Math.floor(Math.random() * 6)];
    spins++;
    if (spins >= 6) {
      clearInterval(diceSpinTimer);
      diceSpinTimer = null;
      d0El.textContent = DICE_FACES[dice.d1 - 1];
      d1El.textContent = DICE_FACES[dice.d2 - 1];
      $('#dice-sum').textContent = `${dice.d1} + ${dice.d2} = ${dice.total}`;
    }
  }, 60);
}

// ---- ターン進行 ----
function startTurn() {
  renderAll();
  const p = Game.cur();
  if (p.isCPU) {
    runCpuTurn();
  } else {
    updateControls();
  }
}

function afterAction(pi) {
  if (Game.over) { showGameOver(); return; }
  const p = Game.players[pi];
  const res = UI.lastResult;

  if (res && res.doubles && !p.inJail) {
    // ダイスが出た → 追加ロール
    setStatusText(`${p.name}: ダブル出た! もう一度振ろう`);
    if (p.isCPU) {
      setTimeout(runCpuTurn, 800);
    } else {
      updateControls();
    }
  } else {
    Game.endTurn();
    setTimeout(startTurn, 400);
  }
}

function setStatusText(t) {
  $('#status-text').textContent = t;
}

// ---- 人間プレイヤーの操作 ----
function humanRoll() {
  if (UI.busy || Game.over) return;
  UI.busy = true;
  updateControls();

  const res = Game.roll(0);
  UI.lastResult = res;
  showDice(res && res.dice);
  renderAll();

  if (res && res.type === 'buy') {
    promptBuyHuman(0);
  } else {
    UI.busy = false;
    afterAction(0);
  }
}

function promptBuyHuman(pi) {
  const info = propertyInfo(Game.pendingBuy.spaceIdx);
  const p = Game.players[pi];
  const canAfford = p.cash >= info.price;
  showModal({
    title: '🏠 未所有の用地',
    body: `<b>${info.name}</b> を購入しますか?<br><span class="price-tag">¥${fmt(info.price)}</span>` +
      `<br><small>手持ち資金: ¥${fmt(p.cash)}</small>`,
    actions: [
      {
        label: canAfford ? `購入 (¥${fmt(info.price)})` : '資金不足',
        cls: 'primary',
        disabled: !canAfford,
        onClick: () => { Game.buy(pi); renderAll(); UI.busy = false; afterAction(pi); },
      },
      {
        label: '見送る',
        onClick: () => { Game.passBuy(pi); renderAll(); UI.busy = false; afterAction(pi); },
      },
    ],
  });
}

// ---- CPUプレイヤーの操作 ----
async function runCpuTurn() {
  UI.busy = true;
  updateControls();
  const p = Game.players[1];

  setStatusText('🤖 機械は考え中...');
  await sleep(500);

  // 建設判断
  if (AI.decideBuilds(1)) {
    renderAll();
    await sleep(400);
  }

  // 保釈金判断
  if (p.inJail && AI.shouldPayBail(1)) {
    Game.payBail(1);
    renderAll();
    await sleep(400);
  }

  // サイコロを振る
  let res = Game.roll(1);
  UI.lastResult = res;
  showDice(res && res.dice);
  renderAll();
  await sleep(600);

  // 購入判断
  while (res && res.type === 'buy' && Game.pendingBuy) {
    if (AI.shouldBuy(1)) {
      Game.buy(1);
    } else {
      Game.passBuy(1);
    }
    renderAll();
    await sleep(400);
    break; // 1回のみ。res.type は buy にならない
  }

  UI.busy = false;
  afterAction(1);
}

// ---- モーダル ----
function showModal({ title, body, actions }) {
  const layer = $('#modal-layer');
  const content = $('#modal-content');
  const actionsEl = $('#modal-actions');
  content.innerHTML = `<h2>${title}</h2><div class="modal-body">${body}</div>`;
  actionsEl.innerHTML = '';
  (actions || []).forEach(a => {
    const btn = el('button', `btn ${a.cls || ''}`, a.label);
    if (a.disabled) btn.disabled = true;
    btn.onclick = () => { hideModal(); a.onClick(); };
    actionsEl.appendChild(btn);
  });
  layer.classList.remove('hidden');
}

function hideModal() {
  $('#modal-layer').classList.add('hidden');
}

// ---- ゲーム終了 ----
function showGameOver() {
  const winner = Game.winner;
  const winnerName = Game.players[winner].name;
  const youWin = winner === 0;

  const assets = playerTotals(winner).total;

  showModal({
    title: youWin ? '🎉 あなたの勝ち!' : '💀 機械の勝ち...',
    body: `${winnerName} が勝利しました!<br><br>最終資産: ¥${fmt(assets)}`,
    actions: [
      { label: '新しいゲーム', cls: 'primary', onClick: () => { init(); } },
    ],
  });
}

// ---- ルール表示 ----
function showRules() {
  showModal({
    title: '📖 遊び方',
    body: `
      <div class="rules">
        <p><b>🎯 目標:</b> 資産を増えて、機械を破産に追い込む!</p>
        <p><b>🎲 ターン:</b> サイコロを振って進み、マスで効果をもらう。</p>
        <p><b>🏠 用地:</b> 未所有の用地は購入できる。グループ独占で家賃2倍!</p>
        <p><b>🏗️ 建設:</b> グループ独占で家を建てる。4軒でホテルに!</p>
        <p><b>🎁 ラッキースポット:</b> カードを引いて効果を受ける。</p>
        <p><b>🚔 刑務所:</b> 3回連続ダブルで刑務所へ。保釈金¥5,000またはダブルで出所。</p>
        <p><b>💰 給料日:</b> 1周するたびに¥20,000受け取る。</p>
      </div>`,
    actions: [{ label: '閉じる', cls: 'primary', onClick: () => {} }],
  });
}

// ---- 新ゲーム確認 ----
function confirmNewGame() {
  showModal({
    title: '🔄 新しいゲーム',
    body: '現在のゲームを破棄して、新しいゲームを開始しますか?',
    actions: [
      { label: 'はい、開始', cls: 'primary', onClick: () => { init(); } },
      { label: 'いいえ', onClick: () => {} },
    ],
  });
}

// ---- イベントバインド ----
function bindControls() {
  $('#btn-roll').onclick = humanRoll;
  $('#btn-bail').onclick = () => {
    if (UI.busy || Game.over) return;
    if (Game.payBail(0)) {
      renderAll();
      // 保釈金を払ったら、サイコロを振れる状態に
      updateControls();
    }
  };
  $('#btn-rules').onclick = showRules;
  $('#btn-new').onclick = confirmNewGame;
}

// ---- 起動 ----
document.addEventListener('DOMContentLoaded', init);