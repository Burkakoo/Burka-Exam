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

const PASSAGE_1 = `[Reading Passage I — The Importance of Mental Health]
(1) Mental health is a crucial component of overall well-being, yet it is frequently neglected in modern society. While physical health issues are easily identified and treated, mental health struggles often remain hidden due to societal stigma. Many individuals suffer in silence, believing that acknowledging their emotional or psychological pain is a sign of weakness. However, mental health is just as important as physical health, and neglecting it can severely impact a person's quality of life, relationships, and professional success.
(2) Various factors can negatively affect one's psychological well-being. Chronic stress from work, unresolved childhood trauma, and unhealthy relationships are known to aggravate underlying mental health conditions. Furthermore, in today's fast-paced digital world, excessive use of social media often leads to feelings of inadequacy and isolation. When these issues are left unaddressed, they can escalate into severe anxiety disorders or clinical depression, making everyday tasks feel insurmountable.
(3) Addressing mental health requires a proactive approach. Regular exercise, a balanced diet, and sufficient sleep form a strong foundation for emotional resilience. Additionally, engaging in mindfulness practices such as meditation can help manage stress. However, self-care is sometimes not enough. When individuals feel overwhelmed, it is vital to seek professional support. Ultimately, consulting therapists or counselors is the most effective way to navigate deep-rooted psychological challenges and achieve long-term mental stability.`;

const PASSAGE_2 = `[Reading Passage II — The Value of Soft Skills]
(1) In the modern workforce, the criteria for hiring have shifted significantly. Traditionally, employers placed a heavy emphasis on "hard skills"—the specific, teachable abilities and technical knowledge required to perform a job. For example, programming, accounting, and fluency in a foreign language are considered hard skills. While these abilities remain essential, extensive researches show that they are no longer sufficient on their own to guarantee career success in today's highly collaborative work environments.
(2) Enter "soft skills," which refer to interpersonal attributes, communication abilities, and personality traits that dictate how individuals interact with others. Soft skills include emotional intelligence, teamwork, adaptability, and problem-solving. Unlike hard skills, which are specific to a particular profession, soft skills are highly transferable across different industries. A software engineer, for instance, needs the hard skill of coding, but it is their soft skills that allow them to effectively communicate their progress to their team and adapt to sudden changes in a project.
(3) When comparing the two, many human resource experts argue that soft skills are actually more valuable for long-term growth in the current corporate world. An employee lacking a specific technical skill can easily be trained or sent to a workshop. However, it is much more difficult to teach an arrogant employee how to be empathetic or how to collaborate effectively. As artificial intelligence continues to automate routine tasks, the human-centric soft skills will increasingly separate great employees from average ones.`;

const GRADE_TO_CODE = {
  "Grade 9": "ENG_9",
  "Grade 10": "ENG_10",
  "Grade 11": "ENG_11",
  "Grade 12": "ENG_12"
};

function buildPrompt(item) {
  if (item.passage === 1) {
    return `${PASSAGE_1}\n\nQuestion:\n${item.prompt}`;
  }
  if (item.passage === 2) {
    return `${PASSAGE_2}\n\nQuestion:\n${item.prompt}`;
  }
  return item.prompt;
}

export async function seedEnglishExam2018Round1() {
  console.log("======================================================================");
  console.log("Burka Exam: Seeding 2018 E.C. ESSLCE English — First Round Online...");
  console.log("======================================================================\n");

  const subjects = await Subject.find({
    code: { $in: ["ENG_9", "ENG_10", "ENG_11", "ENG_12"] }
  }).lean();
  const subjectByCode = new Map(subjects.map((s) => [s.code, s]));
  for (const code of ["ENG_9", "ENG_10", "ENG_11", "ENG_12"]) {
    if (!subjectByCode.has(code)) throw new Error(`Missing subject ${code}`);
  }
  const primarySubject = subjectByCode.get("ENG_12");

  const chapters = await Chapter.find({
    subjectId: { $in: subjects.map((s) => s._id) },
    isActive: true
  }).lean();
  const chapterLookup = new Map(
    chapters.map((c) => [`${c.subjectId}::${c.order}`, c._id])
  );

  const authorUser = await User.findOne({ role: { $in: ["admin", "content_manager", "teacher"] } }).lean();
  if (!authorUser) throw new Error("No admin/content_manager/teacher user found.");

  const dataPath = path.resolve(__dirname, "../seeds/data/english_esslce_2018_round1.json");
  const rawQuestions = JSON.parse(fs.readFileSync(dataPath, "utf8"));

  const existingDocs = await Question.find({
    tags: { $all: ["english", "2018-ec", "first-round"] }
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
    if (!subj) throw new Error(`Unknown grade "${item.grade}" on Q${item.questionNumber}`);
    const chapterId = chapterLookup.get(`${subj._id}::${item.unit}`);
    if (!chapterId) throw new Error(`Chapter not found for ${code} unit ${item.unit} (Q${item.questionNumber})`);
    usedChapterIds.add(String(chapterId));

    const qTag = `q-${item.questionNumber}`;
    const sectionSlug = item.section.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
    const tags = [
      "esslce",
      "euee",
      "2018",
      "2018-ec",
      "first-round",
      "english",
      qTag,
      item.grade.toLowerCase().replace(/\s+/g, "-"),
      sectionSlug
    ].filter((t) => Boolean(t) && t.length <= 40);

    const doc = {
      subjectId: subj._id,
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

  const examTitle = "ESSLCE English (2018 E.C.) - First Round Online Exam";
  let exam = await Exam.findOne({ title: examTitle });
  const examPayload = {
    title: examTitle,
    description:
      "Ethiopian Secondary School Leaving Certificate Examination (ESSLCE) English — 2018 E.C. First Round Online Exam. Complete 100 multiple-choice questions across all 5 exam sections (Communicative Activities, Writing, Language Focus, Comprehension with both verbatim Reading Passages, and Vocabulary), mapped across Ethiopian Secondary English Grades 9–12 (Grade 9: 22 Qs, Grade 10: 26 Qs, Grade 11: 37 Qs, Grade 12: 15 Qs) with difficulty calibration, detailed explanations, and source-exam editorial notes.",
    type: "entrance_exam",
    subjectId: primarySubject._id,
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

if (process.argv[1] && process.argv[1].endsWith("seedEnglishExam2018Round1.js")) {
  connectDatabase()
    .then(async () => {
      await seedEnglishExam2018Round1();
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
