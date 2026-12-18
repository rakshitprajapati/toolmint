import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  FileCode2,
  ImagePlus,
  Layers,
  Link2,
  Plus,
  QrCode,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type {
  ConvertFormat,
  ConvertOptions,
  CustomBlock,
  LoadedNotebook,
  WorkspaceMode,
} from "./types/notebook";
import {
  fetchNotebookFromUrl,
  filterCellOutputs,
  getFilteredCells,
  parseNotebookJson,
} from "./lib/notebookParser";
import { batchConvertToZip, convertNotebooks } from "./lib/converters";
import { SharePage } from "./components/SharePage";

const ACCENT = "#4f46e5";

const FORMATS: { id: ConvertFormat; label: string }[] = [
  { id: "pdf", label: "PDF" },
  { id: "html", label: "HTML" },
  { id: "md", label: "Markdown" },
  { id: "py", label: "Python .py" },
  { id: "docx", label: "Word .docx" },
  { id: "tex", label: "LaTeX .tex" },
];

export default function App() {
  const shareMatch = window.location.pathname.match(/^\/s\/([a-zA-Z0-9_-]+)/);
  if (shareMatch) {
    return <SharePage shareId={shareMatch[1]} />;
  }

  const [mode, setMode] = useState<WorkspaceMode>("single");
  const [notebooks, setNotebooks] = useState<LoadedNotebook[]>([]);
  const [customBlocks, setCustomBlocks] = useState<CustomBlock[]>([]);
  const [urlInput, setUrlInput] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [opts, setOpts] = useState<ConvertOptions>({
    format: "pdf",
    includeOutputs: true,
    includeCode: true,
    hidePipCells: true,
    hideWarningsAndErrors: true,
    maxOutputLines: 30,
    showCellNumbers: true,
    pageSize: "a4",
    cover: {
      enabled: false,
      title: "",
      authorName: "",
      idNumber: "",
      subject: "",
      date: "",
    },
  });

  const [qrOpen, setQrOpen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [shareUrl, setShareUrl] = useState<string>("");
  const [shareNote, setShareNote] = useState<string>("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [heroFmtIdx, setHeroFmtIdx] = useState(0);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const imgInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = setInterval(() => {
      setHeroFmtIdx((i) => (i + 1) % FORMATS.length);
    }, 2200);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!shareUrl) return;
    QRCode.toDataURL(shareUrl, { width: 220, margin: 1 })
      .then(setQrDataUrl)
      .catch(() => {});
  }, [shareUrl]);

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setErrorMsg(null);
    try {
      const loaded: LoadedNotebook[] = [];
      for (const file of Array.from(fileList)) {
        if (!file.name.toLowerCase().endsWith(".ipynb")) {
          throw new Error(`"${file.name}" is not an .ipynb file.`);
        }
        const text = await file.text();
        loaded.push(parseNotebookJson(JSON.parse(text), file.name));
      }
      if (mode === "single") {
        setNotebooks([loaded[0]]);
      } else {
        setNotebooks((prev) => [...prev, ...loaded]);
      }
      setStatusMsg(`Loaded ${loaded.length} notebook(s).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to parse .ipynb file.");
    }
  };

  const handleFetchUrl = async () => {
    if (!urlInput.trim()) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      const nb = await fetchNotebookFromUrl(urlInput);
      setNotebooks((prev) => (mode === "single" ? [nb] : [...prev, nb]));
      setStatusMsg(`Fetched ${nb.fileName}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "URL fetch failed.");
    } finally {
      setBusy(false);
    }
  };

  const toggleCellSelected = (nbId: string, cellId: string) => {
    setNotebooks((prev) =>
      prev.map((nb) =>
        nb.id !== nbId
          ? nb
          : {
              ...nb,
              cells: nb.cells.map((c) => (c.id === cellId ? { ...c, selected: !c.selected } : c)),
            }
      )
    );
  };

  const addCustomNote = () => {
    setCustomBlocks((prev) => [
      ...prev,
      {
        id: `note-${Date.now()}`,
        kind: "note",
        title: "Additional Note / Conclusion",
        text: "Write your observations, summary, or conclusion here...",
      },
    ]);
  };

  const handleCustomImage = (files: FileList | null) => {
    if (!files || !files[0]) return;
    const file = files[0];
    const reader = new FileReader();
    reader.onload = () => {
      setCustomBlocks((prev) => [
        ...prev,
        {
          id: `img-${Date.now()}`,
          kind: "image",
          title: file.name,
          imageDataUrl: String(reader.result),
        },
      ]);
    };
    reader.readAsDataURL(file);
  };

  const buildOutput = async () => {
    if (mode === "batch") return batchConvertToZip(notebooks, customBlocks, opts);
    if (mode === "merge") {
      return convertNotebooks(notebooks, customBlocks, { ...opts, format: "pdf" }, "Merged_Notebooks.pdf");
    }
    return convertNotebooks(notebooks, customBlocks, opts);
  };

  const handleDownload = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const out = await buildOutput();
      const url = URL.createObjectURL(out.blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = out.fileName;
      a.click();
      URL.revokeObjectURL(url);
      setStatusMsg(`Downloaded ${out.fileName} (Zero Watermark).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Export failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleOpenQrModal = async () => {
    setQrOpen(true);
    setBusy(true);
    setShareNote("");
    try {
      const out = await buildOutput();
      const form = new FormData();
      form.append("file", new File([out.blob], out.fileName, { type: out.mimeType }));
      const res = await fetch("/api/share", { method: "POST", body: form });
      if (!res.ok) throw new Error("Requires Netlify Blobs");
      const data = await res.json();
      setShareUrl(`${window.location.origin}/s/${data.id}`);
      setShareNote("Live QR share link ready! Scan with any phone camera.");
    } catch {
      setShareUrl(`${window.location.origin}/s/local-preview`);
      setShareNote("Local preview: live QR links activate automatically when deployed on Netlify.");
    } finally {
      setBusy(false);
    }
  };

  const filteredCells = getFilteredCells(notebooks, opts);
  const hasContent = notebooks.length > 0 || customBlocks.length > 0;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col relative overflow-x-hidden">
      {/* Dynamic Ambient Background Orbs */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        <div
          className="animate-orb-1 absolute -top-32 left-1/4 w-[420px] h-[420px] rounded-full blur-3xl opacity-20"
          style={{ background: "radial-gradient(circle, #6366f1, transparent 70%)" }}
        />
        <div
          className="animate-orb-2 absolute top-1/3 right-1/5 w-[360px] h-[360px] rounded-full blur-3xl opacity-15"
          style={{ background: "radial-gradient(circle, #06b6d4, transparent 70%)" }}
        />
      </div>

      {/* Redesigned 3-Zone Glass Navbar */}
      <nav className="border-b border-slate-800/80 bg-slate-950/75 backdrop-blur-xl px-6 lg:px-10 py-3.5 sticky top-0 z-20">
        <div className="w-full flex flex-wrap items-center justify-between gap-4">
          {/* Left: Brand Mark + Creator */}
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-cyan-400 p-[1px] shadow-lg shadow-indigo-500/25">
              <div className="w-full h-full rounded-[11px] bg-slate-950/90 flex items-center justify-center">
                <FileCode2 className="w-5 h-5 text-indigo-300" />
              </div>
            </div>
            <div className="leading-tight">
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-lg tracking-tight bg-gradient-to-r from-white via-slate-100 to-indigo-200 bg-clip-text text-transparent">
                  ToolMint
                </span>
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-indigo-500/15 border border-indigo-400/25 text-indigo-300">
                  Studio
                </span>
              </div>
              <div className="text-xs text-slate-400">
                Crafted by{" "}
                <a
                  href="https://kolawadarakshit.netlify.app"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-slate-200 font-medium hover:text-indigo-300 underline decoration-slate-600 underline-offset-2 transition-colors"
                >
                  Kolawada Rakshit
                </a>
              </div>
            </div>
          </div>

          {/* Center: Elevated Segmented Mode Switcher */}
          <div className="flex items-center rounded-2xl border border-slate-800 bg-slate-900/90 p-1 text-sm shadow-inner">
            {(
              [
                ["single", "Single File", FileCode2],
                ["merge", "Merge PDF", Layers],
                ["batch", "Batch .zip", Download],
              ] as const
            ).map(([m, label, Icon]) => {
              const active = mode === m;
              return (
                <button
                  key={m}
                  onClick={() => setMode(m)}
                  className={`px-4 py-1.5 rounded-xl font-medium cursor-pointer transition-all inline-flex items-center gap-1.5 ${
                    active
                      ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/25"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {label}
                </button>
              );
            })}
          </div>

          {/* Right: Quick Upload CTA */}
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => fileInputRef.current?.click()}
              className="px-4 py-2 rounded-xl border border-slate-700/80 bg-slate-900/80 hover:bg-slate-800 text-sm font-semibold text-slate-100 inline-flex items-center gap-2 cursor-pointer transition-all hover:border-indigo-500/50"
            >
              <Upload className="w-4 h-4 text-indigo-400" />
              Upload .ipynb
            </button>
          </div>
        </div>
      </nav>

      {/* Hidden File Inputs */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".ipynb"
        multiple={mode !== "single"}
        className="hidden"
        onChange={(e) => handleFiles(e.target.files)}
      />
      <input
        ref={imgInputRef}
        type="file"
        accept="image/png,image/jpeg"
        className="hidden"
        onChange={(e) => handleCustomImage(e.target.files)}
      />

      {/* STAGE 1: Spacious Landing / Upload View */}
      {!hasContent ? (
        <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 py-12 space-y-10">
          <div className="text-center max-w-2xl space-y-3 animate-fade-in">
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
              Convert <span className="font-mono text-indigo-400">.ipynb</span> to{" "}
              <span
                key={heroFmtIdx}
                className="inline-block animate-fade-in px-3 py-0.5 rounded-xl bg-indigo-500/20 border border-indigo-400/30 text-indigo-300"
              >
                {FORMATS[heroFmtIdx].label}
              </span>{" "}
              cleanly
            </h1>
            <p className="text-base text-slate-400">
              Export to PDF, HTML, Markdown, Python, Word, or LaTeX — with or without outputs, custom cover page, zero watermarks, and instant QR mobile sharing.
            </p>
          </div>

          {/* Large Centered Square-ish Dropzone */}
          <section
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              handleFiles(e.dataTransfer.files);
            }}
            className={`w-full max-w-3xl bg-slate-900/90 border-2 border-dashed rounded-3xl p-10 min-h-[280px] flex flex-col items-center justify-center text-center gap-5 transition-all duration-200 ${
              isDragging ? "scale-[1.01] border-indigo-400 bg-slate-900" : "border-slate-700"
            }`}
          >
            <div
              className={`w-16 h-16 rounded-2xl flex items-center justify-center text-white shadow-lg transition-transform ${
                isDragging ? "scale-110 animate-pulse" : ""
              }`}
              style={{ backgroundColor: ACCENT }}
            >
              <Upload className="w-8 h-8" />
            </div>

            <div className="space-y-1">
              <div className="text-xl font-bold">Drop your .ipynb file(s) here</div>
              <p className="text-sm text-slate-400">
                Supports Jupyter &amp; Google Colab notebooks · Single, Merge, or Batch
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                onClick={() => fileInputRef.current?.click()}
                className="text-sm font-semibold px-6 py-3 rounded-xl text-white cursor-pointer transition-transform active:scale-[0.98]"
                style={{ backgroundColor: ACCENT }}
              >
                Browse .ipynb File(s)
              </button>
            </div>

            <div className="w-full max-w-xl flex items-center gap-2 pt-2">
              <div className="relative flex-1">
                <Link2 className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                <input
                  type="text"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="Or paste public GitHub / Colab .ipynb URL..."
                  className="text-sm pl-10 pr-4 py-3 rounded-xl border border-slate-700 bg-slate-950 w-full focus:outline-none focus:border-indigo-500"
                />
              </div>
              <button
                onClick={handleFetchUrl}
                disabled={busy}
                className="text-sm font-semibold px-5 py-3 rounded-xl border border-slate-700 hover:bg-slate-800 cursor-pointer shrink-0"
              >
                Fetch URL
              </button>
            </div>

            {errorMsg && <div className="text-sm text-rose-400 font-medium">{errorMsg}</div>}
          </section>

          {/* 4 Interactive Quick-Action Feature Cards */}
          <div className="w-full max-w-5xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
            <button
              onClick={() => fileInputRef.current?.click()}
              className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800 hover:border-indigo-500/60 hover:-translate-y-0.5 transition-all text-left space-y-1.5 cursor-pointer"
            >
              <FileCode2 className="w-5 h-5 text-indigo-400" />
              <div className="font-bold text-slate-100">6 Export Formats →</div>
              <div className="text-slate-400 leading-relaxed">Click to upload &amp; convert to PDF, HTML, MD, PY, Word, or LaTeX.</div>
            </button>

            <button
              onClick={() => {
                setOpts((o) => ({ ...o, hidePipCells: true, hideWarningsAndErrors: true, maxOutputLines: 30 }));
                fileInputRef.current?.click();
              }}
              className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800 hover:border-indigo-500/60 hover:-translate-y-0.5 transition-all text-left space-y-1.5 cursor-pointer"
            >
              <SlidersHorizontal className="w-5 h-5 text-indigo-400" />
              <div className="font-bold text-slate-100">Smart Cleanup →</div>
              <div className="text-slate-400 leading-relaxed">Auto-hide !pip &amp; warnings, trim logs, then pick your .ipynb.</div>
            </button>

            <button
              onClick={() => {
                setMode("merge");
                setTimeout(() => fileInputRef.current?.click(), 50);
              }}
              className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800 hover:border-indigo-500/60 hover:-translate-y-0.5 transition-all text-left space-y-1.5 cursor-pointer"
            >
              <Layers className="w-5 h-5 text-indigo-400" />
              <div className="font-bold text-slate-100">Merge &amp; Batch →</div>
              <div className="text-slate-400 leading-relaxed">Switch to Merge mode &amp; select multiple .ipynb files for 1 PDF.</div>
            </button>

            <button
              onClick={() => {
                setShareUrl(`${window.location.origin}/s/demo`);
                setShareNote("Preview of the QR Share Link — upload a file to generate a live link.");
                setQrOpen(true);
              }}
              className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800 hover:border-indigo-500/60 hover:-translate-y-0.5 transition-all text-left space-y-1.5 cursor-pointer"
            >
              <QrCode className="w-5 h-5 text-indigo-400" />
              <div className="font-bold text-slate-100">QR Mobile Share →</div>
              <div className="text-slate-400 leading-relaxed">Preview the 1-tap mobile download card &amp; QR link.</div>
            </button>
          </div>
        </main>
      ) : (
        /* STAGE 2: Spacious Full-Screen Studio Workspace */
        <main className="relative z-10 w-full px-6 lg:px-10 py-5 space-y-5 flex-1 animate-fade-in">
          {/* Top Studio Action Bar */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={() => {
                  setNotebooks([]);
                  setCustomBlocks([]);
                  setStatusMsg(null);
                  setErrorMsg(null);
                }}
                className="px-3.5 py-2 rounded-xl border border-slate-700 hover:bg-slate-800 text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" /> New File
              </button>
              <button
                onClick={() => fileInputRef.current?.click()}
                className="px-3.5 py-2 rounded-xl border border-slate-700 hover:bg-slate-800 text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> {mode === "single" ? "Replace .ipynb" : "Add .ipynb"}
              </button>
              <span className="text-sm text-slate-300 font-mono">
                {notebooks.map((n) => n.fileName).join(" + ")} ({filteredCells.length} cells)
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Format Selector Pills */}
              {mode !== "merge" && (
                <div className="flex flex-wrap rounded-xl border border-slate-700 p-1 bg-slate-950/70 text-sm">
                  {FORMATS.map((f) => (
                    <button
                      key={f.id}
                      onClick={() => setOpts({ ...opts, format: f.id })}
                      className="px-3 py-1.5 rounded-lg font-medium cursor-pointer transition-all"
                      style={
                        opts.format === f.id
                          ? { backgroundColor: ACCENT, color: "#ffffff" }
                          : { color: "#94a3b8" }
                      }
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              )}

              <button
                onClick={handleOpenQrModal}
                disabled={busy}
                className="px-4 py-2.5 rounded-xl border border-slate-700 hover:bg-slate-800 text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <QrCode className="w-4 h-4" /> QR Share
              </button>

              <button
                onClick={handleDownload}
                disabled={busy}
                className="px-5 py-2.5 rounded-xl text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer transition-transform active:scale-[0.98]"
                style={{ backgroundColor: ACCENT }}
              >
                <Download className="w-4 h-4" /> Download
              </button>
            </div>
          </div>

          {(statusMsg || errorMsg) && (
            <div className={`text-sm font-medium ${errorMsg ? "text-rose-400" : "text-emerald-400"}`}>
              {errorMsg || statusMsg}
            </div>
          )}

          {/* Spacious 2-Column Workspace */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Settings Cards (4 cols) */}
            <aside className="lg:col-span-4 space-y-5">
              {/* Filters Card */}
              <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 space-y-3 text-sm">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Output &amp; Cleanup Filters
                </div>
                {(
                  [
                    ["includeOutputs", "Include Outputs (Tables & Plots)"],
                    ["includeCode", "Show Code Cells"],
                    ["hidePipCells", "Hide !pip install / Setup Cells"],
                    ["hideWarningsAndErrors", "Hide Warnings & Errors (stderr)"],
                    ["showCellNumbers", "Show Cell Numbers (In [1])"],
                  ] as const
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="flex items-center justify-between p-3 rounded-xl border border-slate-800 bg-slate-950/60 cursor-pointer"
                  >
                    <span>{label}</span>
                    <input
                      type="checkbox"
                      checked={opts[key]}
                      onChange={(e) => setOpts({ ...opts, [key]: e.target.checked })}
                      className="w-4 h-4"
                    />
                  </label>
                ))}
                <div className="flex items-center justify-between p-3 rounded-xl border border-slate-800 bg-slate-950/60">
                  <span>Trim Long Output Logs</span>
                  <select
                    value={opts.maxOutputLines}
                    onChange={(e) => setOpts({ ...opts, maxOutputLines: Number(e.target.value) })}
                    className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 text-sm"
                  >
                    <option value={0}>Unlimited</option>
                    <option value={30}>30 lines</option>
                    <option value={50}>50 lines</option>
                  </select>
                </div>
                <div className="text-emerald-400 font-semibold pt-1">
                  ✓ 100% Clean Export · Zero Watermark
                </div>
              </div>

              {/* Cover Page Card */}
              <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 space-y-3 text-sm">
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Custom Cover Page
                  </span>
                  <input
                    type="checkbox"
                    checked={opts.cover.enabled}
                    onChange={(e) =>
                      setOpts({ ...opts, cover: { ...opts.cover, enabled: e.target.checked } })
                    }
                    className="w-4 h-4"
                  />
                </label>
                {opts.cover.enabled && (
                  <div className="space-y-2.5 pt-1">
                    <input
                      type="text"
                      value={opts.cover.title}
                      onChange={(e) =>
                        setOpts({ ...opts, cover: { ...opts.cover, title: e.target.value } })
                      }
                      placeholder="Document / Report Title"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-700 bg-slate-950 text-sm"
                    />
                    <div className="grid grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        value={opts.cover.authorName}
                        onChange={(e) =>
                          setOpts({ ...opts, cover: { ...opts.cover, authorName: e.target.value } })
                        }
                        placeholder="Author Name"
                        className="px-3.5 py-2.5 rounded-xl border border-slate-700 bg-slate-950 text-sm"
                      />
                      <input
                        type="text"
                        value={opts.cover.idNumber}
                        onChange={(e) =>
                          setOpts({ ...opts, cover: { ...opts.cover, idNumber: e.target.value } })
                        }
                        placeholder="ID / Roll No."
                        className="px-3.5 py-2.5 rounded-xl border border-slate-700 bg-slate-950 text-sm"
                      />
                      <input
                        type="text"
                        value={opts.cover.subject}
                        onChange={(e) =>
                          setOpts({ ...opts, cover: { ...opts.cover, subject: e.target.value } })
                        }
                        placeholder="Course / Subject"
                        className="px-3.5 py-2.5 rounded-xl border border-slate-700 bg-slate-950 text-sm"
                      />
                      <input
                        type="text"
                        value={opts.cover.date}
                        onChange={(e) =>
                          setOpts({ ...opts, cover: { ...opts.cover, date: e.target.value } })
                        }
                        placeholder="Date"
                        className="px-3.5 py-2.5 rounded-xl border border-slate-700 bg-slate-950 text-sm"
                      />
                    </div>
                  </div>
                )}
              </div>
            </aside>

            {/* Right White Paper Document Canvas (8 cols) */}
            <section className="lg:col-span-8 bg-slate-900/90 border border-slate-800 rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800">
                <span className="text-sm font-bold uppercase tracking-wider text-slate-300">
                  Live Document Preview &amp; Cell Picker
                </span>
                <div className="flex items-center gap-2 text-sm">
                  <button
                    onClick={addCustomNote}
                    className="px-3.5 py-2 rounded-xl border border-slate-700 hover:bg-slate-800 cursor-pointer inline-flex items-center gap-1.5 font-medium"
                  >
                    <Plus className="w-4 h-4" /> Add Note
                  </button>
                  <button
                    onClick={() => imgInputRef.current?.click()}
                    className="px-3.5 py-2 rounded-xl border border-slate-700 hover:bg-slate-800 cursor-pointer inline-flex items-center gap-1.5 font-medium"
                  >
                    <ImagePlus className="w-4 h-4" /> Add Image
                  </button>
                  <button
                    onClick={handleDownload}
                    className="px-4 py-2 rounded-xl text-white font-semibold cursor-pointer inline-flex items-center gap-1.5"
                    style={{ backgroundColor: ACCENT }}
                  >
                    <Sparkles className="w-4 h-4" /> Export
                  </button>
                </div>
              </div>

              <div className="bg-white text-slate-900 rounded-xl border border-slate-200 p-6 space-y-4 max-h-[calc(100vh-250px)] min-h-[520px] overflow-y-auto">
                {opts.cover.enabled && opts.cover.title.trim() && (
                  <div className="p-5 rounded-xl border border-slate-200 bg-slate-50 space-y-1.5">
                    <div className="font-bold text-xl text-slate-900">{opts.cover.title}</div>
                    <div className="text-sm text-slate-600">
                      {[opts.cover.authorName, opts.cover.idNumber, opts.cover.subject, opts.cover.date]
                        .filter(Boolean)
                        .join(" · ") || "Author & Course Details"}
                    </div>
                  </div>
                )}

                {notebooks.map((nb) =>
                  nb.cells.map((cell) => {
                    if (opts.hidePipCells && cell.isPipOrSetup) return null;
                    const outs = filterCellOutputs(cell.outputs, opts);

                    return (
                      <div
                        key={cell.id}
                        className={`p-4 rounded-xl border border-slate-200 bg-white space-y-2.5 transition-opacity ${
                          cell.selected ? "" : "opacity-40"
                        }`}
                      >
                        <label className="flex items-center justify-between cursor-pointer font-mono text-xs text-slate-500">
                          <span>
                            {notebooks.length > 1 ? `${nb.fileName} · ` : ""}
                            {cell.cellType === "markdown"
                              ? "Markdown"
                              : opts.showCellNumbers
                              ? `In [${cell.executionCount ?? " "}]:`
                              : "Code"}
                          </span>
                          <input
                            type="checkbox"
                            checked={cell.selected}
                            onChange={() => toggleCellSelected(nb.id, cell.id)}
                            className="w-4 h-4"
                          />
                        </label>

                        {cell.selected && (cell.cellType === "markdown" || opts.includeCode) && (
                          <pre className="font-mono text-sm whitespace-pre-wrap text-slate-800 bg-slate-50 p-3.5 rounded-lg border border-slate-200">
                            {cell.source}
                          </pre>
                        )}

                        {cell.selected &&
                          outs.map((out, i) =>
                            out.kind === "image" && out.imageBase64 ? (
                              <div
                                key={i}
                                className="my-3 p-3 rounded-xl border border-slate-200 bg-slate-50 flex justify-center"
                              >
                                <img
                                  src={`data:${out.mimeType ?? "image/png"};base64,${out.imageBase64}`}
                                  alt="Cell output plot"
                                  className="w-auto max-w-full max-h-[520px] object-contain rounded-lg"
                                />
                              </div>
                            ) : (
                              <pre
                                key={i}
                                className={`font-mono text-sm whitespace-pre-wrap p-3.5 rounded-lg border ${
                                  out.kind === "error"
                                    ? "border-rose-300 text-rose-700 bg-rose-50"
                                    : "border-slate-200 text-slate-700 bg-white"
                                }`}
                              >
                                {out.text}
                              </pre>
                            )
                          )}
                      </div>
                    );
                  })
                )}

                {customBlocks.map((blk) => (
                  <div key={blk.id} className="p-4 rounded-xl border border-slate-300 bg-slate-50 space-y-2">
                    <div className="flex items-center justify-between">
                      <input
                        type="text"
                        value={blk.title}
                        onChange={(e) =>
                          setCustomBlocks((prev) =>
                            prev.map((b) => (b.id === blk.id ? { ...b, title: e.target.value } : b))
                          )
                        }
                        className="font-bold text-sm bg-transparent border-b border-transparent focus:border-slate-400 focus:outline-none text-slate-900"
                      />
                      <button
                        onClick={() => setCustomBlocks((prev) => prev.filter((b) => b.id !== blk.id))}
                        className="text-xs text-rose-600 cursor-pointer inline-flex items-center gap-1 font-medium"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Remove
                      </button>
                    </div>
                    {blk.kind === "note" ? (
                      <textarea
                        rows={3}
                        value={blk.text}
                        onChange={(e) =>
                          setCustomBlocks((prev) =>
                            prev.map((b) => (b.id === blk.id ? { ...b, text: e.target.value } : b))
                          )
                        }
                        className="w-full p-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-800 focus:outline-none"
                      />
                    ) : (
                      blk.imageDataUrl && (
                        <div className="my-2 p-3 rounded-xl border border-slate-200 bg-white flex justify-center">
                          <img
                            src={blk.imageDataUrl}
                            alt={blk.title}
                            className="w-auto max-w-full max-h-[520px] object-contain rounded-lg"
                          />
                        </div>
                      )
                    )}
                  </div>
                ))}
              </div>
            </section>
          </div>
        </main>
      )}

      {/* QR Share Modal */}
      {qrOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 text-center shadow-2xl animate-fade-in">
            <div className="flex items-center justify-between">
              <span className="font-bold text-base">QR Scanner &amp; Mobile Share</span>
              <button onClick={() => setQrOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-800 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            {qrDataUrl && (
              <img src={qrDataUrl} alt="QR Code" className="w-48 h-48 mx-auto rounded-xl bg-white p-2" />
            )}
            <p className="text-sm text-slate-400">{shareNote || "Generating share link..."}</p>
            {shareUrl && (
              <div className="flex gap-2">
                <input
                  readOnly
                  value={shareUrl}
                  className="text-sm font-mono px-3 py-2 rounded-xl border border-slate-700 bg-slate-950 w-full"
                />
                <button
                  onClick={() => {
                    navigator.clipboard?.writeText(shareUrl);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  }}
                  className="px-3.5 py-2 rounded-xl border border-slate-700 hover:bg-slate-800 cursor-pointer"
                >
                  {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      <footer className="relative z-10 border-t border-slate-800/80 py-4 text-center text-sm text-slate-400">
        Built by{" "}
        <a
          href="https://kolawadarakshit.netlify.app"
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-slate-200 hover:text-indigo-300 underline decoration-slate-600 underline-offset-2 transition-colors"
        >
          Kolawada Rakshit
        </a>{" "}
        · ToolMint Multi-Tool Platform
      </footer>
    </div>
  );
}
