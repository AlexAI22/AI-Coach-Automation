import { Page, Response } from '@playwright/test';

export type HttpError = { status: number; method: string; url: string };

export type WatchOptions = {
  /** Only collect responses whose URL contains this host fragment. */
  hostIncludes?: string;
  /** Return true for a (status, url) pair that should be tolerated (not reported). */
  allow?: (status: number, url: string) => boolean;
  /** Called for each tolerated error, e.g. to log it so it stays visible. */
  onAllowed?: (err: HttpError) => void;
};

/**
 * Disposers for every watcher started during the current test, drained by the
 * automatic `httpErrorWatchers` fixture in tests/support/fixtures.ts.
 *
 * The page these attach to is WORKER-scoped and lives for the whole run, so a
 * listener that is never removed keeps firing — and keeps appending to the
 * array of a test that finished long ago. Cleanup used to live in the `page`
 * fixture's teardown, which silently did nothing for the specs that take the
 * worker-scoped `sharedPage` directly (accountRoadmapCoachMeAnswers.spec.ts,
 * expansionPlanCoachMeAnswers.spec.ts): those never run the `page` fixture at
 * all. Owning the cleanup here makes it independent of which fixture a spec
 * happens to ask for.
 *
 * Module state is safe for this: it is per worker PROCESS, and a worker only
 * ever runs one test at a time.
 */
const activeWatchers = new Set<() => void>();

/**
 * Starts collecting HTTP 4xx/5xx responses from the page. Returns a live array
 * that fills as responses arrive — assert it is empty after the flow.
 *
 * `hostIncludes` scopes collection to the app's own requests (default the AI
 * Coach host) so unrelated third-party/telemetry errors don't cause false
 * failures. `allow` tolerates known transient errors while still surfacing them
 * via `onAllowed`.
 *
 * The listener is removed automatically when the test ends; callers do not have
 * to clean up.
 */
export function watchHttpErrors(page: Page, opts: WatchOptions = {}): HttpError[] {
  const { hostIncludes = 'aicoach.insight.com', allow, onAllowed } = opts;
  const errors: HttpError[] = [];
  const onResponse = (res: Response) => {
    const status = res.status();
    const url = res.url();
    if (status < 400 || !url.includes(hostIncludes)) return;
    const err: HttpError = { status, method: res.request().method(), url };
    if (allow?.(status, url)) {
      onAllowed?.(err);
      return;
    }
    errors.push(err);
  };
  page.on('response', onResponse);

  // Annotated, not inferred: the body references `dispose`, and an inferred
  // type would be circular.
  const dispose: () => void = () => {
    page.off('response', onResponse);
    activeWatchers.delete(dispose);
  };
  activeWatchers.add(dispose);

  return errors;
}

/**
 * Removes the listeners every watchHttpErrors() call added. Called once per
 * test by the automatic fixture; safe to call when there is nothing to remove.
 *
 * Targets only this module's own listeners — unlike the
 * `removeAllListeners('response')` this replaced, which would also have torn
 * down an unrelated listener (or a pending `page.waitForResponse()`) that
 * happened to be registered on the shared page.
 */
export function stopWatchingHttpErrors(): void {
  for (const dispose of [...activeWatchers]) dispose();
}
