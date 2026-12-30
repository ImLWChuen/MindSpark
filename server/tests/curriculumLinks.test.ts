import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_CURRICULUM_STANDARDS } from '../prisma/catalogDefaults.js';
import { PREDEFINED_ACTIVITIES } from '../prisma/predefinedActivities.js';

const migration = readFileSync(
  new URL(
    '../prisma/migrations/20261230110000_link_all_activities_to_standards/migration.sql',
    import.meta.url,
  ),
  'utf8',
);

describe('Built-in activity skill links', () => {
  it('counts every built-in activity towards exactly one skill', () => {
    const linked = DEFAULT_CURRICULUM_STANDARDS.flatMap((std) => [...std.activityCodes]);
    expect([...linked].sort()).toEqual(PREDEFINED_ACTIVITIES.map((act) => act.code).sort());
  });

  it('gives existing databases the same skills and links as new ones', () => {
    for (const std of DEFAULT_CURRICULUM_STANDARDS) {
      expect(migration).toContain(`('${std.code}', '${std.domain}', '${std.skill}'`);
    }
    const inMigration = [...migration.matchAll(/^ {2}\('([^']+)', '([^']+)'\),?$/gm)].map(
      ([, activity, standard]) => `${activity}>${standard}`,
    );
    const inDefaults = DEFAULT_CURRICULUM_STANDARDS.flatMap((std) =>
      std.activityCodes.map((activity) => `${activity}>${std.code}`),
    );
    expect(inMigration.sort()).toEqual(inDefaults.sort());
  });
});
