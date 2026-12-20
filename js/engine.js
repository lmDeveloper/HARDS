// Core 4x5 Grid Rules Engine for Harry Potter: Hogwarts vs Beauxbatons (KARDS-inspired)
// Board rows:
//   Row 0: Enemy Support Line (敌方支援线)
//   Row 1: Enemy Frontline    (敌方前线)
//   Row 2: Player Frontline   (我方前线)
//   Row 3: Player Support Line(我方支援线)
// Columns: 0..4 (5 columns per row)

class GameEngine {
  constructor(playerFaction, opts = {}) {
    this.ROWS = 4;
    this.COLS = 5;
    this.MAX_HAND = 9;
    this.MAX_MANA = 99;

    this.mode = opts.mode || 'pve'; // 'pve' | 'pvp'
    this.localRole = opts.localRole || 'host'; // 'host' (first) | 'guest' (second)
    this.firstSide = (this.mode === 'pvp' && this.localRole === 'guest') ? 'ai' : 'player';
    this.seed = opts.seed || Math.floor(Math.random() * 2147483640);
    this._matchRng = this._makeRng(this.seed ^ 0x333333);

    this.playerFaction = playerFaction;
    this.aiFaction = playerFaction === 'hogwarts' ? 'beauxbatons' : 'hogwarts';

    // Grid cells: null | { kind: 'hq', owner, faction, hp, maxHp, row, col } | { kind: 'unit', ... }
    this.board = Array.from({ length: this.ROWS }, () => Array(this.COLS).fill(null));

    this.players = {
      player: this._createPlayerState('player', this.playerFaction),
      ai: this._createPlayerState('ai', this.aiFaction)
    };

    this.phase = 'setup_hq'; // 'setup_hq' | 'playing' | 'gameover'
    this.activeSide = this.firstSide;
    this.turnNumber = 0;
    this.winner = null;
    this.logs = [];
    this.graveyard = []; // All destroyed units, cast orders, and triggered countermeasures with actual effects
    this.eventListeners = [];
    this.nextInstanceId = 1;
  }

