# Play Ranking API

共通Googleログインを使う、Play向けランキングAPIです。

## Endpoint

`https://app.mo654.com/ranking/api.php`

Play側からのブラウザー通信は `credentials: "include"` を指定してください。APIは `https://play.mo654.com` からのCORS通信を許可します。ログインCookieはappドメイン宛てのリクエストにブラウザーが送信します。

## Login

ログインボタンのリンク先:

`https://app.mo654.com/account/login.php?return_to=%2Franking%2Flogin-return.php`

Googleログイン後、Playのトップページへ戻ります。

## Actions

### GET profile

`/ranking/api.php?action=profile`

ログイン状態とPlay専用表示名を返します。初回アクセス時はmo654共通アカウントのユーザー名を初期表示名として登録します。

### POST set_name

JSON body:

```json
{"action":"set_name","display_name":"Player"}
```

Play専用表示名を変更します。1〜24文字。重複可能です。

### POST submit

JSON body:

```json
{"action":"submit","game_id":"sample-game","score":12345}
```

スコアを登録します。ログイン必須です。game_idは英小文字・数字・ハイフン・アンダースコアで1〜40文字です。

### GET leaderboard

`/ranking/api.php?action=leaderboard&game_id=sample-game&period=all&limit=50`

- `period=all`: 全期間
- `period=week`: 日本時間の月曜0時から
- `period=month`: 日本時間の月初0時から
- `limit`: 1〜100

各ユーザーの期間内最高スコアを返します。同点は同順位です。ログイン中は `my_best` と `my_rank` も返します。

## Storage

ランキングデータは `task/data/ranking/store.json` にJSON形式で保存します。保存処理はファイルロックで同時更新を制御します。保存ディレクトリはWebから直接アクセスできないようにしています。

不正スコア検証は現段階では行いません。
