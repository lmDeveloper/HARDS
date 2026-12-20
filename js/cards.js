// Complete balanced 40 + 40 card database based on the user's Hogwarts & Beauxbatons character sheets.
// Hogwarts: 18 unique characters (3 teachers + 15 students) + 17 orders (max 3 copies) + 5 unique countermeasures = 40
// Beauxbatons: 18 unique characters (8 core + 10 fanon students) + 20 orders (max 3 copies) + 2 unique countermeasures = 40

const KEYWORD_META = {
  blitz:        { name: '闪击', icon: '⚡', desc: '部署当回合即可移动或攻击' },
  guard:        { name: '守护', icon: '🛡️', desc: '保护相邻格友方与学院，敌方近战(射程1)须优先攻击本单位' },
  flying:       { name: '飞行', icon: '🪽', desc: '每回合可直线横/竖移动最多2格（不拐弯，可越障）' },
  beastTaming:  { name: '驯兽', icon: '🐾', desc: '每回合1次，可主动免费撤回己方支援阵线空位' },
  illusion:     { name: '幻术', icon: '🔮', desc: '限触发1次：将敌方使用的1张指令或触发的1张反制转为友方使用' },
  ambush:       { name: '伏击', icon: '🗡️', desc: '被攻击时先手反击，若直接击败进攻方则自身无伤' },
  fury:         { name: '连击', icon: '⚔️', desc: '每回合可发动2次攻击（每次仍需支付行动费）' },
  heavyArmor:   { name: '重甲', icon: '🧱', desc: '受到的所有伤害固定减免（括号内为减免值）' },
  shock:        { name: '震慑', icon: '💥', desc: '首次发动攻击时，目标无法反击' },
  smokescreen:  { name: '烟幕', icon: '🌫️', desc: '在移动或攻击前，无法被敌方指定为攻击或指令目标' },
  veteran:      { name: '老兵', icon: '⭐', desc: '进入敌方前线或存活于攻击后觉醒，永久获得 +1/+2' }
};

const FACTION_META = {
  hogwarts: {
    id: 'hogwarts',
    name: '霍格沃茨',
    enName: 'Hogwarts School of Witchcraft and Wizardry',
    hqName: '霍格沃茨城堡',
    hqImage: 'assets/hq_hogwarts.jpg',
    hqDesc: '古老而坚韧的魔法城堡。擅长防守反击、多重反制咒与伙伴护卫。',
    bg: 'assets/bg_hogwarts.jpg',
    crest: '🦁',
    color: '#8b1e24',
    accent: '#d4af37'
  },
  beauxbatons: {
    id: 'beauxbatons',
    name: '布斯巴顿',
    enName: 'Beauxbatons Academy of Magic',
    hqName: '布斯巴顿宫殿',
    hqImage: 'assets/hq_beauxbatons.jpg',
    hqDesc: '优雅华丽的法式魔法宫殿。擅长高频魔咒指令、低费拉扯与灵动控场。',
    bg: 'assets/bg_beauxbatons.jpg',
    crest: '🦋',
    color: '#3b78a8',
    accent: '#a8d5f7'
  }
};

