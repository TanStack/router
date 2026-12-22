import { execFileSync } from 'node:child_process'

export function resolveCommit(cwd: string, ref: string) {
  return execFileSync(
    'git',
    ['rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`],
    { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  ).trim()
}

export function archiveRevision(
  cwd: string,
  sha: string,
  paths: Array<string>,
  destination: string,
) {
  const archive = execFileSync(
    'git',
    ['archive', '--format=tar', sha, '--', ...paths],
    { cwd, maxBuffer: 1024 * 1024 * 1024 },
  )
  execFileSync('tar', ['-x', '-C', destination], { input: archive })
}
