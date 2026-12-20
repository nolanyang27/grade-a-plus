"use client";
import { useState, type ComponentType } from "react";
import { useToast } from "@/components/ui/toast";
import type { ProblemDialogProps } from "./problem-dialog";

/** Opens "Report a problem". Its code loads the first time it opens. */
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
