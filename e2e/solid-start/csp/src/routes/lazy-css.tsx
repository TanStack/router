import { createFileRoute } from '@tanstack/solid-router'
import styles from '../styles/lazy.module.css'

export const Route = createFileRoute('/lazy-css')({
  component: LazyCss,
})

function LazyCss() {
  return (
    <p data-testid="lazy-styled" class={styles.lazy}>
      This should be purple if the CSS file of a lazy route works
    </p>
  )
}
