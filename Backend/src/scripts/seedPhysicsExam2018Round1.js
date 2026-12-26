import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { connectDatabase, disconnectDatabase } from "../config/database.js";
import { Subject } from "../models/Subject.js";
import { Chapter } from "../models/Chapter.js";
import { Question } from "../models/Question.js";
import { Exam } from "../models/Exam.js";
import { User } from "../models/User.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const UNIT_MAP = {
  // Grade 9 (PHYS_9) — 17 Qs
  G9_U1: { subjectCode: "PHYS_9", chapterTitle: "Unit 1: Vectors and Physical Quantities" },
  G9_U2: { subjectCode: "PHYS_9", chapterTitle: "Unit 1: Vectors and Physical Quantities" },
  G9_U3: { subjectCode: "PHYS_9", chapterTitle: "Unit 2: Motion in One and Two Dimensions" },
  G9_U4_NEWTON: { subjectCode: "PHYS_9", chapterTitle: "Unit 3: Newton's Laws of Motion & Friction" },
  G9_U4: { subjectCode: "PHYS_9", chapterTitle: "Unit 4: Work, Energy and Power" },
  G9_U5: { subjectCode: "PHYS_9", chapterTitle: "Unit 5: Simple Machines" },
  G9_U6: { subjectCode: "PHYS_9", chapterTitle: "Unit 6: Temperature and Heat" },
  G9_U7: { subjectCode: "PHYS_9", chapterTitle: "Chapter 7: Temperature and Thermometer" },

  // Grade 10 (PHYS_10) — 18 Qs
  G10_U1: { subjectCode: "PHYS_10", chapterTitle: "Unit 1: Motion in Two Dimensions (Circular Motion & Gravitation)" },
  G10_U2: { subjectCode: "PHYS_10", chapterTitle: "Unit 1: Motion in Two Dimensions (Circular Motion & Gravitation)" },
  G10_U3: { subjectCode: "PHYS_10", chapterTitle: "Unit 1: Motion in Two Dimensions (Circular Motion & Gravitation)" },
  G10_U4_ES: { subjectCode: "PHYS_10", chapterTitle: "Unit 2: Electrostatics" },
  G10_U4_CE: { subjectCode: "PHYS_10", chapterTitle: "Unit 3: Current Electricity and DC Circuits" },
  G10_U5: { subjectCode: "PHYS_10", chapterTitle: "Unit 4: Magnetism and Electromagnetism" },
  G10_U6: { subjectCode: "PHYS_10", chapterTitle: "Unit 5: Waves and Geometrical Optics" },

  // Grade 11 (PHYS_11) — 9 Qs
  G11_U3: { subjectCode: "PHYS_11", chapterTitle: "Unit 3: Momentum and Collisions" },
  G11_U4: { subjectCode: "PHYS_11", chapterTitle: "Unit 4: Dynamics of Rotational Motion" },
  G11_U5: { subjectCode: "PHYS_11", chapterTitle: "Unit 1: Measurement and Practical Work" },
  G11_U7: { subjectCode: "PHYS_11", chapterTitle: "Chapter 7: Nuclear Physics" },

  // Grade 12 (PHYS_12) — 16 Qs
  G12_U1: { subjectCode: "PHYS_12", chapterTitle: "Unit 4: Electromagnetic Waves & Physical Optics" },
  G12_U2: { subjectCode: "PHYS_12", chapterTitle: "Unit 1: Thermodynamics" },
  G12_U3: { subjectCode: "PHYS_12", chapterTitle: "Unit 1: Thermodynamics" },
  G12_U4: { subjectCode: "PHYS_12", chapterTitle: "Unit 2: Electric and Magnetic Fields" },
  G12_U5: { subjectCode: "PHYS_12", chapterTitle: "Unit 3: Alternating Current (AC) Circuits" }
};

function toDataUri(diagramsDir, filename) {
  if (!filename) return undefined;
  const filePath = path.join(diagramsDir, filename);
  if (!fs.existsSync(filePath)) {
    throw new Error(`Diagram file not found: ${filePath}`);
  }
  return `data:image/png;base64,${fs.readFileSync(filePath).toString("base64")}`;
}

