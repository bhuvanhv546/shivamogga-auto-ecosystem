import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  Power,
  QrCode,
  Navigation,
  CheckCircle2,
  Clock,
  Camera,
  Upload,
  AlertTriangle,
  Phone
} from 'lucide-react';
import { api, socket, API_URL } from '../api';

export default function DriverDashboard({ user, onUserUpdate }) {
  const [stands, setStands] = useState([]);
  const [rides, setRides] = useState([]);
  const [qrData, setQrData] = useState(null);
  const [selectedStand, setSelectedStand] = useState(user.standId || 'stand-1');

  // Verified profile editor state
  const [profileName, setProfileName] = useState(user.name || '');
  const [profilePhone, setProfilePhone] = useState(user.phone || '');
  const [avatarFile, setAvatarFile] = useState(null);
  const [savingProfile, setSavingProfile] = useState(false);

  // Document upload state (for pending/rejected drivers)
  const [docFile, setDocFile] = useState(null);
  const [uploadingDoc, setUploadingDoc] = useState(false);

  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    setProfileName(user.name || '');
    setProfilePhone(user.phone || '');
  }, [user.name, user.phone]);

  const loadData = async () => {
    try {
      const [sRes, rRes] = await Promise.all([
        api.get('/stands'),
        api.get('/rides')
      ]);
      setStands(sRes.data.stands || []);
      setRides(rRes.data.rides || []);
    } catch (err) {
      console.error('Failed to load driver data:', err.message);
    }
  };

  const loadQR = async () => {
    try {
      const code = user.registrationId || user.id;
      const { data } = await api.get(`/drivers/${encodeURIComponent(code)}/qr`);
      setQrData(data);
    } catch (err) {
      console.error('Failed to load QR:', err.message);
    }
  };

  useEffect(() => {
    loadData();
    loadQR();

    socket.emit('join_role', { role: 'driver', userId: user.id });

    socket.on('new_ride_request', () => loadData());
    socket.on('ride_updated', () => loadData());
    socket.on('driver_updated', (updated) => {
      if (updated.id === user.id) {
        if (onUserUpdate) onUserUpdate(updated);
        loadQR();
      }
    });

    return () => {
      socket.off('new_ride_request');
      socket.off('ride_updated');
      socket.off('driver_updated');
    };
  }, [user.id, user.registrationId]);

  // Broadcast live GPS to passengers & police while online
  useEffect(() => {
    if (!user?.available || !navigator.geolocation) return;

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        socket.emit('driver_location', {
          driverId: user.id,
          lat: latitude,
          lng: longitude
        });
      },
      (err) => {
        console.warn('GPS permission/signal error:', err.message);
      },
      {
        enableHighAccuracy: true,
        maximumAge: 3000,
        timeout: 10000
      }
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [user?.available, user?.id]);

  const toggleAvailability = async () => {
    setError('');
    setMsg('');
    try {
      const { data } = await api.patch('/drivers/availability', {
        available: !user.available,
        standId: selectedStand
      });
      if (onUserUpdate) onUserUpdate(data.user);
      setMsg(data.user.available ? 'You are now ONLINE and sharing live GPS.' : 'You are now OFFLINE.');
    } catch (err) {
      setError(err.response?.data?.error || 'Could not change availability.');
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!user.verified) return;
    setSavingProfile(true);
    setMsg('');
    setError('');
    try {
      const formData = new FormData();
      formData.append('name', profileName);
      formData.append('phone', profilePhone);
      if (avatarFile) formData.append('avatar', avatarFile);

      const { data } = await api.patch('/drivers/profile', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      if (onUserUpdate) onUserUpdate(data.user);
      setAvatarFile(null);
      setMsg('Profile updated! Your new photo, name, and phone number are now live.');
      loadQR();
    } catch (err) {
      setError(err.response?.data?.error || 'Could not update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleUploadDocs = async (e) => {
    e.preventDefault();
    if (!docFile) return;
    setUploadingDoc(true);
    setMsg('');
    setError('');
    try {
      const formData = new FormData();
      formData.append('combinedDoc', docFile);
      formData.append('uploadMode', 'combined');
      const { data } = await api.post('/drivers/documents', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      if (onUserUpdate) onUserUpdate(data.user);
      setDocFile(null);
      setMsg('Documents uploaded and scanned via OCR for Traffic Police verification.');
    } catch (err) {
      setError(err.response?.data?.error || 'Document upload failed.');
    } finally {
      setUploadingDoc(false);
    }
  };

  const acceptRide = async (rideId) => {
    setError('');
    setMsg('');
    try {
      await api.patch(`/rides/${rideId}/accept`);
      setMsg(`Ride ${rideId} accepted! Head to the pickup location.`);
      loadData();
    } catch (err) {
      setError(err.response?.data?.error || 'Could not accept ride.');
    }
  };

  const updateRideStatus = async (rideId, status) => {
    setError('');
    setMsg('');
    try {
      await api.patch(`/rides/${rideId}/status`, { status });
      setMsg(`Ride ${rideId} marked as ${status}.`);
      loadData();
    } catch (err) {
      setError(err.response?.data?.error || 'Could not update ride status.');
    }
  };

  const triggerSOS = async () => {
    try {
      await api.post('/sos', {
        lat: user.lat || 13.9325,
        lng: user.lng || 75.5681,
        message: `Emergency SOS triggered by driver ${user.name} (${user.vehicleNo})`
      });
      setMsg('SOS alert sent immediately to Shivamogga Traffic Police!');
    } catch {
      setError('Could not send SOS alert.');
    }
  };

  const avatarSrc = user.avatarUrl
    ? user.avatarUrl.startsWith('http')
      ? user.avatarUrl
      : `${API_URL}${user.avatarUrl}`
    : null;

  const requestedRides = rides.filter((r) => r.status === 'requested');
  const myRides = rides.filter((r) => r.driverId === user.id);

  return (
    <div className="w-full px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-6">
      {msg && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm sm:text-base font-medium flex justify-between items-center">
          <span>{msg}</span>
          <button onClick={() => setMsg('')} className="font-bold text-xl px-2">×</button>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm sm:text-base font-medium flex justify-between items-center">
          <span>{error}</span>
          <button onClick={() => setError('')} className="font-bold text-xl px-2">×</button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Profile + Verified Editor + Offline QR */}
        <div className="bg-white rounded-2xl border p-6 shadow-sm flex flex-col items-center text-center space-y-4">
          {/* Driver Profile Photo */}
          <div className="relative">
            {avatarSrc ? (
              <img
                src={avatarSrc}
                alt={user.name}
                className="w-24 h-24 rounded-full object-cover border-4 border-emerald-200 shadow"
              />
            ) : (
              <div className="w-24 h-24 rounded-full bg-slate-200 border-4 border-slate-100 flex items-center justify-center text-2xl font-extrabold text-slate-600">
                {(user.name || 'D')[0].toUpperCase()}
              </div>
            )}
          </div>

          <div>
            <h2 className="font-bold text-xl text-slate-900 flex items-center justify-center gap-1.5">
              {user.name}
              {user.verified && <ShieldCheck size={18} className="text-emerald-600" />}
            </h2>
            <p className="text-sm text-slate-600 font-mono">
              {user.vehicleNo} • Badge: {user.badgeNo || 'Pending'}
            </p>
            <p className="text-xs font-mono font-bold text-sky-700 mt-0.5">
              {user.registrationId || user.id}
            </p>
            {user.phone && (
              <p className="text-xs text-slate-500 flex items-center justify-center gap-1 mt-1">
                <Phone size={12} /> {user.phone}
              </p>
            )}
          </div>

          <span
            className={`px-3 py-1 rounded-full text-xs font-extrabold uppercase ${
              user.verified && user.status === 'approved'
                ? 'bg-emerald-100 text-emerald-800'
                : user.status === 'pending'
                ? 'bg-amber-100 text-amber-800'
                : 'bg-red-100 text-red-800'
            }`}
          >
            {user.verified ? 'Verified KA-14 Driver' : `Status: ${user.status}`}
          </span>

          {/* Editable Profile (Unlocked only after Police Verification) */}
          {user.verified && user.status === 'approved' ? (
            <form onSubmit={handleSaveProfile} className="w-full space-y-2.5 text-left border-t pt-4">
              <p className="text-xs font-bold uppercase text-emerald-700 tracking-wide">
                Edit Verified Profile
              </p>
              <input
                type="text"
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                placeholder="Full Name"
                required
                className="w-full px-3 py-2 border rounded-xl text-sm bg-white"
              />
              <input
                type="tel"
                value={profilePhone}
                onChange={(e) => setProfilePhone(e.target.value)}
                placeholder="Phone Number"
                className="w-full px-3 py-2 border rounded-xl text-sm bg-white"
              />
              <label className="w-full flex items-center justify-center gap-1.5 px-3 py-2 border border-dashed border-slate-300 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer">
                <Camera size={14} />
                {avatarFile ? avatarFile.name : 'Upload Profile Photo (PNG/JPG)'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/jpg"
                  className="hidden"
                  onChange={(e) => setAvatarFile(e.target.files?.[0] || null)}
                />
              </label>
              <button
                type="submit"
                disabled={savingProfile}
                className="w-full py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-bold disabled:opacity-50"
              >
                {savingProfile ? 'Saving...' : 'Save Profile'}
              </button>
            </form>
          ) : (
            <div className="w-full space-y-3 border-t pt-4">
              <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                Profile photo, name & phone editing unlocks after Traffic Police verification.
              </p>
              <form onSubmit={handleUploadDocs} className="space-y-2 text-left">
                <label className="w-full flex items-center justify-center gap-1.5 px-3 py-2.5 border border-dashed border-sky-300 rounded-xl text-xs font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 cursor-pointer">
                  <Upload size={14} />
                  {docFile ? docFile.name : 'Upload Combined PDF / Image for OCR'}
                  <input
                    type="file"
                    accept=".pdf,image/png,image/jpeg,image/jpg"
                    className="hidden"
                    onChange={(e) => setDocFile(e.target.files?.[0] || null)}
                  />
                </label>
                <button
                  type="submit"
                  disabled={!docFile || uploadingDoc}
                  className="w-full py-2 rounded-xl bg-slate-900 text-white text-xs font-bold disabled:opacity-50"
                >
                  {uploadingDoc ? 'Scanning & Uploading...' : 'Submit Documents'}
                </button>
              </form>
            </div>
          )}

          {/* Offline QR Code */}
          <div className="w-full border-t pt-4 space-y-2">
            <h3 className="font-bold text-sm flex items-center justify-center gap-1.5 text-slate-800">
              <QrCode size={16} /> Offline Verification QR
            </h3>
            {qrData?.qrDataUrl ? (
              <div className="flex flex-col items-center">
                <img
                  src={qrData.qrDataUrl}
                  alt="Driver QR"
                  className="w-44 h-44 rounded-xl border p-1 bg-white shadow-sm"
                />
                <p className="text-xs font-mono font-bold text-slate-700 mt-1">
                  {qrData.registrationId}
                </p>
                <p className="text-[11px] text-slate-500">
                  Scannable offline with any phone camera
                </p>
              </div>
            ) : (
              <p className="text-xs text-slate-400">Loading QR code...</p>
            )}
          </div>
        </div>

        {/* Right Columns: Availability + Incoming Ride Requests + My Trips */}
        <div className="lg:col-span-2 space-y-6">
          {/* Online / Offline Toggle Card */}
          <div className="bg-white rounded-2xl border p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1 flex-1">
              <h3 className="font-bold text-lg flex items-center gap-2">
                <Navigation size={18} className="text-sky-600" /> Stand & Live GPS Status
              </h3>
              <select
                value={selectedStand}
                onChange={(e) => setSelectedStand(e.target.value)}
                disabled={user.available}
                className="w-full sm:w-80 mt-1 px-3 py-2 border rounded-xl text-sm bg-white disabled:bg-slate-100"
              >
                {stands.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </div>
            <div className="flex gap-2 shrink-0">
              <button
                onClick={toggleAvailability}
                disabled={!user.verified}
                className={`px-5 py-2.5 rounded-xl font-bold text-sm text-white flex items-center gap-2 shadow disabled:opacity-50 ${
                  user.available
                    ? 'bg-slate-800 hover:bg-slate-900'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                <Power size={16} />
                {user.available ? 'Go Offline' : 'Go Online (Live GPS)'}
              </button>
              <button
                onClick={triggerSOS}
                className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-sm flex items-center gap-1.5 shadow"
              >
                <AlertTriangle size={16} /> SOS
              </button>
            </div>
          </div>

          {/* Incoming Ride Requests */}
          <div className="bg-white rounded-2xl border p-6 shadow-sm space-y-3">
            <h3 className="font-bold text-lg flex items-center gap-2">
              <Clock size={18} className="text-amber-500" /> Incoming Ride Requests ({requestedRides.length})
            </h3>
            {requestedRides.length === 0 ? (
              <p className="text-sm text-slate-500">No open ride requests right now.</p>
            ) : (
              <div className="space-y-3">
                {requestedRides.map((r) => (
                  <div
                    key={r.id}
                    className="p-4 rounded-xl border bg-amber-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm"
                  >
                    <div>
                      <p className="font-bold text-slate-900">
                        {r.id} • {r.passengerName}
                      </p>
                      <p className="text-slate-600">
                        {r.pickupName} → {r.dropName}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Distance: <b>{r.fare?.distanceKm} km</b> • Fare: <b>₹{r.fare?.totalFare}</b>
                      </p>
                    </div>
                    <button
                      onClick={() => acceptRide(r.id)}
                      disabled={!user.verified}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shrink-0 disabled:opacity-50"
                    >
                      Accept Ride
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* My Accepted / Completed Trips */}
          <div className="bg-white rounded-2xl border p-6 shadow-sm space-y-3">
            <h3 className="font-bold text-lg flex items-center gap-2">
              <CheckCircle2 size={18} className="text-emerald-600" /> My Trips ({myRides.length})
            </h3>
            {myRides.length === 0 ? (
              <p className="text-sm text-slate-500">You have not accepted any rides yet.</p>
            ) : (
              <div className="space-y-3">
                {myRides.map((r) => (
                  <div key={r.id} className="p-4 rounded-xl border bg-slate-50 space-y-2 text-sm">
                    <div className="flex justify-between items-center">
                      <b>{r.id} • {r.passengerName}</b>
                      <span className="uppercase text-xs font-bold px-2.5 py-0.5 rounded bg-sky-100 text-sky-800">
                        {r.status}
                      </span>
                    </div>
                    <p className="text-slate-600">
                      {r.pickupName} → {r.dropName}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <span className="text-xs text-slate-600">
                        Fare: <b>₹{r.fare?.totalFare}</b>
                        {r.rating ? ` • Rated: ${r.rating}/5 ★` : ''}
                      </span>
                      <div className="flex gap-2">
                        {r.status === 'accepted' && (
                          <button
                            onClick={() => updateRideStatus(r.id, 'ongoing')}
                            className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold"
                          >
                            Start Trip
                          </button>
                        )}
                        {r.status === 'ongoing' && (
                          <button
                            onClick={() => updateRideStatus(r.id, 'completed')}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                          >
                            Complete Trip
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