  _makeRng(seed) {
    let a = seed >>> 0;
    return () => {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  _createPlayerState(side, faction) {
    const factionSalt = faction === 'hogwarts' ? 0x111111 : 0x222222;
    const rng = this._makeRng(this.seed ^ factionSalt);
    const deck = this._shuffle(window.GAME_DATA.buildDeck(faction), rng);
    return {
      side,
      faction,
      deck,
      hand: [],
      counters: [], // active hidden countermeasures
      mana: 0,
      maxMana: 0,
      hqPos: null,
      freeOpNext: false // e.g., Felix Felicis
    };
  }

  _shuffle(arr, rng = Math.random) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  onEvent(cb) {
    this.eventListeners.push(cb);
  }

  emit(type, payload = {}) {
    for (const cb of this.eventListeners) cb(type, payload);
  }

  log(msg, tone = 'info') {
    this.logs.unshift({ turn: this.turnNumber, msg, tone, ts: Date.now() });
    if (this.logs.length > 60) this.logs.pop();
    this.emit('log', { msg, tone });
  }

  recordGraveyard(entry) {
    this.graveyard.unshift({
      turn: this.turnNumber,
      ts: Date.now(),
      ...entry
    });
  }

  getOpponent(side) {
    return side === 'player' ? 'ai' : 'player';
  }

  getSupportRow(side) {
    return side === 'player' ? 3 : 0;
  }

  getTerritoryRows(side) {
    return side === 'player' ? [2, 3] : [0, 1];
  }

  getEnemyFrontRow(side) {
    return side === 'player' ? 1 : 2;
  }

  getHQ(side) {
    const pos = this.players[side].hqPos;
    if (!pos) return null;
    return this.board[pos.row][pos.col];
  }

  // ==================== Setup Phase: Free HQ Placement in Bottom 2 Rows ====================
  getValidHQSlots(side) {
    const rows = this.getTerritoryRows(side);
    const slots = [];
    for (const r of rows) {
      for (let c = 0; c < this.COLS; c++) {
        if (!this.board[r][c]) slots.push({ row: r, col: c });
      }
    }
    return slots;
  }

  placeHQ(side, row, col) {
    if (this.phase !== 'setup_hq') return false;
    const validRows = this.getTerritoryRows(side);
    if (!validRows.includes(row) || col < 0 || col >= this.COLS || this.board[row][col]) return false;

    const meta = window.GAME_DATA.FACTION_META[this.players[side].faction];
    this.board[row][col] = {
      kind: 'hq',
      instanceId: `hq_${side}`,
      owner: side,
      faction: this.players[side].faction,
      name: meta.hqName,
      hp: 20,
      maxHp: 20,
      row,
      col
    };
    this.players[side].hqPos = { row, col };

    // In PVE mode, AI immediately places its HQ after player places theirs.
    // In PVP mode, we wait for the remote opponent's placeHQ message!
    if (this.mode === 'pve' && side === 'player' && !this.players.ai.hqPos) {
      const aiRow = Math.random() < 0.72 ? 0 : 1;
      const aiCols = [1, 2, 3, 0, 4];
      const aiCol = aiCols[Math.floor(Math.random() * 3)];
      this.placeHQ('ai', aiRow, aiCol);
    }

    if (this.phase === 'setup_hq' && this.players.player.hqPos && this.players.ai.hqPos) {
      this._startMatch();
    }
    return true;
  }

  _startMatch() {
    this.phase = 'playing';
    this.turnNumber = 0;
    const secondSide = this.getOpponent(this.firstSide);
    // First player draws 3 initial cards, second player draws 4 initial cards
    for (let i = 0; i < 3; i++) this.drawCard(this.firstSide, true);
    for (let i = 0; i < 4; i++) this.drawCard(secondSide, true);

    const firstName = window.GAME_DATA.FACTION_META[this.players[this.firstSide].faction].name;
    this.log(`决斗开始！${firstName}先手（起手3张），后手起手4张。`, 'system');
    this.startTurn(this.firstSide);
  }

  // ==================== Turn Management ====================
  startTurn(side) {
    if (this.phase !== 'playing') return;
    this.activeSide = side;
    if (side === this.firstSide) this.turnNumber += 1;

    const p = this.players[side];
    p.maxMana = Math.min(this.MAX_MANA, p.maxMana + 1);
    p.mana = p.maxMana;
    p.freeOpNext = false;

    // Reset all friendly units for the new turn
    for (let r = 0; r < this.ROWS; r++) {
      for (let c = 0; c < this.COLS; c++) {
        const cell = this.board[r][c];
        if (cell && cell.kind === 'unit' && cell.owner === side) {
          cell.movedThisTurn = false;
          cell.attacksThisTurn = 0;
          cell.beastTamedThisTurn = false;
          cell.deployedThisTurn = false;
          cell.tempOpCost = null;

          // Clear temporary debuffs that expire at owner's turn start/end
          if (cell.stunnedTurns > 0) {
            cell.stunnedTurns -= 1;
            cell.cannotActThisTurn = true;
          } else {
            cell.cannotActThisTurn = false;
          }
          if (cell.cannotMoveTurns > 0) {
            cell.cannotMoveTurns -= 1;
            cell.cannotMoveThisTurn = true;
          } else {
            cell.cannotMoveThisTurn = false;
          }
          if (cell.cannotAttackTurns > 0) {
            cell.cannotAttackTurns -= 1;
            cell.cannotAttackThisTurn = true;
          } else {
            cell.cannotAttackThisTurn = false;
          }
          if (cell.tempAtkDebuff) {
            cell.atk = Math.max(0, cell.atk - cell.tempAtkDebuff);
            cell.tempAtkDebuff = 0;
          }
        }
      }
    }

    // Draw 1 card at the start of every turn
    this.drawCard(side);

    const label = side === 'player' ? '我方回合' : '敌方回合';
    this.log(`--- 第 ${this.turnNumber} 回合 · ${label}（魔力 ${p.mana}/${p.maxMana}）---`, 'turn');
    this.emit('turnStart', { side, turn: this.turnNumber });
  }

  endTurn(side) {
    if (this.phase !== 'playing' || this.activeSide !== side) return false;
    const next = this.getOpponent(side);
    this.startTurn(next);
    return true;
  }

  drawCard(side, silent = false) {
    const p = this.players[side];
    if (p.deck.length === 0) {
      // Fatigue damage
      const hq = this.getHQ(side);
      if (hq) {
        hq.hp -= 1;
        this.log(`${side === 'player' ? '我方' : '敌方'}牌库已空，学院承受 1 点疲劳伤害！`, 'damage');
        this._checkWin();
      }
      return null;
    }
    const card = p.deck.pop();
    if (p.hand.length >= this.MAX_HAND) {
      if (!silent) this.log(`${side === 'player' ? '我方' : '敌方'}手牌已满，【${card.name}】逸散了。`, 'warn');
      return null;
    }
    p.hand.push(card);
    if (!silent) this.emit('draw', { side, card });
    return card;
  }

  // ==================== Deployment Slots ====================
  // Support line (row 3 for player, row 0 for AI) + orthogonally adjacent to own HQ
  getValidDeploySlots(side) {
    const supportRow = this.getSupportRow(side);
    const hq = this.players[side].hqPos;
    const seen = new Set();
    const slots = [];

    const addIfValid = (r, c) => {
      if (r < 0 || r >= this.ROWS || c < 0 || c >= this.COLS) return;
      if (this.board[r][c] !== null) return;
      const key = `${r},${c}`;
      if (!seen.has(key)) {
        seen.add(key);
        slots.push({ row: r, col: c });
      }
    };

    // Entire support line
    for (let c = 0; c < this.COLS; c++) {
      addIfValid(supportRow, c);
    }

    // Cells adjacent to School HQ (orthogonal + diagonal adjacent? Let's include 4 orthogonal neighbors)
    if (hq) {
      addIfValid(hq.row - 1, hq.col);
      addIfValid(hq.row + 1, hq.col);
      addIfValid(hq.row, hq.col - 1);
      addIfValid(hq.row, hq.col + 1);
    }
    return slots;
  }

  canDeploy(side, handIndex, row, col) {
    if (this.phase !== 'playing' || this.activeSide !== side) return false;
    const p = this.players[side];
    const card = p.hand[handIndex];
    if (!card || card.type !== 'unit') return false;
    if (p.mana < card.cost) return false;
    return this.getValidDeploySlots(side).some(s => s.row === row && s.col === col);
  }

  deployUnit(side, handIndex, row, col) {
    if (!this.canDeploy(side, handIndex, row, col)) return false;
    const p = this.players[side];
    const card = p.hand.splice(handIndex, 1)[0];
    p.mana -= card.cost;

    const unit = {
      kind: 'unit',
      instanceId: `u_${this.nextInstanceId++}`,
      cardId: card.id,
      owner: side,
      faction: card.faction,
      name: card.name,
      enName: card.enName,
      role: card.role,
      portrait: card.portrait,
      cutout: card.cutout || card.portrait.replace('assets/portraits/', 'assets/portraits_cutout/').replace(/\.jpe?g$/i, '.png'),
      cost: card.cost,
      opCost: card.opCost,
      tempOpCost: null,
      atk: card.atk,
      baseAtk: card.atk,
      hp: card.hp,
      maxHp: card.hp,
      range: card.range,
      keywords: [...card.keywords],
      heavyArmor: card.heavyArmor || 0,
      onDeath: card.onDeath || null,
      quote: card.quote || '',
      voicePitch: card.voicePitch || 1.0,
      voiceRate: card.voiceRate || 1.0,
      skillText: card.skillText,
      row,
      col,
      deployedThisTurn: true,
      movedThisTurn: false,
      attacksThisTurn: 0,
      hasAttackedEver: false,
      beastTamedThisTurn: false,
      illusionUsed: false,
      veteranUpgraded: false,
      stunnedTurns: 0,
      cannotActThisTurn: false,
      cannotMoveTurns: 0,
      cannotMoveThisTurn: false,
      cannotAttackTurns: 0,
      cannotAttackThisTurn: false,
      tempAtkDebuff: 0
    };

    this.board[row][col] = unit;
    this.log(`${side === 'player' ? '我方' : '敌方'}部署【${unit.name}】(${unit.atk}/${unit.hp}) 至 (${row + 1}排${col + 1}列)。`, 'deploy');
    this.emit('deploy', { side, unit });

    // On-deploy character skills
    if (card.onDeploy) {
      this._resolveUnitDeploySkill(side, unit, card.onDeploy);
    }

    // Trigger enemy countermeasure: onEnemyDeploy
    this._checkCountermeasures(this.getOpponent(side), 'onEnemyDeploy', { unit, actingSide: side });
    this._checkWin();
    return true;
  }

  // ==================== Unit Action Cost Helper ====================
  getEffectiveOpCost(unit) {
    if (this.players[unit.owner].freeOpNext) return 0;
    if (unit.tempOpCost !== null && unit.tempOpCost !== undefined) return unit.tempOpCost;
    return unit.opCost;
  }

  canUnitActBase(unit) {
    if (!unit || unit.kind !== 'unit') return false;
    if (unit.owner !== this.activeSide) return false;
    if (unit.cannotActThisTurn) return false;
    if (unit.deployedThisTurn && !unit.keywords.includes('blitz')) return false;
    return true;
  }

  // ==================== Movement (Orthogonal only, no diagonals, no turning) ====================
  getValidMoveSlots(unit) {
    if (!this.canUnitActBase(unit)) return [];
    if (unit.movedThisTurn || unit.cannotMoveThisTurn) return [];
    const cost = this.getEffectiveOpCost(unit);
    if (this.players[unit.owner].mana < cost) return [];

    const maxSteps = unit.keywords.includes('flying') ? 2 : 1;
    const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]]; // strictly orthogonal (横竖走, 不能斜走, 不能拐弯)
    const slots = [];

    for (const [dr, dc] of dirs) {
      for (let step = 1; step <= maxSteps; step++) {
        const nr = unit.row + dr * step;
        const nc = unit.col + dc * step;
        if (nr < 0 || nr >= this.ROWS || nc < 0 || nc >= this.COLS) break;
        if (this.board[nr][nc] === null) {
          slots.push({ row: nr, col: nc });
        } else {
          // Flying can fly OVER a unit at step 1 to land at step 2; non-flying stops
          if (!unit.keywords.includes('flying')) break;
        }
      }
    }
    return slots;
  }

