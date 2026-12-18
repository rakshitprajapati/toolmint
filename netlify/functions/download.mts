import { getStore } from "@netlify/blobs";
import type { Config, Context } from "@netlify/functions";

export default async (req: Request, context: Context) => {
  const { id } = context.params;
  if (!id) {
    return new Response(JSON.stringify({ error: "Missing share id" }), { status: 400 });
  }

  const store = getStore("toolmint-shares");
  const url = new URL(req.url);
  const metaOnly = url.searchParams.get("meta") === "1";

  if (metaOnly) {
    const meta = await store.getMetadata(id);
    if (meta === null) {
      return new Response(JSON.stringify({ error: "Link not found" }), { status: 404 });
    }
    return new Response(JSON.stringify(meta.metadata), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }

  const entry = await store.getWithMetadata(id, { type: "arrayBuffer" });
  if (entry === null) {
    return new Response("File not found", { status: 404 });
  }

  const fileName = String(entry.metadata?.fileName ?? "download");
  const mimeType = String(entry.metadata?.mimeType ?? "application/octet-stream");

  return new Response(entry.data as ArrayBuffer, {
    status: 200,
    headers: {
      "Content-Type": mimeType,
      "Content-Disposition": `attachment; filename="${fileName.replace(/"/g, "")}"`,
    },
  });
};

export const config: Config = {
  path: "/api/download/:id",
};
