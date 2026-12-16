-- 持ち主のいなかった見本の案件を、見本の企業の持ち物にする
-- （見本の企業の管理画面から、到着確認コード・応募した人・連絡・承認を続けて試せるようにする）
-- 移すのは、まだ終わっておらず、応募が 1 件も無いものだけ
-- （前の決まりのもとで送られた連絡と写真を、見本の企業に入った人へ見せないため）
UPDATE `missions` SET `company_id` = 'demo-company'
WHERE `company_id` IS NULL AND `id` LIKE 'demo-%'
  AND `ends_at` > unixepoch() * 1000
  AND NOT EXISTS (SELECT 1 FROM `assignments` WHERE `assignments`.`mission_id` = `missions`.`id`);
