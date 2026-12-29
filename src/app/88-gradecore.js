// ============================================================
// 88-gradecore.js — 战役评级纯逻辑内核
// ============================================================
// 零 DOM、零 THREE、零存储与平台依赖。90-campaign.js 只保留持久化与 HOST 外观。
const GRADE_BASE = [
  { t: 150, acc: 0.50, g: 'S' },
  { t: 240, acc: 0.35, g: 'A' },
  { t: 420, acc: 0.20, g: 'B' },
];
const GRADE_ORDER = ['S', 'A', 'B', 'C'];
const GRADECFG = {
  FUEL_DROP: 25,
  DMG_T2: 8, DMG_T1: 4,
  COMBO_KEEP: 5,
};
function baseGrade(elapsed, acc) {
  for (const b of GRADE_BASE) if (elapsed < b.t && acc >= b.acc) return b.g;
  return 'C';
}
function _gradeIdx(g) { return GRADE_ORDER.indexOf(g); }

// 完整评级只依赖输入快照与注入配置；返回结构和旧 CampaignModule.grade 保持一致。
function gradeOutcome(ctx, cfg) {
  const C = cfg || GRADECFG;
  const elapsed = ctx.elapsed, acc = ctx.acc;
  const base = baseGrade(elapsed, acc);
  const drops = [];
  const dmg = ctx.damage || 0;
  if (dmg >= C.DMG_T2) drops.push({ item: 'damage', n: 2 });
  else if (dmg >= C.DMG_T1) drops.push({ item: 'damage', n: 1 });
  if ((ctx.fuelPct == null ? 100 : ctx.fuelPct) < C.FUEL_DROP) drops.push({ item: 'fuel', n: 1 });
  if (ctx.ammoDry) drops.push({ item: 'ammoDry', n: 1 });
  let n = drops.reduce((a, d) => a + d.n, 0);
  let kept = null;
  if (n > 0 && (ctx.comboMax || 0) >= C.COMBO_KEEP) {
    n -= 1; kept = { item: 'combo', by: drops[drops.length - 1].item };
  }
  let g = GRADE_ORDER[Math.min(3, _gradeIdx(base) + n)];
  if (ctx.difficulty === 'rookie' && _gradeIdx(g) < _gradeIdx('A')) {
    g = 'A'; drops.push({ item: 'rookieCap', cap: 'A' });
  }
  const detail = [
    { label: '用时', value: Math.round(elapsed) + 's',
      impact: base === 'C' ? '超时偏慢' : '达标（基础档 ' + base + '）' },
    { label: '命中率', value: Math.round(acc * 100) + '%',
      impact: acc >= 0.5 ? '精准' : acc >= 0.35 ? '良好' : acc >= 0.2 ? '及格' : '偏低' },
    { label: '剩余燃油', value: Math.round(ctx.fuelPct == null ? 100 : ctx.fuelPct) + '%',
      impact: (ctx.fuelPct == null ? 100 : ctx.fuelPct) < C.FUEL_DROP ? '告急（评级-1档）' : '充足' },
    { label: '弹药', value: ctx.ammoDry ? '耗尽' : '有余',
      impact: ctx.ammoDry ? '火力管理失当（评级-1档）' : '正常' },
    { label: '机体损伤', value: String(Math.round(dmg * 10) / 10),
      impact: dmg >= C.DMG_T2 ? '重损（评级-2档）' : dmg >= C.DMG_T1 ? '受损（评级-1档）' : '完好' },
    { label: '最高连击', value: '×' + (ctx.comboMax || 1),
      impact: kept ? '火力压制（保档：抵消' + ({ damage: '损伤', fuel: '燃油', ammoDry: '弹药' }[kept.by] || kept.by) + '降档）' : (ctx.comboMax || 0) >= C.COMBO_KEEP ? '火力压制（无降档可抵）' : '常规' },
    { label: '难度', value: ctx.difficulty || 'standard',
      impact: ctx.difficulty === 'rookie' ? '新手（封顶 A）' : ctx.difficulty === 'veteran' ? '老兵' : '标准' },
  ];
  return { grade: g, base, drops, kept, detail };
}
