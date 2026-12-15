CREATE TABLE `mission_favorites` (
	`worker_id` text NOT NULL,
	`mission_id` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`worker_id`, `mission_id`),
	FOREIGN KEY (`worker_id`) REFERENCES `workers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`mission_id`) REFERENCES `missions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `mission_favorites_mission_idx` ON `mission_favorites` (`mission_id`);--> statement-breakpoint
ALTER TABLE `assignments` ADD `transport_yen` integer;--> statement-breakpoint
ALTER TABLE `missions` ADD `transport_kind` text DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE `missions` ADD `transport_yen` integer DEFAULT 0 NOT NULL;