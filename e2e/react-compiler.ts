import type { Plugin } from 'vite'

// A successful build alone doesn't rule out a compiler bailout.
export function checkReactCompiler(...components: Array<string>) {
  const pending = new Set(components)
  const options = {
    target: '19' as const,
    logger: {
      logEvent(
        _file: string | null,
        event: { kind: string; fnName?: string | null },
      ) {
        if (event.kind === 'CompileSuccess' && event.fnName) {
          pending.delete(event.fnName)
        }
      },
    },
  }
  const check: Plugin = {
    name: 'check-react-compiler',
    applyToEnvironment: (env) => env.config.consumer === 'client',
    generateBundle() {
      if (pending.size) {
        this.error(`React Compiler skipped ${[...pending].join(', ')}`)
      }
    },
  }
  return { options, check }
}