// ==================== 霍格沃茨 18 位人物 (3 教师 + 15 学生，不重复) ====================
const HOGWARTS_UNITS = [
  {
    id: 'hw_justin', faction: 'hogwarts', type: 'unit', role: '学生',
    name: '贾斯汀·芬列里', enName: 'Justin Finch-Fletchley',
    portrait: 'assets/portraits/hw_justin.jpg',
    cost: 1, opCost: 1, atk: 1, hp: 3, range: 1,
    keywords: ['guard'], heavyArmor: 0,
    voicePitch: 1.08, voiceRate: 1.05,
    quote: '赫奇帕奇从不退缩，我来为大家殿后！',
    skillText: '赫奇帕奇守卫：温和忠诚，稳健守护相邻友军与学院。'
  },
  {
    id: 'hw_dean', faction: 'hogwarts', type: 'unit', role: '学生',
    name: '迪安·托马斯', enName: 'Dean Thomas',
    portrait: 'assets/portraits/hw_dean.jpg',
    cost: 1, opCost: 1, atk: 2, hp: 2, range: 1,
    keywords: ['blitz'], heavyArmor: 0,
    voicePitch: 1.02, voiceRate: 1.08,
    quote: '算我一个！为了霍格沃茨，冲啊！',
    skillText: '迅速支援：可当回合抢占前线。'
  },
  {
    id: 'hw_katie', faction: 'hogwarts', type: 'unit', role: '学生',
    name: '凯蒂·贝尔', enName: 'Katie Bell',
    portrait: 'assets/portraits/hw_katie.jpg',
    cost: 2, opCost: 1, atk: 2, hp: 2, range: 1,
    keywords: ['flying'], heavyArmor: 0,
    voicePitch: 1.2, voiceRate: 1.08,
    quote: '鬼飞球到手！看我从空中突破防线！',
    skillText: '格兰芬多追球手：直飞2格切入侧翼。'
  },
  {
    id: 'hw_ron', faction: 'hogwarts', type: 'unit', role: '学生',
    name: '罗恩·韦斯莱', enName: 'Ron Weasley',
    portrait: 'assets/portraits/hw_ron.jpg',
    cost: 2, opCost: 1, atk: 2, hp: 4, range: 1,
    keywords: ['guard'], heavyArmor: 0,
    voicePitch: 0.96, voiceRate: 1.04,
    quote: '想碰我的朋友？先过我这关再说！',
    onDeploy: { type: 'buffAdjacent', atk: 0, hp: 1 },
    skillText: '登场：使相邻友方人物 +1 生命；坚定护卫友军与学院。'
  },
  {
    id: 'hw_luna', faction: 'hogwarts', type: 'unit', role: '学生',
    name: '卢娜·洛夫古德', enName: 'Luna Lovegood',
    portrait: 'assets/portraits/hw_luna.jpg',
    cost: 2, opCost: 1, atk: 2, hp: 3, range: 2,
    keywords: ['smokescreen', 'beastTaming'], heavyArmor: 0,
    voicePitch: 1.25, voiceRate: 0.92,
    quote: '别担心，我的防妖眼镜能看穿所有隐藏的秘密。',
    onDeploy: { type: 'revealEnemies' },
    skillText: '登场：洞悉真相，破除敌方全场烟幕；远程偷袭后可驯兽撤回。'
  },
  {
    id: 'hw_seamus', faction: 'hogwarts', type: 'unit', role: '学生',
    name: '西莫·斐尼甘', enName: 'Seamus Finnigan',
    portrait: 'assets/portraits/hw_seamus.jpg',
    cost: 2, opCost: 1, atk: 3, hp: 2, range: 2,
    keywords: ['shock'], heavyArmor: 0,
    voicePitch: 1.06, voiceRate: 1.12,
    quote: '小心点！我的魔咒一不小心就会轰地炸开！',
    onDeploy: { type: 'damageRandomEnemy', amount: 1 },
    skillText: '登场：魔咒爆破，对一名随机敌方人物造成 1 点伤害。'
  },
  {
    id: 'hw_neville', faction: 'hogwarts', type: 'unit', role: '学生',
    name: '纳威·隆巴顿', enName: 'Neville Longbottom',
    portrait: 'assets/portraits/hw_neville.jpg',
    cost: 3, opCost: 1, atk: 2, hp: 4, range: 1,
    keywords: ['guard', 'veteran'], heavyArmor: 0,
    voicePitch: 0.98, voiceRate: 0.98,
    quote: '我不会再害怕了，我会一直守在这里！',
    skillText: '草药与勇气：进入敌方前线或战后觉醒(+1/+2)。'
  },
  {
    id: 'hw_draco', faction: 'hogwarts', type: 'unit', role: '学生',
    name: '德拉科·马尔福', enName: 'Draco Malfoy',
    portrait: 'assets/portraits/hw_draco.jpg',
    cost: 3, opCost: 1, atk: 3, hp: 3, range: 1,
    keywords: ['flying', 'smokescreen'], heavyArmor: 0,
    voicePitch: 0.95, voiceRate: 1.02,
    quote: '哼，见识一下斯莱特林找球手的优雅吧。',
    skillText: '斯莱特林找球手：隐蔽潜伏，直线疾飞2格突袭。'
  },
  {
    id: 'hw_roger', faction: 'hogwarts', type: 'unit', role: '学生',
    name: '罗杰·戴维斯', enName: 'Roger Davies',
    portrait: 'assets/portraits/hw_roger.jpg',
    cost: 3, opCost: 1, atk: 3, hp: 3, range: 1,
    keywords: ['flying', 'shock'], heavyArmor: 0,
    voicePitch: 1.0, voiceRate: 1.05,
    quote: '拉文克劳制霸天空，准备迎接俯冲！',
    skillText: '拉文克劳队长：高空俯冲，首攻免反击。'
  },
  {
    id: 'hw_fred', faction: 'hogwarts', type: 'unit', role: '学生',
    name: '弗雷德·韦斯莱', enName: 'Fred Weasley',
    portrait: 'assets/portraits/hw_fred.jpg',
    cost: 3, opCost: 1, atk: 3, hp: 3, range: 1,
    keywords: ['blitz', 'flying'], heavyArmor: 0,
    voicePitch: 1.08, voiceRate: 1.12,
    quote: '各位观众，韦斯莱魔法烟花正式开演啦！',
    onDeath: { type: 'damageEnemyHQ', amount: 2 },
    skillText: '退场：引爆韦斯莱烟花，对敌方学院造成 2 点伤害。'
  },
  {
    id: 'hw_george', faction: 'hogwarts', type: 'unit', role: '学生',
    name: '乔治·韦斯莱', enName: 'George Weasley',
    portrait: 'assets/portraits/hw_george.jpg',
    cost: 3, opCost: 1, atk: 3, hp: 3, range: 1,
    keywords: ['blitz', 'ambush'], heavyArmor: 0,
    voicePitch: 1.05, voiceRate: 1.1,
    quote: '猜猜我兜里藏了什么恶作剧陷阱？',
    onDeath: { type: 'draw', amount: 1 },
    skillText: '退场：留下魔法把戏，让我方抽 1 张牌。'
  },
  {
    id: 'hw_ginny', faction: 'hogwarts', type: 'unit', role: '学生',
    name: '金妮·韦斯莱', enName: 'Ginny Weasley',
    portrait: 'assets/portraits/hw_ginny.jpg',
    cost: 4, opCost: 1, atk: 4, hp: 3, range: 2,
    keywords: ['flying', 'shock'], heavyArmor: 0,
    voicePitch: 1.18, voiceRate: 1.08,
    quote: '别小看我，尝尝蝙蝠精魔咒的厉害！',
    onDeploy: { type: 'damageRandomEnemy', amount: 2 },
    skillText: '登场：蝙蝠精魔咒，对随机敌方人物造成 2 点伤害。'
  },
  {
    id: 'hw_cedric', faction: 'hogwarts', type: 'unit', role: '学生',
    name: '塞德里克·迪戈里', enName: 'Cedric Diggory',
    portrait: 'assets/portraits/hw_cedric.jpg',
    cost: 4, opCost: 1, atk: 4, hp: 5, range: 1,
    keywords: ['blitz', 'guard'], heavyArmor: 0,
    voicePitch: 0.94, voiceRate: 1.0,
    quote: '以霍格沃茨勇士之名，公平一战！',
    onDeploy: { type: 'healHQ', amount: 2 },
    skillText: '登场：三强勇士鼓舞士气，为己方学院恢复 2 点生命。'
  },
  {
    id: 'hw_hermione', faction: 'hogwarts', type: 'unit', role: '学生',
    name: '赫敏·格兰杰', enName: 'Hermione Granger',
    portrait: 'assets/portraits/hw_hermione.jpg',
    cost: 4, opCost: 1, atk: 3, hp: 4, range: 2,
    keywords: ['illusion'], heavyArmor: 0,
    voicePitch: 1.18, voiceRate: 1.06,
    quote: '这个咒语我早就背熟了，看我的反制吧！',
    onDeploy: { type: 'drawAndMana', draw: 1, mana: 1 },
    skillText: '登场：抽 1 张牌并回复 1 点魔力；幻术限 1 次窃取敌方指令/反制。'
  },
  {
    id: 'hw_harry', faction: 'hogwarts', type: 'unit', role: '学生',
    name: '哈利·波特', enName: 'Harry Potter',
    portrait: 'assets/portraits/hw_harry.jpg',
    cost: 5, opCost: 1, atk: 4, hp: 5, range: 2,
    keywords: ['blitz', 'flying', 'veteran'], heavyArmor: 0,
    voicePitch: 1.0, voiceRate: 1.05,
    quote: '除你武器！霍格沃茨是我的家，我绝不退让！',
    onDeploy: { type: 'weakenStrongestEnemy', atkDelta: -2 },
    skillText: '登场：除你武器，使敌方攻击力最高的人物攻击力 -2（1回合）。'
  },
  {
    id: 'hw_hagrid', faction: 'hogwarts', type: 'unit', role: '教师',
    name: '鲁伯·海格', enName: 'Rubeus Hagrid',
    portrait: 'assets/portraits/hw_hagrid.jpg',
    cost: 5, opCost: 2, atk: 4, hp: 7, range: 1,
    keywords: ['guard', 'heavyArmor', 'beastTaming'], heavyArmor: 1,
    voicePitch: 0.68, voiceRate: 0.9,
    quote: '哈哈，小咒语对我可没用！大伙儿躲我身后！',
    onDeploy: { type: 'buffAdjacent', atk: 1, hp: 1 },
    skillText: '登场：使相邻友方人物 +1/+1；重甲1+守护，可驯兽撤回。'
  },
  {
    id: 'hw_mcgonagall', faction: 'hogwarts', type: 'unit', role: '教师',
    name: '米勒娃·麦格', enName: 'Minerva McGonagall',
    portrait: 'assets/portraits/hw_mcgonagall.jpg',
    cost: 6, opCost: 2, atk: 5, hp: 6, range: 2,
    keywords: ['fury', 'ambush'], heavyArmor: 0,
    voicePitch: 0.92, voiceRate: 0.95,
    quote: '石墩出动！我一直很想用用这个咒语。',
    onDeploy: { type: 'buffRandomFriendly', atk: 1, hp: 2 },
    skillText: '登场：变形护卫，使一名随机友方人物获得 +1/+2。'
  },
  {
    id: 'hw_dumbledore', faction: 'hogwarts', type: 'unit', role: '教师',
    name: '阿不思·邓布利多', enName: 'Albus Dumbledore',
    portrait: 'assets/portraits/hw_dumbledore.jpg',
    cost: 7, opCost: 2, atk: 6, hp: 7, range: 3,
    keywords: ['illusion', 'shock'], heavyArmor: 0,
    voicePitch: 0.72, voiceRate: 0.86,
    quote: '即便在最黑暗的时刻，也不要忘记点亮心中的灯光。',
    onDeploy: { type: 'healHQAndBuffAll', heal: 3, atk: 1, hp: 1 },
    skillText: '登场：学院恢复 3 血并使所有友方人物 +1/+1；3格射程+幻术。'
  }
];

