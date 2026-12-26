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

const PASSAGE_1 = `[Reading Passage I — Migration Dynamics]
Migration is a complex global phenomenon driven by various historical and modern factors. Historically, the main types of migration include invasion, conquest, colonization, and emigration/migration. Today, individuals move primarily due to the search for political stability and sense of security, rather than purely economic gain. Demographic factors also play a massive role, with an individual's age group being the variable most likely associated with the propensity to migrate. Furthermore, in international law, there is a clear distinction between voluntary migrants and forced refugees: specifically, refugees are granted a legal status that affords them certain protections and rights not automatically given to economic migrants.`;

const PASSAGE_2 = `[Reading Passage II — The Ethiopian Intellectuals]
The history of Ethiopian intellectuals can be divided into distinct generations. The writer often contrasts First World and Third World intellectuals in an attempt to define their societal impacts. A key difference highlighted is that Third World intellectuals are known to have assumed political power, taking active roles in government, unlike their First World counterparts who often remain strictly in academia. The writer's reference to Third World intellectuals like Kwame Nkrumah serves as supportive evidence for this political transition. The writer seems to heavily undermine the role of the second generation of Ethiopian intellectuals, criticising them.`;

const CHAPTER_MAP = {
  vocab: "Unit 1: Verbal Classification & Vocabulary (Synonyms & Antonyms)",
  logic: "Unit 2: Analytical & Logical Reasoning (Puzzles, Deductions & Critical Thinking)",
  reading: "Unit 3: Reading Comprehension (Informational & Scientific Texts)",
  analogy: "Unit 4: Verbal Analogies",
  quant: "Unit 6: Quantitative Reasoning & Mathematical Problem Solving"
};

function buildPrompt(item) {
  if (item.passage === 1) return `${PASSAGE_1}\n\nQuestion:\n${item.prompt}`;
  if (item.passage === 2) return `${PASSAGE_2}\n\nQuestion:\n${item.prompt}`;
  return item.prompt;
}

function toDataUri(diagramsDir, filename) {
  if (!filename) return undefined;
  const fp = path.join(diagramsDir, filename);
  if (!fs.existsSync(fp)) throw new Error(`Diagram file not found: ${fp}`);
  return `data:image/png;base64,${fs.readFileSync(fp).toString("base64")}`;
}

export async function seedSatExam2018Round1() {
  console.log("=================================================================");
  console.log("Burka Exam: Seeding 2018 E.C. ESSLCE SAT — First Round Online...");
  console.log("=================================================================\n");

  const subject = await Subject.findOne({ code: "APTITUDE" }).lean();
  if (!subject) throw new Error("Required subject APTITUDE not found.");

  const chapters = await Chapter.find({ subjectId: subject._id, isActive: true }).lean();
  const chapterByKey = new Map();
  for (const [k, title] of Object.entries(CHAPTER_MAP)) {
    const ch = chapters.find((c) => c.title === title);
    if (!ch) throw new Error(`Chapter not found: "${title}"`);
    chapterByKey.set(k, ch._id);
  }

  const authorUser = await User.findOne({ role: { $in: ["admin", "content_manager", "teacher"] } }).lean();
  if (!authorUser) throw new Error("No admin/content_manager/teacher user found.");

  const dataPath = path.resolve(__dirname, "../seeds/data/sat_esslce_2018_round1.json");
  const diagramsDir = path.resolve(__dirname, "../seeds/data/sat_2018_round1_diagrams");
  const rawQuestions = JSON.parse(fs.readFileSync(dataPath, "utf8"));

  const existingDocs = await Question.find({
    tags: { $all: ["sat", "2018-ec", "first-round"] }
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
    const chapterId = chapterByKey.get(item.chapterKey);
    if (!chapterId) throw new Error(`Unknown chapterKey "${item.chapterKey}" on Q${item.questionNumber}`);
    usedChapterIds.add(String(chapterId));

    const qTag = `q-${item.questionNumber}`;
    const sectionSlug = item.section.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
    const tags = [
      "esslce",
      "euee",
      "2018",
      "2018-ec",
      "first-round",
      "sat",
      "aptitude",
      qTag,
      item.grade.toLowerCase().replace(/\s+/g, "-"),
      sectionSlug
    ].filter((t) => Boolean(t) && t.length <= 40);

    const doc = {
      subjectId: subject._id,
      chapterId,
      questionType: "multiple_choice",
      difficulty: item.difficulty || "medium",
      prompt: buildPrompt(item),
      options: item.options,
      correctAnswer: item.correctAnswer,
      explanation: item.explanation,
      tags,
      createdBy: authorUser._id,
      isActive: true
    };
    const explImg = toDataUri(diagramsDir, item.explanationDiagramFile);
    if (explImg) doc.explanationImageUrl = explImg;

    const existingId = existingByQTag.get(qTag);
    if (existingId) {
      await Question.updateOne({ _id: existingId }, { $set: doc });
      orderedQuestionIds.push(existingId);
    } else {
      const created = await Question.create(doc);
      orderedQuestionIds.push(created._id);
    }
  }

  const examTitle = "ESSLCE Scholastic Aptitude Test (SAT) (2018 E.C.) - First Round Online Exam";
  let exam = await Exam.findOne({ title: examTitle });
  const examPayload = {
    title: examTitle,
    description:
      "Ethiopian Secondary School Leaving Certificate Examination (ESSLCE) Scholastic Aptitude Test (SAT) — 2018 E.C. First Round Online Exam. Complete 53 questions across all 7 Verbal & Quantitative sections (35 Verbal + 18 Quantitative Math), including both verbatim SAT Reading Passages, 2 worked geometric solution diagrams (Q39 & Q53), step-by-step explanations, difficulty ratings, and source-exam editorial notes.",
    type: "entrance_exam",
    subjectId: subject._id,
    examYear: 2018,
    chapterIds: Array.from(usedChapterIds),
    questionIds: orderedQuestionIds,
    durationMinutes: 120,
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

if (process.argv[1] && process.argv[1].endsWith("seedSatExam2018Round1.js")) {
  connectDatabase()
    .then(async () => {
      await seedSatExam2018Round1();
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
