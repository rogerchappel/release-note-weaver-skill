import fs from 'node:fs';
import path from 'node:path';
import childProcess from 'node:child_process';

function readIfExists(filePath) {
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return '';
    throw error;
  }
}

function validateRepositoryPath(repoPath) {
  let stats;
  try {
    stats = fs.statSync(repoPath);
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw new Error(`Repository path does not exist: ${repoPath}`);
    }
    throw error;
  }

  if (!stats.isDirectory()) {
    throw new Error(`Repository path is not a directory: ${repoPath}`);
  }
}

function checkedTasks(tasksMarkdown) {
  return tasksMarkdown
    .split(/\r?\n/)
    .map((line) => line.match(/^\s*(?:[-*+]|\d+[.)])\s+\[x\]\s+(.+)$/i))
    .filter(Boolean)
    .map((match) => match[1].trim());
}

function uncheckedTasks(tasksMarkdown) {
  return tasksMarkdown
    .split(/\r?\n/)
    .map((line) => line.match(/^\s*(?:[-*+]|\d+[.)])\s+\[\s\]\s+(.+)$/i))
    .filter(Boolean)
    .map((match) => match[1].trim());
}

function malformedTaskChecklistEntries(tasksMarkdown) {
  return tasksMarkdown.split(/\r?\n/).some((line) =>
    /^\s*(?:[-*+]|\d+[.)])\s+\[[ xX]?\]\s*(?:$|\s)/.test(line)
    && !/^\s*(?:[-*+]|\d+[.)])\s+\[(?:x|X|\s)\]\s+\S/.test(line)
  );
}

function verificationLines(text) {
  const commandPattern = /^(?:(?:npm|npx|node|bash|pnpm|yarn|python|python3|pytest|uv|deno|bun|make|just|go test|cargo test|dotnet test|mvn|gradle|\.\/[^\s]+)(?:\s|$))/;
  const proseSentencePattern = /(?:[:;!?]|\s[-–—]\s|\b(?:should|must|was|were|is|are|will|has|have|had|can|could|would|did|does|do)\b).*?[.!?]$/i;

  const commands = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .map((line) => line.replace(/^(?:[-*+]|\d+[.)])\s+/, ''))
    .map((line) => line.match(/^`([^`]+)`(?:\s+.*)?$/)?.[1] ?? line)
    .filter((line) => commandPattern.test(line) && !proseSentencePattern.test(line));

  return [...new Set(commands)];
}

function gitCommits(repoPath) {
  const timeout = 2000;
  const options = { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout, killSignal: 'SIGKILL' };
  const runGit = (args) => {
    const child = childProcess.spawnSync('git', args, { ...options, detached: true });
    if (child.error?.code === 'ETIMEDOUT' && Number.isInteger(child.pid)) {
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch (error) {
        if (error.code !== 'ESRCH') throw error;
      }
    }
    if (child.error) throw child.error;
    if (child.status !== 0) throw new Error('Git evidence command failed');
    return child.stdout;
  };
  try {
    const topLevel = runGit(['-C', repoPath, 'rev-parse', '--show-toplevel']).trim();

    if (fs.realpathSync(topLevel) !== fs.realpathSync(repoPath)) {
      return { available: false, commits: [] };
    }

    const output = runGit(['-C', repoPath, 'log', '--oneline', '-8']);
    return { available: true, commits: output.split(/\r?\n/).filter(Boolean) };
  } catch {
    return { available: false, commits: [] };
  }
}

function bulletList(items, fallback) {
  if (items.length === 0) return [`- ${fallback}`];
  return items.map((item) => `- ${item}`);
}

const DEFAULT_SECTION_TITLES = {
  changes: 'Evidence-Backed Changes',
  verification: 'Verification',
  commits: 'Recent Commits',
  followUp: 'Limitations And Follow-Up',
  warnings: 'Warnings'
};

function buildMarkdown(evidence, warnings, sectionTitles = {}) {
  const titles = { ...DEFAULT_SECTION_TITLES, ...sectionTitles };
  const lines = [
    '# Release Candidate Notes',
    '',
    `## ${titles.changes}`,
    ...bulletList(evidence.completedTasks, 'No completed tasks found in docs/TASKS.md.'),
    '',
    `## ${titles.verification}`,
    ...bulletList(evidence.verification, 'No verification commands found in docs/VERIFY.md or docs/RELEASE_CANDIDATE.md.'),
    '',
    `## ${titles.commits}`,
    ...bulletList(evidence.commits, 'Git history not inspected or no commits found.'),
    '',
    `## ${titles.followUp}`,
    ...bulletList(evidence.openTasks, 'No unchecked tasks found.'),
    '',
    `## ${titles.warnings}`,
    ...bulletList(warnings, 'No missing evidence warnings.')
  ];

  return `${lines.join('\n')}\n`;
}

export function collectEvidence(repoPath = '.', options = {}) {
  const absolutePath = path.resolve(repoPath);
  validateRepositoryPath(absolutePath);
  const tasks = readIfExists(path.join(absolutePath, 'docs/TASKS.md'));
  const verify = [
    readIfExists(path.join(absolutePath, 'docs/VERIFY.md')),
    readIfExists(path.join(absolutePath, 'docs/RELEASE_CANDIDATE.md'))
  ].join('\n');

  const git = options.includeGit === false
    ? { available: false, commits: [] }
    : gitCommits(absolutePath);

  return {
    repoPath: absolutePath,
    completedTasks: checkedTasks(tasks),
    openTasks: uncheckedTasks(tasks),
    verification: verificationLines(verify),
    commits: git.commits,
    gitEvidenceAvailable: git.available
  };
}

export function weaveReleaseNote(repoPath = '.', options = {}) {
  const evidence = collectEvidence(repoPath, options);
  const tasks = readIfExists(path.join(evidence.repoPath, 'docs/TASKS.md'));
  const warnings = [];
  if (malformedTaskChecklistEntries(tasks)) {
    warnings.push('Malformed task checklist entries in docs/TASKS.md were omitted from task evidence.');
  }

  if (evidence.completedTasks.length === 0) warnings.push('Missing completed task evidence in docs/TASKS.md.');
  if (evidence.verification.length === 0) warnings.push('Missing verification command evidence.');
  if (options.includeGit !== false && !evidence.gitEvidenceAvailable) {
    warnings.push('Git evidence unavailable: repository operand must be a Git worktree root.');
  } else if (options.includeGit !== false && evidence.commits.length === 0) {
    warnings.push('No git commit evidence found.');
  }

  return {
    evidence,
    warnings,
    markdown: buildMarkdown(evidence, warnings, options.sectionTitles)
  };
}
