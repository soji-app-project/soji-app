CREATE TABLE `message_reads` (
	`assignment_id` text NOT NULL,
	`side` text NOT NULL,
	`read_at` integer NOT NULL,
	PRIMARY KEY(`assignment_id`, `side`),
	FOREIGN KEY (`assignment_id`) REFERENCES `assignments`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `messages` (
	`id` text PRIMARY KEY NOT NULL,
	`assignment_id` text NOT NULL,
	`sender` text NOT NULL,
	`kind` text NOT NULL,
	`category` text,
	`body` text NOT NULL,
	`photo_id` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`assignment_id`) REFERENCES `assignments`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `messages_assignment_idx` ON `messages` (`assignment_id`,`created_at`);