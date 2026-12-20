import { useState } from 'react'
import { Link } from 'react-router-dom'
import PublicLayout from '../components/PublicLayout'
import { createDonation, getGuestDonorSession } from '../api/client'
import { useAuth } from '../context/authUtils'

const COLLECTION_POINTS = [
  'Madhapur Collection Centre',
  'Gachibowli Relief Point',
  'Kukatpally Donation Hub',
  'Secunderabad Collection Centre',
  'Hitech City Donation Centre',
  'Banjara Hills Relief Centre',
]

export default function DonatePage() {
  const { auth } = useAuth()
  const [form, setForm] = useState({
    name: auth?.user?.name || '',
    email: auth?.user?.email || '',
    itemType: 'Blankets',
    quantity: 5,
    pickupLocation: COLLECTION_POINTS[0],
    description: '',
  })
  const [loading, setLoading] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  const handleSubmit = async (e) => {
    e.preventDefault()
    setMsg('')
    setErr('')
    setLoading(true)
    try {
      let token = auth?.token
      if (!token) {
        const guest = await getGuestDonorSession({ name: form.name, email: form.email })
        token = guest.token
      }
      await createDonation(
        {
          name: form.name,
          email: form.email,
          itemType: form.itemType,
          quantity: Number(form.quantity),
          pickupLocation: form.pickupLocation,
          description: form.description,
        },
        token
      )
      setMsg('Donation recorded successfully! It is now visible in Live Inventory.')
      setForm((prev) => ({ ...prev, quantity: 5, description: '' }))
    } catch (error) {
      setErr(error?.message || 'Could not submit donation.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <PublicLayout>
      <section style={{ width: 'min(760px, 92%)', margin: '0 auto', padding: '56px 0' }}>
        <div className="section-heading" style={{ marginBottom: '32px' }}>
          <span className="eyebrow">SHARE WARMTH</span>
          <h2>Donate Winter <span>Essentials</span></h2>
          <p>Submit a donation directly to our DynamoDB-backed inventory for immediate shelter matching.</p>
        </div>

        <form onSubmit={handleSubmit} className="step-card" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <input
            type="text"
            placeholder="Your Name"
            required
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            style={{ padding: '12px 14px', borderRadius: '10px', background: '#071426', color: '#f4f9ff', border: '1px solid rgba(190,230,255,0.2)' }}
          />
          <input
            type="email"
            placeholder="Your Email"
            required
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            style={{ padding: '12px 14px', borderRadius: '10px', background: '#071426', color: '#f4f9ff', border: '1px solid rgba(190,230,255,0.2)' }}
          />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 140px', gap: '12px' }}>
            <select
              value={form.itemType}
              onChange={(e) => setForm({ ...form, itemType: e.target.value })}
              style={{ padding: '12px 14px', borderRadius: '10px', background: '#071426', color: '#f4f9ff', border: '1px solid rgba(190,230,255,0.2)' }}
            >
              <option value="Blankets">Blankets</option>
              <option value="Winter Jackets">Winter Jackets</option>
              <option value="Sweaters">Sweaters</option>
              <option value="Woollen Socks">Woollen Socks</option>
              <option value="Winter Kits">Winter Kits</option>
            </select>
            <input
              type="number"
              min="1"
              required
              value={form.quantity}
              onChange={(e) => setForm({ ...form, quantity: e.target.value })}
              style={{ padding: '12px 14px', borderRadius: '10px', background: '#071426', color: '#f4f9ff', border: '1px solid rgba(190,230,255,0.2)' }}
            />
          </div>
          <select
            value={form.pickupLocation}
            onChange={(e) => setForm({ ...form, pickupLocation: e.target.value })}
            style={{ padding: '12px 14px', borderRadius: '10px', background: '#071426', color: '#f4f9ff', border: '1px solid rgba(190,230,255,0.2)' }}
          >
            {COLLECTION_POINTS.map((cp) => <option key={cp} value={cp}>{cp}</option>)}
          </select>
          <textarea
            rows={3}
            placeholder="Optional description (sizes, condition, pickup note)..."
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            style={{ padding: '12px 14px', borderRadius: '10px', background: '#071426', color: '#f4f9ff', border: '1px solid rgba(190,230,255,0.2)', resize: 'vertical' }}
          />
          <button type="submit" className="primary-btn" disabled={loading}>
            {loading ? 'Submitting...' : 'Submit Donation'}
          </button>
          {msg && <p style={{ color: '#8edcff', margin: 0 }}>{msg} <Link to="/inventory" style={{ color: '#fff' }}>View Inventory →</Link></p>}
          {err && <p style={{ color: '#ff9b9b', margin: 0 }}>{err}</p>}
        </form>
      </section>
    </PublicLayout>
  )
}
