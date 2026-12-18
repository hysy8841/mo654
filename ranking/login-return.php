<?php
declare(strict_types=1);

// Googleログイン完了後、Playへ戻すための固定リダイレクト先です。
header('Location: https://play.mo654.com/', true, 302);
exit;
