import { useEffect, useState } from 'react'
import PublicLayout from '../components/PublicLayout'
import { fetchRequests, fetchShelters } from '../api/client'

export default function SheltersPage() {
  const [shelters, setShelters] = useState([])
  const [requests, setRequests] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    Promise.allSettled([fetchShelters(), fetchRequests()]).then(([shRes, reqRes]) => {
      if (!active) return
      if (shRes.status === 'fulfilled') setShelters(shRes.value.shelters || [])
      if (reqRes.status === 'fulfilled') setRequests(reqRes.value.requests || [])
      setLoading(false)
    })
    return () => { active = false }
  }, [])

  return (
    <PublicLayout>
      <section style={{ width: 'min(1200px, 92%)', margin: '0 auto', padding: '56px 0' }}>
        <div className="section-heading">
          <span className="eyebrow">SHELTER DIRECTORY</span>
          <h2>Partner <span>Shelters</span> & Needs</h2>
          <p>Live list of registered Hyderabad shelters and their urgent winter supply requests.</p>
        </div>

        {loading ? (
          <p className="section-status-msg">Loading shelters...</p>
        ) : (
          <div className="donations-showcase-grid">
            {shelters.map((sh) => {
              const shReqs = requests.filter((r) => r.shelterId === sh.shelterId)
              return (
                <article className="donation-showcase-card" key={sh.shelterId}>
                  <div className="donation-card-top">
                    <span className="donation-badge">{sh.type || 'Shelter'}</span>
                    <span className="donation-qty">{sh.capacity || ''}</span>
                  </div>
                  <h3>{sh.name}</h3>
                  <p className="donation-loc">📍 {sh.location || sh.area}</p>
                  {shReqs.length > 0 && (
                    <div style={{ marginTop: '8px', borderTop: '1px solid rgba(190,230,255,0.12)', paddingTop: '8px' }}>
                      {shReqs.map((r) => (
                        <p key={r.requestId} style={{ margin: '4px 0', fontSize: '13px', color: '#cfe6fa' }}>
                          • {r.itemType}: {r.fulfilledQuantity}/{r.requestedQuantity} fulfilled ({r.priority})
                        </p>
                      ))}
                    </div>
                  )}
                </article>
              )
            })}
          </div>
        )}
      </section>
    </PublicLayout>
  )
}