// ==================== 霍格沃茨 17 张指令 (同名最多 3 张) ====================
const HOGWARTS_ORDERS = [
  {
    id: 'hw_ord_stupefy', faction: 'hogwarts', type: 'order', copies: 3,
    name: '昏昏倒地', enName: 'Stupefy', icon: '🔴',
    cost: 2, targetType: 'enemyUnit',
    effect: { type: 'damage', amount: 3 },
    skillText: '对任意一名敌方人物造成 3 点伤害。'
  },
  {
    id: 'hw_ord_expelliarmus', faction: 'hogwarts', type: 'order', copies: 3,
    name: '除你武器', enName: 'Expelliarmus', icon: '⚡',
    cost: 1, targetType: 'enemyUnit',
    effect: { type: 'debuffAndDraw', atkDelta: -2, draw: 1 },
    skillText: '使一名敌方人物攻击力 -2（持续1回合），并抽 1 张牌。'
  },
  {
    id: 'hw_ord_map', faction: 'hogwarts', type: 'order', copies: 2,
    name: '活点地图', enName: "Marauder's Map", icon: '🗺️',
    cost: 1, targetType: 'none',
    effect: { type: 'revealAndDraw', draw: 1 },
    skillText: '抽 1 张牌，破除敌方全场所有烟幕状态。'
  },
  {
    id: 'hw_ord_protego_max', faction: 'hogwarts', type: 'order', copies: 2,
    name: '铁甲护身', enName: 'Protego Maxima', icon: '🛡️',
    cost: 2, targetType: 'friendlyUnit',
    effect: { type: 'buff', atk: 1, hp: 2, addKeyword: 'guard' },
    skillText: '使一名友方人物获得 +1/+2 和【守护】。'
  },
  {
    id: 'hw_ord_dittany', faction: 'hogwarts', type: 'order', copies: 2,
    name: '白鲜香精', enName: 'Essence of Dittany', icon: '🧪',
    cost: 2, targetType: 'friendlyAny',
    effect: { type: 'heal', amount: 4 },
    skillText: '为己方学院或一名友方人物恢复 4 点生命。'
  },
  {
    id: 'hw_ord_felix', faction: 'hogwarts', type: 'order', copies: 2,
    name: '福灵剂', enName: 'Felix Felicis', icon: '✨',
    cost: 3, targetType: 'none',
    effect: { type: 'drawAndFreeOp', draw: 2 },
    skillText: '抽 2 张牌，并使本回合所有友方人物下次行动费变为 0。'
  },
  {
    id: 'hw_ord_sectumsempra', faction: 'hogwarts', type: 'order', copies: 2,
    name: '神锋无影', enName: 'Sectumsempra', icon: '🗡️',
    cost: 4, targetType: 'enemyUnit',
    effect: { type: 'damageSuppress', amount: 5 },
    skillText: '对一名敌方人物造成 5 点伤害并【压制】（清除全部词条与增益）。'
  },
  {
    id: 'hw_ord_patronus', faction: 'hogwarts', type: 'order', copies: 1,
    name: '呼神护卫', enName: 'Expecto Patronum', icon: '🦌',
    cost: 5, targetType: 'none',
    effect: { type: 'aoeAndHealHQ', amount: 2, healHQ: 3 },
    skillText: '对敌方全场所有人物造成 2 点伤害，并为己方学院恢复 3 点生命。'
  }
];

