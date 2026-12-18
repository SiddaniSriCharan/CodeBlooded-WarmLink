
import './Snowfall.css'

const flakes = Array.from({ length: 45 }, (_, i) => ({
    id: i,
    left: `${(i * 37 + 11) % 100}%`,
    size: 14 + ((i * 13) % 25),
    duration: 12 + ((i * 7) % 15),
    delay: -((i * 3) % 25),
    drift: `${((i * 17) % 100) - 50}px`,
    blur: i % 4 === 0 ? '2px' : i % 3 === 0 ? '1px' : '0px',
    opacity: 0.45 + ((i * 11) % 50) / 100,
    shape: i % 3,
}))

function Snowflake({ shape }) {
    return (
        <svg viewBox="0 0 100 100" fill="none">
            <g
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
            >
                {[0, 60, 120].map((angle) => (
                    <g key={angle} transform={`rotate(${angle} 50 50)`}>
                        <path d="M50 5 V95" />

                        {shape === 0 && (
                            <>
                                <path d="M50 22 L38 12 M50 22 L62 12" />
                                <path d="M50 42 L35 27 M50 42 L65 27" />
                                <path d="M50 62 L35 77 M50 62 L65 77" />
                                <path d="M50 82 L38 92 M50 82 L62 92" />
                            </>
                        )}

                        {shape === 1 && (
                            <>
                                <path d="M50 25 L37 20 L37 30" />
                                <path d="M50 45 L65 38 L65 50" />
                                <path d="M50 65 L35 58 L35 70" />
                                <path d="M50 85 L63 80 L63 90" />
                            </>
                        )}

                        {shape === 2 && (
                            <>
                                <path d="M50 22 L38 30 L50 38 L62 30 Z" />
                                <path d="M50 50 L36 60 L50 70 L64 60 Z" />
                                <path d="M50 78 L42 84 L50 90 L58 84 Z" />
                            </>
                        )}
                    </g>
                ))}
            </g>
        </svg>
    )
}

export default function Snowfall() {
    return (
        <div className="snowfall" aria-hidden="true">
            {flakes.map((flake) => (
                <div
                    className="snowflake"
                    key={flake.id}
                    style={{
                        left: flake.left,
                        width: `${flake.size}px`,
                        height: `${flake.size}px`,
                        animationDuration: `${flake.duration}s`,
                        animationDelay: `${flake.delay}s`,
                        '--drift': flake.drift,
                        '--blur': flake.blur,
                        '--opacity': flake.opacity,
                    }}
                >
                    <div className="snowflake-rotate">
                        <Snowflake shape={flake.shape} />
                    </div>
                </div>
            ))}
        </div>
    )
}
