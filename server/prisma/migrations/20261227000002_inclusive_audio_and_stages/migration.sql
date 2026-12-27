-- Additive schema upgrade for learner audio_cues_required, Malaysian school levels,
-- individual accommodations, learning stages, progression levels, and rich activity metadata.
-- Non-destructive: all new columns have safe defaults or are nullable.

ALTER TABLE "Student"
  ADD COLUMN IF NOT EXISTS "audio_cues_required" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "school_level" TEXT,
  ADD COLUMN IF NOT EXISTS "accommodations_json" TEXT;

ALTER TABLE "Activity"
  ADD COLUMN IF NOT EXISTS "learning_stage" TEXT,
  ADD COLUMN IF NOT EXISTS "age_range" TEXT,
  ADD COLUMN IF NOT EXISTS "subject" TEXT,
  ADD COLUMN IF NOT EXISTS "skill_category" TEXT,
  ADD COLUMN IF NOT EXISTS "learning_objectives_json" TEXT,
  ADD COLUMN IF NOT EXISTS "cover_image_url" TEXT,
  ADD COLUMN IF NOT EXISTS "progression_json" TEXT;

ALTER TABLE "Assignment"
  ADD COLUMN IF NOT EXISTS "progression_level" TEXT;

CREATE INDEX IF NOT EXISTS "Student_audio_cues_required_idx"
  ON "Student"("audio_cues_required", "isActive");

CREATE INDEX IF NOT EXISTS "Activity_learning_stage_isActive_idx"
  ON "Activity"("learning_stage", "isActive");
