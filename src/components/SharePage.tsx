import { useEffect, useState } from "react";
import { Download, FileText, Clock, ArrowLeft } from "lucide-react";

interface ShareMeta {
  fileName: string;
  mimeType: string;
  size: string;
  expiresAt: string;
}

export function SharePage({ shareId }: { shareId: string }) {
  const [meta, setMeta] = useState<ShareMeta | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/download/${encodeURIComponent(shareId)}?meta=1`)
      .then(async (res) => {
        if (!res.ok) throw new Error("This share link has expired or does not exist.");
        return res.json();
      })
      .then((data) => setMeta(data))
      .catch((err) => setError(err instanceof Error ? err.message : "Unable to load file info."));
  }, [shareId]);

  const formatBytes = (bytesStr: string) => {
    const b = Number(bytesStr || 0);
    if (b < 1024) return `${b} B`;
    if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
    return `${(b / (1024 * 1024)).toFixed(2)} MB`;
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-5 text-center shadow-xl">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-800 text-xs text-slate-300">
          <span className="font-bold text-indigo-400">ToolMint</span>
          <span>·</span>
          <span>Mobile Share</span>
        </div>

        {error ? (
          <div className="space-y-3 py-4">
            <p className="text-sm text-rose-400">{error}</p>
            <a
              href="/"
              className="inline-flex items-center gap-1.5 text-xs text-indigo-400 hover:underline"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Open ToolMint Converter
            </a>
          </div>
        ) : !meta ? (
          <div className="py-8 text-sm text-slate-400">Loading shared file...</div>
        ) : (
          <div className="space-y-4">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center">
              <FileText className="w-7 h-7 text-indigo-400" />
            </div>
            <div>
              <h1 className="text-base font-bold break-all">{meta.fileName}</h1>
              <p className="text-xs text-slate-400 mt-1 flex items-center justify-center gap-2">
                <span>{formatBytes(meta.size)}</span>
                <span>·</span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3 h-3" /> Persistent link
                </span>
              </p>
            </div>
            <a
              href={`/api/download/${encodeURIComponent(shareId)}`}
              className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold flex items-center justify-center gap-2 transition"
            >
              <Download className="w-4 h-4" /> 1-Tap Download
            </a>
          </div>
        )}

        <div className="pt-3 border-t border-slate-800 text-xs text-slate-400">
          Powered by <span className="text-slate-200 font-semibold">ToolMint</span> · Created by{" "}
          <a
            href="https://kolawadarakshit.netlify.app"
            target="_blank"
            rel="noopener noreferrer"
            className="text-slate-200 font-semibold hover:text-indigo-300 underline decoration-slate-600 underline-offset-2"
          >
            Kolawada Rakshit
          </a>
        </div>
      </div>
    </div>
  );
}
