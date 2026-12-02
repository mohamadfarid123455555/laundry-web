<?php
declare(strict_types=1);
require __DIR__ . '/db.php';
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
function respond(array $data, int $status = 200): never { http_response_code($status); echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES); exit; }
function input_data(): array { $data=json_decode((string)file_get_contents('php://input'),true); if(!is_array($data)) respond(['error'=>'JSON tidak valid.'],400); return $data; }
function transaction_row(array $row): array {
 $out=['id'=>(string)$row['id'],'type'=>$row['type'],'date'=>$row['transaction_date'],'createdAt'=>date(DATE_ATOM,strtotime($row['created_at'].' UTC')),'amount'=>(float)$row['amount']];
 if($row['type']==='expense') return $out+['category'=>$row['category'],'notes'=>$row['notes']];
 $out+=['customer'=>$row['customer'],'quantity'=>(float)$row['quantity'],'unit'=>$row['unit'],'unitPrice'=>(float)$row['unit_price'],'status'=>$row['payment_status'],'method'=>$row['payment_method']];
 if($row['paid_at']) $out['paidAt']=date(DATE_ATOM,strtotime($row['paid_at'].' UTC')); return $out;
}
try {
 $pdo=laundry_db(); $method=$_SERVER['REQUEST_METHOD']??'GET';
 if($method==='GET') {
  $sql="SELECT i.id,'income' type,i.transaction_date,i.created_at,i.amount,i.quantity,i.unit,i.unit_price,i.payment_status,i.payment_method,i.paid_at,c.name customer,'' category,'' notes FROM income_transactions i JOIN customers c ON c.id=i.customer_id UNION ALL SELECT e.id,'expense',e.transaction_date,e.created_at,e.amount,0,'',0,'','',NULL,'',e.category,e.notes FROM expense_transactions e ORDER BY created_at DESC";
  respond(['transactions'=>array_map('transaction_row',$pdo->query($sql)->fetchAll()),'customers'=>$pdo->query('SELECT name FROM customers ORDER BY name')->fetchAll(PDO::FETCH_COLUMN)]);
 }
 if($method!=='POST'){header('Allow: GET, POST');respond(['error'=>'Metode tidak didukung.'],405);}
 $data=input_data(); $action=$data['action']??'';
 if($action==='save') {
  $item=$data['transaction']??null;
  if(!is_array($item)||empty($item['id'])||empty($item['date'])||!is_numeric($item['amount'])||(float)$item['amount']<0) respond(['error'=>'Data transaksi tidak valid.'],422);
  $pdo->beginTransaction();
  try {
   $created=gmdate('Y-m-d H:i:s',strtotime((string)($item['createdAt']??'now')));
   if(($item['type']??'')==='expense') {
    $stmt=$pdo->prepare('INSERT INTO expense_transactions (id,transaction_date,category,amount,notes,created_at) VALUES (?,?,?,?,?,?)');
    $stmt->execute([(string)$item['id'],$item['date'],(string)($item['category']??'Lainnya'),(float)$item['amount'],(string)($item['notes']??''),$created]);
   } else {
    $name=trim((string)($item['customer']??''));
    if($name===''||mb_strlen($name)>120||!in_array($item['status']??'', ['Lunas','Belum Bayar'],true)||!in_array($item['method']??'', ['Tunai','Transfer/QRIS'],true)||!in_array($item['unit']??'', ['kg','pakaian'],true)) throw new InvalidArgumentException('Data pemasukan/pelanggan tidak valid.');
    $normalized=mb_strtolower($name,'UTF-8'); $pdo->prepare('DELETE FROM deleted_customers WHERE normalized_name=?')->execute([$normalized]);
    $stmt=$pdo->prepare('INSERT INTO customers (name,normalized_name) VALUES (?,?) ON DUPLICATE KEY UPDATE name=VALUES(name),id=LAST_INSERT_ID(id)'); $stmt->execute([$name,$normalized]); $customerId=(int)$pdo->lastInsertId();
    $stmt=$pdo->prepare('INSERT INTO income_transactions (id,customer_id,transaction_date,quantity,unit,unit_price,amount,payment_status,payment_method,paid_at,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)');
    $stmt->execute([(string)$item['id'],$customerId,$item['date'],(float)($item['quantity']??0),$item['unit'],(float)($item['unitPrice']??0),(float)$item['amount'],$item['status'],$item['method'],!empty($item['paidAt'])?gmdate('Y-m-d H:i:s',strtotime($item['paidAt'])):null,$created]);
   }
   $pdo->commit();
  } catch(Throwable $error) { if($pdo->inTransaction())$pdo->rollBack(); throw $error; }
  respond(['ok'=>true]);
 }
 if($action==='settle') {
  if(!in_array($data['method']??'', ['Tunai','Transfer/QRIS'],true))respond(['error'=>'Metode pembayaran tidak valid.'],422);
  $stmt=$pdo->prepare("UPDATE income_transactions SET payment_status='Lunas',payment_method=?,paid_at=UTC_TIMESTAMP() WHERE id=? AND payment_status='Belum Bayar'"); $stmt->execute([$data['method'],(string)($data['id']??'')]);
  if(!$stmt->rowCount())respond(['error'=>'Piutang tidak ditemukan atau sudah lunas.'],409); respond(['ok'=>true]);
 }
 if($action==='delete') {
  $id=(string)($data['id']??''); $pdo->prepare('DELETE FROM income_transactions WHERE id=?')->execute([$id]); $pdo->prepare('DELETE FROM expense_transactions WHERE id=?')->execute([$id]); respond(['ok'=>true]);
 }
 if($action==='delete_customer') {
  $normalized=mb_strtolower(trim((string)($data['name']??'')),'UTF-8'); $pdo->beginTransaction();
  $pdo->prepare('DELETE FROM customers WHERE normalized_name=?')->execute([$normalized]);
  $pdo->prepare('INSERT INTO deleted_customers (normalized_name) VALUES (?) ON DUPLICATE KEY UPDATE deleted_at=CURRENT_TIMESTAMP')->execute([$normalized]); $pdo->commit(); respond(['ok'=>true]);
 }
 respond(['error'=>'Aksi tidak dikenal.'],400);
} catch(InvalidArgumentException $error){respond(['error'=>$error->getMessage()],422);} catch(Throwable $error){error_log('Laundry API: '.$error->getMessage());respond(['error'=>'Kesalahan server/database. Periksa konfigurasi dan log PHP.'],500);}
