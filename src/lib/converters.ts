import { jsPDF } from "jspdf";
import { Document, HeadingLevel, ImageRun, Packer, Paragraph, TextRun } from "docx";
import { marked } from "marked";
import JSZip from "jszip";
import type { ConvertFormat, ConvertOptions, CustomBlock, LoadedNotebook } from "../types/notebook";
import { filterCellOutputs, getFilteredCells } from "./notebookParser";

export interface ConvertedOutput {
  blob: Blob;
  fileName: string;
  mimeType: string;
}

function baseName(fileName: string): string {
  return fileName.replace(/\.ipynb$/i, "") || "notebook";
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function base64ToUint8Array(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function dataUrlToUint8Array(dataUrl: string): Promise<Uint8Array> {
  const res = await fetch(dataUrl);
  const buf = await res.arrayBuffer();
  return new Uint8Array(buf);
}

function getImageDimensions(dataUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth || 800, height: img.naturalHeight || 500 });
    img.onerror = () => resolve({ width: 800, height: 500 });
    img.src = dataUrl;
  });
}

function fitDimensions(
  natW: number,
  natH: number,
  maxW: number,
  maxH: number
): { w: number; h: number } {
  const scale = Math.min(maxW / natW, maxH / natH, 1.5);
  return { w: Math.round(natW * scale), h: Math.round(natH * scale) };
}

// 1. Clean PDF (Zero Watermark)
export async function toPdfBlob(
  notebooks: LoadedNotebook[],
  customBlocks: CustomBlock[],
  opts: ConvertOptions,
  outputFileName: string
): Promise<Blob> {
  const doc = new jsPDF({ unit: "pt", format: opts.pageSize });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 44;
  const maxW = pageW - margin * 2;
  let y = margin;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageH - margin) {
      doc.addPage();
      y = margin;
    }
  };

  // Optional Custom Cover Header
  if (opts.cover.enabled && opts.cover.title.trim()) {
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(margin, y, maxW, 74, 6, 6, "F");
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(margin, y, maxW, 74, 6, 6, "S");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(15);
    doc.setTextColor(15, 23, 42);
    const titleLines = doc.splitTextToSize(opts.cover.title, maxW - 24);
    doc.text(titleLines[0] ?? "", margin + 12, y + 26);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(71, 85, 105);
    const meta = [opts.cover.authorName, opts.cover.idNumber, opts.cover.subject, opts.cover.date]
      .filter((v) => v.trim())
      .join("  •  ");
    doc.text(meta, margin + 12, y + 52);
    y += 92;
  }

  const cells = getFilteredCells(notebooks, opts);

  for (const cell of cells) {
    if (cell.cellType === "markdown") {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      doc.setTextColor(30, 41, 59);
      const cleanMd = cell.source.replace(/^#+\s*/gm, "").replace(/\*\*/g, "");
      const lines = doc.splitTextToSize(cleanMd, maxW);
      ensureSpace(lines.length * 13 + 8);
      doc.text(lines, margin, y);
      y += lines.length * 13 + 10;
      continue;
    }

    if (cell.cellType === "code" && opts.includeCode) {
      const label = opts.showCellNumbers ? `In [${cell.executionCount ?? " "}]:` : "Code:";
      doc.setFont("courier", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      ensureSpace(22);
      doc.text(label, margin, y);
      y += 12;

      doc.setFont("courier", "normal");
      doc.setFontSize(8.5);
      const codeLines = doc.splitTextToSize(cell.source || " ", maxW - 16);
      const boxH = codeLines.length * 11 + 14;
      ensureSpace(boxH + 6);
      doc.setFillColor(241, 245, 249);
      doc.roundedRect(margin, y - 4, maxW, boxH, 4, 4, "F");
      doc.setTextColor(15, 23, 42);
      doc.text(codeLines, margin + 8, y + 9);
      y += boxH + 8;
    }

    const outs = filterCellOutputs(cell.outputs, opts);
    for (const out of outs) {
      if ((out.kind === "text" || out.kind === "error") && out.text) {
        doc.setFont("courier", "normal");
        doc.setFontSize(8.2);
        doc.setTextColor(out.kind === "error" ? 185 : 51, out.kind === "error" ? 28 : 65, out.kind === "error" ? 28 : 85);
        const outLines = doc.splitTextToSize(out.text, maxW - 12);
        ensureSpace(outLines.length * 10.5 + 10);
        doc.text(outLines, margin + 6, y);
        y += outLines.length * 10.5 + 8;
      } else if (out.kind === "image" && out.imageBase64) {
        const imgData = `data:${out.mimeType ?? "image/png"};base64,${out.imageBase64}`;
        const nat = await getImageDimensions(imgData);
        const maxImgH = pageH - margin * 2 - 24;
        const { w: imgW, h: imgH } = fitDimensions(nat.width, nat.height, maxW, maxImgH);
        ensureSpace(imgH + 24);
        y += 6;
        const xCentered = margin + (maxW - imgW) / 2;
        doc.addImage(imgData, out.mimeType === "image/jpeg" ? "JPEG" : "PNG", xCentered, y, imgW, imgH);
        y += imgH + 18;
      }
    }
  }

  // Custom Added Notes & Screenshots
  for (const blk of customBlocks) {
    if (blk.kind === "note" && blk.text?.trim()) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10.5);
      doc.setTextColor(15, 23, 42);
      ensureSpace(26);
      doc.text(blk.title || "Note", margin, y);
      y += 14;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9.5);
      const lines = doc.splitTextToSize(blk.text, maxW);
      ensureSpace(lines.length * 13 + 8);
      doc.text(lines, margin, y);
      y += lines.length * 13 + 10;
    } else if (blk.kind === "image" && blk.imageDataUrl) {
      const nat = await getImageDimensions(blk.imageDataUrl);
      const maxImgH = pageH - margin * 2 - 36;
      const { w: imgW, h: imgH } = fitDimensions(nat.width, nat.height, maxW, maxImgH);
      ensureSpace(imgH + 34);
      y += 6;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      doc.setTextColor(51, 65, 85);
      doc.text(blk.title || "Attached Screenshot", margin, y);
      y += 14;
      const fmt = blk.imageDataUrl.includes("image/jpeg") ? "JPEG" : "PNG";
      const xCentered = margin + (maxW - imgW) / 2;
      doc.addImage(blk.imageDataUrl, fmt, xCentered, y, imgW, imgH);
      y += imgH + 18;
    }
  }

  return doc.output("blob");
}

