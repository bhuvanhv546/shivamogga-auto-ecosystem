const { Pool } = require('pg');
const bcrypt = require('bcryptjs');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL && process.env.DATABASE_URL.includes('localhost')
    ? false
    : { rejectUnauthorized: false }
});

const SHIVAMOGGA_STANDS = [
  // Transit Hubs
  { id: 'stand-1', name: 'KSRTC City Bus Stand', lat: 13.9325, lng: 75.5681, code: 'KSRTC', category: 'Transit' },
  { id: 'stand-2', name: 'Shivamogga Railway Station', lat: 13.9397, lng: 75.5736, code: 'SMET', category: 'Transit' },
  { id: 'stand-7', name: 'Shivamogga Private Bus Stand', lat: 13.9308, lng: 75.5665, code: 'PBUS', category: 'Transit' },
  { id: 'stand-8', name: 'Kuvempu Airport (Sogane)', lat: 13.8608, lng: 75.5861, code: 'RQY', category: 'Transit' },

  // Hospitals
  { id: 'stand-3', name: 'McGann District Hospital', lat: 13.9344, lng: 75.5772, code: 'MCGN', category: 'Hospital' },
  { id: 'stand-9', name: 'Sahyadri Narayana Multispeciality Hospital', lat: 13.9498, lng: 75.5869, code: 'SNMH', category: 'Hospital' },
  { id: 'stand-10', name: 'Nanjappa Multi-Speciality Hospital', lat: 13.9351, lng: 75.5612, code: 'NJPH', category: 'Hospital' },

  // Colleges & Universities
  { id: 'stand-4', name: 'Kuvempu University Campus (Shankaraghatta)', lat: 13.7336, lng: 75.6295, code: 'KUV', category: 'Education' },
  { id: 'stand-5', name: 'Sahyadri Science College', lat: 13.9301, lng: 75.5815, code: 'SSCC', category: 'Education' },
  { id: 'stand-11', name: 'JNNCE Engineering College', lat: 13.9632, lng: 75.5798, code: 'JNNCE', category: 'Education' },
  { id: 'stand-12', name: 'PES Institute of Technology (PESITM)', lat: 13.9455, lng: 75.5076, code: 'PES', category: 'Education' },

  // City Centers, Markets & Landmarks
  { id: 'stand-6', name: 'Gopi Circle (City Center)', lat: 13.9310, lng: 75.5698, code: 'GOPI', category: 'Center' },
  { id: 'stand-13', name: 'Shivamogga City Centre Mall', lat: 13.9302, lng: 75.5672, code: 'MALL', category: 'Market' },
  { id: 'stand-14', name: 'Gandhi Bazaar Market', lat: 13.9248, lng: 75.5687, code: 'GBZR', category: 'Market' },
  { id: 'stand-15', name: 'Durgigudi Circle', lat: 13.9388, lng: 75.5632, code: 'DRGG', category: 'Center' },
  { id: 'stand-16', name: 'Vinoba Nagar (Police Chowki)', lat: 13.9472, lng: 75.5564, code: 'VBN', category: 'Residential' },
  { id: 'stand-17', name: 'Kuvempu Road (Shivappa Nayaka Circle)', lat: 13.9369, lng: 75.5694, code: 'SNC', category: 'Center' },
  { id: 'stand-18', name: 'Alkola Circle', lat: 13.9481, lng: 75.5419, code: 'ALKL', category: 'Residential' }
];

