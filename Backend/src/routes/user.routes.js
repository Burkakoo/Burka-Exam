import { Router } from "express";
import {
  listUsers,
  updateUserRole,
  updateUserStatus,
  updateUserEmail,
  deleteUser,
  createStaffUser
} from "../controllers/user.controller.js";
import { requireAuth, requireRole } from "../middleware/auth.middleware.js";
import { validateObjectId } from "../middleware/validateObjectId.middleware.js";

const router = Router();

router.use(requireAuth, requireRole("admin"));

router.get("/", listUsers);
router.post("/", createStaffUser);
router.patch("/:id/role", validateObjectId("id"), updateUserRole);
router.patch("/:id/status", validateObjectId("id"), updateUserStatus);
router.patch("/:id/email", validateObjectId("id"), updateUserEmail);
router.delete("/:id", validateObjectId("id"), deleteUser);

export default router;
