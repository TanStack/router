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

export async function isCurrent(pr, repository, candidate, api = request) {
  const live = await api(`pulls/${pr.number}`)
  return (
    live.number === pr.number &&
    live.state === 'open' &&
    ['base', 'head'].every(
      (side) =>
        live[side].repo?.id === repository.id &&
        live[side].ref === pr[side].ref &&
        live[side].sha === pr[side].sha,
    ) &&
    candidate ===
      (pr.base.ref === 'main' ? live.merge_commit_sha : live.head.sha)
  )
}

export async function upsert(pr, repository, candidate, body, api = request) {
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
  if (!(await isCurrent(pr, repository, candidate, api))) {
    console.log('Skipping stale bundle-size comparison.')
    return
  }

  if (existing) {
    await api(`issues/comments/${existing.id}`, 'PATCH', body)
  } else {
    await api(comments, 'POST', body)
  }
}
