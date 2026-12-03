// Checks the feature files, which are openCook's requirements (see
// features/README.md):
//
// - every Rule is one EARS sentence ("WHEN …, THE SYSTEM SHALL …");
// - every Rule has at least one Scenario proving it;
// - every Scenario says where it came from: @baseline (how the app already
//   behaves, confirmed by a person) or the issue that asked for it (@issue-42);
// - the files in features.lock still match it, so changing or deleting a
//   requirement is a deliberate, reviewed step, never a side effect. A new
//   feature file passes; it's reviewed in its pull request (CODEOWNERS) and
//   joins the lock the next time a person runs --update.
//
//   node scripts/check-features.mjs            check (CI runs this)
//   node scripts/check-features.mjs --update   rewrite features.lock (people only)
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const featuresDir = join(root, 'features');
const lockFile = join(root, 'features.lock');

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
const lock = {};

for (const file of files) {
  const text = readFileSync(join(featuresDir, file), 'utf8');
  lock[file] = createHash('sha256').update(text).digest('hex');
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

const update = process.argv.includes('--update');
/** Feature files not in the lock yet: proposed, reviewed in their PR. */
let added = [];
if (update) {
  writeFileSync(lockFile, `${JSON.stringify(lock, null, 2)}\n`);
  console.log(`Wrote features.lock (${files.length} feature files).`);
} else {
  let locked = {};
  try {
    locked = JSON.parse(readFileSync(lockFile, 'utf8'));
  } catch {
    problems.push(
      'features.lock is missing: a person runs --update and commits it.',
    );
  }
  added = files.filter((file) => !(file in locked));
  for (const file of files) {
    if (file in locked && locked[file] !== lock[file]) {
      problems.push(`${file} changed, but features.lock didn't.`);
    }
  }
  for (const file of Object.keys(locked)) {
    if (!(file in lock))
      problems.push(`${file} is in features.lock but was deleted.`);
  }
}

if (problems.length) {
  console.error(
    `${problems.map((p) => `✗ ${p}`).join('\n')}\n\nFeature files are requirements: see apps/web-e2e/features/README.md.`,
  );
  process.exit(1);
}
if (!update && added.length) {
  console.log(
    `New, not yet in features.lock (reviewed in their pull request): ${added.join(', ')}`,
  );
}
console.log(
  `✓ ${files.length} feature files: rules in EARS form, every scenario traced${update ? '' : ', matching features.lock'}.`,
);
