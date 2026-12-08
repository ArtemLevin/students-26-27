import fs from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { classifyRetry, MAX_ATTEMPTS } from './retry-policy.mjs';

const workflowPath = '.github/workflows/heatmap-browser-audit.yml';
const uploadStep = 'Run actions/upload-artifact@v4';
const functionalStep = 'Verify every canonical skill in each cabinet';
const shaPattern = /^[a-f0-9]{40}$/;
const checkId = id => Number.isSafeInteger(id) && id > 0;
const block = reason => ({ retry: false, reason });
const logLine = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z) (.*)$/;

function isCandidate({ run, expected, repoId }) {
  return run.id === expected.id && run.head_sha === expected.head &&
    run.run_attempt === expected.attempt && run.run_attempt < MAX_ATTEMPTS &&
    run.status === 'completed' && run.conclusion === 'failure' &&
    run.path === workflowPath && run.event === 'pull_request' &&
    run.repository?.id === repoId && run.head_repository?.id === repoId &&
    run.pull_requests?.length === 1;
}

function currentPullRequest({ pr, run, repoId }) {
  const snapshot = run.pull_requests[0];
  return pr.number === snapshot.number && pr.state === 'open' && !pr.draft &&
    pr.head?.sha === run.head_sha && pr.head?.ref === run.head_branch &&
    pr.head?.repo?.id === repoId && pr.base?.repo?.id === repoId &&
    pr.base?.ref === 'main' && snapshot.base?.ref === 'main' &&
    pr.base?.sha === snapshot.base?.sha && shaPattern.test(pr.base?.sha ?? '');
}

function extractUploadError(log, step) {
  const start = Date.parse(step.started_at);
  const end = Date.parse(step.completed_at);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end) return null;
  const lines = log.split(/\r?\n/).map(line => line.match(logLine));
  const errors = lines.filter(line => line?.[2].startsWith('##[error]'));
  if (errors.length !== 1 || !errors[0][2].startsWith('##[error]Failed to CreateArtifact: ')) return null;
  const errorTime = Date.parse(errors[0][1]);
  if (!Number.isFinite(errorTime) || errorTime < start || errorTime >= end + 1000) return null;
  return lines.filter(line => line && Date.parse(line[1]) >= start && Date.parse(line[1]) < end + 1000)
    .map(line => line[2]).join('\n');
}

async function currentCandidate(api, repoId, expected) {
  const run = await api.run(expected.id);
  if (!isCandidate({ run, expected, repoId })) return null;
  const number = run.pull_requests[0].number;
  if (!checkId(number)) return null;
  const pr = await api.pr(number);
  return currentPullRequest({ pr, run, repoId }) ? { run, pr } : null;
}

export async function planRetry({ api, repoId, expected }) {
  if (!checkId(repoId) || !checkId(expected?.id) || !checkId(expected?.attempt) ||
      !shaPattern.test(expected?.head ?? '')) return block('invalid-run-identity');
  const candidate = await currentCandidate(api, repoId, expected);
  if (!candidate) return block('inactive-or-out-of-scope-run');
  const { run, pr } = candidate;
  const [baseWorkflow, headWorkflow] = await Promise.all([
    api.workflowBlob(pr.base.sha),
    api.workflowBlob(run.head_sha)
  ]);
  if (!shaPattern.test(baseWorkflow ?? '') || headWorkflow !== baseWorkflow) {
    return block('workflow-source-changed');
  }

  const { jobs, total_count: totalCount } = await api.jobs(run.id, run.run_attempt);
  if (!Array.isArray(jobs) || !jobs.length || jobs.length !== totalCount ||
      new Set(jobs.map(job => job.name)).size !== jobs.length ||
      jobs.some(job => job.run_id !== run.id || job.status !== 'completed' ||
        !['success', 'failure'].includes(job.conclusion) ||
        !/^(?:browser \([0-3]\)|parity-gate)$/.test(job.name))) {
    return block('incomplete-or-unexpected-job-evidence');
  }
  const failedGate = jobs.find(job => job.name === 'parity-gate' && job.conclusion === 'failure');
  const failedGateSteps = failedGate?.steps?.filter(step => step.conclusion === 'failure');
  if (failedGateSteps?.length !== 1 || failedGateSteps[0].name !== 'Run test "failure" = success') {
    return block('unclassified-parity-gate-failure');
  }
  const failures = jobs.filter(job => job.conclusion === 'failure' && job.name !== 'parity-gate');
  if (!failures.length) return block('no-eligible-job');
  let decision;
  for (const job of failures) {
    const failedSteps = job.steps?.filter(step => step.conclusion === 'failure');
    const step = failedSteps?.[0];
    if (!checkId(job.id) || failedSteps?.length !== 1 || step.name !== uploadStep ||
        job.steps.some(item => !['success', 'failure', 'skipped'].includes(item.conclusion)) ||
        !job.steps.some(item => item.name === functionalStep && item.conclusion === 'success')) {
      return block('functional-or-mixed-job-failure');
    }
    const log = extractUploadError(await api.jobLog(job.id), step);
    if (!log) return block('missing-upload-error-evidence');
    decision = classifyRetry({ conclusion: job.conclusion, attempt: run.run_attempt,
      failedSteps: [{ name: step.name, log }] });
    if (!decision.retry) return decision;
  }
  return decision;
}

