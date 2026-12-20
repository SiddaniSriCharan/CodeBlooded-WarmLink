export const WARMLINK_CHART_PALETTE = {
  primaryCyan: '#65C7F3',
  skyBlue: '#429ED8',
  teal: '#43C6AC',
  softPurple: '#A78BFA',
  warmAmber: '#F4B860',
  coral: '#F08080',
  mutedBlue: '#789BC4',
  softMint: '#8DD9C1',
}

export const CATEGORY_CHART_COLORS = [
  WARMLINK_CHART_PALETTE.primaryCyan,
  WARMLINK_CHART_PALETTE.teal,
  WARMLINK_CHART_PALETTE.softPurple,
  WARMLINK_CHART_PALETTE.warmAmber,
  WARMLINK_CHART_PALETTE.skyBlue,
  WARMLINK_CHART_PALETTE.coral,
  WARMLINK_CHART_PALETTE.softMint,
  WARMLINK_CHART_PALETTE.mutedBlue,
]

export const STATUS_METRIC_COLORS = {
  Available: WARMLINK_CHART_PALETTE.primaryCyan,
  Reserved: WARMLINK_CHART_PALETTE.softPurple,
  'Picked Up': WARMLINK_CHART_PALETTE.warmAmber,
  Delivered: WARMLINK_CHART_PALETTE.teal,
}

export const CHART_THEME = {
  primaryText: '#EAF4FF',
  secondaryText: '#A9BCD0',
  gridLine: '#263B52',
  segmentBorder: '#0B1A2E',
  tooltipContentStyle: {
    backgroundColor: '#102238',
    border: '1px solid #31516D',
    borderRadius: '8px',
    color: '#EAF4FF',
  },
  tooltipItemStyle: {
    color: '#EAF4FF',
  },
  tooltipLabelStyle: {
    color: '#A9BCD0',
  },
  barHoverCursor: {
    fill: 'rgba(101, 199, 243, 0.08)',
  },
  legendWrapperStyle: {
    color: '#EAF4FF',
  },
}
