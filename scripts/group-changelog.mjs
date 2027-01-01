import { readFileSync, writeFileSync } from 'node:fs';

const SECTIONS = [
  'Breaking changes',
  'Saved progress resets',
  'Behavior changes',
  'New and improved',
  'Fixes',
  'Dependencies',
  'Internal',
];

const HASH = /^(?:[0-9a-f]{7,40}: )?/;

function sectionFor(body, level) {
  if (body.includes('**Breaking:**')) return 'Breaking changes';
  if (body.includes('**Saved progress reset:**'))
    return 'Saved progress resets';
  if (body.includes('**Behavior change:**')) return 'Behavior changes';
  if (body.startsWith('**Internal:**')) return 'Internal';
  if (body.startsWith('**Dependencies:**')) return 'Dependencies';
  return level === 'Patch' ? 'Fixes' : 'New and improved';
}

function render(hash, body, section) {
  if (section === 'Dependencies') {
    return body
      .replace(/^\*\*Dependencies:\*\*\s*(?:- )?/, '- ')
      .replace(/^ *- /gm, `- ${hash}`);
  }
  const text = body.replace(/^\*\*Internal:\*\*\s*(.)/, (_, first) =>
    first.toUpperCase(),
  );
  return `- ${hash}${text}`;
}

/** Regroups the newest release's entries by what they mean to the reader. */
export function groupLatestRelease(changelog) {
  const [title, latest, ...older] = changelog.split(/^(?=## )/m);
  const [heading, ...levels] = latest.split(
    /^### (?=(?:Major|Minor|Patch) Changes$)/m,
  );
  if (levels.length === 0) return changelog;

  const grouped = new Map(SECTIONS.map((section) => [section, []]));
  for (const block of levels) {
    const level = block.slice(0, block.indexOf(' '));
    for (const entry of block.split(/^- /m).slice(1)) {
      const [hash] = entry.match(HASH);
      const body = entry.slice(hash.length).trim();
      const section = sectionFor(body, level);
      grouped.get(section).push(render(hash, body, section));
    }
  }

  const sections = [...grouped]
    .filter(([, entries]) => entries.length > 0)
    .map(([section, entries]) => `### ${section}\n\n${entries.join('\n')}`);
  const release = [heading.trim(), ...sections].join('\n\n') + '\n';
  const rest = older.join('');
  return title + release + (rest && `\n${rest}`);
}

if (import.meta.main) {
  for (const name of ['tessera-learn', 'create-tessera']) {
    const file = new URL(`../packages/${name}/CHANGELOG.md`, import.meta.url);
    writeFileSync(file, groupLatestRelease(readFileSync(file, 'utf8')));
  }
}
