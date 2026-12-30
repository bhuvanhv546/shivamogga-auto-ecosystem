const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const express = require('express');
const http = require('http');
const cors = require('cors');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const QRCode = require('qrcode');
const Tesseract = require('tesseract.js');
const pdfParse = require('pdf-parse');
const { Server } = require('socket.io');
const { v4: uuidv4 } = require('uuid');
const { pool, initDB, mapUser, mapFareRules, mapRide, mapComplaint, mapSOS } = require('./db');

const app = express();
const server = http.createServer(app);
const PORT = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET || 'shivamogga_rta_secret_key_2026';

app.use(cors({ origin: '*', credentials: true }));
app.use(express.json());

const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
app.use('/uploads', express.static(uploadsDir));

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadsDir),
  filename: (req, file, cb) => {
    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, `${Date.now()}-${uuidv4().slice(0, 6)}-${safeName}`);
  }
});

const allowedMime = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png'];
const fileFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase();
  if (allowedMime.includes(file.mimetype) || ['.pdf', '.jpg', '.jpeg', '.png'].includes(ext)) {
    cb(null, true);
  } else {
    cb(new Error('Only PDF, JPEG, and PNG files are allowed'), false);
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 15 * 1024 * 1024 }
});

const driverDocFields = upload.fields([
  { name: 'combinedDoc', maxCount: 1 },
  { name: 'idProof', maxCount: 1 },
  { name: 'badgeDoc', maxCount: 1 },
  { name: 'dl', maxCount: 1 },
  { name: 'rc', maxCount: 1 },
  { name: 'policeVerification', maxCount: 1 }
]);

const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST', 'PATCH', 'PUT'] }
});

io.on('connection', (socket) => {
  socket.on('join_role', ({ role, userId }) => {
    if (role) socket.join(role);
    if (userId) socket.join(`user_${userId}`);
  });

  socket.on('driver_location', async ({ driverId, lat, lng, rideId }) => {
    try {
      await pool.query(
        'UPDATE users SET lat=$1, lng=$2 WHERE id=$3 AND role=$4',
        [lat, lng, driverId, 'driver']
      );
      io.emit('driver_location_update', { driverId, lat, lng, rideId });
    } catch (e) {
      console.error('driver_location error:', e.message);
    }
  });
});

function auth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

function buildDocObj(file) {
  if (!file) return null;
  return {
    filename: file.filename,
    originalName: file.originalname,
    mimeType: file.mimetype,
    url: `/uploads/${file.filename}`,
    uploadedAt: new Date().toISOString()
  };
}

// ---------- OCR HELPERS ----------
async function extractTextFromFile(filePath, mimeType) {
  try {
    if (mimeType === 'application/pdf' || filePath.toLowerCase().endsWith('.pdf')) {
      const buffer = fs.readFileSync(filePath);
      const parsed = await pdfParse(buffer);
      const text = (parsed.text || '').trim();
      console.log(`[OCR] Extracted ${text.length} chars from PDF ${path.basename(filePath)}`);
      return text;
    }
    if (
      (mimeType && mimeType.startsWith('image/')) ||
      /\.(png|jpe?g)$/i.test(filePath)
    ) {
      const worker = await Tesseract.createWorker('eng');
      const ret = await worker.recognize(filePath);
      await worker.terminate();
      const text = (ret.data?.text || '').trim();
      console.log(`[OCR] Extracted ${text.length} chars from image ${path.basename(filePath)}`);
      return text;
    }
  } catch (e) {
    console.error('OCR extraction failed for', filePath, e.message);
  }
  return '';
}

