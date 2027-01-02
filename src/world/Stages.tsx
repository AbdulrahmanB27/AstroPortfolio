import { Component, Suspense, use, useEffect, useRef, type ReactNode, type RefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import type { EffectComposer } from 'postprocessing'
import type { Group, WebGLRenderer } from 'three'
import { page } from '../ui/firstScreen'
import { HOME, here } from '../state/places'
import { app, useApp } from '../state/store'
import { qa } from '../qa/params'
import { CockpitSet, cockpitLight } from './CockpitSet'
import { buildFinish, buildShadows, lightAllRound } from './groundwork'
import { HomeSet } from './HomeSet'
import { beginNext, settle, useParts, whenSettled, type Part } from './parts'
import { surfacesHere } from './planetMaterial'
import { afterFrame, briefly, buildShaders, buildsBeside, handOverPictures, preparing, type Pause, type Stage } from './prepare'
import { ProbeSet } from './ProbeSet'
import { Sky } from './Sky'
import { StarBody } from './StarBody'
import { starTextures } from './starNoise'
import { SystemSet } from './SystemSet'

/** An address that names a place in the scene may open on any part of it, so the loading screen waits for all of it. */
const everything = qa.view !== null || here.scene !== HOME || !/^(#simple)?\/*$/i.test(window.location.hash)

function useStage(): Stage {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const camera = useThree((s) => s.camera)
  return { gl, scene, camera }
}

/** Calls back once everything beside it has its files and stands in the scene. */
function Mounted({ then }: { then: () => void }) {
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when it is all there
  useEffect(() => then(), [])
  return null
}

function HomeView() {
  use(starTextures())
  return (
    <>
      <Sky />
      <StarBody />
      <HomeSet />
    </>
  )
}

/**
 * Gets the home view ready and says so (`onReady`): then it may be drawn. The loading screen lifts once it has been
 * drawn a few times.
 */
export function Home({ composer, onReady }: { composer: RefObject<EffectComposer | null> | null; onReady: () => void }) {
  const stage = useStage()
  const mounted = useRef<() => void>(undefined)
  const frames = useRef(0)
  useEffect(() => {
    let alive = true
    const files = new Promise<void>((done) => (mounted.current = done))
    const open = async () => {
      // what needs no files is built while they arrive
      const groundwork = [lightAllRound(stage), buildShadows(stage), composer && buildFinish(stage, () => composer.current)]
      for (const light of cockpitLight) light.makeRoom(stage.gl)
      await files
      page?.progress(0.84)
      await buildShaders(stage, [stage.scene], briefly)
      await handOverPictures(stage, [stage.scene], briefly)
      page?.progress(0.92)
      await Promise.all(groundwork)
      if (everything) await whenSettled()
      page?.progress(1)
      if (alive) onReady()
    }
    void open()
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once: the scene is got ready one time
  }, [])
  useFrame(() => {
    if (++frames.current !== 4) return
    app().set({ sceneReady: true })
    beginNext()
  })
  return (
    <Suspense fallback={null}>
      <HomeView />
      <Mounted then={() => mounted.current?.()} />
    </Suspense>
  )
}

/** A part that cannot be loaded leaves the rest of the scene alone. Whoever wants it is told (`whenHere`). */
class Alone extends Component<{ part: Part; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch() {
    settle(this.props.part, 'failed')
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

/** Resolves when no move is playing, or the one that is stands waiting for a part. */
const atRest = () =>
  new Promise<void>((rest) => {
    const look = () => {
      const { busy, held } = app()
      if (busy && !held) return
      stop()
      rest()
    }
    const stop = useApp.subscribe(look)
    look()
  })

/** A part of the scene that is got ready while the visitor is already looking at the home view, and not shown before it is. */
function Later({ part, pictures, children }: { part: Part; pictures?: (gl: WebGLRenderer, pause: Pause) => Promise<unknown>; children: ReactNode }) {
  const state = useParts((s) => s[part])
  const stage = useStage()
  const group = useRef<Group>(null)
  const prepare = async () => {
    const pause = everything ? briefly : afterFrame
    const things = [group.current!]
    // where getting ready holds the page, it is not done in the middle of a move
    if (!everything && !buildsBeside(stage.gl)) await atRest()
    preparing.now++
    try {
      await buildShaders(stage, things, pause)
      await pictures?.(stage.gl, pause)
      await handOverPictures(stage, things, pause)
      settle(part, 'here')
    } catch {
      settle(part, 'failed')
    } finally {
      preparing.now--
    }
  }
  if (state === 'later') return null
  return (
    <Alone part={part}>
      <Suspense fallback={null}>
        <group ref={group} visible={state === 'here'}>
          {children}
        </group>
        <Mounted then={() => void prepare()} />
      </Suspense>
    </Alone>
  )
}

async function fillCockpit(gl: WebGLRenderer, pause: Pause) {
  for (const light of cockpitLight) await light.fill(gl, pause)
}

export function LaterParts() {
  return (
    <>
      <Later part="system" pictures={surfacesHere}>
        <SystemSet />
      </Later>
      <Later part="cockpit" pictures={fillCockpit}>
        <CockpitSet />
      </Later>
      {/* (hidden until a project is opened) */}
      <Later part="probe">
        <ProbeSet />
      </Later>
    </>
  )
}
