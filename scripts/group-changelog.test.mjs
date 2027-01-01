import { expect, test } from 'vitest';
import { groupLatestRelease } from './group-changelog.mjs';

const older = `## 0.1.0

### Patch Changes

- 0000000: **Breaking:** an older entry stays where it is.
`;

const raw = `# tessera-learn

## 0.2.0

### Minor Changes

- 1111111: A new option.

  **Behavior change:** scores differ.

  **Breaking:** rename these:

  - \`a\` → \`b\`

- 2222222: A new component.
- 3333333: **Behavior change:** statements differ.

### Patch Changes

- 4444444: **Dependencies:**

  - \`vite\` 8.4.2 → 8.4.4

- 5555555: **Internal:** test cleanup.
- 6666666: A crash is fixed.
- 7777777: **Dependencies:**

  - \`svelte\` 5.60.2 → 5.61.1
  - \`playwright\` 1.66.0 → 1.66.1
- 8888888: - One fix.
  - Another fix.
- 9999999: **Dependencies:** \`tsdown\` 0.23.8 → 0.23.10
- **Saved progress reset:** quizzes start over.

${older}`;

const grouped = `# tessera-learn

## 0.2.0

### Breaking changes

- 1111111: A new option.

  **Behavior change:** scores differ.

  **Breaking:** rename these:

  - \`a\` → \`b\`

### Saved progress resets

- **Saved progress reset:** quizzes start over.

### Behavior changes

- 3333333: **Behavior change:** statements differ.

### New and improved

- 2222222: A new component.

### Fixes

- 6666666: A crash is fixed.
- 8888888: - One fix.
  - Another fix.

### Dependencies

- 4444444: \`vite\` 8.4.2 → 8.4.4
- 7777777: \`svelte\` 5.60.2 → 5.61.1
- 7777777: \`playwright\` 1.66.0 → 1.66.1
- 9999999: \`tsdown\` 0.23.8 → 0.23.10

### Internal

- 5555555: Test cleanup.

${older}`;

test('groups the newest release and leaves older ones alone', () => {
  expect(groupLatestRelease(raw)).toBe(grouped);
});

test('leaves a grouped release unchanged', () => {
  expect(groupLatestRelease(grouped)).toBe(grouped);
});

test('handles the first release', () => {
  expect(
    groupLatestRelease('# x\n\n## 0.1.0\n\n### Patch Changes\n\n- A fix.\n'),
  ).toBe('# x\n\n## 0.1.0\n\n### Fixes\n\n- A fix.\n');
});

test('leaves a release with no entries unchanged', () => {
  const empty = `# x\n\n## 0.2.0\n\nNo changes in this release.\n\n${older}`;
  expect(groupLatestRelease(empty)).toBe(empty);
});
