import { readFileSync, writeFileSync } from 'node:fs';

const LABELS = {
  Breaking: 'Breaking changes',
  'Saved progress reset': 'Saved progress resets',
  'Behavior change': 'Behavior changes',
  Dependencies: 'Dependencies',
  Internal: 'Internal',
};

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
const LABEL = new RegExp(`\\*\\*(${Object.keys(LABELS).join('|')}):\\*\\*\\s*`);

/** Splits an entry into its leading label, if any, and the text after it. */
export function parseEntry(body) {
  const match = body.match(LABEL);
  const label = match?.index === 0 ? match[1] : undefined;
  const text = label ? body.slice(match[0].length) : body;
  const misplaced = text.match(LABEL);
  if (misplaced) {
    throw new Error(
      `"${misplaced[0].trim()}" must start its own changeset, not follow other text:\n\n${body}`,
    );
  }
  return { label, text };
}

function render(hash, text, label) {
  if (label === 'Dependencies') {
    return text.replace(/^(?:- )?/, '- ').replace(/^ *- /gm, `- ${hash}`);
  }
  return `- ${hash}${label ? text[0].toUpperCase() + text.slice(1) : text}`;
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
      const { label, text } = parseEntry(entry.slice(hash.length).trim());
      const section =
        LABELS[label] ?? (level === 'Patch' ? 'Fixes' : 'New and improved');
      grouped.get(section).push(render(hash, text, label));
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
