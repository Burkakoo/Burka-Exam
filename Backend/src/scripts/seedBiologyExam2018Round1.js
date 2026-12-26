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

// Map PDF (grade, unit) -> existing MongoDB chapter order
function resolveChapterOrder(grade, unit) {
  if (grade === "Grade 9") {
    if (unit === 1) return 1;
    if (unit === 2) return 2;
    if (unit === 3) return 3;
    if (unit === 4 || unit === 5) return 4;
    return 5;
  }
  if (grade === "Grade 10") {
    if (unit === 5) return 6;
    return Math.min(unit, 6);
  }
  return Math.min(unit, 6); // Grade 11 and Grade 12 are exact 1:1 with orders 1–6
}

const GRADE_TO_CODE = {
  "Grade 9": "BIO_9",
  "Grade 10": "BIO_10",
  "Grade 11": "BIO_11",
  "Grade 12": "BIO_12"
};

function toDataUri(diagramsDir, filename) {
  if (!filename) return undefined;
  const fp = path.join(diagramsDir, filename);
  if (!fs.existsSync(fp)) throw new Error(`Diagram file not found: ${fp}`);
  return `data:image/png;base64,${fs.readFileSync(fp).toString("base64")}`;
}

export async function seedBiologyExam2018Round1() {
  console.log("====================================================================");
  console.log("Burka Exam: Seeding 2018 E.C. ESSLCE Biology — First Round Online...");
  console.log("====================================================================\n");

  const subjects = await Subject.find({
    code: { $in: ["BIO_9", "BIO_10", "BIO_11", "BIO_12"] }
  }).lean();
  const subjectByCode = new Map(subjects.map((s) => [s.code, s]));
  for (const code of ["BIO_9", "BIO_10", "BIO_11", "BIO_12"]) {
    if (!subjectByCode.has(code)) throw new Error(`Missing subject ${code}`);
  }
  const primarySubject = subjectByCode.get("BIO_12");

  const chapters = await Chapter.find({
    subjectId: { $in: subjects.map((s) => s._id) },
    isActive: true
  }).lean();
  const chapterLookup = new Map(chapters.map((c) => [`${c.subjectId}::${c.order}`, c._id]));

  const authorUser = await User.findOne({ role: { $in: ["admin", "content_manager", "teacher"] } }).lean();
  if (!authorUser) throw new Error("No admin/content_manager/teacher user found.");

  const dataPath = path.resolve(__dirname, "../seeds/data/biology_esslce_2018_round1.json");
  const diagramsDir = path.resolve(__dirname, "../seeds/data/bio_2018_round1_diagrams");
  const rawQuestions = JSON.parse(fs.readFileSync(dataPath, "utf8"));

  const existingDocs = await Question.find({
    tags: { $all: ["biology", "2018-ec", "first-round"] }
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
    const code = GRADE_TO_CODE[item.grade];
    const subj = subjectByCode.get(code);
    const chOrder = resolveChapterOrder(item.grade, item.unit);
    const chapterId = chapterLookup.get(`${subj._id}::${chOrder}`);
    if (!chapterId) throw new Error(`Chapter not found: ${code} order ${chOrder} (Q${item.questionNumber})`);
    usedChapterIds.add(String(chapterId));

    const qTag = `q-${item.questionNumber}`;
    const domainSlug = item.domain.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 38);
    const tags = [
      "esslce",
      "euee",
      "2018",
      "2018-ec",
      "first-round",
      "biology",
      qTag,
      item.grade.toLowerCase().replace(/\s+/g, "-"),
      domainSlug
    ].filter((t) => Boolean(t) && t.length <= 40);

    const doc = {
      subjectId: subj._id,
      chapterId,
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
    if (imageUrl) doc.imageUrl = imageUrl;

    const existingId = existingByQTag.get(qTag);
    if (existingId) {
      await Question.updateOne({ _id: existingId }, { $set: doc });
      orderedQuestionIds.push(existingId);
    } else {
      const created = await Question.create(doc);
      orderedQuestionIds.push(created._id);
    }
  }

  const examTitle = "ESSLCE Biology (2018 E.C.) - First Round Online Exam";
  let exam = await Exam.findOne({ title: examTitle });
  const examPayload = {
    title: examTitle,
    description:
      "Ethiopian Secondary School Leaving Certificate Examination (ESSLCE) Biology — 2018 E.C. First Round Online Exam. All 99 active questions (Q1–Q9, Q11–Q100; Q10 was a promotional placeholder omitted in the source PDF), with formatted stimulus tables, 3 high-resolution anatomical diagrams (Q20 Heart, Q73 Excretory System, Q90 Human Ear), Ethiopian Grades 9–12 mapping (Grade 9: 26, Grade 10: 26, Grade 11: 20, Grade 12: 27), detailed explanations, and scientific audit notes (including Q98 verified C vs. source PDF key D).",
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

if (process.argv[1] && process.argv[1].endsWith("seedBiologyExam2018Round1.js")) {
  connectDatabase()
    .then(async () => {
      await seedBiologyExam2018Round1();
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
