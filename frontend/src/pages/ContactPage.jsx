import { useState } from 'react'
import PublicLayout from '../components/PublicLayout'
import { sendContactMessage } from '../api/client'

export default function ContactPage() {
  const [form, setForm] = useState({ name: '', email: '', message: '' })
  const [loading, setLoading] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  const handleSubmit = async (e) => {
    e.preventDefault()
    setMsg('')
    setErr('')
    setLoading(true)
    try {
      await sendContactMessage(form)
      setMsg('Thank you! Your message has been received by the WarmLink team.')
      setForm({ name: '', email: '', message: '' })
    } catch (error) {
      setErr(error?.message || 'Could not send message.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <PublicLayout>
      <section style={{ width: 'min(700px, 92%)', margin: '0 auto', padding: '56px 0' }}>
        <div className="section-heading" style={{ marginBottom: '32px' }}>
          <span className="eyebrow">GET IN TOUCH</span>
          <h2>Contact <span>WarmLink</span></h2>
          <p>Questions about donations, shelter onboarding, or volunteering? Reach out to our coordination team.</p>
        </div>

        <form onSubmit={handleSubmit} className="step-card" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <input type="text" placeholder="Your Name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} style={{ padding: '12px 14px', borderRadius: '10px', background: '#071426', color: '#f4f9ff', border: '1px solid rgba(190,230,255,0.2)' }} />
          <input type="email" placeholder="Your Email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} style={{ padding: '12px 14px', borderRadius: '10px', background: '#071426', color: '#f4f9ff', border: '1px solid rgba(190,230,255,0.2)' }} />
          <textarea rows={5} placeholder="How can we help?" required value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} style={{ padding: '12px 14px', borderRadius: '10px', background: '#071426', color: '#f4f9ff', border: '1px solid rgba(190,230,255,0.2)', resize: 'vertical' }} />
          <button type="submit" className="primary-btn" disabled={loading}>
            {loading ? 'Sending...' : 'Send Message'}
          </button>
          {msg && <p style={{ color: '#8edcff', margin: 0 }}>{msg}</p>}
          {err && <p style={{ color: '#ff9b9b', margin: 0 }}>{err}</p>}
        </form>
      </section>
    </PublicLayout>
  )
}
