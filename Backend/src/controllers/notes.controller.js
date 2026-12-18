import mongoose from "mongoose";
import { Note } from "../models/Note.js";
import { LearningProgress } from "../models/LearningProgress.js";
import { SyncChange } from "../models/SyncChange.js";
import {
  deleteNotePdfFromGridFs,
  openNotePdfStream,
  parsePdfUploadPayload,
  sanitizePdfFileName,
  saveNotePdfToGridFs
} from "../services/notePdf.service.js";

export async function listNotes(request, response) {
  try {
    const filter = { status: { $ne: "deleted" } };
    const isStaff = ["admin", "teacher", "content_manager"].includes(request.user?.role);

    if (request.query.subjectId) filter.subjectId = request.query.subjectId;
    if (request.query.chapterId) filter.chapterId = request.query.chapterId;
    if (request.query.topicId) filter.chapterId = request.query.topicId;

    if (!isStaff) {
      // FREE users: only non-premium notes | PREMIUM users: all notes
      const isPremiumUser = request.user.isPremium === true;
      
      if (isPremiumUser) {
        // Premium students: all public notes + own private notes
        filter.$or = [
          { isPublic: true },
          { userId: request.user._id }
        ];
      } else {
        // Free students: only non-premium public notes + own private notes
        filter.$or = [
          { isPublic: true, isPremium: false },
          { userId: request.user._id }
        ];
      }
    }

    const rawNotes = await Note.find(filter)
      .populate("subjectId", "name code stream gradeLevel")
      .populate("chapterId", "title order")
      .populate("uploadedBy", "displayName")
      .sort({ updatedAt: -1 })
      .limit(300);

    const studentStream =
      !isStaff && ["natural", "social"].includes(String(request.user?.stream || "").toLowerCase())
        ? String(request.user.stream).toLowerCase()
        : null;

    const notes = studentStream
      ? rawNotes.filter((note) => {
          if (!note.isPublic && String(note.userId || "") === String(request.user._id)) {
            return true;
          }
          const subjStream = String(note.subjectId?.stream || "").toLowerCase();
          if (subjStream === "both") return true;
          if (subjStream === "natural" || subjStream === "social") return subjStream === studentStream;
          return true;
        })
      : rawNotes;

    return response.json({ notes });
  } catch (error) {
    console.error(error);
    return response.status(500).json({ error: "Failed to fetch notes." });
  }
}

export async function createNote(request, response) {
  try {
    const {
      title,
      body = "",
      fileType = "pdf",
      fileUrl,
      pdfUpload,
      isPublic = true,
      isPremium = false,
      subjectId,
      chapterId,
      topicId,
      questionId,
      color,
      localId
    } = request.body;

    const isStaff = ["admin", "teacher", "content_manager"].includes(request.user?.role);
    const hasPdfUpload = isStaff && Boolean(pdfUpload && (pdfUpload.base64 || pdfUpload.dataUrl));

    if (!title || (!String(body || "").trim() && !String(fileUrl || "").trim() && !hasPdfUpload)) {
      return response.status(400).json({ error: "Title and content, file URL, or uploaded PDF are required." });
    }

    let parsedPdf = null;
    if (hasPdfUpload) {
      parsedPdf = parsePdfUploadPayload(pdfUpload);
    }

    const resolvedChapter = chapterId || topicId;

    const note = await Note.create({
      userId: request.user._id,
      uploadedBy: isStaff ? request.user._id : undefined,
      title: String(title).trim(),
      body: String(body || "").trim(),
      fileType: parsedPdf ? "pdf" : fileType || "pdf",
      fileUrl: fileUrl ? String(fileUrl).trim() : undefined,
      isPublic: isStaff ? Boolean(isPublic) : false,
      isPremium: Boolean(isPremium),
      subjectId: subjectId || undefined,
      chapterId: resolvedChapter || undefined,
      questionId: questionId || undefined,
      color,
      localId,
      status: "active"
    });

    if (parsedPdf) {
      const savedPdf = await saveNotePdfToGridFs({
        ...parsedPdf,
        noteId: note._id,
        uploadedBy: request.user._id
      });
      note.pdfFileId = savedPdf.fileId;
      note.pdfFileName = savedPdf.fileName;
      note.pdfFileSize = savedPdf.fileSize;
      note.pdfMimeType = savedPdf.mimeType;
      note.fileType = "pdf";
      await note.save();
    }

    return response.status(201).json({ note });
  } catch (error) {
    console.error(error);
    return response.status(error?.status || 500).json({ error: error?.status ? error.message : "Failed to create note." });
  }
}

