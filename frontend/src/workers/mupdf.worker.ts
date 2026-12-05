import * as mupdf from 'mupdf';

type WorkerRequest =
  | {
      id: number;
      type: 'LOAD_PDF';
      payload: { buffer: ArrayBuffer };
    }
  | {
      id: number;
      type: 'RENDER_PAGE';
      payload: { pageIndex: number; scale: number; rotationDeg?: number };
    }
  | {
      id: number;
      type: 'EXPORT_EDITED_PDF';
      payload: {
        buffer: ArrayBuffer;
        keptPages: number[];
        rotations: Record<number, number>;
      };
    };

let currentDoc: mupdf.Document | null = null;

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const { id, type, payload } = event.data;

  try {
    if (type === 'LOAD_PDF') {
      if (currentDoc) {
        currentDoc.destroy();
        currentDoc = null;
      }
      const bytes = new Uint8Array(payload.buffer);
      currentDoc = mupdf.Document.openDocument(bytes, 'application/pdf');
      const pageCount = currentDoc.countPages();
      self.postMessage({ id, success: true, payload: { pageCount } });
      return;
    }

    if (type === 'RENDER_PAGE') {
      if (!currentDoc) {
        throw new Error('No PDF document loaded in worker');
      }
      const { pageIndex, scale, rotationDeg = 0 } = payload;
      const page = currentDoc.loadPage(pageIndex);
      try {
        const bounds = page.getBounds();
        const width = Math.max(1, bounds[2] - bounds[0]);
        const targetScale = scale > 0 ? scale : 240 / width;
        let matrix = mupdf.Matrix.scale(targetScale, targetScale);
        if (rotationDeg % 360 !== 0) {
          matrix = mupdf.Matrix.concat(matrix, mupdf.Matrix.rotate(rotationDeg));
        }
        const pixmap = page.toPixmap(
          matrix,
          mupdf.ColorSpace.DeviceRGB,
          false,
          true
        );
        try {
          const jpeg = pixmap.asJPEG(78, false);
          const copy = new Uint8Array(jpeg.length);
          copy.set(jpeg);
          self.postMessage(
            { id, success: true, payload: { pageIndex, jpegBuffer: copy.buffer } },
            [copy.buffer] as unknown as StructuredSerializeOptions
          );
        } finally {
          pixmap.destroy();
        }
      } finally {
        page.destroy();
        mupdf.shrinkStore(50);
      }
      return;
    }

    if (type === 'EXPORT_EDITED_PDF') {
      const bytes = new Uint8Array(payload.buffer);
      const doc = mupdf.Document.openDocument(bytes, 'application/pdf');
      try {
        const pdfDoc = doc.asPDF();
        if (!pdfDoc) {
          throw new Error('Document is not a modifiable PDF');
        }

        const totalPages = pdfDoc.countPages();
        // Apply per-page rotation updates before rearranging pages
        for (const [idxStr, deltaDeg] of Object.entries(payload.rotations)) {
          const idx = Number(idxStr);
          if (Number.isInteger(idx) && idx >= 0 && idx < totalPages && deltaDeg % 360 !== 0) {
            const pdfPage = pdfDoc.loadPage(idx) as mupdf.PDFPage;
            try {
              const obj = pdfPage.getObject();
              const existing = obj.getInheritable('Rotate').asNumber() || 0;
              const nextRot = ((existing + deltaDeg) % 360 + 360) % 360;
              obj.put('Rotate', nextRot);
            } finally {
              pdfPage.destroy();
            }
          }
        }

        const validKept = payload.keptPages.filter(
          (i) => Number.isInteger(i) && i >= 0 && i < totalPages
        );
        if (validKept.length === 0) {
          throw new Error('At least 1 page must be selected for printing');
        }
        if (validKept.length !== totalPages || validKept.some((v, idx) => v !== idx)) {
          pdfDoc.rearrangePages(validKept);
        }

        const outBuf = pdfDoc.saveToBuffer('compress');
        try {
          const raw = outBuf.asUint8Array();
          const outCopy = new Uint8Array(raw.length);
          outCopy.set(raw);
          self.postMessage(
            {
              id,
              success: true,
              payload: {
                pdfBuffer: outCopy.buffer,
                pageCount: validKept.length,
              },
            },
            [outCopy.buffer] as unknown as StructuredSerializeOptions
          );
        } finally {
          outBuf.destroy();
        }
      } finally {
        doc.destroy();
      }
      return;
    }
  } catch (err) {
    self.postMessage({
      id,
      success: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
};
