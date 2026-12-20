import { useEffect, useState } from 'react'
import { BrowserRouter, Link, Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import { Building2, Layers, Shirt, Truck, Users } from 'lucide-react'
import './App.css'
import Snowfall from './Snowfall'
import {
  createDonation,
  fetchDonations,
  fetchPublicImpact,
  fetchShelterDetails,
  fetchShelters,
  getGuestDonorSession,
  registerVolunteer,
  sendContactMessage,
} from './api/client'
import { AuthProvider } from './context/AuthContext'
import { getDashboardPathForRole, useAuth } from './context/authUtils'
import ProtectedRoute from './components/ProtectedRoute'
import SignInPage from './pages/SignInPage'
import RegisterPage from './pages/RegisterPage'
import DonorDashboard from './pages/DonorDashboard'
import ShelterDashboard from './pages/ShelterDashboard'
import VolunteerDashboard from './pages/VolunteerDashboard'
import AdminDashboard from './pages/AdminDashboard'
import InventoryDashboard from './pages/InventoryDashboard'
import AboutPage from './pages/AboutPage'
import ImpactPage from './pages/ImpactPage'
import DonatePage from './pages/DonatePage'
import VolunteerPage from './pages/VolunteerPage'
import SheltersPage from './pages/SheltersPage'
import ContactPage from './pages/ContactPage'

function HomePage() {
  const { auth, logout } = useAuth()
  const navigate = useNavigate()

  const [donation, setDonation] = useState({
    name: '',
    email: '',
    item: 'Blankets',
    quantity: 1,
  })

  const [volunteer, setVolunteer] = useState({
    name: '',
    email: '',
    phone: '',
    interest: 'Distribution of essentials',
  })

  const [contact, setContact] = useState({
    name: '',
    email: '',
    message: '',
  })

  const [donationMessage, setDonationMessage] = useState('')
  const [donationError, setDonationError] = useState('')
  const [donationLoading, setDonationLoading] = useState(false)

  const [volunteerMessage, setVolunteerMessage] = useState('')
  const [volunteerError, setVolunteerError] = useState('')
  const [volunteerLoading, setVolunteerLoading] = useState(false)

  const [contactMessage, setContactMessage] = useState('')
  const [contactError, setContactError] = useState('')
  const [contactLoading, setContactLoading] = useState(false)

  const [shelters, setShelters] = useState([])
  const [sheltersLoading, setSheltersLoading] = useState(true)
  const [sheltersError, setSheltersError] = useState('')
  const [selectedShelterDetail, setSelectedShelterDetail] = useState(null)
  const [shelterDetailLoading, setShelterDetailLoading] = useState(false)
  const [shelterDetailError, setShelterDetailError] = useState('')

  const [impact, setImpact] = useState(null)
  const [impactLoading, setImpactLoading] = useState(true)
  const [availableDonations, setAvailableDonations] = useState([])
  const [donationsLoading, setDonationsLoading] = useState(true)

  const refreshImpact = async () => {
    try {
      const res = await fetchPublicImpact()
      if (res?.impact) {
        setImpact(res.impact)
      }
    } catch {
      // Keep previous impact metrics if background refresh fails
    }
  }

  useEffect(() => {
    let active = true

    async function loadInitialData() {
      try {
        const [sheltersRes, impactRes, donationsRes] = await Promise.allSettled([
          fetchShelters(),
          fetchPublicImpact(),
          fetchDonations({ status: 'AVAILABLE' }),
        ])

        if (!active) return

        if (sheltersRes.status === 'fulfilled') {
          setShelters(sheltersRes.value.shelters || [])
          setSheltersError('')
        } else {
          setSheltersError(sheltersRes.reason?.message || 'Could not load shelters')
        }

        if (impactRes.status === 'fulfilled' && impactRes.value?.impact) {
          setImpact(impactRes.value.impact)
        }

        if (donationsRes.status === 'fulfilled') {
          setAvailableDonations(donationsRes.value.donations || [])
        }
      } finally {
        if (active) {
          setSheltersLoading(false)
          setImpactLoading(false)
          setDonationsLoading(false)
        }
      }
    }

    loadInitialData()
    return () => {
      active = false
    }
  }, [])

  const scrollTo = (id) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' })
  }

  const handleLogout = () => {
    logout()
  }

  const handleDonation = async (e) => {
    e.preventDefault()
    setDonationLoading(true)
    setDonationMessage('')
    setDonationError('')

    try {
      let tokenToUse = auth?.token
      if (!tokenToUse) {
        const guestSession = await getGuestDonorSession({
          name: donation.name,
          email: donation.email,
        })
        tokenToUse = guestSession.token
      }

      const res = await createDonation(
        {
          name: donation.name,
          email: donation.email,
          itemType: donation.item,
          quantity: Number(donation.quantity),
        },
        tokenToUse
      )

      const created = res.donation
      setDonationMessage(
        `Thank you, ${created.donorName}! Donation ${created.donationId} for ${created.quantity} ${created.itemType} recorded (Status: ${created.status}).`
      )
      setDonation({ name: '', email: '', item: 'Blankets', quantity: 1 })
      refreshImpact()
    } catch (err) {
      setDonationError(err.message || 'Failed to submit donation')
    } finally {
      setDonationLoading(false)
    }
  }

  const handleVolunteer = async (e) => {
    e.preventDefault()
    setVolunteerLoading(true)
    setVolunteerMessage('')
    setVolunteerError('')

    try {
      const res = await registerVolunteer({
        name: volunteer.name,
        email: volunteer.email,
        phone: volunteer.phone,
        interest: volunteer.interest,
      })

      setVolunteerMessage(
        `Thank you, ${res.volunteer.name}! You are registered as a WarmLink volunteer (ID: ${res.volunteer.userId}).`
      )
      setVolunteer({ name: '', email: '', phone: '', interest: 'Distribution of essentials' })
      refreshImpact()
    } catch (err) {
      setVolunteerError(err.message || 'Failed to register volunteer')
    } finally {
      setVolunteerLoading(false)
    }
  }

  const handleContact = async (e) => {
    e.preventDefault()
    setContactLoading(true)
    setContactMessage('')
    setContactError('')

    try {
      const res = await sendContactMessage(contact)
      setContactMessage(
        `Thank you! Your message has been received (Ref: ${res.contact.contactId}).`
      )
      setContact({ name: '', email: '', message: '' })
    } catch (err) {
      setContactError(err.message || 'Failed to send message')
    } finally {
      setContactLoading(false)
    }
  }

  const handleViewShelterDetails = async (shelter) => {
    setShelterDetailLoading(true)
    setShelterDetailError('')
    setSelectedShelterDetail({ shelter, requests: [] })
    try {
      const res = await fetchShelterDetails(shelter.shelterId)
      setSelectedShelterDetail({
        shelter: res.shelter || shelter,
        requests: res.requests || [],
      })
    } catch (err) {
      setShelterDetailError(err.message || 'Failed to load shelter details')
    } finally {
      setShelterDetailLoading(false)
    }
  }

  const stories = [
    { quote: 'Small acts of kindness can make a big difference.', name: 'A WarmLink volunteer' },
    { quote: 'Working together makes our community stronger.', name: 'A WarmLink supporter' },
    { quote: 'Every helping hand brings hope to someone.', name: 'A WarmLink volunteer' },
  ]

  return (
    <div className="app">
      <Snowfall />

      <nav className="navbar">
        <div className="logo">❄️ WarmLink</div>

        <div className="nav-links">
          <Link to="/home" style={{ color: '#9cddff', fontWeight: 700, borderBottom: '2px solid #9cddff', paddingBottom: '4px' }}>Home</Link>
          <Link to="/about">About</Link>
          <Link to="/impact">Impact</Link>
          <Link to="/donate">Donate</Link>
          <Link to="/volunteer">Volunteer</Link>
          <Link to="/shelters">Shelters</Link>
          <Link to="/inventory">Inventory</Link>
          <Link to="/contact">Contact</Link>
        </div>

        <div className="nav-auth-actions">
          {auth?.user ? (
            <>
              <button
                className="login-btn"
                onClick={() => navigate(getDashboardPathForRole(auth.user.role))}
              >
                {auth.user.name} ({auth.user.role})
              </button>
              <button className="secondary-btn nav-compact-btn" onClick={handleLogout}>
                Sign Out
              </button>
            </>
          ) : (
            <>
              <Link to="/signin" className="login-btn" style={{ textDecoration: 'none' }}>
                Sign In
              </Link>
              <Link to="/register" className="primary-btn nav-compact-btn" style={{ textDecoration: 'none' }}>
                Register
              </Link>
            </>
          )}
        </div>
      </nav>

      <main>
        {/* HOME */}
        <section className="hero" id="home">
          <div className="hero-content">
            <span className="eyebrow">TOGETHER, WE CAN MAKE A DIFFERENCE</span>
            <h1>Share Warmth.<br /><span>Spread Hope.</span></h1>
            <p>
              WarmLink connects kind hearts with people who need warmth,
              shelter and support. Together, we can make winter a little
              kinder for everyone.
            </p>

            <div className="hero-buttons">
              <button className="primary-btn" onClick={() => navigate('/donate')}>
                Donate Now
              </button>
              <button className="secondary-btn" onClick={() => navigate('/volunteer')}>
                Become a Volunteer
              </button>
            </div>
          </div>

          <div className="hero-visual">
            <div className="hero-glow" aria-hidden="true"></div>
            <div className="hero-card">
              <div className="card-icon">❄</div>
              <h2>Warmth for All</h2>
              <p>Live winter relief impact across our community.</p>
              <div className="card-line"></div>
              <div className="hero-impact-grid">
                <div className="hero-impact-stat">
                  <strong>{impactLoading ? '—' : (impact?.totalDonations ?? 0)}</strong>
                  <span>Donations</span>
                </div>
                <div className="hero-impact-stat">
                  <strong>{impactLoading ? '—' : (impact?.totalVolunteers ?? 0)}</strong>
                  <span>Volunteers</span>
                </div>
                <div className="hero-impact-stat">
                  <strong>{impactLoading ? '—' : (impact?.totalShelters ?? 0)}</strong>
                  <span>Shelters</span>
                </div>
                <div className="hero-impact-stat">
                  <strong>{impactLoading ? '—' : (impact?.totalDeliveredSupplies ?? 0)}</strong>
                  <span>Delivered</span>
                </div>
              </div>
              <div className="card-line"></div>
              <span className="hero-card-tagline">CARE • SHARE • CONNECT</span>
            </div>
          </div>
        </section>

        {/* ABOUT */}
        <section className="about-section" id="about">
          <div className="section-heading">
            <span className="eyebrow">WHO WE ARE</span>
            <h2>Making Kindness <span>Count</span></h2>
            <p>
              WarmLink is a community-focused platform concept designed to
              connect people who want to help with people who need support.
            </p>
          </div>

          <div className="about-cards">
            <article className="about-card">
              <div className="about-icon">❤️</div>
              <h3>Our Mission</h3>
              <p>Encourage compassion and make essential support easier to access.</p>
            </article>

            <article className="about-card">
              <div className="about-icon">🤝</div>
              <h3>Our Community</h3>
              <p>Bring donors, volunteers and support organisations together.</p>
            </article>

            <article className="about-card">
              <div className="about-icon">🌨️</div>
              <h3>Our Vision</h3>
              <p>Build a world where nobody has to face difficult winters alone.</p>
            </article>
          </div>
        </section>

        {/* HOW WARMLINK WORKS */}
        <section className="how-it-works-section" id="how-it-works">
          <div className="section-heading">
            <span className="eyebrow">HOW IT WORKS</span>
            <h2>From Kindness to <span>Warmth</span></h2>
            <p>Four simple steps to get essential winter supplies to people who need them most.</p>
          </div>

          <div className="steps-grid">
            <article className="step-card">
              <span className="step-num">01</span>
              <h3>Donate</h3>
              <p>Share blankets, winter jackets, sweaters, or socks in minutes.</p>
            </article>
            <article className="step-card">
              <span className="step-num">02</span>
              <h3>Match</h3>
              <p>Our smart matching pairs donations with urgent shelter requests.</p>
            </article>
            <article className="step-card">
              <span className="step-num">03</span>
              <h3>Deliver</h3>
              <p>Verified volunteers claim pickups and deliver directly to shelters.</p>
            </article>
            <article className="step-card">
              <span className="step-num">04</span>
              <h3>Create Impact</h3>
              <p>Track every delivery in real time and see lives warmed.</p>
            </article>
          </div>
        </section>

        {/* AVAILABLE WINTER DONATIONS */}
        <section className="available-donations-section" id="available-donations">
          <div className="section-heading">
            <span className="eyebrow">LIVE INVENTORY</span>
            <h2>Available Winter <span>Donations</span></h2>
            <p>Real-time winter essentials ready for shelter matching and volunteer pickup.</p>
          </div>

          {donationsLoading ? (
            <p className="section-status-msg">Loading available donations...</p>
          ) : availableDonations.length === 0 ? (
            <div className="empty-state-card">
              <p>No unreserved donations available right now. Be the first to contribute!</p>
              <button className="primary-btn" onClick={() => scrollTo('donate')}>
                Donate Winter Items
              </button>
            </div>
          ) : (
            <div className="donations-showcase-grid">
              {availableDonations.slice(0, 6).map((item) => (
                <article className="donation-showcase-card" key={item.donationId}>
                  <div className="donation-card-top">
                    <span className="donation-badge">{item.status}</span>
                    <span className="donation-qty">{item.availableQuantity} units</span>
                  </div>
                  <h3>{item.itemType}</h3>
                  <p className="donation-loc">📍 {item.pickupLocation || 'Community Drop-off'}</p>
                  <div className="donation-card-actions">
                    <button
                      className="secondary-btn nav-compact-btn"
                      onClick={() => navigate(auth?.user ? getDashboardPathForRole(auth.user.role) : '/signin')}
                    >
                      {auth?.user?.role === 'Volunteer' ? 'Claim Pickup' : 'View Details'}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* IMPACT */}
        <section className="impact-section" id="impact">
          <div className="section-heading">
            <span className="eyebrow">LIVE IMPACT</span>
            <h2>Every Act Creates <span>Impact</span></h2>
            <p>
              {impactLoading
                ? 'Loading live community relief metrics...'
                : 'Live WarmLink database metrics updated across donations, shelters and volunteers.'}
            </p>
          </div>

          <div className="impact-cards">
            <article className="impact-card">
              <div className="impact-icon">
                <Layers size={30} />
              </div>
              <h3>{impactLoading ? '—' : (impact?.totalBlanketsDonated ?? 0).toLocaleString()}</h3>
              <p>Total Blankets Donated</p>
            </article>
            <article className="impact-card">
              <div className="impact-icon">
                <Shirt size={30} />
              </div>
              <h3>{impactLoading ? '—' : (impact?.totalJacketsDonated ?? 0).toLocaleString()}</h3>
              <p>Total Jackets Donated</p>
            </article>
            <article className="impact-card">
              <div className="impact-icon">
                <Building2 size={30} />
              </div>
              <h3>{impactLoading ? '—' : (impact?.sheltersSupported ?? 0).toLocaleString()}</h3>
              <p>Shelters Supported</p>
            </article>
            <article className="impact-card">
              <div className="impact-icon">
                <Truck size={30} />
              </div>
              <h3>{impactLoading ? '—' : (impact?.successfulDeliveries ?? 0).toLocaleString()}</h3>
              <p>Successful Deliveries</p>
            </article>
            <article className="impact-card">
              <div className="impact-icon">
                <Users size={30} />
              </div>
              <h3>{impactLoading ? '—' : (impact?.activeVolunteers ?? 0).toLocaleString()}</h3>
              <p>Active Volunteers</p>
            </article>
          </div>
        </section>

        {/* DONATION */}
        <section className="donation-section" id="donate">
          <div className="section-heading">
            <span className="eyebrow">GIVE WHAT YOU CAN</span>
            <h2>Share the <span>Warmth</span></h2>
            <p>Your generosity can help someone feel safer and warmer.</p>
          </div>

          <form className="donation-form" onSubmit={handleDonation}>
            <h3>Donation Form</h3>

            <label>Your Name</label>
            <input
              required
              value={donation.name}
              onChange={(e) => setDonation({ ...donation, name: e.target.value })}
              placeholder="Enter your name"
            />

            <label>Email Address</label>
            <input
              required
              type="email"
              value={donation.email}
              onChange={(e) => setDonation({ ...donation, email: e.target.value })}
              placeholder="Enter your email"
            />

            <label>Choose Donation Item</label>
            <select
              value={donation.item}
              onChange={(e) => setDonation({ ...donation, item: e.target.value })}
            >
              <option>Blankets</option>
              <option>Winter Jackets</option>
              <option>Sweaters</option>
              <option>Woollen Socks</option>
              <option>Gloves</option>
            </select>

            <label>Quantity</label>
            <input
              required
              type="number"
              min="1"
              value={donation.quantity}
              onChange={(e) => setDonation({ ...donation, quantity: e.target.value })}
            />

            <button className="primary-btn donation-submit" type="submit" disabled={donationLoading}>
              {donationLoading ? 'Submitting Donation...' : 'Submit Donation'}
            </button>

            {donationMessage && <p className="donation-success">{donationMessage}</p>}
            {donationError && <p className="form-error">{donationError}</p>}
          </form>
        </section>

        {/* VOLUNTEER */}
        <section className="volunteer-section" id="volunteer">
          <div className="section-heading">
            <span className="eyebrow">BE THE REASON SOMEONE SMILES</span>
            <h2>Become a <span>Volunteer</span></h2>
            <p>Give your time, share your skills and help your community.</p>
          </div>

          <form className="volunteer-form" onSubmit={handleVolunteer}>
            <h3>Volunteer Registration</h3>

            <label>Full Name</label>
            <input
              required
              value={volunteer.name}
              onChange={(e) => setVolunteer({ ...volunteer, name: e.target.value })}
              placeholder="Enter your full name"
            />

            <label>Email Address</label>
            <input
              required
              type="email"
              value={volunteer.email}
              onChange={(e) => setVolunteer({ ...volunteer, email: e.target.value })}
              placeholder="Enter your email"
            />

            <label>Phone Number</label>
            <input
              required
              type="tel"
              value={volunteer.phone}
              onChange={(e) => setVolunteer({ ...volunteer, phone: e.target.value })}
              placeholder="Enter your phone number"
            />

            <label>How would you like to help?</label>
            <select
              value={volunteer.interest}
              onChange={(e) => setVolunteer({ ...volunteer, interest: e.target.value })}
            >
              <option>Distribution of essentials</option>
              <option>Collection drives</option>
              <option>Helping at shelters</option>
              <option>Community awareness</option>
            </select>

            <button className="primary-btn donation-submit" type="submit" disabled={volunteerLoading}>
              {volunteerLoading ? 'Registering...' : 'Register as Volunteer'}
            </button>

            {volunteerMessage && <p className="donation-success">{volunteerMessage}</p>}
            {volunteerError && <p className="form-error">{volunteerError}</p>}
          </form>
        </section>

        {/* SHELTERS */}
        <section className="shelter-section" id="shelters">
          <div className="section-heading">
            <span className="eyebrow">FIND SUPPORT</span>
            <h2>Discover Nearby <span>Shelters</span></h2>
            <p>Verified partner shelters and their active winter supply requirements.</p>
          </div>

          {sheltersLoading && <p className="demo-note">Loading shelters from WarmLink...</p>}
          {sheltersError && <p className="form-error">{sheltersError}</p>}

          <div className="shelter-cards">
            {shelters.map((shelter) => (
              <article className="shelter-card" key={shelter.shelterId || shelter.name}>
                <div className="shelter-icon">🏠</div>
                <h3>{shelter.name}</h3>
                <p>📍 {shelter.area}</p>
                <p>{shelter.type}</p>
                <span>{shelter.capacity}</span>
                <button
                  className="secondary-btn"
                  onClick={() => handleViewShelterDetails(shelter)}
                >
                  View Details
                </button>
              </article>
            ))}
          </div>

          {selectedShelterDetail && (
            <div
              className="shelter-detail-backdrop"
              role="dialog"
              aria-modal="true"
              onClick={() => setSelectedShelterDetail(null)}
            >
              <div className="shelter-detail-modal" onClick={(e) => e.stopPropagation()}>
                <h3>{selectedShelterDetail.shelter.name}</h3>
                <p>📍 Area: {selectedShelterDetail.shelter.area}</p>
                <p>🏠 Type: {selectedShelterDetail.shelter.type}</p>
                <p>🛏️ Capacity: {selectedShelterDetail.shelter.capacity}</p>
                {selectedShelterDetail.shelter.contactPhone && (
                  <p>📞 Contact: {selectedShelterDetail.shelter.contactPhone}</p>
                )}

                <h4>Current Supply Requirements</h4>
                {shelterDetailLoading && <p className="demo-note">Loading requirements...</p>}
                {shelterDetailError && <p className="form-error">{shelterDetailError}</p>}

                {!shelterDetailLoading && !shelterDetailError && (
                  selectedShelterDetail.requests.length > 0 ? (
                    <ul className="shelter-request-list">
                      {selectedShelterDetail.requests.map((req) => (
                        <li className="shelter-request-item" key={req.requestId}>
                          <span>
                            <strong>{req.itemType}</strong> — Needed: {req.remainingQuantity}/{req.requestedQuantity}
                          </span>
                          <span className="priority-badge">
                            {req.priority} • {req.status}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="demo-note">No open supply requests at the moment.</p>
                  )
                )}

                <button
                  className="primary-btn"
                  onClick={() => setSelectedShelterDetail(null)}
                >
                  Close
                </button>
              </div>
            </div>
          )}
        </section>

        {/* TESTIMONIALS */}
        <section className="testimonial-section" id="testimonials">
          <div className="section-heading">
            <span className="eyebrow">COMMUNITY VOICES</span>
            <h2>Kindness in <span>Action</span></h2>
            <p>Sample testimonial cards for the frontend demonstration.</p>
          </div>

          <div className="testimonial-cards">
            {stories.map((story, idx) => (
              <article className="testimonial-card" key={`${story.name}-${idx}`}>
                <div className="stars">★★★★★</div>
                <p>“{story.quote}”</p>
                <h3>{story.name}</h3>
              </article>
            ))}
          </div>
        </section>

        {/* CONTACT */}
        <section className="contact-section" id="contact">
          <div className="section-heading">
            <span className="eyebrow">GET IN TOUCH</span>
            <h2>Let's Connect <span>Together</span></h2>
            <p>Have a question or an idea? Send us a message.</p>
          </div>

          <form className="contact-form" onSubmit={handleContact}>
            <h3>Contact Us</h3>

            <label>Your Name</label>
            <input
              required
              value={contact.name}
              onChange={(e) => setContact({ ...contact, name: e.target.value })}
              placeholder="Enter your name"
            />

            <label>Email Address</label>
            <input
              required
              type="email"
              value={contact.email}
              onChange={(e) => setContact({ ...contact, email: e.target.value })}
              placeholder="Enter your email"
            />

            <label>Your Message</label>
            <textarea
              required
              rows="5"
              value={contact.message}
              onChange={(e) => setContact({ ...contact, message: e.target.value })}
              placeholder="Write your message..."
            />

            <button className="primary-btn donation-submit" type="submit" disabled={contactLoading}>
              {contactLoading ? 'Sending...' : 'Send Message'}
            </button>

            {contactMessage && <p className="donation-success">{contactMessage}</p>}
            {contactError && <p className="form-error">{contactError}</p>}
          </form>
        </section>
      </main>

      {/* FOOTER */}
      <footer className="site-footer">
        <div className="footer-logo">❄️ WarmLink</div>
        <p>Share warmth. Spread hope. Build a kinder community.</p>
        <div className="footer-links">
          <a href="#home">Home</a>
          <a href="#about">About</a>
          <a href="#donate">Donate</a>
          <a href="#volunteer">Volunteer</a>
          <a href="#contact">Contact</a>
        </div>
        <p className="copyright">© 2026 WarmLink. Winter Relief & Volunteer Coordination Platform.</p>
      </footer>
    </div>
  )
}

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Toaster
          position="bottom-right"
          toastOptions={{
            style: {
              background: '#09192d',
              color: '#f4f9ff',
              border: '1px solid rgba(190, 230, 255, 0.22)',
            },
          }}
        />
        <Routes>
          <Route path="/" element={<Navigate to="/home" replace />} />
          <Route path="/home" element={<HomePage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/impact" element={<ImpactPage />} />
          <Route path="/donate" element={<DonatePage />} />
          <Route path="/volunteer" element={<VolunteerPage />} />
          <Route path="/shelters" element={<SheltersPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/signin" element={<SignInPage />} />
          <Route path="/login" element={<SignInPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/inventory" element={<InventoryDashboard />} />

          <Route
            path="/dashboard/donor"
            element={
              <ProtectedRoute allowedRoles={['Donor']}>
                <DonorDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/shelter"
            element={
              <ProtectedRoute allowedRoles={['Shelter']}>
                <ShelterDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/volunteer"
            element={
              <ProtectedRoute allowedRoles={['Volunteer']}>
                <VolunteerDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/admin"
            element={
              <ProtectedRoute allowedRoles={['Admin']}>
                <AdminDashboard />
              </ProtectedRoute>
            }
          />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}

export default App
