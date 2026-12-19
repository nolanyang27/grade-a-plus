// Every page the speed and accessibility checks visit. Add a line here and each check covers the new page.
import { admin, type TestUser } from "./local";
import sample from "./sample";

type Visit = {
  name: string;
  /** Where to go, or a function that sets up what the page needs and returns where to go. */
  path: string | ((student: TestUser) => Promise<string>);
  /** The exact browser tab title. */
  title: string;
  signedOut?: true;
};

const [unit, other] = [sample.units[0]!, sample.units[1]!];
const course = `/c/${sample.id}`;

/** A unit 1 quiz with the first question already missed, so it has both kinds of screen. */
export async function startedQuiz(student: TestUser, finished = false): Promise<string> {
  const questions = unit.questions.filter((q) => q.kind === "mcq").slice(0, 3);
  const { data, error } = await admin
    .from("activity_sessions")
    .insert({
      user_id: student.id,
      kind: "unit_test",
      ref: unit.id,
      course_id: sample.id,
      unit_id: unit.id,
      item_ids: questions.map((q) => q.id),
      choice_orders: {},
      expires_at: new Date(Date.now() + 3600_000).toISOString(),
      ...(finished && {
        finished_at: new Date().toISOString(),
        score: 0,
        result: {
          levels: [{ topic: questions[0]!.topicId, from: "not_started", to: "attempted" }],
          bonus: 0,
        },
      }),
    })
    .select("id")
    .single();
  if (error) throw error;
  const missed = finished ? questions : questions.slice(0, 1);
  const saved = await admin.from("attempts").insert(
    missed.map((q) => ({
      user_id: student.id,
      session_id: data.id,
      question_id: q.id,
      topic_id: q.topicId,
      correct: false,
      response: { choice: "ABCD"[("ABCD".indexOf(q.answer!) + 1) % 4] },
      xp: 0,
    })),
  );
  if (saved.error) throw saved.error;
  const mistakes = await admin.from("mistakes").upsert(
    missed.map((q) => ({
      user_id: student.id,
      question_id: q.id,
      unit_id: unit.id,
      course_id: sample.id,
      session_id: data.id,
    })),
  );
  if (mistakes.error) throw mistakes.error;
  return `${course}/${unit.slug}/practice?session=${data.id}`;
}

const inUnit = (n: number) => `Unit ${n} · ${sample.shortTitle} · Grade A+`;
const topicTitle = (t: { number: string; title: string }) =>
  `${t.number} ${t.title} · ${sample.shortTitle} · Grade A+`;

export const PAGES: Visit[] = [
  { name: "sign in", path: "/sign-in", title: "Sign in · Grade A+", signedOut: true },
  { name: "home", path: "/", title: "Home · Grade A+" },
  { name: "courses", path: "/courses", title: "Courses · Grade A+" },
  { name: "course", path: course, title: `${sample.title} · Grade A+` },
  { name: "unit overview", path: `${course}/${unit.slug}/learn`, title: `Learn · ${inUnit(unit.number)}` },
  {
    name: "unit overview with formulas",
    path: `${course}/${other.slug}/learn`,
    title: `Learn · ${inUnit(other.number)}`,
  },
  {
    name: "topic",
    path: `${course}/${unit.slug}/learn/${unit.topics[0]!.slug}`,
    title: topicTitle(unit.topics[0]!),
  },
  {
    name: "topic with a table",
    path: `${course}/${unit.slug}/learn/${unit.topics[1]!.slug}`,
    title: topicTitle(unit.topics[1]!),
  },
  {
    name: "topic with math",
    path: `${course}/${other.slug}/learn/${other.topics[2]!.slug}`,
    title: topicTitle(other.topics[2]!),
  },
  { name: "practice", path: `${course}/${unit.slug}/practice`, title: `Practice · ${inUnit(unit.number)}` },
  {
    name: "quiz start card",
    path: `${course}/${unit.slug}/practice?start=test`,
    title: `Practice · ${inUnit(unit.number)}`,
  },
  { name: "quiz question", path: (s) => startedQuiz(s), title: `Practice · ${inUnit(unit.number)}` },
  { name: "quiz results", path: (s) => startedQuiz(s, true), title: `Practice · ${inUnit(unit.number)}` },
  {
    name: "flashcards",
    path: `${course}/${unit.slug}/practice/flashcards`,
    title: `Flashcards · ${inUnit(unit.number)}`,
  },
  { name: "play", path: `${course}/${unit.slug}/play`, title: `Play · ${inUnit(unit.number)}` },
  { name: "game", path: `${course}/${unit.slug}/play/match`, title: `Match · ${inUnit(unit.number)}` },
  {
    name: "community",
    path: `${course}/${unit.slug}/community`,
    title: `Community · ${inUnit(unit.number)}`,
  },
  {
    name: "course challenge",
    path: `${course}/challenge`,
    title: `Course challenge · ${sample.shortTitle} · Grade A+`,
  },
  {
    name: "mixed review",
    path: async (s) => {
      const { error } = await admin.from("topic_mastery").upsert(
        unit.topics.slice(0, 2).map((t) => ({
          user_id: s.id,
          topic_id: t.id,
          unit_id: unit.id,
          course_id: sample.id,
          level: "familiar",
        })),
      );
      if (error) throw error;
      return `${course}/mixed`;
    },
    title: `Mixed review · ${sample.shortTitle} · Grade A+`,
  },
  {
    name: "review",
    path: async (s) => {
      await startedQuiz(s);
      return "/review";
    },
    title: "Review · Grade A+",
  },
  { name: "groups", path: "/groups", title: "Groups · Grade A+" },
  { name: "leaderboard", path: "/leaderboard", title: "Leaderboard · Grade A+" },
  { name: "settings", path: "/settings", title: "Settings · Grade A+" },
  { name: "privacy", path: "/privacy", title: "Privacy · Grade A+" },
  { name: "terms", path: "/terms", title: "Terms · Grade A+" },
  { name: "about", path: "/about", title: "About · Grade A+" },
  {
    name: "community guidelines",
    path: "/community-guidelines",
    title: "Community guidelines · Grade A+",
  },
];

export const pathOf = async ({ path }: Visit, student: TestUser) =>
  typeof path === "string" ? path : path(student);