// ==================== 霍格沃茨 5 张反制 (全部不重复) ====================
const HOGWARTS_COUNTERS = [
  {
    id: 'hw_cnt_impedimenta', faction: 'hogwarts', type: 'counter', copies: 1,
    name: '障碍重重', enName: 'Impedimenta', icon: '🚧',
    cost: 1, trigger: 'onEnemyMove',
    skillText: '反制：敌方人物移动时触发，将其弹回原格并使其攻击力永久 -1。'
  },
  {
    id: 'hw_cnt_protego', faction: 'hogwarts', type: 'counter', copies: 1,
    name: '盔甲护身', enName: 'Protego', icon: '🔰',
    cost: 2, trigger: 'onEnemyAttack',
    skillText: '反制：敌方人物发起攻击时触发，抵消本次伤害并对攻击者造成 2 点反伤。'
  },
  {
    id: 'hw_cnt_petrificus', faction: 'hogwarts', type: 'counter', copies: 1,
    name: '统统石化', enName: 'Petrificus Totalus', icon: '🪨',
    cost: 2, trigger: 'onEnemyDeploy',
    skillText: '反制：敌方部署人物时触发，对其造成 1 点伤害并使其晕眩 1 回合。'
  },
  {
    id: 'hw_cnt_confundo', faction: 'hogwarts', type: 'counter', copies: 1,
    name: '混淆咒', enName: 'Confundo', icon: '🌀',
    cost: 3, trigger: 'onEnemyOrder',
    skillText: '反制：敌方使用指令卡时触发，取消该指令并让我方抽 1 张牌。'
  },
  {
    id: 'hw_cnt_phoenix', faction: 'hogwarts', type: 'counter', copies: 1,
    name: '凤凰社援护', enName: "Order's Ambush", icon: '🔥',
    cost: 3, trigger: 'onFriendlyDeath',
    skillText: '反制：敌方回合击败我方人物时触发，对击杀者造成 4 点伤害并给学院回 2 血。'
  }
];

