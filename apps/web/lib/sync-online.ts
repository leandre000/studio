import { deviceDrafts, type Draft } from './drafts.ts';
import { SectionSync } from './section-sync.ts';
import { getWorkbook, saveSection, type Section } from './workbook.ts';

/** One section of the person's own workbook, kept on this device and online. */
export function makeSync(workbookId: string, section: Section, draft: Draft | undefined) {
  return new SectionSync({
    section,
    draft,
    drafts: deviceDrafts,
    save: (revision, change) => saveSection(workbookId, section.id, revision, change),
    fetchSection: async () => {
      const { sections } = await getWorkbook(workbookId);
      const now = sections.find(({ id }) => id === section.id);
      if (!now) throw new Error('The section is gone');
      return now;
    },
  });
}
