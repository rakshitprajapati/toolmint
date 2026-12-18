export type ConvertFormat = "pdf" | "html" | "md" | "py" | "docx" | "tex";
export type WorkspaceMode = "single" | "merge" | "batch";

export interface CellOutput {
  output_type: "stream" | "execute_result" | "display_data" | "error";
  name?: string;
  text?: string | string[];
  data?: Record<string, string | string[]>;
  ename?: string;
  evalue?: string;
  traceback?: string[];
}

export interface NotebookCell {
  id?: string;
  cell_type: "code" | "markdown" | "raw";
  source: string | string[];
  execution_count?: number | null;
  outputs?: CellOutput[];
}

export interface ParsedOutput {
  kind: "text" | "error" | "image" | "html";
  isStderr?: boolean;
  text?: string;
  imageBase64?: string;
  mimeType?: string;
}

export interface ParsedCell {
  id: string;
  index: number;
  notebookName: string;
  cellType: "code" | "markdown" | "raw";
  source: string;
  executionCount: number | null;
  isPipOrSetup: boolean;
  outputs: ParsedOutput[];
  selected: boolean;
}

export interface CustomBlock {
  id: string;
  kind: "note" | "image";
  title: string;
  text?: string;
  imageDataUrl?: string;
}

export interface LoadedNotebook {
  id: string;
  fileName: string;
  cells: ParsedCell[];
}

export interface CoverHeader {
  enabled: boolean;
  title: string;
  authorName: string;
  idNumber: string;
  subject: string;
  date: string;
}

export interface ConvertOptions {
  format: ConvertFormat;
  includeOutputs: boolean;
  includeCode: boolean;
  hidePipCells: boolean;
  hideWarningsAndErrors: boolean;
  maxOutputLines: number;
  showCellNumbers: boolean;
  pageSize: "a4" | "letter";
  cover: CoverHeader;
}
