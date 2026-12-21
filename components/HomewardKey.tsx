import styles from './HomewardKey.module.css'

// City edges candidate: offered when the car settles at the entrance road
// ('door') or has rolled out onto the paper at another edge ('edge'). Stays
// mounted while driving so it can fade both ways; hidden keys leave the tab
// order. Enter also takes it (drive mode, no billboard in reach).
export function HomewardKey({ shown, onClick }: { shown: boolean; onClick: () => void }) {
  return <button type="button" className={styles.key} data-shown={shown} data-homeward=""
    aria-hidden={!shown} tabIndex={shown ? 0 : -1} onClick={onClick}>
    <span className={styles.face}>
      <svg width="13" height="13" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
        <path d="M1 9.5 10 2l9 7.5-1.6 1.9L16 10.2V18h-4.5v-5.5h-3V18H4v-7.8l-1.4 1.2z" />
      </svg>
      head home?
      <kbd>enter</kbd>
    </span>
  </button>
}
