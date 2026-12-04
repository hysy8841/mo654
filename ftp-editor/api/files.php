<?php
require __DIR__.'/bootstrap.php';
require_login(); require_csrf();
$b=input_json(); $action=(string)($b['action']??''); $path=safe_path((string)($b['path']??''));
$conn=ftp_conn(); $target=full_path($path);
function finish_ftp($conn,array $data): never { if(is_resource($conn)||$conn instanceof \FTP\Connection) @ftp_close($conn); respond($data); }
function is_dir_ftp($conn,string $path): bool { $cwd=@ftp_pwd($conn); $ok=@ftp_chdir($conn,$path); if($ok && $cwd!==false) @ftp_chdir($conn,$cwd); return (bool)$ok; }
function file_mtime($conn,string $path): int { $v=@ftp_mdtm($conn,$path); return $v>0?$v:0; }
if($action==='list'){
    $entries=@ftp_nlist($conn,$target); if($entries===false)respond(['ok'=>false,'error'=>'フォルダを読み込めません。'],500);
    $items=[]; foreach($entries as $entry){$name=basename(str_replace('\\','/',$entry));if($name===''||$name==='.'||$name==='..')continue;$p=$path===''?$name:$path.'/'.$name;$dir=is_dir_ftp($conn,$entry);$items[]=['name'=>$name,'path'=>$p,'type'=>$dir?'dir':'file','size'=>$dir?null:(@ftp_size($conn,$entry)?:null),'mtime'=>file_mtime($conn,$entry)];}
    finish_ftp($conn,['ok'=>true,'items'=>$items]);
}
if($action==='read'){
    $limit=(int)($config['max_file_bytes']??1048576);$size=@ftp_size($conn,$target);if($size<0||$size>$limit)respond(['ok'=>false,'error'=>'ファイルが存在しないか、サイズ上限を超えています。'],400);
    $stream=fopen('php://temp','r+');if(!@ftp_fget($conn,$stream,$target,FTP_BINARY)){fclose($stream);respond(['ok'=>false,'error'=>'ファイルを読み込めません。'],500);}rewind($stream);$content=stream_get_contents($stream);fclose($stream);if(function_exists('mb_check_encoding')&&!mb_check_encoding($content,'UTF-8'))respond(['ok'=>false,'error'=>'UTF-8以外のファイルは現在編集できません。'],415);
    finish_ftp($conn,['ok'=>true,'content'=>$content,'mtime'=>file_mtime($conn,$target)]);
}
if($action==='save'){
    $content=(string)($b['content']??'');$limit=(int)($config['max_file_bytes']??1048576);if(strlen($content)>$limit)respond(['ok'=>false,'error'=>'ファイルサイズ上限を超えています。'],413);
    $expected=(int)($b['expected_mtime']??0);$actual=file_mtime($conn,$target);if($expected>0&&$actual>0&&$expected!==$actual)respond(['ok'=>false,'error'=>'サーバー上のファイルが更新されています。再読み込みして内容を確認してください。'],409);
    $stream=fopen('php://temp','r+');fwrite($stream,$content);rewind($stream);$ok=@ftp_fput($conn,$target,$stream,FTP_BINARY);fclose($stream);if(!$ok)respond(['ok'=>false,'error'=>'保存できませんでした。'],500);finish_ftp($conn,['ok'=>true]);
}
if($action==='create'){
    $type=(string)($b['type']??'file');if($path===''||str_contains(basename($path),'.')&&$type==='dir'){} 
    if($type==='dir')$ok=@ftp_mkdir($conn,$target);else{$stream=fopen('php://temp','r+');$ok=@ftp_fput($conn,$target,$stream,FTP_BINARY);fclose($stream);}if(!$ok)respond(['ok'=>false,'error'=>'作成できません。名前や権限を確認してください。'],500);finish_ftp($conn,['ok'=>true]);
}
if($action==='rename'){
    $new=safe_path((string)($b['new_path']??''));if($new===''||!@ftp_rename($conn,$target,full_path($new)))respond(['ok'=>false,'error'=>'名前を変更できません。'],500);finish_ftp($conn,['ok'=>true]);
}
if($action==='delete'){
    if($path==='')respond(['ok'=>false,'error'=>'ルートフォルダは削除できません。'],400);$ok=is_dir_ftp($conn,$target)?@ftp_rmdir($conn,$target):@ftp_delete($conn,$target);if(!$ok)respond(['ok'=>false,'error'=>'削除できません。フォルダが空か、権限があるか確認してください。'],500);finish_ftp($conn,['ok'=>true]);
}
respond(['ok'=>false,'error'=>'不明な操作です。'],400);
