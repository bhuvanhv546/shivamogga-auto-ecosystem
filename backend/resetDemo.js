const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const bcrypt = require('bcryptjs');
const { pool, initDB } = require('./db');

async function resetDemoUsers() {
  await initDB();

  const users = [
    {
      id: 'u-passenger-1',
      name: 'Ananya Kulkarni',
      email: 'ananya@mail.com',
      passwordHash: bcrypt.hashSync('pass123', 10),
      role: 'passenger',
      phone: '9845011111',
      vehicleNo: null,
      licenseNo: null,
      badgeNo: null,
      registrationId: null,
      status: 'approved',
      verified: true,
      standId: null,
      lat: null,
      lng: null,
      available: false,
      permitExpiresAt: null
    },
    {
      id: 'u-driver-1',
      name: 'Ramesh Gowda',
      email: 'ramesh@auto.in',
      passwordHash: bcrypt.hashSync('driver123', 10),
      role: 'driver',
      phone: '9845011223',
      vehicleNo: 'KA-14-A-4521',
      licenseNo: 'KA1420200012345',
      badgeNo: 'KA14-AUTO-101',
      registrationId: 'KA14-REG-101001',
      status: 'approved',
      verified: true,
      standId: 'stand-1',
      lat: 13.9325,
      lng: 75.5681,
      available: true,
      permitExpiresAt: new Date(Date.now() + 180 * 24 * 60 * 60 * 1000)
    },
    {
      id: 'u-police-1',
      name: 'Inspector Shivamogga Traffic',
      email: 'police@shivamogga.gov.in',
      passwordHash: bcrypt.hashSync('police123', 10),
      role: 'police',
      phone: '08182222100',
      vehicleNo: null,
      licenseNo: null,
      badgeNo: null,
      registrationId: null,
      status: 'approved',
      verified: true,
      standId: null,
      lat: null,
      lng: null,
      available: false,
      permitExpiresAt: null
    }
  ];

  for (const u of users) {
    await pool.query(
      `INSERT INTO users (
         id, name, email, password_hash, role, phone,
         vehicle_no, license_no, badge_no, registration_id, status, verified,
         stand_id, lat, lng, available, permit_expires_at
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
       ON CONFLICT (email) DO UPDATE SET
         password_hash = EXCLUDED.password_hash,
         role = EXCLUDED.role,
         status = EXCLUDED.status,
         verified = EXCLUDED.verified,
         registration_id = COALESCE(users.registration_id, EXCLUDED.registration_id),
         permit_expires_at = COALESCE(users.permit_expires_at, EXCLUDED.permit_expires_at)`,
      [
        u.id,
        u.name,
        u.email,
        u.passwordHash,
        u.role,
        u.phone,
        u.vehicleNo,
        u.licenseNo,
        u.badgeNo,
        u.registrationId,
        u.status,
        u.verified,
        u.standId,
        u.lat,
        u.lng,
        u.available,
        u.permitExpiresAt
      ]
    );
    console.log(`Synced ${u.role}: ${u.email}`);
  }

  console.log('All 3 demo accounts are ready.');
  process.exit(0);
}

resetDemoUsers().catch((err) => {
  console.error('Failed to reset demo users:', err.message);
  process.exit(1);
});
