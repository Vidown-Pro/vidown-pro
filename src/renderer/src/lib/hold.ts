import { createContext } from 'react'

/** True while the schedule or a metered connection keeps queued downloads waiting. */
export const Held = createContext(false)
