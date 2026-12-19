import { expect, test } from "vitest";
import { pacificToday } from "@/lib/format";
import { nextTest, upcoming } from "@/lib/learning/exam";

const EXAM = "2027-05-03";

test("an exam date counts through its whole day in California, then it's gone", () => {
  const at = (iso: string) => upcoming(EXAM, pacificToday(new Date(iso)));
  expect(at("2027-05-03T06:59:59Z")).toBe(EXAM); // 11:59 pm on May 2
  expect(at("2027-05-03T07:00:00Z")).toBe(EXAM); // midnight, May 3
  expect(at("2027-05-04T06:59:59Z")).toBe(EXAM); // already May 4 in UTC
  expect(at("2027-05-04T07:00:00Z")).toBeNull(); // midnight, May 4
});

test("no date is no date", () => {
  expect(upcoming(undefined, EXAM)).toBeNull();
  expect(upcoming(null, EXAM)).toBeNull();
  expect(nextTest("2027-05-01", null, undefined)).toBeNull();
});

test("counts down to the student's date or the exam, whichever comes first", () => {
  expect(nextTest("2027-04-25", "2027-04-28", EXAM)).toEqual({ date: "2027-04-28", isExam: false });
  expect(nextTest(EXAM, "2027-05-28", EXAM)).toEqual({ date: EXAM, isExam: true });
  expect(nextTest("2027-05-27", "2027-05-28", EXAM)).toEqual({ date: "2027-05-28", isExam: false });
  expect(nextTest("2027-04-25", "2027-04-25", EXAM)).toEqual({ date: "2027-04-25", isExam: false });
});

test("the exam is next when the student set nothing, or their date has passed", () => {
  const exam = { date: EXAM, isExam: true };
  expect(nextTest("2027-04-25", null, EXAM)).toEqual(exam);
  expect(nextTest("2027-04-25", "2027-04-24", EXAM)).toEqual(exam);
  expect(nextTest(EXAM, null, EXAM)).toEqual(exam);
  expect(nextTest("2027-05-04", "2027-04-24", EXAM)).toBeNull();
});

test("a student who typed in the exam date themselves has one test, the exam", () => {
  expect(nextTest("2027-04-25", EXAM, EXAM)).toEqual({ date: EXAM, isExam: true });
});