  moveUnit(unit, toRow, toCol) {
    const valid = this.getValidMoveSlots(unit);
    if (!valid.some(s => s.row === toRow && s.col === toCol)) return false;

    const p = this.players[unit.owner];
    const cost = this.getEffectiveOpCost(unit);
    p.mana -= cost;
    if (p.freeOpNext) p.freeOpNext = false;

    const fromRow = unit.row;
    const fromCol = unit.col;
    this.board[fromRow][fromCol] = null;
    this.board[toRow][toCol] = unit;
    unit.row = toRow;
    unit.col = toCol;
    unit.movedThisTurn = true;

    // Moving breaks Smokescreen
    this._breakSmokescreen(unit);

    this.log(`${unit.owner === 'player' ? '我方' : '敌方'}【${unit.name}】移动至 (${toRow + 1}排${toCol + 1}列)。`, 'move');
    this.emit('move', { unit, fromRow, fromCol, toRow, toCol });

    // Check enemy countermeasure: onEnemyMove (e.g. Impedimenta)
    const blocked = this._checkCountermeasures(this.getOpponent(unit.owner), 'onEnemyMove', {
      unit, fromRow, fromCol, toRow, toCol, actingSide: unit.owner
    });

    if (!blocked) {
      // Veteran check when entering enemy frontline
      const enemyFront = this.getEnemyFrontRow(unit.owner);
      if (unit.keywords.includes('veteran') && !unit.veteranUpgraded && (toRow === enemyFront || toRow === this.getSupportRow(this.getOpponent(unit.owner)))) {
        this._triggerVeteran(unit);
      }
    }
    return true;
  }

  // ==================== Beast Taming (驯兽: Once per turn free retreat to support line) ====================
  canBeastTame(unit) {
    if (!unit || unit.kind !== 'unit') return false;
    if (unit.owner !== this.activeSide) return false;
    if (!unit.keywords.includes('beastTaming')) return false;
    if (unit.beastTamedThisTurn || unit.cannotActThisTurn) return false;
    const supportRow = this.getSupportRow(unit.owner);
    if (unit.row === supportRow) return false; // already on support line
    return this.getBeastTameSlots(unit).length > 0;
  }

  getBeastTameSlots(unit) {
    const supportRow = this.getSupportRow(unit.owner);
    const slots = [];
    for (let c = 0; c < this.COLS; c++) {
      if (this.board[supportRow][c] === null) slots.push({ row: supportRow, col: c });
    }
    return slots;
  }

  executeBeastTame(unit, toCol) {
    if (!this.canBeastTame(unit)) return false;
    const supportRow = this.getSupportRow(unit.owner);
    if (this.board[supportRow][toCol] !== null) return false;

    const fromRow = unit.row;
    const fromCol = unit.col;
    this.board[fromRow][fromCol] = null;
    this.board[supportRow][toCol] = unit;
    unit.row = supportRow;
    unit.col = toCol;
    unit.beastTamedThisTurn = true;

    this.log(`🐾【${unit.name}】发动【驯兽】，敏捷撤回己方支援线 (${supportRow + 1}排${toCol + 1}列)！`, 'effect');
    this.emit('beastTame', { unit, fromRow, fromCol, toRow: supportRow, toCol });
    return true;
  }

  // ==================== Attack (8-direction straight line, no turning, range-based) ====================
  _isAdjacentGuardProtecting(target) {
    // Check if any enemy unit (same owner as target) with Guard is orthogonally adjacent to target
    const owner = target.owner;
    const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    for (const [dr, dc] of dirs) {
      const nr = target.row + dr;
      const nc = target.col + dc;
      if (nr < 0 || nr >= this.ROWS || nc < 0 || nc >= this.COLS) continue;
      const neighbor = this.board[nr][nc];
      if (neighbor && neighbor.kind === 'unit' && neighbor.owner === owner && neighbor.keywords.includes('guard')) {
        return true;
      }
    }
    return false;
  }

  getValidAttackTargets(unit) {
    if (!this.canUnitActBase(unit)) return [];
    if (unit.cannotAttackThisTurn) return [];
    const maxAttacks = unit.keywords.includes('fury') ? 2 : 1;
    if (unit.attacksThisTurn >= maxAttacks) return [];
    const cost = this.getEffectiveOpCost(unit);
    if (this.players[unit.owner].mana < cost) return [];

    const enemySide = this.getOpponent(unit.owner);
    const dirs = [
      [-1, 0], [1, 0], [0, -1], [0, 1],
      [-1, -1], [-1, 1], [1, -1], [1, 1] // 8 straight lines (横竖斜直打, 不能拐弯)
    ];

    const candidates = [];
    for (const [dr, dc] of dirs) {
      for (let dist = 1; dist <= unit.range; dist++) {
        const nr = unit.row + dr * dist;
        const nc = unit.col + dc * dist;
        if (nr < 0 || nr >= this.ROWS || nc < 0 || nc >= this.COLS) break;
        const cell = this.board[nr][nc];
        if (cell && cell.owner === enemySide) {
          // Cannot target Smokescreen units
          if (cell.kind === 'unit' && cell.keywords.includes('smokescreen')) {
            continue;
          }
          // Guard rule for melee (range 1): if target is not Guard itself, and an adjacent Guard exists, blocked!
          if (unit.range === 1) {
            const isSelfGuard = cell.kind === 'unit' && cell.keywords.includes('guard');
            if (!isSelfGuard && this._isAdjacentGuardProtecting(cell)) {
              continue;
            }
          }
          candidates.push({ row: nr, col: nc, target: cell });
        }
      }
    }
    return candidates;
  }

