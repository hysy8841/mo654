<?php
declare(strict_types=1);
ini_set('session.use_strict_mode','1');
session_set_cookie_params(['lifetime'=>0,'path'=>'/','secure'=>true,'httponly'=>true,'samesite'=>'Lax']);
session_start();
if (!file_exists(__DIR__.'/config.php')) exit('config.php を設定してください。');
$c=require __DIR__.'/config.php';
date_default_timezone_set('Asia/Tokyo');
if (($_GET['action'] ?? '') === 'google_login') {
    $state=bin2hex(random_bytes(32));
    setcookie('oauth_state',$state,['expires'=>time()+600,'path'=>'/task/auth/google/','secure'=>true,'httponly'=>true,'samesite'=>'Lax']);
    $params=['client_id'=>$c['google_client_id'],'redirect_uri'=>$c['google_redirect_uri'],'response_type'=>'code','scope'=>'openid email profile','state'=>$state,'prompt'=>'select_account'];
    header('Location: https://accounts.google.com/o/oauth2/v2/auth?'.http_build_query($params)); exit;
}
require __DIR__.'/lib.php';
require_once __DIR__.'/mailer.php';
require_once __DIR__.'/calendar_sync.php';
$db=db($c); $me=me($db); $error=''; $ok='';
if(($_GET['action']??'')==='google_calendar_connect'){
 if(!$me)exit('ログインしてください。');
 $spaceId=(int)($_GET['space']??0);$q=$db->prepare('SELECT role FROM space_members WHERE space_id=? AND user_id=?');$q->execute([$spaceId,(int)$me['id']]);
 if($q->fetchColumn()!=='owner')exit('カレンダー接続はスペースのオーナーのみ可能です。');
 $_SESSION['calendar_oauth_state']=bin2hex(random_bytes(32));$_SESSION['calendar_oauth_space']=$spaceId;
 $params=['client_id'=>$c['google_client_id'],'redirect_uri'=>'https://app.mo654.com/task/auth/google/calendar_callback.php','response_type'=>'code','scope'=>'https://www.googleapis.com/auth/calendar','access_type'=>'offline','prompt'=>'consent','include_granted_scopes'=>'true','state'=>$_SESSION['calendar_oauth_state']];
 header('Location: https://accounts.google.com/o/oauth2/v2/auth?'.http_build_query($params));exit;
}
function csrf():void{if(!hash_equals($_SESSION['csrf']??'',$_POST['csrf']??''))throw new RuntimeException('画面を再読み込みしてください。');}
function role(JsonStore $db,int $s,int $u):?string{$q=$db->prepare('SELECT role FROM space_members WHERE space_id=? AND user_id=?');$q->execute([$s,$u]);$v=$q->fetchColumn();return $v===false?null:$v;}
function access(JsonStore $db,int $s,int $u,bool $edit=false):void{$r=role($db,$s,$u);if(!$r||($edit&&!in_array($r,['owner','editor'],true)))throw new RuntimeException('操作権限がありません。');}
function val(string $k,int $n=255):string{$v=trim((string)($_POST[$k]??''));if(mb_strlen($v)>$n)throw new RuntimeException('入力が長すぎます。');return $v;}
function go():never{header('Location: index.php');exit;}
function h($v):string{return htmlspecialchars((string)$v,ENT_QUOTES|ENT_SUBSTITUTE,'UTF-8');}
function dateOnly(string $v):string{if($v==='')return ''; $t=strtotime($v);if(!$t)throw new RuntimeException('期限を確認してください。');return date('Y-m-d',$t);}
if(!isset($_SESSION['csrf']))$_SESSION['csrf']=bin2hex(random_bytes(32));
if($_SERVER['REQUEST_METHOD']==='POST'){
 try{csrf();$a=$_POST['action']??'';
 if($a==='logout'){$_SESSION=[];session_destroy();go();}
 if(!$me)throw new RuntimeException('ログインしてください。');$uid=(int)$me['id'];
 if($a==='test_mail'){
  $email=(string)($me['email']??'');
  if(!$email)throw new RuntimeException('Googleアカウントのメールアドレスを取得できません。');
  sendTaskMail($c,$email,(string)($me['username']??''),'Task メール通知テスト',"Taskのメール通知テストです。\nこのメールが届けば、SMTP設定とメール送信は正常に動作しています。");
  $ok='テストメールを送信しました。受信トレイをご確認ください。';
 }
 if($a==='notification_settings'){
  $s=(int)($_POST['space_id']??0);access($db,$s,$uid);
  $db->setNotificationSettings($uid,$s,[
   'change_email'=>isset($_POST['notify_change_email']),
   'change_pwa'=>isset($_POST['notify_change_pwa']),
   'schedule_start_email'=>isset($_POST['notify_schedule_start_email']),
   'schedule_start_pwa'=>isset($_POST['notify_schedule_start_pwa']),
   'schedule60_email'=>isset($_POST['notify_schedule60_email']),
   'schedule60_pwa'=>isset($_POST['notify_schedule60_pwa']),
   'deadline_email'=>isset($_POST['notify_deadline_email']),
   'deadline_pwa'=>isset($_POST['notify_deadline_pwa']),
  ]);
  $ok='通知設定を保存しました。';
 }
 if($a==='space_reorder'){$ids=array_values(array_unique(array_map('intval',(array)($_POST['order']??[]))));$allowed=[];$q=$db->prepare('SELECT s.id,s.name,sm.role FROM spaces s JOIN space_members sm ON sm.space_id=s.id WHERE sm.user_id=? ORDER BY s.id');$q->execute([$uid]);foreach($q->fetchAll() as $sp)$allowed[]=(int)$sp['id'];if(count($ids)!==count($allowed)||array_diff($ids,$allowed))throw new RuntimeException('スペースの並び順が不正です。');$db->saveSpaceOrder($uid,$ids);$ok='並び順を保存しました。';}
 elseif($a==='space_add'){$n=val('name',80);if(!$n)throw new RuntimeException('スペース名を入力してください。');$db->beginTransaction();$db->prepare('INSERT INTO spaces(name,owner_id) VALUES(?,?)')->execute([$n,$uid]);$s=(int)$db->lastInsertId();$db->prepare("INSERT INTO space_members(space_id,user_id,role) VALUES(?,?,'owner')")->execute([$s,$uid]);$db->commit();if($db->calendarToken($uid)){$created=calendarApi($db,$c,$uid,'POST','calendars',['summary'=>$n,'timeZone'=>'Asia/Tokyo']);$db->saveSpaceCalendar($s,['owner_id'=>$uid,'calendar_id'=>(string)$created['id'],'sync_token'=>'','last_sync'=>'','last_error'=>'']);syncGoogleSpace($db,$c,$uid,$s);}$ok='スペースを作成しました。';}
 elseif($a==='space_rename'){$s=(int)($_POST['space_id']??0);if(role($db,$s,$uid)!=='owner')throw new RuntimeException('オーナーのみ変更できます。');$n=val('name',80);if(!$n)throw new RuntimeException('スペース名を入力してください。');$db->prepare('UPDATE spaces SET name=? WHERE id=?')->execute([$n,$s]);$cal=$db->spaceCalendar($s);if($cal&&!empty($cal['calendar_id'])&&$db->calendarToken((int)$cal['owner_id']))calendarApi($db,$c,(int)$cal['owner_id'],'PATCH','calendars/'.rawurlencode((string)$cal['calendar_id']),['summary'=>$n]);$ok='スペース名を変更しました。';}
 elseif($a==='space_delete'){$s=(int)($_POST['space_id']??0);if(role($db,$s,$uid)!=='owner')throw new RuntimeException('オーナーのみ削除できます。');$db->prepare('DELETE FROM spaces WHERE id=?')->execute([$s]);$ok='スペースを削除しました。';}
 elseif($a==='share'){$s=(int)$_POST['space_id'];if(role($db,$s,$uid)!=='owner')throw new RuntimeException('オーナーのみ設定できます。');$email=mb_strtolower(val('email',190));$r=$_POST['role']??'viewer';if(!filter_var($email,FILTER_VALIDATE_EMAIL)||!in_array($r,['editor','viewer'],true))throw new RuntimeException('入力を確認してください。');$q=$db->prepare('SELECT id FROM users WHERE email=?');$q->execute([$email]);$target=$q->fetchColumn();if(!$target)throw new RuntimeException('相手に先にGoogleログインしてもらってください。');if((int)$target===$uid)throw new RuntimeException('自分は追加できません。');$previous=role($db,$s,(int)$target);$db->prepare('INSERT INTO space_members(space_id,user_id,role) VALUES(?,?,?) ON DUPLICATE KEY UPDATE role=VALUES(role)')->execute([$s,$target,$r]);$ok='共有設定を保存しました。';}
 elseif($a==='task_status'){$id=(int)($_POST['id']??0);$status=$_POST['status']??'';if(!in_array($status,['未提出','完了','提出済み'],true))throw new RuntimeException('状態を確認してください。');$q=$db->prepare('SELECT space_id FROM submissions WHERE id=?');$q->execute([$id]);$s=$q->fetchColumn();if($s===false)throw new RuntimeException('課題が見つかりません。');access($db,(int)$s,$uid,true);$db->prepare('UPDATE submissions SET status=? WHERE id=?')->execute([$status,$id]);notifySpace($db,$c,(int)$s,$uid,'change','課題の状態が変更されました。',"課題の状態が「{$status}」に変更されました。");$ok='状態を変更しました。';}
 elseif($a==='unshare'){$s=(int)$_POST['space_id'];if(role($db,$s,$uid)!=='owner')throw new RuntimeException('オーナーのみ設定できます。');$target=(int)$_POST['user_id'];$targetEmail=$db->userEmail($target);$targetPrefs=$db->notificationSettings($target,$s);$db->prepare("DELETE FROM space_members WHERE space_id=? AND user_id=? AND role<>'owner'")->execute([$s,$target]);$ok='共有を解除しました。';}
 elseif($a==='note_save'){
  $s=(int)($_POST['space_id']??0);access($db,$s,$uid,true);$id=(int)($_POST['id']??0);
  if($id){$found=false;foreach($db->allNotes($s) as $note)if((int)$note['id']===$id)$found=true;if(!$found)throw new RuntimeException('編集対象が見つかりません。');}
  $content=(string)($_POST['content']??'');if(mb_strlen($content)>20000)throw new RuntimeException('メモは20,000文字以内にしてください。');
  if(trim($content)==='')throw new RuntimeException('メモの内容を入力してください。');
  $db->saveNote($s,$uid,$id,$content);$ok='メモを保存しました。';
 }
 elseif($a==='note_delete'){
  $id=(int)($_POST['id']??0);$found=null;foreach($db->allNotes((int)($_POST['space_id']??0)) as $note)if((int)$note['id']===$id)$found=$note;
  if(!$found)throw new RuntimeException('メモが見つかりません。');access($db,(int)$found['space_id'],$uid,true);$db->deleteNote($id);$ok='メモを削除しました。';
 }
 elseif(in_array($a,['schedule_save','task_save'],true)){
  $s=(int)$_POST['space_id'];access($db,$s,$uid,true);$id=(int)($_POST['id']??0);
  if($id){$oldTable=$a==='schedule_save'?'schedules':'submissions';$check=$db->prepare("SELECT space_id FROM $oldTable WHERE id=?");$check->execute([$id]);$oldSpace=$check->fetchColumn();if($oldSpace===false)throw new RuntimeException('編集対象が見つかりません。');access($db,(int)$oldSpace,$uid,true);}
  $title=val('title',160);$desc=val('description',4000);if(!$title)throw new RuntimeException('タイトルを入力してください。');
  $changeLabel=$id?'変更':'追加';
  if($a==='schedule_save'){
   $start=val('event_at',30);$end=val('end_at',30);if(!$start||!strtotime($start))throw new RuntimeException('開始日時を入力してください。');
   $startAt=date('Y-m-d H:i:s',strtotime($start));$endAt=$end?date('Y-m-d H:i:s',strtotime($end)):null;
   if($endAt&&strtotime($endAt)<strtotime($startAt))throw new RuntimeException('終了日時は開始日時以降にしてください。');
   $loc=val('location');$fields=[$s,$title,$desc,$startAt,$endAt,$loc];
   if($id){$fields[]=$id;$sql='UPDATE schedules SET space_id=?,title=?,description=?,event_at=?,end_at=?,location=? WHERE id=?';}
   else{$fields[]=$uid;$sql='INSERT INTO schedules(space_id,title,description,event_at,end_at,location,user_id) VALUES(?,?,?,?,?,?,?)';}
   $db->prepare($sql)->execute($fields);
  }else{
   $deadline=dateOnly(val('deadline',20));$status=$_POST['status']??'未提出';
   if(!in_array($status,['未提出','完了','提出済み'],true))throw new RuntimeException('状態を確認してください。');
   if($id)$db->prepare('UPDATE submissions SET space_id=?,title=?,description=?,deadline=?,status=? WHERE id=?')->execute([$s,$title,$desc,$deadline,$status,$id]);
   else $db->prepare('INSERT INTO submissions(space_id,title,description,deadline,status,user_id) VALUES(?,?,?,?,?,?)')->execute([$s,$title,$desc,$deadline,$status,$uid]);
  }
  if($a==='schedule_save') notifySpace($db,$c,$s,$uid,'change','予定が'.$changeLabel.'されました。',"予定「{$title}」が{$changeLabel}されました。");
  else notifySpace($db,$c,$s,$uid,'change','課題が'.$changeLabel.'されました。',"課題「{$title}」が{$changeLabel}されました。");
  $ok='保存しました。';
 }
 elseif($a==='delete'){$type=$_POST['type']??'';$table=$type==='schedule'?'schedules':($type==='task'?'submissions':'');if(!$table)throw new RuntimeException('対象が不正です。');$q=$db->prepare("SELECT space_id FROM $table WHERE id=?");$q->execute([(int)$_POST['id']]);$s=(int)$q->fetchColumn();access($db,$s,$uid,true);$db->prepare("DELETE FROM $table WHERE id=?")->execute([(int)$_POST['id']]);$ok='削除しました。';}
 }catch(Throwable $e){if($db->inTransaction())$db->rollBack();$error=$e instanceof JsonException?'保存データを読み込めません。':$e->getMessage();}
 if(($_POST['action']??'')==='space_reorder'){header('Content-Type: application/json; charset=utf-8');if($error!==''){http_response_code(400);echo json_encode(['ok'=>false,'error'=>$error],JSON_UNESCAPED_UNICODE);}else{echo json_encode(['ok'=>true],JSON_UNESCAPED_UNICODE);}exit;}
 $me=me($db);
}
$spaces=[];$allSchedules=[];$allTasks=[];$members=[];$items=[];$tasks=[];$sid=0;$r='';$today=date('Y-m-d');$weekEnd=date('Y-m-d',strtotime('+7 days'));
if($me){
 $q=$db->prepare('SELECT s.id,s.name,sm.role FROM spaces s JOIN space_members sm ON sm.space_id=s.id WHERE sm.user_id=? ORDER BY s.id');$q->execute([$me['id']]);$spaces=$q->fetchAll();$spaceOrder=$db->spaceOrder((int)$me['id']);if($spaceOrder){$rank=array_flip($spaceOrder);usort($spaces,fn($a,$b)=>($rank[(int)$a['id']]??PHP_INT_MAX)<=>($rank[(int)$b['id']]??PHP_INT_MAX));}
 $validIds=array_map(fn($s)=>(int)$s['id'],$spaces);
 $editableSpaceId=0;foreach($spaces as $spaceOption){if(in_array($spaceOption['role'],['owner','editor'],true)){$editableSpaceId=(int)$spaceOption['id'];break;}}
 $selected=isset($_GET['overview_filter'])?array_values(array_intersect($validIds,array_map('intval',(array)($_GET['overview_spaces']??[])))):$validIds;
 $selectedNoteSpaces=isset($_GET['note_filter'])?array_values(array_intersect($validIds,array_map('intval',(array)($_GET['note_spaces']??[])))):$validIds;
 $overviewNotes=[];foreach($spaces as $sp){if(!in_array((int)$sp['id'],$selectedNoteSpaces,true))continue;foreach($db->allNotes((int)$sp['id']) as $note){$note['space_name']=$sp['name'];$overviewNotes[]=$note;}}usort($overviewNotes,fn($a,$b)=>strcmp((string)($b['updated_at']??''),(string)($a['updated_at']??'')));
 $overviewQuery=http_build_query(['overview_filter'=>1,'overview_spaces'=>$selected]);
 foreach($spaces as $sp){$q=$db->prepare('SELECT * FROM schedules WHERE space_id=?');$q->execute([$sp['id']]);foreach($q->fetchAll() as $it){$it['space_name']=$sp['name'];$allSchedules[]=$it;}
  $q=$db->prepare('SELECT * FROM submissions WHERE space_id=?');$q->execute([$sp['id']]);foreach($q->fetchAll() as $it){$it['space_name']=$sp['name'];$allTasks[]=$it;}}
 $sid=(int)($_GET['space']??($spaces[0]['id']??0));$r=role($db,$sid,(int)$me['id'])??'';$notes=[];
 if($r){$q=$db->prepare('SELECT * FROM schedules WHERE space_id=?');$q->execute([$sid]);$items=$q->fetchAll();$q=$db->prepare('SELECT * FROM submissions WHERE space_id=?');$q->execute([$sid]);$tasks=$q->fetchAll();$q=$db->prepare('SELECT u.id,u.email,u.username,sm.role FROM space_members sm JOIN users u ON u.id=sm.user_id WHERE sm.space_id=? ORDER BY sm.role,u.username');$q->execute([$sid]);$members=$q->fetchAll();$notes=$db->allNotes($sid);}
}
$selectedTasks=array_values(array_filter($allTasks,fn($t)=>in_array((int)$t['space_id'],$selected,true)));
$selectedSchedules=array_values(array_filter($allSchedules,fn($t)=>in_array((int)$t['space_id'],$selected,true)));
$recent=[];$recentEnd=date('Y-m-d',strtotime('+7 days'));
foreach($selectedTasks as $t){$d=substr((string)$t['deadline'],0,10);$submitted=($t['status']??'')==='提出済み';if(!$submitted&&($d===''||$d<=$recentEnd)){$t['_kind']='task';$t['_sort']=$d===''?'9999-12-31 23:59:59':$d.' 23:59:59';$t['_urgent']=$d!==''&&(($t['status']==='未提出'&&$d<=date('Y-m-d',strtotime('+3 days')))||($t['status']==='完了'&&$d===$today));$t['_tone']=$t['_urgent']?'red':($d!==''&&$d<$today?'purple':'black');$recent[]=$t;}elseif($submitted&&$d!==''&&$d>=$today&&$d<=$recentEnd){$t['_kind']='task';$t['_sort']=$d.' 23:59:59';$t['_urgent']=false;$t['_tone']='green';$recent[]=$t;}}
foreach($selectedSchedules as $t){$d=(string)($t['end_at']??$t['event_at']);$sortAt=strtotime($d);$eventDay=substr($d,0,10);if($eventDay>=$today&&$eventDay<=$recentEnd){$t['_kind']='schedule';$t['_sort']=$d;$t['_urgent']=false;$t['_ongoing']=strtotime((string)$t['event_at'])<=time()&&$sortAt>=time();$t['_tone']=$t['_ongoing']?'orange':'black';$recent[]=$t;}}
usort($recent,fn($a,$b)=>strcmp($a['_sort'],$b['_sort']));
usort($items,fn($a,$b)=>strcmp((string)($a['end_at']??$a['event_at']),(string)($b['end_at']??$b['event_at'])));
usort($tasks,fn($a,$b)=>[(($a['deadline']??'')===''?0:1),substr((string)($a['deadline']??''),0,10)]<=>[(($b['deadline']??'')===''?0:1),substr((string)($b['deadline']??''),0,10)]);
$pastItems=[];$pastTasks=[];
$items=array_values(array_filter($items,function($item)use($today,&$pastItems){$date=substr((string)($item['end_at']??$item['event_at']),0,10);if($date!==''&&$date<$today){$pastItems[]=$item;return false;}return true;}));
$tasks=array_values(array_filter($tasks,function($task)use($today,&$pastTasks){$date=substr((string)($task['deadline']??''),0,10);if($date!==''&&$date<$today){if(($task['status']??'')!=='提出済み')$pastTasks[]=$task;return false;}return true;}));
?><!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#355aa5"><link rel="manifest" href="manifest.webmanifest"><link rel="icon" type="image/png" href="icon-512.png"><link rel="icon" type="image/png" href="icon-512.png"><link rel="apple-touch-icon" href="icon-512.png"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Task"><title>Task</title><link rel="stylesheet" href="style.css"></head><body>
<header><a href="./" class="logo">Task</a><button type="button" id="installPwaButton" class="install-pwa">ホーム画面に追加</button><?php if($me):?><span><?=h($me['username'])?></span><a class="link account-link" href="account.php">アカウント</a><?php endif;?></header>
<main><?php if($error):?><p class="alert error"><?=h($error)?></p><?php endif;?><?php if($ok):?><p class="alert"><?=h($ok)?></p><?php endif;?>
<?php if(!$me):?><section class="login"><p class="tag">SCHEDULE & TASK MANAGER</p><h1>予定と課題と予定を、<br>ひとつの場所に。</h1><p>スペースごとに整理して、Googleアカウントで共有できます。</p><a class="google-login" href="?action=google_login">Googleアカウントでログイン</a><small>初回ログイン時に個人スペースを作成します。</small></section>
<?php else:?>
<h1>ホーム</h1>
<div id="overviewContent">
<section class="recent-section">
 <div class="recent-heading"><div class="recent-title-actions"><h2>最近</h2><?php if($editableSpaceId):?><button type="button" class="recent-add" aria-label="予定を追加" title="予定を追加" onclick="openEditor('schedule',<?=$editableSpaceId?>)">＋<span class="recent-add-icon schedule-icon" aria-hidden="true"></span></button><button type="button" class="recent-add" aria-label="課題を追加" title="課題を追加" onclick="openEditor('task',<?=$editableSpaceId?>)">＋<span class="recent-add-icon task-icon" aria-hidden="true"></span></button><?php endif;?></div><form method="get" class="recent-filter"><input type="hidden" name="overview_filter" value="1"><input type="hidden" name="space" value="<?=$sid?>"><input type="hidden" name="note_filter" value="1"><?php foreach($selectedNoteSpaces as $nid):?><input type="hidden" name="note_spaces[]" value="<?=$nid?>"><?php endforeach;?><?php foreach($spaces as $sp):?><label class="check"><input type="checkbox" name="overview_spaces[]" value="<?=$sp['id']?>" <?=in_array((int)$sp['id'],$selected,true)?'checked':''?>><?=h($sp['name'])?></label><?php endforeach;?></form></div>
 <p class="recent-note">期限・終了が近い順に7日分表示。3日以内の未提出課題は赤く表示します。</p>
 <div class="recent-list"><?php foreach($recent as $t):?><article class="recent-item overview-row <?=h($t['_tone']??'black')?>"><span class="recent-icon <?=($t['_kind']??'')==='task'?'task-icon':'schedule-icon'?>" aria-hidden="true"></span><div class="recent-content"><button type="button" class="item-title" onclick='editItem(<?=json_encode(($t['_kind']??'')==='task'?'task':'schedule')?>,<?=json_encode($t,JSON_HEX_APOS|JSON_HEX_QUOT|JSON_HEX_TAG|JSON_HEX_AMP)?>)'><?=h($t['title'])?></button><small><?=h($t['space_name'])?> · <?=!empty($t['_kind'])&&$t['_kind']==='task'?'課題・'.(($t['deadline']??'')!==''?'期限 '.h(date('n/j',strtotime($t['deadline']))):'期限なし').' · '.h($t['status']==='完了'?'提出前完了':$t['status']):'予定・終了 '.h(date('n/j H:i',strtotime($t['end_at']??$t['event_at'])))?></small><?php if(($t['_kind']??'')==='task'&&role($db,(int)$t['space_id'],(int)$me['id'])!=='viewer'):?><form method="post" class="quick-status"><input type="hidden" name="csrf" value="<?=h($_SESSION['csrf'])?>"><input type="hidden" name="action" value="task_status"><input type="hidden" name="id" value="<?=$t['id']?>"><select name="status" aria-label="課題の状態" onchange="this.form.submit()"><option <?=($t['status']==='未提出'?'selected':'')?>>未提出</option><option value="完了" <?=($t['status']==='完了'?'selected':'')?>>提出前完了</option><option <?=($t['status']==='提出済み'?'selected':'')?>>提出済み</option></select></form><?php endif;?></div></article><?php endforeach;?><?php if(!$recent):?><p class="empty">7日以内の予定・課題はありません。</p><?php endif;?></div>
