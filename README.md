# Shivamogga Prepaid Auto & Passenger Management System (PS-06)

A complete, working full-stack application for **Passenger**, **Auto Driver**, and **Traffic Police** roles in Shivamogga (KA-14), featuring:
- **Police-Regulated Fare Engine** (₹36 base for 2.0 km, ₹18/km thereafter, 1.5x night rate 22:00–05:00, per-person splitting, waiting & luggage extras, audit logs)
- **Live OSRM Road Routing + Haversine Fallback** on Leaflet maps centered on Shivamogga stands (KSRTC Bus Stand, Railway Station, McGann Hospital, Kuvempu University, Sahyadri Science College)
- **Driver Document Upload** (individual files or single combined PDF) with Multer
- **Traffic Police Approval, Badge Issuance & Revocation**
- **Real-time Ride Dispatch, GPS Updates & SOS Alerts** via Socket.IO
- **Public QR Verification** for passengers to verify KA-14 driver badges
- **Auth with Logout & Registered User Name in Header**
- **Zero-dependency local fallback / SQLite-ready OR Neon PostgreSQL** (uses built-in JSON-persisted file DB out of the box if `DATABASE_URL` is not set, so `npm start` works immediately with zero setup!)

## Quick Start (Local)

### 1. Backend
```bash
cd backend
npm install
npm start
```
Backend runs on `http://localhost:5000`.

### 2. Frontend
```bash
cd frontend
npm install
npm run dev
```
Frontend runs on `http://localhost:5173`.

## Seeded Demo Accounts
| Role | Email | Password |
| :--- | :--- | :--- |
| **Traffic Police** | `police@shivamogga.gov.in` | `police123` |
| **Auto Driver (Verified)** | `ramesh@auto.in` | `driver123` |
| **Auto Driver (Pending)** | `suresh@auto.in` | `driver123` |
| **Passenger** | `ananya@user.in` | `pass123` |

You can also register new Passenger or Driver accounts from the Login screen.
"# shivamogga-auto-ecosystem" 