// ==================== 布斯巴顿 18 位人物 (2 前辈/校长 + 16 学生，不重复) ====================
const BEAUXBATONS_UNITS = [
  {
    id: 'bb_gabrielle', faction: 'beauxbatons', type: 'unit', role: '学生',
    name: '加布丽·德拉库尔', enName: 'Gabrielle Delacour',
    portrait: 'assets/portraits/bb_gabrielle.jpg',
    cost: 1, opCost: 1, atk: 1, hp: 3, range: 1,
    keywords: ['smokescreen'], heavyArmor: 0,
    voicePitch: 1.32, voiceRate: 1.06,
    quote: '姐姐别怕，我也会用魔法为大家加油的！',
    onDeploy: { type: 'healHQ', amount: 2 },
    skillText: '芙蓉之妹：媚娃亲和与潜能，烟幕自保并登场为学院回 2 血。'
  },
  {
    id: 'bb_luc', faction: 'beauxbatons', type: 'unit', role: '学生',
    name: '卢克·米勒弗伊', enName: 'Luc Millefeuille',
    portrait: 'assets/portraits/bb_luc.jpg',
    cost: 1, opCost: 1, atk: 2, hp: 2, range: 1,
    keywords: ['ambush'], heavyArmor: 0,
    voicePitch: 1.05, voiceRate: 1.06,
    quote: '尝一口刚出炉的附魔可颂吧，小心烫手哦！',
    skillText: '魔法甜点师：被攻击时先手反击。'
  },
  {
    id: 'bb_chloe', faction: 'beauxbatons', type: 'unit', role: '学生',
    name: '克洛伊·马松', enName: 'Chloé Masson',
    portrait: 'assets/portraits/bb_chloe.jpg',
    cost: 2, opCost: 1, atk: 2, hp: 2, range: 1,
    keywords: ['flying'], heavyArmor: 0,
    voicePitch: 1.22, voiceRate: 1.1,
    quote: '驾驭气流，比利牛斯山的风站在我这边！',
    skillText: '飞行新星：风流加速，每回合直飞2格。'
  },
  {
    id: 'bb_pierre', faction: 'beauxbatons', type: 'unit', role: '学生',
    name: '皮埃尔·勒克莱尔', enName: 'Pierre Leclerc',
    portrait: 'assets/portraits/bb_pierre.jpg',
    cost: 2, opCost: 1, atk: 2, hp: 4, range: 1,
    keywords: ['guard'], heavyArmor: 0,
    voicePitch: 0.94, voiceRate: 1.0,
    quote: '以级长的荣耀起誓，任何人都别想越过此线！',
    onDeploy: { type: 'buffAdjacent', atk: 0, hp: 1 },
    skillText: '登场：高级防护罩，使相邻友方人物 +1 生命。'
  },
  {
    id: 'bb_maxime_r', faction: 'beauxbatons', type: 'unit', role: '学生',
    name: '马克西姆·罗西尼奥尔', enName: 'Maxime Rossignol',
    portrait: 'assets/portraits/bb_maxime_r.jpg',
    cost: 2, opCost: 1, atk: 2, hp: 3, range: 2,
    keywords: ['smokescreen', 'beastTaming'], heavyArmor: 0,
    voicePitch: 1.04, voiceRate: 1.0,
    quote: '听，林间的鸣禽已经告诉我敌人藏在哪里了。',
    onDeploy: { type: 'revealEnemies' },
    skillText: '登场：飞鸟空中侦察，破除敌方全场烟幕；可驯兽撤回。'
  },
  {
    id: 'bb_lolita', faction: 'beauxbatons', type: 'unit', role: '学生',
    name: '洛莉塔·维拉德', enName: 'Lolita Villard',
    portrait: 'assets/portraits/bb_lolita.jpg',
    cost: 2, opCost: 1, atk: 3, hp: 2, range: 2,
    keywords: ['shock'], heavyArmor: 0,
    voicePitch: 1.2, voiceRate: 0.98,
    quote: '这缕特调花香，可不只是用来欣赏的呢。',
    onDeploy: { type: 'damageRandomEnemy', amount: 1 },
    skillText: '登场：特制香氛迷雾，对随机敌方人物造成 1 点伤害。'
  },
  {
    id: 'bb_adele', faction: 'beauxbatons', type: 'unit', role: '学生',
    name: '阿黛尔·博内特', enName: 'Adèle Bonnet',
    portrait: 'assets/portraits/bb_adele.jpg',
    cost: 3, opCost: 1, atk: 2, hp: 4, range: 1,
    keywords: ['guard', 'beastTaming'], heavyArmor: 0,
    voicePitch: 1.22, voiceRate: 1.0,
    quote: '温柔的神符飞马会守护我们平安无恙。',
    onDeploy: { type: 'healHQ', amount: 2 },
    skillText: '登场：治疗魔咒，为己方学院恢复 2 点生命；可驯兽撤回。'
  },
  {
    id: 'bb_lucien', faction: 'beauxbatons', type: 'unit', role: '学生',
    name: '卢西恩·拉瓦尔', enName: 'Lucien Lavoie',
    portrait: 'assets/portraits/bb_lucien.jpg',
    cost: 3, opCost: 1, atk: 3, hp: 3, range: 1,
    keywords: ['blitz', 'flying'], heavyArmor: 0,
    voicePitch: 1.0, voiceRate: 1.08,
    quote: '跟上我的速度！布斯巴顿魁地奇队全速突击！',
    onDeath: { type: 'damageEnemyHQ', amount: 2 },
    skillText: '退场：疾速鬼飞球余波，对敌方学院造成 2 点伤害。'
  },
  {
    id: 'bb_julien', faction: 'beauxbatons', type: 'unit', role: '学生',
    name: '朱利安·德拉库尔', enName: 'Julien Delacour',
    portrait: 'assets/portraits/bb_julien.jpg',
    cost: 3, opCost: 1, atk: 3, hp: 3, range: 1,
    keywords: ['flying', 'shock'], heavyArmor: 0,
    voicePitch: 1.02, voiceRate: 1.06,
    quote: '德拉库尔家族的球棒，可从不落空！',
    skillText: '优雅击球手：高空疾飞2格，首次击球无反击。'
  },
  {
    id: 'bb_monique', faction: 'beauxbatons', type: 'unit', role: '学生',
    name: '莫妮卡·勒菲弗', enName: 'Monique Lefèvre',
    portrait: 'assets/portraits/bb_monique.jpg',
    cost: 3, opCost: 1, atk: 3, hp: 3, range: 2,
    keywords: ['smokescreen', 'illusion'], heavyArmor: 0,
    voicePitch: 1.24, voiceRate: 1.0,
    quote: '随我的舞步起舞吧，真与幻只在一瞬之间。',
    skillText: '优雅舞者：舞步流光与幻影魔咒，烟幕隐匿并自带1次幻术窃取。'
  },
  {
    id: 'bb_baptiste', faction: 'beauxbatons', type: 'unit', role: '学生',
    name: '巴蒂斯特·莫罗', enName: 'Baptiste Moreau',
    portrait: 'assets/portraits/bb_baptiste.jpg',
    cost: 3, opCost: 1, atk: 3, hp: 3, range: 1,
    keywords: ['blitz', 'ambush'], heavyArmor: 0,
    voicePitch: 0.9, voiceRate: 1.02,
    quote: '黑魔法防御的精髓，在于抢在对手出杖之前。',
    onDeath: { type: 'draw', amount: 1 },
    skillText: '退场：传授防御心得，让我方抽 1 张牌。'
  },
  {
    id: 'bb_camille', faction: 'beauxbatons', type: 'unit', role: '学生',
    name: '卡米尔·洛朗', enName: 'Camille Laurent',
    portrait: 'assets/portraits/bb_camille.jpg',
    cost: 4, opCost: 1, atk: 4, hp: 3, range: 2,
    keywords: ['shock'], heavyArmor: 0,
    voicePitch: 1.16, voiceRate: 1.02,
    quote: '古代魔文已经解析完毕，魔力正源源涌来。',
    onDeploy: { type: 'drawAndMana', draw: 1, mana: 1 },
    skillText: '登场：古代魔文解析，抽 1 张牌并回复 1 点魔力。'
  },
  {
    id: 'bb_guillaume', faction: 'beauxbatons', type: 'unit', role: '学生',
    name: '纪尧姆·贝尔纳', enName: 'Guillaume Bernard',
    portrait: 'assets/portraits/bb_guillaume.jpg',
    cost: 4, opCost: 1, atk: 3, hp: 5, range: 1,
    keywords: ['flying', 'guard'], heavyArmor: 0,
    voicePitch: 0.92, voiceRate: 1.0,
    quote: '天空与球门，由我一并守住！',
    onDeploy: { type: 'damageRandomEnemy', amount: 2 },
    skillText: '登场：高空铁壁冲刺，对随机敌方人物造成 2 点伤害。'
  },
  {
    id: 'bb_eleonore', faction: 'beauxbatons', type: 'unit', role: '学生',
    name: '埃莉诺·杜邦', enName: 'Éléonore Dupont',
    portrait: 'assets/portraits/bb_eleonore.jpg',
    cost: 4, opCost: 1, atk: 3, hp: 4, range: 2,
    keywords: ['guard', 'veteran'], heavyArmor: 0,
    voicePitch: 1.18, voiceRate: 1.0,
    quote: '多重光影结界展开，让秩序笼罩战场！',
    skillText: '魔咒学尖子生：多重结界远程守护，战后或进前线老兵觉醒(+1/+2)。'
  },
  {
    id: 'bb_fleur', faction: 'beauxbatons', type: 'unit', role: '学生',
    name: '芙蓉·德拉库尔', enName: 'Fleur Delacour',
    portrait: 'assets/portraits/bb_fleur.jpg',
    cost: 5, opCost: 1, atk: 4, hp: 5, range: 2,
    keywords: ['blitz', 'illusion', 'veteran'], heavyArmor: 0,
    voicePitch: 1.15, voiceRate: 0.98,
    quote: '以布斯巴顿三强勇士之名，见识真正的优雅与力量！',
    onDeploy: { type: 'weakenStrongestEnemy', atkDelta: -2 },
    skillText: '登场：媚娃魅惑，使敌方攻击力最高的人物攻击力 -2（1回合）。'
  },
  {
    id: 'bb_maxime', faction: 'beauxbatons', type: 'unit', role: '校长',
    name: '奥利姆·马克西姆', enName: 'Olympe Maxime',
    portrait: 'assets/portraits/bb_maxime.jpg',
    cost: 5, opCost: 2, atk: 4, hp: 7, range: 1,
    keywords: ['guard', 'heavyArmor', 'beastTaming'], heavyArmor: 1,
    voicePitch: 0.8, voiceRate: 0.9,
    quote: '保持优雅与威严！孩子们，布斯巴顿绝不失礼。',
    onDeploy: { type: 'buffAdjacent', atk: 1, hp: 1 },
    skillText: '登场：使相邻友方人物 +1/+1；重甲1+守护，可驯兽撤回。'
  },
  {
    id: 'bb_eliot', faction: 'beauxbatons', type: 'unit', role: '学生',
    name: '埃利奥特·杜布瓦', enName: 'Éliot Dubois',
    portrait: 'assets/portraits/bb_eliot.jpg',
    cost: 6, opCost: 2, atk: 5, hp: 6, range: 2,
    keywords: ['fury', 'ambush'], heavyArmor: 0,
    voicePitch: 0.92, voiceRate: 1.0,
    quote: '决斗社首席在此，请举起你的魔杖吧。',
    onDeploy: { type: 'buffRandomFriendly', atk: 1, hp: 2 },
    skillText: '登场：击剑指点，使一名随机友方人物获得 +1/+2。'
  },
  {
    id: 'bb_flamel', faction: 'beauxbatons', type: 'unit', role: '传奇校友',
    name: '尼可·勒梅', enName: 'Nicolas Flamel',
    portrait: 'assets/portraits/bb_flamel.jpg',
    cost: 7, opCost: 2, atk: 6, hp: 7, range: 3,
    keywords: ['shock', 'illusion'], heavyArmor: 0,
    voicePitch: 0.72, voiceRate: 0.85,
    quote: '六百余载炼金之道，愿魔法石的圣辉照耀此间。',
    onDeploy: { type: 'healHQAndBuffAll', heal: 3, atk: 1, hp: 1 },
    skillText: '登场：魔法石圣辉，学院回 3 血且全军 +1/+1；3格射程+幻术。'
  }
];

