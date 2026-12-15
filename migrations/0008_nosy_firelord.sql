CREATE TABLE `company_favorite_workers` (
	`company_id` text NOT NULL,
	`worker_id` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`company_id`, `worker_id`),
	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`worker_id`) REFERENCES `workers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `mission_offers` (
	`mission_id` text NOT NULL,
	`worker_id` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`mission_id`, `worker_id`),
	FOREIGN KEY (`mission_id`) REFERENCES `missions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`worker_id`) REFERENCES `workers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `mission_offers_worker_idx` ON `mission_offers` (`worker_id`);