async function initDB() {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is missing in backend/.env');
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL,
      phone TEXT DEFAULT '',
      badge_id TEXT,
      vehicle_no TEXT,
      license_no TEXT,
      badge_no TEXT,
      status TEXT DEFAULT 'pending',
      verified BOOLEAN DEFAULT FALSE,
      rejection_reason TEXT,
      withdrawal_reason TEXT,
      stand_id TEXT,
      lat DOUBLE PRECISION,
      lng DOUBLE PRECISION,
      available BOOLEAN DEFAULT FALSE,
      upload_mode TEXT DEFAULT 'individual',
      documents JSONB DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS stands (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      lat DOUBLE PRECISION NOT NULL,
      lng DOUBLE PRECISION NOT NULL,
      code TEXT NOT NULL,
      category TEXT DEFAULT 'Center'
    );

    CREATE TABLE IF NOT EXISTS fare_rules (
      id INTEGER PRIMARY KEY,
      base_fare NUMERIC NOT NULL,
      base_km NUMERIC NOT NULL,
      per_km_rate NUMERIC NOT NULL,
      night_multiplier NUMERIC NOT NULL,
      night_start_hour INTEGER NOT NULL,
      night_end_hour INTEGER NOT NULL,
      waiting_per_15_min NUMERIC NOT NULL,
      luggage_extra NUMERIC NOT NULL,
      updated_by TEXT,
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS fare_audit_logs (
      id TEXT PRIMARY KEY,
      changed_by TEXT,
      note TEXT,
      rules JSONB,
      timestamp TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS rides (
      id TEXT PRIMARY KEY,
      passenger_id TEXT NOT NULL,
      passenger_name TEXT NOT NULL,
      driver_id TEXT,
      driver_name TEXT,
      vehicle_no TEXT,
      badge_no TEXT,
      pickup_name TEXT NOT NULL,
      pickup_lat DOUBLE PRECISION NOT NULL,
      pickup_lng DOUBLE PRECISION NOT NULL,
      drop_name TEXT NOT NULL,
      drop_lat DOUBLE PRECISION NOT NULL,
      drop_lng DOUBLE PRECISION NOT NULL,
      fare JSONB NOT NULL,
      status TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      accepted_at TIMESTAMPTZ,
      updated_at TIMESTAMPTZ
    );

    CREATE TABLE IF NOT EXISTS complaints (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      user_name TEXT NOT NULL,
      vehicle_no TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      status TEXT DEFAULT 'open',
      created_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS sos_alerts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      user_name TEXT NOT NULL,
      role TEXT NOT NULL,
      ride_id TEXT,
      lat DOUBLE PRECISION NOT NULL,
      lng DOUBLE PRECISION NOT NULL,
      message TEXT,
      status TEXT DEFAULT 'active',
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  // Seed stands
  for (const s of SHIVAMOGGA_STANDS) {
    await pool.query(
      `INSERT INTO stands (id, name, lat, lng, code, category)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (id) DO UPDATE SET name=$2, lat=$3, lng=$4, code=$5, category=$6`,
      [s.id, s.name, s.lat, s.lng, s.code, s.category]
    );
  }

  // Seed default fare rules if empty
  const fareCount = await pool.query('SELECT COUNT(*)::int AS c FROM fare_rules');
  if (fareCount.rows[0].c === 0) {
    await pool.query(
      `INSERT INTO fare_rules (id, base_fare, base_km, per_km_rate, night_multiplier, night_start_hour, night_end_hour, waiting_per_15_min, luggage_extra, updated_by)
       VALUES (1, 36, 2.0, 18, 1.5, 22, 5, 10, 15, 'Inspector Rajesh Rao')`
    );
    await pool.query(
      `INSERT INTO fare_audit_logs (id, changed_by, note, rules)
       VALUES ($1, $2, $3, $4)`,
      ['audit-1', 'Inspector Rajesh Rao', 'Initial RTA KA-14 locked fare rules configured', JSON.stringify({ baseFare: 36, baseKm: 2.0, perKmRate: 18, nightMultiplier: 1.5 })]
    );
  }

  // Seed demo users if empty
  const emptyDocs = JSON.stringify({
    combinedDoc: null,
    idProof: null,
    badgeDoc: null,
    dl: null,
    rc: null,
    policeVerification: null
  });

  const seedUsers = [
    [
      'u-police-1', 'Inspector Rajesh Rao', 'police@shivamogga.gov.in',
      bcrypt.hashSync('police123', 10), 'police', '9448010001', 'KA14-POL-01',
      null, null, null, 'approved', true, null, null, null, null, false, 'individual', emptyDocs
    ],
    [
      'u-driver-1', 'Ramesh Gowda', 'ramesh@auto.in',
      bcrypt.hashSync('driver123', 10), 'driver', '9845011223', null,
      'KA-14-A-4521', 'KA14-2019004521', 'KA14-AUTO-101', 'approved', true, 'stand-1', 13.9325, 75.5681, null, true, 'individual', emptyDocs
    ],
    [
      'u-driver-2', 'Suresh Naik', 'suresh@auto.in',
      bcrypt.hashSync('driver123', 10), 'driver', '9845099887', null,
      'KA-14-B-7812', 'KA14-2021007812', 'KA14-REQ-204', 'pending', false, 'stand-2', 13.9397, 75.5736, null, false, 'individual', emptyDocs
    ],
    [
      'u-pass-1', 'Ananya Kulkarni', 'ananya@user.in',
      bcrypt.hashSync('pass123', 10), 'passenger', '9900123456', null,
      null, null, null, 'approved', true, null, null, null, null, false, 'individual', emptyDocs
    ]
  ];

  for (const u of seedUsers) {
    await pool.query(
      `INSERT INTO users (
         id, name, email, password_hash, role, phone, badge_id,
         vehicle_no, license_no, badge_no, status, verified,
         stand_id, lat, lng, rejection_reason, available, upload_mode, documents
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19::jsonb)
       ON CONFLICT (email) DO NOTHING`,
      u
    );
  }

  console.log('Neon PostgreSQL database initialized & seeded.');
}

function mapUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    phone: row.phone,
    badgeId: row.badge_id,
    vehicleNo: row.vehicle_no,
    licenseNo: row.license_no,
    badgeNo: row.badge_no,
    status: row.status,
    verified: row.verified,
    rejectionReason: row.rejection_reason,
    withdrawalReason: row.withdrawal_reason,
    standId: row.stand_id,
    lat: row.lat,
    lng: row.lng,
    available: row.available,
    uploadMode: row.upload_mode,
    documents: row.documents || {},
    createdAt: row.created_at,
    avatarUrl: row.avatar_url || null,
    permitExpiresAt: row.permit_expires_at || null,


  };
}

function mapFareRules(row) {
  return {
    baseFare: Number(row.base_fare),
    baseKm: Number(row.base_km),
    perKmRate: Number(row.per_km_rate),
    nightMultiplier: Number(row.night_multiplier),
    nightStartHour: Number(row.night_start_hour),
    nightEndHour: Number(row.night_end_hour),
    waitingPer15Min: Number(row.waiting_per_15_min),
    luggageExtra: Number(row.luggage_extra),
    updatedBy: row.updated_by,
    updatedAt: row.updated_at
  };
}

function mapRide(row) {
  return {
    id: row.id,
    passengerId: row.passenger_id,
    passengerName: row.passenger_name,
    driverId: row.driver_id,
    driverName: row.driver_name,
    vehicleNo: row.vehicle_no,
    badgeNo: row.badge_no,
    pickupName: row.pickup_name,
    pickupLat: row.pickup_lat,
    pickupLng: row.pickup_lng,
    dropName: row.drop_name,
    dropLat: row.drop_lat,
    dropLng: row.drop_lng,
    fare: row.fare,
    status: row.status,
    createdAt: row.created_at,
    acceptedAt: row.accepted_at,
    updatedAt: row.updated_at
  };
}

function mapComplaint(row) {
  return {
    id: row.id,
    userId: row.user_id,
    userName: row.user_name,
    vehicleNo: row.vehicle_no,
    category: row.category,
    description: row.description,
    status: row.status,
    createdAt: row.created_at
  };
}

function mapSOS(row) {
  return {
    id: row.id,
    userId: row.user_id,
    userName: row.user_name,
    role: row.role,
    rideId: row.ride_id,
    lat: row.lat,
    lng: row.lng,
    message: row.message,
    status: row.status,
    createdAt: row.created_at
  };
}

module.exports = { pool, initDB, mapUser, mapFareRules, mapRide, mapComplaint, mapSOS };