  attackTarget(unit, targetRow, targetCol) {
    const valid = this.getValidAttackTargets(unit);
    const hit = valid.find(v => v.row === targetRow && v.col === targetCol);
    if (!hit) return false;

    const p = this.players[unit.owner];
    const cost = this.getEffectiveOpCost(unit);
    p.mana -= cost;
    if (p.freeOpNext) p.freeOpNext = false;

    unit.attacksThisTurn += 1;
    this._breakSmokescreen(unit);

    const target = hit.target;
    this.emit('attackAnim', { fromRow: unit.row, fromCol: unit.col, toRow: targetRow, toCol: targetCol, owner: unit.owner });

    // Check enemy countermeasure: onEnemyAttack
    const negated = this._checkCountermeasures(this.getOpponent(unit.owner), 'onEnemyAttack', {
      attacker: unit, target, actingSide: unit.owner
    });
    if (negated) {
      unit.hasAttackedEver = true;
      this._checkWin();
      return true;
    }

    const isFirstAttack = !unit.hasAttackedEver;
    unit.hasAttackedEver = true;

    const isRangedNoRetaliation = unit.range >= 2 && Math.max(Math.abs(unit.row - target.row), Math.abs(unit.col - target.col)) >= 2;
    const shockNegates = isFirstAttack && unit.keywords.includes('shock');

    if (target.kind === 'hq') {
      const dmg = Math.max(0, unit.atk);
      target.hp -= dmg;
      this.log(`⚔️【${unit.name}】直击【${target.name}】，造成 ${dmg} 点伤害！`, 'damage');
      this.emit('damage', { row: target.row, col: target.col, amount: dmg });
    } else {
      // Unit vs Unit combat
      const defenderAmbush = target.keywords.includes('ambush') && !isRangedNoRetaliation && !shockNegates;

      if (defenderAmbush) {
        // Ambush: defender strikes FIRST
        const retDmg = this._applyDamageToUnit(unit, target.atk, target);
        this.log(`🗡️【${target.name}】触发【伏击】先手反击，对【${unit.name}】造成 ${retDmg} 点伤害！`, 'warn');
        if (unit.hp <= 0) {
          this._destroyUnit(unit, target);
          this._checkWin();
          return true;
        }
        // Attacker survived ambush, deals damage
        const atkDmg = this._applyDamageToUnit(target, unit.atk, unit);
        this.log(`⚔️【${unit.name}】反攻【${target.name}】，造成 ${atkDmg} 点伤害。`, 'damage');
        if (target.hp <= 0) this._destroyUnit(target, unit);
      } else {
        // Simultaneous combat
        const atkDmg = this._applyDamageToUnit(target, unit.atk, unit);
        let retDmg = 0;
        const canRetaliate = !isRangedNoRetaliation && !shockNegates;
        if (canRetaliate) {
          retDmg = this._applyDamageToUnit(unit, target.atk, target);
        }
        const extraNote = shockNegates ? '（震慑免反击）' : (isRangedNoRetaliation ? '（远程无反击）' : `，受到 ${retDmg} 点反击`);
        this.log(`⚔️【${unit.name}】攻击【${target.name}】造成 ${atkDmg} 点伤害${extraNote}。`, 'damage');

        if (target.hp <= 0) this._destroyUnit(target, unit);
        if (unit.hp <= 0) this._destroyUnit(unit, target);
      }
    }

    // Veteran upgrade if survived attack
    if (unit.hp > 0 && unit.keywords.includes('veteran') && !unit.veteranUpgraded) {
      this._triggerVeteran(unit);
    }

    this._checkWin();
    return true;
  }

  _applyDamageToUnit(unit, rawDamage, source = null) {
    const armor = unit.heavyArmor || 0;
    const dmg = Math.max(0, rawDamage - armor);
    unit.hp -= dmg;
    this.emit('damage', { row: unit.row, col: unit.col, amount: dmg });
    return dmg;
  }

  _destroyUnit(unit, killer = null) {
    if (this.board[unit.row] && this.board[unit.row][unit.col] === unit) {
      this.board[unit.row][unit.col] = null;
      this.log(`✨【${unit.name}】化作星光退场了！`, 'death');
      this.emit('death', { unit });

      const killerText = killer ? `被【${killer.name}】击败退场` : '受魔法伤害退场';
      const deathSkillNote = unit.onDeath ? `；并触发退场技能：${unit.skillText}` : '';
      this.recordGraveyard({
        kind: 'unit',
        owner: unit.owner,
        faction: unit.faction,
        name: unit.name,
        portrait: unit.portrait,
        cost: unit.cost,
        atk: unit.baseAtk,
        hp: unit.maxHp,
        skillText: unit.skillText,
        outcome: `${killerText}${deathSkillNote}`
      });

      // On-death character skill (亡语)
      if (unit.onDeath) {
        this._resolveUnitDeathSkill(unit.owner, unit, unit.onDeath);
      }

      // Trigger countermeasure if killed during opponent's turn
      if (this.activeSide !== unit.owner) {
        this._checkCountermeasures(unit.owner, 'onFriendlyDeath', { deadUnit: unit, killer, actingSide: this.activeSide });
      }
    }
  }

