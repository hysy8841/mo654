<?php
// Restored deployment marker: ensure the task library is uploaded.
declare(strict_types=1);

/**
 * JSONファイルを使う小規模データストア。
 * リクエスト中は排他ロックを保持し、同時更新による上書きを防ぎます。
 */
final class JsonStore {
    private array $data;
    private $handle;
    private bool $transaction = false;
    private bool $dirty = false;
    private ?array $snapshot = null;
    private string $path;

    public function __construct(string $path) {
        $this->path = $path;
        $dir = dirname($path);
        if (!is_dir($dir) && !mkdir($dir, 0750, true) && !is_dir($dir)) {
            throw new RuntimeException('データ保存フォルダーを作成できません。');
        }
        $this->handle = fopen($path, 'c+');
        if (!$this->handle || !flock($this->handle, LOCK_EX)) {
            throw new RuntimeException('データファイルを開けません。');
        }
        rewind($this->handle);
        $raw = stream_get_contents($this->handle);
        $this->data = $raw ? json_decode($raw, true, 512, JSON_THROW_ON_ERROR) : [];
        foreach (['users','spaces','space_members','space_orders','schedules','submissions','notes','notification_preferences','deadline_notices','pwa_deadline_notices','pwa_notifications','pwa_notification_deliveries','google_tokens','space_calendars','google_event_maps','seq'] as $key) {
            if (!isset($this->data[$key]) || !is_array($this->data[$key])) $this->data[$key] = [];
        }
        register_shutdown_function(function () { $this->flush(); $this->close(); });
    }
    public function __destruct() { $this->flush(); $this->close(); }
    private function close(): void { if (is_resource($this->handle)) { flock($this->handle, LOCK_UN); fclose($this->handle); } }
    private function flush(): void {
        if (!$this->dirty || !is_resource($this->handle)) return;
        $json = json_encode($this->data, JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_PRETTY_PRINT|JSON_THROW_ON_ERROR);
        rewind($this->handle); ftruncate($this->handle, 0); fwrite($this->handle, $json); fflush($this->handle); $this->dirty = false;
    }
    private function save(): void { $this->dirty = true; if (!$this->transaction) $this->flush(); }
    private function next(string $table): int { $this->data['seq'][$table] = ($this->data['seq'][$table] ?? 0) + 1; return $this->data['seq'][$table]; }
    public function prepare(string $sql): JsonStatement { return new JsonStatement($this, $sql); }
    public function beginTransaction(): bool { $this->snapshot = $this->data; $this->transaction = true; return true; }
    public function commit(): bool { $this->transaction = false; $this->snapshot = null; $this->flush(); return true; }
    public function rollBack(): bool { if ($this->snapshot !== null) $this->data = $this->snapshot; $this->snapshot = null; $this->transaction = false; $this->dirty = false; return true; }
    public function inTransaction(): bool { return $this->transaction; }
    public function lastInsertId(): string { return (string)($this->lastId ?? 0); }
    private int $lastId = 0;

