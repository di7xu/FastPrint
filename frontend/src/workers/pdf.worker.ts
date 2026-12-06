import { PDFDocument, degrees } from 'pdf-lib';

type WorkerRequest =
  | {
      id: number;
      type: 'LOAD_PDF';
      payload: { buffer: ArrayBuffer };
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

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const { id, type, payload } = event.data;

  try {
    if (type === 'LOAD_PDF') {
      try {
        const pdfDoc = await PDFDocument.load(payload.buffer, {
          ignoreEncryption: false,
          updateMetadata: false,
        });
        const pageCount = pdfDoc.getPageCount();
        self.postMessage({
          id,
          success: true,
          payload: { pageCount, isEncrypted: false },
        });
      } catch (loadErr) {
        const msg =
          loadErr instanceof Error ? loadErr.message.toLowerCase() : '';
        if (msg.includes('encrypt') || msg.includes('password')) {
          self.postMessage({
            id,
            success: true,
            payload: { pageCount: 0, isEncrypted: true },
          });
          return;
        }
        throw loadErr;
      }
      return;
    }

    if (type === 'EXPORT_EDITED_PDF') {
      const srcDoc = await PDFDocument.load(payload.buffer, {
        ignoreEncryption: false,
        updateMetadata: false,
      });
      const totalPages = srcDoc.getPageCount();
      const validKept = payload.keptPages.filter(
        (i) => Number.isInteger(i) && i >= 0 && i < totalPages
      );
      if (validKept.length === 0) {
        throw new Error('At least 1 page must be selected for printing');
      }

      const outDoc = await PDFDocument.create();
      const copiedPages = await outDoc.copyPages(srcDoc, validKept);

      for (let i = 0; i < copiedPages.length; i++) {
        const page = copiedPages[i];
        const origIdx = validKept[i];
        const deltaDeg = payload.rotations[origIdx] || 0;
        if (deltaDeg % 360 !== 0) {
          const curAngle = page.getRotation().angle || 0;
          const nextAngle = (((curAngle + deltaDeg) % 360) + 360) % 360;
          page.setRotation(degrees(nextAngle));
        }
        outDoc.addPage(page);
      }

      const outBytes = await outDoc.save({ useObjectStreams: false });
      const copy = new Uint8Array(outBytes.length);
      copy.set(outBytes);
      self.postMessage(
        {
          id,
          success: true,
          payload: {
            pdfBuffer: copy.buffer,
            pageCount: validKept.length,
          },
        },
        [copy.buffer] as unknown as StructuredSerializeOptions
      );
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
