CREATE TABLE "reviews" (
	"id" text PRIMARY KEY,
	"name" varchar(80) NOT NULL,
	"flavor" varchar(80) NOT NULL,
	"rating" integer NOT NULL,
	"text" varchar(2000) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reviews_rating_range" CHECK ("rating" BETWEEN 1 AND 5)
);
--> statement-breakpoint
CREATE INDEX "reviews_created_at_idx" ON "reviews" ("created_at");