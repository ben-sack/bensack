import { createContext } from 'react'

// Per-document module lifetime, never browser storage or runtime references.
export const workSession = { established: false, entranceConsumed: false }
export const WorkActive = createContext(true)
export const WorkEstablished = createContext(false)
