import { useEffect, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import PublicLayout from '../components/PublicLayout'
import { fetchInventorySummary, fetchPublicImpact } from '../api/client'
import {
  CATEGORY_CHART_COLORS,
  CHART_THEME,
  STATUS_METRIC_COLORS,
} from '../constants/chartTheme'

export default function ImpactPage() {
  const [inventory, setInventory] = useState(null)
  const [impact, setImpact] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    Promise.all([fetchInventorySummary(), fetchPublicImpact()])
      .then(([invRes, impRes]) => {
        if (!active) return
        setInventory(invRes)
        setImpact(impRes?.impact || null)
        setError('')
      })
      .catch((err) => {
        if (active) setError(err?.message || 'Failed to load live impact analytics')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [])

  const summary = inventory?.summary || {}
  const categoryData = (inventory?.byCategory || []).map((c) => ({
    name: c.category,
    value: c.totalQuantity,
  }))
  const regionalData = (inventory?.byCollectionPoint || []).map((cp) => ({
    name: cp.collectionPoint.replace(' Collection Centre', '').replace(' Relief Point', '').replace(' Donation Hub', '').replace(' Donation Centre', '').replace(' Relief Centre', ''),
    available: cp.availableQuantity,
    reserved: cp.reservedQuantity,
    delivered: cp.deliveredQuantity,
  }))
  const statusData = [
    { name: 'Available', count: summary.availableQuantity || 0 },
    { name: 'Reserved', count: summary.reservedQuantity || 0 },
    { name: 'Picked Up', count: summary.pickedUpQuantity || 0 },
    { name: 'Delivered', count: summary.deliveredQuantity || 0 },
  ]
  const recent = inventory?.recentActivity || []

  return (
    <PublicLayout>
      <section style={{ width: 'min(1200px, 92%)', margin: '0 auto', padding: '48px 0 72px' }}>
        <div className="section-heading" style={{ marginBottom: '32px' }}>
          <span className="eyebrow">LIVE DYNAMODB ANALYTICS</span>
          <h2>WarmLink <span>Impact Dashboard</span></h2>
          <p>Real-time breakdown of donations, regional reach, and delivery progress calculated directly from DynamoDB.</p>
        </div>

        {error && <p style={{ color: '#ff9b9b', textAlign: 'center', marginBottom: '24px' }}>{error}</p>}

        <div className="steps-grid" style={{ marginBottom: '32px' }}>
          <article className="step-card">
            <span className="step-num">TOTAL DONATIONS</span>
            <h3>{loading ? '—' : (summary.totalDonations ?? 0)}</h3>
            <p>Verified submissions</p>
          </article>
          <article className="step-card">
            <span className="step-num">ITEMS COLLECTED</span>
            <h3>{loading ? '—' : (summary.totalQuantity ?? 0)}</h3>
            <p>{summary.availableQuantity ?? 0} currently available</p>
          </article>
          <article className="step-card">
            <span className="step-num">ITEMS DELIVERED</span>
            <h3>{loading ? '—' : (summary.deliveredQuantity ?? 0)}</h3>
            <p>{summary.pickedUpQuantity ?? 0} picked up in transit</p>
          </article>
          <article className="step-card">
            <span className="step-num">NETWORK REACH</span>
            <h3>{loading ? '—' : (impact?.totalShelters ?? 0)} Shelters</h3>
            <p>{impact?.totalVolunteers ?? 0} active volunteers</p>
          </article>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '20px', marginBottom: '28px' }}>
          <article className="step-card" style={{ minHeight: '340px' }}>
            <span className="step-num">BY CATEGORY</span>
            <h3 style={{ marginBottom: '12px' }}>Donation Distribution</h3>
            <div style={{ width: '100%', height: '250px' }}>
              <ResponsiveContainer>
                <PieChart>
                  <Pie
                    data={categoryData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={88}
                    paddingAngle={3}
                    stroke={CHART_THEME.segmentBorder}
                    strokeWidth={2}
                  >
                    {categoryData.map((entry, idx) => (
                      <Cell
                        key={entry.name}
                        fill={CATEGORY_CHART_COLORS[idx % CATEGORY_CHART_COLORS.length]}
                        stroke={CHART_THEME.segmentBorder}
                        strokeWidth={2}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={CHART_THEME.tooltipContentStyle}
                    itemStyle={CHART_THEME.tooltipItemStyle}
                    labelStyle={CHART_THEME.tooltipLabelStyle}
                  />
                  <Legend wrapperStyle={CHART_THEME.legendWrapperStyle} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </article>

          <article className="step-card" style={{ minHeight: '340px' }}>
            <span className="step-num">LIFECYCLE STATUS</span>
            <h3 style={{ marginBottom: '12px' }}>Inventory Flow (Units)</h3>
            <div style={{ width: '100%', height: '250px' }}>
              <ResponsiveContainer>
                <BarChart data={statusData}>
                  <CartesianGrid strokeDasharray="3 3" stroke={CHART_THEME.gridLine} />
                  <XAxis
                    dataKey="name"
                    stroke={CHART_THEME.secondaryText}
                    tick={{ fill: CHART_THEME.secondaryText }}
                    axisLine={{ stroke: CHART_THEME.gridLine }}
                    tickLine={{ stroke: CHART_THEME.gridLine }}
                    fontSize={12}
                  />
                  <YAxis
                    stroke={CHART_THEME.secondaryText}
                    tick={{ fill: CHART_THEME.secondaryText }}
                    axisLine={{ stroke: CHART_THEME.gridLine }}
                    tickLine={{ stroke: CHART_THEME.gridLine }}
                    fontSize={12}
                  />
                  <Tooltip
                    cursor={CHART_THEME.barHoverCursor}
                    contentStyle={CHART_THEME.tooltipContentStyle}
                    itemStyle={CHART_THEME.tooltipItemStyle}
                    labelStyle={CHART_THEME.tooltipLabelStyle}
                  />
                  <Bar
                    dataKey="count"
                    radius={[8, 8, 0, 0]}
                    activeBar={{ fillOpacity: 0.85, stroke: CHART_THEME.primaryText, strokeWidth: 1 }}
                  >
                    {statusData.map((entry) => (
                      <Cell
                        key={entry.name}
                        fill={STATUS_METRIC_COLORS[entry.name] || CATEGORY_CHART_COLORS[0]}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </article>
        </div>

        <article className="step-card" style={{ marginBottom: '28px' }}>
          <span className="step-num">REGIONAL IMPACT (HYDERABAD)</span>
          <h3 style={{ marginBottom: '12px' }}>Stock by Collection Point</h3>
          <div style={{ width: '100%', height: '290px' }}>
            <ResponsiveContainer>
              <BarChart data={regionalData}>
                <CartesianGrid strokeDasharray="3 3" stroke={CHART_THEME.gridLine} />
                <XAxis
                  dataKey="name"
                  stroke={CHART_THEME.secondaryText}
                  tick={{ fill: CHART_THEME.secondaryText }}
                  axisLine={{ stroke: CHART_THEME.gridLine }}
                  tickLine={{ stroke: CHART_THEME.gridLine }}
                  fontSize={12}
                />
                <YAxis
                  stroke={CHART_THEME.secondaryText}
                  tick={{ fill: CHART_THEME.secondaryText }}
                  axisLine={{ stroke: CHART_THEME.gridLine }}
                  tickLine={{ stroke: CHART_THEME.gridLine }}
                  fontSize={12}
                />
                <Tooltip
                  cursor={CHART_THEME.barHoverCursor}
                  contentStyle={CHART_THEME.tooltipContentStyle}
                  itemStyle={CHART_THEME.tooltipItemStyle}
                  labelStyle={CHART_THEME.tooltipLabelStyle}
                />
                <Legend wrapperStyle={CHART_THEME.legendWrapperStyle} />
                <Bar
                  dataKey="available"
                  name="Available"
                  fill={STATUS_METRIC_COLORS.Available}
                  radius={[4, 4, 0, 0]}
                  activeBar={{ fillOpacity: 0.85, stroke: CHART_THEME.primaryText, strokeWidth: 1 }}
                />
                <Bar
                  dataKey="reserved"
                  name="Reserved"
                  fill={STATUS_METRIC_COLORS.Reserved}
                  radius={[4, 4, 0, 0]}
                  activeBar={{ fillOpacity: 0.85, stroke: CHART_THEME.primaryText, strokeWidth: 1 }}
                />
                <Bar
                  dataKey="delivered"
                  name="Delivered"
                  fill={STATUS_METRIC_COLORS.Delivered}
                  radius={[4, 4, 0, 0]}
                  activeBar={{ fillOpacity: 0.85, stroke: CHART_THEME.primaryText, strokeWidth: 1 }}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>

        <article className="step-card">
          <span className="step-num">RECENT ACTIVITY</span>
          <h3 style={{ marginBottom: '12px' }}>Latest Donation Updates</h3>
          <div style={{ display: 'grid', gap: '10px' }}>
            {recent.slice(0, 6).map((item) => (
              <div
                key={item.donationId}
                style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', padding: '10px 14px', borderRadius: '10px', background: 'rgba(142,220,255,0.05)', border: '1px solid rgba(190,230,255,0.1)' }}
              >
                <span style={{ color: '#f4f9ff', fontSize: '14px' }}>
                  <strong>{item.itemType}</strong> ({item.quantity} units) — {item.pickupLocation}
                </span>
                <span className="donation-badge">{item.status}</span>
              </div>
            ))}
          </div>
        </article>
      </section>
    </PublicLayout>
  )
}
