import { Router, type IRouter, type Request, type Response } from "express";
import fs from "node:fs";
import path from "node:path";
import multer from "multer";

import { ObjectStorageService } from "../lib/objectStorage";

const router: IRouter = Router();
const objectStorageService = new ObjectStorageService();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });

// Built with esbuild into artifacts/api-server/dist/index.mjs — see pipeline.ts
// for the same import.meta.dirname -> repo-root resolution convention.
const REPO_ROOT = path.resolve(import.meta.dirname, "../../../");
const REFERENCES_FILE = path.join(REPO_ROOT, "video-pipeline", "webapp", "references.json");

// The 3 fixed style-reference slots stage 7 sends to Atlas Cloud, in order:
// [master_scene, character, typography]. See video-pipeline/lib/references.py.
const SLOTS = ["master_scene", "character", "typography"] as const;
type Slot = (typeof SLOTS)[number];

interface ReferenceRecord {
  url: string;
  objectPath: string;
  originalName: string;
  uploadedAt: string;
}

function readReferences(): Partial<Record<Slot, ReferenceRecord>> {
  try {
    if (fs.existsSync(REFERENCES_FILE)) {
      return JSON.parse(fs.readFileSync(REFERENCES_FILE, "utf-8"));
    }
  } catch {
    // corrupted file — treat as empty
  }
  return {};
}

function writeReferences(data: Partial<Record<Slot, ReferenceRecord>>): void {
  fs.mkdirSync(path.dirname(REFERENCES_FILE), { recursive: true });
  fs.writeFileSync(REFERENCES_FILE, JSON.stringify(data, null, 2), "utf-8");
}

// Builds an absolute, internet-reachable URL: Atlas Cloud (an external
// service) must be able to fetch this image itself, so a relative /api/...
// path is not enough. The request's own host is the public Replit domain
// the browser used to reach us, which is exactly the domain external
// services can reach too (no artifact base-path prefixing needed here —
// this route is served directly by the API server, whose previewPath is
// already "/api").
function absoluteUrlFor(req: Request, relativePath: string): string {
  // req.protocol always reports "http" here (the proxy terminates TLS and
  // forwards plain HTTP to the container) — trust the forwarded-proto
  // header when present and otherwise default to https, since Replit's
  // externally reachable domain is always https. Using "http" here would
  // produce a URL Atlas Cloud cannot actually fetch.
  const proto = (req.get("x-forwarded-proto") || "https").split(",")[0].trim();
  return `${proto}://${req.get("host")}${relativePath}`;
}

// GET /api/references
// Returns the current upload state (URLs, not the image bytes) for all 3 slots.
router.get("/references", (_req: Request, res: Response) => {
  res.json({ references: readReferences() });
});

// POST /api/references/:slot  (multipart/form-data, field name "file")
router.post(
  "/references/:slot",
  upload.single("file"),
  async (req: Request, res: Response) => {
    const slot = req.params.slot as Slot;
    if (!SLOTS.includes(slot)) {
      res.status(400).json({ error: `Неизвестный слот: ${slot}. Ожидается один из: ${SLOTS.join(", ")}` });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: "Файл не получен" });
      return;
    }

    try {
      const uploadURL = await objectStorageService.getObjectEntityUploadURL();
      const putResp = await fetch(uploadURL, {
        method: "PUT",
        headers: { "Content-Type": req.file.mimetype || "application/octet-stream" },
        body: req.file.buffer,
      });
      if (!putResp.ok) {
        throw new Error(`Object storage PUT failed: ${putResp.status}`);
      }

      const objectPath = objectStorageService.normalizeObjectEntityPath(uploadURL);
      await objectStorageService.trySetObjectEntityAclPolicy(uploadURL, {
        owner: "video-pipeline",
        visibility: "public",
      });

      const relativeServePath = `/api/storage${objectPath}`;
      const record: ReferenceRecord = {
        url: absoluteUrlFor(req, relativeServePath),
        objectPath,
        originalName: req.file.originalname,
        uploadedAt: new Date().toISOString(),
      };

      const current = readReferences();
      current[slot] = record;
      writeReferences(current);

      res.json({ ok: true, slot, reference: record });
    } catch (error) {
      req.log.error({ err: error }, "Error uploading reference image");
      res.status(500).json({ error: "Не удалось загрузить референс" });
    }
  },
);

// DELETE /api/references/:slot — clears an uploaded reference so the slot
// is empty again (and is omitted from the Atlas Cloud `images` list).
router.delete("/references/:slot", (req: Request, res: Response) => {
  const slot = req.params.slot as Slot;
  if (!SLOTS.includes(slot)) {
    res.status(400).json({ error: `Неизвестный слот: ${slot}. Ожидается один из: ${SLOTS.join(", ")}` });
    return;
  }

  const current = readReferences();
  if (!current[slot]) {
    res.json({ ok: true, slot });
    return;
  }
  delete current[slot];
  writeReferences(current);
  res.json({ ok: true, slot });
});

export default router;
