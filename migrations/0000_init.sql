CREATE TABLE `assignments` (
	`id` text PRIMARY KEY NOT NULL,
	`mission_id` text NOT NULL,
	`worker_id` text NOT NULL,
	`status` text NOT NULL,
	`applied_at` integer NOT NULL,
	`checked_in_at` integer,
	`checked_out_at` integer,
	`approved_at` integer,
	`outcome` text,
	`pay_yen` integer,
	`cancelled_at` integer,
	`cancel_kind` text,
	FOREIGN KEY (`mission_id`) REFERENCES `missions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`worker_id`) REFERENCES `workers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `assignments_worker_mission_uq` ON `assignments` (`worker_id`,`mission_id`);--> statement-breakpoint
CREATE INDEX `assignments_mission_idx` ON `assignments` (`mission_id`);--> statement-breakpoint
CREATE TABLE `missions` (
	`id` text PRIMARY KEY NOT NULL,
	`company_name` text NOT NULL,
	`site_name` text NOT NULL,
	`title` text NOT NULL,
	`description` text NOT NULL,
	`area` text NOT NULL,
	`nearest_station` text NOT NULL,
	`walk_minutes` integer NOT NULL,
	`lat` real NOT NULL,
	`lng` real NOT NULL,
	`reward_yen` integer NOT NULL,
	`required_rank` text NOT NULL,
	`starts_at` integer NOT NULL,
	`ends_at` integer NOT NULL,
	`capacity` integer NOT NULL,
	`checkin_code` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `missions_ends_at_idx` ON `missions` (`ends_at`);--> statement-breakpoint
CREATE TABLE `workers` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`rank` text NOT NULL,
	`created_at` integer NOT NULL
);
