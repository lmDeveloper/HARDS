// Smart, active, step-by-step animated AI opponent for Hogwarts vs Beauxbatons
class GameAI {
  constructor(engine, onStepRender, onAnnounce) {
    this.engine = engine;
    this.onStepRender = onStepRender;
    this.onAnnounce = onAnnounce || (() => {});
    this.isRunning = false;
  }

  async playTurn() {
    if (this.isRunning || this.engine.phase !== 'playing' || this.engine.activeSide !== 'ai') return;
    this.isRunning = true;

    const pause = (ms = 750) => new Promise(res => setTimeout(res, ms));
    const aMeta = window.GAME_DATA.FACTION_META[this.engine.aiFaction];

    try {
      this.onAnnounce(`${aMeta.crest} ${aMeta.name} 回合开始（魔力 ${this.engine.players.ai.mana}）`);
      this.onStepRender();
      await pause(650);

      let anyActed = false;
      for (let step = 0; step < 18; step++) {
        if (this.engine.phase !== 'playing' || this.engine.activeSide !== 'ai') break;

        const desc = this._takeBestSingleAction();
        if (!desc) break;

        anyActed = true;
        this.onAnnounce(desc);
        this.onStepRender();
        await pause(780);
      }

      if (!anyActed && this.engine.phase === 'playing') {
        this.onAnnounce(`${aMeta.crest} ${aMeta.name} 蓄力等待（本回合无可用行动）`);
        await pause(600);
      }

      if (this.engine.phase === 'playing' && this.engine.activeSide === 'ai') {
        this.onAnnounce('');
        this.engine.endTurn('ai');
        this.onStepRender();
      }
    } finally {
      this.isRunning = false;
    }
  }

  _getSideUnits(side) {
    const units = [];
    for (let r = 0; r < this.engine.ROWS; r++) {
      for (let c = 0; c < this.engine.COLS; c++) {
        const cell = this.engine.board[r][c];
        if (cell && cell.kind === 'unit' && cell.owner === side) units.push(cell);
      }
    }
    return units;
  }

