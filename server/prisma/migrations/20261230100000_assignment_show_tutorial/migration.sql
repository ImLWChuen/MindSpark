-- Educator choice per assignment: play the how-to-play tutorial before question 1.
-- Additive with a default, so older app versions keep working against this table.
ALTER TABLE "Assignment" ADD COLUMN "show_tutorial" BOOLEAN NOT NULL DEFAULT true;
