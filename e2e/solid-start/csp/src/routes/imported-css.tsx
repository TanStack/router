import { createFileRoute } from '@tanstack/solid-router'
import styles from '../styles/imported.module.css'

export const Route = createFileRoute('/imported-css')({
  component: ImportedCss,
})

function ImportedCss() {
  return (
    <p data-testid="imported-styled" class={styles.imported}>
      This should be purple if imported styles work
    </p>
  )
}