// 2. HTML (Standalone, Clean, Zero Watermark)
export function toHtmlString(
  notebooks: LoadedNotebook[],
  customBlocks: CustomBlock[],
  opts: ConvertOptions
): string {
  const cells = getFilteredCells(notebooks, opts);
  const parts: string[] = [];

  if (opts.cover.enabled && opts.cover.title.trim()) {
    const meta = [opts.cover.authorName, opts.cover.idNumber, opts.cover.subject, opts.cover.date]
      .filter((v) => v.trim())
      .join(" · ");
    parts.push(`<header class="cover"><h1>${escapeHtml(opts.cover.title)}</h1><p>${escapeHtml(meta)}</p></header>`);
  }

  for (const cell of cells) {
    if (cell.cellType === "markdown") {
      parts.push(`<div class="md">${marked.parse(cell.source) as string}</div>`);
      continue;
    }
    if (cell.cellType === "code" && opts.includeCode) {
      const lbl = opts.showCellNumbers ? `<div class="lbl">In [${cell.executionCount ?? " "}]:</div>` : "";
      parts.push(`<div class="code-wrap">${lbl}<pre><code>${escapeHtml(cell.source)}</code></pre></div>`);
    }
    for (const out of filterCellOutputs(cell.outputs, opts)) {
      if ((out.kind === "text" || out.kind === "error") && out.text) {
        parts.push(`<pre class="out ${out.kind === "error" ? "err" : ""}">${escapeHtml(out.text)}</pre>`);
      } else if (out.kind === "image" && out.imageBase64) {
        parts.push(`<div class="img-wrap"><img src="data:${out.mimeType ?? "image/png"};base64,${out.imageBase64}" alt="Output Plot" /></div>`);
      }
    }
  }

  for (const blk of customBlocks) {
    if (blk.kind === "note" && blk.text?.trim()) {
      parts.push(`<div class="note"><h3>${escapeHtml(blk.title)}</h3><p>${escapeHtml(blk.text)}</p></div>`);
    } else if (blk.kind === "image" && blk.imageDataUrl) {
      parts.push(`<div class="img-wrap"><p><strong>${escapeHtml(blk.title)}</strong></p><img src="${blk.imageDataUrl}" alt="${escapeHtml(blk.title)}" /></div>`);
    }
  }

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8" /><title>${escapeHtml(opts.cover.title || "Notebook Export")}</title>
<style>
  body{font-family:system-ui,-apple-system,sans-serif;max-width:860px;margin:32px auto;padding:0 20px;color:#0f172a;line-height:1.6}
  .cover{background:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;padding:18px 22px;margin-bottom:24px}
  .cover h1{margin:0 0 6px;font-size:22px}.cover p{margin:0;color:#475569;font-size:13px}
  .lbl{font-family:monospace;font-size:12px;color:#64748b;margin-bottom:4px}
  pre{background:#f1f5f9;padding:12px 14px;border-radius:8px;overflow-x:auto;font-size:13px}
  .out{background:#fff;border:1px solid #e2e8f0;color:#334155}.err{border-color:#fca5a5;color:#b91c1c}
  .img-wrap{margin:18px 0;padding:12px;background:#f8fafc;border-radius:10px;border:1px solid #e2e8f0;text-align:center}
  .img-wrap img{max-width:100%;height:auto;border-radius:6px}
  .note{background:#f8fafc;border-left:4px solid #4f46e5;padding:10px 14px;margin:14px 0}
</style></head><body>${parts.join("\n")}</body></html>`;
}

// 3. Markdown (.md)
export function toMarkdownString(
  notebooks: LoadedNotebook[],
  customBlocks: CustomBlock[],
  opts: ConvertOptions
): string {
  const lines: string[] = [];
  if (opts.cover.enabled && opts.cover.title.trim()) {
    lines.push(`# ${opts.cover.title}`, "");
    const meta = [opts.cover.authorName, opts.cover.idNumber, opts.cover.subject, opts.cover.date].filter(Boolean).join(" | ");
    if (meta) lines.push(`> ${meta}`, "");
  }
  for (const cell of getFilteredCells(notebooks, opts)) {
    if (cell.cellType === "markdown") {
      lines.push(cell.source, "");
      continue;
    }
    if (cell.cellType === "code" && opts.includeCode) {
      lines.push("```python", cell.source, "```", "");
    }
    for (const out of filterCellOutputs(cell.outputs, opts)) {
      if ((out.kind === "text" || out.kind === "error") && out.text) {
        lines.push("```text", out.text, "```", "");
      } else if (out.kind === "image" && out.imageBase64) {
        lines.push(`![output](data:${out.mimeType ?? "image/png"};base64,${out.imageBase64})`, "");
      }
    }
  }
  for (const blk of customBlocks) {
    if (blk.kind === "note" && blk.text?.trim()) lines.push(`### ${blk.title}`, "", blk.text, "");
    if (blk.kind === "image" && blk.imageDataUrl) lines.push(`![${blk.title}](${blk.imageDataUrl})`, "");
  }
  return lines.join("\n");
}

// 4. Python (.py)
export function toPythonString(notebooks: LoadedNotebook[], opts: ConvertOptions): string {
  const lines: string[] = [];
  for (const cell of getFilteredCells(notebooks, opts)) {
    if (cell.cellType === "markdown") {
      lines.push(
        ...cell.source.split(/\r?\n/).map((l) => `# ${l}`),
        ""
      );
    } else if (cell.cellType === "code") {
      lines.push(cell.source, "");
    }
  }
  return lines.join("\n");
}

// 5. LaTeX (.tex)
export function toLatexString(
  notebooks: LoadedNotebook[],
  customBlocks: CustomBlock[],
  opts: ConvertOptions
): string {
  const esc = (s: string) => s.replace(/([\\{}#$%&_])/g, "\\$1");
  const body: string[] = [
    "\\documentclass{article}",
    "\\usepackage[utf8]{inputenc}",
    "\\usepackage{listings}",
    "\\begin{document}",
  ];
  if (opts.cover.enabled && opts.cover.title.trim()) {
    body.push(`\\title{${esc(opts.cover.title)}}`);
    body.push(`\\author{${esc(opts.cover.authorName || "Author")}}`);
    body.push("\\maketitle");
  }
  for (const cell of getFilteredCells(notebooks, opts)) {
    if (cell.cellType === "markdown") {
      body.push(esc(cell.source), "");
    } else if (cell.cellType === "code" && opts.includeCode) {
      body.push("\\begin{lstlisting}", cell.source, "\\end{lstlisting}", "");
    }
    for (const out of filterCellOutputs(cell.outputs, opts)) {
      if ((out.kind === "text" || out.kind === "error") && out.text) {
        body.push("\\begin{verbatim}", out.text, "\\end{verbatim}", "");
      }
    }
  }
  for (const blk of customBlocks) {
    if (blk.kind === "note" && blk.text?.trim()) body.push(`\\subsection*{${esc(blk.title)}}`, esc(blk.text), "");
  }
  body.push("\\end{document}");
  return body.join("\n");
}

// 6. Word (.docx)
export async function toDocxBlob(
  notebooks: LoadedNotebook[],
  customBlocks: CustomBlock[],
  opts: ConvertOptions
): Promise<Blob> {
  const children: Paragraph[] = [];

  if (opts.cover.enabled && opts.cover.title.trim()) {
    children.push(new Paragraph({ text: opts.cover.title, heading: HeadingLevel.TITLE }));
    const meta = [opts.cover.authorName, opts.cover.idNumber, opts.cover.subject, opts.cover.date].filter(Boolean).join(" • ");
    if (meta) children.push(new Paragraph({ children: [new TextRun({ text: meta, italics: true, color: "475569" })] }));
  }

  for (const cell of getFilteredCells(notebooks, opts)) {
    if (cell.cellType === "markdown") {
      children.push(new Paragraph({ text: cell.source.replace(/^#+\s*/gm, "") }));
      continue;
    }
    if (cell.cellType === "code" && opts.includeCode) {
      children.push(
        new Paragraph({
          children: [new TextRun({ text: cell.source, font: "Courier New", size: 19 })],
        })
      );
    }
    for (const out of filterCellOutputs(cell.outputs, opts)) {
      if ((out.kind === "text" || out.kind === "error") && out.text) {
        children.push(
          new Paragraph({
            children: [new TextRun({ text: out.text, font: "Courier New", size: 18, color: "334155" })],
          })
        );
      } else if (out.kind === "image" && out.imageBase64) {
        const dataUrl = `data:${out.mimeType ?? "image/png"};base64,${out.imageBase64}`;
        const nat = await getImageDimensions(dataUrl);
        const { w, h } = fitDimensions(nat.width, nat.height, 540, 660);
        children.push(
          new Paragraph({
            spacing: { before: 160, after: 160 },
            children: [
              new ImageRun({
                data: base64ToUint8Array(out.imageBase64),
                transformation: { width: w, height: h },
                type: out.mimeType === "image/jpeg" ? "jpg" : "png",
              }),
            ],
          })
        );
      }
    }
  }

  for (const blk of customBlocks) {
    if (blk.kind === "note" && blk.text?.trim()) {
      children.push(new Paragraph({ text: blk.title, heading: HeadingLevel.HEADING_2 }));
      children.push(new Paragraph({ text: blk.text }));
    } else if (blk.kind === "image" && blk.imageDataUrl) {
      const bytes = await dataUrlToUint8Array(blk.imageDataUrl);
      const nat = await getImageDimensions(blk.imageDataUrl);
      const { w, h } = fitDimensions(nat.width, nat.height, 540, 660);
      children.push(
        new Paragraph({
          spacing: { before: 160, after: 160 },
          children: [
            new ImageRun({
              data: bytes,
              transformation: { width: w, height: h },
              type: blk.imageDataUrl.includes("image/jpeg") ? "jpg" : "png",
            }),
          ],
        })
      );
    }
  }

  const doc = new Document({ sections: [{ children }] });
  return Packer.toBlob(doc);
}

export async function convertNotebooks(
  notebooks: LoadedNotebook[],
  customBlocks: CustomBlock[],
  opts: ConvertOptions,
  outputBaseName?: string
): Promise<ConvertedOutput> {
  const stem = baseName(outputBaseName ?? notebooks[0]?.fileName ?? "notebook");
  const fmt: ConvertFormat = opts.format;

  if (fmt === "pdf") {
    const blob = await toPdfBlob(notebooks, customBlocks, opts, `${stem}.pdf`);
    return { blob, fileName: `${stem}.pdf`, mimeType: "application/pdf" };
  }
  if (fmt === "html") {
    const html = toHtmlString(notebooks, customBlocks, opts);
    return { blob: new Blob([html], { type: "text/html;charset=utf-8" }), fileName: `${stem}.html`, mimeType: "text/html" };
  }
  if (fmt === "md") {
    const md = toMarkdownString(notebooks, customBlocks, opts);
    return { blob: new Blob([md], { type: "text/markdown;charset=utf-8" }), fileName: `${stem}.md`, mimeType: "text/markdown" };
  }
  if (fmt === "py") {
    const py = toPythonString(notebooks, opts);
    return { blob: new Blob([py], { type: "text/x-python;charset=utf-8" }), fileName: `${stem}.py`, mimeType: "text/x-python" };
  }
  if (fmt === "tex") {
    const tex = toLatexString(notebooks, customBlocks, opts);
    return { blob: new Blob([tex], { type: "application/x-tex;charset=utf-8" }), fileName: `${stem}.tex`, mimeType: "application/x-tex" };
  }
  const docxBlob = await toDocxBlob(notebooks, customBlocks, opts);
  return {
    blob: docxBlob,
    fileName: `${stem}.docx`,
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  };
}

export async function batchConvertToZip(
  notebooks: LoadedNotebook[],
  customBlocks: CustomBlock[],
  opts: ConvertOptions
): Promise<ConvertedOutput> {
  const zip = new JSZip();
  for (const nb of notebooks) {
    const single = await convertNotebooks([nb], customBlocks, opts, nb.fileName);
    zip.file(single.fileName, single.blob);
  }
  const blob = await zip.generateAsync({ type: "blob" });
  return { blob, fileName: "ToolMint_Batch.zip", mimeType: "application/zip" };
}