  _resolveUnitDeploySkill(side, unit, eff) {
    const enemySide = this.getOpponent(side);
    switch (eff.type) {
      case 'draw':
        for (let i = 0; i < eff.amount; i++) this.drawCard(side);
        this.log(`✨【${unit.name}】登场技能：抽 ${eff.amount} 张牌！`, 'effect');
        break;
      case 'drawAndMana':
        for (let i = 0; i < eff.draw; i++) this.drawCard(side);
        this.players[side].mana = Math.min(this.MAX_MANA, this.players[side].mana + eff.mana);
        this.log(`✨【${unit.name}】登场技能：抽 ${eff.draw} 张牌并回复 ${eff.mana} 点魔力！`, 'effect');
        break;
      case 'healHQ': {
        const hq = this.getHQ(side);
        if (hq) {
          hq.hp = Math.min(hq.maxHp, hq.hp + eff.amount);
          this.emit('heal', { row: hq.row, col: hq.col, amount: eff.amount });
          this.log(`✨【${unit.name}】登场技能：己方学院恢复 ${eff.amount} 点生命！`, 'heal');
        }
        break;
      }
      case 'buffAdjacent': {
        const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
        let count = 0;
        for (const [dr, dc] of dirs) {
          const nr = unit.row + dr, nc = unit.col + dc;
          if (nr < 0 || nr >= this.ROWS || nc < 0 || nc >= this.COLS) continue;
          const nb = this.board[nr][nc];
          if (nb && nb.kind === 'unit' && nb.owner === side) {
            nb.atk += eff.atk || 0;
            nb.hp += eff.hp || 0;
            nb.maxHp += eff.hp || 0;
            this.emit('buff', { row: nr, col: nc, text: `+${eff.atk || 0}/+${eff.hp || 0}` });
            count++;
          }
        }
        if (count > 0) this.log(`✨【${unit.name}】登场技能：鼓舞了 ${count} 名相邻友军！`, 'effect');
        break;
      }
      case 'buffRandomFriendly': {
        const allies = [];
        for (let r = 0; r < this.ROWS; r++)
          for (let c = 0; c < this.COLS; c++) {
            const cell = this.board[r][c];
            if (cell && cell.kind === 'unit' && cell.owner === side && cell !== unit) allies.push(cell);
          }
        if (allies.length > 0) {
          allies.sort((a, b) => a.cardId.localeCompare(b.cardId));
          const t = allies[Math.floor(this._matchRng() * allies.length)];
          t.atk += eff.atk || 0;
          t.hp += eff.hp || 0;
          t.maxHp += eff.hp || 0;
          this.emit('buff', { row: t.row, col: t.col, text: `+${eff.atk}/+${eff.hp}` });
          this.log(`✨【${unit.name}】登场技能：强化【${t.name}】+${eff.atk}/+${eff.hp}！`, 'effect');
        }
        break;
      }
      case 'revealEnemies': {
        for (let r = 0; r < this.ROWS; r++)
          for (let c = 0; c < this.COLS; c++) {
            const cell = this.board[r][c];
            if (cell && cell.kind === 'unit' && cell.owner === enemySide) this._breakSmokescreen(cell);
          }
        this.log(`✨【${unit.name}】登场技能：破除敌方全场烟幕！`, 'effect');
        break;
      }
      case 'damageRandomEnemy': {
        const enemies = [];
        for (let r = 0; r < this.ROWS; r++)
          for (let c = 0; c < this.COLS; c++) {
            const cell = this.board[r][c];
            if (cell && cell.kind === 'unit' && cell.owner === enemySide) enemies.push(cell);
          }
        if (enemies.length > 0) {
          enemies.sort((a, b) => a.cardId.localeCompare(b.cardId));
          const t = enemies[Math.floor(this._matchRng() * enemies.length)];
          const dmg = this._applyDamageToUnit(t, eff.amount, unit);
          this.log(`✨【${unit.name}】登场技能：对【${t.name}】造成 ${dmg} 点魔法伤害！`, 'damage');
          if (t.hp <= 0) this._destroyUnit(t, unit);
        }
        break;
      }
      case 'weakenStrongestEnemy': {
        let strongest = null;
        for (let r = 0; r < this.ROWS; r++)
          for (let c = 0; c < this.COLS; c++) {
            const cell = this.board[r][c];
            if (cell && cell.kind === 'unit' && cell.owner === enemySide) {
              if (!strongest || cell.atk > strongest.atk) strongest = cell;
            }
          }
        if (strongest) {
          const actual = Math.min(strongest.atk, Math.abs(eff.atkDelta));
          strongest.atk -= actual;
          strongest.tempAtkDebuff = (strongest.tempAtkDebuff || 0) - actual;
          this.emit('buff', { row: strongest.row, col: strongest.col, text: `攻击 -${actual}` });
          this.log(`✨【${unit.name}】登场技能：使【${strongest.name}】攻击力 -${actual}！`, 'effect');
        }
        break;
      }
      case 'healHQAndBuffAll': {
        const hq = this.getHQ(side);
        if (hq) {
          hq.hp = Math.min(hq.maxHp, hq.hp + eff.heal);
          this.emit('heal', { row: hq.row, col: hq.col, amount: eff.heal });
        }
        for (let r = 0; r < this.ROWS; r++)
          for (let c = 0; c < this.COLS; c++) {
            const cell = this.board[r][c];
            if (cell && cell.kind === 'unit' && cell.owner === side && cell !== unit) {
              cell.atk += eff.atk || 0;
              cell.hp += eff.hp || 0;
              cell.maxHp += eff.hp || 0;
              this.emit('buff', { row: r, col: c, text: `+${eff.atk}/+${eff.hp}` });
            }
          }
        this.log(`✨【${unit.name}】登场技能：学院回 ${eff.heal} 血并使全军 +${eff.atk}/+${eff.hp}！`, 'effect');
        break;
      }
    }
  }

  _resolveUnitDeathSkill(side, unit, eff) {
    const enemySide = this.getOpponent(side);
    if (eff.type === 'damageEnemyHQ') {
      const enemyHQ = this.getHQ(enemySide);
      if (enemyHQ) {
        enemyHQ.hp -= eff.amount;
        this.emit('damage', { row: enemyHQ.row, col: enemyHQ.col, amount: eff.amount });
        this.log(`🎆【${unit.name}】退场技能：对敌方学院造成 ${eff.amount} 点伤害！`, 'damage');
      }
    } else if (eff.type === 'draw') {
      for (let i = 0; i < eff.amount; i++) this.drawCard(side);
      this.log(`✨【${unit.name}】退场技能：我方抽 ${eff.amount} 张牌！`, 'effect');
    }
  }

  _breakSmokescreen(unit) {
    const idx = unit.keywords.indexOf('smokescreen');
    if (idx !== -1) {
      unit.keywords.splice(idx, 1);
      this.log(`🌫️【${unit.name}】脱离了烟幕隐匿。`, 'info');
    }
  }

