import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Navigation,
  Users,
  ShieldCheck,
  ArrowUpDown,
  Search,
  Star,
  Phone,
  X,
  Bell
} from 'lucide-react';
import { api, socket } from '../api';
import MapView from './MapView';

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export default function PassengerDashboard({ user }) {
  const [stands, setStands] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [rides, setRides] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [fareRules, setFareRules] = useState({
    baseFare: 40,
    baseKm: 1.5,
    perKmRate: 20,
    nightMultiplier: 1.5,
    nightStartHour: 22,
    nightEndHour: 5,
    waitingPer15Min: 10,
    luggageExtra: 15
  });

  const [pickup, setPickup] = useState(null);
  const [drop, setDrop] = useState(null);
  const [pickupQuery, setPickupQuery] = useState('');
  const [dropQuery, setDropQuery] = useState('');
  const [showPickupList, setShowPickupList] = useState(false);
  const [showDropList, setShowDropList] = useState(false);

  const [pickupRemote, setPickupRemote] = useState([]);
  const [dropRemote, setDropRemote] = useState([]);
  const [pickupSearching, setPickupSearching] = useState(false);
  const [dropSearching, setDropSearching] = useState(false);

  // Separate Registration ID Search state
  const [regQuery, setRegQuery] = useState('');
  const [regLoading, setRegLoading] = useState(false);
  const [regResult, setRegResult] = useState(null);
  const [regError, setRegError] = useState('');

  const [passengers, setPassengers] = useState(1);
  const [luggage, setLuggage] = useState(0);
  const [estimate, setEstimate] = useState(null);
  const [routeCoords, setRouteCoords] = useState([]);
  const [reviewDrafts, setReviewDrafts] = useState({});
  const [complaint, setComplaint] = useState({ vehicleNo: '', category: 'Overcharging', description: '' });
  const [msg, setMsg] = useState('');

  const handleRegSearch = async (e) => {
    e.preventDefault();
    const key = regQuery.trim().toUpperCase();
    if (!key) return;
    setRegLoading(true);
    setRegError('');
    setRegResult(null);
    try {
      const { data } = await api.get(`/verify/${encodeURIComponent(key)}`);
      setRegResult(data);
    } catch (err) {
      setRegError(err.response?.data?.error || 'No driver found with that Registration ID or Vehicle No.');
    } finally {
      setRegLoading(false);
    }
  };

  const loadNotifications = async () => {
    try {
      const { data } = await api.get('/notifications');
      setNotifications(data.notifications || []);
    } catch {
      // ignore
    }
  };

  const filteredPickupStands = stands.filter((s) =>
    `${s.name} ${s.code || ''} ${s.category || ''}`
      .toLowerCase()
      .includes(pickupQuery.trim().toLowerCase())
  );

  const filteredDropStands = stands.filter((s) =>
    `${s.name} ${s.code || ''} ${s.category || ''}`
      .toLowerCase()
      .includes(dropQuery.trim().toLowerCase())
  );

  const searchPlaces = async (query, setResults, setSearching) => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=6&countrycodes=in&viewbox=75.45,14.05,75.70,13.80&bounded=0&q=${encodeURIComponent(
        q + ' Shivamogga'
      )}`;
      const res = await fetch(url, { headers: { Accept: 'application/json' } });
      const data = await res.json();
      const mapped = (Array.isArray(data) ? data : []).map((item) => ({
        id: `osm-${item.place_id}`,
        name: item.display_name.split(',').slice(0, 3).join(', '),
        code: 'MAP',
        category: item.type || 'Place',
        lat: Number(item.lat),
        lng: Number(item.lon),
        isRemote: true
      }));
      setResults(mapped);
    } catch {
      setResults([]);
    } finally {
      setSearching(false);
    }
  };

  useEffect(() => {
    if (!showPickupList) return;
    const t = setTimeout(() => {
      searchPlaces(pickupQuery, setPickupRemote, setPickupSearching);
    }, 300);
    return () => clearTimeout(t);
  }, [pickupQuery, showPickupList]);

  useEffect(() => {
    if (!showDropList) return;
    const t = setTimeout(() => {
      searchPlaces(dropQuery, setDropRemote, setDropSearching);
    }, 300);
    return () => clearTimeout(t);
  }, [dropQuery, showDropList]);

  const pickupOptions = [...filteredPickupStands, ...pickupRemote];
  const dropOptions = [...filteredDropStands, ...dropRemote];

  const loadData = async () => {
    const [sRes, dRes, rRes, fRes] = await Promise.all([
      api.get('/stands'),
      api.get('/drivers?approvedOnly=true'),
      api.get('/rides'),
      api.get('/fares')
    ]);
    const list = sRes.data.stands || [];
    setStands(list);
    setDrivers(dRes.data.drivers || []);
    setRides(rRes.data.rides || []);
    if (fRes.data.fareRules) setFareRules(fRes.data.fareRules);

    if (list.length >= 2) {
      setPickup((prev) => {
        if (prev) return prev;
        setPickupQuery(list[0].name);
        return list[0];
      });
      setDrop((prev) => {
        if (prev) return prev;
        setDropQuery(list[1].name);
        return list[1];
      });
    }
  };

  useEffect(() => {
    loadData();
    loadNotifications();

    socket.on('ride_updated', () => loadData());
    socket.on('driver_updated', () => loadData());
    socket.on('fare_rules_updated', (rules) => setFareRules(rules));
    socket.on('new_notification', () => loadNotifications());
    socket.on('driver_location_update', ({ driverId, lat, lng }) => {
      setDrivers((prev) =>
        prev.map((d) => (d.id === driverId ? { ...d, lat, lng } : d))
      );
    });

    return () => {
      socket.off('ride_updated');
      socket.off('driver_updated');
      socket.off('fare_rules_updated');
      socket.off('new_notification');
      socket.off('driver_location_update');
    };
  }, []);

  const computeLocalEstimate = (distKm) => {
    const d = Math.max(0, Number(distKm) || 0);
    const pax = Math.max(1, Number(passengers) || 1);
    const hour = new Date().getHours();
    const isNight = hour >= fareRules.nightStartHour || hour < fareRules.nightEndHour;

    const baseKm = Number(fareRules.baseKm || 1.5);
    const baseFare = Number(fareRules.baseFare || 40);
    const perKmRate = Number(fareRules.perKmRate || 20);
    const extraKm = Math.max(0, d - baseKm);

    const rawDistanceFare = Math.round(baseFare + extraKm * perKmRate);
    const luggageCharge = luggage * Number(fareRules.luggageExtra || 0);
    let baseAmount = rawDistanceFare + luggageCharge;
    if (isNight) {
      baseAmount = Math.round(baseAmount * Number(fareRules.nightMultiplier || 1.5));
    }

    let totalFare = baseAmount;
    let perPersonFare = baseAmount;
    let splitRule = 'standard';

    if (baseAmount < 60) {
      totalFare = baseAmount * pax;
      perPersonFare = baseAmount;
      splitRule = 'multiplied';
    } else if (baseAmount > 80) {
      totalFare = baseAmount;
      perPersonFare = Math.ceil(baseAmount / pax);
      splitRule = 'divided';
    } else {
      totalFare = baseAmount;
      perPersonFare = pax > 1 ? Math.ceil(baseAmount / pax) : baseAmount;
    }

    return {
      distanceKm: Number(d.toFixed(2)),
      baseFare,
      baseKm,
      perKmRate,
      extraKm: Number(extraKm.toFixed(2)),
      rawDistanceFare,
      luggageCharge,
      isNight,
      nightMultiplier: isNight ? fareRules.nightMultiplier : 1,
      baseAmount,
      totalFare,
      passengers: pax,
      perPersonFare,
      splitRule
    };
  };

  useEffect(() => {
    if (!pickup || !drop) return;
    let cancelled = false;

    const straightKm = haversineKm(pickup.lat, pickup.lng, drop.lat, drop.lng);
    const estKm = Number((straightKm * 1.25).toFixed(2));
    setEstimate(computeLocalEstimate(estKm));

    (async () => {
      let roadKm = estKm;
      try {
        const res = await fetch(
          `https://router.project-osrm.org/route/v1/driving/${pickup.lng},${pickup.lat};${drop.lng},${drop.lat}?overview=full&geometries=geojson`
        );
        const data = await res.json();
        if (!cancelled && data.routes?.[0]) {
          roadKm = Number((data.routes[0].distance / 1000).toFixed(2));
          setRouteCoords(data.routes[0].geometry.coordinates.map(([lng, lat]) => [lat, lng]));
        }
      } catch {
        if (!cancelled) setRouteCoords([]);
      }

      if (!cancelled) {
        setEstimate(computeLocalEstimate(roadKm));
        try {
          const { data } = await api.post('/fares/estimate', {
            pickupLat: pickup.lat,
            pickupLng: pickup.lng,
            dropLat: drop.lat,
            dropLng: drop.lng,
            distanceKm: roadKm,
            passengers,
            luggage
          });
          if (!cancelled && data?.estimate) setEstimate(data.estimate);
        } catch {
          // local estimate already displayed
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pickup?.lat, pickup?.lng, drop?.lat, drop?.lng, passengers, luggage, fareRules]);

  const swapPoints = () => {
    if (!pickup || !drop) return;
    setPickup(drop);
    setDrop(pickup);
    setPickupQuery(drop.name);
    setDropQuery(pickup.name);
  };

  const bookRide = async () => {
    if (!pickup || !drop || !estimate) return;
    await api.post('/rides', {
      pickupName: pickup.name,
      pickupLat: pickup.lat,
      pickupLng: pickup.lng,
      dropName: drop.name,
      dropLat: drop.lat,
      dropLng: drop.lng,
      distanceKm: estimate.distanceKm,
      passengers,
      luggage
    });
    setMsg('Ride booked! Waiting for a verified KA-14 driver to accept.');
    loadData();
  };

  const submitReview = async (rideId) => {
    const draft = reviewDrafts[rideId];
    if (!draft?.rating) return;
    try {
      await api.post(`/rides/${rideId}/review`, {
        rating: draft.rating,
        review: draft.review || ''
      });
      setMsg('Thank you! Your trip rating has been submitted.');
      setReviewDrafts((prev) => {
        const next = { ...prev };
        delete next[rideId];
        return next;
      });
      loadData();
    } catch (err) {
      setMsg(err.response?.data?.error || 'Could not submit review');
    }
  };

  const triggerSOS = async () => {
    await api.post('/sos', {
      lat: pickup?.lat || 13.9325,
      lng: pickup?.lng || 75.5681,
      message: `Emergency SOS triggered by passenger ${user.name}`
    });
    setMsg('SOS alert sent immediately to Shivamogga Traffic Police!');
  };

  const submitComplaint = async (e) => {
    e.preventDefault();
    await api.post('/complaints', complaint);
    setComplaint({ vehicleNo: '', category: 'Overcharging', description: '' });
    setMsg('Complaint submitted to Traffic Police.');
  };

  return (
    <div className="w-full px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-6">
      {msg && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-base font-medium flex justify-between items-center">
          <span>{msg}</span>
          <button onClick={() => setMsg('')} className="font-bold text-xl leading-none px-2">×</button>
        </div>
      )}

      {/* SEPARATE REGISTRATION ID SEARCH BAR */}
      <div className="bg-white rounded-2xl border p-5 shadow-sm space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-bold text-lg flex items-center gap-2 text-slate-900">
              <Search size={18} className="text-sky-600" /> Search Driver by Registration ID
            </h2>
            <p className="text-xs sm:text-sm text-slate-500">
              Enter a driver's <b>KA14-REG-XXXXXX</b> ID (printed under their QR) or Vehicle No to view phone, badge & verification details.
            </p>
          </div>
          <form onSubmit={handleRegSearch} className="flex gap-2 w-full sm:w-auto">
            <input
              type="text"
              placeholder="KA14-REG-XXXXXX"
              value={regQuery}
              onChange={(e) => setRegQuery(e.target.value)}
              className="flex-1 sm:w-60 px-3.5 py-2 border rounded-xl text-sm font-mono uppercase bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
            <button
              type="submit"
              disabled={regLoading}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold shrink-0 disabled:opacity-50"
            >
              {regLoading ? 'Searching...' : 'Search'}
            </button>
          </form>
        </div>

        {regError && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex justify-between items-center">
            <span>{regError}</span>
            <button onClick={() => setRegError('')}><X size={16} /></button>
          </div>
        )}

        {regResult?.driver && (
          <div className="p-4 rounded-xl bg-slate-50 border flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-sm">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <b className="text-base text-slate-900">{regResult.driver.name}</b>
                <span
                  className={`uppercase text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                    regResult.valid
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {regResult.valid ? 'Verified KA-14' : regResult.driver.status}
                </span>
              </div>
              <p className="font-mono text-xs text-slate-600">
                Reg ID: <b>{regResult.driver.registrationId || regResult.driver.id}</b> • Vehicle: <b>{regResult.driver.vehicleNo}</b> • Badge: <b>{regResult.driver.badgeNo || 'Pending'}</b>
              </p>
              <p className="flex items-center gap-1.5 text-slate-700">
                <Phone size={14} className="text-sky-600" />
                {regResult.driver.phone ? (
                  <a href={`tel:${regResult.driver.phone}`} className="font-bold text-sky-700 underline">
                    {regResult.driver.phone}
                  </a>
                ) : (
                  'Phone not provided'
                )}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <a
                href={`/?verify=${encodeURIComponent(regResult.driver.registrationId || regResult.driver.id)}`}
                className="px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold"
              >
                Full Profile
              </a>
              <button
                type="button"
                onClick={() => setRegResult(null)}
                className="p-2 rounded-lg border bg-white text-slate-500 hover:text-slate-800"
              >
                <X size={16} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* SEPARATE NOTIFICATION BOX FOR PASSENGERS */}
      <div className="bg-white rounded-2xl border p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-bold text-lg flex items-center gap-2 text-slate-900">
            <Bell size={18} className="text-amber-500" /> Notifications & Permit Deadlines ({notifications.length})
          </h2>
        </div>
        {notifications.length === 0 ? (
          <p className="text-sm text-slate-500">No permit notices or alerts right now.</p>
        ) : (
          <div className="space-y-2 max-h-56 overflow-y-auto">
            {notifications.map((n) => (
              <div
                key={n.id}
                className={`p-3 rounded-xl border text-sm ${
                  n.title?.toLowerCase().includes('expired')
                    ? 'bg-red-50 border-red-200 text-red-900'
                    : n.title?.toLowerCase().includes('renewed')
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}
              >
                <div className="flex justify-between items-center gap-2">
                  <b>{n.title}</b>
                  {n.deadline && (
                    <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-white/80 border">
                      Deadline: {new Date(n.deadline).toLocaleDateString('en-IN')}
                    </span>
                  )}
                </div>
                <p className="text-xs mt-1">{n.message}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white rounded-2xl border p-6 shadow-sm space-y-4">
          <h2 className="font-bold text-xl flex items-center gap-2">
            <Navigation size={22} className="text-sky-600" /> Book Prepaid Auto
          </h2>

          {/* Pickup Search Bar */}
          <div className="relative">
            <label className="text-sm font-semibold text-emerald-700">
              Pickup Location (Green Pin P)
            </label>
            <div className="relative mt-1">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search pickup stand or place..."
                value={pickupQuery}
                onFocus={() => setShowPickupList(true)}
                onBlur={() => setTimeout(() => setShowPickupList(false), 150)}
                onChange={(e) => {
                  setPickupQuery(e.target.value);
                  setShowPickupList(true);
                }}
                className="w-full pl-9 pr-3 py-2.5 border-2 border-emerald-300 rounded-xl text-base bg-white focus:outline-none focus:ring-2 focus:ring-emerald-400"
              />
            </div>
            {showPickupList && (
              <ul className="absolute z-20 left-0 right-0 mt-1 max-h-60 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-lg text-sm">
                {pickupSearching && (
                  <li className="px-4 py-2 text-slate-500 text-xs">Searching places in Shivamogga...</li>
                )}
                {!pickupSearching && pickupOptions.length === 0 && (
                  <li className="px-4 py-2.5 text-slate-400">No matching stands or places</li>
                )}
                {pickupOptions.map((s) => (
                  <li
                    key={s.id}
                    onMouseDown={() => {
                      setPickup(s);
                      setPickupQuery(s.name);
                      setShowPickupList(false);
                    }}
                    className="px-4 py-2.5 hover:bg-emerald-50 cursor-pointer flex justify-between items-center gap-2 border-b last:border-b-0 border-slate-100"
                  >
                    <span className="font-medium text-slate-800 truncate">{s.name}</span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded shrink-0 ${
                        s.isRemote
                          ? 'bg-sky-100 text-sky-700'
                          : 'bg-emerald-100 text-emerald-700'
                      }`}
                    >
                      {s.isRemote ? 'PLACE' : s.code || 'STAND'}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex justify-center -my-1">
            <button
              type="button"
              onClick={swapPoints}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold border"
            >
              <ArrowUpDown size={14} /> Swap
            </button>
          </div>

          {/* Drop Search Bar */}
          <div className="relative">
            <label className="text-sm font-semibold text-red-700">
              Drop Location (Red Pin D)
            </label>
            <div className="relative mt-1">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search drop stand or place..."
                value={dropQuery}
                onFocus={() => setShowDropList(true)}
                onBlur={() => setTimeout(() => setShowDropList(false), 150)}
                onChange={(e) => {
                  setDropQuery(e.target.value);
                  setShowDropList(true);
                }}
                className="w-full pl-9 pr-3 py-2.5 border-2 border-red-300 rounded-xl text-base bg-white focus:outline-none focus:ring-2 focus:ring-red-400"
              />
            </div>
            {showDropList && (
              <ul className="absolute z-20 left-0 right-0 mt-1 max-h-60 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-lg text-sm">
                {dropSearching && (
                  <li className="px-4 py-2 text-slate-500 text-xs">Searching places in Shivamogga...</li>
                )}
                {!dropSearching && dropOptions.length === 0 && (
                  <li className="px-4 py-2.5 text-slate-400">No matching stands or places</li>
                )}
                {dropOptions.map((s) => (
                  <li
                    key={s.id}
                    onMouseDown={() => {
                      setDrop(s);
                      setDropQuery(s.name);
                      setShowDropList(false);
                    }}
                    className="px-4 py-2.5 hover:bg-red-50 cursor-pointer flex justify-between items-center gap-2 border-b last:border-b-0 border-slate-100"
                  >
                    <span className="font-medium text-slate-800 truncate">{s.name}</span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded shrink-0 ${
                        s.isRemote
                          ? 'bg-sky-100 text-sky-700'
                          : 'bg-red-100 text-red-700'
                      }`}
                    >
                      {s.isRemote ? 'PLACE' : s.code || 'STAND'}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-sm font-semibold text-slate-700 flex items-center gap-1.5">
                <Users size={15} /> Passengers
              </label>
              <select
                value={passengers}
                onChange={(e) => setPassengers(Number(e.target.value))}
                className="w-full mt-1 px-3 py-2.5 border rounded-xl text-base bg-white"
              >
                {[1, 2, 3].map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-sm font-semibold text-slate-700">Extra Luggage</label>
              <input
                type="number"
                min="0"
                max="5"
                value={luggage}
                onChange={(e) => setLuggage(Number(e.target.value))}
                className="w-full mt-1 px-3 py-2.5 border rounded-xl text-base"
              />
            </div>
          </div>

          {estimate && (
            <div className="p-4 rounded-xl bg-slate-50 border space-y-2 text-base">
              <div className="flex justify-between">
                <span className="text-slate-600">Road Distance:</span>
                <b>{estimate.distanceKm} km</b>
              </div>
              <div className="flex justify-between text-sm text-slate-500">
                <span>
                  Base ₹{estimate.baseFare} ({estimate.baseKm} km) + ₹{estimate.perKmRate}/km:
                </span>
                <span>₹{estimate.rawDistanceFare}</span>
              </div>
              {estimate.luggageCharge > 0 && (
                <div className="flex justify-between text-sm text-slate-500">
                  <span>Luggage Charge:</span>
                  <span>₹{estimate.luggageCharge}</span>
                </div>
              )}
              {estimate.isNight && (
                <p className="text-sm text-amber-700 font-semibold">
                  Night multiplier ({estimate.nightMultiplier}×) applied
                </p>
              )}

              <div className="flex justify-between items-center pt-2 border-t">
                <span className="font-semibold text-slate-800">Total Amount:</span>
                <b className="text-xl text-emerald-700">₹{estimate.totalFare}</b>
              </div>

              {estimate.passengers > 1 && (
                <div className="flex justify-between items-center pt-1.5 text-sm bg-sky-50 border border-sky-200 rounded-lg px-3 py-2 text-sky-900">
                  <span>
                    Splitted ({estimate.passengers} passengers
                    {estimate.splitRule === 'multiplied'
                      ? ` • ₹${estimate.baseAmount} × ${estimate.passengers}`
                      : estimate.splitRule === 'divided'
                      ? ` • ₹${estimate.baseAmount} ÷ ${estimate.passengers}`
                      : ''}
                    ):
                  </span>
                  <b className="text-base">₹{estimate.perPersonFare} / person</b>
                </div>
              )}
            </div>
          )}

          <button
            onClick={bookRide}
            className="w-full py-3 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-base shadow"
          >
            Confirm 1-Tap Booking
          </button>

          <button
            onClick={triggerSOS}
            className="w-full py-3 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-base flex items-center justify-center gap-2 shadow"
          >
            <AlertTriangle size={18} /> Emergency SOS
          </button>
        </div>

        <div className="lg:col-span-2 bg-white rounded-2xl border p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-bold text-xl">Live Shivamogga Stands & Verified Autos</h2>
            <span className="text-sm bg-emerald-100 text-emerald-800 px-3 py-1 rounded-full font-semibold flex items-center gap-1.5">
              <CheckCircle2 size={15} /> {drivers.length} Verified Online
            </span>
          </div>
          <MapView
            stands={stands}
            drivers={drivers}
            pickup={pickup}
            drop={drop}
            routeCoords={routeCoords}
            onPickupChange={(pt) => {
              setPickup(pt);
              setPickupQuery(pt.name);
            }}
            onDropChange={(pt) => {
              setDrop(pt);
              setDropQuery(pt.name);
            }}
          />

          <div className="mt-5">
            <h3 className="font-bold text-base mb-2">Verified KA-14 Drivers</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {drivers.map((d) => (
                <div key={d.id} className="p-3.5 rounded-xl border bg-slate-50 flex items-center justify-between text-base">
                  <div>
                    <p className="font-bold flex items-center gap-1.5">
                      {d.name} <ShieldCheck size={16} className="text-emerald-600" />
                    </p>
                    <p className="text-sm text-slate-600">{d.vehicleNo} • Badge: {d.badgeNo}</p>
                    <p className="text-xs font-mono text-sky-700 font-semibold">{d.registrationId || d.id}</p>
                  </div>
                  <a
                    href={`/?verify=${encodeURIComponent(d.registrationId || d.id)}`}
                    className="text-sm px-3 py-1.5 rounded-lg bg-slate-900 text-white font-semibold"
                  >
                    Verify
                  </a>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border p-6 shadow-sm">
          <h3 className="font-bold text-lg mb-3">My Rides</h3>
          {rides.length === 0 ? (
            <p className="text-base text-slate-500">No rides booked yet.</p>
          ) : (
            <div className="space-y-3">
              {rides.map((r) => (
                <div key={r.id} className="p-4 rounded-xl border bg-slate-50 text-base">
                  <div className="flex justify-between">
                    <b>{r.id}</b>
                    <span className="uppercase text-xs font-bold px-2.5 py-0.5 rounded bg-sky-100 text-sky-800">{r.status}</span>
                  </div>
                  <p className="text-sm text-slate-600 mt-1">{r.pickupName} → {r.dropName}</p>
                  <p className="text-sm mt-1">
                    Fare: <b>₹{r.fare.totalFare}</b>
                    {r.fare.passengers > 1 ? ` (₹${r.fare.perPersonFare}/person)` : ''}
                    {r.driverName ? ` • Driver: ${r.driverName} (${r.vehicleNo})` : ''}
                  </p>

                  {r.status === 'completed' && (
                    <div className="mt-3 pt-3 border-t border-slate-200">
                      {r.rating ? (
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1">
                            {[1, 2, 3, 4, 5].map((s) => (
                              <Star
                                key={s}
                                size={18}
                                className={
                                  s <= r.rating
                                    ? 'fill-amber-400 text-amber-400'
                                    : 'text-slate-300'
                                }
                              />
                            ))}
                            <span className="ml-1.5 text-sm font-semibold text-slate-700">
                              {r.rating}/5
                            </span>
                          </div>
                          {r.review && (
                            <span className="text-xs italic text-slate-500 truncate max-w-[200px]">
                              "{r.review}"
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <p className="text-xs font-semibold text-slate-600">Rate this trip:</p>
                          <div className="flex items-center gap-1.5">
                            {[1, 2, 3, 4, 5].map((s) => {
                              const current = reviewDrafts[r.id]?.rating || 0;
                              return (
                                <button
                                  key={s}
                                  type="button"
                                  onClick={() =>
                                    setReviewDrafts((prev) => ({
                                      ...prev,
                                      [r.id]: { ...prev[r.id], rating: s }
                                    }))
                                  }
                                  className="focus:outline-none hover:scale-110 transition"
                                >
                                  <Star
                                    size={22}
                                    className={
                                      s <= current
                                        ? 'fill-amber-400 text-amber-400'
                                        : 'text-slate-300 hover:text-amber-300'
                                    }
                                  />
                                </button>
                              );
                            })}
                          </div>
                          <div className="flex gap-2">
                            <input
                              type="text"
                              placeholder="Optional feedback..."
                              value={reviewDrafts[r.id]?.review || ''}
                              onChange={(e) =>
                                setReviewDrafts((prev) => ({
                                  ...prev,
                                  [r.id]: { ...prev[r.id], review: e.target.value }
                                }))
                              }
                              className="flex-1 px-3 py-1.5 border rounded-lg text-sm bg-white"
                            />
                            <button
                              type="button"
                              onClick={() => submitReview(r.id)}
                              disabled={!reviewDrafts[r.id]?.rating}
                              className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-sm font-semibold disabled:opacity-50"
                            >
                              Submit
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <form onSubmit={submitComplaint} className="bg-white rounded-2xl border p-6 shadow-sm space-y-3">
          <h3 className="font-bold text-lg">File Grievance / Complaint</h3>
          <input
            required
            placeholder="Auto Vehicle No (e.g. KA-14-A-4521)"
            className="w-full px-4 py-2.5 border rounded-xl text-base"
            value={complaint.vehicleNo}
            onChange={(e) => setComplaint({ ...complaint, vehicleNo: e.target.value })}
          />
          <select
            className="w-full px-4 py-2.5 border rounded-xl text-base bg-white"
            value={complaint.category}
            onChange={(e) => setComplaint({ ...complaint, category: e.target.value })}
          >
            <option>Overcharging</option>
            <option>Refusal of Ride</option>
            <option>Rash Driving</option>
            <option>Misbehavior</option>
          </select>
          <textarea
            required
            rows={2}
            placeholder="Describe the issue..."
            className="w-full px-4 py-2.5 border rounded-xl text-base"
            value={complaint.description}
            onChange={(e) => setComplaint({ ...complaint, description: e.target.value })}
          />
          <button className="px-5 py-2.5 rounded-xl bg-slate-900 text-white text-base font-semibold">
            Submit to Traffic Police
          </button>
        </form>
      </div>
    </div>
  );
}
