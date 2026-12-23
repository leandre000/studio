import type { FileType } from '@studio/shared';
import { FileArchive, FileText, Presentation, Sheet, type LucideIcon } from 'lucide-react';
import { createElement } from 'react';
import type { Evidence } from '../lib/evidence.ts';

const ICONS = new Map<FileType, LucideIcon>([
  ['xlsx', Sheet],
  ['pptx', Presentation],
  ['zip', FileArchive],
]);

/** The start of a file, or a small copy of a picture. The title beside it says what it is. */
export function EvidencePreview({
  evidence: { preview, pictureUrl, current },
}: {
  evidence: Evidence;
}) {
  if (preview?.kind === 'picture' && pictureUrl) {
    return <img src={pictureUrl} alt="" className="size-full object-cover" loading="lazy" />;
  }
  if (preview?.kind === 'table') {
    return (
      <table className="evidence-table">
        <thead>
          <tr>
            {preview.header.map((cell, index) => (
              <th key={index}>{cell}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {preview.rows.map((row, index) => (
            <tr key={index}>
              {row.map((cell, column) => (
                <td key={column}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    );
  }
  if (preview?.kind === 'text') return <p className="p-5 whitespace-pre-wrap">{preview.start}</p>;
  return (
    <span className="s-muted flex size-full items-center justify-center">
      {createElement(ICONS.get(current.fileType) ?? FileText, { size: 64, strokeWidth: 1.25 })}
    </span>
  );
}