export async function updateNote(request, response) {
  try {
    const { id } = request.params;
    const isStaff = ["admin", "teacher", "content_manager"].includes(request.user?.role);
    const isStaffLead = ["admin", "content_manager"].includes(request.user?.role);
    const query = isStaffLead ? { _id: id } : { _id: id, userId: request.user._id };
    const note = await Note.findOne(query);

    if (!note) {
      return response.status(404).json({ error: "Note not found." });
    }

    const fields = [
      "title",
      "body",
      "subjectId",
      "chapterId",
      "questionId",
      "fileType",
      "fileUrl",
      "isPublic",
      "isPremium",
      "color",
      "status",
      "syncVersion",
      "lastSyncedAt"
    ];
    for (const field of fields) {
      if (request.body[field] !== undefined) {
        const value = request.body[field];
        const objectIdField = ["subjectId", "chapterId", "questionId"].includes(field);
        note[field] = objectIdField && (value === "" || value === null) ? undefined : value;
      }
    }

    const { pdfUpload, removePdf } = request.body;
    if (isStaff && removePdf === true && note.pdfFileId) {
      await deleteNotePdfFromGridFs(note.pdfFileId);
      note.pdfFileId = undefined;
      note.pdfFileName = undefined;
      note.pdfFileSize = undefined;
      note.pdfMimeType = undefined;
    }

    if (isStaff && pdfUpload && (pdfUpload.base64 || pdfUpload.dataUrl)) {
      const parsedPdf = parsePdfUploadPayload(pdfUpload);
      const oldPdfId = note.pdfFileId;
      const savedPdf = await saveNotePdfToGridFs({
        ...parsedPdf,
        noteId: note._id,
        uploadedBy: request.user._id
      });
      note.pdfFileId = savedPdf.fileId;
      note.pdfFileName = savedPdf.fileName;
      note.pdfFileSize = savedPdf.fileSize;
      note.pdfMimeType = savedPdf.mimeType;
      note.fileType = "pdf";
      if (oldPdfId) {
        await deleteNotePdfFromGridFs(oldPdfId);
      }
    }

    await note.save();
    return response.json({ note });
  } catch (error) {
    console.error(error);
    return response.status(error?.status || 500).json({ error: error?.status ? error.message : "Failed to update note." });
  }
}

export async function deleteNote(request, response) {
  try {
    const { id } = request.params;
    const isStaffLead = ["admin", "content_manager"].includes(request.user?.role);
    const query = isStaffLead ? { _id: id } : { _id: id, userId: request.user._id };
    const note = await Note.findOne(query);

    if (!note) {
      return response.status(404).json({ error: "Note not found." });
    }

    if (note.pdfFileId) {
      await deleteNotePdfFromGridFs(note.pdfFileId);
      note.pdfFileId = undefined;
      note.pdfFileName = undefined;
      note.pdfFileSize = undefined;
      note.pdfMimeType = undefined;
    }

    note.status = "deleted";
    await note.save();

    return response.status(204).send();
  } catch (error) {
    console.error(error);
    return response.status(500).json({ error: "Failed to delete note." });
  }
}

export async function uploadNotePdf(request, response) {
  try {
    const { id } = request.params;
    const isStaffLead = ["admin", "content_manager"].includes(request.user?.role);
    const query = isStaffLead ? { _id: id } : { _id: id, userId: request.user._id };
    const note = await Note.findOne(query);

    if (!note || note.status === "deleted") {
      return response.status(404).json({ error: "Note not found." });
    }

    const parsedPdf = parsePdfUploadPayload(request.body);
    const oldPdfId = note.pdfFileId;
    const savedPdf = await saveNotePdfToGridFs({
      ...parsedPdf,
      noteId: note._id,
      uploadedBy: request.user._id
    });

    note.pdfFileId = savedPdf.fileId;
    note.pdfFileName = savedPdf.fileName;
    note.pdfFileSize = savedPdf.fileSize;
    note.pdfMimeType = savedPdf.mimeType;
    note.fileType = "pdf";
    await note.save();

    if (oldPdfId) {
      await deleteNotePdfFromGridFs(oldPdfId);
    }

    return response.json({ note });
  } catch (error) {
    console.error(error);
    return response.status(error?.status || 500).json({ error: error?.status ? error.message : "Failed to upload PDF." });
  }
}

export async function deleteNotePdf(request, response) {
  try {
    const { id } = request.params;
    const isStaffLead = ["admin", "content_manager"].includes(request.user?.role);
    const query = isStaffLead ? { _id: id } : { _id: id, userId: request.user._id };
    const note = await Note.findOne(query);

    if (!note || note.status === "deleted") {
      return response.status(404).json({ error: "Note not found." });
    }

    if (note.pdfFileId) {
      await deleteNotePdfFromGridFs(note.pdfFileId);
    }

    note.pdfFileId = undefined;
    note.pdfFileName = undefined;
    note.pdfFileSize = undefined;
    note.pdfMimeType = undefined;
    await note.save();

    return response.json({ note });
  } catch (error) {
    console.error(error);
    return response.status(500).json({ error: "Failed to remove PDF from note." });
  }
}

