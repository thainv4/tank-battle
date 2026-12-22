import { setTimeout as sleep } from "node:timers/promises";
import type { MatchResult } from "@tank/protocol";

/** Hands a match result to the account service. */
export type ReportResult = (result: MatchResult) => Promise<void>;

const RETRY_AFTER = [1000, 5000, 20_000];
const TIMEOUT = 10_000;

/**
 * Post results to the account service and try again when it is unreachable or fails; the match id
 * makes repeated deliveries harmless. Throws once every attempt failed.
 */
export function resultReporter(
  apiUrl: string,
  serviceToken: string,
  delays: readonly number[] = RETRY_AFTER,
): ReportResult {
  if (!apiUrl) return () => Promise.resolve();
  const url = new URL("internal/matches", apiUrl.endsWith("/") ? apiUrl : `${apiUrl}/`);
  const attempt = async (result: MatchResult): Promise<string | null> => {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${serviceToken}` },
        body: JSON.stringify(result),
        signal: AbortSignal.timeout(TIMEOUT),
      });
      return response.ok ? null : `HTTP ${response.status}`;
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  };
  return async (result) => {
    let failure = await attempt(result);
    for (const delay of delays) {
      // Sending the same thing again cannot help when the service calls it wrong.
      if (failure === null || /^HTTP 4/.test(failure)) break;
      await sleep(delay);
      failure = await attempt(result);
    }
    if (failure !== null) throw new Error(`Match ${result.id} was not reported: ${failure}`);
  };
}
