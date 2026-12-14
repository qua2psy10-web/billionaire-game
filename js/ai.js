// ============================================================
// ai.js — 機械(CPU)の判断
// ============================================================

const AI = {
  // 購入するかどうか
  shouldBuy(pi) {
    if (!Game.pendingBuy) return false;
    const info = propertyInfo(Game.pendingBuy.spaceIdx);
    const p = Game.players[pi];
    if (p.cash < info.price) return false;

    const gi = info.group;
    const owned = groupSpots(gi).filter(i => Game.ownership[i] === pi).length;

    // グループ独占成立(3マス目)なら絶対買う
    if (owned === 2) return true;
    // 独占に近ければ(2/3)or 余剰資金があれば買う
    if (owned === 1) return p.cash - info.price >= 2000;
    return p.cash - info.price >= 4000;
  },

  // 建設するかどうか(独占グループで、余剰資金があれば建設)
  // 家賃が大きく上昇する「高価格帯の用地」から重点的に建設する
  decideBuilds(pi) {
    const p = Game.players[pi];
    let acted = false;
    let guard = 0;
    while (guard++ < 25) {
      // 建設可能な用地のうち、level が低いもの→同レベルなら高い価格のものを優先
      let best = -1, bestLevel = 99, bestPrice = -1;
      for (let i = 0; i < 36; i++) {
        if (!Game.canBuild(pi, i)) continue;
        const lvl = Game.buildings[i];
        const price = propertyInfo(i).price;
        if (lvl < bestLevel || (lvl === bestLevel && price > bestPrice)) {
          bestLevel = lvl;
          bestPrice = price;
          best = i;
        }
      }
      if (best === -1) break;
      const house = propertyInfo(best).house;
      // 建設後も余剰資金を2,000円以上キープできれば建設
      if (p.cash - house < 2000) break;
      Game.build(pi, best);
      acted = true;
    }
    return acted;
  },

  // 保釈金を払うかどうか
  shouldPayBail(pi) {
    const p = Game.players[pi];
    // 資金に余裕があれば即出所
    return p.cash >= 12000;
  },
};