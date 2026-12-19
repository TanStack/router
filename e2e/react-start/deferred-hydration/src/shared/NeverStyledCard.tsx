import styles from './never-card.module.css'
import './never-card-plain.css'

export function NeverStyledCard() {
  return (
    <div
      data-testid="css-never-card"
      className={`${styles.neverCard} dh-never-plain`}
    >
      Never Card CSS
    </div>
  )
}