export async function seedPhysicsExam2018Round1() {
  console.log("======================================================================");
  console.log("Burka Exam: Seeding 2018 E.C. ESSLCE Physics — First Round Online...");
  console.log("======================================================================\n");

  const subjects = await Subject.find({
    code: { $in: ["PHYS_9", "PHYS_10", "PHYS_11", "PHYS_12"] }
  }).lean();
  const subjectByCode = new Map(subjects.map((s) => [s.code, s]));
  for (const code of ["PHYS_9", "PHYS_10", "PHYS_11", "PHYS_12"]) {
    if (!subjectByCode.has(code)) throw new Error(`Missing subject ${code}`);
  }
  const primarySubject = subjectByCode.get("PHYS_12");

  const chapters = await Chapter.find({
    subjectId: { $in: subjects.map((s) => s._id) },
    isActive: true
  }).lean();

  const resolvedUnitMap = new Map();
  for (const [unitKey, cfg] of Object.entries(UNIT_MAP)) {
    const subj = subjectByCode.get(cfg.subjectCode);
    const ch = chapters.find(
      (c) => String(c.subjectId) === String(subj._id) && c.title === cfg.chapterTitle
    );
    if (!ch) throw new Error(`Missing chapter: ${cfg.subjectCode} :: "${cfg.chapterTitle}"`);
    resolvedUnitMap.set(unitKey, { subjectId: subj._id, chapterId: ch._id, subjectCode: cfg.subjectCode });
  }

  const authorUser = await User.findOne({ role: { $in: ["admin", "content_manager", "teacher"] } }).lean();
  if (!authorUser) throw new Error("No admin/content_manager/teacher user found.");

  const dataPath = path.resolve(__dirname, "../seeds/data/physics_esslce_2018_round1.json");
  const diagramsDir = path.resolve(__dirname, "../seeds/data/phys_2018_round1_diagrams");
  const rawQuestions = JSON.parse(fs.readFileSync(dataPath, "utf8"));

  // Pre-load existing 2018 First Round Physics questions by q-tag so Q38 & Q60 stay distinct and re-runs are idempotent
  const existingDocs = await Question.find({
    tags: { $all: ["physics", "2018-ec", "first-round"] }
  })
    .select("_id tags")
    .lean();
  const existingByQTag = new Map();
  for (const d of existingDocs) {
    const qt = d.tags.find((t) => /^q-\d+$/.test(t));
    if (qt) existingByQTag.set(qt, d._id);
  }

  const orderedQuestionIds = [];
  const usedChapterIds = new Set();

  for (const item of rawQuestions) {
    const target = resolvedUnitMap.get(item.unitKey);
    if (!target) throw new Error(`Unknown unitKey "${item.unitKey}" on Q${item.questionNumber}`);
    usedChapterIds.add(String(target.chapterId));

    const qTag = `q-${item.questionNumber}`;
    const topicSlug = (item.topic || "physics")
      .toLowerCase()
      .replace(/^unit\s*\d+:\s*/i, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "")
      .slice(0, 38);

    const tags = [
      "esslce",
      "euee",
      "2018",
      "2018-ec",
      "first-round",
      "physics",
      qTag,
      item.grade.toLowerCase().replace(/\s+/g, "-"),
      topicSlug
    ].filter((t) => Boolean(t) && t.length <= 40);

    const doc = {
      subjectId: target.subjectId,
      chapterId: target.chapterId,
      questionType: "multiple_choice",
      difficulty: item.difficulty || "medium",
      prompt: item.prompt,
      options: item.options,
      correctAnswer: item.correctAnswer,
      explanation: item.explanation,
      tags,
      createdBy: authorUser._id,
      isActive: true
    };
    const imageUrl = toDataUri(diagramsDir, item.diagramFile);
    const explanationImageUrl = toDataUri(diagramsDir, item.explanationDiagramFile);
    if (imageUrl) doc.imageUrl = imageUrl;
    if (explanationImageUrl) doc.explanationImageUrl = explanationImageUrl;

    const existingId = existingByQTag.get(qTag);
    if (existingId) {
      await Question.updateOne({ _id: existingId }, { $set: doc });
      orderedQuestionIds.push(existingId);
    } else {
      const created = await Question.create(doc);
      orderedQuestionIds.push(created._id);
    }
  }

  if (orderedQuestionIds.length !== rawQuestions.length) {
    throw new Error(`Expected ${rawQuestions.length} mapped IDs, got ${orderedQuestionIds.length}`);
  }

  const examTitle = "ESSLCE Physics (2018 E.C.) - First Round Online Exam";
  let exam = await Exam.findOne({ title: examTitle });
  const examPayload = {
    title: examTitle,
    description:
      "Ethiopian Secondary School Leaving Certificate Examination (ESSLCE) Physics — 2018 E.C. First Round Online Entrance Exam. Complete 60 physically verified multiple-choice questions mapped across Ethiopian Secondary Physics Grades 9–12 (Grade 9: 17 Qs, Grade 10: 18 Qs, Grade 11: 9 Qs, Grade 12: 16 Qs) with 14 high-resolution original & solution diagrams, step-by-step explanations, difficulty ratings, and source print audit notes.",
    type: "entrance_exam",
    subjectId: primarySubject._id,
    examYear: 2018,
    chapterIds: Array.from(usedChapterIds),
    questionIds: orderedQuestionIds,
    durationMinutes: 150,
    passingScore: 50,
    accessLevel: "premium",
    status: "published",
    randomizeQuestions: false,
    randomizeOptions: false,
    createdBy: authorUser._id
  };

  if (exam) {
    Object.assign(exam, examPayload);
    await exam.save();
    console.log(`[UPDATED EXAM] "${exam.title}" (${exam._id})`);
  } else {
    exam = await Exam.create(examPayload);
    console.log(`[CREATED EXAM] "${exam.title}" (${exam._id})`);
  }

  return exam;
}

if (process.argv[1] && process.argv[1].endsWith("seedPhysicsExam2018Round1.js")) {
  connectDatabase()
    .then(async () => {
      await seedPhysicsExam2018Round1();
      await disconnectDatabase();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error("Seed error:", err);
      try {
        await disconnectDatabase();
      } catch (_) {}
      process.exit(1);
    });
}