  _triggerVeteran(unit) {
    unit.veteranUpgraded = true;
    unit.atk += 1;
    unit.hp += 2;
    unit.maxHp += 2;
    this.log(`⭐【${unit.name}】触发【老兵觉醒】，永久获得 +1/+2！`, 'effect');
    this.emit('buff', { row: unit.row, col: unit.col, text: '觉醒 +1/+2' });
  }

  // ==================== Orders (指令) & Illusion (幻术) ====================
  getValidOrderTargets(side, card) {
    if (card.type !== 'order') return [];
    const enemySide = this.getOpponent(side);
    const targets = [];

    if (card.targetType === 'none') return [{ row: -1, col: -1, kind: 'global' }];

    for (let r = 0; r < this.ROWS; r++) {
      for (let c = 0; c < this.COLS; c++) {
        const cell = this.board[r][c];
        if (!cell) continue;
        if (card.targetType === 'enemyUnit' && cell.kind === 'unit' && cell.owner === enemySide) {
          if (!cell.keywords.includes('smokescreen')) targets.push({ row: r, col: c, target: cell });
        } else if (card.targetType === 'friendlyUnit' && cell.kind === 'unit' && cell.owner === side) {
          targets.push({ row: r, col: c, target: cell });
        } else if (card.targetType === 'friendlyAny' && cell.owner === side) {
          targets.push({ row: r, col: c, target: cell });
        }
      }
    }
    return targets;
  }

  playOrder(side, handIndex, targetRow = -1, targetCol = -1) {
    if (this.phase !== 'playing' || this.activeSide !== side) return false;
    const p = this.players[side];
    const card = p.hand[handIndex];
    if (!card || card.type !== 'order') return false;
    if (p.mana < card.cost) return false;

    const validTargets = this.getValidOrderTargets(side, card);
    if (card.targetType !== 'none' && !validTargets.some(t => t.row === targetRow && t.col === targetCol)) {
      return false;
    }

    p.hand.splice(handIndex, 1);
    p.mana -= card.cost;
    this.log(`✨${side === 'player' ? '我方' : '敌方'}施放指令【${card.name}】！`, 'spell');
    this.emit('spell', { side, card, targetRow, targetCol });

    const enemySide = this.getOpponent(side);

    // 1. Check enemy Illusion (幻术): steals the order for enemy's own use (once per unit)!
    const illusionUnit = this._findReadyIllusionUnit(enemySide);
    if (illusionUnit) {
      illusionUnit.illusionUsed = true;
      this.log(`🔮【${illusionUnit.name}】发动【幻术】（限1次），将【${card.name}】折射并转给${enemySide === 'player' ? '我方' : '敌方'}使用！`, 'illusion');
      this.emit('illusion', { unit: illusionUnit, card });
      this.recordGraveyard({
        kind: 'order',
        owner: side,
        faction: card.faction,
        name: card.name,
        icon: card.icon,
        cost: card.cost,
        skillText: card.skillText,
        outcome: `被【${illusionUnit.name}】发动【幻术】窃取并折射给对方使用！`
      });
      this._executeOrderAutoRedirect(enemySide, card);
      this._checkWin();
      return true;
    }

    // 2. Check enemy Countermeasure: onEnemyOrder
    const cancelled = this._checkCountermeasures(enemySide, 'onEnemyOrder', { card, actingSide: side });
    if (cancelled) {
      this.recordGraveyard({
        kind: 'order',
        owner: side,
        faction: card.faction,
        name: card.name,
        icon: card.icon,
        cost: card.cost,
        skillText: card.skillText,
        outcome: '被敌方反制咒语拦截取消！'
      });
      this._checkWin();
      return true;
    }

    // 3. Execute Order
    const target = targetRow >= 0 ? this.board[targetRow][targetCol] : null;
    const targetDesc = target ? `对【${target.name}】施放生效：` : '全场施放生效：';
    this.recordGraveyard({
      kind: 'order',
      owner: side,
      faction: card.faction,
      name: card.name,
      icon: card.icon,
      cost: card.cost,
      skillText: card.skillText,
      outcome: `${targetDesc}${card.skillText}`
    });
    this._resolveOrderEffect(side, card, target);
    this._checkWin();
    return true;
  }

  _findReadyIllusionUnit(side) {
    for (let r = 0; r < this.ROWS; r++) {
      for (let c = 0; c < this.COLS; c++) {
        const cell = this.board[r][c];
        if (cell && cell.kind === 'unit' && cell.owner === side && cell.keywords.includes('illusion') && !cell.illusionUsed) {
          return cell;
        }
      }
    }
    return null;
  }

  _executeOrderAutoRedirect(newCasterSide, card) {
    const valid = this.getValidOrderTargets(newCasterSide, card);
    if (card.targetType === 'none') {
      this._resolveOrderEffect(newCasterSide, card, null);
    } else if (valid.length > 0) {
      // Pick strongest enemy or wounded friendly intelligently
      const chosen = valid[0].target;
      this._resolveOrderEffect(newCasterSide, card, chosen);
    } else {
      this.log(`折射后的【${card.name}】暂无合法目标，魔力消散。`, 'info');
    }
  }

