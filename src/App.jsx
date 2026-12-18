
import { useState } from 'react'
import './App.css'
import Snowfall from './Snowfall'

function App() {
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
  const [volunteerMessage, setVolunteerMessage] = useState('')
  const [contactMessage, setContactMessage] = useState('')
  const [loginOpen, setLoginOpen] = useState(false)
  const [loginMessage, setLoginMessage] = useState('')

  const scrollTo = (id) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' })
  }

  const handleDonation = (e) => {
    e.preventDefault()
    setDonationMessage(
      `Thank you, ${donation.name}! Your donation form has been submitted as a demo.`
    )
    setDonation({ name: '', email: '', item: 'Blankets', quantity: 1 })
  }

  const handleVolunteer = (e) => {
    e.preventDefault()
    setVolunteerMessage(
      `Thank you, ${volunteer.name}! Your volunteer form has been submitted as a demo.`
    )
    setVolunteer({ name: '', email: '', phone: '', interest: 'Distribution of essentials' })
  }

  const handleContact = (e) => {
    e.preventDefault()
    setContactMessage('Thank you! Your demo message has been submitted.')
    setContact({ name: '', email: '', message: '' })
  }

  const shelters = [
    { name: 'Community Care Centre', area: 'Central City', type: 'Emergency shelter', capacity: 'Sample listing' },
    { name: 'Hope Winter Shelter', area: 'North District', type: 'Night shelter', capacity: 'Sample listing' },
    { name: 'Warm Hearts Support Centre', area: 'South District', type: 'Community support', capacity: 'Sample listing' },
  ]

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
          <a href="#home">Home</a>
          <a href="#about">About</a>
          <a href="#impact">Impact</a>
          <a href="#donate">Donate</a>
          <a href="#volunteer">Volunteer</a>
          <a href="#shelters">Shelters</a>
          <a href="#contact">Contact</a>
        </div>

        <button className="login-btn" onClick={() => setLoginOpen(!loginOpen)}>
          Login
        </button>
      </nav>

      {loginOpen && (
        <div className="login-panel">
          <h3>Welcome to WarmLink</h3>
          <p>Login interface preview</p>
          <input type="email" placeholder="Email address" />
          <input type="password" placeholder="Password" />
          <button className="primary-btn" onClick={() => setLoginMessage('Login is a frontend demo only.')}>
            Login
          </button>
          {loginMessage && <p className="demo-note">{loginMessage}</p>}
        </div>
      )}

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
              <button className="primary-btn" onClick={() => scrollTo('donate')}>
                Donate Now
              </button>
              <button className="secondary-btn" onClick={() => scrollTo('volunteer')}>
                Become a Volunteer
              </button>
            </div>
          </div>

          <div className="hero-card">
            <div className="card-icon">❄</div>
            <h2>Warmth for All</h2>
            <p>A little kindness can change someone's winter.</p>
            <div className="card-line"></div>
            <span>CARE • SHARE • CONNECT</span>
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

        {/* IMPACT */}
        <section className="impact-section" id="impact">
          <div className="section-heading">
            <span className="eyebrow">OUR GOALS</span>
            <h2>Every Act Creates <span>Impact</span></h2>
            <p>These are illustrative demo figures showing how an impact dashboard could look.</p>
          </div>

          <div className="impact-cards">
            <article className="impact-card">
              <div className="impact-icon">🧥</div>
              <h3>1,250+</h3>
              <p>Warm items target</p>
            </article>
            <article className="impact-card">
              <div className="impact-icon">🤝</div>
              <h3>350+</h3>
              <p>Volunteer target</p>
            </article>
            <article className="impact-card">
              <div className="impact-icon">🏠</div>
              <h3>25+</h3>
              <p>Community partners target</p>
            </article>
            <article className="impact-card">
              <div className="impact-icon">❤️</div>
              <h3>5,000+</h3>
              <p>People to support</p>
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

            <button className="primary-btn donation-submit" type="submit">
              Submit Donation
            </button>

            {donationMessage && <p className="donation-success">{donationMessage}</p>}
            <p className="demo-note">Frontend demo only. No real donation is submitted or stored.</p>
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

            <button className="primary-btn donation-submit" type="submit">
              Register as Volunteer
            </button>

            {volunteerMessage && <p className="donation-success">{volunteerMessage}</p>}
            <p className="demo-note">Frontend demo only. Registration details are not saved to a database.</p>
          </form>
        </section>

        {/* SHELTERS */}
        <section className="shelter-section" id="shelters">
          <div className="section-heading">
            <span className="eyebrow">FIND SUPPORT</span>
            <h2>Discover Nearby <span>Shelters</span></h2>
            <p>Example shelter cards for the future shelter discovery feature.</p>
          </div>

          <div className="shelter-cards">
            {shelters.map((shelter) => (
              <article className="shelter-card" key={shelter.name}>
                <div className="shelter-icon">🏠</div>
                <h3>{shelter.name}</h3>
                <p>📍 {shelter.area}</p>
                <p>{shelter.type}</p>
                <span>{shelter.capacity}</span>
                <button className="secondary-btn" onClick={() => alert('Shelter details are sample demo content.')}>
                  View Details
                </button>
              </article>
            ))}
          </div>
          <p className="demo-note">These are fictional sample listings, not verified shelter locations.</p>
        </section>

        {/* TESTIMONIALS */}
        <section className="testimonial-section" id="testimonials">
          <div className="section-heading">
            <span className="eyebrow">COMMUNITY VOICES</span>
            <h2>Kindness in <span>Action</span></h2>
            <p>Sample testimonial cards for the frontend demonstration.</p>
          </div>

          <div className="testimonial-cards">
            {stories.map((story) => (
              <article className="testimonial-card" key={story.name}>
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
            <p>Have a question or an idea? Send us a demo message.</p>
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

            <button className="primary-btn donation-submit" type="submit">
              Send Message
            </button>

            {contactMessage && <p className="donation-success">{contactMessage}</p>}
            <p className="demo-note">Frontend demo only. Messages are not sent or stored.</p>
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
        <p className="copyright">© 2026 WarmLink. Hackathon frontend demo.</p>
      </footer>
    </div>
  )
}

export default App