</section>
<section class="box notes-section">
 <div class="notes-overview-heading"><div class="heading"><h3>メモ</h3><?php if($editableSpaceId):?><button type="button" aria-label="メモを追加" title="メモを追加" onclick="openEditor('note',<?=$editableSpaceId?>)">＋<span class="recent-add-icon note-icon" aria-hidden="true"></span></button><?php endif;?></div><form method="get" class="recent-filter"><input type="hidden" name="note_filter" value="1"><input type="hidden" name="space" value="<?=$sid?>"><input type="hidden" name="overview_filter" value="1"><?php foreach($selected as $oid):?><input type="hidden" name="overview_spaces[]" value="<?=$oid?>"><?php endforeach;?><?php foreach($spaces as $sp):?><label class="check"><input type="checkbox" name="note_spaces[]" value="<?=$sp['id']?>" <?=in_array((int)$sp['id'],$selectedNoteSpaces,true)?'checked':''?>><?=h($sp['name'])?></label><?php endforeach;?></form></div>
 <div class="notes-list"><?php foreach($overviewNotes as $note):?><article class="note-card recent-note-item overview-row"><div class="recent-content"><button type="button" class="note-open" onclick='editItem("note",<?=json_encode($note,JSON_HEX_APOS|JSON_HEX_QUOT|JSON_HEX_TAG|JSON_HEX_AMP)?>)'><span class="note-render" data-markdown="<?=h($note['content'])?>"></span></button><small><?=h($note['space_name'])?></small></div></article><?php endforeach;?><?php if(!$overviewNotes):?><p class="empty">メモはありません。</p><?php endif;?></div>
