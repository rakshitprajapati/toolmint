import type {
  CellOutput,
  ConvertOptions,
  LoadedNotebook,
  NotebookCell,
  ParsedCell,
  ParsedOutput,
} from "../types/notebook";

const ANSI_REGEX = /\x1B\[[0-?]*[ -/]*[@-~]/g;

export function stripAnsi(text: string): string {
  return text.replace(ANSI_REGEX, "");
}

function joinSource(src: string | string[] | undefined): string {
  if (!src) return "";
  return Array.isArray(src) ? src.join("") : src;
}

function isPipOrSetupCode(source: string): boolean {
  const lines = source
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith("#"));
  if (lines.length === 0) return false;
  return lines.every(
    (l) =>
      l.startsWith("!pip ") ||
      l.startsWith("%pip ") ||
      l.startsWith("!apt-get ") ||
      l.startsWith("from google.colab import") ||
      l.startsWith("drive.mount(") ||
      l.startsWith("print('Environment ready")
  );
}

function parseOutputs(rawOutputs: CellOutput[] | undefined): ParsedOutput[] {
  if (!rawOutputs || !Array.isArray(rawOutputs)) return [];
  const parsed: ParsedOutput[] = [];

  for (const out of rawOutputs) {
    if (out.output_type === "stream") {
      const text = stripAnsi(joinSource(out.text));
      if (text.trim()) {
        parsed.push({
          kind: "text",
          isStderr: out.name === "stderr",
          text,
        });
      }
    } else if (out.output_type === "error") {
      const tb = out.traceback ? stripAnsi(out.traceback.join("\n")) : `${out.ename ?? "Error"}: ${out.evalue ?? ""}`;
      parsed.push({
        kind: "error",
        isStderr: true,
        text: tb,
      });
    } else if (out.output_type === "display_data" || out.output_type === "execute_result") {
      const data = out.data ?? {};
      if (data["image/png"]) {
        const b64 = joinSource(data["image/png"]).replace(/\s+/g, "");
        parsed.push({ kind: "image", imageBase64: b64, mimeType: "image/png" });
      } else if (data["image/jpeg"]) {
        const b64 = joinSource(data["image/jpeg"]).replace(/\s+/g, "");
        parsed.push({ kind: "image", imageBase64: b64, mimeType: "image/jpeg" });
      } else if (data["text/plain"]) {
        const txt = stripAnsi(joinSource(data["text/plain"]));
        if (txt.trim()) parsed.push({ kind: "text", text: txt });
      }
    }
  }
  return parsed;
}

export function parseNotebookJson(json: unknown, fileName: string): LoadedNotebook {
  const nb = json as { cells?: NotebookCell[] };
  if (!nb || !Array.isArray(nb.cells)) {
    throw new Error(`"${fileName}" is not a valid .ipynb notebook (missing cells array).`);
  }

  const cells: ParsedCell[] = nb.cells.map((cell, idx) => {
    const source = joinSource(cell.source);
    return {
      id: cell.id ?? `${fileName}-cell-${idx}`,
      index: idx + 1,
      notebookName: fileName,
      cellType: cell.cell_type ?? "code",
      source,
      executionCount: cell.execution_count ?? null,
      isPipOrSetup: cell.cell_type === "code" && isPipOrSetupCode(source),
      outputs: parseOutputs(cell.outputs),
      selected: true,
    };
  });

  return {
    id: `${fileName}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    fileName,
    cells,
  };
}

export function trimLines(text: string, maxLines: number): string {
  if (!maxLines || maxLines <= 0) return text;
  const lines = text.split(/\r?\n/);
  if (lines.length <= maxLines) return text;
  return `${lines.slice(0, maxLines).join("\n")}\n... [trimmed ${lines.length - maxLines} more lines]`;
}

export function filterCellOutputs(outputs: ParsedOutput[], opts: ConvertOptions): ParsedOutput[] {
  if (!opts.includeOutputs) return [];
  return outputs
    .filter((o) => !(opts.hideWarningsAndErrors && (o.isStderr || o.kind === "error")))
    .map((o) =>
      o.kind === "text" || o.kind === "error"
        ? { ...o, text: trimLines(o.text ?? "", opts.maxOutputLines) }
        : o
    );
}

export function getFilteredCells(notebooks: LoadedNotebook[], opts: ConvertOptions): ParsedCell[] {
  const all = notebooks.flatMap((n) => n.cells);
  return all.filter((cell) => {
    if (!cell.selected) return false;
    if (opts.hidePipCells && cell.isPipOrSetup) return false;
    if (cell.cellType === "code" && !opts.includeCode && (!opts.includeOutputs || cell.outputs.length === 0)) {
      return false;
    }
    return true;
  });
}

export function resolveNotebookUrl(rawUrl: string): string {
  const url = rawUrl.trim();
  // Convert github.com/user/repo/blob/branch/path.ipynb -> raw.githubusercontent.com/user/repo/branch/path.ipynb
  const ghMatch = url.match(/^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/(.+)$/);
  if (ghMatch) {
    return `https://raw.githubusercontent.com/${ghMatch[1]}/${ghMatch[2]}/${ghMatch[3]}`;
  }
  // Convert colab.research.google.com/github/user/repo/blob/branch/path.ipynb -> raw.githubusercontent.com/...
  const colabMatch = url.match(/^https?:\/\/colab\.research\.google\.com\/github\/([^/]+)\/([^/]+)\/blob\/(.+)$/);
  if (colabMatch) {
    return `https://raw.githubusercontent.com/${colabMatch[1]}/${colabMatch[2]}/${colabMatch[3]}`;
  }
  return url;
}

export async function fetchNotebookFromUrl(rawUrl: string): Promise<LoadedNotebook> {
  const resolved = resolveNotebookUrl(rawUrl);
  const res = await fetch(resolved);
  if (!res.ok) {
    throw new Error(`Failed to fetch notebook (${res.status} ${res.statusText}). Make sure the GitHub URL is public.`);
  }
  const json = await res.json();
  const fileName = decodeURIComponent(resolved.split("/").pop() || "imported_notebook.ipynb");
  return parseNotebookJson(json, fileName.endsWith(".ipynb") ? fileName : `${fileName}.ipynb`);
}