export async function retryOnce({ api, repoId, expected, wait = sleep }) {
  const decision = await planRetry({ api, repoId, expected });
  if (!decision.retry) return decision;
  await wait(decision.delaySeconds * 1000);
  // Only the same terminal attempt on the same live PR can authorize the POST.
  if (!await currentCandidate(api, repoId, expected)) return block('run-changed-during-backoff');
  await api.rerunFailedJobs(expected.id);
  return decision;
}

class GitHubResponseError extends Error {
  constructor(status) {
    super('GitHub API request failed');
    this.status = status;
  }
}

function githubApi(repository, token) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository) || !token) throw new Error('GitHub API configuration is missing');
  const endpoint = `https://api.github.com/repos/${repository}`;
  async function request(path, { method = 'GET', log = false } = {}) {
    const response = await fetch(endpoint + path, {
      method,
      signal: AbortSignal.timeout(20000),
      redirect: 'manual',
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28' }
    });
    if (log && response.status === 302) {
      // The signed log URL is short-lived. Fetch it without the GitHub token.
      const location = new URL(response.headers.get('location'));
      if (location.protocol !== 'https:' || location.username || location.password) throw new Error('Invalid log URL');
      const logResponse = await fetch(location, { signal: AbortSignal.timeout(20000), redirect: 'error' });
      if (!logResponse.ok) throw new GitHubResponseError(logResponse.status);
      const reader = logResponse.body.getReader();
      const decoder = new TextDecoder();
      let bytes = 0;
      let text = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) return text + decoder.decode();
        bytes += value.byteLength;
        if (bytes > 2 * 1024 * 1024) {
          await reader.cancel();
          throw new Error('Job log exceeds allowed size');
        }
        text += decoder.decode(value, { stream: true });
      }
    }
    if (!response.ok || log) throw new GitHubResponseError(response.status);
    if (method === 'GET') return response.json();
  }
  return {
    run: id => request(`/actions/runs/${id}`),
    pr: number => request(`/pulls/${number}`),
    workflowBlob: async sha => (await request(`/contents/${workflowPath}?ref=${sha}`)).sha,
    jobs: (id, attempt) => request(`/actions/runs/${id}/attempts/${attempt}/jobs?per_page=25`),
    jobLog: id => request(`/actions/jobs/${id}/logs`, { log: true }),
    rerunFailedJobs: id => request(`/actions/runs/${id}/rerun-failed-jobs`, { method: 'POST' })
  };
}

async function main() {
  const event = JSON.parse(await fs.readFile(process.env.GITHUB_EVENT_PATH, 'utf8'));
  const run = event.workflow_run;
  const api = githubApi(process.env.GITHUB_REPOSITORY, process.env.GITHUB_TOKEN);
  const repoId = Number(process.env.GITHUB_REPOSITORY_ID);
  const expected = { id: run?.id, attempt: run?.run_attempt, head: run?.head_sha };
  for (;;) {
    const decision = await retryOnce({ api, repoId, expected });
    console.log(JSON.stringify({ run: expected.id, attempt: expected.attempt, ...decision }));
    if (!decision.retry || expected.attempt + 1 >= MAX_ATTEMPTS) return;
    expected.attempt += 1;
    // GitHub suppresses most events originating from GITHUB_TOKEN. Observe the
    // requested attempt directly so a second retry does not depend on a new event.
    const deadline = Date.now() + 24 * 60_000;
    while (Date.now() < deadline) {
      await sleep(20_000);
      const next = await api.run(expected.id);
      if (next.run_attempt > expected.attempt || next.head_sha !== expected.head) return;
      if (next.run_attempt === expected.attempt && next.status === 'completed') break;
    }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    // Network exceptions can carry signed redirect URLs in their causes.
    const reason = error instanceof GitHubResponseError ? `HTTP ${error.status}` : error.name;
    console.error(`Retry controller stopped (${reason}).`);
    process.exitCode = 1;
  });
}