</section>
</div>
<nav class="space-tabs" id="spaceTabs"><strong>スペース</strong><?php foreach($spaces as $sp):?><a draggable="false" data-space-id="<?=$sp['id']?>" class="<?=((int)$sid===(int)$sp['id']?'active':'')?>" href="?space=<?=$sp['id']?>&amp;<?=h($overviewQuery)?>"><?=h($sp['name'])?></a><?php endforeach;?><button type="button" onclick="openSpaceEditor()">＋</button></nav>
<div id="spaceContent"><?php if($sid&&$r):?>
<?php $noticePrefs=$db->notificationSettings((int)$me['id'],$sid); ?>
<details class="box settings-box notification-settings"><summary>設定</summary>
<p class="settings-help">通知の種類ごとに、メールとPWAで受け取るか設定できます。初期設定はすべてOFFです。設定は自分だけに適用されます。</p>
<form method="post" class="notification-form">
<input type="hidden" name="csrf" value="<?=h($_SESSION['csrf'])?>">
<input type="hidden" name="action" value="notification_settings">
<input type="hidden" name="space_id" value="<?=$sid?>">
<table class="notification-table"><thead><tr><th>通知項目</th><th>メール</th><th>PWA</th></tr></thead><tbody>
<tr><th>追加・変更の通知</th><td><input type="checkbox" name="notify_change_email" aria-label="追加・変更をメールで受け取る" <?=!empty($noticePrefs['change_email'])?'checked':''?>></td><td><input type="checkbox" name="notify_change_pwa" aria-label="追加・変更をPWAで受け取る" <?=!empty($noticePrefs['change_pwa'])?'checked':''?>></td></tr>
<tr><th>予定の開始通知</th><td><input type="checkbox" name="notify_schedule_start_email" aria-label="予定の開始をメールで受け取る" <?=!empty($noticePrefs['schedule_start_email'])?'checked':''?>></td><td><input type="checkbox" name="notify_schedule_start_pwa" aria-label="予定の開始をPWAで受け取る" <?=!empty($noticePrefs['schedule_start_pwa'])?'checked':''?>></td></tr>
<tr><th>予定前60分の通知</th><td><input type="checkbox" name="notify_schedule60_email" aria-label="予定60分前をメールで受け取る" <?=!empty($noticePrefs['schedule60_email'])?'checked':''?>></td><td><input type="checkbox" name="notify_schedule60_pwa" aria-label="予定60分前をPWAで受け取る" <?=!empty($noticePrefs['schedule60_pwa'])?'checked':''?>></td></tr>
<tr><th>課題の期限通知</th><td><input type="checkbox" name="notify_deadline_email" aria-label="課題期限をメールで受け取る" <?=!empty($noticePrefs['deadline_email'])?'checked':''?>></td><td><input type="checkbox" name="notify_deadline_pwa" aria-label="課題期限をPWAで受け取る" <?=!empty($noticePrefs['deadline_pwa'])?'checked':''?>></td></tr>
</tbody></table><div class="right"><button>保存</button></div></form>
<div class="settings-group"><h3>PWA通知</h3><p class="settings-help">アプリをインストールして通知を許可すると、課題・予定・共有の変更通知や期限通知を表示します。バックグラウンド同期の時刻はブラウザが決めます。</p><button type="button" id="enablePwaNotifications">PWA通知を有効にする</button><p id="pwaStatus" class="settings-help" role="status" aria-live="polite"></p></div>
<div class="settings-group"><h3>メール送信テスト</h3><p class="settings-help">ログイン中のGoogleアカウント宛てにテストメールを送信します。</p><form method="post"><input type="hidden" name="csrf" value="<?=h($_SESSION['csrf'])?>"><input type="hidden" name="action" value="test_mail"><button type="submit">テストメールを送信</button></form></div>

