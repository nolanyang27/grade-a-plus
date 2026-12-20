"use client";
import { useState, type ComponentType } from "react";
import { useToast } from "@/components/ui/toast";
import type { ProblemDialogProps } from "./problem-dialog";

/** Opens "Report a problem". It's on every page, so its code loads the first time it opens. */
export function useReportProblem() {
  const [ProblemDialog, setDialog] = useState<ComponentType<ProblemDialogProps>>();
  const [open, setOpen] = useState(false);
  const toast = useToast();
  const start = async () => {
    setOpen(true);
    if (ProblemDialog) return;
    try {
      const loaded = await import("./problem-dialog");
      setDialog(() => loaded.ProblemDialog);
    } catch {
      setOpen(false);
      toast("That didn't load. Check your connection and try again.");
    }
  };
  return { start, dialog: ProblemDialog && <ProblemDialog open={open} onClose={() => setOpen(false)} /> };
}

export function ReportProblemLink() {
  const { start, dialog } = useReportProblem();
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => void start()}
        className="hover:text-text inline-flex min-h-11 items-center"
      >
        Report a problem
      </button>
      {dialog}
    </>
  );
}
