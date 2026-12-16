import { useEffect } from 'react'
import { useBootStore } from '../../state/boot'

/**
 * Pure #050505 black luxury fallback when WebGL is unavailable.
 */
export function OrbitalFallback({ reportReady = false }: { reportReady?: boolean }) {
  useEffect(() => {
    if (reportReady) {
      useBootStore.getState().mark({ envReady: true, assetsReady: true })
    }
  }, [reportReady])

  return (
    <div
      className="h-full w-full bg-[#050505]"
      aria-hidden
      style={{
        backgroundImage: 'radial-gradient(circle at 52% 48%, rgba(255, 255, 255, 0.06) 0%, #050505 62%)',
      }}
    >
      <svg viewBox="0 0 800 800" className="h-full w-full opacity-75" preserveAspectRatio="xMidYMid meet" fill="none">
        <g transform="translate(400 390)">
          <rect x="-155" y="-96" width="310" height="192" rx="14" fill="#23252c" stroke="#cfd3da" strokeOpacity="0.65" strokeWidth="1.5" transform="rotate(-8)" />
          <rect x="-132" y="-76" width="264" height="152" rx="8" stroke="#686d78" strokeOpacity="0.5" strokeWidth="1" transform="rotate(-8)" />
          <rect x="-106" y="-22" width="42" height="32" rx="5" fill="#d9c896" fillOpacity="0.8" transform="rotate(-8)" />
          <circle cx="135" cy="118" r="44" fill="#8b6216" stroke="#e4b74f" strokeWidth="2" />
          <circle cx="-130" cy="105" r="36" fill="#7c5612" stroke="#dfb046" strokeWidth="1.8" />
        </g>
      </svg>
    </div>
  )
}
