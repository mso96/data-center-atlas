import { openRepository } from "@/data";
import { contentTypes, formats, isDatasetId, loadDataset, toCsv, toJson, type DownloadFormat } from "@/data/downloads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** /data/downloads/<dataset>.csv or .json. Read-only: bundled snapshots, plus the visible facilities for the facilities list. */
export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const match = /^([a-z-]+)\.([a-z]+)$/.exec(file);
  const id = match?.[1] ?? "", format = (match?.[2] ?? "") as DownloadFormat;
  if (!isDatasetId(id) || !formats.includes(format)) return new Response("Dataset not found", { status: 404 });
  const context = openRepository();
  try {
    const dataset = await loadDataset(id, context.repository);
    const body = format === "csv" ? toCsv(dataset.rows) : toJson(dataset);
    return new Response(body, {
      headers: {
        "Content-Type": contentTypes[format],
        "Content-Disposition": `attachment; filename="data-center-atlas-${id}.${format}"`,
        "Cache-Control": "public, max-age=3600",
      },
    });
  } finally { context.close(); }
}