export async function downloadNotePdf(request, response) {
  try {
    const { id } = request.params;
    const note = await Note.findOne({ _id: id, status: { $ne: "deleted" } }).lean();

    if (!note || !note.pdfFileId) {
      return response.status(404).json({ error: "PDF attachment not found for this study note." });
    }

    const isStaff = ["admin", "teacher", "content_manager"].includes(request.user?.role);
    const isOwner = String(note.userId || "") === String(request.user?._id || "");

    if (!isStaff && !isOwner) {
      if (!note.isPublic) {
        return response.status(403).json({ error: "You do not have access to this study note." });
      }
      if (note.isPremium && request.user?.isPremium !== true) {
        return response.status(403).json({ error: "Premium subscription required to access this PDF note." });
      }
    }

    const opened = await openNotePdfStream(note.pdfFileId);
    if (!opened) {
      return response.status(404).json({ error: "Stored PDF file could not be found." });
    }

    const fileName = sanitizePdfFileName(note.pdfFileName || `${note.title}.pdf`).replace(/"/g, "");
    response.setHeader("Content-Type", "application/pdf");
    response.setHeader("Content-Disposition", `inline; filename="${fileName}"`);
    response.setHeader("Cache-Control", "private, max-age=3600");
    if (opened.fileDoc?.length) {
      response.setHeader("Content-Length", String(opened.fileDoc.length));
    }

    opened.stream.on("error", (streamErr) => {
      console.error("[downloadNotePdf] stream error:", streamErr);
      if (!response.headersSent) {
        response.status(500).json({ error: "Failed to read stored PDF." });
      } else {
        response.end();
      }
    });

    return opened.stream.pipe(response);
  } catch (error) {
    console.error(error);
    return response.status(500).json({ error: "Failed to download PDF." });
  }
}

export async function syncChanges(request, response) {
  try {
    const { deviceId, changes } = request.body;

    if (!deviceId || !Array.isArray(changes) || changes.length > 100) {
      return response.status(400).json({ error: "deviceId and changes are required." });
    }

    const results = [];

    for (const change of changes) {
      const result = {
        clientMutationId: change.clientMutationId,
        entity: change.entity,
        entityId: change.entityId,
        status: "failed"
      };

      const allowedOpsByEntity = {
        note: ["create", "update", "delete"],
        progress: ["create", "update", "upsert", "delete"],
        payment: ["create"],
        exam_attempt: ["create"]
      };

      if (
        !change.clientMutationId ||
        !allowedOpsByEntity[change.entity]?.includes(change.operation) ||
        !mongoose.isValidObjectId(change.entityId)
      ) {
        result.error = "Invalid sync change.";
        results.push(result);
        continue;
      }

      const existing = await SyncChange.findOne({
        userId: request.user._id,
        clientMutationId: change.clientMutationId
      }).lean();
      if (existing) {
        results.push({
          ...result,
          status: existing.error ? "failed" : "applied",
          error: existing.error,
          replayed: true
        });
        continue;
      }

      try {
        if (change.entity === "note") {
          await applyNoteChange(request.user._id, change);
        } else if (change.entity === "exam_attempt") {
          await applyExamAttemptChange(request.user._id, change);
        } else if (change.entity === "progress") {
          await applyProgressChange(request.user._id, change);
        } else {
          await applyPaymentChange(request.user._id, change);
        }

        await SyncChange.create({
          userId: request.user._id,
          deviceId,
          operation: change.operation,
          entity: change.entity,
          entityId: change.entityId,
          clientMutationId: change.clientMutationId,
          payload: change.payload,
          appliedAt: new Date()
        });

        result.status = "applied";
      } catch (error) {
        const message = error instanceof Error ? error.message : "Failed to apply sync change.";
        await SyncChange.create({
          userId: request.user._id,
          deviceId,
          operation: change.operation,
          entity: change.entity,
          entityId: change.entityId,
          clientMutationId: change.clientMutationId,
          payload: change.payload,
          appliedAt: new Date(),
          error: message
        });
        result.error = message;
      }

      results.push(result);
    }

    const applied = results.filter((result) => result.status === "applied").length;
    return response.status(200).json({ synced: applied, changes: results });
  } catch (error) {
    console.error(error);
    return response.status(500).json({ error: "Failed to sync changes." });
  }
}

async function applyNoteChange(userId, change) {
  const payload = change.payload && typeof change.payload === "object" ? change.payload : {};
  const noteFilter = { _id: change.entityId, userId };
  const fields = ["title", "body", "subjectId", "chapterId", "questionId", "color", "status"];

  if (change.operation === "create") {
    if (!payload.title || !payload.body) {
      throw new Error("Note title and body are required.");
    }

    await Note.create({
      _id: change.entityId,
      userId,
      title: String(payload.title).trim(),
      body: String(payload.body).trim(),
      subjectId: payload.subjectId,
      chapterId: payload.chapterId,
      questionId: payload.questionId,
      color: payload.color,
      status: payload.status || "active",
      localId: payload.localId,
      syncVersion: Number.isInteger(payload.syncVersion) ? payload.syncVersion : 0,
      lastSyncedAt: new Date()
    });
    return;
  }

  if (change.operation === "delete") {
    const deleted = await Note.findOneAndUpdate(noteFilter, { status: "deleted", lastSyncedAt: new Date() });
    if (!deleted) {
      throw new Error("Note not found.");
    }
    return;
  }

  const updates = {};
  for (const field of fields) {
    if (payload[field] !== undefined) {
      updates[field] = payload[field];
    }
  }
  updates.lastSyncedAt = new Date();

  const updated = await Note.findOneAndUpdate(noteFilter, { $set: updates }, { new: true, runValidators: true });
  if (!updated) {
    throw new Error("Note not found.");
  }
}

async function applyProgressChange(userId, change) {
  if (change.operation === "delete") {
    await LearningProgress.deleteOne({ _id: change.entityId, userId });
    return;
  }

  const payload = change.payload && typeof change.payload === "object" ? change.payload : {};
  const updates = {
    userId,
    contentType: payload.contentType,
    contentId: payload.contentId,
    progressPercent: payload.progressPercent,
    completed: payload.completed,
    timeSpentSeconds: payload.timeSpentSeconds,
    lastAccessedAt: payload.lastAccessedAt ? new Date(payload.lastAccessedAt) : new Date(),
    localUpdatedAt: payload.localUpdatedAt ? new Date(payload.localUpdatedAt) : undefined
  };

  if (!["subject", "chapter", "question", "exam"].includes(updates.contentType)) {
    throw new Error("Invalid progress contentType.");
  }
  if (!mongoose.isValidObjectId(updates.contentId)) {
    throw new Error("Invalid progress contentId.");
  }

  await LearningProgress.findOneAndUpdate(
    { _id: change.entityId, userId },
    { $set: updates },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
  );
}

async function applyPaymentChange(userId, change) {
  if (change.operation !== "create") {
    throw new Error("Payments can only be created through offline sync.");
  }

  const { Payment } = await import("../models/Payment.js");
  const payload = change.payload && typeof change.payload === "object" ? change.payload : {};
  const amount = Number(payload.amount);
  if (!Number.isFinite(amount) || amount <= 0 || !payload.currency) {
    throw new Error("Payment amount and currency are required.");
  }

  await Payment.create({
    _id: change.entityId,
    userId,
    amount,
    currency: String(payload.currency).trim().toUpperCase(),
    provider: payload.provider,
    transactionReference: payload.transactionReference,
    receiptUrl: payload.receiptUrl,
    clientMutationId: change.clientMutationId,
    status: "pending"
  });
}

async function applyExamAttemptChange(userId, change) {
  const { ExamAttempt } = await import("../models/ExamAttempt.js");
  const payload = change.payload && typeof change.payload === "object" ? change.payload : {};

  if (!mongoose.isValidObjectId(payload.examId)) {
    throw new Error("examId is required for exam attempt sync.");
  }

  const score = Number(payload.score);
  const percentage = Number(payload.percentage);
  if (!Number.isFinite(score) || score < 0 || !Number.isFinite(percentage) || percentage < 0 || percentage > 100) {
    throw new Error("Valid score and percentage are required for exam attempt sync.");
  }

  const answers = Array.isArray(payload.answers)
    ? payload.answers
        .filter((a) => a && mongoose.isValidObjectId(a.questionId))
        .map((a) => ({
          questionId: a.questionId,
          selectedOptionKeys: Array.isArray(a.selectedOptionKeys) ? a.selectedOptionKeys : [],
          response: a.response,
          isCorrect: Boolean(a.isCorrect),
          pointsAwarded: a.isCorrect ? 1 : 0,
          answeredAt: a.answeredAt ? new Date(a.answeredAt) : new Date()
        }))
    : [];

  const updates = {
    userId,
    examId: payload.examId,
    status: "submitted",
    score,
    percentage,
    passed: Boolean(payload.passed),
    submittedAt: payload.submittedAt ? new Date(payload.submittedAt) : new Date(),
    answers
  };
  if (mongoose.isValidObjectId(payload.chapterId)) {
    updates.chapterId = payload.chapterId;
  }
  if (payload.syncedOffline === true) {
    updates.syncedOffline = true;
  }

  await ExamAttempt.findOneAndUpdate(
    { _id: change.entityId, userId },
    { $set: updates },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
  );
}
