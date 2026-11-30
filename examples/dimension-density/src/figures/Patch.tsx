import './dims.css'

// Inline, at actual size: the patch of pixels a cell needs before it counts.
//   :inline-viz{kind=patch side=4}        a 4 × 4 dot
//   :inline-viz{kind=patch side=24 label=372}
export default function Patch(props: Record<string, unknown>) {
  const side = Math.max(1, Math.min(48, Number(props.side) || 4))
  const label = typeof props.label === 'string' ? props.label : ''
  return (
    <svg
      width={side}
      height={side}
      role="img"
      aria-label={`a ${side} by ${side} pixel patch`}
      style={{ display: 'inline-block', verticalAlign: side > 14 ? '-6px' : 'baseline', margin: '0 0.15em' }}
    >
      <rect width={side} height={side} style={{ fill: 'var(--dd-deep)' }} />
      {label && (
        <text
          x={side / 2}
          y={side / 2}
          textAnchor="middle"
          dominantBaseline="central"
          style={{ fill: 'var(--fig-bg)', fontFamily: 'var(--heading-font)', fontSize: 13, fontWeight: 600 }}
        >
          {label}
        </text>
      )}
    </svg>
  )
}
