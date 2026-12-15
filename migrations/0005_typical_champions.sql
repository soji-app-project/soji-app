CREATE TABLE `assignment_photos` (
	`id` text PRIMARY KEY NOT NULL,
	`assignment_id` text NOT NULL,
	`kind` text NOT NULL,
	`spot` integer,
	`content_type` text NOT NULL,
	`bytes` integer NOT NULL,
	`data` blob NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`assignment_id`) REFERENCES `assignments`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `assignment_photos_assignment_idx` ON `assignment_photos` (`assignment_id`);--> statement-breakpoint
ALTER TABLE `assignments` ADD `checked_json` text;--> statement-breakpoint
ALTER TABLE `assignments` ADD `dirt_level` integer;--> statement-breakpoint
ALTER TABLE `assignments` ADD `rating_speed` integer;--> statement-breakpoint
ALTER TABLE `assignments` ADD `rating_care` integer;--> statement-breakpoint
ALTER TABLE `assignments` ADD `rating_skill` integer;--> statement-breakpoint
ALTER TABLE `missions` ADD `checklist_json` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `missions` ADD `photo_spots_json` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `missions` ADD `floor_area_m2` integer;