<?php if($r==='owner'):?>
<section class="settings-group"><h3>スペース名</h3><form method="post" class="row"><input type="hidden" name="csrf" value="<?=h($_SESSION['csrf'])?>"><input type="hidden" name="action" value="space_rename"><input type="hidden" name="space_id" value="<?=$sid?>"><input name="name" value="<?=h($spaces[array_search($sid,array_column($spaces,'id'))]['name']??'')?>" maxlength="80" required><button>改名</button></form></section>
<section class="settings-group"><h3>共有設定</h3><form method="post" class="row"><input type="hidden" name="csrf" value="<?=h($_SESSION['csrf'])?>"><input type="hidden" name="action" value="share"><input type="hidden" name="space_id" value="<?=$sid?>"><input type="email" name="email" placeholder="共有相手のGoogleメール" required><select name="role"><option value="viewer">閲覧者</option><option value="editor">編集者</option></select><button>共有</button></form><?php foreach($members as $m):?><div class="member"><span><?=h($m['username'])?> · <?=h($m['email'])?> (<?=h($m['role'])?>)</span><?php if($m['role']!=='owner'):?><form method="post"><input type="hidden" name="csrf" value="<?=h($_SESSION['csrf'])?>"><input type="hidden" name="action" value="unshare"><input type="hidden" name="space_id" value="<?=$sid?>"><input type="hidden" name="user_id" value="<?=$m['id']?>"><button class="link danger">解除</button></form><?php endif;?></div><?php endforeach;?></section>
<section class="settings-group delete-space"><h3>スペースの削除</h3><p>このスペースの予定・課題・共有メンバーもすべて削除されます。</p><form method="post" onsubmit="return confirm('このスペースと中の予定・課題をすべて削除します。よろしいですか？')"><input type="hidden" name="csrf" value="<?=h($_SESSION['csrf'])?>"><input type="hidden" name="action" value="space_delete"><input type="hidden" name="space_id" value="<?=$sid?>"><button class="danger-button">スペースを削除</button></form></section><?php endif;?>
<?php $calendarLink=$db->spaceCalendar($sid);$calendarToken=$db->calendarToken((int)$me['id']);$calendarOwnerToken=$calendarLink?$db->calendarToken((int)($calendarLink['owner_id']??0)):null; ?>
<section class="settings-group calendar-settings"><h3>Googleカレンダー連携</h3>
<p class="settings-help">このスペースの予定と、期限が設定された課題をGoogleカレンダーと双方向同期します。課題は期限日の終日予定として登録されます。期限のない課題とメモは同期しません。</p>
<?php if(!$calendarLink):?>
 <?php if($r==='owner'):?>
  <?php if(!$calendarToken):?><a class="google-login" href="?action=google_calendar_connect&amp;space=<?=$sid?>">Googleカレンダーを接続</a>
  <?php else:?><button type="button" class="calendar-sync-button" data-action="start" data-space-id="<?=$sid?>">連携を開始（予定と期限付き課題をGoogleへ登録）</button><span id="calendarSyncStatus" class="settings-help" role="status" aria-live="polite"></span><?php endif;?>
 <?php else:?><p class="settings-help">スペースオーナーがGoogleカレンダー連携を設定すると、ここに同期操作が表示されます。</p><?php endif;?>
