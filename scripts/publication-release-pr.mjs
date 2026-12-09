import { execFileSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

const shaPattern = /^[a-f0-9]{40}$/;
const inputPattern = /^[a-f0-9]{64}$/;
const studentPattern = /^[a-z0-9]+(?:_[a-z0-9]+)*$/;
const repositoryPattern = /^[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9_.-]+$/;

function git(root, ...args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }).trim();
}

function githubRepository(remote) {
  const match = remote.match(/^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([^?#]+)$/);
  const name = match?.[1].replace(/\/$/, '').replace(/\.git$/, '');
  if (!name || !repositoryPattern.test(name)) throw new Error('Release requires a single GitHub origin');
  return name;
}

function parseRefs(output) {
  const refs = new Map();
  for (const line of output.split('\n').filter(Boolean)) {
    const [sha, ref, extra] = line.split('\t');
    if (!shaPattern.test(sha) || !ref || extra || refs.has(ref)) throw new Error('Invalid remote Git refs');
    refs.set(ref, sha);
  }
  return refs;
}

function transport(root) {
  const remotes = direction => git(root, 'remote', 'get-url', '--all', ...direction, 'origin').split('\n');
  const fetchUrls = remotes([]);
  const pushUrls = remotes(['--push']);
  if (fetchUrls.length !== 1 || pushUrls.length !== 1) throw new Error('Release requires one fetch and push origin');
  const repository = githubRepository(fetchUrls[0]);
  if (githubRepository(pushUrls[0]).toLowerCase() !== repository.toLowerCase()) {
    throw new Error('Release fetch and push origins must match');
  }
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  if (!token) throw new Error('Set GH_TOKEN or GITHUB_TOKEN for release pull requests');

  async function github(route, body) {
    const response = await fetch(`https://api.github.com/repos/${repository}${route}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json', 'X-GitHub-Api-Version': '2022-11-28' },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(20000)
    });
    if (!response.ok) throw new Error(`GitHub pull request API returned ${response.status}`);
    if (response.headers.get('link')?.includes('rel="next"')) throw new Error('Release pull request list is incomplete');
    return response.json();
  }

  return {
    repository,
    async readRefs(ref) {
      return parseRefs(git(root, 'ls-remote', '--refs', 'origin', 'refs/heads/main', ref));
    },
    async createBranch(ref, sha) {
      // An empty lease is a compare-and-create operation. It rejects every existing remote ref.
      git(root, 'push', '--no-follow-tags', '--recurse-submodules=no',
        '--force-with-lease=' + ref + ':', 'origin', sha + ':' + ref);
    },
    listPulls(query) { return github('/pulls?' + query); },
    createPull(body) { return github('/pulls', body); }
  };
}

function checkPull(pull, release, repository, status) {
  const sameRepository = value => value?.full_name?.toLowerCase() === repository.toLowerCase();
  if (pull?.state !== 'open' || pull.draft !== false || pull.head?.ref !== release.commit.branch ||
      pull.head.sha !== release.commit.sha || !sameRepository(pull.head.repo) ||
      pull.base?.ref !== 'main' || !sameRepository(pull.base.repo) ||
      !Number.isSafeInteger(pull.number) || pull.number < 1) {
    throw new Error('GitHub pull request does not match the reviewed release');
  }
  if (pull.base.sha !== release.baseSha) {
    throw new Error(`GitHub PR #${pull.number} has an advanced base. Revalidate before continuing.`);
  }
  return { status, number: pull.number, url: `https://github.com/${repository}/pull/${pull.number}`,
    sha: pull.head.sha, baseSha: pull.base.sha, repository };
}

export async function openReleasePullRequest(root, release, remote) {
  const { baseSha, student, date, intentHash, inputHash, commit } = release;
  if (release.status !== 'ready' || !release.validation || !shaPattern.test(baseSha) ||
      !studentPattern.test(student) || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !inputPattern.test(intentHash) || !inputPattern.test(inputHash)) {
    throw new Error('Pull request requires a validated release');
  }
  if (commit?.status === 'noop') return { status: 'noop' };
  const expectedBranch = `publication/${student}/${date}-${inputHash.slice(0, 12)}-${baseSha.slice(0, 12)}`;
  if (!['created', 'existing'].includes(commit?.status) || commit.branch !== expectedBranch ||
      !shaPattern.test(commit.sha)) throw new Error('Pull request requires the exact validated candidate commit');
  const connection = remote ?? transport(root);
  const { repository } = connection;
  const [owner] = repository.split('/');
  const ref = 'refs/heads/' + commit.branch;
  const query = new URLSearchParams({ state: 'open', base: 'main', head: `${owner}:${commit.branch}`, per_page: '100' });
  const findPull = async () => {
    const pulls = await connection.listPulls(query);
    if (!Array.isArray(pulls) || pulls.length > 1) throw new Error('Release pull request match is ambiguous');
    return pulls.length ? checkPull(pulls[0], release, repository, 'existing') : null;
  };
  const checkRefs = refs => {
    if (refs.get('refs/heads/main') !== baseSha) throw new Error('Main advanced. Revalidate the release before opening a PR.');
    const liveHead = refs.get(ref);
    if (liveHead && liveHead !== commit.sha) throw new Error('Remote release branch has a different commit');
    return liveHead;
  };

  const remoteHead = checkRefs(await connection.readRefs(ref));
  const existing = await findPull();
  if (existing) {
    if (checkRefs(await connection.readRefs(ref)) !== commit.sha) throw new Error('Missing published release branch');
    return existing;
  }
  if (!remoteHead) {
    try {
      await connection.createBranch(ref, commit.sha);
    } catch (error) {
      if (checkRefs(await connection.readRefs(ref)) !== commit.sha) throw error;
    }
  }
  if (checkRefs(await connection.readRefs(ref)) !== commit.sha) throw new Error('Git push did not publish the reviewed commit');

  let created;
  try {
    created = await connection.createPull({
      title: `Publish lesson for ${student} on ${date}`, head: commit.branch, base: 'main', draft: false,
      body: `Validated publication candidate for \`${student}\` on \`${date}\`.\n\n` +
        `- Reviewed base: \`${baseSha}\`\n- Candidate HEAD: \`${commit.sha}\`\n` +
        `- Intent SHA-256: \`${intentHash}\`\n- Input SHA-256: \`${inputHash}\`\n` +
        '- Canonical preflight, postflight, browser QA and no-op replay completed.'
    });
  } catch (error) {
    const concurrent = await findPull();
    if (concurrent && checkRefs(await connection.readRefs(ref)) === commit.sha) return concurrent;
    throw error;
  }
  const outcome = checkPull(created, release, repository, 'opened');
  try {
    if (checkRefs(await connection.readRefs(ref)) !== commit.sha) throw new Error('Remote release branch vanished');
  } catch (error) {
    throw new Error(`GitHub PR #${outcome.number} was opened and needs revalidation. ${error.message}`, { cause: error });
  }
  return outcome;
}

export async function waitForReleaseCI({
  pullRequest, collect, timeoutMs = 30 * 60_000, pollMs = 20_000, clock = Date.now, wait = delay
}) {
  const deadline = clock() + timeoutMs;
  let latest = null;
  do {
    try {
      latest = await collect({
        repository: pullRequest.repository, prNumber: pullRequest.number, head: pullRequest.sha
      });
    } catch (error) {
      if (error.code !== 'CI_EVIDENCE_CHANGED') return { status: 'blocked', error: error.message };
    }
    if (latest) {
      if (latest.identity?.prNumber !== pullRequest.number || latest.identity?.headSha !== pullRequest.sha ||
          latest.identity?.baseSha !== pullRequest.baseSha) {
        return { status: 'blocked', error: 'CI results do not match the reviewed release PR, HEAD and base' };
      }
      if (latest.status === 'success' || latest.status === 'blocked') return latest;
      if (latest.status !== 'pending') return { status: 'blocked', error: 'Unknown CI result' };
    }
    const remaining = deadline - clock();
    if (remaining <= 0) break;
    await wait(Math.min(pollMs, remaining));
  } while (clock() < deadline);
  return { status: 'pending', reason: 'ci-timeout', checks: latest?.checks ?? [] };
}
