import { useState, useEffect } from "react";
import { getJobStatus } from "../services/api";

const POLL_MS = 3000;
const MAX_FAILURES = 3;            // tolerate brief network blips
const MAX_WAIT_MS = 5 * 60 * 1000; // stop polling after 5 minutes

const IDLE = { jobId: null, status: "pending", result: null, error: null };

export function useJobPoller(jobId) {
  // state is tagged with the job it belongs to, so a previous job's
  // result can never leak into the next one
  const [state, setState] = useState(IDLE);

  useEffect(() => {
    if (!jobId) return;

    let cancelled = false;
    let timer;
    let failures = 0;
    const startedAt = Date.now();

    const finish = (patch) => {
      if (!cancelled) setState({ jobId, status: "pending", result: null, error: null, ...patch });
    };

    async function poll() {
      try {
        const data = await getJobStatus(jobId);
        if (cancelled) return;
        failures = 0;

        if (data.status === "done") return finish({ status: "done", result: data.result });
        if (data.status === "failed") return finish({ status: "failed", error: data.error || "Something went wrong." });
        finish({ status: data.status });
      } catch (err) {
        if (cancelled) return;
        if (err.response?.status === 404) return finish({ status: "failed", error: "Job not found." });
        if (++failures >= MAX_FAILURES) return finish({ status: "failed", error: "Could not reach server." });
      }

      if (Date.now() - startedAt > MAX_WAIT_MS) return finish({ status: "failed", error: "This is taking too long. Please try again." });
      timer = setTimeout(poll, POLL_MS); // next poll only after this one finished
    }

    timer = setTimeout(poll, POLL_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [jobId]);

  return state.jobId === jobId ? state : IDLE;
}
