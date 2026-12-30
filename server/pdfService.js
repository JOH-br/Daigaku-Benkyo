import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';

const STANDARD_FONT_DATA_URL = pathToFileURL(
  path.join(
    path.dirname(fileURLToPath(import.meta.url)),
    'node_modules',
    'pdfjs-dist',
    'standard_fonts',
  ),
).href + '/';

async function openPdfDocument(filePath) {
  const buffer = fs.readFileSync(filePath);
  const data = new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const loadingTask = pdfjsLib.getDocument({
    data,
    verbosity: pdfjsLib.VerbosityLevel.ERRORS,
    useSystemFonts: true,
    disableFontFace: true,
    standardFontDataUrl: STANDARD_FONT_DATA_URL,
  });
  return loadingTask.promise;
}

async function resolveOutline(doc, items, depth = 0, out = []) {
  if (!Array.isArray(items) || out.length >= 60 || depth > 2) return out;
  for (const item of items) {
    if (out.length >= 60) break;
    let pageNumber = null;
    try {
      if (item.dest) {
        const dest = typeof item.dest === 'string' ? await doc.getDestination(item.dest) : item.dest;
        if (Array.isArray(dest) && dest[0]) {
          const idx = await doc.getPageIndex(dest[0]);
          pageNumber = idx + 1;
        }
      }
    } catch {
      pageNumber = null;
    }
    const title = String(item.title || '').replace(/\s+/g, ' ').trim();
    if (title) {
      out.push({ title, page: pageNumber, depth });
    }
    if (Array.isArray(item.items) && item.items.length > 0) {
      await resolveOutline(doc, item.items, depth + 1, out);
    }
  }
  return out;
}

function cleanPageText(textContent) {
  if (!textContent?.items?.length) return '';
  const lines = [];
  let currentLine = '';
  let lastY = null;

  for (const item of textContent.items) {
    if (!('str' in item)) continue;
    const str = item.str;
    const y = Array.isArray(item.transform) ? Math.round(item.transform[5]) : null;
    if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
      if (currentLine.trim()) lines.push(currentLine.trim());
      currentLine = str;
    } else {
      currentLine += currentLine && !currentLine.endsWith(' ') && str && !str.startsWith(' ') ? ` ${str}` : str;
    }
    if (y !== null) lastY = y;
    if (item.hasEOL) {
      if (currentLine.trim()) lines.push(currentLine.trim());
      currentLine = '';
      lastY = null;
    }
  }
  if (currentLine.trim()) lines.push(currentLine.trim());

  return lines
    .join('\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function inspectPdf(filePath) {
  const stat = fs.statSync(filePath);
  const doc = await openPdfDocument(filePath);
  try {
    const totalPages = doc.numPages;
    const outlineRaw = await doc.getOutline().catch(() => null);
    const outline = outlineRaw ? await resolveOutline(doc, outlineRaw) : [];
    const meta = await doc.getMetadata().catch(() => null);
    const suggestedTitle = meta?.info?.Title?.trim() || null;

    // Sample first few pages to find where real readable text starts
    let firstContentPage = 1;
    let totalSampleChars = 0;
    const probeLimit = Math.min(totalPages, 12);
    for (let p = 1; p <= probeLimit; p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      const text = cleanPageText(tc);
      totalSampleChars += text.length;
      page.cleanup();
      if (firstContentPage === 1 && text.length >= 250) {
        firstContentPage = p;
      }
    }

    return {
      totalPages,
      fileSizeBytes: stat.size,
      suggestedTitle,
      outline,
      firstContentPage,
      hasSelectableText: totalSampleChars > 100,
    };
  } finally {
    await doc.destroy();
  }
}

export async function extractPagesRange(filePath, startPage = 1, endPage = null, maxChars = 24000) {
  const doc = await openPdfDocument(filePath);
  try {
    const totalPages = doc.numPages;
    const from = Math.max(1, Math.min(startPage, totalPages));
    const to = Math.max(from, Math.min(endPage ?? from + 14, totalPages));

    let combined = '';
    let actualStart = null;
    let actualEnd = from;
    const pagesRead = [];

    for (let p = from; p <= to; p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      const txt = cleanPageText(tc);
      page.cleanup();

      if (txt.length < 40) {
        // Skip empty / decorative cover pages while tracking range
        continue;
      }
      if (actualStart === null) actualStart = p;
      actualEnd = p;

      const block = `\n\n--- [PÁGINA ${p}] ---\n${txt}`;
      if (combined.length + block.length > maxChars) {
        const remaining = Math.max(0, maxChars - combined.length);
        if (remaining > 400) {
          combined += block.slice(0, remaining);
          pagesRead.push(p);
        }
        break;
      }
      combined += block;
      pagesRead.push(p);
    }

    return {
      totalPages,
      requestedStart: from,
      requestedEnd: to,
      actualStart: actualStart ?? from,
      actualEnd,
      pagesRead,
      charCount: combined.length,
      text: combined.trim(),
    };
  } finally {
    await doc.destroy();
  }
}

export async function findMeaningfulChunk(filePath, startFromPage = 1, windowPages = 18, maxChars = 24000) {
  const doc = await openPdfDocument(filePath);
  try {
    const totalPages = doc.numPages;
    let from = Math.max(1, Math.min(startFromPage, totalPages));

    // Advance past cover / blank pages (up to 15 pages)
    let combined = '';
    let actualStart = null;
    let actualEnd = from;
    let scanned = 0;

    for (let p = from; p <= totalPages && scanned < windowPages + 15; p++) {
      scanned++;
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      const txt = cleanPageText(tc);
      page.cleanup();

      // Skip sparse pages before real content starts
      if (actualStart === null && txt.length < 180) {
        continue;
      }
      if (actualStart === null) actualStart = p;
      actualEnd = p;

      if (txt.length >= 30) {
        const block = `\n\n--- [PÁGINA ${p}] ---\n${txt}`;
        if (combined.length + block.length > maxChars) {
          const remaining = maxChars - combined.length;
          if (remaining > 600) combined += block.slice(0, remaining);
          break;
        }
        combined += block;
      }

      if (actualEnd - actualStart + 1 >= windowPages) {
        break;
      }
    }

    return {
      totalPages,
      actualStart: actualStart ?? from,
      actualEnd,
      charCount: combined.length,
      text: combined.trim(),
    };
  } finally {
    await doc.destroy();
  }
}
