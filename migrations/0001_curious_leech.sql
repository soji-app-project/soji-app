ALTER TABLE `missions` ADD `address` text DEFAULT '' NOT NULL;--> statement-breakpoint
-- すでに入っている見本の案件にも住所を入れる
UPDATE `missions` SET `address` = '東京都新宿区新宿 3-5-6 ルミエール新宿 本館 8 階' WHERE `id` LIKE 'demo-%' AND `site_name` = '本館 8F';--> statement-breakpoint
UPDATE `missions` SET `address` = '東京都渋谷区道玄坂 1-2-3 渋谷ワークスビル 3 階' WHERE `id` LIKE 'demo-%' AND `site_name` = 'オフィスビル 3〜5F';--> statement-breakpoint
UPDATE `missions` SET `address` = '東京都台東区花川戸 1-4-1 リバーサイド浅草 2 階' WHERE `id` LIKE 'demo-%' AND `site_name` = '民泊 3 部屋';--> statement-breakpoint
UPDATE `missions` SET `address` = '東京都港区高輪 3-26-27 グランドベイ品川 地下 1 階' WHERE `id` LIKE 'demo-%' AND `site_name` = '大浴場・サウナ';--> statement-breakpoint
UPDATE `missions` SET `address` = '東京都豊島区東池袋 1-5-6 池袋メディカルモール 4 階' WHERE `id` LIKE 'demo-%' AND `site_name` = 'クリニック共用部';--> statement-breakpoint
UPDATE `missions` SET `address` = '東京都新宿区新宿 3-5-6 ルミエール新宿 本館 22 階' WHERE `id` LIKE 'demo-%' AND `site_name` = 'スイートフロア';
