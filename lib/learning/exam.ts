export type Exam = { date: string; late?: string };

/** The day, unless it has passed. `today` is a date in California. */
export const upcoming = (day: string | null | undefined, today: string) => (day && day >= today ? day : null);

/** The test a course is working toward. A date the student set wins until it passes. Then it's the AP exam. */
export function nextTest(today: string, testDate?: string | null, examDate?: string | null) {
  const date = upcoming(testDate, today) ?? upcoming(examDate, today);
  return date ? { date, isExam: date === examDate } : null;
}
