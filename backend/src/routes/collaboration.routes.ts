import { Router } from "express";
import multer from "multer";
import { addCommentController, addPhotoController, getPhotoController } from "../controllers/collaboration.controller.js";
import { requireAuth } from "../middlewares/auth.middleware.js";
import { requireRoles } from "../middlewares/rbac.middleware.js";
import { validateBody, validateParams } from "../middlewares/validate.middleware.js";
import { commentSchema, photoUploadSchema, workOrderIdSchema, workOrderPhotoParamsSchema } from "../schemas/collaboration.schema.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/ApiError.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_request, file, callback) => {
    if (["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) {
      callback(null, true);
      return;
    }
    callback(new ApiError(400, "Tipo de archivo no permitido"));
  }
});

export const collaborationRouter = Router();

collaborationRouter.use(requireAuth);
collaborationRouter.post("/:id/comments",
  requireRoles("JEFE", "SUPERVISOR", "TECNICO"),
  validateParams(workOrderIdSchema),
  validateBody(commentSchema),
  asyncHandler(addCommentController)
);
collaborationRouter.post("/:id/photos",
  requireRoles("JEFE", "SUPERVISOR", "TECNICO"),
  validateParams(workOrderIdSchema),
  upload.single("photo"),
  validateBody(photoUploadSchema),
  asyncHandler(addPhotoController)
);
collaborationRouter.get("/:id/photos/:photoId",
  validateParams(workOrderPhotoParamsSchema),
  asyncHandler(getPhotoController)
);
