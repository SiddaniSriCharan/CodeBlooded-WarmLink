import { useState } from 'react'
import { Link } from 'react-router-dom'
import PublicLayout from '../components/PublicLayout'
import { registerVolunteer } from '../api/client'
import { useAuth } from '../context/authUtils'

export default function VolunteerPage() {
  const { auth } = useAuth()
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    location: 'Madhapur, Hyderabad',
    interest: 'Pickup & shelter delivery',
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
      await registerVolunteer(form)
      setMsg('Welcome aboard! Your volunteer profile has been registered.')
      setForm({ name: '', email: '', phone: '', location: 'Madhapur, Hyderabad', interest: 'Pickup & shelter delivery' })
    } catch (error) {
      setErr(error?.message || 'Could not register volunteer.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <PublicLayout>
      <section style={{ width: 'min(760px, 92%)', margin: '0 auto', padding: '56px 0' }}>
        <div className="section-heading" style={{ marginBottom: '32px' }}>
          <span className="eyebrow">JOIN THE EFFORT</span>
          <h2>Become a <span>Volunteer</span></h2>
          <p>Help pick up winter donations from collection centres and deliver warmth to shelters across Hyderabad.</p>
        </div>

        {auth?.user?.role === 'Volunteer' ? (
          <div className="empty-state-card">
            <p>You are signed in as volunteer <strong>{auth.user.name}</strong>.</p>
            <Link to="/dashboard/volunteer" className="primary-btn" style={{ textDecoration: 'none' }}>
              Open Volunteer Dashboard
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="step-card" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <input type="text" placeholder="Full Name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} style={{ padding: '12px 14px', borderRadius: '10px', background: '#071426', color: '#f4f9ff', border: '1px solid rgba(190,230,255,0.2)' }} />
            <input type="email" placeholder="Email Address" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} style={{ padding: '12px 14px', borderRadius: '10px', background: '#071426', color: '#f4f9ff', border: '1px solid rgba(190,230,255,0.2)' }} />
            <input type="tel" placeholder="Phone Number" required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} style={{ padding: '12px 14px', borderRadius: '10px', background: '#071426', color: '#f4f9ff', border: '1px solid rgba(190,230,255,0.2)' }} />
            <input type="text" placeholder="Preferred Area" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} style={{ padding: '12px 14px', borderRadius: '10px', background: '#071426', color: '#f4f9ff', border: '1px solid rgba(190,230,255,0.2)' }} />
            <button type="submit" className="primary-btn" disabled={loading}>
              {loading ? 'Registering...' : 'Join as Volunteer'}
            </button>
            {msg && <p style={{ color: '#8edcff', margin: 0 }}>{msg}</p>}
            {err && <p style={{ color: '#ff9b9b', margin: 0 }}>{err}</p>}
          </form>
        )}
      </section>
    </PublicLayout>
  )
}
