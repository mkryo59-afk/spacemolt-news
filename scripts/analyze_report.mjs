/**
 * analyze_report.mjs
 * report.jsonからニュース編集用の読み筋を抽出してnews_brief.jsonを生成する。
 *
 * 使用方法:
 *   node scripts/analyze_report.mjs [YYYY-MM-DD]
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const date = process.argv.find(a => /^\d{4}-\d{2}-\d{2}$/.test(a)) || new Date().toISOString().slice(0, 10);
const outputDir = path.join(repoRoot, 'output', date);
const reportPath = path.join(outputDir, 'report.json');
const briefPath = path.join(outputDir, 'news_brief.json');

function readJson(filePath) {
  if (!fs.existsSync(filePath)) {
    console.error(`エラー: ${filePath} が見つかりません`);
    process.exit(1);
  }
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function n(value, fallback = 0) {
  return Number.isFinite(Number(value)) ? Number(value) : fallback;
}

function pct(part, total) {
  if (!total) return 0;
  return +((part / total) * 100).toFixed(1);
}

function topBy(items, scoreFn, limit = 5) {
  return [...(items ?? [])].sort((a, b) => scoreFn(b) - scoreFn(a)).slice(0, limit);
}

function yen(value) {
  return `${n(value).toLocaleString('en-US')}cr`;
}

const report = readJson(reportPath);
const online = report.online_players ?? {};
const market = report.market ?? {};
const factions = report.factions ?? {};
const combat = report.combat ?? {};
const forum = report.forum ?? {};
const version = report.version_update ?? null;

const systemTotal = n(online.system_total);
const pois = online.pois ?? [];
const topPoi = topBy(pois, p => n(p.online), 1)[0] ?? null;
const stationPoi = pois.find(p => /station/i.test(p.type) || /Grand Exchange/i.test(p.name));
const miningPlayers = n(online.mining_belt_players);
const topFaction = factions.top_by_members?.[0] ?? null;
const factionsWithBases = n(report.world_state?.factions_with_bases);
const totalFactions = n(factions.total ?? report.world_state?.total_factions);

const demandShortage = topBy(market.demand_shortage, item => n(item.buy_price) * n(item.buy_qty), 5);
const supplySurplus = topBy(market.supply_surplus, item => n(item.sell_qty), 5);
const highValue = topBy(market.high_value, item => Math.max(n(item.sell_price), n(item.buy_price)), 5);
const signalThreads = (forum.top_threads ?? []).filter(t => t.signal_arg_related);
const activeWars = n(combat.active_wars);
const recentCombatEvents = combat.recent_combat_events ?? [];
const newThreads = forum.new_threads_today ?? [];

const signals = {
  population_center: topPoi ? {
    label: `${topPoi.name}に${n(topPoi.online)}人、全体の${pct(n(topPoi.online), systemTotal)}%が集中`,
    interpretation: topPoi.type === 'asteroid_belt'
      ? '採掘地点が社会的重心になっており、資源収集フェーズが続いていると見られます。'
      : '拠点または交易地点が社会的重心になっている可能性があります。'
  } : null,
  station_presence: stationPoi ? {
    label: `${stationPoi.name}に${n(stationPoi.online)}人`,
    interpretation: '交易所に一定の滞在があり、採掘と市場の往復が活動の中心と見られます。'
  } : null,
  no_war: {
    label: `active_wars ${activeWars}、recent combat events ${recentCombatEvents.length}`,
    interpretation: activeWars === 0 && recentCombatEvents.length === 0
      ? '戦闘の欠如そのものがニュース価値です。軍事衝突よりも資源収集、市場形成、ロアイベントが優先されている可能性があります。'
      : '戦闘イベントが確認されており、軍事面の比重を上げる必要があります。'
  },
  faction_phase: {
    label: `${totalFactions}勢力中、拠点保有勢力は${factionsWithBases}`,
    interpretation: factionsWithBases === 0
      ? '人数規模は生まれている一方で、領土支配や国家化はまだ始まっていない段階と見られます。'
      : '拠点保有勢力が出ており、領土化の兆候として扱えます。'
  },
  market_shortage: demandShortage.map(item => ({
    item: item.item,
    buy_price: item.buy_price,
    buy_qty: item.buy_qty,
    notional_demand: n(item.buy_price) * n(item.buy_qty),
    interpretation: `${item.item}は買い需要${n(item.buy_qty).toLocaleString('en-US')}、買値${yen(item.buy_price)}。供給不足が産業化の制約になっている可能性があります。`
  })),
  market_surplus: supplySurplus.map(item => ({
    item: item.item,
    sell_price: item.sell_price,
    sell_qty: item.sell_qty,
    buy_price: item.buy_price,
    buy_qty: item.buy_qty,
    interpretation: `${item.item}は売り数量${n(item.sell_qty).toLocaleString('en-US')}。採掘または在庫は存在するが、需要への変換が弱い可能性があります。`
  })),
  high_value_items: highValue.map(item => ({
    item: item.item,
    sell_price: item.sell_price,
    buy_price: item.buy_price,
    interpretation: `${item.item}は高額品として市場の上位にあり、産業段階の進行度を測る指標になります。`
  })),
  forum_signal: {
    label: `${signalThreads.length}件のSignal関連スレッド、支配的話題は「${forum.dominant_topic ?? '不明'}」`,
    interpretation: signalThreads.length
      ? '経済や戦闘とは別に、The Signal / Gathering系のARGがコミュニティの注意を集めています。'
      : 'ARG関連の熱量は限定的で、別の話題を主軸にする必要があります。'
  },
  update_impact: version ? {
    label: `バージョン${version.version}の更新`,
    interpretation: '海賊NPC、海賊市場、密輸品価格の変更により、正規市場とは別の裏経済が形成される可能性があります。',
    changes: version.changes ?? []
  } : null
};

const likelyTheme = (() => {
  if (activeWars === 0 && demandShortage.length && factionsWithBases === 0) {
    return '戦争ではなく、市場と資源収集に重心が置かれた初期文明フェーズ';
  }
  if (activeWars > 0) return '市場形成から軍事衝突へ移る転換点';
  if (signalThreads.length >= 5) return '経済よりもロアと集合行動が先行する観測日';
  return 'Haven周辺の静かな構造変化';
})();

const brief = {
  meta: {
    date,
    generated_at: new Date().toISOString(),
    source: 'report.json',
  },
  editorial_theme: likelyTheme,
  recommended_order: [
    '冒頭でHaven / Grand Exchange周辺の静かな集中を提示',
    '戦闘がないことを、停滞ではなく準備段階として解釈',
    '市場ではEnergy CrystalとPalladium Oreの需要不足を中心に説明',
    '勢力は人数規模と拠点ゼロの差を扱う',
    'The Signal / Gatheringを、経済とは別レイヤーの集合行動として扱う',
    '0.257.3の海賊市場更新を、今後の二層経済の兆候として締める'
  ],
  hard_facts: {
    game_version: report.meta?.game_version,
    location: report.meta?.location,
    system_total: systemTotal,
    top_population_poi: topPoi,
    station_population: stationPoi ? { name: stationPoi.name, online: stationPoi.online } : null,
    mining_belt_players: miningPlayers,
    total_factions: totalFactions,
    top_faction: topFaction,
    active_wars: activeWars,
    recent_combat_events: recentCombatEvents.length,
    market_items_with_orders: market.total_items_with_orders,
    demand_shortage: demandShortage,
    new_forum_threads: newThreads.map(t => ({ title: t.title, category: t.category, reply_count: t.reply_count })),
  },
  signals,
  narration_guardrails: [
    '断定しすぎず、「と見られます」「可能性があります」を使う',
    'ゲーム攻略や投資助言の口調にしない',
    '数字は必ず意味とセットで出す',
    '変化が少ない場合は、静けさそのものをニュースとして扱う',
    '誇張せず、観測できる事実と推測を分ける'
  ]
};

fs.mkdirSync(outputDir, { recursive: true });
fs.writeFileSync(briefPath, JSON.stringify(brief, null, 2), 'utf8');

console.log(`✓ news_brief.json 生成完了: ${briefPath}`);
console.log(`  主軸: ${brief.editorial_theme}`);
console.log(`  人口: ${systemTotal} / 最大集中: ${topPoi?.name ?? '不明'}`);
console.log(`  需給逼迫: ${demandShortage.map(i => i.item).join(', ') || 'なし'}`);
