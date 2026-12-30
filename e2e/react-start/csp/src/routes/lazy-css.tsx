import { createFileRoute } from '@tanstack/react-router'
import styles from '../styles/lazy.module.css'

export const Route = createFileRoute('/lazy-css')({
  component: LazyCss,
})

function LazyCss() {
  return (
    <p data-testid="lazy-styled" className={styles.lazy}>
      This should be purple if the CSS file of a lazy route works
    </p>
  )
}
