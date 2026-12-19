// Shared with the browser. Keep the word lists out of this file.
export const MAX_LENGTH = 500;
export const KINDS = {
  general: "General",
  question: "Question",
  mistake: "Possible mistake",
  tip: "Tip",
} as const;
export type Kind = keyof typeof KINDS;
export const REASONS = {
  mean: "Mean or harassing",
  inappropriate: "Inappropriate",
  spam: "Spam",
  cheating: "Cheating or test answers",
  other: "Other",
} as const;
export type Reason = keyof typeof REASONS;
export const MAX_NOTE = 300;
export const tooLong = (max: number) => `Keep it to ${max} characters.`;
/** Stands for the support panel. Shown as plain text only if something can't show the panel. */
export const SUPPORT =
  "You don't have to handle this alone. Call or text 988 any time. It's free and confidential.";
