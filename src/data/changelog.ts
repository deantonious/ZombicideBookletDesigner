export interface ChangelogEntry {
  version: string;
  date: string;
  changes: string[];
}

// Hand-maintained release history, newest first - shown in the changelog
// modal (see ChangelogModal.tsx) opened by clicking the version number in
// the sidebar. Bump APP_VERSION (version.ts) and package.json's "version"
// together with adding a new entry here.
export const CHANGELOG: ChangelogEntry[] = [
  {
    version: '1.1.0',
    date: '2026-07-26',
    changes: [
      'The cover title can now be dragged into place; its position is saved with the campaign and reflected in print and JSON export.',
      'New hazard-stripe artwork for the cover page warning strip, replacing the plain CSS stripe.',
      'The cover caption box is now tilted and has a drop shadow.',
      'Added this changelog, opened by clicking the version number in the sidebar.',
    ],
  },
  {
    version: '1.0.0',
    date: '2026-07-26',
    changes: [
      'Initial release: multi-mission campaign builder with map editor, blood stains, artwork placement, cover page, and print/booklet export.',
    ],
  },
];
