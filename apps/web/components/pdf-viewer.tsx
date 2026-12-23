'use client';

import { Button, Dialog } from '@studio/ui';
import { ChevronLeft, ChevronRight } from 'lucide-react';
// The build for browsers that are some years old, as phones often are.
import {
  getDocument,
  GlobalWorkerOptions,
  type PDFDocumentProxy,
} from 'pdfjs-dist/legacy/build/pdf.mjs';
import { useEffect, useRef, useState } from 'react';
import { linkToResource, type Resource } from '../lib/resources.ts';
import { FormError } from './form-parts.tsx';
import { DownloadResource } from './teaching-file.tsx';

GlobalWorkerOptions.workerSrc = '/pdf/worker.mjs';

const open = (url: string) =>
  getDocument({
    url,
    cMapUrl: '/pdf/cmaps/',
    iccUrl: '/pdf/iccs/',
    standardFontDataUrl: '/pdf/standard_fonts/',
    wasmUrl: '/pdf/wasm/',
    // Only the pages somebody looks at, where storage can send a part of a file.
    disableStream: true,
    disableAutoFetch: true,
  });

function useDocument(id: string) {
  const [pdf, setPdf] = useState<PDFDocumentProxy>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let task: ReturnType<typeof open> | undefined;
    let isCurrent = true;
    const load = async () => {
      const url = await linkToResource(id, true);
      if (!isCurrent) return;
      task = open(url);
      setPdf(await task.promise);
    };
    load().catch(() => {
      if (isCurrent) setFailed(true);
    });
    return () => {
      isCurrent = false;
      void task?.destroy();
    };
  }, [id]);
  return { pdf, failed };
}

/** One page, as wide as there is room, with its words for people who listen to it. */
function Page({ pdf, number }: { pdf: PDFDocumentProxy; number: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [words, setWords] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let isCurrent = true;
    let stop = () => {};
    const draw = async () => {
      const page = await pdf.getPage(number);
      const target = canvas.current;
      if (!isCurrent || !target) return;
      const { width } = page.getViewport({ scale: 1 });
      const room = (target.parentElement?.clientWidth ?? width) * Math.min(devicePixelRatio, 2);
      const viewport = page.getViewport({ scale: room / width });
      target.width = viewport.width;
      target.height = viewport.height;
      const task = page.render({ canvas: target, viewport });
      stop = () => {
        task.cancel();
      };
      await task.promise;
    };
    const read = async () => {
      const { items } = await (await pdf.getPage(number)).getTextContent();
      if (isCurrent) setWords(items.map((item) => ('str' in item ? item.str : '')).join(' '));
    };
    // The words are a help for some. The page shows without them too.
    read().catch(() => undefined);
    draw().catch(() => {
      if (isCurrent) setFailed(true);
    });
    return () => {
      isCurrent = false;
      stop();
    };
  }, [pdf, number]);
  return (
    <>
      <canvas
        ref={canvas}
        aria-hidden
        className="block h-auto w-full rounded-xl border-line border-2 bg-white"
      />
      <p className="sr-only">{words}</p>
      {failed && <FormError>This page cannot be shown. Download the file to read it.</FormError>}
    </>
  );
}

/** Slides and handouts, page by page (FR-EVD-013). */
export function PdfViewer({ resource, onClose }: { resource: Resource; onClose: () => void }) {
  const { pdf, failed } = useDocument(resource.id);
  const [number, setNumber] = useState(1);
  const pages = pdf?.numPages ?? 1;
  const go = (by: number) => {
    setNumber((now) => Math.min(pages, Math.max(1, now + by)));
  };
  return (
    <Dialog
      open
      wide
      onOpenChange={onClose}
      title={resource.title}
      description={`Module ${resource.modulePosition}, ${resource.moduleTitle}`}
      actions={
        <>
          {pages > 1 && (
            <>
              <Button
                icon={<ChevronLeft size={20} strokeWidth={1.75} aria-hidden />}
                {...(number === 1 && { disabledReason: 'This is the first page' })}
                onClick={() => {
                  go(-1);
                }}
              >
                Previous page
              </Button>
              <Button
                variant="primary"
                icon={<ChevronRight size={20} strokeWidth={1.75} aria-hidden />}
                {...(number === pages && { disabledReason: 'This is the last page' })}
                onClick={() => {
                  go(1);
                }}
              >
                Next page
              </Button>
            </>
          )}
          <DownloadResource resource={resource} />
        </>
      }
    >
      {pdf && (
        <>
          <Page key={number} pdf={pdf} number={number} />
          <p role="status" className="s-small s-muted">
            Page {number} of {pages}
          </p>
        </>
      )}
      {!pdf && !failed && <p role="status">Opening the file...</p>}
      {failed && <FormError>The file cannot be opened here. Download it to read it.</FormError>}
    </Dialog>
  );
}
