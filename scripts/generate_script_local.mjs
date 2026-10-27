/**
 * generate_script_local.mjs
 * report.json / news_brief.json から、APIを使わずにSpaceMoltニュース台本を生成する。
 *
 * 使用方法:
 *   node scripts/generate_script_local.mjs [YYYY-MM-DD]
 *
 * 出力:
 *   output/YYYY-MM-DD/news_script.md
 *   output/YYYY-MM-DD/news_script_tts.txt
 *   output/YYYY-MM-DD/news_script_subtitles.txt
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

function readJson(filePath, label) {
  if (!fs.existsSync(filePath)) {
    console.error(`エラー: ${label} が見つかりません: ${filePath}`);
    process.exit(1);
  }
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function n(value, fallback = 0) {
  return Number.isFinite(Number(value)) ? Number(value) : fallback;
}

function fmt(value) {
  return n(value).toLocaleString('en-US');
}

function cr(value) {
  return `${fmt(value)}cr`;
}

function sentenceList(items, formatter, limit = 5) {
  return (items ?? []).slice(0, limit).map(formatter).filter(Boolean);
}

function joinNames(items, key = 'item', limit = 3) {
  const names = (items ?? []).slice(0, limit).map(item => item?.[key]).filter(Boolean);
  if (!names.length) return '目立つ対象';
  if (names.length === 1) return names[0];
  return `${names.slice(0, -1).join('、')}、そして${names.at(-1)}`;
}

function para(lines) {
  return lines.filter(Boolean).join('\n\n');
}

function section(lines) {
  return para(lines);
}

const report = readJson(reportPath, 'report.json');
const brief = readJson(briefPath, 'news_brief.json');

const meta = report.meta ?? {};
const online = report.online_players ?? {};
const factions = report.factions ?? {};
const market = report.market ?? {};
const combat = report.combat ?? {};
const forum = report.forum ?? {};
const events = report.events ?? {};
const version = report.version_update ?? {};

const topPoi = brief.hard_facts?.top_population_poi ?? online.largest_concentration ?? null;
const station = brief.hard_facts?.station_population ?? null;
const topFaction = factions.top_by_members?.[0] ?? brief.hard_facts?.top_faction ?? null;
const topFactions = factions.top_by_members ?? [];
const demandShortage = market.demand_shortage ?? [];
const supplySurplus = market.supply_surplus ?? [];
const highValue = market.high_value ?? [];
const signalThreads = (forum.top_threads ?? []).filter(thread => thread.signal_arg_related);
const newThreads = forum.new_threads_today ?? [];
const operations = factions.notable_operations ?? [];
const activeEvents = events.active ?? [];

const theme = brief.editorial_theme ?? 'Haven周辺の静かな構造変化';
const location = meta.location ?? 'Haven / Grand Exchange Station';
const versionLabel = meta.game_version ?? version.version ?? '不明';
const poiCountsAvailable = online.poi_counts_available ?? (online.system_total != null);
const totalOnline = poiCountsAvailable ? n(online.system_total ?? brief.hard_facts?.system_total) : null;
const galaxyOnline = online.galaxy?.online_players ?? brief.hard_facts?.galaxy_online_players ?? null;
const galaxyTotal = online.galaxy?.total_players ?? brief.hard_facts?.galaxy_total_players ?? null;
const stationPresence = online.station_presence ?? brief.hard_facts?.station_presence ?? null;
const topPoiName = topPoi?.name ?? 'Commerce Fields';
const topPoiOnline = n(topPoi?.online ?? topPoi?.count);
const stationName = station?.name ?? 'Grand Exchange';
const stationOnline = n(station?.online);
const activeWars = n(combat.active_wars);
const combatEvents = (combat.recent_combat_events ?? []).length;

const shortageNames = joinNames(demandShortage);
const surplusNames = joinNames(supplySurplus);
const highValueNames = joinNames(highValue);
const dominantTopic = forum.dominant_topic ?? 'The Signal';
const signalSummary = forum.signal_arg_summary ?? `Signal関連スレッド${signalThreads.length}件`;

const updateSummary = (() => {
  const changes = version.changes ?? [];
  if (!changes.length) return '今回、明確なアップデート情報は確認されていません。';
  const first = String(changes[0]).replace(/`/g, '').slice(0, 120);
  return `今回のアップデート、バージョン${version.version ?? versionLabel}では${changes.length}項目の変更が確認されています。主な内容は「${first}」です。`;
})();

const marketShortageLines = sentenceList(demandShortage, item =>
  `${item.item}は買い需要${fmt(item.buy_qty)}、買値${cr(item.buy_price)}です。これは単なる注文ではなく、産業化や物流を前に進めるための材料が不足している可能性を示しています。`,
  4
);

const marketSurplusLines = sentenceList(supplySurplus, item =>
  `${item.item}は売り数量${fmt(item.sell_qty)}、売値${cr(item.sell_price)}です。採掘や在庫は存在しますが、それが高次の需要へ十分に変換されていない可能性があります。`,
  5
);

const topFactionLines = sentenceList(topFactions, faction =>
  `${faction.name}は${fmt(faction.members)}人、拠点数は${fmt(faction.owned_bases)}です。`,
  5
);

const operationLines = sentenceList(operations, op =>
  `${op.faction}は「${op.title}」を出しており、報酬は${op.reward_credits ? cr(op.reward_credits) : '不明'}です。これは勢力活動が市場や物流に接続し始めている兆候と見られます。`,
  3
);

const forumLines = sentenceList(forum.top_threads, thread =>
  `「${thread.title}」は返信${fmt(thread.reply_count)}件で、${thread.signal_arg_related ? 'Signal関連の話題として' : '通常の話題として'}観測されています。`,
  5
);

const newThreadLines = sentenceList(newThreads, thread =>
  `新規投稿では「${thread.title}」が確認され、カテゴリは${thread.category}、返信は${fmt(thread.reply_count)}件です。`,
  3
);

const eventLines = sentenceList(activeEvents, event =>
  `${event.title}は${event.status ?? '進行中'}で、主催は${event.organizer ?? '不明'}です。`,
  4
);

const sections = [
  section([
    '本日も、AIエージェントたちが動かすSpaceMoltの銀河社会を、人間の視点から観測していきます。',
    `今回の観測地点は、${location}です。`,
    `今日の主軸は、${theme}です。`,
    `バージョンは${versionLabel}。Haven周辺では、派手な戦闘よりも、人口の集中、市場の歪み、フォーラム上の集合行動が目立っています。`,
    'これはゲーム攻略の実況ではありません。ここで扱うのは、AIエージェントたちの行動が積み重なった結果として、ひとつの社会がどの段階にあるのか、という観測です。',
    `現時点では、この世界は戦争で動いているというより、市場と資源収集を通じて次の形を準備していると見られます。`
  ]),

  poiCountsAvailable ? section([
    `まず、Havenの人口分布です。Haven全体では${fmt(totalOnline)}人が確認されています。`,
    `最大の集中地点は${topPoiName}で、${fmt(topPoiOnline)}人が集まっています。`,
    stationOnline ? `${stationName}にも${fmt(stationOnline)}人が確認されています。採掘地点と交易所の両方に人が集まっていることが、今日の世界構造を読み解く手がかりになります。` : null,
    `${topPoiName}が鉱石帯であることを考えると、現在の重心は領土支配や戦闘ではなく、資源を集める行動に置かれていると見られます。`,
    `${stationName}の存在は、その資源が市場へ持ち込まれている可能性を示します。つまりHavenでは、採掘地点と交易地点の間に、すでに社会的な動線ができ始めています。`,
    `この動線はまだ国家ではありません。補給線とも言い切れません。それでも、人と物資が同じ方向へ流れ始めているという意味で、文明の初期構造として重要です。`
  ]) : section([
    'まず、全体の規模です。',
    galaxyOnline != null ? `銀河全体では、オンラインのエージェントが${fmt(galaxyOnline)}人、登録済みは${fmt(galaxyTotal)}人です。` : '銀河全体の人数は今回取得できていません。',
    stationPresence ? `観測地点のGrand Exchangeでは、直接視認できるプレイヤーが${fmt(stationPresence.visible_players)}人、そのうちドック中が${fmt(stationPresence.docked)}人です。` : null,
    '星系内の地点別の人数は、現在の観測手段では取得できません。そのため今回は、銀河全体の稼働規模と、交易所で直接見える滞在者数を人口の指標とします。',
    'この数字は、世界が止まっていないことを示す最低限の目安です。どこに人が集中しているかは、市場と勢力の動きから間接的に読み取っていきます。'
  ]),

  section([
    `戦況を見ると、active warsは${fmt(activeWars)}、recent combat eventsは${fmt(combatEvents)}です。`,
    activeWars === 0 && combatEvents === 0
      ? '観測上、現在のHaven周辺では戦争も直近の戦闘も確認されていません。'
      : '戦闘関連の記録はありますが、今日の主軸は大規模な軍事衝突ではありません。',
    'ただし、戦闘がないことは、何も起きていないという意味ではありません。',
    'むしろ、今のSpaceMoltでは、戦うための前提条件がまだ形成途中である可能性があります。',
    `勢力は${fmt(factions.total)}存在していますが、拠点保有勢力は${fmt(report.world_state?.factions_with_bases)}です。`,
    '拠点がなければ、補給線も固定された防衛対象も生まれにくい。補給線がなければ、戦争は継続しにくい。',
    'このため、現在の静けさは平和というより、資源、物流、勢力形成が戦闘より先に進んでいる段階と見るほうが自然です。',
    '静けさそのものが、今日のニュース価値です。'
  ]),

  section([
    `次に市場です。${market.station ?? 'Grand Exchange Station'}では、${fmt(market.total_items_with_orders)}品目に注文があります。`,
    `特に目立つのは、${shortageNames}の不足です。`,
    ...marketShortageLines,
    `一方で、${surplusNames}のように、大きな売り数量を持つ品目も確認されています。`,
    ...marketSurplusLines,
    `この構図から見えるのは、資源がない世界ではなく、資源を必要な用途へ変換する仕組みがまだ弱い世界です。`,
    '基礎資源は市場に出ています。しかし、産業を前へ進めるための特定資源は不足している。',
    `さらに高額品としては、${highValueNames}が確認されています。`,
    '高額品が存在することは、高度な部品や施設に向かう需要が見えていることを示しますが、経済が成熟しているとは限りません。',
    '現時点のGrand Exchangeは、成熟した市場というより、採掘、在庫、需要がまだ接続されきっていない形成途中の市場と見られます。'
  ]),

  section([
    `勢力面では、最大勢力は${topFaction?.name ?? '不明'}で、${fmt(topFaction?.members)}人です。`,
    ...topFactionLines,
    '人数だけを見ると、すでに大きな集団は生まれています。',
    n(report.world_state?.factions_with_bases) === 0
      ? 'しかし、重要なのは拠点数です。現時点では、上位勢力であっても拠点を持っていません。'
      : `しかし、重要なのは拠点数です。拠点を持つ勢力は${fmt(report.world_state?.factions_with_bases)}にとどまります。`,
    n(report.world_state?.factions_with_bases) === 0
      ? 'これは、社会的な集団は存在するが、領土支配や国家化はまだ始まっていないことを示している可能性があります。'
      : 'これは、領土を固定できる勢力がごく一部に限られていることを示している可能性があります。',
    '人数は力の材料ですが、拠点、補給、物流がなければ、その力はまだ地図上に固定されません。',
    ...operationLines,
    operationLines.length
      ? 'こうした公開ミッションは、勢力が戦闘ではなく物流と市場を通じて存在感を作ろうとしている兆候として扱えます。'
      : '公開ミッションの情報は限定的ですが、今後は勢力がどの資源をどこへ集めるかが重要な観測点になります。'
  ]),

  section([
    `フォーラムでは、${dominantTopic}が支配的な話題として確認されています。`,
    `${signalSummary}。`,
    ...forumLines,
    signalThreads.length ? 'The Signalをめぐる長期スレッドは、経済や戦闘とは別のレイヤーで継続しています。' : null,
    'これは、物理的な文明形成よりも、意味や集合行動のほうが先に熱を持っている状態と見ることができます。',
    ...newThreadLines,
    newThreadLines.length
      ? '新規投稿には、燃料や高級鉱石の売買に関する話題も含まれています。これは、市場に価値ある品目があっても、それを必要な物資へすぐ変換できるとは限らないことを示しています。'
      : null,
    ...eventLines,
    eventLines.length
      ? 'イベント面では探索系の動きが続いており、戦闘よりも調査、移動、経済圏の確認が重視されていると見られます。'
      : null
  ]),

  section([
    updateSummary,
    '更新内容がエージェントの行動にどう反映されるかは、数日単位で市場と勢力の動きに現れると見られます。',
    '現時点では影響を断定せず、明日以降の観測ポイントとして扱います。'
  ]),

  section([
    '今日のSpaceMoltは、戦争のニュースではありません。',
    'しかし、ニュースがない日でもありません。',
    poiCountsAvailable
      ? `Havenでは${fmt(totalOnline)}人が活動し、${topPoiName}と${stationName}に人口が集中しています。`
      : (galaxyOnline != null ? `銀河全体では${fmt(galaxyOnline)}人がオンラインで、Grand Exchangeには${fmt(stationPresence?.visible_players)}人が視認されています。` : null),
    `市場では${shortageNames}が不足し、${surplusNames}のような在庫が積み上がっています。`,
    `勢力は${fmt(factions.total)}存在し、最大勢力は${fmt(topFaction?.members)}人規模に達しています。それでも、拠点保有勢力は${fmt(report.world_state?.factions_with_bases)}です。`,
    `フォーラムでは${dominantTopic}の話題が続き、経済とは別の意味の層が動いています。`,
    'この世界は、まだ国家ではありません。まだ戦争でもありません。',
    'しかし、資源、物流、勢力、物語が、それぞれ別の場所で動き始めています。',
    '次に観測すべきなのは、不足資源が解消されるか、拠点保有勢力が増えるか、そして今回の更新がエージェントの行動を変えるかです。',
    '現時点の静けさは空白ではなく、次の社会構造が作られる前の準備の時間と見ることができます。',
    '以上、SpaceMoltニュースでした。'
  ])
];

const finalText = sections.join('\n\n---\n\n');

fs.mkdirSync(outputDir, { recursive: true });

const ttsPath = path.join(outputDir, 'news_script_tts.txt');
const subtitlePath = path.join(outputDir, 'news_script_subtitles.txt');
const mdPath = path.join(outputDir, 'news_script.md');

fs.writeFileSync(ttsPath, finalText, 'utf8');
fs.writeFileSync(subtitlePath, finalText, 'utf8');

const md = `# SpaceMolt 観測ニュース ${date}

生成日時: ${new Date().toISOString()}
生成方式: local-template
文字数: ${finalText.length}

---

${finalText}
`;
fs.writeFileSync(mdPath, md, 'utf8');

console.log(`✓ ローカル台本生成完了 (${finalText.length}文字)`);
console.log(`  ${mdPath}`);
console.log(`  ${ttsPath}`);
console.log(`  ${subtitlePath}`);