<?php else:?>
 <p class="settings-help">連携済み · 最終同期：<?=h($calendarLink['last_sync']?:'未同期')?><?php if(!empty($calendarLink['last_error'])):?> · エラー：<?=h($calendarLink['last_error'])?><?php endif;?></p>
 <?php if(!$calendarOwnerToken):?><p class="settings-help">オーナーのGoogleアカウントを再接続する必要があります。</p><?php if($r==='owner'):?><a class="google-login" href="?action=google_calendar_connect&amp;space=<?=$sid?>">Googleカレンダーを再接続</a><?php endif;?>
 <?php elseif($r==='viewer'):?><p class="settings-help">同期操作はオーナーまたは編集者が行えます。</p>
 <?php else:?><button type="button" class="calendar-sync-button" data-action="sync" data-space-id="<?=$sid?>">今すぐ同期</button><span id="calendarSyncStatus" class="settings-help" role="status" aria-live="polite"></span><?php endif;?>
<?php endif;?>
</section>
</details>
<div class="cols"><div class="box"><div class="heading"><h3><span class="section-heading-icon schedule-icon" aria-hidden="true"></span>予定</h3><?php if($r!=='viewer'):?><button onclick="openEditor('schedule')">＋</button><?php endif;?></div>
<?php foreach($items as $idx=>$i):?><article class="paged-item space-list-item" data-page-item data-index="<?=$idx?>"><button type="button" class="item-title" onclick='editItem("schedule",<?=json_encode($i,JSON_HEX_APOS|JSON_HEX_QUOT|JSON_HEX_TAG|JSON_HEX_AMP)?>)'><?=h($i['title'])?></button><small><?=h(date('Y/m/d H:i',strtotime($i['event_at'])))?><?=!empty($i['end_at'])?' 〜 '.h(date('Y/m/d H:i',strtotime($i['end_at']))):''?> · <?=h($i['location']??'')?></small><div class="description-render" data-markdown="<?=h($i['description'])?>"></div></article><?php endforeach;?><?php if(!$items):?><p class="empty">予定はありません。</p><?php endif;?><?php if(count($items)>20):?><button type="button" class="load-more" data-load-more>さらに読み込む</button><?php endif;?></div>
<div class="box"><div class="heading"><h3><span class="section-heading-icon task-icon" aria-hidden="true"></span>課題</h3><?php if($r!=='viewer'):?><button onclick="openEditor('task')">＋</button><?php endif;?></div>
<?php foreach($tasks as $idx=>$i):?><article class="paged-item" data-page-item data-index="<?=$idx?>"><button type="button" class="item-title" onclick='editItem("task",<?=json_encode($i,JSON_HEX_APOS|JSON_HEX_QUOT|JSON_HEX_TAG|JSON_HEX_AMP)?>)'><?=h($i['title'])?></button><small><?=($i['deadline']??'')!==''?'期限 '.h(date('Y/m/d',strtotime($i['deadline']))):'期限なし'?> · <?=h($i['status']==='完了'?'提出前完了':$i['status'])?></small><div class="description-render" data-markdown="<?=h($i['description'])?>"></div></article><?php endforeach;?><?php if(!$tasks):?><p class="empty">課題はありません。</p><?php endif;?><?php if(count($tasks)>20):?><button type="button" class="load-more" data-load-more>さらに読み込む</button><?php endif;?></div></div>
<section class="box notes-section space-notes-section">
 <div class="heading"><h3><span class="section-heading-icon note-icon" aria-hidden="true"></span>メモ</h3><?php if($r!=='viewer'):?><button type="button" aria-label="メモを追加" title="メモを追加" onclick="openEditor('note')">＋</button><?php endif;?></div>
 <div class="notes-list"><?php foreach($notes as $note):?><article class="note-card space-list-item"><button type="button" class="note-open" onclick='editItem("note",<?=json_encode($note,JSON_HEX_APOS|JSON_HEX_QUOT|JSON_HEX_TAG|JSON_HEX_AMP)?>)'><span class="note-render" data-markdown="<?=h($note['content'])?>"></span></button></article><?php endforeach;?><?php if(!$notes):?><p class="empty">メモはありません。</p><?php endif;?></div>
