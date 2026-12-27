import { test } from '../../../streaming-ssr-assertions'
import { expectDocuments } from './documents'

test.skip(process.env.MODE !== 'preview', 'Only runs against vite preview')

test('vite preview streams the shell to a bot when explicitly enabled', async ({
  baseURL,
}) => {
  await expectDocuments(baseURL, { mode: 'stream', agent: 'bot', stream: true })
})
