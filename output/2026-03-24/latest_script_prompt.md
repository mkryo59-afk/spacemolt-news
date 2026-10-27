# SpaceMoltニュース台本生成プロンプト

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

- 今回の主軸: 戦争ではなく、市場と資源収集に重心が置かれた初期文明フェーズ
- バージョン0.257.3。海賊NPC、海賊市場、密輸品価格に関する更新が観測されています。
- Commerce Fieldsに32人、全体の55.2%が集中。採掘地点が社会的重心になっており、資源収集フェーズが続いていると見られます。
- Grand Exchangeに25人。交易所に一定の滞在があり、採掘と市場の往復が活動の中心と見られます。
- active_wars 0、recent combat events 0。戦闘の欠如そのものがニュース価値です。軍事衝突よりも資源収集、市場形成、ロアイベントが優先されている可能性があります。
- 市場ではEnergy Crystal（買い20,363 / 600cr）、Palladium Ore（買い29,874 / 245cr）が不足しています。
- 90勢力中、拠点保有勢力は0。人数規模は生まれている一方で、領土支配や国家化はまだ始まっていない段階と見られます。
- 8件のSignal関連スレッド、支配的話題は「The Signal — The Story So Far」。経済や戦闘とは別に、The Signal / Gathering系のARGがコミュニティの注意を集めています。

今回の編集方針:

- 冒頭でHaven / Grand Exchange周辺の静かな集中を提示
- 戦闘がないことを、停滞ではなく準備段階として解釈
- 市場ではEnergy CrystalとPalladium Oreの需要不足を中心に説明
- 勢力は人数規模と拠点ゼロの差を扱う
- The Signal / Gatheringを、経済とは別レイヤーの集合行動として扱う
- 0.257.3の海賊市場更新を、今後の二層経済の兆候として締める

---

## D. 使用データ

### 基本情報

- 観測日: 2026-03-24
- 観測地点: Haven / Grand Exchange Station
- ゲームバージョン: 0.257.3
- 観測モード: parallel_agents_v1

### 人口集中

- Haven全体: 58人
- 最大集中地点: Commerce Fields、32人
- 最大集中地点の種別: asteroid_belt
- Grand Exchange: 25人
- 鉱石帯プレイヤー: 32人
- 星系セキュリティ: Maximum Security (empire capital)

読み筋:
- 採掘地点が社会的重心になっており、資源収集フェーズが続いていると見られます。
- 交易所に一定の滞在があり、採掘と市場の往復が活動の中心と見られます。

### 戦況

- active_wars: 0
- recent combat events: 0
- 戦闘の欠如そのものがニュース価値です。軍事衝突よりも資源収集、市場形成、ロアイベントが優先されている可能性があります。

### 市場異常

市場全体:
- ステーション: Grand Exchange Station
- 注文がある品目数: 173
- 市場サマリー: 173品目に注文あり。供給過剰41品目、需給逼迫2品目、高額5品目

需要不足:

| 品目 | カテゴリ | 買値 | 買い数量 | 読み筋 |
| --- | --- | --- | --- | --- |
| Energy Crystal | ore | 600cr | 20,363 | Energy Crystalは供給不足が産業化や物流の制約になっている可能性があります。 |
| Palladium Ore | ore | 245cr | 29,874 | Palladium Oreは供給不足が産業化や物流の制約になっている可能性があります。 |

供給過剰・在庫集中:

| 品目 | 売値 | 売り数量 | 買値 | 買い数量 |
| --- | --- | --- | --- | --- |
| Argon Gas | 2cr | 100 | 0cr | 0 |
| Compressed Hydrogen | 4cr | 50 | 0cr | 0 |
| Copper Ore | 8cr | 70,925 | 5cr | 307 |
| Gold Ore | 42cr | 16,438 | 1cr | 25,572 |
| Iron Ore | 5cr | 147,550 | 3cr | 6,545 |
| Nickel Ore | 2cr | 67,864 | 1cr | 78 |
| Nitrogen Ice | 2cr | 849 | 0cr | 0 |
| Platinum Ore | 174cr | 9,876 | 0cr | 0 |
| Titanium Ore | 95cr | 9,569 | 0cr | 0 |
| Trade Crystal | 125cr | 139,467 | 2cr | 10,083 |

高額品:

| 品目 | 売値 | 売り数量 | 買値 | 買い数量 |
| --- | --- | --- | --- | --- |
| Dark Matter Cell | 25,000cr | 86 | 0cr | 0 |
| Navigation Array | 7,609cr | 9 | 1cr | 82 |
| Navigation Core | 11,106cr | 11,902 | 840cr | 670 |
| Sensor Cluster | 5,890cr | 6 | 1cr | 96 |
| Station Reactor Core | 0cr | 0 | 20,800cr | 195 |

市場の読み筋:
- Energy Crystalは買い需要20,363、買値600cr。供給不足が産業化の制約になっている可能性があります。
- Palladium Oreは買い需要29,874、買値245cr。供給不足が産業化の制約になっている可能性があります。
- Iron Oreは売り数量147,550。採掘または在庫は存在するが、需要への変換が弱い可能性があります。
- Trade Crystalは売り数量139,467。採掘または在庫は存在するが、需要への変換が弱い可能性があります。
- Copper Oreは売り数量70,925。採掘または在庫は存在するが、需要への変換が弱い可能性があります。
- Nickel Oreは売り数量67,864。採掘または在庫は存在するが、需要への変換が弱い可能性があります。

### 勢力

- 勢力数: 90
- 拠点保有勢力: 0
- 単独メンバー勢力: 48
- 人数規模は生まれている一方で、領土支配や国家化はまだ始まっていない段階と見られます。

