// Checks the feature files, which are openCook's requirements (see
// features/README.md):
//
// - every Rule is one EARS sentence ("WHEN …, THE SYSTEM SHALL …");
// - every Rule has at least one Scenario proving it;
// - every Scenario says where it came from: @baseline (how the app behaved
//   when the requirement was written down) or the issue that asked for it
//   (@issue-42).
//
//   node scripts/check-features.mjs   (CI runs this)
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const featuresDir = join(root, 'features');

/**
 * EARS: optional WHERE (a feature is present) and WHILE (a state holds)
 * clauses, then optionally WHEN (an event) or IF … THEN (something unwanted),
 * then THE SYSTEM SHALL and the response.
 */
const EARS =
  /^(?:WHERE [^,]+, )?(?:WHILE [^,]+, )?(?:(?:WHEN [^,]+(?:, and [^,]+)?|IF [^,]+(?:, and [^,]+)?), (?:THEN )?)?THE SYSTEM SHALL [a-z].+[^.]$/;
const SOURCE = /^@(?:baseline|issue-\d+)$/;
const ALLOWED_TAGS = /^@(?:baseline|issue-\d+|quarantine)$/;

const files = readdirSync(featuresDir)
  .filter((f) => f.endsWith('.feature'))
  .sort();
const problems = [];

for (const file of files) {
  const text = readFileSync(join(featuresDir, file), 'utf8');
  let rule = null;
  let scenarios = 0;
  let tags = [];
  const endRule = () => {
    if (rule && scenarios === 0) {
      problems.push(`${file}:${rule.line}: rule has no scenario: ${rule.text}`);
    }
  };
  text.split('\n').forEach((raw, i) => {
    const line = raw.trim();
    const at = `${file}:${i + 1}`;
    if (line.startsWith('@')) {
      tags.push(...line.split(/\s+/));
      return;
    }
    const keyword = line.match(
      /^(Feature|Rule|Background|Scenario Outline|Scenario|Examples):\s*(.*)$/,
    );
    if (!keyword) return;
    const [, kind, title] = keyword;
    if (kind === 'Rule') {
      endRule();
      rule = { text: title, line: i + 1 };
      scenarios = 0;
      if (!EARS.test(title)) {
        problems.push(`${at}: rule isn't an EARS sentence: ${title}`);
      }
    }
    if (kind === 'Scenario' || kind === 'Scenario Outline') {
      if (!rule) problems.push(`${at}: scenario isn't under a Rule: ${title}`);
      scenarios++;
      if (!tags.some((t) => SOURCE.test(t))) {
        problems.push(
          `${at}: scenario needs @baseline or the issue that asked for it (@issue-42): ${title}`,
        );
      }
      for (const t of tags.filter((t) => !ALLOWED_TAGS.test(t))) {
        problems.push(`${at}: unknown tag ${t}`);
      }
    }
    if (kind !== 'Examples') tags = [];
  });
  endRule();
}

if (problems.length) {
  console.error(
    `${problems.map((p) => `✗ ${p}`).join('\n')}\n\nSee apps/web-e2e/features/README.md.`,
  );
  process.exit(1);
}
console.log(
  `✓ ${files.length} feature files: rules in EARS form, every scenario traced.`,
);
