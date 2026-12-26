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
  // Grade 9 (MATH_9)
  G9_U1: { subjectCode: "MATH_9", chapterTitle: "Unit 1: The Number System and Radicals" },
  G9_U2: { subjectCode: "MATH_9", chapterTitle: "Unit 1: The Number System and Radicals" },
  G9_U3: { subjectCode: "MATH_9", chapterTitle: "Unit 2: Equations and Inequalities" },
  G9_U5: { subjectCode: "MATH_9", chapterTitle: "Unit 3: Introduction to Trigonometry" },
  G9_U6: { subjectCode: "MATH_9", chapterTitle: "Unit 4: Regular Polygons and Circles" },
  G9_U7: { subjectCode: "MATH_9", chapterTitle: "Unit 5: Congruency and Similarity" },
  G9_U8: { subjectCode: "MATH_9", chapterTitle: "Chapter 8: Vectors in Two Dimensions" },
  G9_U9: { subjectCode: "MATH_9", chapterTitle: "Chapter 9: Statistics and Probability" },

  // Grade 10 (MATH_10)
  G10_U1: { subjectCode: "MATH_10", chapterTitle: "Unit 1: Relations and Quadratic Functions" },
  G10_U2: { subjectCode: "MATH_10", chapterTitle: "Unit 2: Polynomial Functions and Theorems" },
  G10_U3: { subjectCode: "MATH_10", chapterTitle: "Unit 3: Exponential and Logarithmic Functions" },
  G10_U4: { subjectCode: "MATH_10", chapterTitle: "Unit 5: Plane Geometry & Solid Figures" },
  G10_U5: { subjectCode: "MATH_10", chapterTitle: "Unit 5: Plane Geometry & Solid Figures" },
  G10_U6: { subjectCode: "MATH_10", chapterTitle: "Chapter 7: Measurement" },
  G10_U7: { subjectCode: "MATH_10", chapterTitle: "Unit 4: Coordinate Geometry of Lines" },

  // Grade 11 (MATH_11)
  G11_U1: { subjectCode: "MATH_11", chapterTitle: "Unit 1: Further on Relations and Functions" },
  G11_U2: { subjectCode: "MATH_11", chapterTitle: "Unit 2: Rational Expressions and Rational Functions" },
  G11_U3: { subjectCode: "MATH_11", chapterTitle: "Unit 4: Matrices and Determinants" },
  G11_U4: { subjectCode: "MATH_11", chapterTitle: "Unit 4: Matrices and Determinants" },
  G11_U5: { subjectCode: "MATH_11", chapterTitle: "Unit 5: Vectors in Two and Three Dimensions" },
  G11_U6: { subjectCode: "MATH_11", chapterTitle: "Unit 6: Transformations of the Plane" },
  G11_U7: { subjectCode: "MATH_11", chapterTitle: "Unit 7: Statistics and Probability" },
  G11_U8: { subjectCode: "MATH_11", chapterTitle: "Unit 7: Statistics and Probability" },

  // Grade 12 (MATH_12)
  G12_U1: { subjectCode: "MATH_12", chapterTitle: "Chapter 1: Sequences and Series" },
  G12_U2: { subjectCode: "MATH_12", chapterTitle: "Chapter 2: Introduction to Calculus" },
  G12_U3: { subjectCode: "MATH_12", chapterTitle: "Chapter 3: Statistics" },
  G12_U4: { subjectCode: "MATH_12", chapterTitle: "Chapter 4: Introduction to Linear Programming" },
  G12_U5: { subjectCode: "MATH_12", chapterTitle: "Chapter 5: Mathematical Applications in Business" }
};

function toDataUri(diagramsDir, filename) {
  if (!filename) return undefined;
  const filePath = path.join(diagramsDir, filename);
  if (!fs.existsSync(filePath)) {
    throw new Error(`Diagram file not found: ${filePath}`);
  }
  const base64 = fs.readFileSync(filePath).toString("base64");
  return `data:image/png;base64,${base64}`;
}

