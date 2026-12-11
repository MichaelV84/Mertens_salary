import type { TextRow } from "../utils/parseReports";

/** Reads the text of a PDF as visual lines (top to bottom), each with cells sorted left to right. */
export async function extractPdfRows(file: File): Promise<TextRow[]> {
  // Loaded on demand: pdf.js is large and only the compare page needs it.
  const [pdfjs, { default: workerUrl }] = await Promise.all([
    import("pdfjs-dist"),
    import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

  const document = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const rows: TextRow[] = [];

  for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
    const page = await document.getPage(pageNumber);
    const content = await page.getTextContent();
    const lines: { y: number; cells: TextRow }[] = [];

    for (const item of content.items) {
      if (!("str" in item) || !item.str.trim()) {
        continue;
      }

      const x = Math.round(item.transform[4]);
      const y = Math.round(item.transform[5]);
      const line = lines.find((candidate) => Math.abs(candidate.y - y) <= 2);
      if (line) {
        line.cells.push({ x, text: item.str });
      } else {
        lines.push({ y, cells: [{ x, text: item.str }] });
      }
    }

    lines
      .sort((left, right) => right.y - left.y)
      .forEach((line) => rows.push(line.cells.sort((left, right) => left.x - right.x)));
  }

  return rows;
}
