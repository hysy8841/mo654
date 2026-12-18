<?php
declare(strict_types=1);

function calendarKey(array $c): string { return hash('sha256',(string)$c['google_client_secret'],true); }
function calendarEncrypt(array $c,string $plain): string {
    $iv=random_bytes(12);$tag='';$cipher=openssl_encrypt($plain,'aes-256-gcm',calendarKey($c),OPENSSL_RAW_DATA,$iv,$tag);
    if($cipher===false)throw new RuntimeException('Googleトークンを暗号化できません。');
    return base64_encode($iv.$tag.$cipher);
}
function calendarDecrypt(array $c,string $encoded): string {
    $raw=base64_decode($encoded,true);if($raw===false||strlen($raw)<28)throw new RuntimeException('保存されたGoogleトークンを読み込めません。');
    $plain=openssl_decrypt(substr($raw,28),'aes-256-gcm',calendarKey($c),OPENSSL_RAW_DATA,substr($raw,0,12),substr($raw,12,16));
    if($plain===false)throw new RuntimeException('Googleトークンを復号できません。config.phpのOAuth設定を確認してください。');
    return $plain;
}
function calendarAccessToken(JsonStore $db,array $c,int $uid): string {
    $row=$db->calendarToken($uid);if(!$row||empty($row['refresh_token']))throw new RuntimeException('先にGoogleカレンダーを接続してください。');
    if(!empty($row['access_token'])&&(int)($row['expires_at']??0)>time()+90)return calendarDecrypt($c,$row['access_token']);
    $ch=curl_init('https://oauth2.googleapis.com/token');
    curl_setopt_array($ch,[CURLOPT_POST=>true,CURLOPT_POSTFIELDS=>http_build_query(['client_id'=>$c['google_client_id'],'client_secret'=>$c['google_client_secret'],'refresh_token'=>calendarDecrypt($c,$row['refresh_token']),'grant_type'=>'refresh_token']),CURLOPT_RETURNTRANSFER=>true,CURLOPT_TIMEOUT=>20,CURLOPT_SSL_VERIFYPEER=>true,CURLOPT_HTTPHEADER=>['Content-Type: application/x-www-form-urlencoded']]);
    $raw=curl_exec($ch);$status=(int)curl_getinfo($ch,CURLINFO_HTTP_CODE);curl_close($ch);$data=json_decode((string)$raw,true);
    if($status!==200||!is_array($data)||empty($data['access_token']))throw new RuntimeException('Googleの認証を更新できません。アカウントを再接続してください。');
    $row['access_token']=calendarEncrypt($c,$data['access_token']);$row['expires_at']=time()+(int)($data['expires_in']??3600);$db->saveCalendarToken($uid,$row);
    return (string)$data['access_token'];
}
function calendarApi(JsonStore $db,array $c,int $uid,string $method,string $path,?array $body=null): array {
    $token=calendarAccessToken($db,$c,$uid);$url='https://www.googleapis.com/calendar/v3/'.$path;
    $ch=curl_init($url);$headers=['Authorization: Bearer '.$token,'Accept: application/json'];
    $opts=[CURLOPT_CUSTOMREQUEST=>$method,CURLOPT_RETURNTRANSFER=>true,CURLOPT_TIMEOUT=>25,CURLOPT_SSL_VERIFYPEER=>true,CURLOPT_HTTPHEADER=>$headers];
    if($body!==null){$opts[CURLOPT_POSTFIELDS]=json_encode($body,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES);$opts[CURLOPT_HTTPHEADER][]='Content-Type: application/json';}
    curl_setopt_array($ch,$opts);$raw=curl_exec($ch);$status=(int)curl_getinfo($ch,CURLINFO_HTTP_CODE);curl_close($ch);
    $data=json_decode((string)$raw,true);if($status<200||$status>=300)throw new RuntimeException('Google Calendar APIエラー（'.$status.'）：'.(string)($data['error']['message']??'通信に失敗しました。'));
    return is_array($data)?$data:[];
}
function calendarFingerprint(array $s): string {
    return hash('sha256',json_encode([(string)$s['title'],(string)$s['description'],(string)$s['event_at'],(string)($s['end_at']??''),(string)($s['location']??'')],JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES));
}
function calendarTaskKey(int $taskId): int { return -abs($taskId); }
function calendarTaskFingerprint(array $task): string {
    return hash('sha256',json_encode([(string)$task['title'],(string)($task['description']??''),(string)($task['deadline']??'')],JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES));
}
function calendarTaskEventBody(array $task): array {
    $deadline=substr((string)($task['deadline']??''),0,10);
    if(!preg_match('/^\d{4}-\d{2}-\d{2}$/',$deadline))throw new RuntimeException('課題の期限を読み取れません。');
    $end=(new DateTimeImmutable($deadline,new DateTimeZone('Asia/Tokyo')))->modify('+1 day')->format('Y-m-d');
    return [
        'summary'=>(string)$task['title'],
        'description'=>(string)($task['description']??''),
        'start'=>['date'=>$deadline],
        'end'=>['date'=>$end],
        'extendedProperties'=>['private'=>['mo654_task'=>'1','task_id'=>(string)$task['id']]]
    ];
}
function calendarTaskDeadline(array $event): string {
    if(!empty($event['start']['date']))return (string)$event['start']['date'];
    if(!empty($event['start']['dateTime']))return date('Y-m-d',strtotime((string)$event['start']['dateTime']));
    throw new RuntimeException('Google側の課題期限を読み取れません。');
}
function calendarEventBody(array $s): array {
    $start=strtotime((string)$s['event_at']);$end=!empty($s['end_at'])?strtotime((string)$s['end_at']):$start+3600;
    if(!$start||!$end||$end<=$start)$end=$start+3600;
    $body=['summary'=>(string)$s['title'],'description'=>(string)($s['description']??''),'start'=>['dateTime'=>date('c',$start),'timeZone'=>'Asia/Tokyo'],'end'=>['dateTime'=>date('c',$end),'timeZone'=>'Asia/Tokyo']];
    if(!empty($s['location']))$body['location']=(string)$s['location'];return $body;
}
function calendarEventData(array $e): array {
    $start=$e['start']['dateTime']??(($e['start']['date']??'').'T00:00:00+09:00');
    $end=$e['end']['dateTime']??(($e['end']['date']??'').'T00:00:00+09:00');
    $st=strtotime((string)$start);$en=strtotime((string)$end);
    if(!$st)throw new RuntimeException('Google側の予定日時を読み取れません。');
    if(!$en||$en<=$st)$en=$st+3600;
    return ['title'=>mb_substr((string)($e['summary']??'(タイトルなし)'),0,160),'description'=>mb_substr((string)($e['description']??''),0,4000),'event_at'=>date('Y-m-d H:i:s',$st),'end_at'=>date('Y-m-d H:i:s',$en),'location'=>mb_substr((string)($e['location']??''),0,255)];
}
function calendarMapByEvent(array $maps,string $eventId): ?array { foreach($maps as $m)if((string)$m['google_event_id']===$eventId)return $m;return null; }
function calendarMapBySchedule(array $maps,int $scheduleId): ?array { foreach($maps as $m)if((int)$m['schedule_id']===$scheduleId)return $m;return null; }
function syncGoogleSpace(JsonStore $db,array $c,int $uid,int $spaceId): array {
    $cal=$db->spaceCalendar($spaceId);if(!$cal||empty($cal['calendar_id']))throw new RuntimeException('このスペースのGoogleカレンダーがありません。先に連携を開始してください。');
    $calendarId=rawurlencode((string)$cal['calendar_id']);$pulled=0;$pushed=0;

    // Remove stale mappings first, including tasks whose deadline was cleared.
    foreach($db->googleEventMaps($spaceId) as $map){
        $key=(int)$map['schedule_id'];$local=$key<0?$db->taskById(abs($key)):$db->scheduleById($key);
        if(!$local||($key<0&&empty($local['deadline']))){
            try{calendarApi($db,$c,$uid,'DELETE','calendars/'.$calendarId.'/events/'.rawurlencode((string)$map['google_event_id']));}catch(Throwable $e){}
            $db->deleteGoogleEventMap($spaceId,(string)$map['google_event_id']);
        }
    }

    // Initial sync: send all schedules and all tasks with a deadline to Google.
    if(empty($cal['sync_token'])) {
        foreach($db->allSchedules() as $schedule)if((int)$schedule['space_id']===$spaceId){
            $existing=calendarMapBySchedule($db->googleEventMaps($spaceId),(int)$schedule['id']);
            if($existing){
                if(calendarFingerprint($schedule)!==(string)$existing['local_fingerprint']){
                    $updated=calendarApi($db,$c,$uid,'PATCH','calendars/'.$calendarId.'/events/'.rawurlencode((string)$existing['google_event_id']),calendarEventBody($schedule));
                    $db->saveGoogleEventMap($spaceId,(int)$schedule['id'],(string)$existing['google_event_id'],(string)($updated['updated']??''),calendarFingerprint($schedule));$pushed++;
                }
                continue;
            }
            $created=calendarApi($db,$c,$uid,'POST','calendars/'.$calendarId.'/events',calendarEventBody($schedule));
            $db->saveGoogleEventMap($spaceId,(int)$schedule['id'],(string)$created['id'],(string)($created['updated']??''),calendarFingerprint($schedule));$pushed++;
        }
        foreach($db->allTasks() as $task)if((int)$task['space_id']===$spaceId&&!empty($task['deadline'])){
            $key=calendarTaskKey((int)$task['id']);$existing=calendarMapBySchedule($db->googleEventMaps($spaceId),$key);
            if($existing){
                if(calendarTaskFingerprint($task)!==(string)$existing['local_fingerprint']){
                    $updated=calendarApi($db,$c,$uid,'PATCH','calendars/'.$calendarId.'/events/'.rawurlencode((string)$existing['google_event_id']),calendarTaskEventBody($task));
                    $db->saveGoogleEventMap($spaceId,$key,(string)$existing['google_event_id'],(string)($updated['updated']??''),calendarTaskFingerprint($task));$pushed++;
                }
                continue;
            }
            $created=calendarApi($db,$c,$uid,'POST','calendars/'.$calendarId.'/events',calendarTaskEventBody($task));
            $db->saveGoogleEventMap($spaceId,$key,(string)$created['id'],(string)($created['updated']??''),calendarTaskFingerprint($task));$pushed++;
        }
        $query='calendars/'.$calendarId.'/events?maxResults=2500&showDeleted=true';$nextToken='';
        do{$page=calendarApi($db,$c,$uid,'GET',$query);if(!empty($page['nextPageToken']))$query='calendars/'.$calendarId.'/events?'.http_build_query(['maxResults'=>2500,'showDeleted'=>'true','pageToken'=>$page['nextPageToken']]);else{$nextToken=(string)($page['nextSyncToken']??'');$query='';}}while($query!=='');
        if($nextToken==='')throw new RuntimeException('Googleカレンダーの初回同期トークンを取得できませんでした。もう一度同期してください。');
        $cal['sync_token']=$nextToken;$cal['last_sync']=date('c');$cal['last_error']='';$db->saveSpaceCalendar($spaceId,$cal);
        return ['pulled'=>0,'pushed'=>$pushed,'initial'=>true];
    }

    $token=(string)$cal['sync_token'];$query='calendars/'.$calendarId.'/events?'.http_build_query(['syncToken'=>$token,'showDeleted'=>'true','maxResults'=>2500]);
    $events=[];$next='';do{$page=calendarApi($db,$c,$uid,'GET',$query);foreach(($page['items']??[]) as $e)$events[]=$e;if(!empty($page['nextPageToken'])){$query='calendars/'.$calendarId.'/events?'.http_build_query(['syncToken'=>$token,'showDeleted'=>'true','maxResults'=>2500,'pageToken'=>$page['nextPageToken']]);}else{$next=(string)($page['nextSyncToken']??$token);$query='';}}while($query!=='');

    foreach($events as $event){
        $eventId=(string)($event['id']??'');if($eventId==='')continue;
        $maps=$db->googleEventMaps($spaceId);$map=calendarMapByEvent($maps,$eventId);
        if(($event['status']??'')==='cancelled'){
            if($map){
                $key=(int)$map['schedule_id'];
                if($key<0)$db->prepare('DELETE FROM submissions WHERE id=?')->execute([abs($key)]);
                else $db->prepare('DELETE FROM schedules WHERE id=?')->execute([$key]);
                $db->deleteGoogleEventMap($spaceId,$eventId);$pulled++;
            }
            continue;
        }
        if(!$map){
            $data=calendarEventData($event);$newId=$db->addScheduleFromGoogle($spaceId,$data);
            $db->saveGoogleEventMap($spaceId,$newId,$eventId,(string)($event['updated']??''),calendarFingerprint(array_merge($data,['id'=>$newId])));$pulled++;continue;
        }

        $key=(int)$map['schedule_id'];
        if($key<0){
            $task=$db->taskById(abs($key));
            if(!$task){try{calendarApi($db,$c,$uid,'DELETE','calendars/'.$calendarId.'/events/'.rawurlencode($eventId));}catch(Throwable $e){}$db->deleteGoogleEventMap($spaceId,$eventId);continue;}
            $localChanged=calendarTaskFingerprint($task)!==(string)$map['local_fingerprint'];
            $remoteUpdated=strtotime((string)($event['updated']??''));$localUpdated=strtotime((string)($task['updated_at']??''));
            if($localChanged&&$localUpdated>$remoteUpdated){
                $updated=calendarApi($db,$c,$uid,'PATCH','calendars/'.$calendarId.'/events/'.rawurlencode($eventId),calendarTaskEventBody($task));
                $db->saveGoogleEventMap($spaceId,$key,$eventId,(string)($updated['updated']??''),calendarTaskFingerprint($task));$pushed++;
            }else{
                $deadline=calendarTaskDeadline($event);
                $db->updateTaskFromGoogle(abs($key),[
                    'title'=>mb_substr((string)($event['summary']??'(タイトルなし)'),0,160),
                    'description'=>mb_substr((string)($event['description']??''),0,4000),
                    'deadline'=>$deadline
                ]);
                $fresh=$db->taskById(abs($key));
                // Keep task entries as exactly one all-day event on the deadline date.
                $body=calendarTaskEventBody($fresh);
                $updated=$event;
                if(($event['start']['date']??'')!==$body['start']['date']||($event['end']['date']??'')!==$body['end']['date']){
                    $updated=calendarApi($db,$c,$uid,'PATCH','calendars/'.$calendarId.'/events/'.rawurlencode($eventId),$body);
                }
                $db->saveGoogleEventMap($spaceId,$key,$eventId,(string)($updated['updated']??$event['updated']??''),calendarTaskFingerprint($fresh??$task));$pulled++;
            }
            continue;
        }

        $local=$db->scheduleById($key);if(!$local){$db->deleteGoogleEventMap($spaceId,$eventId);continue;}
        $localChanged=calendarFingerprint($local)!==(string)$map['local_fingerprint'];$remoteUpdated=strtotime((string)($event['updated']??''));$localUpdated=strtotime((string)($local['updated_at']??''));
        if($localChanged&&$localUpdated>$remoteUpdated){
            $updated=calendarApi($db,$c,$uid,'PATCH','calendars/'.$calendarId.'/events/'.rawurlencode($eventId),calendarEventBody($local));
            $db->saveGoogleEventMap($spaceId,(int)$local['id'],$eventId,(string)($updated['updated']??''),calendarFingerprint($local));$pushed++;
        }else{
            $data=calendarEventData($event);$db->updateScheduleFromGoogle((int)$local['id'],$data);$fresh=$db->scheduleById((int)$local['id']);
            $db->saveGoogleEventMap($spaceId,(int)$local['id'],$eventId,(string)($event['updated']??''),calendarFingerprint($fresh??$data));$pulled++;
        }
    }

    // Remove mappings whose local item was deleted or whose task no longer has a deadline.
    foreach($db->googleEventMaps($spaceId) as $map){
        $key=(int)$map['schedule_id'];$exists=$key<0?$db->taskById(abs($key)):$db->scheduleById($key);
        $shouldRemove=!$exists||($key<0&&empty($exists['deadline']));
        if($shouldRemove){
            try{calendarApi($db,$c,$uid,'DELETE','calendars/'.$calendarId.'/events/'.rawurlencode((string)$map['google_event_id']));}catch(Throwable $e){}
            $db->deleteGoogleEventMap($spaceId,(string)$map['google_event_id']);
        }
    }

    $maps=$db->googleEventMaps($spaceId);
    foreach($db->allSchedules() as $local){
        if((int)$local['space_id']!==$spaceId)continue;
        $map=calendarMapBySchedule($maps,(int)$local['id']);
        if(!$map){
            $created=calendarApi($db,$c,$uid,'POST','calendars/'.$calendarId.'/events',calendarEventBody($local));
            $db->saveGoogleEventMap($spaceId,(int)$local['id'],(string)$created['id'],(string)($created['updated']??''),calendarFingerprint($local));$pushed++;
        }elseif(calendarFingerprint($local)!==(string)$map['local_fingerprint']){
            $updated=calendarApi($db,$c,$uid,'PATCH','calendars/'.$calendarId.'/events/'.rawurlencode((string)$map['google_event_id']),calendarEventBody($local));
            $db->saveGoogleEventMap($spaceId,(int)$local['id'],(string)$map['google_event_id'],(string)($updated['updated']??''),calendarFingerprint($local));$pushed++;
        }
    }
    $maps=$db->googleEventMaps($spaceId);
    foreach($db->allTasks() as $task){
        if((int)$task['space_id']!==$spaceId||empty($task['deadline']))continue;
        $key=calendarTaskKey((int)$task['id']);$map=calendarMapBySchedule($maps,$key);
        if(!$map){
            $created=calendarApi($db,$c,$uid,'POST','calendars/'.$calendarId.'/events',calendarTaskEventBody($task));
            $db->saveGoogleEventMap($spaceId,$key,(string)$created['id'],(string)($created['updated']??''),calendarTaskFingerprint($task));$pushed++;
        }elseif(calendarTaskFingerprint($task)!==(string)$map['local_fingerprint']){
            $updated=calendarApi($db,$c,$uid,'PATCH','calendars/'.$calendarId.'/events/'.rawurlencode((string)$map['google_event_id']),calendarTaskEventBody($task));
            $db->saveGoogleEventMap($spaceId,$key,(string)$map['google_event_id'],(string)($updated['updated']??''),calendarTaskFingerprint($task));$pushed++;
        }
    }
    $cal['sync_token']=$next?:$token;$cal['last_sync']=date('c');$cal['last_error']='';$db->saveSpaceCalendar($spaceId,$cal);
    return ['pulled'=>$pulled,'pushed'=>$pushed,'initial'=>false];
}
