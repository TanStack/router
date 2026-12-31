import { createFileRoute } from '@tanstack/react-router'
import styles from '../styles/imported.module.css'

export const Route = createFileRoute('/imported-css')({
  component: ImportedCss,
})

function ImportedCss() {
  return (
    <p data-testid="imported-styled" className={styles.imported}>
      This should be purple if imported styles work
    </p>
  )
}
