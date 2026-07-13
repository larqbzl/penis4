import { Router, type IRouter } from "express";
import { execFile } from "node:child_process";
import path from "node:path";
import fs from "node:fs";

const router: IRouter = Router();

// Thin wrapper, same convention as pipeline.ts: never reimplements
// generation logic, only (a) writes the uploaded prompts file, (b) shells
// out to the Python job controller, (c) reports its JSON status back.
const REPO_ROOT = path.resolve(import.meta.dirname, "../../../");
const PIPELINE_DIR = path.join(REPO_ROOT, "video-pipeline");
const IMAGE_GEN_ORCHESTRATOR = path.join(PIPELINE_DIR, "webapp", "image_gen_orchestrator.py");
const PYTHON = path.join(REPO_ROOT, ".pythonlibs", "bin", "python3");
const PROMPTS_PATH = path.join(PIPELINE_DIR, "input", "image_prompts.txt");

function runController(args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(
      PYTHON,
      [IMAGE_GEN_ORCHESTRATOR, ...args],
      { cwd: PIPELINE_DIR, maxBuffer: 20 * 1024 * 1024 },
      (err, stdout, stderr) => {
        resolve({ code: err && "code" in err && typeof err.code === "number" ? err.code : 0, stdout, stderr });
      },
    );
  });
}

// GET /api/image-gen/status
// Returns { running, summary: {total, completed, failed, processing, pending,
// total_cost_usd}, entries: [...manifest rows...], error }
router.get("/image-gen/status", async (_req, res) => {
  const { stdout, stderr } = await runController(["--status"]);
  try {
    res.json(JSON.parse(stdout));
  } catch {
    res.status(500).json({ error: "controller returned invalid output", detail: stderr || stdout });
  }
});

// Image generation (stage 7) is started only as part of the unified "Run
// Pipeline" flow now (POST /pipeline/run / /pipeline/run-from), which writes
// this same PROMPTS_PATH and drives stage 7 with its own stop-flag support.
// This route group keeps only the read-only endpoints the Картинки tab needs
// to show references, the editable prompt list, and live per-prompt status.

// GET /api/image-gen/prompts
// Returns the raw text of the last-uploaded prompts file, so the UI can
// show what's currently loaded.
router.get("/image-gen/prompts", (_req, res) => {
  const text = fs.existsSync(PROMPTS_PATH) ? fs.readFileSync(PROMPTS_PATH, "utf-8") : "";
  res.json({ text });
});

// GET /api/image-gen/preview/:index
// Streams a completed image's bytes for the per-prompt status table's
// thumbnail preview.
router.get("/image-gen/preview/:index", (req, res) => {
  const idx = Number.parseInt(req.params.index, 10);
  if (!Number.isFinite(idx) || idx < 1) {
    res.status(400).json({ error: "Invalid index" });
    return;
  }
  const stageDir = path.join(PIPELINE_DIR, "stage_7_images_raw");
  const candidates = ["jpg", "jpeg", "png", "webp"].map((ext) =>
    path.join(stageDir, `image_${String(idx).padStart(4, "0")}.${ext}`),
  );
  const match = candidates.find((p) => fs.existsSync(p));
  if (!match) {
    res.status(404).json({ error: "Изображение ещё не готово" });
    return;
  }
  res.sendFile(match);
});

export default router;
