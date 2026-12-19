import { createLazyFileRoute } from '@tanstack/react-router'
import { Header } from '../components/Header'
import styles from '../styles/beta.module.css'

export const Route = createLazyFileRoute('/beta')({ component: Beta })

function Beta() {
  return (
    <div className={styles.page} data-testid="route-page" id="lazy-beta-page">
      <Header title="Beta" />
    </div>
  )
}
