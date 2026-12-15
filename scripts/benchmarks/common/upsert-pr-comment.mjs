const marker = '<!-- bundle-size-benchmark -->\n'

async function request(endpoint, method = 'GET', body) {
  const response = await fetch(
    `${process.env.GITHUB_API_URL}/repos/${process.env.GITHUB_REPOSITORY}/${endpoint}`,
    {
      method,
      redirect: 'error',
      headers: {
        Authorization: `Bearer ${process.env.GH_TOKEN}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
      },
      body: body && JSON.stringify({ body }),
    },
  )
  if (!response.ok) {
    throw new Error(`${method} ${endpoint} failed (${response.status})`)
  }
  return response.json()
}

async function matchesPR(pr, repository, { candidate, baseSha }, api) {
  const live = await api(`pulls/${pr.number}`)
  return (
    live.number === pr.number &&
    live.state === 'open' &&
    live.head.sha === pr.head.sha &&
    ['base', 'head'].every(
      (side) =>
        live[side].repo?.id === repository.id &&
        live[side].ref === pr[side].ref,
    ) &&
    (pr.base.ref === 'main'
      ? candidate === live.merge_commit_sha
      : candidate === live.head.sha &&
        baseSha === pr.base.sha &&
        baseSha === live.base.sha)
  )
}

export async function isCurrent(pr, repository, comparison, api = request) {
  if (!(await matchesPR(pr, repository, comparison, api))) {
    return false
  }
  const { candidate, baseSha } = comparison
  if (pr.base.ref === 'main') {
    const { parents } = await api(`git/commits/${candidate}`)
    if (
      parents.length !== 2 ||
      parents[0].sha !== baseSha ||
      parents[1].sha !== pr.head.sha
    ) {
      return false
    }
  }
  // The PR and workflow run can both report a stale base SHA.
  const ref = pr.base.ref.split('/').map(encodeURIComponent).join('/')
  const tip = await api(`git/ref/heads/${ref}`)
  return (
    tip.object.sha === baseSha && matchesPR(pr, repository, comparison, api)
  )
}

export async function upsert(pr, repository, comparison, body, api = request) {
  const { number } = pr
  if (
    !Number.isSafeInteger(number) ||
    number <= 0 ||
    !Number.isSafeInteger(repository.id) ||
    pr.head.repo?.id !== repository.id ||
    pr.base.repo?.id !== repository.id ||
    !body.startsWith(marker) ||
    body.length > 65536
  ) {
    throw new Error('Expected a same-repository PR and a bundle-size report')
  }

  const comments = `issues/${number}/comments`
  let existing
  for (let page = 1; ; page++) {
    const batch = await api(`${comments}?per_page=100&page=${page}`)
    existing = batch.find(
      (comment) =>
        comment.user?.id === 41898282 &&
        comment.user.login === 'github-actions[bot]' &&
        comment.body?.startsWith(marker),
    )
    if (existing || batch.length < 100) {
      break
    }
  }

  // Re-read immediately before writing. A retarget can preserve both SHAs.
  if (!(await isCurrent(pr, repository, comparison, api))) {
    console.log('Skipping stale bundle-size comparison.')
    return
  }

  if (existing) {
    await api(`issues/comments/${existing.id}`, 'PATCH', body)
  } else {
    await api(comments, 'POST', body)
  }
}
