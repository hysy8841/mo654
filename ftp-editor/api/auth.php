<?php
require __DIR__.'/bootstrap.php';
$b=input_json(); $action=(string)($b['action']??'');
if($action==='status'){respond(['ok'=>true,'authenticated'=>!empty($_SESSION['logged_in']),'csrf'=>$_SESSION['csrf']??null]);}
if($action==='login'){
    $hash=(string)($config['app_password_hash']??'');
    if($hash===''||str_contains($hash,'REPLACE_'))respond(['ok'=>false,'error'=>'app_password_hash が未設定です。'],503);
    if(!password_verify((string)($b['password']??''),$hash))respond(['ok'=>false,'error'=>'パスワードが違います。'],401);
    session_regenerate_id(true); $_SESSION['logged_in']=true; $_SESSION['csrf']=bin2hex(random_bytes(32));
    respond(['ok'=>true,'csrf'=>$_SESSION['csrf']]);
}
if($action==='logout'){
    $token=(string)($b['csrf']??'');
    if(empty($_SESSION['csrf'])||!hash_equals($_SESSION['csrf'],$token))respond(['ok'=>false,'error'=>'セッションが切れました。'],403);
    $_SESSION=[]; session_regenerate_id(true); respond(['ok'=>true]);
}
respond(['ok'=>false,'error'=>'不明な操作です。'],400);
