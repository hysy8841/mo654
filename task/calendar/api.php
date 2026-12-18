<?php
declare(strict_types=1);
ini_set('session.use_strict_mode','1');
session_set_cookie_params(['lifetime'=>0,'path'=>'/','secure'=>true,'httponly'=>true,'samesite'=>'Lax']);
session_start();
date_default_timezone_set('Asia/Tokyo');
header('Content-Type: application/json; charset=utf-8');
$config=require dirname(__DIR__).'/config.php';
require dirname(__DIR__).'/lib.php';
require dirname(__DIR__).'/calendar_sync.php';
function out(array $data,int $status=200): never {http_response_code($status);echo json_encode($data,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES);exit;}
try{
 if($_SERVER['REQUEST_METHOD']!=='POST')out(['ok'=>false,'error'=>'不正なリクエストです。'],405);
 if(!hash_equals((string)($_SESSION['csrf']??''),(string)($_POST['csrf']??'')))out(['ok'=>false,'error'=>'画面を再読み込みしてください。'],403);
 $uid=(int)($_SESSION['uid']??0);if(!$uid)out(['ok'=>false,'error'=>'ログインしてください。'],401);
 $spaceId=(int)($_POST['space_id']??0);$db=db($config);
 $q=$db->prepare('SELECT role FROM space_members WHERE space_id=? AND user_id=?');$q->execute([$spaceId,$uid]);$role=$q->fetchColumn();if(!in_array($role,['owner','editor'],true))out(['ok'=>false,'error'=>'操作権限がありません。'],403);
 $space=$db->getSpace($spaceId);if(!$space)out(['ok'=>false,'error'=>'スペースが見つかりません。'],404);
 $action=(string)($_POST['action']??'');$cal=$db->spaceCalendar($spaceId);
 if($action==='start'){
  if($role!=='owner')out(['ok'=>false,'error'=>'カレンダーの作成はオーナーのみ可能です。'],403);
  if(!$db->calendarToken($uid))out(['ok'=>false,'error'=>'先にGoogleカレンダーを接続してください。'],400);
  if(!$cal||empty($cal['calendar_id'])){
   $created=calendarApi($db,$config,$uid,'POST','calendars',['summary'=>(string)$space['name'],'timeZone'=>'Asia/Tokyo']);
   $db->saveSpaceCalendar($spaceId,['owner_id'=>$uid,'calendar_id'=>(string)$created['id'],'sync_token'=>'','last_sync'=>'','last_error'=>'']);
  }
  $result=syncGoogleSpace($db,$config,$uid,$spaceId);
  out(['ok'=>true,'message'=>!empty($result['initial'])?'Googleカレンダーを作成し、予定と期限付き課題を初回登録しました。':'同期しました。','result'=>$result]);
 }
 if($action==='sync'){
  if(!$cal)out(['ok'=>false,'error'=>'このスペースはまだGoogleカレンダーと連携していません。'],400);
  $ownerId=(int)($cal['owner_id']??0);if(!$ownerId||!$db->calendarToken($ownerId))out(['ok'=>false,'error'=>'オーナーのGoogleカレンダー接続が必要です。'],400);
  calendarApi($db,$config,$ownerId,'PATCH','calendars/'.rawurlencode((string)$cal['calendar_id']),['summary'=>(string)$space['name']]);
  $result=syncGoogleSpace($db,$config,$ownerId,$spaceId);
  out(['ok'=>true,'message'=>'同期しました。','result'=>$result]);
 }
 if($action==='rename'){
  if($role!=='owner')out(['ok'=>false,'error'=>'オーナーのみ変更できます。'],403);
  if($cal&&!empty($cal['calendar_id'])){calendarApi($db,$config,(int)$cal['owner_id'],'PATCH','calendars/'.rawurlencode((string)$cal['calendar_id']),['summary'=>(string)$space['name']]);}
  out(['ok'=>true]);
 }
 out(['ok'=>false,'error'=>'操作が不正です。'],400);
}catch(Throwable $e){if(isset($db,$spaceId)&&$db instanceof JsonStore&&$spaceId>0){$current=$db->spaceCalendar($spaceId);if($current){$current['last_error']=$e->getMessage();$db->saveSpaceCalendar($spaceId,$current);}}out(['ok'=>false,'error'=>$e->getMessage()],400);}
