import { cac } from 'cac'
import { getConfig } from '@tanstack/router-generator'
import { generate } from './generate'
import { watch } from './watch'
import { initializeNativeScript } from './native-init'
import type { NativeScriptPackageManager } from './native-init'

declare const __TSR_VERSION__: string

const NATIVE_PACKAGE_MANAGERS: ReadonlyArray<string> = ['npm', 'pnpm', 'yarn']

main()

export function main() {
  const cli = cac('tsr')

  cli
    .command('generate', 'Generate the routes for a project')
    .action(async () => {
      const config = getConfig()
      await generate(config, process.cwd())
    })

  cli
    .command(
      'watch',
      'Continuously watch and generate the routes for a project',
    )
    .action(() => {
      watch(process.cwd())
    })

  // cac matches only the first word of a command, so `native init` is one
  // command whose first argument selects the subcommand.
  cli
    .command(
      'native <command> [root]',
      'Manage a NativeScript target for this React app (commands: init)',
    )
    .usage(
      'native init [root]  Add an iOS and Android NativeScript target (root defaults to the current directory)',
    )
    .option('--app-id <id>', 'Reverse-DNS iOS and Android application id', {
      type: [String],
    })
    .option('--router-file <path>', 'App router module, relative to root', {
      type: [String],
    })
    .option(
      '--server-fn-base <url>',
      'Absolute deployed Start server-function endpoint',
      { type: [String] },
    )
    .option('--server-port <port>', 'Local TanStack Start server port', {
      default: 3000,
    })
    .option(
      '--adapter-version <version>',
      'NativeScript adapter package version, tag, or tarball',
      { type: [String] },
    )
    .option(
      '--package-manager <name>',
      'Package manager used to install dependencies (npm, pnpm, yarn)',
    )
    .option('--no-install', 'Skip installing dependencies after writing files')
    .option('--force', 'Replace conflicting managed files', { default: false })
    .action(async (command: string, root: string | undefined, options) => {
      if (command !== 'init') {
        console.error(`Unknown native command: ${command}\n`)
        process.exitCode = 1
        cli.outputHelp()
        return
      }

      const packageManager = options.packageManager as string | undefined
      if (
        packageManager !== undefined &&
        !NATIVE_PACKAGE_MANAGERS.includes(packageManager)
      ) {
        console.error(
          `Invalid --package-manager: ${packageManager} (expected ${NATIVE_PACKAGE_MANAGERS.join(', ')})`,
        )
        process.exitCode = 1
        return
      }

      const result = await initializeNativeScript({
        root: root ?? process.cwd(),
        appId: options.appId?.[0],
        routerFile: options.routerFile?.[0],
        serverFnBase: options.serverFnBase?.[0],
        serverPort: Number(options.serverPort),
        adapterVersion: options.adapterVersion?.[0],
        packageManager: packageManager as
          | NativeScriptPackageManager
          | undefined,
        install: options.install,
        force: options.force,
      })

      console.info(
        `Initialized the ${result.mode} NativeScript target in ${result.root}.`,
      )
      console.info(
        `Run ${result.packageManager} run ios or ${result.packageManager} run android.`,
      )
    })

  cli.help()
  cli.version(__TSR_VERSION__)

  try {
    cli.parse()
  } catch (err) {
    // cac throws `CACError` for invalid usage (unknown option, extra args)
    if (err instanceof Error && err.name === 'CACError') {
      console.error(err.message)
      process.exit(1)
    }
    throw err
  }

  if (!cli.matchedCommand && !cli.options.help && !cli.options.version) {
    // `tsr` and `tsr help` print help; unknown commands also exit with 1
    if (cli.args.length && cli.args[0] !== 'help') {
      console.error(`Unknown command: ${cli.args.join(' ')}\n`)
      process.exitCode = 1
    }
    cli.outputHelp()
  }
}
