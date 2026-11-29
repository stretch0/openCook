CREATE TABLE `follow` (
	`id` text PRIMARY KEY NOT NULL,
	`follower_id` text,
	`follower_actor_uri` text,
	`followee_id` text,
	`followee_actor_uri` text,
	`status` text DEFAULT 'accepted' NOT NULL,
	`activity_uri` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`follower_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`followee_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "follow_one_follower" CHECK(("follow"."follower_id" is null) <> ("follow"."follower_actor_uri" is null)),
	CONSTRAINT "follow_one_followee" CHECK(("follow"."followee_id" is null) <> ("follow"."followee_actor_uri" is null)),
	CONSTRAINT "follow_not_self" CHECK("follow"."follower_id" is not "follow"."followee_id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `follow_local_idx` ON `follow` (`follower_id`,`followee_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `follow_outbound_idx` ON `follow` (`follower_id`,`followee_actor_uri`);--> statement-breakpoint
CREATE UNIQUE INDEX `follow_inbound_idx` ON `follow` (`follower_actor_uri`,`followee_id`);--> statement-breakpoint
CREATE INDEX `follow_followee_idx` ON `follow` (`followee_id`);--> statement-breakpoint
ALTER TABLE `user` ADD `bio` text;