// ==================== 布斯巴顿 20 张指令 (同名最多 3 张) ====================
const BEAUXBATONS_ORDERS = [
  {
    id: 'bb_ord_lumos', faction: 'beauxbatons', type: 'order', copies: 3,
    name: '星辉射线', enName: 'Lumos Solem', icon: '💠',
    cost: 2, targetType: 'enemyUnit',
    effect: { type: 'damage', amount: 3 },
    skillText: '对任意一名敌方人物造成 3 点伤害。'
  },
  {
    id: 'bb_ord_grace', faction: 'beauxbatons', type: 'order', copies: 3,
    name: '轻盈步伐', enName: 'Wingardium Grace', icon: '🌬️',
    cost: 1, targetType: 'friendlyUnit',
    effect: { type: 'reduceOpAndDraw', draw: 1 },
    skillText: '使一名友方人物本回合行动费为 0，并抽 1 张牌。'
  },
  {
    id: 'bb_ord_allure', faction: 'beauxbatons', type: 'order', copies: 3,
    name: '媚娃魅惑', enName: 'Veela Allure', icon: '💫',
    cost: 2, targetType: 'enemyUnit',
    effect: { type: 'charmPush', atkDelta: -2 },
    skillText: '使一名敌方人物攻击力 -2 且下回合无法攻击，并向敌方支援线击退 1 格。'
  },
  {
    id: 'bb_ord_glacius', faction: 'beauxbatons', type: 'order', copies: 2,
    name: '冰晶护盾', enName: 'Glacius Shield', icon: '❄️',
    cost: 2, targetType: 'friendlyUnit',
    effect: { type: 'buff', atk: 1, hp: 2, addArmor: 1 },
    skillText: '使一名友方人物获得 +1/+2 和【重甲 1】。'
  },
  {
    id: 'bb_ord_elixir', faction: 'beauxbatons', type: 'order', copies: 2,
    name: '炼金甘露', enName: 'Alchemical Elixir', icon: '⚗️',
    cost: 2, targetType: 'friendlyAny',
    effect: { type: 'healAndBuff', amount: 4 },
    skillText: '为己方学院或友方人物恢复 4 点生命（若目标是人物额外 +1/+1）。'
  },
  {
    id: 'bb_ord_abraxan', faction: 'beauxbatons', type: 'order', copies: 2,
    name: '神符马疾驰', enName: 'Abraxan Charge', icon: '🦄',
    cost: 3, targetType: 'friendlyUnit',
    effect: { type: 'grantFlyBlitz', atk: 2 },
    skillText: '使一名友方人物获得【飞行】与【闪击】，并永久 +2 攻击力。'
  },
  {
    id: 'bb_ord_blessing', faction: 'beauxbatons', type: 'order', copies: 2,
    name: '魔法石祝福', enName: "Philosopher's Blessing", icon: '💎',
    cost: 3, targetType: 'none',
    effect: { type: 'drawAndMana', draw: 2, mana: 1 },
    skillText: '抽 2 张牌，并立刻回复 1 点魔力。'
  },
  {
    id: 'bb_ord_tempest', faction: 'beauxbatons', type: 'order', copies: 2,
    name: '银蓝风暴', enName: 'Azure Tempest', icon: '🌊',
    cost: 4, targetType: 'none',
    effect: { type: 'aoeReveal', amount: 2 },
    skillText: '破除敌方烟幕，并对敌方所有人物造成 2 点伤害。'
  },
  {
    id: 'bb_ord_diabolica', faction: 'beauxbatons', type: 'order', copies: 1,
    name: '护卫蓝焰', enName: 'Protego Diabolica', icon: '🔵',
    cost: 5, targetType: 'enemyUnit',
    effect: { type: 'damageSuppressOverflow', amount: 6 },
    skillText: '对一名敌方人物造成 6 点伤害并【压制】，溢出伤害转移至敌方学院。'
  }
];

