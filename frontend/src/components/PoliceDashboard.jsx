import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  AlertTriangle,
  Search,
  IndianRupee,
  CheckCircle2,
  XCircle,
  Ban,
  FileText,
  RefreshCw,
  Phone,
  X,
  Bell
} from 'lucide-react';
import { api, socket, API_URL } from '../api';

export default function PoliceDashboard({ user }) {
  const [drivers, setDrivers] = useState([]);
  const [complaints, setComplaints] = useState([]);
  const [sosAlerts, setSosAlerts] = useState([]);
  const [fareForm, setFareForm] = useState({
    baseFare: 40,
    baseKm: 1.5,
    perKmRate: 20,
    nightMultiplier: 1.5,
    nightStartHour: 22,
    nightEndHour: 5,
    waitingPer15Min: 10,
    luggageExtra: 15,
    note: ''
  });

  // Separate Registration ID Search state
  const [regQuery, setRegQuery] = useState('');
  const [regLoading, setRegLoading] = useState(false);
  const [regResult, setRegResult] = useState(null);
  const [regError, setRegError] = useState('');

  // OCR Modal state
  const [ocrModalDriver, setOcrModalDriver] = useState(null);

  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const getDaysLeft = (dateStr) => {
    if (!dateStr) return null;
    return Math.ceil((new Date(dateStr) - new Date()) / (1000 * 60 * 60 * 24));
  };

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

  const loadData = async () => {
    setError('');
    try {
      const [dRes, cRes, sRes, fRes] = await Promise.all([
        api.get('/drivers'),
        api.get('/complaints'),
        api.get('/sos'),
        api.get('/fares')
      ]);
      setDrivers(dRes.data.drivers || []);
      setComplaints(cRes.data.complaints || []);
      setSosAlerts(sRes.data.alerts || []);
      if (fRes.data.fareRules) {
        setFareForm((prev) => ({ ...prev, ...fRes.data.fareRules, note: '' }));
      }
    } catch (err) {
      setError(
        err.response?.data?.error ||
          'Could not load Police dashboard data. Make sure backend server is running on port 5000.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    socket.on('driver_registered', () => loadData());
    socket.on('driver_docs_updated', () => loadData());
    socket.on('driver_updated', () => loadData());
    socket.on('new_complaint', () => loadData());
    socket.on('complaint_updated', () => loadData());
    socket.on('sos_alert', () => loadData());
    socket.on('sos_resolved', () => loadData());
    socket.on('fare_rules_updated', (rules) =>
      setFareForm((prev) => ({ ...prev, ...rules }))
    );

    return () => {
      socket.off('driver_registered');
      socket.off('driver_docs_updated');
      socket.off('driver_updated');
      socket.off('new_complaint');
      socket.off('complaint_updated');
      socket.off('sos_alert');
      socket.off('sos_resolved');
      socket.off('fare_rules_updated');
    };
  }, []);

  const updateDriverStatus = async (driverId, action) => {
    try {
      let reason = '';
      if (action === 'reject') {
        reason = window.prompt('Reason for rejection:', 'Documents incomplete or invalid') || '';
      } else if (action === 'withdraw') {
        reason =
          window.prompt(
            'Reason for withdrawing badge:',
            'Multiple passenger complaints / violation'
          ) || '';
      }
      await api.patch(`/police/drivers/${driverId}/status`, { action, reason });
      setMsg(`Driver status updated (${action}).`);
      loadData();
    } catch (err) {
      setError(err.response?.data?.error || 'Could not update driver status.');
    }
  };

  const sendPermitNotice = async (driver) => {
    const days = getDaysLeft(driver.permitExpiresAt);
    const defaultMsg =
      days !== null && days <= 0
        ? `URGENT: Auto ${driver.vehicleNo} (${driver.name}) permit has EXPIRED. Do not board until renewed.`
        : `Permit Notice: Auto ${driver.vehicleNo} (${driver.name}) permit expires in ${days} day(s).`;
    const message = window.prompt('Notice message to send to driver & passengers:', defaultMsg);
    if (message === null) return;
    try {
      await api.post(`/police/drivers/${driver.id}/notice`, { message });
      setMsg(`Notice sent for ${driver.name} (${driver.vehicleNo}).`);
    } catch (err) {
      setError(err.response?.data?.error || 'Could not send notice.');
    }
  };

  const renewPermit = async (driverId) => {
    const months = window.prompt('Renew permit for how many months?', '6');
    if (!months) return;
    try {
      await api.post(`/police/drivers/${driverId}/renew`, { months: Number(months) });
      setMsg(`Permit renewed for ${months} month(s)!`);
      loadData();
    } catch (err) {
      setError(err.response?.data?.error || 'Could not renew permit.');
    }
  };

  const saveFareRules = async (e) => {
    e.preventDefault();
    try {
      await api.put('/fares', fareForm);
      setMsg('Official KA-14 fare rules updated and pushed live to all passengers!');
      loadData();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to update fare rules.');
    }
  };

  const resolveComplaint = async (id) => {
    try {
      await api.patch(`/complaints/${id}`, { status: 'resolved' });
      setMsg(`Complaint ${id} marked as resolved.`);
      loadData();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to update complaint.');
    }
  };

  const resolveSOS = async (id) => {
    try {
      await api.patch(`/sos/${id}/resolve`);
      setMsg(`SOS Alert ${id} resolved.`);
      loadData();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to resolve SOS.');
    }
  };

  const renderDocLinks = (docs = {}) => {
    const entries = Object.entries(docs).filter(([, val]) => val && val.url);
    if (entries.length === 0) {
      return <span className="text-xs text-slate-400">No files uploaded</span>;
    }
    return (
      <div className="flex flex-wrap gap-1.5">
        {entries.map(([key, doc]) => (
          <a
            key={key}
            href={doc.url.startsWith('http') ? doc.url : `${API_URL}${doc.url}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 hover:bg-sky-100 text-slate-700 hover:text-sky-800 text-xs font-semibold border"
          >
            <FileText size={11} /> {key}
          </a>
        ))}
      </div>
    );
  };

  const activeSos = sosAlerts.filter((a) => a.status === 'active');

  return (
    <div className="w-full px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-6">
      {msg && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-base font-medium flex justify-between items-center">
          <span>{msg}</span>
          <button onClick={() => setMsg('')} className="font-bold text-xl px-2">×</button>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-base font-medium flex justify-between items-center">
          <span>{error}</span>
          <button onClick={() => setError('')} className="font-bold text-xl px-2">×</button>
        </div>
      )}

      {/* Top Row: Separate Registration ID Search + Active SOS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border p-6 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-lg flex items-center gap-2">
              <Search size={18} className="text-sky-600" /> Search Driver by Registration ID
            </h2>
            <button
              onClick={loadData}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700"
            >
              <RefreshCw size={13} /> Refresh
            </button>
          </div>
          <p className="text-sm text-slate-500">
            Enter a driver's <b>KA14-REG-XXXXXX</b> ID or Vehicle No to fetch personal details, phone number, badge, and verification status.
          </p>
          <form onSubmit={handleRegSearch} className="flex gap-2">
            <input
              type="text"
              placeholder="KA14-REG-XXXXXX or KA-14-A-XXXX"
              value={regQuery}
              onChange={(e) => setRegQuery(e.target.value)}
              className="flex-1 px-4 py-2.5 border rounded-xl text-base uppercase font-mono bg-white"
            />
            <button
              type="submit"
              disabled={regLoading}
              className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold disabled:opacity-50"
            >
              {regLoading ? 'Searching...' : 'Search'}
            </button>
          </form>

          {regError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex justify-between items-center">
              <span>{regError}</span>
              <button onClick={() => setRegError('')}><X size={16} /></button>
            </div>
          )}

          {regResult?.driver && (
            <div className="p-4 rounded-xl bg-slate-50 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm">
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
                  className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold"
                >
                  Full Profile
                </a>
                <button
                  type="button"
                  onClick={() => setRegResult(null)}
                  className="p-1.5 rounded-lg border bg-white text-slate-500 hover:text-slate-800"
                >
                  <X size={15} />
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border p-6 shadow-sm space-y-3">
          <h2 className="font-bold text-lg flex items-center gap-2 text-red-700">
            <AlertTriangle size={20} /> Active SOS Alerts ({activeSos.length})
          </h2>
          {activeSos.length === 0 ? (
            <p className="text-sm text-slate-500">No active emergency SOS alerts right now.</p>
          ) : (
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {activeSos.map((a) => (
                <div
                  key={a.id}
                  className="p-3 rounded-xl bg-red-50 border border-red-200 flex items-center justify-between gap-3 text-sm"
                >
                  <div>
                    <p className="font-bold text-red-900">
                      {a.userName} ({a.role}) • {a.id}
                    </p>
                    <p className="text-xs text-red-700">{a.message}</p>
                  </div>
                  <button
                    onClick={() => resolveSOS(a.id)}
                    className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold shrink-0"
                  >
                    Resolve
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Driver Document Verification & Permit Control */}
      <div className="bg-white rounded-2xl border p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-bold text-xl flex items-center gap-2">
            <ShieldCheck size={22} className="text-amber-500" /> KA-14 Driver Document Verification & Permit Control
          </h2>
          <span className="text-sm font-semibold text-slate-500">
            {drivers.length} Total Drivers
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-100 text-slate-600 text-xs uppercase tracking-wider">
                <th className="p-3 rounded-l-lg">Driver</th>
                <th className="p-3">Vehicle / Badge / Reg ID</th>
                <th className="p-3">Documents & OCR</th>
                <th className="p-3">Complaints</th>
                <th className="p-3">Status & Permit</th>
                <th className="p-3 rounded-r-lg">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && (
                <tr>
                  <td colSpan={6} className="p-6 text-center text-slate-500">
                    Loading drivers...
                  </td>
                </tr>
              )}
              {!loading && drivers.length === 0 && (
                <tr>
                  <td colSpan={6} className="p-6 text-center text-slate-500">
                    No drivers registered yet.
                  </td>
                </tr>
              )}
              {drivers.map((d) => {
                const days = getDaysLeft(d.permitExpiresAt);
                return (
                  <tr key={d.id} className="hover:bg-slate-50 align-top">
                    <td className="p-3">
                      <p className="font-bold text-slate-900">{d.name}</p>
                      <p className="text-xs text-slate-500">{d.email}</p>
                      <p className="text-xs text-slate-500">{d.phone || 'No phone'}</p>
                    </td>
                    <td className="p-3 font-mono text-xs space-y-0.5">
                      <p className="font-bold text-slate-900">{d.vehicleNo}</p>
                      <p>Badge: {d.badgeNo || 'Pending'}</p>
                      <p className="text-sky-700 font-semibold">
                        {d.registrationId || d.id}
                      </p>
                    </td>
                    <td className="p-3 space-y-1.5">
                      {renderDocLinks(d.documents)}
                      {(d.ocrText || d.ocrData?.detectedVehicleNo) && (
                        <button
                          type="button"
                          onClick={() => setOcrModalDriver(d)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold"
                        >
                          <FileText size={12} /> View OCR Text
                        </button>
                      )}
                    </td>
                    <td className="p-3">
                      <span
                        className={`font-bold px-2 py-0.5 rounded-full text-xs ${
                          d.complaintCount > 0
                            ? 'bg-red-100 text-red-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {d.complaintCount || 0}
                      </span>
                    </td>
                    <td className="p-3 space-y-1.5">
                      <span
                        className={`uppercase text-xs font-extrabold px-2.5 py-1 rounded-full inline-block ${
                          d.status === 'approved'
                            ? 'bg-emerald-100 text-emerald-800'
                            : d.status === 'pending'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-red-100 text-red-800'
                        }`}
                      >
                        {d.status}
                      </span>
                      {d.permitExpiresAt && (
                        <div>
                          <span
                            className={`text-[11px] font-bold px-2 py-0.5 rounded-full inline-block ${
                              days <= 0
                                ? 'bg-red-100 text-red-700'
                                : days <= 30
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {days <= 0 ? `EXPIRED (${Math.abs(days)}d ago)` : `${days} days left`}
                          </span>
                        </div>
                      )}
                    </td>
                    <td className="p-3">
                      <div className="flex flex-wrap gap-1.5">
                        {d.status !== 'approved' && (
                          <button
                            onClick={() => updateDriverStatus(d.id, 'approve')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                          >
                            <CheckCircle2 size={13} /> Approve
                          </button>
                        )}
                        {d.status === 'pending' && (
                          <button
                            onClick={() => updateDriverStatus(d.id, 'reject')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold"
                          >
                            <XCircle size={13} /> Reject
                          </button>
                        )}
                        {d.status === 'approved' && (
                          <>
                            <button
                              onClick={() => sendPermitNotice(d)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold"
                            >
                              <Bell size={13} /> Send Notice
                            </button>
                            <button
                              onClick={() => renewPermit(d.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold"
                            >
                              Renew
                            </button>
                            <button
                              onClick={() => updateDriverStatus(d.id, 'withdraw')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold"
                            >
                              <Ban size={13} /> Revoke
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bottom Row: Complaints + RTA Fare Control */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border p-6 shadow-sm space-y-3">
          <h2 className="font-bold text-lg">Passenger Complaints ({complaints.length})</h2>
          {complaints.length === 0 ? (
            <p className="text-sm text-slate-500">No complaints filed.</p>
          ) : (
            <div className="space-y-2.5 max-h-80 overflow-y-auto">
              {complaints.map((c) => (
                <div key={c.id} className="p-4 rounded-xl border bg-slate-50 space-y-1 text-sm">
                  <div className="flex justify-between items-center">
                    <b>{c.vehicleNo} • {c.category}</b>
                    <span
                      className={`uppercase text-xs font-bold px-2 py-0.5 rounded ${
                        c.status === 'resolved'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {c.status}
                    </span>
                  </div>
                  <p className="text-slate-600">{c.description}</p>
                  <div className="flex justify-between items-center pt-1 text-xs text-slate-500">
                    <span>By: {c.userName} ({c.id})</span>
                    {c.status !== 'resolved' && (
                      <button
                        onClick={() => resolveComplaint(c.id)}
                        className="px-3 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold"
                      >
                        Mark Resolved
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <form onSubmit={saveFareRules} className="bg-white rounded-2xl border p-6 shadow-sm space-y-4">
          <h2 className="font-bold text-lg flex items-center gap-2">
            <IndianRupee size={18} className="text-emerald-600" /> Official KA-14 Fare Rules (RTA-Locked)
          </h2>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
            <div>
              <label className="text-xs font-semibold text-slate-600">Base Fare (₹)</label>
              <input
                type="number"
                className="w-full mt-1 px-3 py-2 border rounded-xl"
                value={fareForm.baseFare}
                onChange={(e) => setFareForm({ ...fareForm, baseFare: Number(e.target.value) })}
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Base Distance (km)</label>
              <input
                type="number"
                step="0.1"
                className="w-full mt-1 px-3 py-2 border rounded-xl"
                value={fareForm.baseKm}
                onChange={(e) => setFareForm({ ...fareForm, baseKm: Number(e.target.value) })}
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Per Extra km (₹)</label>
              <input
                type="number"
                step="0.5"
                className="w-full mt-1 px-3 py-2 border rounded-xl"
                value={fareForm.perKmRate}
                onChange={(e) => setFareForm({ ...fareForm, perKmRate: Number(e.target.value) })}
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Night Multiplier</label>
              <input
                type="number"
                step="0.1"
                className="w-full mt-1 px-3 py-2 border rounded-xl"
                value={fareForm.nightMultiplier}
                onChange={(e) => setFareForm({ ...fareForm, nightMultiplier: Number(e.target.value) })}
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Extra Luggage (₹)</label>
              <input
                type="number"
                className="w-full mt-1 px-3 py-2 border rounded-xl"
                value={fareForm.luggageExtra}
                onChange={(e) => setFareForm({ ...fareForm, luggageExtra: Number(e.target.value) })}
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Waiting / 15m (₹)</label>
              <input
                type="number"
                className="w-full mt-1 px-3 py-2 border rounded-xl"
                value={fareForm.waitingPer15Min}
                onChange={(e) => setFareForm({ ...fareForm, waitingPer15Min: Number(e.target.value) })}
              />
            </div>
          </div>

          <input
            type="text"
            placeholder="Audit note (e.g. Updated per 2026 RTA notification)"
            className="w-full px-3 py-2.5 border rounded-xl text-sm"
            value={fareForm.note}
            onChange={(e) => setFareForm({ ...fareForm, note: e.target.value })}
          />

          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow"
          >
            Save & Push Live Fare Rules
          </button>
        </form>
      </div>

      {/* OCR Modal */}
      {ocrModalDriver && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden">
            <div className="p-4 border-b flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="font-bold text-lg text-slate-900">
                  OCR Scan Result — {ocrModalDriver.name}
                </h3>
                <p className="text-xs font-mono text-slate-500">
                  {ocrModalDriver.registrationId || ocrModalDriver.id} • {ocrModalDriver.vehicleNo}
                </p>
              </div>
              <button
                onClick={() => setOcrModalDriver(null)}
                className="p-1.5 rounded-lg border bg-white text-slate-500 hover:text-slate-900"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-3 bg-sky-50 border border-sky-200 rounded-xl p-3.5">
                <div>
                  <span className="text-xs text-slate-500">Detected Vehicle No</span>
                  <p className="font-bold font-mono">{ocrModalDriver.ocrData?.detectedVehicleNo || '—'}</p>
                </div>
                <div>
                  <span className="text-xs text-slate-500">Detected License / DL</span>
                  <p className="font-bold font-mono">{ocrModalDriver.ocrData?.detectedLicenseNo || '—'}</p>
                </div>
                <div>
                  <span className="text-xs text-slate-500">Detected Badge No</span>
                  <p className="font-bold font-mono">{ocrModalDriver.ocrData?.detectedBadgeNo || '—'}</p>
                </div>
                <div>
                  <span className="text-xs text-slate-500">Detected Phone</span>
                  <p className="font-bold font-mono">{ocrModalDriver.ocrData?.detectedPhone || '—'}</p>
                </div>
              </div>
              <div>
                <p className="text-xs font-bold uppercase text-slate-500 mb-1">Raw Extracted Text</p>
                <pre className="p-3.5 rounded-xl bg-slate-900 text-slate-100 text-xs whitespace-pre-wrap font-mono leading-relaxed max-h-72 overflow-y-auto">
                  {ocrModalDriver.ocrText || 'No readable text extracted from uploaded document.'}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
