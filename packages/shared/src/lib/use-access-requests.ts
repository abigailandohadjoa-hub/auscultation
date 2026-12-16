"use client";
import { useCallback, useEffect, useState } from "react";
import type { PatientAccessRequest } from "./model";
import { loadAccessRequests } from "./patient-access";
import { errorMessage } from "./errors";
import { useWorkspace } from "../components/workspace-context";

/** Access requests for the current workspace; null until the database supports them. */
export function useAccessRequests() {
  const { workspace, snapshot } = useWorkspace();
  const [requests, setRequests] = useState<PatientAccessRequest[] | null | undefined>(undefined);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      setRequests(await loadAccessRequests(workspace.id));
      setError("");
    } catch (failure) {
      setError(errorMessage(failure, "Access requests could not be loaded."));
    }
  }, [workspace.id]);
  useEffect(() => {
    void load();
    // Reload whenever the workspace's data refreshes.
  }, [load, snapshot]);
  return { requests, error, reload: load, loading: requests === undefined };
}
