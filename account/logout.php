<?php
declare(strict_types=1);
ini_set('session.use_strict_mode','1');
session_set_cookie_params(['lifetime'=>0,'path'=>'/','secure'=>true,'httponly'=>true,'samesite'=>'Lax']);
session_start();
if($_SERVER['REQUEST_METHOD']!=='POST'){http_response_code(405);exit('Method Not Allowed');}
$csrf=(string)($_POST['csrf']??'');
$expected=(string)($_SESSION['account_csrf']??'');
if($csrf===''||$expected===''||!hash_equals($expected,$csrf)){http_response_code(400);exit('不正なリクエストです。');}
$_SESSION=[];
if(ini_get('session.use_cookies')){
 $p=session_get_cookie_params();
 setcookie(session_name(),'', ['expires'=>time()-42000,'path'=>'/','domain'=>$p['domain'],'secure'=>true,'httponly'=>true,'samesite'=>'Lax']);
}
session_destroy();
header('Location: /account/');
exit;