  _resolveOrderEffect(side, card, target) {
    const eff = card.effect;
    const enemySide = this.getOpponent(side);

    switch (eff.type) {
      case 'damage': {
        if (target && target.kind === 'unit') {
          const dmg = this._applyDamageToUnit(target, eff.amount);
          this.log(`【${card.name}】对【${target.name}】造成 ${dmg} 点伤害。`, 'damage');
          if (target.hp <= 0) this._destroyUnit(target);
        }
        break;
      }
      case 'debuffAndDraw': {
        if (target && target.kind === 'unit') {
          const actual = Math.min(target.atk, Math.abs(eff.atkDelta));
          target.atk -= actual;
          target.tempAtkDebuff = (target.tempAtkDebuff || 0) - actual;
          this.emit('buff', { row: target.row, col: target.col, text: `攻击 -${actual}` });
          this.log(`【${card.name}】使【${target.name}】攻击力 -${actual}，并抽 ${eff.draw} 张牌。`, 'effect');
        }
        for (let i = 0; i < eff.draw; i++) this.drawCard(side);
        break;
      }
      case 'revealAndDraw': {
        for (let r = 0; r < this.ROWS; r++) {
          for (let c = 0; c < this.COLS; c++) {
            const cell = this.board[r][c];
            if (cell && cell.kind === 'unit' && cell.owner === enemySide) {
              this._breakSmokescreen(cell);
            }
          }
        }
        for (let i = 0; i < eff.draw; i++) this.drawCard(side);
        this.log(`【${card.name}】破除敌方全场烟幕，抽 ${eff.draw} 张牌。`, 'effect');
        break;
      }
      case 'buff': {
        if (target && target.kind === 'unit') {
          target.atk += eff.atk || 0;
          target.hp += eff.hp || 0;
          target.maxHp += eff.hp || 0;
          if (eff.addKeyword && !target.keywords.includes(eff.addKeyword)) {
            target.keywords.push(eff.addKeyword);
          }
          if (eff.addArmor) {
            target.heavyArmor = (target.heavyArmor || 0) + eff.addArmor;
            if (!target.keywords.includes('heavyArmor')) target.keywords.push('heavyArmor');
          }
          this.emit('buff', { row: target.row, col: target.col, text: `+${eff.atk}/+${eff.hp}` });
          this.log(`【${card.name}】强化了【${target.name}】！`, 'effect');
        }
        break;
      }
      case 'heal': {
        if (target) {
          target.hp = Math.min(target.maxHp, target.hp + eff.amount);
          this.emit('heal', { row: target.row, col: target.col, amount: eff.amount });
          this.log(`【${card.name}】为【${target.name}】恢复 ${eff.amount} 点生命。`, 'heal');
        }
        break;
      }
      case 'healAndBuff': {
        if (target) {
          target.hp = Math.min(target.maxHp, target.hp + eff.amount);
          if (target.kind === 'unit') {
            target.atk += 1;
            target.hp += 1;
            target.maxHp += 1;
          }
          this.emit('heal', { row: target.row, col: target.col, amount: eff.amount });
          this.log(`【${card.name}】滋养了【${target.name}】！`, 'heal');
        }
        break;
      }
      case 'drawAndFreeOp': {
        for (let i = 0; i < eff.draw; i++) this.drawCard(side);
        this.players[side].freeOpNext = true;
        this.log(`【${card.name}】抽 ${eff.draw} 张牌，下次行动费为 0！`, 'effect');
        break;
      }
      case 'reduceOpAndDraw': {
        if (target && target.kind === 'unit') {
          target.tempOpCost = 0;
          this.emit('buff', { row: target.row, col: target.col, text: '行动费 0' });
        }
        for (let i = 0; i < eff.draw; i++) this.drawCard(side);
        this.log(`【${card.name}】使【${target ? target.name : '友军'}】本回合行动费归 0，抽 ${eff.draw} 张牌。`, 'effect');
        break;
      }
      case 'charmPush': {
        if (target && target.kind === 'unit') {
          const actual = Math.min(target.atk, Math.abs(eff.atkDelta));
          target.atk -= actual;
          target.tempAtkDebuff = (target.tempAtkDebuff || 0) - actual;
          target.cannotAttackTurns = Math.max(target.cannotAttackTurns, 1);
          // Push 1 step toward enemy support line
          const pushDir = target.owner === 'player' ? 1 : -1;
          const nr = target.row + pushDir;
          if (nr >= 0 && nr < this.ROWS && this.board[nr][target.col] === null) {
            this.board[target.row][target.col] = null;
            this.board[nr][target.col] = target;
            target.row = nr;
          }
          this.emit('buff', { row: target.row, col: target.col, text: '魅惑击退' });
          this.log(`【${card.name}】魅惑并击退了【${target.name}】！`, 'effect');
        }
        break;
      }
      case 'grantFlyBlitz': {
        if (target && target.kind === 'unit') {
          if (!target.keywords.includes('flying')) target.keywords.push('flying');
          if (!target.keywords.includes('blitz')) target.keywords.push('blitz');
          target.atk += eff.atk;
          this.emit('buff', { row: target.row, col: target.col, text: `飞行 +${eff.atk}攻` });
          this.log(`【${card.name}】赋予【${target.name}】飞行、闪击与 +${eff.atk} 攻击！`, 'effect');
        }
        break;
      }
      case 'drawAndMana': {
        for (let i = 0; i < eff.draw; i++) this.drawCard(side);
        this.players[side].mana = Math.min(this.MAX_MANA, this.players[side].mana + eff.mana);
        this.log(`【${card.name}】抽 ${eff.draw} 张牌并回复 ${eff.mana} 点魔力！`, 'effect');
        break;
      }
      case 'damageSuppress': {
        if (target && target.kind === 'unit') {
          this._suppressUnit(target);
          const dmg = this._applyDamageToUnit(target, eff.amount);
          this.log(`【${card.name}】压制【${target.name}】并造成 ${dmg} 点伤害！`, 'damage');
          if (target.hp <= 0) this._destroyUnit(target);
        }
        break;
      }
      case 'damageSuppressOverflow': {
        if (target && target.kind === 'unit') {
          this._suppressUnit(target);
          const overflow = Math.max(0, eff.amount - target.hp);
          const dmg = this._applyDamageToUnit(target, eff.amount);
          this.log(`【${card.name}】压制【${target.name}】并造成 ${dmg} 点伤害！`, 'damage');
          if (target.hp <= 0) this._destroyUnit(target);
          if (overflow > 0) {
            const enemyHQ = this.getHQ(enemySide);
            if (enemyHQ) {
              enemyHQ.hp -= overflow;
              this.emit('damage', { row: enemyHQ.row, col: enemyHQ.col, amount: overflow });
              this.log(`护卫蓝焰溢出 ${overflow} 点伤害灼烧【${enemyHQ.name}】！`, 'damage');
            }
          }
        }
        break;
      }
      case 'aoeAndHealHQ': {
        for (let r = 0; r < this.ROWS; r++) {
          for (let c = 0; c < this.COLS; c++) {
            const cell = this.board[r][c];
            if (cell && cell.kind === 'unit' && cell.owner === enemySide) {
              this._applyDamageToUnit(cell, eff.amount);
              if (cell.hp <= 0) this._destroyUnit(cell);
            }
          }
        }
        const hq = this.getHQ(side);
        if (hq) {
          hq.hp = Math.min(hq.maxHp, hq.hp + eff.healHQ);
          this.emit('heal', { row: hq.row, col: hq.col, amount: eff.healHQ });
        }
        this.log(`【${card.name}】横扫敌方全军造成 ${eff.amount} 伤，己方学院回 ${eff.healHQ} 血！`, 'spell');
        break;
      }
      case 'aoeReveal': {
        for (let r = 0; r < this.ROWS; r++) {
          for (let c = 0; c < this.COLS; c++) {
            const cell = this.board[r][c];
            if (cell && cell.kind === 'unit' && cell.owner === enemySide) {
              this._breakSmokescreen(cell);
              this._applyDamageToUnit(cell, eff.amount);
              if (cell.hp <= 0) this._destroyUnit(cell);
            }
          }
        }
        this.log(`【${card.name}】破除烟幕并横扫敌方全军造成 ${eff.amount} 点伤害！`, 'spell');
        break;
      }
    }
  }

