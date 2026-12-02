// Keeps coding agents from changing openCook's requirements.
//
// Before each tool call (pre) this snapshots every existing feature file and
// features.lock; after it (post) it puts back any that changed or vanished.
// New feature files are left alone: proposing a requirement is welcome, and
// a person reviews it (CODEOWNERS). Changing or deleting one isn't: only a
// person changes what "working" means. See apps/web-e2e/features/README.md.
//
// Restoring afterwards, rather than guessing from a command whether it will
// write, can't be dodged by an unusual command and never blocks a harmless one.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const phase = process.argv[2];
const input = (() => {
  try {
    return JSON.parse(readFileSync(0, 'utf8') || '{}');
  } catch {
    return {};
  }
})();
const project = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
const e2e = join(project, 'apps', 'web-e2e');
const featuresDir = join(e2e, 'features');
const session = String(input.session_id || 'default').replace(/\W/g, '');
const snapshotFile = join(tmpdir(), `opencook-features-${session}.json`);

function guarded() {
  const files = existsSync(featuresDir)
    ? readdirSync(featuresDir)
        .filter((f) => f.endsWith('.feature'))
        .map((f) => join(featuresDir, f))
    : [];
  const lock = join(e2e, 'features.lock');
  return existsSync(lock) ? [...files, lock] : files;
}

if (phase === 'pre') {
  const snapshot = Object.fromEntries(
    guarded().map((f) => [f, readFileSync(f, 'utf8')]),
  );
  writeFileSync(snapshotFile, JSON.stringify(snapshot));
  process.exit(0);
}

if (phase === 'post') {
  if (!existsSync(snapshotFile)) process.exit(0);
  const snapshot = JSON.parse(readFileSync(snapshotFile, 'utf8'));
  const restored = [];
  for (const [file, text] of Object.entries(snapshot)) {
    const now = existsSync(file) ? readFileSync(file, 'utf8') : null;
    if (now !== text) {
      writeFileSync(file, text);
      restored.push(file.slice(project.length + 1));
    }
  }
  if (restored.length) {
    process.stderr.write(
      `Put back ${restored.join(', ')}.\n` +
        'Existing feature files and features.lock are requirements: only a person changes them. ' +
        'You can add a new feature file to propose one. If an existing requirement looks wrong, ' +
        'say so to the user instead of changing it, and don’t work around this guard.\n',
    );
    // Exit 2 shows the message to the agent.
    process.exit(2);
  }
  process.exit(0);
}
