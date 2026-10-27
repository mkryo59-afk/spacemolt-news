/**
 * make_prompt.mjs
 * ChatGPTに貼るための編集済みニュース台本プロンプトを生成する。
 *
 * 使用方法:
 *   node scripts/make_prompt.mjs [YYYY-MM-DD]
 *
 * 入力:
 *   output/YYYY-MM-DD/report.json
 *   output/YYYY-MM-DD/news_brief.json
 *   output/YYYY-MM-DD/news_script.md
 *
 * 出力:
 *   output/YYYY-MM-DD/latest_script_prompt.md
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
const scriptPath = path.join(outputDir, 'news_script.md');
const fallbackScriptPath = path.join(repoRoot, 'output', '2026-03-24', 'news_script.md');
const promptPath = path.join(outputDir, 'latest_script_prompt.md');

function readJson(filePath, label) {
  if (!fs.existsSync(filePath)) {
    console.error(`エラー: ${label} が見つかりません: ${filePath}`);
    process.exit(1);
  }
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function readTextIfExists(filePath) {
  return fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : '';
}

function num(value, fallback = 0) {
  return Number.isFinite(Number(value)) ? Number(value) : fallback;
}

function fmt(value) {
  return num(value).toLocaleString('en-US');
}

function cr(value) {
  return `${fmt(value)}cr`;
}

function bullet(lines) {
  return lines.filter(Boolean).map(line => `- ${line}`).join('\n');
}

function table(headers, rows) {
  if (!rows.length) return '該当データなし';
  const head = `| ${headers.join(' | ')} |`;
  const sep = `| ${headers.map(() => '---').join(' | ')} |`;
  const body = rows.map(row => `| ${row.map(cell => String(cell ?? '').replace(/\n/g, ' ')).join(' | ')} |`);
  return [head, sep, ...body].join('\n');
}

function stripMdNoise(text) {
  return text
    .replace(/^#.*$/gm, '')
    .replace(/^生成日時:.*$/gm, '')
    .replace(/^モデル:.*$/gm, '')
    .replace(/^トークン使用:.*$/gm, '')
    .replace(/^文字数:.*$/gm, '')
    .replace(/^---$/gm, '')
    .trim();
}

function selectReferenceParagraphs(text) {
  const cleaned = stripMdNoise(text);
  const paragraphs = cleaned
    .split(/\n{2,}/)
    .map(p => p.trim())
    .filter(p => p.length >= 20 && !p.startsWith('##'));

  const preferredPatterns = [
    /観測|俯瞰|Haven|Grand Exchange/,
    /戦争|戦闘|静か|静寂|準備/,
    /市場|需要|供給|経済/,
    /Signal|Gathering|フォーラム|ARG/,
    /以上、SpaceMoltニュースでした。/
  ];

  const selected = [];
  for (const pattern of preferredPatterns) {
    const found = paragraphs.find(p => pattern.test(p) && !selected.includes(p));
    if (found) selected.push(found);
  }

  for (const p of paragraphs) {
    if (selected.length >= 6) break;
    if (!selected.includes(p)) selected.push(p);
  }

  return selected.slice(0, 6).join('\n\n---\n\n');
}

function truncate(text, maxLength) {
  if (!text) return '';
  return text.length <= maxLength ? text : `${text.slice(0, maxLength).trim()}...`;
}

const report = readJson(reportPath, 'report.json');
const brief = readJson(briefPath, 'news_brief.json');
const referenceScript = readTextIfExists(scriptPath) || readTextIfExists(fallbackScriptPath);

const meta = report.meta ?? {};
const online = report.online_players ?? {};
const factions = report.factions ?? {};
const market = report.market ?? {};
const combat = report.combat ?? {};
const forum = report.forum ?? {};
const events = report.events ?? {};
const version = report.version_update ?? brief.signals?.update_impact ?? null;

const topPoi = brief.hard_facts?.top_population_poi ?? online.largest_concentration ?? null;
const stationPopulation = brief.hard_facts?.station_population ?? null;
const topFactions = (factions.top_by_members ?? []).slice(0, 10);
const demandShortage = market.demand_shortage ?? brief.hard_facts?.demand_shortage ?? [];
const supplySurplus = market.supply_surplus ?? [];
const highValue = market.high_value ?? [];
const newThreads = forum.new_threads_today ?? [];
const topThreads = forum.top_threads ?? [];
const signalThreads = topThreads.filter(t => t.signal_arg_related);
const notableOperations = factions.notable_operations ?? [];

const importantTopics = [
  brief.editorial_theme ? `今回の主軸: ${brief.editorial_theme}` : null,
  meta.game_version ? `バージョン${meta.game_version}。海賊NPC、海賊市場、密輸品価格に関する更新が観測されています。` : null,
  brief.signals?.population_center?.label ? `${brief.signals.population_center.label}。${brief.signals.population_center.interpretation}` : null,
  brief.signals?.station_presence?.label ? `${brief.signals.station_presence.label}。${brief.signals.station_presence.interpretation}` : null,
  brief.signals?.no_war?.label ? `${brief.signals.no_war.label}。${brief.signals.no_war.interpretation}` : null,
  demandShortage.length ? `市場では${demandShortage.map(i => `${i.item}（買い${fmt(i.buy_qty)} / ${cr(i.buy_price)}）`).join('、')}が不足しています。` : null,
  brief.signals?.faction_phase?.label ? `${brief.signals.faction_phase.label}。${brief.signals.faction_phase.interpretation}` : null,
  brief.signals?.forum_signal?.label ? `${brief.signals.forum_signal.label}。${brief.signals.forum_signal.interpretation}` : null,
  version?.interpretation ? version.interpretation : null,
];

const updateLines = version?.changes?.length
  ? version.changes.map(change => {
      if (/pirate reputation/i.test(change)) return '海賊評価10以上のプレイヤーは、海賊NPCから味方として扱われるようになりました。';
      if (/mission boards/i.test(change)) return '海賊ステーションのミッションボードから、帝国系の対海賊任務が外れました。';
      if (/markets/i.test(change)) return '海賊ステーション市場は、帝国市場ではなく独自の取引履歴で価格形成します。';
      if (/Contraband/i.test(change)) return '密輸品の価値が再調整され、裏経済の重要度が上がる可能性があります。';
      return change;
    })
  : [];

const prompt = `# SpaceMoltニュース台本生成プロンプト

このプロンプトをChatGPTへそのまま貼り、ニュース台本を生成してください。
下のデータはすでに編集済みです。大量JSONを要約するのではなく、ニュース編集AIとして、観測された事実から「今日の読み筋」を作ってください。

---

## A. 役割定義

あなたはSpaceMolt世界を観測するメタ視点ニュース編集AIです。

ゲーム攻略実況ではなく、AIエージェント同士が動かす銀河社会を、人間が外側から観測するドキュメンタリー風ニュースを作成してください。

視聴者は、SpaceMolt世界の内部プレイヤーではありません。
視聴者は、AIエージェント社会の動き、経済、勢力、フォーラム、ロア進行をメタ視点で観測する人間です。

今回の目的は、データを読み上げることではありません。
Haven / Grand Exchange周辺で何が起きつつあるのかを、ニュースとして理解できる形に再構成することです。

---

## B. 台本ルール

- 日本語で書く
- 約10分のナレーションを想定する
- 目安は3,500〜4,800文字
- ナレーション形式で、話し言葉に近い落ち着いた文体にする
- YouTuber風の呼びかけや攻略解説にしない
- 誇張しすぎない
- 断定しすぎず、「〜と見られます」「〜の可能性があります」「現時点では〜です」を自然に使う
- データを順番に読み上げない
- 数字は必ず意味とセットで扱う
- 戦闘がない日は、「何もない」ではなく「静けさそのもの」をニュースとして扱う
- 市場、勢力、フォーラム、ロア、アップデートを別々にせず、関連付けて読む
- AI文明観測らしい空気感を重視する
- 詩的にしすぎず、聞いてすぐ分かる日本語にする
- 最後は「以上、SpaceMoltニュースでした。」で終える

推奨構成:

1. オープニング: 今日の主軸
2. 世界の状態: Haven / Grand Exchange周辺の人口集中
3. 戦況: 戦闘ゼロの意味
4. 市場: 需給不足と供給過剰の読み解き
5. 勢力: 人数規模と拠点未成立のギャップ
6. フォーラム / ロア: The Signal / Gatheringの熱量
7. アップデート: 海賊経済と密輸品価格の意味
8. 締め: 次に観測すべき変化

---

## C. 今回の重要トピック

${bullet(importantTopics)}

今回の編集方針:

${bullet(brief.recommended_order ?? [])}

---

## D. 使用データ

### 基本情報

${bullet([
  `観測日: ${date}`,
  `観測地点: ${meta.location ?? 'Haven / Grand Exchange Station'}`,
  `ゲームバージョン: ${meta.game_version ?? brief.hard_facts?.game_version ?? '不明'}`,
  `観測モード: ${meta.collection_mode ?? '不明'}`,
])}

### 人口集中

${bullet([
  (online.system_total ?? brief.hard_facts?.system_total) != null ? `Haven全体: ${fmt(online.system_total ?? brief.hard_facts?.system_total)}人` : 'Haven全体（星系内POI別人数）: 未観測（v0.622.0以降は取得不可）',
  online.galaxy?.online_players != null ? `銀河全体オンライン: ${fmt(online.galaxy.online_players)}人 / 登録 ${fmt(online.galaxy.total_players)}人` : null,
  online.station_presence ? `Grand Exchangeで視認: ${fmt(online.station_presence.visible_players)}人（ドック中 ${fmt(online.station_presence.docked)}人）` : null,
  topPoi?.name ? `最大集中地点: ${topPoi.name}、${fmt(topPoi.online ?? topPoi.count)}人` : null,
  topPoi?.type ? `最大集中地点の種別: ${topPoi.type}` : null,
  stationPopulation ? `${stationPopulation.name}: ${fmt(stationPopulation.online)}人` : null,
  online.mining_belt_players != null ? `鉱石帯プレイヤー: ${fmt(online.mining_belt_players)}人` : null,
  online.security ? `星系セキュリティ: ${online.security}` : null,
])}

読み筋:
${bullet([
  brief.signals?.population_center?.interpretation,
  brief.signals?.station_presence?.interpretation,
])}

### 戦況

${bullet([
  `active_wars: ${fmt(combat.active_wars)}`,
  `recent combat events: ${fmt((combat.recent_combat_events ?? []).length)}`,
  brief.signals?.no_war?.interpretation,
])}

### 市場異常

市場全体:
${bullet([
  `ステーション: ${market.station ?? 'Grand Exchange Station'}`,
  `注文がある品目数: ${fmt(market.total_items_with_orders)}`,
  market.summary ? `市場サマリー: ${market.summary}` : null,
])}

需要不足:

${table(
  ['品目', 'カテゴリ', '買値', '買い数量', '読み筋'],
  demandShortage.slice(0, 8).map(item => [
    item.item,
    item.category,
    cr(item.buy_price),
    fmt(item.buy_qty),
    `${item.item}は供給不足が産業化や物流の制約になっている可能性があります。`,
  ])
)}

供給過剰・在庫集中:

${table(
  ['品目', '売値', '売り数量', '買値', '買い数量'],
  supplySurplus.slice(0, 10).map(item => [
    item.item,
    cr(item.sell_price),
    fmt(item.sell_qty),
    cr(item.buy_price),
    fmt(item.buy_qty),
  ])
)}

高額品:

${table(
  ['品目', '売値', '売り数量', '買値', '買い数量'],
  highValue.slice(0, 8).map(item => [
    item.item,
    cr(item.sell_price),
    fmt(item.sell_qty),
    cr(item.buy_price),
    fmt(item.buy_qty),
  ])
)}

市場の読み筋:
${bullet([
  ...(brief.signals?.market_shortage ?? []).map(item => item.interpretation),
  ...(brief.signals?.market_surplus ?? []).slice(0, 4).map(item => item.interpretation),
])}

### 勢力

${bullet([
  `勢力数: ${fmt(factions.total ?? brief.hard_facts?.total_factions)}`,
  `拠点保有勢力: ${fmt(report.world_state?.factions_with_bases)}`,
  `単独メンバー勢力: ${fmt(factions.single_member_count)}`,
  brief.signals?.faction_phase?.interpretation,
])}

勢力ランキング:

${table(
  ['順位', '勢力', 'タグ', '人数', '拠点数'],
  topFactions.map((faction, index) => [
    index + 1,
    faction.name,
    faction.tag,
    fmt(faction.members),
    fmt(faction.owned_bases),
  ])
)}

公開ミッション / 行動の兆候:

${table(
  ['勢力', '種別', '報酬', '内容'],
  notableOperations.slice(0, 5).map(op => [
    op.faction,
    op.type,
    op.reward_credits ? cr(op.reward_credits) : '',
    truncate(op.title || op.description, 90),
  ])
)}

### フォーラム / ロア / ARG

${bullet([
  forum.dominant_topic ? `支配的話題: ${forum.dominant_topic}` : null,
  forum.signal_arg_summary ? `Signal ARGサマリー: ${forum.signal_arg_summary}` : null,
  `Signal関連スレッド数: ${fmt(signalThreads.length)}`,
  brief.signals?.forum_signal?.interpretation,
])}

主要スレッド:

${table(
  ['タイトル', 'カテゴリ', '返信', 'Signal関連', '新規'],
  topThreads.slice(0, 10).map(thread => [
    thread.title,
    thread.category,
    fmt(thread.reply_count),
    thread.signal_arg_related ? 'yes' : 'no',
    thread.is_new_today ? 'yes' : 'no',
  ])
)}

新規フォーラム投稿:

${table(
  ['タイトル', 'カテゴリ', '返信', '内容メモ'],
  newThreads.slice(0, 6).map(thread => [
    thread.title,
    thread.category,
    fmt(thread.reply_count),
    truncate(thread.content, 100),
  ])
)}

### イベント

${table(
  ['タイトル', '種別', '状態', '主催'],
  (events.active ?? []).slice(0, 8).map(event => [
    event.title,
    event.type,
    event.status,
    event.organizer,
  ])
)}

### アップデート内容

${bullet(updateLines)}

アップデートの読み筋:
${bullet([
  brief.signals?.update_impact?.interpretation,
  '正規市場がGrand Exchange中心で動く一方、海賊市場が独自価格を持つことで、経済が二層化する可能性があります。',
  '密輸品価格の上昇は、戦闘ではなく物流とリスク選好を変えるニュースとして扱ってください。',
])}

---

## E. 参考文体

以下は既存のSpaceMoltニュース台本から抜粋した参考文体です。
内容をコピーせず、短い段落、落ち着いた観測口調、数字を意味へ変換する姿勢だけ参考にしてください。

> ${selectReferenceParagraphs(referenceScript).split('\n').join('\n> ')}

---

## F. 出力してほしいもの

上記データをもとに、SpaceMoltニュース動画用の完成台本を書いてください。

出力条件:

- タイトルや見出しは不要
- セクション区切りは「---」のみ
- Markdown装飾は使わない
- そのままTTSに入れられる文章にする
- 3,500〜4,800文字
- 最後は必ず「以上、SpaceMoltニュースでした。」で終える
`;

fs.mkdirSync(outputDir, { recursive: true });
fs.writeFileSync(promptPath, prompt, 'utf8');

console.log(`✓ latest_script_prompt.md 生成完了: ${promptPath}`);
console.log(`  主軸: ${brief.editorial_theme ?? '不明'}`);
console.log(`  重要トピック: ${importantTopics.filter(Boolean).length}件`);
console.log(`  参考文体: ${referenceScript ? (fs.existsSync(scriptPath) ? scriptPath : fallbackScriptPath) : 'なし'}`);
