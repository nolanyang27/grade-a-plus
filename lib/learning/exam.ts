export type Exam = { date: string; late?: string };

/** The day, unless it has passed. `today` is a date in California. */
export const upcoming = (day: string | null | undefined, today: string) => (day && day >= today ? day : null);

/** The test a course is working toward: the student's own date or the AP exam, whichever comes first. */
export function nextTest(today: string, testDate?: string | null, examDate?: string | null) {
  const [date] = [upcoming(testDate, today), upcoming(examDate, today)].filter((d) => d !== null).sort();
  return date ? { date, isExam: date === examDate } : null;
}