  _takeBestSingleAction() {
    const ai = this.engine.players.ai;
    const aiUnits = this._getSideUnits('ai');
    const playerUnits = this._getSideUnits('player');
    const playerHQ = this.engine.getHQ('player');

    // 1. ATTACK with any AI unit currently in range (highest priority!)
    for (const u of aiUnits) {
      const targets = this.engine.getValidAttackTargets(u);
      if (targets.length === 0) continue;

      // Priority 1a: Attack Player HQ directly!
      const hqTarget = targets.find(t => t.target.kind === 'hq');
      if (hqTarget) {
        if (this.engine.attackTarget(u, hqTarget.row, hqTarget.col)) {
          return `⚔️ 敌方【${u.name}】直击我方学院！`;
        }
      }

      // Priority 1b: Attack enemy unit (favor kills or safe ranged shots)
      let bestTarget = null;
      let bestScore = -999;
      for (const t of targets) {
        const enemy = t.target;
        let score = 5;
        const effDmg = Math.max(0, u.atk - (enemy.heavyArmor || 0));
        const killsEnemy = effDmg >= enemy.hp;
        const isRangedSafe = u.range >= 2 && Math.max(Math.abs(u.row - enemy.row), Math.abs(u.col - enemy.col)) >= 2;
        const survives = isRangedSafe || u.hp > enemy.atk || (!u.hasAttackedEver && u.keywords.includes('shock'));
        if (killsEnemy) score += 25 + enemy.atk * 2;
        if (survives) score += 12;
        if (enemy.keywords.includes('guard')) score += 6;
        if (enemy.keywords.includes('illusion') && !enemy.illusionUsed) score += 8;
        if (!killsEnemy && !survives) score -= 6;
        if (score > bestScore) {
          bestScore = score;
          bestTarget = t;
        }
      }
      if (bestTarget && bestScore > 0) {
        const tName = bestTarget.target.name;
        if (this.engine.attackTarget(u, bestTarget.row, bestTarget.col)) {
          return `⚔️ 敌方【${u.name}】攻击【${tName}】！`;
        }
      }
    }

    // 2. BEAST TAMING retreat if an AI unit is wounded (<= 2 HP) and can retreat
    for (const u of aiUnits) {
      if (u.hp <= 2 && this.engine.canBeastTame(u)) {
        const slots = this.engine.getBeastTameSlots(u);
        if (slots.length > 0 && this.engine.executeBeastTame(u, slots[0].col)) {
          return `🐾 敌方【${u.name}】发动【驯兽】撤回后排！`;
        }
      }
    }

    // 3. MOVE existing AI units forward BEFORE spending all mana on new deployments!
    // This ensures AI units always advance across the 4x5 board every turn.
    for (const u of aiUnits) {
      const moves = this.engine.getValidMoveSlots(u);
      if (moves.length === 0) continue;

      // Ranged units (range >= 2) are happy once they reach row 1+ with targets; melee already adjacent to Player HQ stays put
      const goalRow = playerHQ ? playerHQ.row : 3;
      const goalCol = playerHQ ? playerHQ.col : 2;
      const curDist = Math.abs(u.row - goalRow) + Math.abs(u.col - goalCol);
      if (curDist <= 1) continue; // already right next to player HQ, save mana for deploying more units!
      if (u.range >= 2 && u.row >= 1 && this.engine.getValidAttackTargets(u).length > 0) continue;

      let bestMove = null;
      let bestScore = -999;
      for (const m of moves) {
        const newDist = Math.abs(m.row - goalRow) + Math.abs(m.col - goalCol);
        let score = (curDist - newDist) * 10; // strong preference for advancing toward player HQ
        if (m.row > u.row) score += 8; // push downward toward player side

        // Bonus if landing here aligns on a straight line (row/col/diag) within range of player HQ or an enemy unit
        const drHQ = Math.abs(m.row - goalRow);
        const dcHQ = Math.abs(m.col - goalCol);
        if ((drHQ === 0 || dcHQ === 0 || drHQ === dcHQ) && Math.max(drHQ, dcHQ) <= u.range) {
          score += 22;
        }
        for (const pe of playerUnits) {
          const dr = Math.abs(m.row - pe.row);
          const dc = Math.abs(m.col - pe.col);
          if ((dr === 0 || dc === 0 || dr === dc) && Math.max(dr, dc) <= u.range) {
            score += 12;
          }
        }
        if (score > bestScore) {
          bestScore = score;
          bestMove = m;
        }
      }

      if (bestMove && bestScore > 0) {
        if (this.engine.moveUnit(u, bestMove.row, bestMove.col)) {
          return `🏃 敌方【${u.name}】推进至 ${bestMove.row + 1}排${bestMove.col + 1}列！`;
        }
      }
    }

    // 4. CAST ORDERS (damage spells, buffs, draw/mana, push/charm, heal)
    for (let i = 0; i < ai.hand.length; i++) {
      const card = ai.hand[i];
      if (card.type !== 'order' || card.cost > ai.mana) continue;

      const targets = this.engine.getValidOrderTargets('ai', card);
      if (card.targetType === 'none') {
        if ((card.effect.type === 'aoeAndHealHQ' || card.effect.type === 'aoeReveal') && playerUnits.length < 1) {
          continue;
        }
        if (this.engine.playOrder('ai', i)) {
          return `✨ 敌方施放指令【${card.name}】！`;
        }
      } else if (targets.length > 0) {
        if (card.targetType === 'enemyUnit') {
          targets.sort((a, b) => (b.target.atk * 2 + b.target.hp) - (a.target.atk * 2 + a.target.hp));
          const tName = targets[0].target.name;
          if (this.engine.playOrder('ai', i, targets[0].row, targets[0].col)) {
            return `✨ 敌方对【${tName}】施放指令【${card.name}】！`;
          }
        } else if (card.targetType === 'friendlyAny' && (card.effect.type === 'heal' || card.effect.type === 'healAndBuff')) {
          const wounded = targets.filter(t => t.target.hp < t.target.maxHp);
          if (wounded.length > 0) {
            wounded.sort((a, b) => (b.target.maxHp - b.target.hp) - (a.target.maxHp - a.target.hp));
            const tName = wounded[0].target.name;
            if (this.engine.playOrder('ai', i, wounded[0].row, wounded[0].col)) {
              return `✨ 敌方对【${tName}】施放【${card.name}】！`;
            }
          }
        } else if (card.targetType === 'friendlyUnit') {
          targets.sort((a, b) => (b.target.atk + b.target.hp) - (a.target.atk + a.target.hp));
          const tName = targets[0].target.name;
          if (this.engine.playOrder('ai', i, targets[0].row, targets[0].col)) {
            return `✨ 敌方用【${card.name}】强化【${tName}】！`;
          }
        }
      }
    }

    // 5. PLAY COUNTERMEASURES (actively set traps when holding one!)
    if (ai.counters.length < 2) {
      const cntIdx = ai.hand.findIndex(c => c.type === 'counter' && c.cost <= ai.mana);
      if (cntIdx !== -1) {
        if (this.engine.playCounter('ai', cntIdx)) {
          return `🔰 敌方暗置了一张【反制咒语】！`;
        }
      }
    }

    // 6. DEPLOY NEW UNITS onto valid slots (support line + HQ adjacent)
    const deploySlots = this.engine.getValidDeploySlots('ai');
    if (deploySlots.length > 0) {
      let bestHandIdx = -1;
      let bestCost = -1;
      for (let i = 0; i < ai.hand.length; i++) {
        const c = ai.hand[i];
        if (c.type === 'unit' && c.cost <= ai.mana && c.cost > bestCost) {
          bestCost = c.cost;
          bestHandIdx = i;
        }
      }
      if (bestHandIdx !== -1) {
        const card = ai.hand[bestHandIdx];
        deploySlots.sort((a, b) => {
          if (card.keywords.includes('guard')) {
            const hq = this.engine.players.ai.hqPos;
            const da = Math.abs(a.row - hq.row) + Math.abs(a.col - hq.col);
            const db = Math.abs(b.row - hq.row) + Math.abs(b.col - hq.col);
            return da - db;
          }
          return b.row - a.row; // prefer forward slot (row 1)
        });
        const slot = deploySlots[0];
        if (this.engine.deployUnit('ai', bestHandIdx, slot.row, slot.col)) {
          return `🎴 敌方部署【${card.name}】至 ${slot.row + 1}排${slot.col + 1}列！`;
        }
      }
    }

    return null;
  }
}

window.GameAI = GameAI;
