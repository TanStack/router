import { existsSync, readFileSync, statSync } from 'node:fs'
import { extname, relative, resolve, sep } from 'node:path'
import { glob } from 'tinyglobby'
// @ts-ignore Could not find a declaration file for module 'markdown-link-extractor'.
import markdownLinkExtractor from 'markdown-link-extractor'

const errors: Array<{
  file: string
  link: string
  resolvedPath: string
  reason: string
}> = []

function isRelativeLink(link: string) {
  return (
    !link.startsWith('/') &&
    !link.startsWith('http://') &&
    !link.startsWith('https://') &&
    !link.startsWith('//') &&
    !link.startsWith('#') &&
    !link.startsWith('mailto:')
  )
}

/** Remove any trailing .md */
function stripExtension(p: string): string {
  return p.replace(`${extname(p)}`, '')
}

function repoPath(file: string) {
  return relative('.', file).replaceAll(sep, '/')
}

function relativeLinkExists(link: string, file: string): boolean {
  // Remove hash if present
  const linkWithoutHash = link.split('#')[0]
  // If the link is empty after removing hash, it's not a file
  if (!linkWithoutHash) {
    return false
  }

  // Strip the file/link extensions
  const filePath = stripExtension(file)
  const linkPath = stripExtension(linkWithoutHash)

  // Resolve the path relative to the markdown file's directory
  // Nav up a level to simulate how links are resolved on the web
  let absPath = resolve(filePath, '..', linkPath)

  // Ensure the resolved path is within /docs
  const path = repoPath(absPath)
  if (!path.startsWith('docs/')) {
    errors.push({
      link,
      file,
      resolvedPath: absPath,
      reason: 'Path outside /docs',
    })
    return false
  }

  // Both documentation sites serve framework examples from the same tree.
  const target = path.replace(
    /^docs\/(?:router\/|start\/)?framework\/([^/]+)\/examples\//,
    'examples/$1/',
  )

  let exists = false

  if (target.startsWith('examples/')) {
    absPath = resolve(target)
    exists =
      statSync(absPath, { throwIfNoEntry: false })?.isDirectory() ?? false
  } else {
    // For non-examples, we want to check if the .md file exists
    if (!absPath.endsWith('.md')) {
      absPath = `${absPath}.md`
    }
    exists = existsSync(absPath)
  }

  if (!exists) {
    errors.push({
      link,
      file,
      resolvedPath: absPath,
      reason: 'Not found',
    })
  }
  return exists
}

async function verifyMarkdownLinks() {
  const docs = new Set(
    await glob('docs/**/*.md', { ignore: ['**/node_modules/**'] }),
  )
  const args = process.argv.slice(2)
  const files = args[0] === '--' ? args.slice(1) : args
  const markdownFiles = args.length ? new Set(files.map(repoPath)) : docs

  if (!markdownFiles.size) {
    console.error('No Markdown files selected in docs/')
    process.exit(1)
  }
  for (const file of markdownFiles) {
    if (!docs.has(file)) {
      console.error(`Expected an existing Markdown file in docs/: ${file}`)
      process.exit(1)
    }
  }

  console.log(`Found ${markdownFiles.size} markdown files\n`)

  for (const file of markdownFiles) {
    const content = readFileSync(file, 'utf-8')
    const links: Array<string> = markdownLinkExtractor(content)

    const relativeLinks = links.filter((link: string) => {
      return isRelativeLink(link)
    })

    if (relativeLinks.length > 0) {
      relativeLinks.forEach((link) => {
        relativeLinkExists(link, file)
      })
    }
  }

  if (errors.length > 0) {
    console.log(`\n❌ Found ${errors.length} broken links:`)
    errors.forEach((err) => {
      console.log(
        `${err.file}\n  link:      ${err.link}\n  resolved:  ${err.resolvedPath}\n  why:       ${err.reason}\n`,
      )
    })
    process.exit(1)
  } else {
    console.log('\n✅ No broken links found!')
  }
}

await verifyMarkdownLinks()
