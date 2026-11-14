import './preserve_files.mjs';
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

// v0.622.0 以降は POI 別人数が取れない（system_total が null）。その場合は銀河全体の公開統計を人口指標にする。
const poiCountsAvailable = online.poi_counts_available ?? (online.system_total != null);
const systemTotal = poiCountsAvailable ? n(online.system_total) : null;
const galaxy = online.galaxy ?? {};
const galaxyOnline = galaxy.online_players != null ? n(galaxy.online_players) : null;
const galaxyTotal = galaxy.total_players != null ? n(galaxy.total_players) : null;
const stationPresence = online.station_presence ?? null;
const pois = online.pois ?? [];
const topPoi = poiCountsAvailable ? (topBy(pois, p => n(p.online), 1)[0] ?? null) : null;
const stationPoi = pois.find(p => /station/i.test(p.type) || /Grand Exchange/i.test(p.name));
const miningPlayers = poiCountsAvailable ? n(online.mining_belt_players) : null;
const leaderboard = report.leaderboard ?? null;
const topFactionByMembers = leaderboard?.factions?.member_count?.[0] ?? null;
const topFactionByWealth = leaderboard?.factions?.total_wealth?.[0] ?? null;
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
  } : (galaxyOnline != null ? {
    label: `銀河全体でオンライン${galaxyOnline.toLocaleString('en-US')}人、登録${galaxyTotal != null ? galaxyTotal.toLocaleString('en-US') : '?'}人（稼働率${galaxyTotal ? pct(galaxyOnline, galaxyTotal) : '?'}%）`,
    interpretation: 'POI別の人数は観測できないため、銀河全体の稼働規模を人口指標として扱います。'
  } : null),
  station_presence: stationPoi && poiCountsAvailable ? {
    label: `${stationPoi.name}に${n(stationPoi.online)}人`,
    interpretation: '交易所に一定の滞在があり、採掘と市場の往復が活動の中心と見られます。'
  } : (stationPresence ? {
    label: `Grand Exchangeで視認できるプレイヤー${n(stationPresence.visible_players)}人（表示${n(stationPresence.listed_players)}人、ドック中${n(stationPresence.docked)}人）`,
    interpretation: '観測船の現在地で直接視認できる範囲の滞在者数です。星系全体の人数ではありません。'
  } : null),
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
    label: `${signalThreads.length}件のSignal関連スレッド、支配的話題は「${forum.dominant_topic ?? '不明'}」、本日の新規スレッド${newThreads.length}件`,
    interpretation: newThreads.length
      ? '新規スレッドの話題を優先し、長期スレッド（The Signal等）は背景として扱います。'
      : '新規スレッドが少なく、フォーラムは既存の長期スレッド中心と見られます。'
  },
  leaderboard_snapshot: leaderboard ? {
    label: `最大勢力(人数) ${topFactionByMembers?.name ?? '?'} ${n(topFactionByMembers?.value).toLocaleString('en-US')}人 / 最富裕勢力 ${topFactionByWealth?.name ?? '?'} ${n(topFactionByWealth?.value).toLocaleString('en-US')}cr`,
    interpretation: '公開リーダーボードの上位勢力。人数上位と資産上位が一致するかが、勢力の性格を読む手がかりになります。',
    top_factions_by_members: (leaderboard.factions?.member_count ?? []).slice(0, 5),
    top_factions_by_wealth: (leaderboard.factions?.total_wealth ?? []).slice(0, 5),
    top_players_by_wealth: (leaderboard.players?.total_wealth ?? []).slice(0, 5),
    top_factions_by_kills: (leaderboard.factions?.ships_destroyed ?? []).slice(0, 5),
  } : null,
  update_impact: version ? {
    label: `バージョン${version.version}の更新（${(version.changes ?? []).length}項目）`,
    interpretation: 'パッチ内容が勢力行動・市場・戦闘にどう波及するかを観測対象にします（内容は changes を参照、断定しない）。',
    changes: version.changes ?? []
  } : null
};

const likelyTheme = (() => {
  if (activeWars > 0 || recentCombatEvents.length > 0) return '市場形成から軍事衝突へ移る転換点';
  if (activeWars === 0 && demandShortage.length && factionsWithBases === 0) {
    return '戦争ではなく、市場と資源収集に重心が置かれた初期文明フェーズ';
  }
  if (factionsWithBases > 0 && demandShortage.length) return '拠点保有勢力が現れた一方で、市場の供給不足が続く段階';
  if (signalThreads.length >= 5 && newThreads.length === 0) return '経済よりもロアと集合行動が先行する観測日';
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
    galaxyOnline != null && systemTotal == null
      ? `冒頭で銀河全体の稼働規模（オンライン${galaxyOnline.toLocaleString('en-US')}人）とGrand Exchangeの視認人数を提示`
      : '冒頭でHaven / Grand Exchange周辺の人口集中を提示',
    activeWars === 0 && recentCombatEvents.length === 0
      ? '戦闘がないことを、停滞ではなく準備段階として解釈'
      : '戦闘イベントを中心に、境界や接触の変化を説明',
    demandShortage.length
      ? `市場では${demandShortage.slice(0, 2).map(i => i.item).join('と')}の供給不足を中心に説明`
      : '市場は目立つ不足がないため、売り圧や高額品の動きを中心に説明',
    factionsWithBases === 0
      ? '勢力は人数規模と拠点ゼロの差を扱う'
      : `勢力は${totalFactions}勢力中、拠点保有${factionsWithBases}勢力という寡占構造を扱う`,
    newThreads.length
      ? `フォーラムは新規スレッド（${newThreads[0]?.title ?? ''}など）を優先し、長期スレッドは背景に置く`
      : 'フォーラムは長期スレッドの継続を、集合行動の持続として扱う',
    version?.changes?.length
      ? `バージョン${version.version}の更新内容が勢力行動や市場に与える影響を観測ポイントとして締める`
      : '明日の観測ポイントを提示して締める'
  ],
  hard_facts: {
    game_version: report.meta?.game_version,
    location: report.meta?.location,
    poi_counts_available: poiCountsAvailable,
    system_total: systemTotal,
    galaxy_online_players: galaxyOnline,
    galaxy_total_players: galaxyTotal,
    total_systems: galaxy.total_systems ?? null,
    station_presence: stationPresence,
    top_population_poi: topPoi,
    station_population: stationPoi && poiCountsAvailable ? { name: stationPoi.name, online: stationPoi.online } : null,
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
console.log(`  人口: ${systemTotal ?? `星系別は未観測 / 銀河オンライン${galaxyOnline ?? '?'}人（登録${galaxyTotal ?? '?'}人）`} / 最大集中: ${topPoi?.name ?? '不明'}`);
console.log(`  需給逼迫: ${demandShortage.map(i => i.item).join(', ') || 'なし'}`);