  _suppressUnit(unit) {
    unit.keywords = [];
    unit.heavyArmor = 0;
    unit.atk = Math.min(unit.atk, unit.baseAtk);
    this.emit('buff', { row: unit.row, col: unit.col, text: '已压制' });
  }

  // ==================== Countermeasures (反制) ====================
  playCounter(side, handIndex) {
    if (this.phase !== 'playing' || this.activeSide !== side) return false;
    const p = this.players[side];
    const card = p.hand[handIndex];
    if (!card || card.type !== 'counter') return false;
    if (p.mana < card.cost) return false;

    p.hand.splice(handIndex, 1);
    p.mana -= card.cost;
    p.counters.push(card);
    this.log(`🔰${side === 'player' ? '我方' : '敌方'}暗置了一张【反制咒语】。`, 'counter');
    this.emit('counterPlaced', { side });
    return true;
  }

  _checkCountermeasures(ownerSide, triggerName, ctx) {
    const p = this.players[ownerSide];
    const idx = p.counters.findIndex(c => c.trigger === triggerName);
    if (idx === -1) return false;

    const card = p.counters.splice(idx, 1)[0];

    // Check if the acting side has an Illusion unit that steals this Countermeasure!
    if (ctx.actingSide) {
      const illusionUnit = this._findReadyIllusionUnit(ctx.actingSide);
      if (illusionUnit) {
        illusionUnit.illusionUsed = true;
        this.players[ctx.actingSide].counters.push(card);
        this.log(`🔮【${illusionUnit.name}】发动【幻术】（限1次），截获敌方反制【${card.name}】并转为己方暗置反制！`, 'illusion');
        this.emit('illusion', { unit: illusionUnit, card });
        return false; // original trigger negated & stolen!
      }
    }

    this.log(`⚡触发反制【${card.name}】！`, 'counter');
    this.emit('counterTriggered', { side: ownerSide, card });
    this.recordGraveyard({
      kind: 'counter',
      owner: ownerSide,
      faction: card.faction,
      name: card.name,
      icon: card.icon,
      cost: card.cost,
      skillText: card.skillText,
      outcome: `触发生效：${card.skillText}`
    });

    switch (card.id) {
      case 'hw_cnt_impedimenta': {
        const { unit, fromRow, fromCol } = ctx;
        if (this.board[fromRow][fromCol] === null) {
          this.board[unit.row][unit.col] = null;
          this.board[fromRow][fromCol] = unit;
          unit.row = fromRow;
          unit.col = fromCol;
        }
        unit.atk = Math.max(0, unit.atk - 1);
        this.log(`【障碍重重】将【${unit.name}】弹回原格，攻击力永久 -1！`, 'counter');
        return true;
      }
      case 'hw_cnt_protego': {
        const { attacker } = ctx;
        const dmg = this._applyDamageToUnit(attacker, 2);
        this.log(`【盔甲护身】抵消本次攻击，并对【${attacker.name}】造成 ${dmg} 点反伤！`, 'counter');
        if (attacker.hp <= 0) this._destroyUnit(attacker);
        return true;
      }
      case 'hw_cnt_petrificus': {
        const { unit } = ctx;
        this._applyDamageToUnit(unit, 1);
        unit.stunnedTurns = Math.max(unit.stunnedTurns, 1);
        unit.cannotActThisTurn = true;
        this.log(`【统统石化】对【${unit.name}】造成 1 点伤害并使其晕眩！`, 'counter');
        if (unit.hp <= 0) this._destroyUnit(unit);
        return true;
      }
      case 'hw_cnt_confundo': {
        this.drawCard(ownerSide);
        this.log(`【混淆咒】取消了敌方指令【${ctx.card.name}】，我方抽 1 张牌！`, 'counter');
        return true;
      }
      case 'hw_cnt_phoenix': {
        const { killer } = ctx;
        if (killer && killer.kind === 'unit' && killer.hp > 0) {
          const dmg = this._applyDamageToUnit(killer, 4);
          this.log(`【凤凰社援护】对【${killer.name}】造成 ${dmg} 点复仇伤害！`, 'counter');
          if (killer.hp <= 0) this._destroyUnit(killer);
        }
        const hq = this.getHQ(ownerSide);
        if (hq) hq.hp = Math.min(hq.maxHp, hq.hp + 2);
        return true;
      }
      case 'bb_cnt_mirage': {
        const enemyHQ = this.getHQ(this.getOpponent(ownerSide));
        if (enemyHQ) {
          enemyHQ.hp -= 2;
          this.emit('damage', { row: enemyHQ.row, col: enemyHQ.col, amount: 2 });
        }
        this.log(`【镜花水月】无效化敌方指令【${ctx.card.name}】，并对敌方学院造成 2 点伤害！`, 'counter');
        return true;
      }
      case 'bb_cnt_frost': {
        const { attacker } = ctx;
        attacker.cannotMoveTurns = Math.max(attacker.cannotMoveTurns, 1);
        this.log(`【霜蓝结界】冻结了【${attacker.name}】的攻击，本次伤害归 0 且下回合无法移动！`, 'counter');
        return true;
      }
    }
    return false;
  }

  _checkWin() {
    if (this.phase === 'gameover') return;
    const pHQ = this.getHQ('player');
    const aHQ = this.getHQ('ai');
    if (aHQ && aHQ.hp <= 0) {
      aHQ.hp = 0;
      this.phase = 'gameover';
      this.winner = 'player';
      this.log(`🏆 胜利！你成功击破了${FACTION_META[this.aiFaction].hqName}！`, 'system');
      this.emit('gameover', { winner: 'player' });
    } else if (pHQ && pHQ.hp <= 0) {
      pHQ.hp = 0;
      this.phase = 'gameover';
      this.winner = 'ai';
      this.log(`💔 惜败！${FACTION_META[this.playerFaction].hqName}防线被攻破。`, 'system');
      this.emit('gameover', { winner: 'ai' });
    }
  }
}

window.GameEngine = GameEngine;
