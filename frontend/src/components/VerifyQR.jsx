import React, { useEffect, useState } from 'react';
import { ShieldCheck, ShieldAlert, Phone, Car, BadgeCheck, ArrowLeft, Search } from 'lucide-react';
import { api } from '../api';

export default function VerifyQR({ driverId }) {
  const [loading, setLoading] = useState(true);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [lookupInput, setLookupInput] = useState(driverId || '');

  useEffect(() => {
    if (!driverId) return;
    setLoading(true);
    setError('');
    api
      .get(`/verify/${encodeURIComponent(driverId)}`)
      .then(({ data }) => {
        setResult(data);
      })
      .catch((err) => {
        setResult(null);
        setError(err.response?.data?.error || 'Driver badge or Registration ID not found.');
      })
      .finally(() => setLoading(false));
  }, [driverId]);

  const handleSearch = (e) => {
    e.preventDefault();
    if (!lookupInput.trim()) return;
    window.location.href = `/?verify=${encodeURIComponent(lookupInput.trim().toUpperCase())}`;
  };

  const driver = result?.driver;
  const isValid = Boolean(result?.valid);

  return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-lg bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-700">
        {/* Header */}
        <div
          className={`p-6 text-white flex items-center gap-3 ${
            loading
              ? 'bg-slate-800'
              : isValid
              ? 'bg-emerald-600'
              : 'bg-red-600'
          }`}
        >
          {isValid ? <ShieldCheck size={36} /> : <ShieldAlert size={36} />}
          <div>
            <h1 className="text-xl font-extrabold leading-tight">
              {loading
                ? 'Verifying KA-14 Driver...'
                : isValid
                ? 'Verified KA-14 Auto Driver'
                : 'Unverified / Invalid Badge'}
            </h1>
            <p className="text-xs sm:text-sm text-white/90">
              Shivamogga Traffic Police • Emergency Lookup
            </p>
          </div>
        </div>

        {/* Lookup Form */}
        <form onSubmit={handleSearch} className="p-4 bg-slate-50 border-b flex gap-2">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Enter Registration ID (KA14-REG-...)"
              value={lookupInput}
              onChange={(e) => setLookupInput(e.target.value)}
              className="w-full pl-9 pr-3 py-2 border rounded-xl text-sm font-mono uppercase bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold"
          >
            Search
          </button>
        </form>

        {/* Body */}
        <div className="p-6 space-y-4">
          {loading && (
            <p className="text-center text-slate-500 font-medium py-6">
              Checking Shivamogga Police records...
            </p>
          )}

          {!loading && error && (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm font-semibold text-center">
              {error}
            </div>
          )}

          {!loading && driver && (
            <>
              <div className="p-4 rounded-2xl bg-slate-50 border text-center">
                <p className="text-xs uppercase font-bold tracking-wider text-slate-500">
                  Registration ID
                </p>
                <p className="text-2xl font-extrabold font-mono text-slate-900 mt-1 select-all">
                  {driver.registrationId || driver.id}
                </p>
              </div>

              <div className="space-y-3 text-base">
                <div className="flex justify-between items-center py-2 border-b">
                  <span className="text-slate-500">Driver Name</span>
                  <b className="text-slate-900">{driver.name}</b>
                </div>

                <div className="flex justify-between items-center py-2 border-b">
                  <span className="text-slate-500 flex items-center gap-1.5">
                    <Phone size={16} /> Phone (Emergency)
                  </span>
                  {driver.phone ? (
                    <a
                      href={`tel:${driver.phone}`}
                      className="font-bold text-sky-700 hover:underline"
                    >
                      {driver.phone}
                    </a>
                  ) : (
                    <span className="text-slate-400">Not provided</span>
                  )}
                </div>

                <div className="flex justify-between items-center py-2 border-b">
                  <span className="text-slate-500 flex items-center gap-1.5">
                    <Car size={16} /> Vehicle No
                  </span>
                  <b className="font-mono text-slate-900">{driver.vehicleNo}</b>
                </div>

                <div className="flex justify-between items-center py-2 border-b">
                  <span className="text-slate-500 flex items-center gap-1.5">
                    <BadgeCheck size={16} /> Badge No
                  </span>
                  <b className="font-mono text-slate-900">{driver.badgeNo || 'Pending'}</b>
                </div>

                <div className="flex justify-between items-center py-2">
                  <span className="text-slate-500">Status</span>
                  <span
                    className={`uppercase text-xs font-extrabold px-3 py-1 rounded-full ${
                      isValid
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {isValid ? 'Verified KA-14' : driver.status}
                  </span>
                </div>
              </div>
            </>
          )}

          <a
            href="/"
            className="w-full mt-4 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-sm flex items-center justify-center gap-2"
          >
            <ArrowLeft size={16} /> Back to Portal
          </a>
        </div>
      </div>
    </div>
  );
}
