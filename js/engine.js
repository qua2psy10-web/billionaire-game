// ============================================================
// engine.js — ルールエンジン(状態遷移・お金の計算)
// 建物レベル: 0=更地, 1..4=家, 5=ホテル
// ============================================================

function fmt(n) {
  return n.toLocaleString('ja-JP');
}

const Game = {
  players: [],
  ownership: [],   // -1=未所有, 0=あなた, 1=機械
  buildings: [],   // 0..5
  current: 0,
  turnCount: 0,
  over: false,
  winner: null,
  doubles: 0,
  pendingBuy: null,
  events: [],

  // ---- セットアップ ----
  newGame() {
    this.players = [
      { name: 'あなた', isCPU: false, cash: START_CASH, pos: 0, inJail: false, bankrupt: false },
      { name: '機械', isCPU: true, cash: START_CASH, pos: 0, inJail: false, bankrupt: false },
    ];
    this.ownership = new Array(36).fill(-1);
    this.buildings = new Array(36).fill(0);
    this.current = 0;
    this.turnCount = 0;
    this.over = false;
    this.winner = null;
    this.doubles = 0;
    this.pendingBuy = null;
    this.events = [];
    this.log('ゲームスタート! 各 ¥200,000 から開始。');
  },

  log(msg) {
    this.events.push(msg);
  },

  cur() { return this.players[this.current]; },
  pname(pi) { return this.players[pi].name; },

  // ---- お金関連 ----
  addMoney(pi, amount, reason) {
    const p = this.players[pi];
    p.cash += amount;
    if (reason) this.log(`${p.name}: ${reason} +${fmt(amount)}円`);
  },

  // 支払い。足りない場合は建物を半値で売却して捻出。それでも足りなければ破産。
  charge(pi, amount, toPi, reason) {
    const p = this.players[pi];
    if (p.cash < amount) {
      this.liquidate(pi, amount);
    }
    if (p.cash < amount) {
      this.bankrupt(pi, toPi);
      return;
    }
    p.cash -= amount;
    this.log(`${p.name}: ${reason} −${fmt(amount)}円`);
    if (toPi !== null && toPi !== undefined && toPi >= 0) {
      this.players[toPi].cash += amount;
    }
  },

  // 建物を高い方から半値で売却し、target を超えるまで
  liquidate(pi, target) {
    const p = this.players[pi];
    let guard = 0;
    while (p.cash < target && guard < 100) {
      let sold = false;
      for (let i = 35; i >= 0; i--) {
        if (this.ownership[i] === pi && this.buildings[i] > 0) {
          const info = propertyInfo(i);
          const gain = Math.floor(info.house / 2);
          this.buildings[i] -= 1;
          p.cash += gain;
          this.log(`${p.name}: ${info.name} の建物を売却 +${fmt(gain)}円`);
          sold = true;
          break;
        }
      }
      if (!sold) break;
      guard++;
    }
  },

  bankrupt(pi, toPi) {
    const p = this.players[pi];
    p.bankrupt = true;
    this.over = true;
    this.winner = (toPi !== null && toPi !== undefined && toPi >= 0) ? toPi : (pi === 0 ? 1 : 0);
    this.log(`${p.name} は破産!`);
    this.log(`${this.players[this.winner].name} の勝ち! 🎉`);
  },

  // ---- ダイス ----
  rollDice() {
    const d1 = 1 + Math.floor(Math.random() * 6);
    const d2 = 1 + Math.floor(Math.random() * 6);
    return { d1, d2, total: d1 + d2, doubles: d1 === d2 };
  },

  // ---- 移動(給料日の通過で給料を受け取る)----
  move(pi, steps) {
    const p = this.players[pi];
    const old = p.pos;
    p.pos = (old + steps) % 36;
    if (old + steps >= 36) {
      p.cash += SALARY;
      this.log(`${p.name}: 給料日を通過! +${fmt(SALARY)}円`);
    }
    this.log(`${p.name} は ${steps} マス進んだ`);
  },

  // ---- ターン: サイコロを振る ----
  // 返り値: { type, dice, doubles, ... }
  roll(pi) {
    const p = this.players[pi];
    if (this.over || p.bankrupt) return null;

    const { d1, d2, total, doubles } = this.rollDice();
    const dice = { d1, d2, total, doubles };

    // 刑務所にいる場合: ダブルが出れば出所、出なければここでターン終了
    if (p.inJail) {
      if (doubles) {
        p.inJail = false;
        this.log(`${p.name}: ダブル出た! 刑務所を出た!`);
        this.move(pi, total);
        const result = this.resolveSpace(pi, total);
        result.dice = dice;
        result.doubles = doubles;
        return result;
      } else {
        this.log(`${p.name}: ダブル出ず... 刑務所で待つ`);
        return { type: 'jail-stay', dice, doubles };
      }
    }

    // 3回連続ダブルは刑務所
    if (doubles) {
      this.doubles++;
      if (this.doubles >= 3) {
        this.log(`${p.name}: ダブル3連続! 交通違反で刑務所へ!`);
        this.sendToJail(pi);
        return { type: 'jail', dice, doubles };
      }
    } else {
      this.doubles = 0;
    }

    this.move(pi, total);
    const result = this.resolveSpace(pi, total);
    result.dice = dice;
    result.doubles = doubles;
    return result;
  },

  // ---- マスの効果を解決 ----
  // depth: ラッキースポットの連鎖防止ための再帰深度
  resolveSpace(pi, steps, depth) {
    const p = this.players[pi];
    const s = BOARD[p.pos];
    if (depth === undefined) depth = 0;

    if (s.type === 'corner') {
      if (s.corner === 'start') {
        // 通過で給料は受け取り済み(move で処理)。ここではメッセージのみ。
        return { type: 'salary' };
      }
      if (s.corner === 'tax') {
        this.charge(pi, TAX, null, '税務署: 税金を払った');
        return { type: 'tax' };
      }
      if (s.corner === 'goto') {
        this.log(`${p.name}: 大発明! 刑務所へ連行!`);
        this.sendToJail(pi);
        return { type: 'jail' };
      }
      // 刑務所(見学中)は何も起きない
      return { type: 'jail-visit' };
    }

    if (s.type === 'lucky') {
      return this.drawCard(pi, depth);
    }

    if (s.type === 'prop') {
      const owner = this.ownership[p.pos];
      if (owner === -1) {
        this.pendingBuy = { spaceIdx: p.pos, pi };
        return { type: 'buy', spaceIdx: p.pos };
      }
      if (owner === pi) {
        return { type: 'owned' };
      }
      // 家賃を払う
      const g = GROUPS[s.group];
      const level = this.buildings[p.pos]; // 0..5
      let rent = computeRent(g.prices[s.idx], level);
      // グループ独占(家なし)なら家賃2倍
      const hasMonopoly = groupSpots(s.group).every(i => this.ownership[i] === pi);
      if (level === 0 && hasMonopoly) rent *= 2;
      this.charge(pi, rent, owner, `${g.spots[s.idx]} の家賃`);
      return { type: 'rent', amount: rent };
    }
    return { type: 'none' };
  },

  // ---- ラッキースポット ----
  drawCard(pi, depth) {
    if (depth === undefined) depth = 0;
    const card = LUCKY_CARDS[Math.floor(Math.random() * LUCKY_CARDS.length)];
    this.log(`🎁 ラッキースポット: ${card.text.replace('\n', ' ')}`);

    if (card.money !== undefined) {
      if (card.money >= 0) {
        this.addMoney(pi, card.money, 'ラッキースポット');
      } else {
        this.charge(pi, -card.money, null, 'ラッキースポット');
      }
    }

    if (card.move !== undefined && depth < 3) {
      const p = this.players[pi];
      if (card.move === 'forward3') {
        const old = p.pos;
        p.pos = (old + 3) % 36;
        if (old + 3 >= 36) {
          p.cash += SALARY;
          this.log(`${p.name}: 給料日を通過! +${fmt(SALARY)}円`);
        }
        this.log(`${p.name} は 3マス進んだ`);
        return this.resolveSpace(pi, 3, depth + 1);
      } else {
        p.pos = card.move;
        if (card.move === 0) {
          p.cash += SALARY;
          this.log(`${p.name}: 給料日! +${fmt(SALARY)}円`);
        }
        return this.resolveSpace(pi, 0, depth + 1);
      }
    }
    return { type: 'card', card };
  },

  // ---- 行動: 購入 ----
  buy(pi) {
    if (!this.pendingBuy || this.pendingBuy.pi !== pi) return false;
    const { spaceIdx } = this.pendingBuy;
    const info = propertyInfo(spaceIdx);
    const p = this.players[pi];
    if (p.cash < info.price) return false;
    p.cash -= info.price;
    this.ownership[spaceIdx] = pi;
    this.pendingBuy = null;
    this.log(`${p.name}: ${info.name} を ${fmt(info.price)}円 で購入!`);
    return true;
  },

  passBuy(pi) {
    if (!this.pendingBuy || this.pendingBuy.pi !== pi) return;
    this.log(`${this.players[pi].name}: ${propertyInfo(this.pendingBuy.spaceIdx).name} を見送った`);
    this.pendingBuy = null;
  },

  // ---- 行動: 建設 ----
  canBuild(pi, spaceIdx) {
    const s = BOARD[spaceIdx];
    if (!s || s.type !== 'prop') return false;
    if (this.ownership[spaceIdx] !== pi) return false;
    if (this.buildings[spaceIdx] >= 5) return false; // 最大=ホテル
    // グループ独占していること
    return groupSpots(s.group).every(i => this.ownership[i] === pi);
  },

  build(pi, spaceIdx) {
    if (!this.canBuild(pi, spaceIdx)) return false;
    const info = propertyInfo(spaceIdx);
    const p = this.players[pi];
    if (p.cash < info.house) return false;
    p.cash -= info.house;
    this.buildings[spaceIdx] += 1;
    const label = this.buildings[spaceIdx] === 5 ? 'ホテル' : '家';
    this.log(`${p.name}: ${info.name} に${label}を建設 −${fmt(info.house)}円`);
    return true;
  },

  sellBuilding(pi, spaceIdx) {
    if (this.ownership[spaceIdx] !== pi || this.buildings[spaceIdx] <= 0) return false;
    const info = propertyInfo(spaceIdx);
    this.buildings[spaceIdx] -= 1;
    const gain = Math.floor(info.house / 2);
    this.players[pi].cash += gain;
    this.log(`${this.players[pi].name}: ${info.name} の建物を売却 +${fmt(gain)}円`);
    return true;
  },

  // ---- 刑務所 ----
  sendToJail(pi) {
    const p = this.players[pi];
    p.pos = JAIL_POS;
    p.inJail = true;
    this.doubles = 0;
  },

  payBail(pi) {
    const p = this.players[pi];
    if (!p.inJail) return false;
    if (p.cash < BAIL) return false;
    p.cash -= BAIL;
    p.inJail = false;
    this.log(`${p.name}: 保釈金 ${fmt(BAIL)}円 を払って出所!`);
    return true;
  },

  // ---- ターン終了 ----
  endTurn() {
    if (this.over) return;
    this.current = 1 - this.current;
    this.turnCount++;
    const p = this.cur();
    if (p.inJail) {
      this.log(`${p.name} は刑務所にいる (保釈金 ${fmt(BAIL)}円 or ダブルで出所)`);
    } else {
      this.log(`— ${p.name} のターン —`);
    }
  },
};