import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { fetchInventorySummary } from '../api/client'
import Snowfall from '../Snowfall'
import '../App.css'

const CATEGORIES = ['', 'Blankets', 'Winter Jackets', 'Sweaters', 'Woollen Socks', 'Gloves', 'Scarves']
const STATUSES = ['', 'AVAILABLE', 'PARTIALLY_RESERVED', 'RESERVED', 'PICKED_UP', 'DELIVERED', 'CANCELLED']

export default function InventoryDashboard() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [category, setCategory] = useState('')
  const [location, setLocation] = useState('')
  const [status, setStatus] = useState('')

  const loadInventory = useCallback(async () => {
    try {
      const res = await fetchInventorySummary({
        category: category || undefined,
        location: location || undefined,
        status: status || undefined,
      })
      setData(res)
      setError('')
    } catch (err) {
      setError(err?.message || 'Failed to load live inventory')
    } finally {
      setLoading(false)
    }
  }, [category, location, status])

  useEffect(() => {
    let active = true
    const run = async () => {
      try {
        const res = await fetchInventorySummary({
          category: category || undefined,
          location: location || undefined,
          status: status || undefined,
        })
        if (active) {
          setData(res)
          setError('')
          setLoading(false)
        }
      } catch (err) {
        if (active) {
          setError(err?.message || 'Failed to load live inventory')
          setLoading(false)
        }
      }
    }
    run()
    const timer = setInterval(run, 10000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [category, location, status])

  const summary = data?.summary || {}
  const collectionPoints = data?.byCollectionPoint || []

  return (
    <div className="app">
      <Snowfall />
      <nav className="navbar">
        <Link to="/" className="logo" style={{ textDecoration: 'none', color: '#f4f9ff' }}>
          ❄️ WarmLink
        </Link>
        <div className="nav-links">
          <Link to="/">Home</Link>
          <Link to="/inventory">Live Inventory</Link>
          <Link to="/signin">Sign In</Link>
        </div>
      </nav>

      <main style={{ width: 'min(1200px, 92%)', margin: '0 auto', padding: '36px 0 72px', position: 'relative', zIndex: 20 }}>
        <div className="section-heading" style={{ marginBottom: '32px' }}>
          <span className="eyebrow">REAL-TIME SYNC (10S POLLING)</span>
          <h2>Live Donation <span>Inventory</span></h2>
          <p>Centralized winter relief stock across all collection points, backed by DynamoDB.</p>
        </div>

        <div className="steps-grid" style={{ marginBottom: '28px' }}>
          <article className="step-card">
            <span className="step-num">TOTAL DONATIONS</span>
            <h3>{loading ? '—' : (summary.totalDonations ?? 0)}</h3>
            <p>{summary.totalQuantity ?? 0} total units</p>
          </article>
          <article className="step-card">
            <span className="step-num">AVAILABLE</span>
            <h3>{loading ? '—' : (summary.availableQuantity ?? 0)}</h3>
            <p>Ready for matching</p>
          </article>
          <article className="step-card">
            <span className="step-num">RESERVED / PICKED UP</span>
            <h3>{loading ? '—' : ((summary.reservedQuantity ?? 0) + (summary.pickedUpQuantity ?? 0))}</h3>
            <p>{summary.reservedQuantity ?? 0} reserved • {summary.pickedUpQuantity ?? 0} picked up</p>
          </article>
          <article className="step-card">
            <span className="step-num">DELIVERED</span>
            <h3>{loading ? '—' : (summary.deliveredQuantity ?? 0)}</h3>
            <p>{summary.activeCollectionPoints ?? 0} active collection points</p>
          </article>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', marginBottom: '28px' }}>
          <select value={category} onChange={(e) => setCategory(e.target.value)} style={{ padding: '10px 14px', borderRadius: '10px', background: '#071426', color: '#f4f9ff', border: '1px solid rgba(190,230,255,0.2)' }}>
            <option value="">All Categories</option>
            {CATEGORIES.filter(Boolean).map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select value={status} onChange={(e) => setStatus(e.target.value)} style={{ padding: '10px 14px', borderRadius: '10px', background: '#071426', color: '#f4f9ff', border: '1px solid rgba(190,230,255,0.2)' }}>
            <option value="">All Statuses</option>
            {STATUSES.filter(Boolean).map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <input
            type="text"
            placeholder="Filter by collection point..."
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            style={{ padding: '10px 14px', borderRadius: '10px', background: '#071426', color: '#f4f9ff', border: '1px solid rgba(190,230,255,0.2)', minWidth: '220px' }}
          />
          <button className="secondary-btn nav-compact-btn" onClick={loadInventory}>Refresh Now</button>
        </div>

        {error && <p style={{ color: '#ff9b9b', marginBottom: '20px' }}>{error}</p>}

        <div className="donations-showcase-grid">
          {collectionPoints.map((cp) => (
            <article className="donation-showcase-card" key={cp.collectionPoint}>
              <div className="donation-card-top">
                <span className="donation-badge">{cp.lowStock ? 'LOW STOCK' : 'IN STOCK'}</span>
                <span className="donation-qty">{cp.availableQuantity} avail</span>
              </div>
              <h3>{cp.collectionPoint}</h3>
              <p className="donation-loc">
                Blankets: {cp.totalBlankets} • Jackets: {cp.totalJackets} • Other: {cp.totalWinterEssentials}
              </p>
              <p className="donation-loc">
                Reserved: {cp.reservedQuantity} • Picked Up: {cp.pickedUpQuantity} • Delivered: {cp.deliveredQuantity}
              </p>
            </article>
          ))}
        </div>
      </main>
    </div>
  )
}
