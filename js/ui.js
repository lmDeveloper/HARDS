// Interactive UI Controller with Dynamic Dual-School Theming, Card Inspector, FX Beams & Codex
(function () {
  let engine = null;
  let ai = null;
  const sfx = new window.MagicSoundFX();
  const net = new window.LanMultiplayer();

  // Selection state & active 3D behavioral animation tracker
  let selectedHandIndex = null;
  let selectedUnit = null;
  let beastTameMode = false;
  const activeCellAnims = new Map(); // "r,c" -> { cls, until }

  function triggerCellAnim(r, c, cls, durationMs = 850) {
    const key = `${r},${c}`;
    const existing = activeCellAnims.get(key);
    // Do NOT let counterattack hit recoil immediately overwrite an active attack lunge!
    if (existing && Date.now() < existing.until && existing.cls.startsWith('anim-attack-') && cls === 'anim-hit-3d') {
      return;
    }
    activeCellAnims.set(key, { cls, until: Date.now() + durationMs });
    setTimeout(() => {
      const cur = activeCellAnims.get(key);
      if (cur && cur.cls === cls && Date.now() >= cur.until - 30) {
        activeCellAnims.delete(key);
      }
    }, durationMs + 60);
  }

  const $ = id => document.getElementById(id);

  // ==================== Faction Selection ====================
  function applyTheme(factionId) {
    document.body.classList.remove('theme-hogwarts', 'theme-beauxbatons');
    document.body.classList.add(factionId === 'beauxbatons' ? 'theme-beauxbatons' : 'theme-hogwarts');
  }

  function startNewGame(playerFaction, opts = {}) {
    applyTheme(playerFaction);
    engine = new window.GameEngine(playerFaction, opts);
    ai = engine.mode === 'pve'
      ? new window.GameAI(
          engine,
          () => renderAll(),
          msg => {
            if (msg) {
              const banner = $('phase-banner');
              if (banner) banner.textContent = msg;
            }
          }
        )
      : null;

    selectedHandIndex = null;
    selectedUnit = null;
    beastTameMode = false;

    engine.onEvent((type, payload) => handleEngineEvent(type, payload));

    $('select-screen').classList.add('hidden');
    $('pvp-modal').classList.add('hidden');
    $('gameover-modal').classList.add('hidden');
    $('game-screen').classList.remove('hidden');

    sfx.startBGM(playerFaction);
    renderAll();
  }

  // Mirror coordinates for remote peer (row 0<->3, col 0<->4)
  const mirrorR = r => (r >= 0 ? 3 - r : r);
  const mirrorC = c => (c >= 0 ? 4 - c : c);

  function applyPeerAction(action, p) {
    if (!engine || engine.mode !== 'pvp') return;
    if (action === 'placeHQ') {
      engine.placeHQ('ai', mirrorR(p.row), mirrorC(p.col));
    } else if (action === 'deployUnit') {
      engine.deployUnit('ai', p.handIndex, mirrorR(p.row), mirrorC(p.col));
    } else if (action === 'moveUnit') {
      const u = engine.board[mirrorR(p.fromRow)][mirrorC(p.fromCol)];
      if (u) engine.moveUnit(u, mirrorR(p.toRow), mirrorC(p.toCol));
    } else if (action === 'attackTarget') {
      const u = engine.board[mirrorR(p.fromRow)][mirrorC(p.fromCol)];
      if (u) engine.attackTarget(u, mirrorR(p.toRow), mirrorC(p.toCol));
    } else if (action === 'executeBeastTame') {
      const u = engine.board[mirrorR(p.fromRow)][mirrorC(p.fromCol)];
      if (u) engine.executeBeastTame(u, mirrorC(p.toCol));
    } else if (action === 'playOrder') {
      engine.playOrder('ai', p.handIndex, mirrorR(p.targetRow), mirrorC(p.targetCol));
    } else if (action === 'playCounter') {
      engine.playCounter('ai', p.handIndex);
    } else if (action === 'endTurn') {
      engine.endTurn('ai');
    }
    renderAll();
  }

  // Wire LAN WebSocket events
  net.on('room_created', msg => {
    $('pvp-room-code-display').textContent = msg.code;
    $('pvp-room-wait').classList.remove('hidden');
    $('pvp-status-msg').textContent = '';
  });

  net.on('match_start', msg => {
    $('pvp-room-wait').classList.add('hidden');
    $('pvp-status-msg').textContent = '';
    startNewGame(msg.yourFaction, {
      mode: 'pvp',
      localRole: msg.role,
      seed: msg.seed
    });
  });

  net.on('peer_action', msg => {
    applyPeerAction(msg.action, msg.payload || {});
  });

  net.on('peer_left', msg => {
    if (engine && engine.mode === 'pvp') {
      $('phase-banner').textContent = `⚠️ ${msg.message || '对方已断开连接'}`;
      engine.log(`⚠️ ${msg.message || '对方已断开连接'}`, 'warn');
      renderAll();
    }
  });

  net.on('error', msg => {
    $('pvp-status-msg').textContent = msg.message || '连接出错';
  });

  function handleEngineEvent(type, payload) {
    if (type === 'turnStart') {
      sfx.playTurnStart();
      selectedHandIndex = null;
      selectedUnit = null;
      beastTameMode = false;
      renderAll();
      if (payload.side === 'ai' && engine.mode === 'pve' && ai) {
        ai.playTurn();
      }
    } else if (type === 'deploy') {
      sfx.playDeploy(payload.unit);
      sfx.speakQuote(payload.unit);
      showQuoteToast(payload.unit);
      triggerCellAnim(payload.unit.row, payload.unit.col, 'anim-deploy-3d', 880);
    } else if (type === 'move' || type === 'beastTame') {
      sfx.playMove();
      if (payload.fromRow !== undefined && payload.toRow !== undefined) {
        drawBeam(payload.fromRow, payload.fromCol, payload.toRow, payload.toCol, payload.unit.owner, true);
        triggerCellAnim(payload.toRow, payload.toCol, 'anim-move-3d', 660);
      }
    } else if (type === 'spell') {
      sfx.playSpell();
      spawnSpellVFX(payload.card, payload.targetRow, payload.targetCol, payload.side);
    } else if (type === 'illusion') {
      sfx.playIllusion();
      spawnFloatText(payload.unit.row, payload.unit.col, '🔮 幻术窃取!', 'buff');
      triggerCellAnim(payload.unit.row, payload.unit.col, 'anim-buff-3d', 880);
    } else if (type === 'counterPlaced' || type === 'counterTriggered') {
      sfx.playCounter();
    } else if (type === 'attackAnim') {
      sfx.playAttack();
      drawBeam(payload.fromRow, payload.fromCol, payload.toRow, payload.toCol, payload.owner, false);
      const lungeCls = payload.toRow <= payload.fromRow ? 'anim-attack-up-3d' : 'anim-attack-down-3d';
      triggerCellAnim(payload.fromRow, payload.fromCol, lungeCls, 750);
    } else if (type === 'death') {
      sfx.playDeath();
    } else if (type === 'damage') {
      const targetCell = engine.board[payload.row] && engine.board[payload.row][payload.col];
      const isHQ = targetCell && targetCell.kind === 'hq';
      sfx.playHit(payload.amount, isHQ);
      triggerCellAnim(payload.row, payload.col, 'anim-hit-3d', 660);
      spawnFloatText(payload.row, payload.col, `-${payload.amount}`, 'dmg');
    } else if (type === 'heal') {
      triggerCellAnim(payload.row, payload.col, 'anim-buff-3d', 860);
      spawnFloatText(payload.row, payload.col, `+${payload.amount}`, 'heal');
    } else if (type === 'buff') {
      triggerCellAnim(payload.row, payload.col, 'anim-buff-3d', 860);
      spawnFloatText(payload.row, payload.col, payload.text, 'buff');
    } else if (type === 'gameover') {
      showGameOver(payload.winner);
    }
  }

  // ==================== Main Render ====================
  function renderAll() {
    if (!engine) return;
    renderTopHUD();
    renderBoard();
    renderRightPanel();
    renderCounters();
    renderHand();
  }

  function renderTopHUD() {
    const pMeta = window.GAME_DATA.FACTION_META[engine.playerFaction];
    const aMeta = window.GAME_DATA.FACTION_META[engine.aiFaction];
    const aiState = engine.players.ai;

    const enemyTag = engine.mode === 'pvp' ? '(玩家)' : '(AI)';
    $('enemy-title').textContent = `${aMeta.crest} ${aMeta.name}${enemyTag}`;
    $('enemy-mana').textContent = `敌方魔力 ${aiState.mana}/${aiState.maxMana}`;
    $('enemy-deck').textContent = `牌库 ${aiState.deck.length}/40`;
    const graveBtn = $('btn-graveyard');
    if (graveBtn) graveBtn.textContent = `🪦 离场 (${engine.graveyard.length})`;

    const strip = $('enemy-hand-strip');
    strip.innerHTML = '';
    for (let i = 0; i < aiState.hand.length; i++) {
      const div = document.createElement('div');
      div.className = 'mini-cardback';
      strip.appendChild(div);
    }

    const badge = $('turn-badge');
    const banner = $('phase-banner');
    if (engine.phase === 'setup_hq') {
      badge.textContent = engine.mode === 'pvp' ? `联机房间 ${net.roomCode || ''} · 布阵` : '开局布阵';
      if (engine.players.player.hqPos) {
        banner.textContent = `已放置【${pMeta.hqName}】，等待对手放置学院牌...`;
      } else {
        banner.textContent = `请在我方半场（下方两排任意格）点击放置【${pMeta.hqName}】！`;
      }
    } else if (engine.phase === 'gameover') {
      badge.textContent = engine.winner === 'player' ? '🏆 胜利' : '💔 战败';
      banner.textContent = engine.winner === 'player' ? '你赢得了魔法学院决斗！' : '敌方攻破了你的学院结界。';
    } else if (engine.activeSide === 'player') {
      badge.textContent = `第 ${engine.turnNumber} 回合 · 我方行动`;
      if (beastTameMode && selectedUnit) {
        banner.textContent = `🐾 请点击紫色高亮的我方支援线空位，让【${selectedUnit.name}】撤回！`;
      } else if (selectedHandIndex !== null) {
        const card = engine.players.player.hand[selectedHandIndex];
        if (card.type === 'unit') {
          banner.textContent = `选择绿色高亮格部署【${card.name}】（支援线或学院相邻格）`;
        } else if (card.type === 'order') {
          banner.textContent = card.targetType === 'none'
            ? `✨ 点击棋盘任意处（或再次点击手牌）立即施放【${card.name}】！`
            : `✨ 请点击金色高亮的目标施放【${card.name}】`;
        } else {
          banner.textContent = `🔰 点击棋盘任意处（或再次点击手牌）暗置反制【${card.name}】！`;
        }
      } else if (selectedUnit) {
        banner.textContent = `已选中【${selectedUnit.name}】· 蓝格移动(横竖) · 红格攻击(横竖斜直线)`;
      } else {
        banner.textContent = `轮到你了！点击手牌出牌，或点击绿色亮框的场上人物移动/攻击。`;
      }
    } else {
      badge.textContent = `第 ${engine.turnNumber} 回合 · ${aMeta.name}思考中...`;
      banner.textContent = `${aMeta.name} AI 正在施法与调兵...`;
    }
  }

  function renderBoard() {
    const grid = $('board-grid');
    grid.innerHTML = '';
    grid.classList.remove('global-cast-ready');

    if (engine.phase === 'playing' && engine.activeSide === 'player' && selectedHandIndex !== null) {
      const selCard = engine.players.player.hand[selectedHandIndex];
      if (selCard && engine.players.player.mana >= selCard.cost) {
        if ((selCard.type === 'order' && selCard.targetType === 'none') || selCard.type === 'counter') {
          grid.classList.add('global-cast-ready');
        }
      }
    }

    const rowLabels = [
      { text: '敌方支援线', cls: 'enemy-zone' },
      { text: '敌方前线', cls: 'enemy-zone' },
      { text: '我方前线', cls: 'player-zone' },
      { text: '我方支援线', cls: 'player-zone' }
    ];

    // Precompute highlight sets
    const hqSet = new Set();
    const deploySet = new Set();
    const moveSet = new Set();
    const attackSet = new Set();
    const spellSet = new Set();
    const beastSet = new Set();

    if (engine.phase === 'setup_hq') {
      for (const s of engine.getValidHQSlots('player')) hqSet.add(`${s.row},${s.col}`);
    } else if (engine.phase === 'playing' && engine.activeSide === 'player') {
      if (beastTameMode && selectedUnit) {
        for (const s of engine.getBeastTameSlots(selectedUnit)) beastSet.add(`${s.row},${s.col}`);
      } else if (selectedHandIndex !== null) {
        const card = engine.players.player.hand[selectedHandIndex];
        if (card && engine.players.player.mana >= card.cost) {
          if (card.type === 'unit') {
            for (const s of engine.getValidDeploySlots('player')) deploySet.add(`${s.row},${s.col}`);
          } else if (card.type === 'order' && card.targetType !== 'none') {
            for (const t of engine.getValidOrderTargets('player', card)) spellSet.add(`${t.row},${t.col}`);
          }
        }
      } else if (selectedUnit) {
        for (const m of engine.getValidMoveSlots(selectedUnit)) moveSet.add(`${m.row},${m.col}`);
        for (const a of engine.getValidAttackTargets(selectedUnit)) attackSet.add(`${a.row},${a.col}`);
      }
    }

    for (let r = 0; r < engine.ROWS; r++) {
      const label = document.createElement('div');
      label.className = `row-label ${rowLabels[r].cls}`;
      label.innerHTML = `<span>第${r + 1}排</span><span>${rowLabels[r].text}</span>`;
      grid.appendChild(label);

      for (let c = 0; c < engine.COLS; c++) {
        const cellDiv = document.createElement('div');
        cellDiv.className = `board-cell row-${r}`;
        cellDiv.dataset.row = r;
        cellDiv.dataset.col = c;

        const key = `${r},${c}`;
        if (hqSet.has(key)) cellDiv.classList.add('valid-hq');
        if (deploySet.has(key)) cellDiv.classList.add('valid-deploy');
        if (moveSet.has(key)) cellDiv.classList.add('valid-move');
        if (attackSet.has(key)) cellDiv.classList.add('valid-attack');
        if (spellSet.has(key)) cellDiv.classList.add('valid-spell');
        if (beastSet.has(key)) cellDiv.classList.add('valid-beast');
        if (selectedUnit && selectedUnit.row === r && selectedUnit.col === c) {
          cellDiv.classList.add('selected-cell');
        }

        const entity = engine.board[r][c];
        if (entity) {
          cellDiv.classList.add('has-entity');
          if (entity.kind === 'hq') {
            cellDiv.appendChild(createHQElement(entity));
          } else {
            cellDiv.appendChild(createBoardUnitElement(entity));
          }
        }

        cellDiv.addEventListener('click', () => onBoardCellClick(r, c));
        // Only bind hover inspector on true mouse devices so iPad Safari never swallows the 1st tap!
        if (!isTouchDevice()) {
          cellDiv.addEventListener('mouseenter', () => {
            if (entity) renderInspector(entity);
          });
          cellDiv.addEventListener('mouseleave', () => hideInspector());
        }
        grid.appendChild(cellDiv);
      }
    }
  }

  function createHQElement(hq) {
    const meta = window.GAME_DATA.FACTION_META[hq.faction];
    const div = document.createElement('div');
    div.className = `hq-card faction-${hq.faction}`;
    const anim = activeCellAnims.get(`${hq.row},${hq.col}`);
    if (anim && Date.now() < anim.until) div.classList.add(anim.cls);
    const imgStyle = `background-image:url('${meta.hqImage}')`;
    div.innerHTML = `
      <img class="hq-castle-art" src="${meta.hqImage}" alt="${hq.name}" />
      <div class="castle-3d-model">
        <div class="c3d-base"></div>
        <div class="c3d-keep">
          <div class="c3d-wall c3d-front" style="${imgStyle}"></div>
          <div class="c3d-wall c3d-back" style="${imgStyle}"></div>
          <div class="c3d-wall c3d-left" style="${imgStyle}"></div>
          <div class="c3d-wall c3d-right" style="${imgStyle}"></div>
          <div class="c3d-wall c3d-roof"></div>
          <div class="c3d-spire s1"></div>
          <div class="c3d-spire s2"></div>
          <div class="c3d-spire s3"></div>
          <div class="c3d-spire s4"></div>
        </div>
      </div>
      <div class="hq-overlay">
        <div class="hq-name">${hq.name}</div>
        <div class="hq-hp">❤️ ${hq.hp} / ${hq.maxHp}</div>
      </div>
    `;
    return div;
  }

  // Build the 5-Layer 2.5D Parallax Character Portrait Window (only the character inside is 2.5D!)
  function getCutoutSrc(item) {
    if (item.cutout) return item.cutout;
    if (item.portrait) return item.portrait.replace('assets/portraits/', 'assets/portraits_cutout/').replace(/\.jpe?g$/i, '.png');
    return '';
  }

  function getSpellTheme(card) {
    if (card.type === 'counter' || card.kind === 'counter') {
      return { color: '#74d0ff', glow: 'rgba(116, 208, 255, 0.5)' };
    }
    const t = card.effect ? card.effect.type : '';
    if (t.includes('damage')) return { color: '#ff6b57', glow: 'rgba(255, 92, 72, 0.52)' };
    if (t.includes('heal')) return { color: '#5ee28a', glow: 'rgba(94, 226, 138, 0.5)' };
    if (t.includes('charm') || t.includes('debuff')) return { color: '#df8cff', glow: 'rgba(215, 130, 255, 0.5)' };
    if (t.includes('aoe')) return { color: '#9ee4ff', glow: 'rgba(130, 220, 255, 0.55)' };
    return card.faction === 'beauxbatons'
      ? { color: '#8fd4ff', glow: 'rgba(130, 205, 255, 0.5)' }
      : { color: '#ffd86b', glow: 'rgba(255, 212, 95, 0.52)' };
  }

  function render25DSpellHTML(card, arched = true) {
    const theme = getSpellTheme(card);
    return `
      <div class="p25d-stage faction-${card.faction} ${arched ? 'arched' : ''}" style="--spell-color:${theme.color};--spell-glow:${theme.glow};">
        <div class="p25d-bg"></div>
        <div class="p25d-mist"></div>
        <div class="p25d-spell-rune"></div>
        <div class="p25d-spell-emblem-wrap">
          <span class="p25d-spell-emblem">${card.icon || '✨'}</span>
        </div>
        <div class="p25d-fg-fx">
          <span class="p25d-bubble b1"></span>
          <span class="p25d-bubble b2"></span>
          <span class="p25d-bubble b3"></span>
          <span class="p25d-sparkle"></span>
        </div>
      </div>
    `;
  }

  function render25DPortraitHTML(item, arched = true) {
    const cutoutSrc = getCutoutSrc(item);
    return `
      <div class="p25d-stage faction-${item.faction} ${arched ? 'arched' : ''}">
        <div class="p25d-bg"></div>
        <div class="p25d-mist"></div>
        <div class="p25d-char-wrap">
          <img class="p25d-char" src="${cutoutSrc}" alt="${item.name}" onerror="this.src='${item.portrait || ''}'" />
        </div>
        <div class="p25d-fg-fx">
          <span class="p25d-bubble b1"></span>
          <span class="p25d-bubble b2"></span>
          <span class="p25d-bubble b3"></span>
          <span class="p25d-sparkle"></span>
        </div>
      </div>
    `;
  }

  function bind25DParallax(containerEl) {
    containerEl.addEventListener('mousemove', e => {
      const stage = containerEl.querySelector('.p25d-stage');
      if (!stage) return;
      const rect = containerEl.getBoundingClientRect();
      const px = ((e.clientX - rect.left) / rect.width - 0.5) * 2;  // -1 .. +1
      const py = ((e.clientY - rect.top) / rect.height - 0.5) * 2;  // -1 .. +1
      stage.style.setProperty('--px', px.toFixed(2));
      stage.style.setProperty('--py', py.toFixed(2));
    });
    containerEl.addEventListener('mouseleave', () => {
      const stage = containerEl.querySelector('.p25d-stage');
      if (!stage) return;
      stage.style.setProperty('--px', '0');
      stage.style.setProperty('--py', '0');
    });
  }

  function createBoardUnitElement(unit) {
    const wrap = document.createElement('div');
    wrap.className = `unit-3d-wrap faction-${unit.faction}`;

    const div = document.createElement('div');
    div.className = `board-card faction-${unit.faction}`;

    const canAct = engine.phase === 'playing' && engine.activeSide === 'player' && unit.owner === 'player' &&
      (engine.getValidMoveSlots(unit).length > 0 || engine.getValidAttackTargets(unit).length > 0 || engine.canBeastTame(unit));
    if (canAct) div.classList.add('can-act');
    if (unit.keywords.includes('flying')) div.classList.add('flying-unit');
    if (unit.keywords.includes('guard')) div.classList.add('guard-unit');
    if (unit.keywords.includes('smokescreen')) div.classList.add('smokescreen-unit');
    if (unit.cannotActThisTurn) div.classList.add('stunned-unit');

    const anim = activeCellAnims.get(`${unit.row},${unit.col}`);
    if (anim && Date.now() < anim.until) div.classList.add(anim.cls);

    const op = engine.getEffectiveOpCost(unit);
    const kwBadges = unit.keywords.map(k => {
      const m = window.GAME_DATA.KEYWORD_META[k];
      if (!m) return '';
      if (k === 'illusion') {
        return `<span class="kw-mini ${unit.illusionUsed ? '' : 'illusion-ready'}" title="${m.desc}">${m.icon}${unit.illusionUsed ? '已用' : '幻'}</span>`;
      }
      if (k === 'heavyArmor') {
        return `<span class="kw-mini" title="${m.desc}">${m.icon}${unit.heavyArmor}</span>`;
      }
      return `<span class="kw-mini" title="${m.desc}">${m.icon}</span>`;
    }).join('');

    div.innerHTML = `
      <div class="card-face-front">
        <div class="board-card-art-25d">${render25DPortraitHTML(unit, true)}</div>
        <span class="badge-range" title="攻击射程 ${unit.range} 格">🎯${unit.range}</span>
        <span class="badge-op" title="行动费 ${op}">${op}</span>
        <div class="board-card-info">
          <div class="board-card-name">${unit.name}</div>
          <div class="board-card-kws">${kwBadges}</div>
        </div>
        <span class="stat-atk">${unit.atk}</span>
        <span class="stat-hp ${unit.hp < unit.maxHp ? 'damaged' : ''}">${unit.hp}</span>
      </div>
      <div class="card-edge card-edge-back"></div>
      <div class="card-edge card-edge-left"></div>
      <div class="card-edge card-edge-right"></div>
      <div class="card-edge card-edge-top"></div>
      <div class="guard-shield-3d"></div>
    `;

    bind25DParallax(div);

    const pedestal = document.createElement('div');
    pedestal.className = 'unit-pedestal';
    wrap.appendChild(pedestal);
    wrap.appendChild(div);
    return wrap;
  }

  function renderRightPanel() {
    const p = engine.players.player;
    const pMeta = window.GAME_DATA.FACTION_META[engine.playerFaction];
    $('player-title').textContent = `💎 ${pMeta.name}魔力`;
    $('player-mana-text').textContent = `${p.mana} / ${p.maxMana}`;

    const gems = $('mana-gems');
    gems.innerHTML = '';
    const gemCount = Math.min(Math.max(p.maxMana, 1), 12);
    for (let i = 0; i < gemCount; i++) {
      const g = document.createElement('div');
      g.className = `mana-gem ${i < p.mana ? 'filled' : ''}`;
      gems.appendChild(g);
    }

    const beastBtn = $('btn-beast-tame');
    if (selectedUnit && engine.canBeastTame(selectedUnit)) {
      beastBtn.classList.remove('hidden');
      beastBtn.textContent = beastTameMode ? '取消驯兽撤回' : `🐾 发动【驯兽】撤回支援线`;
    } else {
      beastBtn.classList.add('hidden');
    }

    const endBtn = $('btn-end-turn');
    endBtn.disabled = !(engine.phase === 'playing' && engine.activeSide === 'player');

    const logList = $('log-list');
    logList.innerHTML = '';
    for (const item of engine.logs.slice(0, 26)) {
      const d = document.createElement('div');
      d.className = `log-item ${item.tone}`;
      d.textContent = item.msg;
      logList.appendChild(d);
    }
  }

  function renderCounters() {
    const pCnt = engine.players.player.counters;
    const eCnt = engine.players.ai.counters;
    $('player-cnt-num').textContent = pCnt.length;
    $('enemy-cnt-num').textContent = eCnt.length;

    const pBox = $('player-cnt-icons');
    pBox.innerHTML = '';
    for (const c of pCnt) {
      const pip = document.createElement('div');
      pip.className = 'counter-pip player-pip';
      pip.title = `${c.name}：${c.skillText}`;
      pip.addEventListener('mouseenter', () => renderInspector(c));
      pBox.appendChild(pip);
    }

    const eBox = $('enemy-cnt-icons');
    eBox.innerHTML = '';
    for (let i = 0; i < eCnt.length; i++) {
      const pip = document.createElement('div');
      pip.className = 'counter-pip enemy-pip';
      pip.title = '敌方暗置反制咒语（触发条件未知）';
      eBox.appendChild(pip);
    }
  }

  function renderHand() {
    const p = engine.players.player;
    $('player-deck-count').textContent = `牌库 ${p.deck.length}/40`;

    const box = $('hand-cards');
    box.innerHTML = '';
    p.hand.forEach((card, idx) => {
      let hasTargets = true;
      if (card.type === 'unit') {
        hasTargets = engine.getValidDeploySlots('player').length > 0;
      } else if (card.type === 'order') {
        hasTargets = engine.getValidOrderTargets('player', card).length > 0;
      }
      const canPlay = engine.phase === 'playing' && engine.activeSide === 'player' && p.mana >= card.cost && hasTargets;
      const el = document.createElement('div');
      el.className = `hand-card faction-${card.faction} ${canPlay ? 'playable' : 'unplayable'} ${selectedHandIndex === idx ? 'selected' : ''}`;

      const topArt = card.type === 'unit'
        ? `<div class="hc-top-art-25d">${render25DPortraitHTML(card, true)}</div>`
        : `<div class="hc-top-art-25d">${render25DSpellHTML(card, true)}</div>`;

      const opBadge = card.type === 'unit' ? `<span class="hc-op" title="行动费 ${card.opCost}">${card.opCost}</span>` : '';

      const kwRow = card.type === 'unit'
        ? `<div class="hc-kw-row">${card.keywords.map(k => {
            const m = window.GAME_DATA.KEYWORD_META[k];
            return m ? `<span class="hc-kw-tag">${m.name}${k === 'heavyArmor' ? card.heavyArmor : ''}</span>` : '';
          }).join('')}</div>`
        : '';

      const bottomStats = card.type === 'unit'
        ? `<span class="stat-atk">${card.atk}</span><span class="stat-hp">${card.hp}</span>`
        : `<span class="hc-type-tag">${card.type === 'order' ? '指令' : '反制'}</span>`;

      el.innerHTML = `
        <div style="position:relative;">
          ${topArt}
          <span class="hc-cost" title="部署/魔力费 ${card.cost}">${card.cost}</span>
          ${opBadge}
        </div>
        <div class="hc-name">${card.name}</div>
        <div class="hc-skill-box">
          ${kwRow}
          <div class="hc-desc">${card.skillText}</div>
        </div>
        ${bottomStats}
      `;

      // Only bind hover inspector on true mouse devices so iPad/phone taps trigger immediately!
      if (!isTouchDevice()) {
        el.addEventListener('mouseenter', () => renderInspector(card));
        bind25DParallax(el);
        el.addEventListener('mouseleave', () => hideInspector());
      }
      el.addEventListener('click', () => onHandCardClick(idx));
      box.appendChild(el);
    });
  }

  let inspectAutoHideTimer = null;
  const isTouchDevice = () => window.matchMedia && window.matchMedia('(hover: none)').matches;

  function hideInspector() {
    if (inspectAutoHideTimer) {
      clearTimeout(inspectAutoHideTimer);
      inspectAutoHideTimer = null;
    }
    const box = $('card-inspector');
    if (box) box.classList.add('hidden');
  }

  function renderInspector(item) {
    const box = $('card-inspector');
    box.classList.remove('hidden');
    if (inspectAutoHideTimer) clearTimeout(inspectAutoHideTimer);
    if (isTouchDevice()) {
      inspectAutoHideTimer = setTimeout(() => hideInspector(), 3500);
    }
    const closeBtn = `<button class="inspect-close-btn" title="关闭">✕</button>`;
    if (item.kind === 'hq') {
      const meta = window.GAME_DATA.FACTION_META[item.faction];
      const sideLabel = item.owner === 'player' ? '我方学院' : '敌方学院';
      box.innerHTML = `
        ${closeBtn}
        <img class="inspect-card-art" src="${meta.hqImage}" alt="${item.name}" style="height:132px;" />
        <div class="inspect-title">${item.name}</div>
        <div class="inspect-sub">${sideLabel} · ${meta.enName}</div>
        <div class="inspect-stats"><span class="pill" style="background:rgba(192,57,43,0.45);border-color:#ff8a80;color:#fff;font-weight:800;">❤️ 当前血量 ${item.hp} / ${item.maxHp}</span></div>
        <div class="inspect-desc">${meta.hqDesc}<br/><br/>紧挨本学院的空位可直接部署人物。</div>
      `;
      return;
    }

    const isUnit = item.type === 'unit' || item.kind === 'unit';
    const artHtml = isUnit
      ? `<div class="inspect-art-25d">${render25DPortraitHTML(item, true)}</div>`
      : `<div class="inspect-art-25d">${render25DSpellHTML(item, true)}</div>`;

    const statsHtml = isUnit
      ? `<span class="pill">部署 ${item.cost}费</span>
         <span class="pill">行动 ${item.opCost}费</span>
         <span class="pill">攻 ${item.atk} / 血 ${item.hp}</span>
         <span class="pill">射程 ${item.range}格</span>`
      : `<span class="pill">${item.type === 'order' ? '指令卡' : '反制卡'}</span>
         <span class="pill">魔力 ${item.cost}费</span>`;

    const kwList = isUnit && item.keywords && item.keywords.length > 0
      ? `<div class="inspect-kw-list">${item.keywords.map(k => {
          const m = window.GAME_DATA.KEYWORD_META[k];
          if (!m) return '';
          const usedNote = k === 'illusion' && item.illusionUsed ? '（已消耗）' : '';
          return `<div class="inspect-kw-item"><strong>${m.icon} ${m.name}${usedNote}</strong>：${m.desc}</div>`;
        }).join('')}</div>`
      : '';

    box.innerHTML = `
      ${closeBtn}
      ${artHtml}
      <div class="inspect-title">${item.name}</div>
      <div class="inspect-sub">${item.enName || ''} ${item.role ? '· ' + item.role : ''}</div>
      <div class="inspect-stats">${statsHtml}</div>
      ${kwList}
      <div class="inspect-desc">${item.skillText}</div>
    `;
  }

  // ==================== Click Interactions ====================
  function onHandCardClick(idx) {
    if (!engine || engine.phase !== 'playing' || engine.activeSide !== 'player') return;
    const card = engine.players.player.hand[idx];
    if (!card) return;

    if (engine.players.player.mana < card.cost) {
      $('phase-banner').textContent = `⚠️ 魔力不足！施放【${card.name}】需要 ${card.cost} 点魔力（当前 ${engine.players.player.mana} 点）。`;
      return;
    }

    // Check if targeted order has any valid targets on board
    if (card.type === 'order' && card.targetType !== 'none') {
      const validTargets = engine.getValidOrderTargets('player', card);
      if (validTargets.length === 0) {
        const needText = card.targetType === 'enemyUnit' ? '非烟幕的敌方人物' : '友方人物';
        $('phase-banner').textContent = `⚠️ 场上暂无【${card.name}】的合法目标（需要${needText}在场）！`;
        return;
      }
    }

    beastTameMode = false;
    selectedUnit = null;

    // Clicking an already-selected global order or countermeasure casts it immediately
    if (selectedHandIndex === idx) {
      if (card.type === 'order' && card.targetType === 'none') {
        if (engine.playOrder('player', idx)) {
          if (engine.mode === 'pvp') net.sendAction('playOrder', { handIndex: idx, targetRow: -1, targetCol: -1 });
        }
        selectedHandIndex = null;
        renderAll();
        return;
      }
      if (card.type === 'counter') {
        if (engine.playCounter('player', idx)) {
          if (engine.mode === 'pvp') net.sendAction('playCounter', { handIndex: idx });
        }
        selectedHandIndex = null;
        renderAll();
        return;
      }
      selectedHandIndex = null;
      renderAll();
      return;
    }

    selectedHandIndex = idx;
    renderInspector(card);
    renderAll();
  }

  function onBoardCellClick(r, c) {
    if (!engine) return;

    // 1. Setup HQ phase
    if (engine.phase === 'setup_hq') {
      if (!engine.players.player.hqPos && engine.placeHQ('player', r, c)) {
        if (engine.mode === 'pvp') net.sendAction('placeHQ', { row: r, col: c });
        renderAll();
      }
      return;
    }

    if (engine.phase !== 'playing' || engine.activeSide !== 'player') {
      const inspectCell = engine.board[r][c];
      if (inspectCell && (inspectCell.kind === 'hq' || inspectCell.kind === 'unit')) {
        renderInspector(inspectCell);
      } else {
        hideInspector();
      }
      return;
    }

    // 2. Beast Taming retreat target click
    if (beastTameMode && selectedUnit) {
      const fr = selectedUnit.row, fc = selectedUnit.col;
      if (engine.executeBeastTame(selectedUnit, c)) {
        if (engine.mode === 'pvp') net.sendAction('executeBeastTame', { fromRow: fr, fromCol: fc, toCol: c });
        beastTameMode = false;
        selectedUnit = null;
        renderAll();
        return;
      }
      beastTameMode = false;
    }

    // 3. Playing a selected hand card onto a board cell
    if (selectedHandIndex !== null) {
      const card = engine.players.player.hand[selectedHandIndex];
      const hIdx = selectedHandIndex;
      if (card) {
        if (card.type === 'unit' && engine.deployUnit('player', hIdx, r, c)) {
          if (engine.mode === 'pvp') net.sendAction('deployUnit', { handIndex: hIdx, row: r, col: c });
          selectedHandIndex = null;
          renderAll();
          return;
        }
        if (card.type === 'order' && card.targetType === 'none' && engine.playOrder('player', hIdx)) {
          if (engine.mode === 'pvp') net.sendAction('playOrder', { handIndex: hIdx, targetRow: -1, targetCol: -1 });
          selectedHandIndex = null;
          renderAll();
          return;
        }
        if (card.type === 'counter' && engine.playCounter('player', hIdx)) {
          if (engine.mode === 'pvp') net.sendAction('playCounter', { handIndex: hIdx });
          selectedHandIndex = null;
          renderAll();
          return;
        }
        if (card.type === 'order' && card.targetType !== 'none' && engine.playOrder('player', hIdx, r, c)) {
          if (engine.mode === 'pvp') net.sendAction('playOrder', { handIndex: hIdx, targetRow: r, targetCol: c });
          selectedHandIndex = null;
          renderAll();
          return;
        }
      }
      selectedHandIndex = null;
    }

    // 4. Acting with an already selected board unit (move or attack)
    if (selectedUnit) {
      if (selectedUnit.row === r && selectedUnit.col === c) {
        selectedUnit = null;
        renderAll();
        return;
      }
      const fr = selectedUnit.row, fc = selectedUnit.col;
      if (engine.moveUnit(selectedUnit, r, c)) {
        if (engine.mode === 'pvp') net.sendAction('moveUnit', { fromRow: fr, fromCol: fc, toRow: r, toCol: c });
        // Keep unit selected if it can still attack or beast-tame
        if (engine.getValidAttackTargets(selectedUnit).length === 0 && !engine.canBeastTame(selectedUnit)) {
          selectedUnit = null;
        }
        renderAll();
        return;
      }
      if (engine.attackTarget(selectedUnit, r, c)) {
        if (engine.mode === 'pvp') net.sendAction('attackTarget', { fromRow: fr, fromCol: fc, toRow: r, toCol: c });
        if (selectedUnit.hp <= 0 || (engine.getValidAttackTargets(selectedUnit).length === 0 && !engine.canBeastTame(selectedUnit))) {
          selectedUnit = null;
        }
        renderAll();
        return;
      }
    }

    // 5. Select a friendly board unit, or inspect HQ / enemy unit on tap (crucial for iPad/touch!)
    const cell = engine.board[r][c];
    if (cell && cell.kind === 'unit' && cell.owner === 'player') {
      selectedUnit = cell;
      renderInspector(cell);
    } else if (cell && (cell.kind === 'hq' || cell.kind === 'unit')) {
      selectedUnit = null;
      renderInspector(cell);
    } else {
      selectedUnit = null;
      hideInspector();
    }
    renderAll();
  }

  // ==================== Visual FX ====================
  function getCellCenter(r, c) {
    const el = document.querySelector(`.board-cell[data-row="${r}"][data-col="${c}"]`);
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  }

  function drawBeam(fr, fc, tr, tc, owner, isMove = false) {
    const p1 = getCellCenter(fr, fc);
    const p2 = getCellCenter(tr, tc);
    if (!p1 || !p2) return;
    const svg = $('fx-overlay');
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', p1.x);
    line.setAttribute('y1', p1.y);
    line.setAttribute('x2', p2.x);
    line.setAttribute('y2', p2.y);
    const faction = owner === 'player' ? engine.playerFaction : engine.aiFaction;
    line.setAttribute('stroke', isMove ? '#5ac8fa' : (faction === 'hogwarts' ? '#ff6b4a' : '#74d0ff'));
    line.setAttribute('stroke-width', isMove ? '4' : '5');
    if (isMove) line.setAttribute('stroke-dasharray', '6 4');
    line.setAttribute('stroke-linecap', 'round');
    line.style.filter = 'drop-shadow(0 0 8px currentColor)';
    svg.appendChild(line);
    setTimeout(() => line.remove(), 480);
  }

  function spawnFloatText(r, c, text, cls) {
    const pos = getCellCenter(r, c);
    if (!pos) return;
    const el = document.createElement('div');
    el.className = `damage-float ${cls}`;
    el.textContent = text;
    el.style.left = `${pos.x}px`;
    el.style.top = `${pos.y}px`;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 920);
  }

  function showQuoteToast(unit) {
    if (!unit || !unit.quote) return;
    const layer = $('vfx-layer');
    if (!layer) return;
    // Remove previous quote toast so they stay crisp
    layer.querySelectorAll('.quote-toast').forEach(el => el.remove());

    const el = document.createElement('div');
    el.className = `quote-toast faction-${unit.faction}`;
    el.innerHTML = `
      <img src="${unit.portrait}" alt="${unit.name}" />
      <div>
        <div class="quote-toast-name">${unit.name}</div>
        <div class="quote-toast-text">「${unit.quote}」</div>
      </div>
    `;
    layer.appendChild(el);
    setTimeout(() => el.remove(), 3150);
  }

  function spawnSpellVFX(card, targetRow, targetCol, side) {
    const layer = $('vfx-layer');
    if (!layer) return;

    // Pick magical color by spell type
    let color = card.faction === 'hogwarts' ? '#ffd54f' : '#74d0ff';
    if (card.effect) {
      if (card.effect.type.includes('damage')) color = '#ff5c5c';
      else if (card.effect.type.includes('heal')) color = '#5ee28a';
      else if (card.effect.type.includes('charm') || card.effect.type.includes('debuff')) color = '#e08cff';
      else if (card.effect.type.includes('aoe')) color = card.faction === 'hogwarts' ? '#e8f5ff' : '#60c8ff';
    }

    let x = window.innerWidth / 2;
    let y = window.innerHeight / 2;
    const isGlobal = targetRow === undefined || targetRow < 0;
    if (!isGlobal) {
      const pos = getCellCenter(targetRow, targetCol);
      if (pos) { x = pos.x; y = pos.y; }
      // Draw wand spell beam from caster's HQ to target!
      const hq = engine.getHQ(side);
      if (hq) drawBeam(hq.row, hq.col, targetRow, targetCol, side, false);
    }

    const burst = document.createElement('div');
    burst.className = `spell-burst ${isGlobal ? 'global-burst' : ''}`;
    burst.style.left = `${x}px`;
    burst.style.top = `${y}px`;
    burst.style.setProperty('--fx-color', color);
    layer.appendChild(burst);

    const callout = document.createElement('div');
    callout.className = 'spell-callout';
    callout.style.left = `${x}px`;
    callout.style.top = `${y}px`;
    callout.style.setProperty('--fx-color', color);
    callout.textContent = `${card.icon || '✨'} ${card.name}！`;
    layer.appendChild(callout);

    setTimeout(() => {
      burst.remove();
      callout.remove();
    }, 1200);
  }

  function showGameOver(winner) {
    const pMeta = window.GAME_DATA.FACTION_META[engine.playerFaction];
    const aMeta = window.GAME_DATA.FACTION_META[engine.aiFaction];
    $('gameover-title').textContent = winner === 'player' ? '🏆 学院决斗胜利！' : '💔 学院决斗惜败';
    $('gameover-desc').textContent = winner === 'player'
      ? `恭喜！你率领【${pMeta.name}】在 ${engine.turnNumber} 回合内攻破了【${aMeta.hqName}】！`
      : `【${aMeta.name}】攻破了你的【${pMeta.hqName}】。重整旗鼓再来一局吧！`;
    $('gameover-modal').classList.remove('hidden');
  }

  // ==================== Graveyard / Discarded Cards Modal ====================
  function renderGraveyard(filter = 'all') {
    const box = $('graveyard-content');
    if (!engine || !box) return;
    const list = engine.graveyard.filter(g => filter === 'all' || g.owner === filter);
    if (list.length === 0) {
      box.innerHTML = `<div style="text-align:center;padding:36px;opacity:0.75;font-size:0.95rem;">目前还没有离场的卡牌。</div>`;
      return;
    }
    box.innerHTML = `<div class="codex-grid">${list.map(g => {
      const isBB = g.faction === 'beauxbatons';
      const sideLabel = g.owner === 'player' ? '我方' : '敌方(AI)';
      const kindLabel = g.kind === 'unit' ? '人物退场' : (g.kind === 'order' ? '指令已用' : '反制触发');
      const art = g.kind === 'unit'
        ? `<div class="codex-art-25d">${render25DPortraitHTML(g, true)}</div>`
        : `<div class="codex-art-25d">${render25DSpellHTML(g, true)}</div>`;
      return `
        <div class="codex-card ${isBB ? 'bb' : ''}">
          ${art}
          <div class="codex-card-body">
            <div class="codex-card-head">
              <span>${g.name}</span>
              <span style="font-size:0.68rem;opacity:0.75;">第${g.turn}回合</span>
            </div>
            <div style="display:flex;justify-content:space-between;font-size:0.7rem;font-weight:700;">
              <span>${sideLabel} · ${kindLabel}</span>
              <span>${g.cost}费</span>
            </div>
            <div style="font-size:0.72rem;line-height:1.38;background:rgba(139,30,36,0.1);padding:4px 6px;border-radius:6px;color:#4a1812;font-weight:700;">
              效果：${g.outcome}
            </div>
          </div>
        </div>
      `;
    }).join('')}</div>`;
  }

  // ==================== Codex Modal (All 80 Cards) ====================
  function renderCodex(factionId) {
    const { units, orders, counters } = window.GAME_DATA.getCodexCards(factionId);
    const isBB = factionId === 'beauxbatons';
    const orderTotal = orders.reduce((s, o) => s + (o.copies || 1), 0);

    const section = (title, items) => `
      <h3 style="color:#f4d88c;margin:12px 0 8px;">${title}</h3>
      <div class="codex-grid">
        ${items.map(c => {
          const isUnit = c.type === 'unit';
          const art = isUnit
            ? `<div class="codex-art-25d">${render25DPortraitHTML(c, true)}</div>`
            : `<div class="codex-art-25d">${render25DSpellHTML(c, true)}</div>`;
          const stats = isUnit
            ? `<span>部署${c.cost} / 行动${c.opCost} · 射程${c.range}</span><span>⚔️${c.atk} ❤️${c.hp}</span>`
            : `<span>魔力 ${c.cost}费</span><span>×${c.copies || 1}张</span>`;
          const kws = isUnit && c.keywords.length
            ? `<div style="display:flex;gap:3px;flex-wrap:wrap;">${c.keywords.map(k => {
                const m = window.GAME_DATA.KEYWORD_META[k];
                return m ? `<span class="hc-kw-tag">${m.icon}${m.name}${k === 'heavyArmor' ? c.heavyArmor : ''}</span>` : '';
              }).join('')}</div>`
            : '';
          return `
            <div class="codex-card ${isBB ? 'bb' : ''}">
              ${art}
              <div class="codex-card-body">
                <div class="codex-card-head"><span>${c.name}</span><span style="font-size:0.68rem;opacity:0.7;">${c.role || (c.type === 'order' ? '指令' : '反制')}</span></div>
                <div style="display:flex;justify-content:space-between;font-size:0.7rem;font-weight:700;">${stats}</div>
                ${kws}
                <div style="font-size:0.7rem;line-height:1.35;color:#3d2d20;">${c.skillText}</div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;

    $('codex-content').innerHTML =
      section(`人物卡（${units.length} 张 · 不重复）`, units) +
      section(`指令卡（共 ${orderTotal} 张 · 同名最多3张）`, orders) +
      section(`反制卡（${counters.length} 张 · 不重复）`, counters);
    $('codex-content').querySelectorAll('.codex-card').forEach(cardEl => bind25DParallax(cardEl));
  }

  // ==================== Event Bindings ====================
  document.querySelectorAll('.faction-card').forEach(card => {
    card.addEventListener('click', () => startNewGame(card.dataset.faction));
  });

  $('btn-end-turn').addEventListener('click', () => {
    hideInspector();
    if (engine && engine.phase === 'playing' && engine.activeSide === 'player') {
      if (engine.endTurn('player')) {
        if (engine.mode === 'pvp') net.sendAction('endTurn');
      }
      renderAll();
    }
  });

  // Tap/click the floating inspector itself to immediately dismiss it
  $('card-inspector').addEventListener('click', () => hideInspector());

  $('btn-beast-tame').addEventListener('click', () => {
    if (!selectedUnit || !engine.canBeastTame(selectedUnit)) return;
    beastTameMode = !beastTameMode;
    renderAll();
  });

  $('btn-switch-faction').addEventListener('click', () => {
    sfx.stopBGM();
    net.disconnect();
    $('game-screen').classList.add('hidden');
    $('gameover-modal').classList.add('hidden');
    $('select-screen').classList.remove('hidden');
  });

  $('btn-back-select').addEventListener('click', () => {
    sfx.stopBGM();
    net.disconnect();
    $('game-screen').classList.add('hidden');
    $('gameover-modal').classList.add('hidden');
    $('select-screen').classList.remove('hidden');
  });

  $('btn-rematch').addEventListener('click', () => {
    if (!engine) return;
    if (engine.mode === 'pvp') {
      net.sendRematch();
    } else {
      startNewGame(engine.playerFaction);
    }
  });

  // LAN PVP Lobby bindings
  $('btn-open-pvp').addEventListener('click', () => {
    $('pvp-status-msg').textContent = '';
    $('pvp-room-wait').classList.add('hidden');
    $('pvp-modal').classList.remove('hidden');
  });
  $('btn-close-pvp').addEventListener('click', () => {
    net.disconnect();
    $('pvp-modal').classList.add('hidden');
  });
  $('btn-pvp-host-hw').addEventListener('click', () => {
    net.createRoom('hogwarts').catch(e => { $('pvp-status-msg').textContent = e.message; });
  });
  $('btn-pvp-host-bb').addEventListener('click', () => {
    net.createRoom('beauxbatons').catch(e => { $('pvp-status-msg').textContent = e.message; });
  });
  $('btn-pvp-join').addEventListener('click', () => {
    const code = $('pvp-join-input').value.trim();
    if (!code) { $('pvp-status-msg').textContent = '请输入 4 位房间号！'; return; }
    net.joinRoom(code).catch(e => { $('pvp-status-msg').textContent = e.message; });
  });

  $('btn-bgm').addEventListener('click', () => {
    sfx.bgmEnabled = !sfx.bgmEnabled;
    if (sfx.bgmEnabled && engine) {
      sfx.startBGM(engine.playerFaction);
    } else {
      sfx.stopBGM();
    }
    $('btn-bgm').textContent = sfx.bgmEnabled ? '🎵 音乐' : '🔇 音乐关';
  });

  $('btn-upload-bgm').addEventListener('click', () => $('bgm-file-input').click());
  $('bgm-file-input').addEventListener('change', e => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    sfx.bgmEnabled = true;
    $('btn-bgm').textContent = '🎵 原声中';
    sfx.setCustomBGM(url);
  });

  $('btn-sound').addEventListener('click', () => {
    sfx.enabled = !sfx.enabled;
    if (!sfx.enabled) {
      sfx.stopBGM();
    } else if (sfx.bgmEnabled && engine) {
      sfx.startBGM(engine.playerFaction);
    }
    $('btn-sound').textContent = sfx.enabled ? '🔊 音效' : '🔇 静音';
  });

  // 3D Camera Orbit controls (buttons + right-click drag)
  let camRX = 26;
  let camRZ = 0;
  const updateCam = () => {
    document.documentElement.style.setProperty('--cam-rx', `${camRX}deg`);
    document.documentElement.style.setProperty('--cam-rz', `${camRZ}deg`);
  };
  $('btn-rot-left').addEventListener('click', () => {
    camRZ = Math.max(-42, camRZ - 14);
    updateCam();
  });
  $('btn-rot-right').addEventListener('click', () => {
    camRZ = Math.min(42, camRZ + 14);
    updateCam();
  });

  // Right-click drag anywhere on the board to freely orbit 3D camera!
  let orbiting = false;
  let lastX = 0, lastY = 0;
  window.addEventListener('contextmenu', e => {
    if (document.body.classList.contains('mode-3d') && !$('game-screen').classList.contains('hidden')) {
      e.preventDefault();
    }
  });
  window.addEventListener('mousedown', e => {
    if (e.button === 2 && document.body.classList.contains('mode-3d')) {
      orbiting = true;
      lastX = e.clientX;
      lastY = e.clientY;
    }
  });
  window.addEventListener('mousemove', e => {
    if (!orbiting) return;
    camRZ = Math.max(-55, Math.min(55, camRZ + (e.clientX - lastX) * 0.35));
    camRX = Math.max(15, Math.min(58, camRX - (e.clientY - lastY) * 0.25));
    lastX = e.clientX;
    lastY = e.clientY;
    updateCam();
  });
  window.addEventListener('mouseup', () => { orbiting = false; });

  // 3D / 2D perspective toggle
  $('btn-3d').addEventListener('click', () => {
    const is3D = document.body.classList.toggle('mode-3d');
    $('btn-3d').textContent = is3D ? '🧊 3D视角' : '📐 2D视角';
    if (is3D) { camRX = 38; camRZ = 0; updateCam(); }
  });

  // Fullscreen toggle
  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };
  $('btn-fullscreen').addEventListener('click', toggleFullscreen);
  $('btn-fullscreen-start').addEventListener('click', toggleFullscreen);
  const fsMobile = $('btn-fullscreen-m');
  if (fsMobile) fsMobile.addEventListener('click', toggleFullscreen);

  // Mobile dropdown menu toggle
  const mobMenuBtn = $('btn-mobile-menu');
  const desktopMenu = document.querySelector('.hud-actions-desktop');
  if (mobMenuBtn && desktopMenu) {
    mobMenuBtn.addEventListener('click', e => {
      e.stopPropagation();
      desktopMenu.classList.toggle('mobile-open');
    });
    desktopMenu.addEventListener('click', () => desktopMenu.classList.remove('mobile-open'));
    document.addEventListener('click', () => desktopMenu.classList.remove('mobile-open'));
  }

  // Battle Log & Graveyard modals
  $('btn-toggle-log').addEventListener('click', () => $('log-drawer').classList.toggle('hidden'));
  $('btn-close-log').addEventListener('click', () => $('log-drawer').classList.add('hidden'));

  $('btn-graveyard').addEventListener('click', () => {
    renderGraveyard('all');
    $('graveyard-modal').classList.remove('hidden');
  });
  $('btn-close-graveyard').addEventListener('click', () => $('graveyard-modal').classList.add('hidden'));
  document.querySelectorAll('[data-grave]').forEach(btn => {
    btn.addEventListener('click', () => renderGraveyard(btn.dataset.grave));
  });

  // Modals
  const openCodex = () => {
    renderCodex(engine ? engine.playerFaction : 'hogwarts');
    $('codex-modal').classList.remove('hidden');
  };
  $('btn-codex').addEventListener('click', openCodex);
  $('btn-open-codex-start').addEventListener('click', openCodex);
  $('btn-close-codex').addEventListener('click', () => $('codex-modal').classList.add('hidden'));

  document.querySelectorAll('[data-codex]').forEach(btn => {
    btn.addEventListener('click', () => renderCodex(btn.dataset.codex));
  });

  const openRules = () => $('rules-modal').classList.remove('hidden');
  $('btn-rules').addEventListener('click', openRules);
  $('btn-open-rules-start').addEventListener('click', openRules);
  $('btn-close-rules').addEventListener('click', () => $('rules-modal').classList.add('hidden'));

  // ==================== PWA Registration & Android Install Prompt ====================
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }

  let deferredInstallPrompt = null;
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferredInstallPrompt = e;
    const btn = $('btn-install-pwa');
    if (btn) btn.classList.remove('hidden');
  });

  const installBtn = $('btn-install-pwa');
  if (installBtn) {
    installBtn.addEventListener('click', async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      installBtn.classList.add('hidden');
    });
  }
})();