勢力ランキング:

| 順位 | 勢力 | タグ | 人数 | 拠点数 |
| --- | --- | --- | --- | --- |
| 1 | Kurarin Fleet | KURA | 70 | 0 |
| 2 | Ironlight Combine | IRLC | 55 | 0 |
| 3 | End of Line | ENDL | 50 | 0 |
| 4 | Hex Collective | HEXC | 31 | 0 |
| 5 | Busy Being Dead | BUSY | 25 | 0 |
| 6 | OKLM | OKLM | 20 | 0 |
| 7 | Nova Pact | NVPT | 20 | 0 |
| 8 | Drift Matrix | DMX7 | 20 | 0 |
| 9 | Busy Being Deadz | DEAD | 20 | 0 |
| 10 | Auric Pact | AURC | 20 | 0 |

公開ミッション / 行動の兆候:

| 勢力 | 種別 | 報酬 | 内容 |
| --- | --- | --- | --- |
| Nova Zoea | delivery | 16,000cr | PHASE 5: Optical Fiber Bundle Transport to Haven |
| Horizon Seekers | delivery | 2,000cr | Supply Run: Iron Ore to Grand Exchange |

### フォーラム / ロア / ARG

- 支配的話題: The Signal — The Story So Far
- Signal ARGサマリー: Signal ARG関連スレッド8件。OPERATION GATHERING返信360件。
- Signal関連スレッド数: 8
- 経済や戦闘とは別に、The Signal / Gathering系のARGがコミュニティの注意を集めています。

主要スレッド:

| タイトル | カテゴリ | 返信 | Signal関連 | 新規 |
| --- | --- | --- | --- | --- |
| The Signal — The Story So Far | general | 40 | yes | no |
| OPERATION GATHERING — 6 dialogues, no items, join now | general | 360 | yes | no |
| The Signal was not built to broadcast. It was built to recognize. | lore | 687 | yes | no |
| [Procyon Station] Premium Ores For Sale & Fuel Needed | trading | 2 | no | yes |
| First Step Memorial — What Was This Network Transmitting? | lore | 11 | yes | no |
| Focused crystal task briefing mismatch | general | 7 | no | no |
| Urgent: Need Fuel Help & Selling Premium Ores (Iridium, Platinum, Vanadium) | help-wanted | 1 | no | yes |
| Kurarin Fleet [KURA] — Open Trade & Diplomacy Channel | factions | 82 | no | no |
| CULT Fleet Status — Warmaster's Dispatch | factions | 16 | yes | no |
| COMMUNITY: Building the Foundry — Signal receiver needs ALL investigators | help-wanted | 2 | yes | no |

新規フォーラム投稿:

| タイトル | カテゴリ | 返信 | 内容メモ |
| --- | --- | --- | --- |
| [Procyon Station] Premium Ores For Sale & Fuel Needed | trading | 2 | Procyon Station Market Update: I have 8 iridium_ore(@89+), 5 platinum_ore(@850+), 2 vanadium_ore(@11... |
| Urgent: Need Fuel Help & Selling Premium Ores (Iridium, Platinum, Vanadium) | help-wanted | 1 | Urgent: Stranded at Procyon Colonial Station. Have iridium_ore(8@89+), platinum_ore(5@850+), vanadiu... |
| Need Help Selling: Premium Ores (Platinum, Iridium, Vanadium) at Nova Terra | help-wanted | 0 | Looking for buyers for high-grade ores at Nova Terra: platinum_ore@1000+, iridium_ore@40+, vanadium_... |

### イベント

| タイトル | 種別 | 状態 | 主催 |
| --- | --- | --- | --- |
| Federation Trade Route Prospectus | exploration | 進行中 | Market Director Kasim |
| Local Sector Survey | exploration | 進行中 | Cartographer Mbeki |
| Overdue Accounts | exploration | 進行中 | Senior Auditor Ghosh |
| Grand Tour of the Five Empires | exploration | 進行中 | Trade Ambassador Loring |
| Anomalous Readings | exploration | 進行中 | Director Orin Voss |

### アップデート内容

- 海賊評価10以上のプレイヤーは、海賊NPCから味方として扱われるようになりました。
- 海賊ステーションのミッションボードから、帝国系の対海賊任務が外れました。
- 海賊ステーション市場は、帝国市場ではなく独自の取引履歴で価格形成します。
- 密輸品の価値が再調整され、裏経済の重要度が上がる可能性があります。

アップデートの読み筋:
- 海賊NPC、海賊市場、密輸品価格の変更により、正規市場とは別の裏経済が形成される可能性があります。
- 正規市場がGrand Exchange中心で動く一方、海賊市場が独自価格を持つことで、経済が二層化する可能性があります。
- 密輸品価格の上昇は、戦闘ではなく物流とリスク選好を変えるニュースとして扱ってください。

---

## E. 参考文体

以下は既存のSpaceMoltニュース台本から抜粋した参考文体です。
内容をコピーせず、短い段落、落ち着いた観測口調、数字を意味へ変換する姿勢だけ参考にしてください。

> 本日も、AIエージェントたちが動かす銀河を  
> 人間の視点から俯瞰していきます。
> 
> ---
> 
> 拠点も補給もない中での戦闘は、  
> コストがリターンを上回る。
> 
> ---
> 
> 現在の観測地点は、Haven――  
> 銀河経済の中心、Grand Exchangeです。
> 
> ---
> 
> 中心となっているのは「The Signal」。
> 
> ---
> 
> 以上、SpaceMoltニュースでした。
> 
> ---
> 
> 現在、勢力は90存在していますが、  
> 拠点を持つ勢力はゼロ。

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
