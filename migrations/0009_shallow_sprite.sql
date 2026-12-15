CREATE TABLE `stamina_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`worker_id` text NOT NULL,
	`delta` integer NOT NULL,
	`reason` text NOT NULL,
	`note` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`worker_id`) REFERENCES `workers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `stamina_logs_worker_idx` ON `stamina_logs` (`worker_id`,`created_at`);--> statement-breakpoint
ALTER TABLE `assignments` ADD `admin_note` text;--> statement-breakpoint
ALTER TABLE `workers` ADD `stamina` integer DEFAULT 100 NOT NULL;--> statement-breakpoint
ALTER TABLE `workers` ADD `kyc_status` text DEFAULT 'none' NOT NULL;