    public function notificationSettings(int $userId, int $spaceId): array {
        $keys = ['change_email','change_pwa','schedule_start_email','schedule_start_pwa','schedule60_email','schedule60_pwa','deadline_email','deadline_pwa'];
        $settings = array_fill_keys($keys, false);
        foreach ($this->data['notification_preferences'] as $row) {
            if ((int)$row['user_id'] === $userId && (int)$row['space_id'] === $spaceId) {
                foreach ($keys as $key) $settings[$key] = (bool)($row[$key] ?? false);
                break;
            }
        }
        return $settings;
    }
    public function setNotificationSettings(int $userId, int $spaceId, array $settings): void {
        $keys = ['change_email','change_pwa','schedule_start_email','schedule_start_pwa','schedule60_email','schedule60_pwa','deadline_email','deadline_pwa'];
        $row = ['user_id'=>$userId,'space_id'=>$spaceId];
        foreach ($keys as $key) $row[$key] = !empty($settings[$key]);
        foreach ($this->data['notification_preferences'] as &$existing) {
            if ((int)$existing['user_id'] === $userId && (int)$existing['space_id'] === $spaceId) {
                $existing = $row; unset($existing); $this->save(); return;
            }
        }
        unset($existing);
        $this->data['notification_preferences'][] = $row;
        $this->save();
    }
    public function notificationRecipients(int $spaceId, string $category, int $excludeUserId = 0): array {
        $out = [];
        foreach ($this->data['space_members'] as $member) {
            $uid = (int)$member['user_id'];
            if ((int)$member['space_id'] !== $spaceId || $uid === $excludeUserId) continue;
            $prefs = $this->notificationSettings($uid, $spaceId);
            $emailEnabled = !empty($prefs[$category . '_email']);
            $pwaEnabled = !empty($prefs[$category . '_pwa']);
            if (!$emailEnabled && !$pwaEnabled) continue;
            foreach ($this->data['users'] as $user) {
                if ((int)$user['id'] === $uid) {
                    $out[] = ['user_id'=>$uid,'email'=>(string)($user['email'] ?? ''),'username'=>$user['username'] ?? '', 'email_enabled'=>$emailEnabled, 'pwa_enabled'=>$pwaEnabled];
                    break;
                }
            }
        }
        return $out;
    }
    public function spaceOrder(int $userId): array {
        foreach ($this->data['space_orders'] as $row) if ((int)($row['user_id'] ?? 0) === $userId) return array_map('intval', (array)($row['order'] ?? []));
        return [];
    }
    public function saveSpaceOrder(int $userId, array $order): void {
        foreach ($this->data['space_orders'] as &$row) {
            if ((int)($row['user_id'] ?? 0) === $userId) { $row['order'] = array_values(array_map('intval', $order)); unset($row); $this->save(); return; }
        }
        unset($row);
        $this->data['space_orders'][] = ['user_id'=>$userId,'order'=>array_values(array_map('intval', $order))];
        $this->save();
    }
    public function allSchedules(): array { return $this->data['schedules']; }
    public function allTasks(): array { return $this->data['submissions']; }
    public function allNotes(int $spaceId): array {
        $rows = array_values(array_filter($this->data['notes'], fn($row) => (int)($row['space_id'] ?? 0) === $spaceId));
        usort($rows, fn($a,$b) => strcmp((string)($b['updated_at'] ?? ''), (string)($a['updated_at'] ?? '')));
        return $rows;
    }
    public function saveNote(int $spaceId, int $userId, int $id, string $content): void {
        if ($id > 0) {
            foreach ($this->data['notes'] as &$note) {
                if ((int)$note['id'] === $id) {
                    $note['content'] = $content;
                    $note['updated_at'] = date('c');
                    unset($note);
                    $this->save();
                    return;
                }
            }
            unset($note);
            throw new RuntimeException('メモが見つかりません。');
        }
        $newId = $this->next('notes');
        $this->data['notes'][] = ['id'=>$newId,'space_id'=>$spaceId,'content'=>$content,'user_id'=>$userId,'updated_at'=>date('c')];
        $this->save();
    }
    public function deleteNote(int $id): void {
        $before = count($this->data['notes']);
        $this->data['notes'] = array_values(array_filter($this->data['notes'], fn($note) => (int)$note['id'] !== $id));
        if ($before !== count($this->data['notes'])) $this->save();
    }
    public function notificationSent(string $key): bool {
        return !empty($this->data['deadline_notices'][$key]);
    }
    public function markNotificationSent(string $key): void {
        $this->data['deadline_notices'][$key] = date('c');
        $this->save();
    }
    public function userIsSpaceMember(int $userId, int $spaceId): bool {
        foreach ($this->data['space_members'] as $member) {
            if ((int)$member['user_id'] === $userId && (int)$member['space_id'] === $spaceId) return true;
        }
        return false;
    }
    public function addPwaNotification(int $userId, string $title, string $body): void {
        $id = $this->next('pwa_notifications');
        $this->data['pwa_notifications'][] = ['id'=>$id, 'user_id'=>$userId, 'title'=>$title, 'body'=>$body, 'created_at'=>date('c')];
        $this->save();
    }
    public function pendingPwaNotifications(int $userId, string $deviceId): array {
        $out = [];
        foreach ($this->data['pwa_notifications'] as $notice) {
            if ((int)$notice['user_id'] !== $userId) continue;
            $key = (int)$notice['id'] . ':' . $deviceId;
            if (!empty($this->data['pwa_notification_deliveries'][$key])) continue;
            $out[] = ['id'=>(int)$notice['id'], 'title'=>(string)$notice['title'], 'body'=>(string)$notice['body'], 'tag'=>'task-event-' . (int)$notice['id']];
        }
        return $out;
    }
    public function markPwaNotificationDelivered(int $noticeId, string $deviceId): void {
        $this->data['pwa_notification_deliveries'][$noticeId . ':' . $deviceId] = date('c');
        $this->save();
    }
    public function pwaDeadlineNoticeSent(string $key): bool {
        return !empty($this->data['pwa_deadline_notices'][$key]);
    }
    public function markPwaDeadlineNoticeSent(string $key): void {
        $this->data['pwa_deadline_notices'][$key] = date('c');
        $this->save();
    }
    public function getSpace(int $spaceId): ?array {
        foreach ($this->data['spaces'] as $row) if ((int)$row['id']===$spaceId) return $row;
        return null;
    }
    public function calendarToken(int $userId): ?array {
        foreach ($this->data['google_tokens'] as $row) if ((int)$row['user_id'] === $userId) return $row;
        return null;
    }
    public function saveCalendarToken(int $userId, array $token): void {
        $token['user_id']=$userId;
        foreach ($this->data['google_tokens'] as &$row) if ((int)$row['user_id']===$userId) { $row=$token; unset($row); $this->save(); return; }
        unset($row); $this->data['google_tokens'][]=$token; $this->save();
    }
    public function spaceCalendar(int $spaceId): ?array {
        foreach ($this->data['space_calendars'] as $row) if ((int)$row['space_id']===$spaceId) return $row;
        return null;
    }
    public function saveSpaceCalendar(int $spaceId, array $calendar): void {
        $calendar['space_id']=$spaceId;
        foreach ($this->data['space_calendars'] as &$row) if ((int)$row['space_id']===$spaceId) { $row=array_merge($row,$calendar); unset($row); $this->save(); return; }
        unset($row); $this->data['space_calendars'][]=$calendar; $this->save();
    }
    public function googleEventMaps(int $spaceId): array {
        return array_values(array_filter($this->data['google_event_maps'],fn($r)=>(int)$r['space_id']===$spaceId));
    }
    public function saveGoogleEventMap(int $spaceId, int $scheduleId, string $eventId, string $googleUpdated, string $fingerprint): void {
        foreach ($this->data['google_event_maps'] as &$row) if ((int)$row['space_id']===$spaceId && ((int)$row['schedule_id']===$scheduleId || (string)$row['google_event_id']===$eventId)) {
            $row=['space_id'=>$spaceId,'schedule_id'=>$scheduleId,'google_event_id'=>$eventId,'google_updated'=>$googleUpdated,'local_fingerprint'=>$fingerprint]; unset($row); $this->save(); return;
        }
        unset($row); $this->data['google_event_maps'][]=['space_id'=>$spaceId,'schedule_id'=>$scheduleId,'google_event_id'=>$eventId,'google_updated'=>$googleUpdated,'local_fingerprint'=>$fingerprint]; $this->save();
    }
    public function deleteGoogleEventMap(int $spaceId, string $eventId): void {
        $this->data['google_event_maps']=array_values(array_filter($this->data['google_event_maps'],fn($r)=>!((int)$r['space_id']===$spaceId && (string)$r['google_event_id']===$eventId))); $this->save();
    }
    public function deleteGoogleMapsForSpace(int $spaceId): void {
        $this->data['google_event_maps']=array_values(array_filter($this->data['google_event_maps'],fn($r)=>(int)$r['space_id']!==$spaceId));
        $this->data['space_calendars']=array_values(array_filter($this->data['space_calendars'],fn($r)=>(int)$r['space_id']!==$spaceId)); $this->save();
    }
    public function scheduleById(int $id): ?array {
        foreach ($this->data['schedules'] as $row) if ((int)$row['id']===$id) return $row;
        return null;
    }
    public function taskById(int $id): ?array {
        foreach ($this->data['submissions'] as $row) if ((int)$row['id']===$id) return $row;
        return null;
    }
    public function updateTaskFromGoogle(int $id, array $task): void {
        foreach ($this->data['submissions'] as &$row) if ((int)$row['id']===$id) {
            $row['title']=$task['title'];
            $row['description']=$task['description'];
            $row['deadline']=$task['deadline'];
            $row['updated_at']=date('c');
            unset($row); $this->save(); return;
        }
        unset($row);
    }
    public function addScheduleFromGoogle(int $spaceId, array $event): int {
        $id=$this->next('schedules');
        $this->data['schedules'][]=['id'=>$id,'space_id'=>$spaceId,'title'=>$event['title'],'description'=>$event['description'],'event_at'=>$event['event_at'],'end_at'=>$event['end_at'],'location'=>$event['location'],'user_id'=>0,'updated_at'=>date('c')];
        $this->save(); return $id;
    }
    public function updateScheduleFromGoogle(int $id, array $event): void {
        foreach ($this->data['schedules'] as &$row) if ((int)$row['id']===$id) {
            $row['title']=$event['title'];$row['description']=$event['description'];$row['event_at']=$event['event_at'];$row['end_at']=$event['end_at'];$row['location']=$event['location'];$row['updated_at']=date('c');unset($row);$this->save();return;
        } unset($row);
    }
    public function run(string $sql, array $p): array {
        $s = strtolower(trim(preg_replace('/\\s+/', ' ', $sql)));
        $rows = []; $affected = 0;
        if (str_starts_with($s, 'select * from users where google_id')) {
            foreach ($this->data['users'] as $r) if ($r['google_id'] === $p[0]) $rows[]=$r;
        } elseif (str_starts_with($s, 'select id,email,username,icon from users where id')) {
            foreach ($this->data['users'] as $r) if ((int)$r['id']===(int)$p[0]) $rows[]=$r;
        } elseif (str_starts_with($s, 'select role from space_members where space_id')) {
            foreach ($this->data['space_members'] as $r) if ((int)$r['space_id']===(int)$p[0] && (int)$r['user_id']===(int)$p[1]) $rows[]=['role'=>$r['role']];
        } elseif (str_starts_with($s, 'select s.id,s.name,sm.role from spaces')) {
            foreach ($this->data['space_members'] as $m) if ((int)$m['user_id']===(int)$p[0]) foreach ($this->data['spaces'] as $sp) if ((int)$sp['id']===(int)$m['space_id']) $rows[]=['id'=>$sp['id'],'name'=>$sp['name'],'role'=>$m['role']];
            usort($rows,fn($a,$b)=>$a['id']<=>$b['id']);
        } elseif (str_starts_with($s, 'select * from schedules where space_id')) {
            foreach ($this->data['schedules'] as $r) if ((int)$r['space_id']===(int)$p[0]) $rows[]=$r;
            usort($rows,fn($a,$b)=>strcmp($a['event_at'],$b['event_at']));
        } elseif (str_starts_with($s, 'select * from submissions where space_id')) {
            foreach ($this->data['submissions'] as $r) if ((int)$r['space_id']===(int)$p[0]) $rows[]=$r;
            usort($rows,fn($a,$b)=>strcmp($a['deadline'],$b['deadline']));
        } elseif (str_starts_with($s, 'select u.id,u.email,u.username,sm.role from space_members')) {
            foreach ($this->data['space_members'] as $m) if ((int)$m['space_id']===(int)$p[0]) foreach ($this->data['users'] as $u) if ((int)$u['id']===(int)$m['user_id']) $rows[]=['id'=>$u['id'],'email'=>$u['email'],'username'=>$u['username'],'role'=>$m['role']];
            usort($rows,fn($a,$b)=>strcmp($a['role'].$a['username'],$b['role'].$b['username']));
        } elseif (str_starts_with($s, 'select id from users where email')) {
            foreach ($this->data['users'] as $u) if (strtolower($u['email'])===strtolower($p[0])) $rows[]=['id'=>$u['id']];
        } elseif (str_starts_with($s, 'select space_id from schedules where id')) {
            foreach ($this->data['schedules'] as $r) if ((int)$r['id']===(int)$p[0]) $rows[]=['space_id'=>$r['space_id']];
        } elseif (str_starts_with($s, 'select space_id from submissions where id')) {
            foreach ($this->data['submissions'] as $r) if ((int)$r['id']===(int)$p[0]) $rows[]=['space_id'=>$r['space_id']];
        } elseif (str_starts_with($s, 'insert into users(')) {
            foreach ($this->data['users'] as $u) if ($u['google_id']===$p[0] || strtolower($u['email'])===strtolower($p[1])) throw new RuntimeException('このGoogleアカウントは既に登録されています。');
            $id=$this->next('users');$this->lastId=$id;$this->data['users'][]=['id'=>$id,'google_id'=>$p[0],'email'=>$p[1],'username'=>$p[2],'icon'=>$p[3]??''];$affected=1;$this->save();
        } elseif (str_starts_with($s, 'update users set username=')) {
            foreach ($this->data['users'] as &$u) if ((int)$u['id']===(int)$p[1]) {$u['username']=$p[0];$affected=1;}unset($u);$this->save();
        } elseif (str_starts_with($s, 'update users set email=')) {
            foreach ($this->data['users'] as &$u) if ((int)$u['id']===(int)$p[3]) {$u['email']=$p[0];$u['username']=$p[1];$u['icon']=$p[2];$affected=1;}unset($u);$this->save();
        } elseif (str_starts_with($s, 'insert into spaces(')) {
            $id=$this->next('spaces');$this->lastId=$id;$this->data['spaces'][]=['id'=>$id,'name'=>$p[0],'owner_id'=>(int)$p[1]];$affected=1;$this->save();
        } elseif (str_starts_with($s, 'update spaces set name=')) {
            foreach($this->data['spaces'] as &$sp) if((int)$sp['id']===(int)$p[1]){$sp['name']=$p[0];$affected=1;}unset($sp);$this->save();
        } elseif (str_starts_with($s, 'delete from spaces where id')) {
            $space=(int)$p[0];$before=count($this->data['spaces']);$this->data['spaces']=array_values(array_filter($this->data['spaces'],fn($sp)=>(int)$sp['id']!==$space));$affected=$before-count($this->data['spaces']);
            foreach(['space_members','schedules','submissions','notes','space_calendars','google_event_maps'] as $table)$this->data[$table]=array_values(array_filter($this->data[$table],fn($row)=>(int)$row['space_id']!==$space));$this->save();
        } elseif (str_starts_with($s, 'insert into space_members(')) {
            $space=(int)$p[0];$user=(int)$p[1];$role=$p[2]??'owner';$found=false;
            foreach($this->data['space_members'] as &$m) if((int)$m['space_id']===$space&&(int)$m['user_id']===$user){$m['role']=$role;$found=true;$affected=1;}unset($m);
            if(!$found){$this->data['space_members'][]=['space_id'=>$space,'user_id'=>$user,'role'=>$role];$affected=1;}$this->save();
        } elseif (str_starts_with($s, 'delete from space_members where')) {
            $before=count($this->data['space_members']);$this->data['space_members']=array_values(array_filter($this->data['space_members'],fn($m)=>!((int)$m['space_id']===(int)$p[0]&&(int)$m['user_id']===(int)$p[1]&&$m['role']!=='owner')));$affected=$before-count($this->data['space_members']);$this->save();
        } elseif (str_starts_with($s, 'insert into schedules(')) {
            $id=$this->next('schedules');$this->lastId=$id;$this->data['schedules'][]=['id'=>$id,'space_id'=>(int)$p[0],'title'=>$p[1],'description'=>$p[2],'event_at'=>$p[3],'end_at'=>$p[4]??null,'location'=>$p[5]??'','user_id'=>(int)($p[6]??0),'updated_at'=>date('c')];$affected=1;$this->save();
        } elseif (str_starts_with($s, 'update schedules set')) {
            foreach($this->data['schedules'] as &$r) if((int)$r['id']===(int)$p[6]){$r['space_id']=(int)$p[0];$r['title']=$p[1];$r['description']=$p[2];$r['event_at']=$p[3];$r['end_at']=$p[4]??null;$r['location']=$p[5]??'';$r['updated_at']=date('c');$affected=1;}unset($r);$this->save();
        } elseif (str_starts_with($s, 'insert into submissions(')) {
            $id=$this->next('submissions');$this->lastId=$id;$this->data['submissions'][]=['id'=>$id,'space_id'=>(int)$p[0],'title'=>$p[1],'description'=>$p[2],'deadline'=>$p[3],'status'=>$p[4],'user_id'=>(int)$p[5],'updated_at'=>date('c')];$affected=1;$this->save();
        } elseif (str_starts_with($s, 'update submissions set status=')) {
            foreach($this->data['submissions'] as &$r) if((int)$r['id']===(int)$p[1]){$r['status']=$p[0];$r['updated_at']=date('c');$affected=1;}unset($r);$this->save();
        } elseif (str_starts_with($s, 'update submissions set')) {
            foreach($this->data['submissions'] as &$r) if((int)$r['id']===(int)$p[5]){$r['space_id']=(int)$p[0];$r['title']=$p[1];$r['description']=$p[2];$r['deadline']=$p[3];$r['status']=$p[4];$r['updated_at']=date('c');$affected=1;}unset($r);$this->save();
        } elseif (str_starts_with($s, 'delete from schedules where id')) {
            $before=count($this->data['schedules']);$this->data['schedules']=array_values(array_filter($this->data['schedules'],fn($r)=>(int)$r['id']!==(int)$p[0]));$affected=$before-count($this->data['schedules']);$this->save();
        } elseif (str_starts_with($s, 'delete from submissions where id')) {
            $before=count($this->data['submissions']);$this->data['submissions']=array_values(array_filter($this->data['submissions'],fn($r)=>(int)$r['id']!==(int)$p[0]));$affected=$before-count($this->data['submissions']);$this->save();
        } else { throw new RuntimeException('未対応のデータ操作です: '.$s); }
        return [$rows,$affected];
    }
}
final class JsonStatement {
    private array $rows=[]; private int $affected=0; private int $pos=0;
    public function __construct(private JsonStore $db, private string $sql) {}
    public function execute(?array $params=null): bool { [$this->rows,$this->affected]=$this->db->run($this->sql,$params??[]);$this->pos=0;return true; }
    public function fetch(): array|false { return $this->rows[$this->pos++]??false; }
    public function fetchAll(): array { return $this->rows; }
    public function fetchColumn(int $column=0): mixed { $r=$this->fetch();return $r===false?false:(array_values($r)[$column]??false); }
    public function rowCount(): int { return $this->affected; }
}
function db(array $config): JsonStore { return new JsonStore(__DIR__.'/data/store.json'); }
function me(JsonStore $db): ?array {
    if (empty($_SESSION['uid'])) return null;
    $q=$db->prepare('SELECT id,email,username,icon FROM users WHERE id=?');$q->execute([$_SESSION['uid']]);$u=$q->fetch();
    if(!$u)unset($_SESSION['uid']);return $u?:null;
}
