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
    const text = body.replace(/^\*\*Dependencies:\*\*\s*/, '');
    const list = text.startsWith('- ') ? text : `- ${text}`;
    return list.replace(/^ *- /gm, `- ${hash}`);
  }
  if (section === 'Internal') {
    const text = body.replace(/^\*\*Internal:\*\*\s*/, '');
    return `- ${hash}${text.charAt(0).toUpperCase()}${text.slice(1)}`;
  }
  return `- ${hash}${body}`;
}

/** Regroups the newest release's entries by what they mean to the reader. */
export function groupLatestRelease(changelog) {
  const start = changelog.search(/^## /m);
  if (start === -1) return changelog;
  const next = changelog.slice(start + 1).search(/^## /m);
  const end = next === -1 ? changelog.length : start + 1 + next;

  const [heading, ...levels] = changelog
    .slice(start, end)
    .split(/^### (?=(?:Major|Minor|Patch) Changes$)/m);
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
  const older = changelog.slice(end);
  return changelog.slice(0, start) + release + (older && `\n${older}`);
}

if (import.meta.main) {
  for (const name of ['tessera-learn', 'create-tessera']) {
    const file = new URL(`../packages/${name}/CHANGELOG.md`, import.meta.url);
    writeFileSync(file, groupLatestRelease(readFileSync(file, 'utf8')));
  }
}
