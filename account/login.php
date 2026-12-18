<?php
declare(strict_types=1);
ini_set('session.use_strict_mode','1');
session_set_cookie_params(['lifetime'=>0,'path'=>'/','secure'=>true,'httponly'=>true,'samesite'=>'Lax']);
session_start();
$taskDir=dirname(__DIR__).'/task';
$configPath=$taskDir.'/config.php';
if(!is_file($configPath)){http_response_code(500);exit('task/config.php が見つかりません。');}
$config=require $configPath;
$clientId=(string)($config['google_client_id']??'');
if($clientId===''||str_contains($clientId,'YOUR_CLIENT_ID')){http_response_code(500);exit('Google OAuthのクライアントIDを設定してください。');}
$returnTo=(string)($_GET['return_to']??'/account/');
if(!str_starts_with($returnTo,'/')||str_starts_with($returnTo,'//')||str_contains($returnTo,"\\")||preg_match('/[\r\n]/',$returnTo))$returnTo='/account/';
$_SESSION['account_return_to']=$returnTo;
$state=bin2hex(random_bytes(32));
setcookie('mo654_oauth_state',$state,['expires'=>time()+300,'path'=>'/','secure'=>true,'httponly'=>true,'samesite'=>'Lax']);
$redirectUri=(string)($config['google_account_redirect_uri']??'https://app.mo654.com/account/callback.php');
$params=['client_id'=>$clientId,'redirect_uri'=>$redirectUri,'response_type'=>'code','scope'=>'openid email profile','state'=>$state,'prompt'=>'select_account'];
header('Location: https://accounts.google.com/o/oauth2/v2/auth?'.http_build_query($params));
exit;
