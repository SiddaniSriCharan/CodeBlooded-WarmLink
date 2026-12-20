import { Link } from 'react-router-dom'
import PublicLayout from '../components/PublicLayout'

export default function AboutPage() {
  return (
    <PublicLayout>
      <section style={{ width: 'min(1200px, 92%)', margin: '0 auto', padding: '56px 0' }}>
        <div className="section-heading">
          <span className="eyebrow">WHO WE ARE</span>
          <h2>Making Kindness <span>Count</span></h2>
          <p>
            WarmLink connects donors, shelters, and volunteers in real time to ensure winter
            essentials reach people who need them before temperatures drop.
          </p>
        </div>

        <div className="about-cards" style={{ marginBottom: '56px' }}>
          <article className="about-card">
            <div className="about-icon">❤️</div>
            <h3>Our Mission</h3>
            <p>Encourage compassion and make essential winter relief easier to access across every neighborhood.</p>
          </article>
          <article className="about-card">
            <div className="about-icon">🤝</div>
            <h3>Our Community</h3>
            <p>Bring donors, verified volunteers, and local shelters together on one transparent platform.</p>
          </article>
          <article className="about-card">
            <div className="about-icon">🌨️</div>
            <h3>Our Vision</h3>
            <p>Build a resilient city where nobody has to face harsh winter nights without warmth.</p>
          </article>
        </div>

        <div className="section-heading" style={{ marginBottom: '32px' }}>
          <span className="eyebrow">WORKFLOW</span>
          <h2>DONATE → <span>MATCH</span> → DELIVER</h2>
        </div>

        <div className="steps-grid">
          <article className="step-card">
            <span className="step-num">01</span>
            <h3>Donate Essentials</h3>
            <p>Donors list blankets, jackets, sweaters, socks, or winter kits at nearby collection points.</p>
          </article>
          <article className="step-card">
            <span className="step-num">02</span>
            <h3>Smart Matching</h3>
            <p>Our AWS Lambda engine matches donations against urgent shelter requests without overbooking.</p>
          </article>
          <article className="step-card">
            <span className="step-num">03</span>
            <h3>Volunteer Pickup</h3>
            <p>Volunteers claim pickups atomically with DynamoDB conditional writes to avoid duplicate trips.</p>
          </article>
          <article className="step-card">
            <span className="step-num">04</span>
            <h3>Verified Delivery</h3>
            <p>Shelters confirm incoming supplies and live impact metrics update across every dashboard.</p>
          </article>
        </div>

        <div style={{ display: 'flex', gap: '14px', justifyContent: 'center', marginTop: '48px', flexWrap: 'wrap' }}>
          <Link to="/donate" className="primary-btn" style={{ textDecoration: 'none' }}>Donate Now</Link>
          <Link to="/impact" className="secondary-btn" style={{ textDecoration: 'none' }}>View Live Impact</Link>
        </div>
      </section>
    </PublicLayout>
  )
}