function parseOcrFields(text = '') {
  const upper = text.toUpperCase();
  const vehicleMatch = upper.match(/\bKA[\s-]?14[\s-]?[A-Z]{1,2}[\s-]?\d{3,4}\b/);
  const dlMatch =
    upper.match(/\bKA[\s-]?\d{2}[\s-]?\d{4}[\s-]?\d{7}\b/) ||
    upper.match(/\bDL[\s:-]*([A-Z0-9-]{8,18})\b/);
  const phoneMatch = text.match(/\b[6-9]\d{9}\b/);
  const badgeMatch = upper.match(/\bKA14[- ]?AUTO[- ]?\d{2,5}\b/);

  return {
    detectedVehicleNo: vehicleMatch ? vehicleMatch[0].replace(/\s+/g, '-') : null,
    detectedLicenseNo: dlMatch ? dlMatch[0] : null,
    detectedPhone: phoneMatch ? phoneMatch[0] : null,
    detectedBadgeNo: badgeMatch ? badgeMatch[0] : null,
    scannedAt: new Date().toISOString()
  };
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function calculateFare(distanceKm, rules, opts = {}) {
  const passengers = Math.max(1, Number(opts.passengers || 1));
  const waitingMin = Math.max(0, Number(opts.waitingMin || 0));
  const luggage = Math.max(0, Number(opts.luggage || 0));
  const hour = opts.hour !== undefined ? Number(opts.hour) : new Date().getHours();
  const isNight = hour >= rules.nightStartHour || hour < rules.nightEndHour;

  const baseKm = Number(rules.baseKm || 1.5);
  const baseFare = Number(rules.baseFare || 40);
  const perKmRate = Number(rules.perKmRate || 20);

  const extraKm = Math.max(0, distanceKm - baseKm);
  const rawDistanceFare = Math.round(baseFare + extraKm * perKmRate);
  const waitingCharge = Math.floor(waitingMin / 15) * Number(rules.waitingPer15Min || 0);
  const luggageCharge = luggage * Number(rules.luggageExtra || 0);

  let baseAmount = rawDistanceFare + waitingCharge + luggageCharge;
  if (isNight) {
    baseAmount = Math.round(baseAmount * Number(rules.nightMultiplier || 1.5));
  }

  let totalFare = baseAmount;
  let perPersonFare = baseAmount;
  let splitRule = 'standard';

  if (baseAmount < 60) {
    totalFare = baseAmount * passengers;
    perPersonFare = baseAmount;
    splitRule = 'multiplied';
  } else if (baseAmount > 80) {
    totalFare = baseAmount;
    perPersonFare = Math.ceil(baseAmount / passengers);
    splitRule = 'divided';
  } else {
    totalFare = baseAmount;
    perPersonFare = passengers > 1 ? Math.ceil(baseAmount / passengers) : baseAmount;
  }

  return {
    distanceKm: Number(distanceKm.toFixed(2)),
    baseFare,
    baseKm,
    perKmRate,
    extraKm: Number(extraKm.toFixed(2)),
    rawDistanceFare,
    waitingCharge,
    luggageCharge,
    isNight,
    nightMultiplier: isNight ? Number(rules.nightMultiplier || 1.5) : 1,
    baseAmount,
    totalFare,
    passengers,
    perPersonFare,
    splitRule
  };
}

app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', database: 'neon-postgresql', service: 'Shivamogga Prepaid Auto API' });
  } catch (err) {
    res.status(500).json({ status: 'error', error: err.message });
  }
});