// ==================== 布斯巴顿 2 张反制 (全部不重复) ====================
const BEAUXBATONS_COUNTERS = [
  {
    id: 'bb_cnt_mirage', faction: 'beauxbatons', type: 'counter', copies: 1,
    name: '镜花水月', enName: 'Mirage Reflection', icon: '🪞',
    cost: 2, trigger: 'onEnemyOrder',
    skillText: '反制：敌方使用指令卡时触发，无效化该指令并对敌方学院造成 2 点伤害。'
  },
  {
    id: 'bb_cnt_frost', faction: 'beauxbatons', type: 'counter', copies: 1,
    name: '霜蓝结界', enName: 'Frost Ward', icon: '🧊',
    cost: 2, trigger: 'onEnemyAttack',
    skillText: '反制：敌方人物攻击时触发，本次攻击伤害归 0 且攻击者下回合无法移动。'
  }
];

function buildDeck(factionId) {
  const units = factionId === 'hogwarts' ? HOGWARTS_UNITS : BEAUXBATONS_UNITS;
  const orders = factionId === 'hogwarts' ? HOGWARTS_ORDERS : BEAUXBATONS_ORDERS;
  const counters = factionId === 'hogwarts' ? HOGWARTS_COUNTERS : BEAUXBATONS_COUNTERS;

  const deck = [];
  let uid = 1;
  for (const u of units) {
    const cutout = u.portrait.replace('assets/portraits/', 'assets/portraits_cutout/').replace(/\.jpe?g$/i, '.png');
    deck.push({ ...u, cutout, keywords: [...u.keywords], uid: `${factionId}_${uid++}` });
  }
  for (const o of orders) {
    for (let i = 0; i < (o.copies || 1); i++) {
      deck.push({ ...o, uid: `${factionId}_${uid++}` });
    }
  }
  for (const c of counters) {
    deck.push({ ...c, uid: `${factionId}_${uid++}` });
  }
  return deck;
}

function getCodexCards(factionId) {
  const units = factionId === 'hogwarts' ? HOGWARTS_UNITS : BEAUXBATONS_UNITS;
  const orders = factionId === 'hogwarts' ? HOGWARTS_ORDERS : BEAUXBATONS_ORDERS;
  const counters = factionId === 'hogwarts' ? HOGWARTS_COUNTERS : BEAUXBATONS_COUNTERS;
  return { units, orders, counters };
}

window.GAME_DATA = {
  KEYWORD_META,
  FACTION_META,
  HOGWARTS_UNITS,
  HOGWARTS_ORDERS,
  HOGWARTS_COUNTERS,
  BEAUXBATONS_UNITS,
  BEAUXBATONS_ORDERS,
  BEAUXBATONS_COUNTERS,
  buildDeck,
  getCodexCards
};
