# Pokémon Champions ダメージ計算データの出典

更新日: 2026-12-09
対象: レギュレーション M-D（2026-12-02〜2027-03-03）

## 出典
- Pokémon Champions Data（ポケモンの種族値・タイプ・特性、技、特性説明、持ち物説明）。CC BY 4.0。指定の帰属表示: "Pokemon Champions Data — github.com/pokemon-champions-data/pokemon-champions-data (CC BY 4.0)"。元データは2026年4月時点のスナップショットのため、M-D追加分とVer.1.3.0の変更を別途反映しています。
- PokeAPI（日本語名、フォーム、M-D追加ポケモンの種族値・タイプ・特性）。
- RotomLabs Regulation M-D / Version 1.3.0: https://rotomlabs.net/champions/regulations/m-d / https://rotomlabs.net/champions/version-changes/v1.3.0
- Serebii Regulation M-D: https://www.serebii.net/pokemonchampions/rankedbattle/regulationm-d.shtml
- Pokémon Zone M-D持ち物使用率データベース: https://www.pokemon-zone.com/champions/items/

## 収録内容と制限
- ポケモン: 旧スナップショットの258フォームに、M-Dで追加された32フォームを加えています。
- 技: Champions対応としてマークされた494技と、Ver.1.3.0で追加された11技を収録。命中率・威力の更新も反映しています。
- 「個別計算未対応」の技は候補には表示しますが、特殊な威力・攻撃能力・ダメージ処理が未実装のため計算を停止します。
- 特性・持ち物は日本語名と説明を収録していますが、効果コードは未実装です（effect欄は空欄）。
- 持ち物はM-Dの使用率データベースに掲載された149種類です。ゲーム内で入手可能な全持ち物を網羅したと断定できる一覧ではありません。
- 旧258フォームはChampions用データセットの種族値・タイプ・特性を使用し、M-D追加32フォームはPokeAPIのフォームデータを使用しています。
- ダメージ式、天候・フィールド補正は暫定実装であり、公式計算機と同一であることは未検証です。
