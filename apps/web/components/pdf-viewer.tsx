'use client';

import { Button, Dialog } from '@studio/ui';
import { ChevronLeft, ChevronRight } from 'lucide-react';
// The build for browsers that are some years old, as phones often are.
import {
  getDocument,
  GlobalWorkerOptions,
  type PDFDocumentProxy,
} from 'pdfjs-dist/legacy/build/pdf.mjs';
import { useCallback, useEffect, useRef, useState } from 'react';
import { linkToResource } from '../lib/resources.ts';
import { FormError } from './form-parts.tsx';
import { DownloadResource } from './teaching-file.tsx';

GlobalWorkerOptions.workerSrc = '/pdf/worker.mjs';

const open = (url: string, isWhole: boolean) =>
  getDocument({
    url,
    cMapUrl: '/pdf/cmaps/',
    iccUrl: '/pdf/iccs/',
    standardFontDataUrl: '/pdf/standard_fonts/',
    wasmUrl: '/pdf/wasm/',
    // Only the pages somebody looks at, where storage can send a part of a file.
    disableStream: !isWhole,
    disableAutoFetch: !isWhole,
  });

/**
 * `linkTo` has to stay the same between renders. A link works for five minutes, so `isWhole`
 * fetches everything at once, for slides that somebody goes through during a whole lesson.
 */
function useDocument(id: string, linkTo: (id: string) => Promise<string>, isWhole = false) {
  const [pdf, setPdf] = useState<PDFDocumentProxy>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let task: ReturnType<typeof open> | undefined;
    let isCurrent = true;
    const load = async () => {
      const url = await linkTo(id);
      if (!isCurrent) return;
      task = open(url, isWhole);
      setPdf(await task.promise);
    };
    load().catch(() => {
      if (isCurrent) setFailed(true);
    });
    return () => {
      isCurrent = false;
      void task?.destroy();
    };
  }, [id, linkTo, isWhole]);
  return { pdf, failed };
}

/** One page, as wide as there is room, with its words for people who listen to it. */
function Page({
  pdf,
  number,
  onFailed,
}: {
  pdf: PDFDocumentProxy;
  number: number;
  onFailed?: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [words, setWords] = useState('');
  const [failed, setFailed] = useState(false);
  const report = useRef(onFailed);
  useEffect(() => {
    report.current = onFailed;
  });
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
      if (!isCurrent) return;
      setFailed(true);
      report.current?.();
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

const linkToShow = (id: string) => linkToResource(id, true);

const TRY_AGAIN_MS = 4_000;

/** One page that somebody else chose. It tries again by itself, as nobody may be near. */
export function Slide({
  id,
  number,
  linkTo = linkToShow,
  onPages,
}: {
  id: string;
  number: number;
  linkTo?: (id: string) => Promise<string>;
  onPages?: (count: number) => void;
}) {
  const [round, setRound] = useState(0);
  const tryAgain = useCallback(() => {
    setRound((before) => before + 1);
  }, []);
  return (
    <SlideOnce
      key={`${id} ${round}`}
      id={id}
      number={number}
      linkTo={linkTo}
      onPages={onPages}
      onFailed={tryAgain}
    />
  );
}

function SlideOnce({
  id,
  number,
  linkTo,
  onPages,
  onFailed,
}: {
  id: string;
  number: number;
  linkTo: (id: string) => Promise<string>;
  onPages: ((count: number) => void) | undefined;
  onFailed: () => void;
}) {
  const { pdf, failed } = useDocument(id, linkTo, true);
  const [pageFailed, setPageFailed] = useState(false);
  const isBroken = failed || pageFailed;
  useEffect(() => {
    if (pdf) onPages?.(pdf.numPages);
  }, [pdf, onPages]);
  useEffect(() => {
    if (!isBroken) return;
    const later = setTimeout(onFailed, TRY_AGAIN_MS);
    return () => {
      clearTimeout(later);
    };
  }, [isBroken, onFailed]);
  if (!pdf || isBroken) {
    return (
      <p role="status" className="s-muted">
        {isBroken ? 'The slides do not load. Trying again...' : 'Opening the slides...'}
      </p>
    );
  }
  const shown = Math.min(number, pdf.numPages);
  return (
    <Page
      key={shown}
      pdf={pdf}
      number={shown}
      onFailed={() => {
        setPageFailed(true);
      }}
    />
  );
}

/** Slides and handouts, page by page (FR-EVD-013). */
export function PdfViewer({
  resource,
  about,
  onClose,
}: {
  resource: { id: string; title: string };
  about: string;
  onClose: () => void;
}) {
  const { pdf, failed } = useDocument(resource.id, linkToShow);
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
      description={about}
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
