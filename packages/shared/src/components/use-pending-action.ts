"use client";
import { useEffect } from "react";
import { useWorkspace } from "./workspace-context";

export function usePendingAction(busy: boolean) {
  const { setModalBusy } = useWorkspace();
  useEffect(() => {
    setModalBusy(busy);
    return () => setModalBusy(false);
  }, [busy, setModalBusy]);
}