</section>
<section class="box previous-tasks"><h3>以前のタスク</h3><div class="cols"><div><h4>予定</h4><?php foreach($pastItems as $i):?><article><button type="button" class="item-title" onclick='editItem("schedule",<?=json_encode($i,JSON_HEX_APOS|JSON_HEX_QUOT|JSON_HEX_TAG|JSON_HEX_AMP)?>)'><?=h($i['title'])?></button><small><?=h(date('Y/m/d H:i',strtotime($i['event_at'])))?><?=!empty($i['end_at'])?' 〜 '.h(date('Y/m/d H:i',strtotime($i['end_at']))):''?> · <?=h($i['location']??'')?></small><div class="description-render" data-markdown="<?=h($i['description'])?>"></div></article><?php endforeach;?><?php if(!$pastItems):?><p class="empty">以前の予定はありません。</p><?php endif;?></div><div><h4>課題</h4><?php foreach($pastTasks as $i):?><article><button type="button" class="item-title" onclick='editItem("task",<?=json_encode($i,JSON_HEX_APOS|JSON_HEX_QUOT|JSON_HEX_TAG|JSON_HEX_AMP)?>)'><?=h($i['title'])?></button><small><?=!empty($i['deadline'])?'期限 '.h(date('Y/m/d',strtotime($i['deadline']))):'期限なし'?> · <?=h($i['status']==='完了'?'提出前完了':$i['status'])?></small><div class="description-render" data-markdown="<?=h($i['description'])?>"></div></article><?php endforeach;?><?php if(!$pastTasks):?><p class="empty">以前の課題はありません。</p><?php endif;?></div></div></section>
<?php else:?><p class="empty">スペースがありません。</p><?php endif;?></div>
<?php endif;?></main>
<div id="spaceModal" class="overlay" hidden><form method="post" class="dialog stack"><div class="heading"><h2>スペースを追加</h2><button type="button" class="link" onclick="closeSpaceEditor()">閉じる</button></div><input type="hidden" name="csrf" value="<?=h($_SESSION['csrf'])?>"><input type="hidden" name="action" value="space_add"><label>スペース名<input name="name" required maxlength="80"></label><div class="right"><button type="button" class="secondary" onclick="closeSpaceEditor()">キャンセル</button><button>追加</button></div></form></div>
<div id="modal" class="overlay" data-can-edit="<?=$r!=='viewer'?'1':'0'?>" hidden><form method="post" class="dialog stack"><div class="heading"><h2 id="formTitle">追加</h2><button type="button" class="link" onclick="closeEditor()">閉じる</button></div><input type="hidden" name="csrf" value="<?=h($_SESSION['csrf'])?>"><input type="hidden" name="action" id="action"><input type="hidden" name="space_id" id="spaceId" data-current-space="<?=$sid?>" value="<?=$sid?>"><label id="noteSpaceLabel">スペース<select id="noteSpaceSelect"><?php foreach($spaces as $sp):if($sp['role']==='viewer')continue;?><option value="<?=(int)$sp['id']?>" <?=((int)$sp['id']===$sid?'selected':'')?>><?=h($sp['name'])?></option><?php endforeach;?></select></label><input type="hidden" name="id" id="id"><label id="titleLabel">タイトル<input name="title" id="title" maxlength="160"></label><label id="descriptionLabel">補足<textarea name="description" id="description" rows="4" placeholder="# 見出し&#10;**太字**・*斜体*・_下線_&#10;- 箇条書き&#10;1. 番号付きリスト&#10;https://example.com"></textarea><small class="markdown-help">メモと同じ記法に対応しています。</small></label><label id="contentLabel" hidden>メモ<textarea name="content" id="content" rows="12" maxlength="20000" placeholder="# 見出し"></textarea></label><div id="readContent" class="read-content" hidden></div><label id="dateLabel">開始日時<input type="datetime-local" name="event_at" id="date"></label><label id="endDateLabel">終了日時<input type="datetime-local" name="end_at" id="endDate"></label><label id="locationLabel">場所<input name="location" id="location"></label><label id="statusLabel" hidden>状態<select name="status" id="status"><option>未提出</option><option value="完了">提出前完了</option><option>提出済み</option></select></label><div class="dialog-actions"><button type="button" id="deleteButton" class="link danger" onclick="deleteCurrentItem()" hidden>削除</button><div class="right"><button type="button" id="cancelButton" class="secondary" onclick="closeEditor()">閉じる</button><button type="button" id="editButton" class="secondary" onclick="setEditorMode(true)" hidden>編集</button><button id="saveButton" hidden>保存</button></div></div></form></div><script src="app.js"></script><script src="pwa.js"></script></body></html>
