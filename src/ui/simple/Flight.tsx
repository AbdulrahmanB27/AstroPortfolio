import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { Portfolio } from '../../content/schema'
import { Stops } from './Stops'
import { addRail } from './useScrollFx'

type Job = Portfolio['experience'][number]

/** How much path there is before the first station and after the last, in legs (a leg is one station to the next). */
const LEAD_IN = 0.8
const LEAD_OUT = 1.6
/** How far the craft flies along for a pixel the page scrolls down. */
const PACE = 1.5
/** The path's height where it has run `u` legs: -1 at the top of its band, 1 at the foot. A slow climb and dive. */
const wave = (u: number) => 0.58 * Math.sin(u * 1.7 + 0.5) + 0.3 * Math.sin(u * 0.74 + 2)
const slope = (u: number) => 0.58 * 1.7 * Math.cos(u * 1.7 + 0.5) + 0.3 * 0.74 * Math.cos(u * 0.74 + 2)
/** the same height as a share of the band, 0 at its top */
const down = (u: number) => 0.5 + 0.38 * wave(u)

const span = (start: string, end: string) => [start, end].filter(Boolean).join(' – ')

/**
 * Experience on a wide window: a flight path that runs sideways. The scene holds still under the heading
 * while the page scrolls, and the scroll carries a small craft along the path from one job to the next:
 * the path is whole behind the craft and dashed ahead of it, and every job is a station on it, with its
 * year under the path. Every job is in the page in full, in reading order.
 */
export function Flight({ jobs, head }: { jobs: Job[]; head: ReactNode }) {
  const [at, setAt] = useState(0)
  const track = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const legs = jobs.length - 1
  const length = LEAD_IN + legs + LEAD_OUT
  // the path as a drawing 100 units to the leg and 100 tall; it is stretched to its band
  const path = useMemo(() => {
    const points: string[] = []
    for (let u = -LEAD_IN; u <= legs + LEAD_OUT + 0.001; u += 0.04) points.push(`${((u + LEAD_IN) * 100).toFixed(1)} ${(down(u) * 100).toFixed(2)}`)
    return `M${points.join('L')}`
  }, [legs])

  useEffect(() => {
    const whole = track.current
    const held = stage.current
    if (!whole || !held) return
    const strips = [...held.querySelectorAll<HTMLElement>('.flight__strip')]
    const craft = held.querySelector<HTMLElement>('.flight__craft')
    const band = held.querySelector<HTMLElement>('.flight__band')
    if (!craft || !band) return
    let flown = 0
    let drawn = -1
    let rise = 0
    let high = 0
    let passing = -1
    return addRail({
      read() {
        // The scene is held at the top of its track, so how far it has been carried down the track is how far
        // the page has scrolled through it, and the craft has flown PACE times that. The track runs on a
        // little after the last station, where the craft waits.
        const leg = strips[0].offsetWidth / length
        flown = Math.min(legs, Math.max(0, ((held.getBoundingClientRect().top - whole.getBoundingClientRect().top) * PACE) / leg))
        // how steep the path is on screen: its band's height against a leg's length
        high = band.offsetHeight
        rise = (0.38 * high) / leg
      },
      write() {
        if (flown === drawn) return
        drawn = flown
        // the sky goes by under the craft, which only climbs and dives
        for (const strip of strips) strip.style.transform = `translate3d(calc(var(--leg) * ${(-flown).toFixed(4)}), 0, 0)`
        craft.style.transform = `translate3d(0, ${(down(flown) * high).toFixed(1)}px, 0) rotate(${Math.atan(slope(flown) * rise).toFixed(4)}rad)`
        if (Math.round(flown) !== passing) {
          passing = Math.round(flown)
          setAt(passing)
        }
      },
    })
  }, [legs, length])

  const strip = { '--length': length, '--lead': LEAD_IN } as CSSProperties
  const line = (
    <svg viewBox={`0 0 ${(length * 100).toFixed(0)} 100`} preserveAspectRatio="none">
      <path d={path} />
    </svg>
  )
  return (
    <div className="flight" ref={track} style={{ '--legs': legs, '--pace': PACE } as CSSProperties}>
      <Stops names={jobs.map((e) => e.id)} />
      <div className="flight__stage" ref={stage}>
        {head}
        <div className="flight__sky">
          <ol className="flight__strip flight__stops" style={strip}>
            {jobs.map((e, i) => (
              <li key={e.id} className={i === at ? 'is-here' : undefined} style={{ '--k': i, '--down': down(i).toFixed(4) } as CSSProperties}>
                <div className="flight__card">
                  <h3>{e.title}</h3>
                  <p className="sentry__where">{e.org}</p>
                  {e.summary && <p>{e.summary}</p>}
                  {e.highlights.length > 0 && (
                    <ul className="slist">
                      {e.highlights.map((h) => (
                        <li key={h}>{h}</li>
                      ))}
                    </ul>
                  )}
                </div>
                <p className="flight__when">{span(e.start, e.end)}</p>
              </li>
            ))}
          </ol>
          {/* the path twice, each copy seen through its own window: behind the craft it is whole, ahead it is dashed */}
          <div className="flight__band" aria-hidden="true">
            <div className="flight__window flight__window--behind">
              <div className="flight__strip" style={strip}>
                {line}
              </div>
            </div>
            <div className="flight__window flight__window--ahead">
              <div className="flight__strip" style={strip}>
                {line}
              </div>
            </div>
            <span className="flight__craft">
              <svg viewBox="-22 -10 44 20">
                <path d="M20 0 L-12 -8 L-6 0 L-12 8 Z" />
              </svg>
            </span>
          </div>
          <p className={`flight__hint${at === legs ? ' is-done' : ''}`} aria-hidden="true">
            Scroll to fly on
          </p>
        </div>
      </div>
    </div>
  )
}
