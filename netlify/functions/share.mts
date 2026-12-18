import { getStore } from "@netlify/blobs";
import type { Config, Context } from "@netlify/functions";

export default async (req: Request, _context: Context) => {
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405 });
  }

  try {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return new Response(JSON.stringify({ error: "Missing file field" }), { status: 400 });
    }

    const id = crypto.randomUUID().slice(0, 8);
    const store = getStore("toolmint-shares");

    await store.set(id, await file.arrayBuffer(), {
      metadata: {
        fileName: file.name || "export.pdf",
        mimeType: file.type || "application/octet-stream",
        size: String(file.size),
        createdAt: String(Date.now()),
      },
    });

    return new Response(
      JSON.stringify({
        id,
        fileName: file.name,
        size: file.size,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Share failed" }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
};

export const config: Config = {
  path: "/api/share",
};
