import { z } from "zod";
import { Router } from "express";
import { upsertShelfSchema } from "@starter/shared/validators/community";
import { getAuth, requireAuth } from "../middleware/auth";
import { jsonBody } from "../middleware/body";
import { requireTrustedOrigin } from "../middleware/origin";
import {
  getUserShelves,
  removeShelfItem,
  upsertShelf,
} from "../services/community.service";

const bookIdParamSchema = z.string().trim().min(1).max(128);

export const shelvesRouter = Router();

shelvesRouter.use(requireAuth);

shelvesRouter.get("/", async (req, res) => {
  const shelves = await getUserShelves(getAuth(req).user.id);
  res.json({ data: shelves });
});

shelvesRouter.post("/", requireTrustedOrigin, jsonBody, async (req, res) => {
  const input = upsertShelfSchema.parse(req.body);
  const shelf = await upsertShelf(getAuth(req).user.id, input);
  res.status(200).json({ data: shelf });
});

shelvesRouter.delete("/:bookId", requireTrustedOrigin, async (req, res) => {
  const bookId = bookIdParamSchema.parse(req.params.bookId);
  const result = await removeShelfItem(getAuth(req).user.id, bookId);
  res.status(200).json({ data: result });
});
