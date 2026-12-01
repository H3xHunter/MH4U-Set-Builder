import { useEffect } from 'react'
import type { BuildState } from './build'
import type { DamageControls } from './damageControls'
import type { BuildStore } from './persistBuild'

/** Hands every change of the equipment or buff controls to the store (which debounces) and writes at once when the page is hidden or closed. */
export function useAutosave(store: BuildStore, build: BuildState, controls: DamageControls) {
  useEffect(() => {
    store.save({ build, controls })
  }, [store, build, controls])

  useEffect(() => {
    const onHide = () => document.visibilityState === 'hidden' && store.flush()
    window.addEventListener('pagehide', store.flush)
    document.addEventListener('visibilitychange', onHide)
    return () => {
      window.removeEventListener('pagehide', store.flush)
      document.removeEventListener('visibilitychange', onHide)
      store.flush()
    }
  }, [store])
}