// ---------- AUTH ----------
app.post('/api/auth/register', (req, res) => {
  driverDocFields(req, res, async (err) => {
    if (err) return res.status(400).json({ error: err.message || 'File upload error' });
    try {
      const { name, email, password, role, phone, vehicleNo, licenseNo, badgeNo, uploadMode } = req.body;
      if (!name || !email || !password || !role) {
        return res.status(400).json({ error: 'Name, email, password, and role are required' });
      }
      if (!['passenger', 'driver'].includes(role)) {
        return res.status(400).json({ error: 'Only passenger or driver registration is allowed' });
      }

      const cleanEmail = email.trim().toLowerCase();
      const existing = await pool.query('SELECT id FROM users WHERE email = $1', [cleanEmail]);
      if (existing.rows.length > 0) {
        return res.status(409).json({ error: 'Email already registered' });
      }

      const id = `u-${role}-${uuidv4().slice(0, 6)}`;
      const passwordHash = bcrypt.hashSync(password, 10);
      const filesObj = req.files || {};
      const documents = {
        combinedDoc: buildDocObj(filesObj.combinedDoc?.[0]),
        idProof: buildDocObj(filesObj.idProof?.[0]),
        badgeDoc: buildDocObj(filesObj.badgeDoc?.[0]),
        dl: buildDocObj(filesObj.dl?.[0]),
        rc: buildDocObj(filesObj.rc?.[0]),
        policeVerification: buildDocObj(filesObj.policeVerification?.[0])
      };

      const isDriver = role === 'driver';
      const registrationId = isDriver
        ? `KA14-REG-${Math.floor(100000 + Math.random() * 900000)}`
        : null;

      let combinedOcrText = '';
      let ocrData = {};
      if (isDriver) {
        const chunks = [];
        for (const [fieldName, arr] of Object.entries(filesObj)) {
          const f = arr?.[0];
          if (f) {
            const text = await extractTextFromFile(f.path, f.mimetype);
            if (text) chunks.push(`[${fieldName.toUpperCase()}]\n${text}`);
          }
        }
        combinedOcrText = chunks.join('\n\n');
        ocrData = parseOcrFields(combinedOcrText);
      }

      const result = await pool.query(
        `INSERT INTO users (
           id, name, email, password_hash, role, phone,
           vehicle_no, license_no, badge_no, registration_id, status, verified,
           stand_id, lat, lng, available, upload_mode, documents, ocr_text, ocr_data
         )
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18::jsonb,$19,$20::jsonb)
         RETURNING *`,
        [
          id, name.trim(), cleanEmail, passwordHash, role, phone || '',
          isDriver ? (vehicleNo || 'KA-14-A-0000') : null,
          isDriver ? (licenseNo || '') : null,
          isDriver ? (badgeNo || null) : null,
          registrationId,
          isDriver ? 'pending' : 'approved',
          !isDriver,
          isDriver ? 'stand-1' : null,
          isDriver ? 13.9325 : null,
          isDriver ? 75.5681 : null,
          false,
          uploadMode || 'individual',
          JSON.stringify(documents),
          combinedOcrText,
          JSON.stringify(ocrData)
        ]
      );

      const user = mapUser(result.rows[0]);
      const token = jwt.sign({ id: user.id, role: user.role, name: user.name }, JWT_SECRET, { expiresIn: '7d' });
      if (isDriver) io.to('police').emit('driver_registered', user);
      res.status(201).json({ token, user });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'Email and password are required' });
    const result = await pool.query('SELECT * FROM users WHERE email = $1', [email.trim().toLowerCase()]);
    const row = result.rows[0];
    if (!row || !bcrypt.compareSync(password, row.password_hash)) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    const user = mapUser(row);
    const token = jwt.sign({ id: user.id, role: user.role, name: user.name }, JWT_SECRET, { expiresIn: '7d' });
    res.json({ token, user });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/auth/me', auth, async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM users WHERE id = $1', [req.user.id]);
    if (result.rows.length === 0) return res.status(404).json({ error: 'User not found' });
    res.json({ user: mapUser(result.rows[0]) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ---------- STANDS & FARES ----------
app.get('/api/stands', async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM stands ORDER BY id ASC');
    res.json({ stands: result.rows });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/fares', async (req, res) => {
  try {
    const fareRes = await pool.query('SELECT * FROM fare_rules WHERE id = 1');
    const logsRes = await pool.query('SELECT * FROM fare_audit_logs ORDER BY timestamp DESC');
    res.json({
      fareRules: mapFareRules(fareRes.rows[0]),
      auditLogs: logsRes.rows.map((l) => ({
        id: l.id,
        changedBy: l.changed_by,
        note: l.note,
        rules: l.rules,
        timestamp: l.timestamp
      }))
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/fares/estimate', async (req, res) => {
  try {
    const { pickupLat, pickupLng, dropLat, dropLng, distanceKm, passengers, waitingMin, luggage, hour } = req.body;
    const fareRes = await pool.query('SELECT * FROM fare_rules WHERE id = 1');
    const rules = mapFareRules(fareRes.rows[0]);
    let dist = Number(distanceKm);
    if (!dist || Number.isNaN(dist)) {
      if ([pickupLat, pickupLng, dropLat, dropLng].every((v) => v !== undefined)) {
        dist = haversineKm(Number(pickupLat), Number(pickupLng), Number(dropLat), Number(dropLng)) * 1.25;
      } else {
        dist = Number(rules.baseKm || 1.5);
      }
    }
    res.json({ estimate: calculateFare(dist, rules, { passengers, waitingMin, luggage, hour }) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.put('/api/fares', auth, async (req, res) => {
  if (req.user.role !== 'police') return res.status(403).json({ error: 'Police role required' });
  try {
    const curRes = await pool.query('SELECT * FROM fare_rules WHERE id = 1');
    const cur = mapFareRules(curRes.rows[0]);
    const next = {
      baseFare: Number(req.body.baseFare ?? cur.baseFare),
      baseKm: Number(req.body.baseKm ?? cur.baseKm),
      perKmRate: Number(req.body.perKmRate ?? cur.perKmRate),
      nightMultiplier: Number(req.body.nightMultiplier ?? cur.nightMultiplier),
      nightStartHour: Number(req.body.nightStartHour ?? cur.nightStartHour),
      nightEndHour: Number(req.body.nightEndHour ?? cur.nightEndHour),
      waitingPer15Min: Number(req.body.waitingPer15Min ?? cur.waitingPer15Min),
      luggageExtra: Number(req.body.luggageExtra ?? cur.luggageExtra)
    };
    const updRes = await pool.query(
      `UPDATE fare_rules
       SET base_fare=$1, base_km=$2, per_km_rate=$3, night_multiplier=$4,
           night_start_hour=$5, night_end_hour=$6, waiting_per_15_min=$7,
           luggage_extra=$8, updated_by=$9, updated_at=NOW()
       WHERE id=1 RETURNING *`,
      [next.baseFare, next.baseKm, next.perKmRate, next.nightMultiplier, next.nightStartHour, next.nightEndHour, next.waitingPer15Min, next.luggageExtra, req.user.name]
    );
    await pool.query(
      `INSERT INTO fare_audit_logs (id, changed_by, note, rules) VALUES ($1,$2,$3,$4::jsonb)`,
      [`audit-${uuidv4().slice(0, 6)}`, req.user.name, req.body.note || 'Updated fare rules', JSON.stringify(next)]
    );
    const fareRules = mapFareRules(updRes.rows[0]);
    const logsRes = await pool.query('SELECT * FROM fare_audit_logs ORDER BY timestamp DESC');
    io.emit('fare_rules_updated', fareRules);
    res.json({ fareRules, auditLogs: logsRes.rows });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ---------- DRIVERS, PROFILE, OFFLINE QR & PERMIT RENEWAL ----------
app.get('/api/drivers', async (req, res) => {
  try {
    const dRes = await pool.query(`SELECT * FROM users WHERE role = 'driver' ORDER BY created_at DESC`);
    const cRes = await pool.query('SELECT vehicle_no FROM complaints');
    let drivers = dRes.rows.map((row) => {
      const safe = mapUser(row);
      safe.complaintCount = cRes.rows.filter(
        (c) => (c.vehicle_no || '').trim().toLowerCase() === (safe.vehicleNo || '').trim().toLowerCase()
      ).length;
      return safe;
    });
    const { status, approvedOnly } = req.query;
    if (status) drivers = drivers.filter((d) => d.status === status);
    if (approvedOnly === 'true') drivers = drivers.filter((d) => d.status === 'approved' && d.verified);
    res.json({ drivers });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/drivers/:id/qr', async (req, res) => {
  try {
    const dRes = await pool.query(
      `SELECT * FROM users
       WHERE role = 'driver'
         AND (id = $1 OR UPPER(COALESCE(registration_id, '')) = UPPER($1))`,
      [req.params.id]
    );
    if (dRes.rows.length === 0) return res.status(404).json({ error: 'Driver not found' });

    const driver = mapUser(dRes.rows[0]);
    const code = driver.registrationId || driver.id;
    const statusLabel = driver.verified && driver.status === 'approved'
      ? 'VERIFIED KA-14'
      : (driver.status || 'PENDING').toUpperCase();
    const validTill = driver.permitExpiresAt
      ? new Date(driver.permitExpiresAt).toLocaleDateString('en-IN')
      : 'Not set';

    const offlinePayload = [
      'SHIVAMOGGA PREPAID AUTO (KA-14)',
      `Status: ${statusLabel}`,
      `Reg ID: ${code}`,
      `Name: ${driver.name}`,
      `Vehicle: ${driver.vehicleNo || 'N/A'}`,
      `Badge: ${driver.badgeNo || 'Pending'}`,
      `Phone: ${driver.phone || 'Not provided'}`,
      `Permit Valid Till: ${validTill}`
    ].join('\n');

    const qrDataUrl = await QRCode.toDataURL(offlinePayload, {
      width: 300,
      margin: 2,
      errorCorrectionLevel: 'M'
    });

    res.json({ qrDataUrl, offlinePayload, registrationId: code, driver });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/verify/:driverId', async (req, res) => {
  try {
    const key = req.params.driverId.trim();
    const dRes = await pool.query(
      `SELECT * FROM users
       WHERE role = 'driver'
         AND (
           id = $1
           OR UPPER(COALESCE(registration_id, '')) = UPPER($1)
           OR UPPER(COALESCE(badge_no, '')) = UPPER($1)
           OR UPPER(COALESCE(vehicle_no, '')) = UPPER($1)
         )`,
      [key]
    );
    if (dRes.rows.length === 0) {
      return res.status(404).json({ error: 'No driver found with that Registration ID, Badge, or Vehicle No' });
    }
    const driver = mapUser(dRes.rows[0]);
    res.json({
      valid: driver.status === 'approved' && driver.verified,
      driver: {
        id: driver.id,
        registrationId: driver.registrationId,
        name: driver.name,
        phone: driver.phone,
        vehicleNo: driver.vehicleNo,
        badgeNo: driver.badgeNo,
        status: driver.status,
        verified: driver.verified,
        avatarUrl: driver.avatarUrl,
        permitExpiresAt: driver.permitExpiresAt,
        documents: driver.documents,
        lat: driver.lat,
        lng: driver.lng
      }
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/drivers/documents', auth, (req, res) => {
  driverDocFields(req, res, async (err) => {
    if (err) return res.status(400).json({ error: err.message || 'Upload failed' });
    if (req.user.role !== 'driver') return res.status(403).json({ error: 'Driver role required' });
    try {
      const curRes = await pool.query('SELECT * FROM users WHERE id = $1', [req.user.id]);
      if (curRes.rows.length === 0) return res.status(404).json({ error: 'Driver not found' });
      const cur = curRes.rows[0];
      const docs = { ...(cur.documents || {}) };
      const filesObj = req.files || {};

      const fields = ['combinedDoc', 'idProof', 'badgeDoc', 'dl', 'rc', 'policeVerification'];
      const ocrChunks = [];
      for (const field of fields) {
        const f = filesObj[field]?.[0];
        if (f) {
          docs[field] = buildDocObj(f);
          const text = await extractTextFromFile(f.path, f.mimetype);
          if (text) ocrChunks.push(`[${field.toUpperCase()}]\n${text}`);
        }
      }

      const nextOcrText = ocrChunks.length > 0 ? ocrChunks.join('\n\n') : (cur.ocr_text || '');
      const nextOcrData = ocrChunks.length > 0 ? parseOcrFields(nextOcrText) : (cur.ocr_data || {});
      const resetStatus = cur.status === 'rejected' || cur.status === 'withdrawn';

      const updRes = await pool.query(
        `UPDATE users
         SET documents=$1::jsonb,
             upload_mode=COALESCE($2, upload_mode),
             status=CASE WHEN $3 THEN 'pending' ELSE status END,
             rejection_reason=CASE WHEN $3 THEN NULL ELSE rejection_reason END,
             withdrawal_reason=CASE WHEN $3 THEN NULL ELSE withdrawal_reason END,
             ocr_text=$4,
             ocr_data=$5::jsonb
         WHERE id=$6 RETURNING *`,
        [
          JSON.stringify(docs),
          req.body.uploadMode || null,
          resetStatus,
          nextOcrText,
          JSON.stringify(nextOcrData),
          req.user.id
        ]
      );
      const user = mapUser(updRes.rows[0]);
      io.to('police').emit('driver_docs_updated', user);
      res.json({ user, message: 'Documents uploaded and scanned via OCR successfully' });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });
});

app.patch('/api/drivers/profile', auth, upload.single('avatar'), async (req, res) => {
  if (req.user.role !== 'driver') {
    return res.status(403).json({ error: 'Driver role required' });
  }
  try {
    const curRes = await pool.query('SELECT * FROM users WHERE id = $1', [req.user.id]);
    const cur = curRes.rows[0];
    if (!cur) return res.status(404).json({ error: 'Driver not found' });
    if (!cur.verified || cur.status !== 'approved') {
      return res.status(403).json({ error: 'Only verified drivers can update their profile' });
    }

    const nextName = req.body.name?.trim() || cur.name;
    const nextPhone = req.body.phone !== undefined ? req.body.phone.trim() : cur.phone;
    const nextAvatar = req.file ? `/uploads/${req.file.filename}` : cur.avatar_url;

    const updRes = await pool.query(
      `UPDATE users
       SET name = $1, phone = $2, avatar_url = $3
       WHERE id = $4
       RETURNING *`,
      [nextName, nextPhone, nextAvatar, req.user.id]
    );

    const user = mapUser(updRes.rows[0]);
    io.emit('driver_updated', user);
    res.json({ user, message: 'Profile updated successfully' });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.patch('/api/drivers/availability', auth, async (req, res) => {
  if (req.user.role !== 'driver') return res.status(403).json({ error: 'Driver role required' });
  try {
    const curRes = await pool.query('SELECT * FROM users WHERE id = $1', [req.user.id]);
    const cur = curRes.rows[0];
    if (!cur) return res.status(404).json({ error: 'Driver not found' });
    if (!cur.verified) return res.status(400).json({ error: 'Police verification required before going online' });

    let lat = cur.lat;
    let lng = cur.lng;
    let standId = cur.stand_id;
    if (req.body.standId) {
      const sRes = await pool.query('SELECT * FROM stands WHERE id = $1', [req.body.standId]);
      if (sRes.rows[0]) {
        standId = sRes.rows[0].id;
        lat = sRes.rows[0].lat;
        lng = sRes.rows[0].lng;
      }
    }

    const updRes = await pool.query(
      'UPDATE users SET available=$1, stand_id=$2, lat=$3, lng=$4 WHERE id=$5 RETURNING *',
      [Boolean(req.body.available), standId, lat, lng, req.user.id]
    );
    const user = mapUser(updRes.rows[0]);
    io.emit('driver_updated', user);
    res.json({ user });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.patch('/api/police/drivers/:id/status', auth, async (req, res) => {
  if (req.user.role !== 'police') return res.status(403).json({ error: 'Police role required' });
  try {
    const { action, reason } = req.body;
    const curRes = await pool.query(`SELECT * FROM users WHERE id = $1 AND role = 'driver'`, [req.params.id]);
    const cur = curRes.rows[0];
    if (!cur) return res.status(404).json({ error: 'Driver not found' });

    let updRes;
    if (action === 'approve') {
      const months = Math.max(1, Number(req.body.months || 6));
      const badgeNo = cur.badge_no || `KA14-AUTO-${Math.floor(100 + Math.random() * 899)}`;
      updRes = await pool.query(
        `UPDATE users
         SET status='approved',
             verified=TRUE,
             rejection_reason=NULL,
             withdrawal_reason=NULL,
             badge_no=$1,
             permit_expires_at = NOW() + ($2 || ' months')::interval
         WHERE id=$3
         RETURNING *`,
        [badgeNo, String(months), req.params.id]
      );
    } else if (action === 'reject') {
      updRes = await pool.query(
        `UPDATE users SET status='rejected', verified=FALSE, available=FALSE, rejection_reason=$1 WHERE id=$2 RETURNING *`,
        [reason || 'Documents incomplete or invalid', req.params.id]
      );
    } else if (action === 'withdraw' || action === 'revoke') {
      updRes = await pool.query(
        `UPDATE users SET status='withdrawn', verified=FALSE, available=FALSE, badge_no=NULL, withdrawal_reason=$1 WHERE id=$2 RETURNING *`,
        [reason || 'Badge withdrawn due to multiple passenger complaints', req.params.id]
      );
    } else {
      return res.status(400).json({ error: 'Invalid action' });
    }
    const driver = mapUser(updRes.rows[0]);
    io.emit('driver_updated', driver);
    res.json({ driver });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ---------- PERMIT RENEWAL & TARGETED DRIVER NOTIFICATIONS ----------
app.post('/api/police/drivers/:id/renew', auth, async (req, res) => {
  if (req.user.role !== 'police') return res.status(403).json({ error: 'Police role required' });
  try {
    const months = Math.max(1, Number(req.body.months || 6));
    const curRes = await pool.query(`SELECT * FROM users WHERE id = $1 AND role = 'driver'`, [req.params.id]);
    const cur = curRes.rows[0];
    if (!cur) return res.status(404).json({ error: 'Driver not found' });

    const updRes = await pool.query(
      `UPDATE users
       SET status = 'approved',
           verified = TRUE,
           permit_expires_at = GREATEST(COALESCE(permit_expires_at, NOW()), NOW()) + ($1 || ' months')::interval
       WHERE id = $2
       RETURNING *`,
      [String(months), req.params.id]
    );
    const driver = mapUser(updRes.rows[0]);

    const notifId = `NTF-${uuidv4().slice(0, 6).toUpperCase()}`;
    const msg = `Your permit (${driver.vehicleNo}) has been renewed for ${months} month(s). New deadline: ${new Date(driver.permitExpiresAt).toLocaleDateString('en-IN')}.`;

    const insRes = await pool.query(
      `INSERT INTO notifications (id, target_role, target_user_id, driver_id, driver_name, vehicle_no, title, message, deadline)
       VALUES ($1, NULL, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [notifId, driver.id, driver.id, driver.name, driver.vehicleNo, 'Permit Renewed (KA-14)', msg, driver.permitExpiresAt]
    );

    io.emit('driver_updated', driver);
    io.to(`user_${driver.id}`).emit('new_notification', insRes.rows[0]);

    res.json({ driver, message: msg });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/police/drivers/:id/notice', auth, async (req, res) => {
  if (req.user.role !== 'police') return res.status(403).json({ error: 'Police role required' });
  try {
    const curRes = await pool.query(`SELECT * FROM users WHERE id = $1 AND role = 'driver'`, [req.params.id]);
    const cur = curRes.rows[0];
    if (!cur) return res.status(404).json({ error: 'Driver not found' });

    const driver = mapUser(cur);
    const daysLeft = driver.permitExpiresAt
      ? Math.ceil((new Date(driver.permitExpiresAt) - new Date()) / (1000 * 60 * 60 * 24))
      : 0;

    const customMsg = (req.body.message || '').trim();
    const message =
      customMsg ||
      (daysLeft <= 0
        ? `URGENT: Your permit for ${driver.vehicleNo} has EXPIRED. Please renew before accepting rides.`
        : `Permit Notice: Your permit for ${driver.vehicleNo} expires in ${daysLeft} day(s) on ${new Date(driver.permitExpiresAt).toLocaleDateString('en-IN')}.`);

    const notifId = `NTF-${uuidv4().slice(0, 6).toUpperCase()}`;
    const insRes = await pool.query(
      `INSERT INTO notifications (id, target_role, target_user_id, driver_id, driver_name, vehicle_no, title, message, deadline)
       VALUES ($1, NULL, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [
        notifId,
        driver.id,
        driver.id,
        driver.name,
        driver.vehicleNo,
        daysLeft <= 0 ? 'Permit Expired Notice' : 'Permit Expiry Notice',
        message,
        driver.permitExpiresAt
      ]
    );

    io.to(`user_${driver.id}`).emit('new_notification', insRes.rows[0]);
    res.status(201).json({ notification: insRes.rows[0] });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/notifications', auth, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT * FROM notifications
       WHERE target_role = 'all'
          OR target_role = $1
          OR target_user_id = $2
       ORDER BY created_at DESC
       LIMIT 30`,
      [req.user.role, req.user.id]
    );
    res.json({ notifications: result.rows });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ---------- RIDES ----------
app.get('/api/rides', auth, async (req, res) => {
  try {
    let result;
    if (req.user.role === 'passenger') {
      result = await pool.query('SELECT * FROM rides WHERE passenger_id = $1 ORDER BY created_at DESC', [req.user.id]);
    } else if (req.user.role === 'driver') {
      result = await pool.query(
        `SELECT * FROM rides WHERE driver_id = $1 OR status = 'requested' ORDER BY created_at DESC`,
        [req.user.id]
      );
    } else {
      result = await pool.query('SELECT * FROM rides ORDER BY created_at DESC');
    }
    res.json({ rides: result.rows.map(mapRide) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/rides', auth, async (req, res) => {
  if (req.user.role !== 'passenger') return res.status(403).json({ error: 'Passenger role required' });
  try {
    const { pickupName, pickupLat, pickupLng, dropName, dropLat, dropLng, distanceKm, passengers, waitingMin, luggage } = req.body;
    const fareRes = await pool.query('SELECT * FROM fare_rules WHERE id = 1');
    const rules = mapFareRules(fareRes.rows[0]);
    const dist = Number(distanceKm) || haversineKm(pickupLat, pickupLng, dropLat, dropLng) * 1.25;
    const fare = calculateFare(dist, rules, { passengers, waitingMin, luggage });
    const id = `RIDE-${uuidv4().slice(0, 6).toUpperCase()}`;

    const insRes = await pool.query(
      `INSERT INTO rides (id, passenger_id, passenger_name, pickup_name, pickup_lat, pickup_lng, drop_name, drop_lat, drop_lng, fare, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,'requested') RETURNING *`,
      [id, req.user.id, req.user.name, pickupName, Number(pickupLat), Number(pickupLng), dropName, Number(dropLat), Number(dropLng), JSON.stringify(fare)]
    );
    const ride = mapRide(insRes.rows[0]);
    io.to('driver').emit('new_ride_request', ride);
    io.to('police').emit('ride_updated', ride);
    res.status(201).json({ ride });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.patch('/api/rides/:id/accept', auth, async (req, res) => {
  if (req.user.role !== 'driver') return res.status(403).json({ error: 'Driver role required' });
  try {
    const dRes = await pool.query('SELECT * FROM users WHERE id = $1', [req.user.id]);
    const driver = dRes.rows[0];
    if (!driver || !driver.verified) return res.status(403).json({ error: 'Only verified drivers can accept rides' });

    const rRes = await pool.query('SELECT * FROM rides WHERE id = $1', [req.params.id]);
    if (rRes.rows.length === 0) return res.status(404).json({ error: 'Ride not found' });
    if (rRes.rows[0].status !== 'requested') return res.status(400).json({ error: 'Ride already accepted or closed' });

    const updRes = await pool.query(
      `UPDATE rides SET status='accepted', driver_id=$1, driver_name=$2, vehicle_no=$3, badge_no=$4, accepted_at=NOW()
       WHERE id=$5 RETURNING *`,
      [driver.id, driver.name, driver.vehicle_no, driver.badge_no, req.params.id]
    );
    const ride = mapRide(updRes.rows[0]);
    io.to(`user_${ride.passengerId}`).emit('ride_updated', ride);
    io.to('driver').emit('ride_updated', ride);
    io.to('police').emit('ride_updated', ride);
    res.json({ ride });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.patch('/api/rides/:id/status', auth, async (req, res) => {
  try {
    const updRes = await pool.query(
      'UPDATE rides SET status=$1, updated_at=NOW() WHERE id=$2 RETURNING *',
      [req.body.status, req.params.id]
    );
    if (updRes.rows.length === 0) return res.status(404).json({ error: 'Ride not found' });
    const ride = mapRide(updRes.rows[0]);
    io.emit('ride_updated', ride);
    res.json({ ride });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/rides/:id/review', auth, async (req, res) => {
  if (req.user.role !== 'passenger') {
    return res.status(403).json({ error: 'Only passengers can rate a trip' });
  }
  try {
    const rating = Math.min(5, Math.max(1, Number(req.body.rating)));
    const review = String(req.body.review || '').trim();
    if (!rating || Number.isNaN(rating)) {
      return res.status(400).json({ error: 'Please select a rating from 1 to 5 stars' });
    }

    const rRes = await pool.query(
      'SELECT * FROM rides WHERE id = $1 AND passenger_id = $2',
      [req.params.id, req.user.id]
    );
    if (rRes.rows.length === 0) return res.status(404).json({ error: 'Ride not found' });
    if (rRes.rows[0].status !== 'completed') {
      return res.status(400).json({ error: 'You can only review completed trips' });
    }

    const updRes = await pool.query(
      'UPDATE rides SET rating = $1, review = $2, updated_at = NOW() WHERE id = $3 RETURNING *',
      [rating, review, req.params.id]
    );
    const ride = mapRide(updRes.rows[0]);
    io.emit('ride_updated', ride);
    res.json({ ride });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ---------- COMPLAINTS & SOS ----------
app.get('/api/complaints', auth, async (req, res) => {
  try {
    const result = req.user.role === 'police'
      ? await pool.query('SELECT * FROM complaints ORDER BY created_at DESC')
      : await pool.query('SELECT * FROM complaints WHERE user_id = $1 ORDER BY created_at DESC', [req.user.id]);
    res.json({ complaints: result.rows.map(mapComplaint) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/complaints', auth, async (req, res) => {
  try {
    const { vehicleNo, category, description } = req.body;
    const id = `CMP-${uuidv4().slice(0, 6).toUpperCase()}`;
    const insRes = await pool.query(
      `INSERT INTO complaints (id, user_id, user_name, vehicle_no, category, description, status)
       VALUES ($1,$2,$3,$4,$5,$6,'open') RETURNING *`,
      [id, req.user.id, req.user.name, vehicleNo || 'Unknown', category || 'Overcharging', description || '']
    );
    const complaint = mapComplaint(insRes.rows[0]);
    io.to('police').emit('new_complaint', complaint);
    res.status(201).json({ complaint });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.patch('/api/complaints/:id', auth, async (req, res) => {
  if (req.user.role !== 'police') return res.status(403).json({ error: 'Police role required' });
  try {
    const updRes = await pool.query(
      'UPDATE complaints SET status=$1 WHERE id=$2 RETURNING *',
      [req.body.status || 'resolved', req.params.id]
    );
    if (updRes.rows.length === 0) return res.status(404).json({ error: 'Complaint not found' });
    const complaint = mapComplaint(updRes.rows[0]);
    io.emit('complaint_updated', complaint);
    res.json({ complaint });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/sos', auth, async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM sos_alerts ORDER BY created_at DESC');
    res.json({ alerts: result.rows.map(mapSOS) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/sos', auth, async (req, res) => {
  try {
    const { lat, lng, rideId, message } = req.body;
    const id = `SOS-${uuidv4().slice(0, 6).toUpperCase()}`;
    const insRes = await pool.query(
      `INSERT INTO sos_alerts (id, user_id, user_name, role, ride_id, lat, lng, message, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'active') RETURNING *`,
      [id, req.user.id, req.user.name, req.user.role, rideId || null, lat || 13.9325, lng || 75.5681, message || 'Emergency SOS triggered by user']
    );
    const alert = mapSOS(insRes.rows[0]);
    io.to('police').emit('sos_alert', alert);
    res.status(201).json({ alert });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.patch('/api/sos/:id/resolve', auth, async (req, res) => {
  if (req.user.role !== 'police') return res.status(403).json({ error: 'Police role required' });
  try {
    const updRes = await pool.query(`UPDATE sos_alerts SET status='resolved' WHERE id=$1 RETURNING *`, [req.params.id]);
    if (updRes.rows.length === 0) return res.status(404).json({ error: 'SOS alert not found' });
    const alert = mapSOS(updRes.rows[0]);
    io.emit('sos_resolved', alert);
    res.json({ alert });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

initDB()
  .then(() => {
    server.listen(PORT, () => {
      console.log(`Shivamogga Prepaid Auto Backend (Neon DB) running on http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('Failed to initialize Neon DB:', err.message);
    process.exit(1);
  });