export async function seedMathematicsExam2018Round1() {
  console.log("=========================================================================");
  console.log("Burka Exam: Seeding 2018 E.C. ESSLCE Mathematics — First Round Online...");
  console.log("=========================================================================\n");

  // 1. Load Grade 9-12 Math subjects
  const subjects = await Subject.find({
    code: { $in: ["MATH_9", "MATH_10", "MATH_11", "MATH_12"] }
  }).lean();
  const subjectByCode = new Map(subjects.map((s) => [s.code, s]));

  for (const code of ["MATH_9", "MATH_10", "MATH_11", "MATH_12"]) {
    if (!subjectByCode.has(code)) {
      throw new Error(`Required subject ${code} not found in database.`);
    }
  }
  const primarySubject = subjectByCode.get("MATH_12");
  console.log(`Primary Exam Subject: ${primarySubject.name} (${primarySubject.code}) - ${primarySubject._id}`);

  // 2. Load existing chapters across MATH_9 - MATH_12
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
    if (!ch) {
      throw new Error(`Chapter not found: ${cfg.subjectCode} :: "${cfg.chapterTitle}"`);
    }
    resolvedUnitMap.set(unitKey, { subjectId: subj._id, chapterId: ch._id, subjectCode: cfg.subjectCode, chapterTitle: cfg.chapterTitle });
  }
  console.log(`Resolved all ${resolvedUnitMap.size} curriculum unit mappings to existing chapters.`);

  // 3. Author user
  const authorUser = await User.findOne({
    role: { $in: ["admin", "content_manager", "teacher"] }
  }).lean();
  if (!authorUser) {
    throw new Error("No admin/content_manager/teacher user found to assign as author.");
  }
  console.log(`Author Assigned: ${authorUser.displayName} (${authorUser.email})\n`);

  // 4. Load questions & diagrams
  const dataPath = path.resolve(__dirname, "../seeds/data/mathematics_esslce_2018_round1.json");
  const diagramsDir = path.resolve(__dirname, "../seeds/data/math_2018_round1_diagrams");
  const rawQuestions = JSON.parse(fs.readFileSync(dataPath, "utf8"));
  console.log(`Loaded ${rawQuestions.length} questions from ${path.basename(dataPath)}`);

  const bulkOps = [];
  const prompts = [];
  const usedChapterIds = new Set();
  const gradeCounts = { MATH_9: 0, MATH_10: 0, MATH_11: 0, MATH_12: 0 };

  for (const item of rawQuestions) {
    const target = resolvedUnitMap.get(item.unitKey);
    if (!target) {
      throw new Error(`Unknown unitKey "${item.unitKey}" on Q${item.questionNumber}`);
    }

    gradeCounts[target.subjectCode] += 1;
    usedChapterIds.add(String(target.chapterId));

    const topicSlug = (item.topic || "mathematics")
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
      "mathematics",
      item.grade.toLowerCase().replace(/\s+/g, "-"),
      topicSlug
    ].filter((t) => Boolean(t) && t.length <= 40);

    const imageUrl = toDataUri(diagramsDir, item.diagramFile);
    const explanationImageUrl = toDataUri(diagramsDir, item.explanationDiagramFile);

    const questionDoc = {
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
    if (imageUrl) questionDoc.imageUrl = imageUrl;
    if (explanationImageUrl) questionDoc.explanationImageUrl = explanationImageUrl;

    prompts.push({ prompt: item.prompt, subjectId: target.subjectId });
    bulkOps.push({
      updateOne: {
        filter: {
          subjectId: target.subjectId,
          prompt: item.prompt,
          tags: "first-round"
        },
        update: {
          $set: questionDoc
        },
        upsert: true
      }
    });
  }

  console.log("Grade distribution:", gradeCounts);
  const bulkResult = await Question.bulkWrite(bulkOps);
  console.log(
    `Bulk write complete: matched=${bulkResult.matchedCount}, modified=${bulkResult.modifiedCount}, upserted=${bulkResult.upsertedCount}`
  );

  // Retrieve saved IDs in exact question order (Q1 -> Q60)
  const savedQuestions = await Question.find({
    subjectId: { $in: subjects.map((s) => s._id) },
    prompt: { $in: prompts.map((p) => p.prompt) },
    tags: "first-round"
  })
    .select("_id prompt subjectId")
    .lean();

  const keyToId = new Map(
    savedQuestions.map((q) => [`${q.subjectId}::${q.prompt}`, q._id])
  );
  const orderedQuestionIds = prompts
    .map((p) => keyToId.get(`${p.subjectId}::${p.prompt}`))
    .filter(Boolean);

  if (orderedQuestionIds.length !== rawQuestions.length) {
    throw new Error(
      `Question ID mapping mismatch: expected ${rawQuestions.length}, got ${orderedQuestionIds.length}`
    );
  }

  // 5. Create or update the 2018 E.C. ESSLCE First Round Online Exam
  // Match strictly by title so we never overwrite the existing 2018 Oromia Regional Model Exam.
  const examTitle = "ESSLCE Mathematics (2018 E.C.) - First Round Online Exam";
  let exam = await Exam.findOne({ title: examTitle });

  const examPayload = {
    title: examTitle,
    description:
      "Ethiopian Secondary School Leaving Certificate Examination (ESSLCE) Mathematics — 2018 E.C. First Round Online Exam. Complete 60 mathematically verified multiple-choice questions mapped across Ethiopian Secondary Mathematics Grades 9–12 (Grade 9: 14 Qs, Grade 10: 15 Qs, Grade 11: 17 Qs, Grade 12: 14 Qs) with 7 high-resolution original & solution diagrams, step-by-step explanations, difficulty ratings, and answer key audit notes.",
    type: "entrance_exam",
    subjectId: primarySubject._id,
    examYear: 2018,
    chapterIds: Array.from(usedChapterIds),
    questionIds: orderedQuestionIds,
    durationMinutes: 180,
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
    console.log(`\n[UPDATED EXAM] "${exam.title}" (${exam._id})`);
  } else {
    exam = await Exam.create(examPayload);
    console.log(`\n[CREATED EXAM] "${exam.title}" (${exam._id})`);
  }

  console.log(`- Exam Year: ${exam.examYear} E.C.`);
  console.log(`- Type: ${exam.type}`);
  console.log(`- Access Level: ${exam.accessLevel}`);
  console.log(`- Status: ${exam.status}`);
  console.log(`- Duration: ${exam.durationMinutes} min`);
  console.log(`- Questions: ${exam.questionIds.length}`);
  console.log(`- Chapters Linked: ${exam.chapterIds.length}`);
  console.log("=========================================================================\n");

  return exam;
}

if (process.argv[1] && process.argv[1].endsWith("seedMathematicsExam2018Round1.js")) {
  connectDatabase()
    .then(async () => {
      await seedMathematicsExam2018Round1();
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
