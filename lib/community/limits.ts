// Shared with the browser. Keep the word lists out of this file.
export const MAX_LENGTH = 500;
export const KINDS = {
  question: "Question",
  mistake: "Possible mistake",
  tip: "Tip",
  general: "General",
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
