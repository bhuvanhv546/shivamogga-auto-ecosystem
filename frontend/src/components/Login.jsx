import React, { useState } from 'react';
import {
  ShieldCheck,
  Car,
  User,
  Upload,
  CheckCircle2,
  FileText,
  ArrowRight,
  Lock
} from 'lucide-react';
import { api } from '../api';

export default function Login({ onLogin }) {
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [role, setRole] = useState('passenger'); // 'passenger' | 'driver'
  const [uploadMode, setUploadMode] = useState('combined'); // 'combined' | 'individual'

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [vehicleNo, setVehicleNo] = useState('');
  const [licenseNo, setLicenseNo] = useState('');

  const [combinedDoc, setCombinedDoc] = useState(null);
  const [idProof, setIdProof] = useState(null);
  const [dl, setDl] = useState(null);
  const [rc, setRc] = useState(null);
  const [badgeDoc, setBadgeDoc] = useState(null);
  const [policeVerification, setPoliceVerification] = useState(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    let data;

    try {
      if (mode === 'login') {
        const res = await api.post('/auth/login', { email, password });
        data = res.data;
      } else {
        const formData = new FormData();
        formData.append('name', name);
        formData.append('email', email);
        formData.append('password', password);
        formData.append('role', role);
        formData.append('phone', phone);

        if (role === 'driver') {
          formData.append('vehicleNo', vehicleNo);
          formData.append('licenseNo', licenseNo);
          formData.append('uploadMode', uploadMode);
          if (uploadMode === 'combined' && combinedDoc) {
            formData.append('combinedDoc', combinedDoc);
          } else {
            if (idProof) formData.append('idProof', idProof);
            if (dl) formData.append('dl', dl);
            if (rc) formData.append('rc', rc);
            if (badgeDoc) formData.append('badgeDoc', badgeDoc);
            if (policeVerification) formData.append('policeVerification', policeVerification);
          }
        }

        const res = await api.post('/auth/register', formData, {
          headers: { 'Content-Type': 'multipart/form-data' }
        });
        data = res.data;
      }
    } catch (err) {
      setError(
        err.response?.data?.error ||
          'Authentication failed. Check your details and backend server.'
      );
      setLoading(false);
      return;
    }

    localStorage.setItem('token', data.token);
    localStorage.setItem('user', JSON.stringify(data.user));
    setLoading(false);

    if (onLogin) {
      onLogin(data.user, data.token);
    } else {
      window.location.reload();
    }
  };

  const demoLogin = async (demoEmail, demoPassword) => {
    setError('');
    setLoading(true);
    let data;

    try {
      const res = await api.post('/auth/login', {
        email: demoEmail,
        password: demoPassword
      });
      data = res.data;
    } catch (err) {
      setError(
        err.response?.data?.error ||
          'Demo login failed. Make sure backend server is running.'
      );
      setLoading(false);
      return;
    }

    localStorage.setItem('token', data.token);
    localStorage.setItem('user', JSON.stringify(data.user));
    setLoading(false);

    if (onLogin) {
      onLogin(data.user, data.token);
    } else {
      window.location.reload();
    }
  };

  return (
    <div className="min-h-screen w-full flex items-center justify-center p-4 sm:p-8 lg:p-10">
      <div className="w-full max-w-6xl bg-white rounded-3xl overflow-hidden grid grid-cols-1 lg:grid-cols-2 border border-slate-200/80 card-3d">
        {/* Left Hero Panel */}
        <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-sky-950 text-white p-10 sm:p-12 lg:p-14 flex flex-col justify-between gap-8">
          <div className="space-y-6">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-amber-400/20 border border-amber-300/40 text-amber-300 text-sm font-bold tracking-wide">
              <ShieldCheck size={16} /> KA-14 Official Portal
            </div>

            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold leading-tight tracking-tight">
              Shivamogga Prepaid Auto Ecosystem
            </h1>

            <p className="text-slate-300 text-base sm:text-lg leading-relaxed">
              Verified KA-14 auto drivers, RTA-locked prepaid fares, real-time GPS tracking, and instant Traffic Police SOS response.
            </p>
          </div>

          <div className="space-y-4">
            <div className="flex items-center gap-3.5 p-4 rounded-2xl bg-white/10 border border-white/15 backdrop-blur-sm">
              <CheckCircle2 size={22} className="text-emerald-400 shrink-0" />
              <span className="text-sm sm:text-base font-medium text-slate-100">
                RTA-locked transparent fare calculation & live splitting
              </span>
            </div>
            <div className="flex items-center gap-3.5 p-4 rounded-2xl bg-white/10 border border-white/15 backdrop-blur-sm">
              <ShieldCheck size={22} className="text-amber-400 shrink-0" />
              <span className="text-sm sm:text-base font-medium text-slate-100">
                Police-verified offline QR badges, OCR & permit control
              </span>
            </div>
            <div className="flex items-center gap-3.5 p-4 rounded-2xl bg-white/10 border border-white/15 backdrop-blur-sm">
              <Car size={22} className="text-sky-400 shrink-0" />
              <span className="text-sm sm:text-base font-medium text-slate-100">
                Shivamogga district prepaid auto stands on live map
              </span>
            </div>
          </div>
        </div>

        {/* Right Form Panel */}
        <div className="p-8 sm:p-12 lg:p-14 flex flex-col justify-center bg-white">
          {/* Sign In / Create Account Toggle */}
          <div className="grid grid-cols-2 gap-2 p-1.5 bg-slate-100 rounded-2xl mb-7 border border-slate-200/80">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`py-3.5 rounded-xl text-base font-bold transition ${
                mode === 'login'
                  ? 'bg-slate-900 text-white shadow-md'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
              }}
              className={`py-3.5 rounded-xl text-base font-bold transition ${
                mode === 'register'
                  ? 'bg-slate-900 text-white shadow-md'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Create Account
            </button>
          </div>

          {error && (
            <div className="mb-5 p-4 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-sm sm:text-base font-medium">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setRole('passenger')}
                    className={`py-3.5 px-4 rounded-2xl border-2 font-bold text-sm sm:text-base flex items-center justify-center gap-2 transition ${
                      role === 'passenger'
                        ? 'border-sky-600 bg-sky-50 text-sky-800 shadow-sm'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    <User size={18} /> Passenger
                  </button>
                  <button
                    type="button"
                    onClick={() => setRole('driver')}
                    className={`py-3.5 px-4 rounded-2xl border-2 font-bold text-sm sm:text-base flex items-center justify-center gap-2 transition ${
                      role === 'driver'
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-800 shadow-sm'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    <Car size={18} /> Auto Driver
                  </button>
                </div>

                <input
                  type="text"
                  required
                  placeholder="Full Name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-5 py-3.5 text-base border-2 border-slate-200 rounded-2xl bg-slate-50/70 focus:bg-white"
                />
                <input
                  type="tel"
                  required
                  placeholder="Phone Number (10 digits)"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-5 py-3.5 text-base border-2 border-slate-200 rounded-2xl bg-slate-50/70 focus:bg-white"
                />
              </>
            )}

            <input
              type="email"
              required
              placeholder="Email Address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-5 py-3.5 text-base border-2 border-slate-200 rounded-2xl bg-slate-50/70 focus:bg-white"
            />

            <input
              type="password"
              required
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-5 py-3.5 text-base border-2 border-slate-200 rounded-2xl bg-slate-50/70 focus:bg-white"
            />

            {mode === 'register' && role === 'driver' && (
              <div className="space-y-3 pt-2 border-t border-slate-200">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    placeholder="Vehicle No (KA-14-A-1234)"
                    value={vehicleNo}
                    onChange={(e) => setVehicleNo(e.target.value)}
                    className="w-full px-4 py-3 text-base border-2 border-slate-200 rounded-2xl bg-slate-50/70 uppercase font-mono focus:bg-white"
                  />
                  <input
                    type="text"
                    placeholder="Driving License No"
                    value={licenseNo}
                    onChange={(e) => setLicenseNo(e.target.value)}
                    className="w-full px-4 py-3 text-base border-2 border-slate-200 rounded-2xl bg-slate-50/70 uppercase font-mono focus:bg-white"
                  />
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setUploadMode('combined')}
                    className={`flex-1 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold border-2 transition ${
                      uploadMode === 'combined'
                        ? 'bg-sky-50 border-sky-500 text-sky-800'
                        : 'bg-white border-slate-200 text-slate-600'
                    }`}
                  >
                    Combined PDF / Image
                  </button>
                  <button
                    type="button"
                    onClick={() => setUploadMode('individual')}
                    className={`flex-1 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold border-2 transition ${
                      uploadMode === 'individual'
                        ? 'bg-sky-50 border-sky-500 text-sky-800'
                        : 'bg-white border-slate-200 text-slate-600'
                    }`}
                  >
                    Individual Files
                  </button>
                </div>

                {uploadMode === 'combined' ? (
                  <label className="w-full flex items-center justify-center gap-2 px-4 py-4 border-2 border-dashed border-sky-300 rounded-2xl text-sm font-semibold text-sky-700 bg-sky-50/60 hover:bg-sky-50 cursor-pointer">
                    <Upload size={18} />
                    {combinedDoc ? combinedDoc.name : 'Upload Combined PDF / PNG / JPG (OCR Enabled)'}
                    <input
                      type="file"
                      accept=".pdf,image/png,image/jpeg,image/jpg"
                      className="hidden"
                      onChange={(e) => setCombinedDoc(e.target.files?.[0] || null)}
                    />
                  </label>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    {[
                      { label: 'ID Proof', file: idProof, set: setIdProof },
                      { label: 'Driving License', file: dl, set: setDl },
                      { label: 'Vehicle RC', file: rc, set: setRc },
                      { label: 'Badge Doc', file: badgeDoc, set: setBadgeDoc },
                      { label: 'Police Verification', file: policeVerification, set: setPoliceVerification }
                    ].map((item) => (
                      <label
                        key={item.label}
                        className="flex items-center gap-2 px-3 py-2.5 border-2 border-dashed border-slate-300 rounded-xl bg-slate-50 hover:bg-slate-100 cursor-pointer font-semibold text-slate-700"
                      >
                        <FileText size={14} className="text-sky-600 shrink-0" />
                        <span className="truncate">{item.file ? item.file.name : item.label}</span>
                        <input
                          type="file"
                          accept=".pdf,image/png,image/jpeg,image/jpg"
                          className="hidden"
                          onChange={(e) => item.set(e.target.files?.[0] || null)}
                        />
                      </label>
                    ))}
                  </div>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-4 rounded-2xl bg-sky-600 hover:bg-sky-700 text-white font-extrabold text-base sm:text-lg shadow-lg flex items-center justify-center gap-2 disabled:opacity-60 mt-2"
            >
              <Lock size={18} />
              {loading
                ? 'Please wait...'
                : mode === 'login'
                ? 'Sign In to Portal'
                : 'Create Account'}
              {!loading && <ArrowRight size={18} />}
            </button>
          </form>

          {/* Quick Demo Login */}
          <div className="mt-8 pt-6 border-t border-slate-200">
            <p className="text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-3.5 text-center">
              Quick Demo Login
            </p>
            <div className="grid grid-cols-3 gap-3">
              <button
                type="button"
                disabled={loading}
                onClick={() => demoLogin('ananya@mail.com', 'pass123')}
                className="py-3.5 px-3 rounded-2xl border-2 border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-900 text-sm sm:text-base font-bold flex flex-col items-center gap-1 shadow-sm"
              >
                <User size={18} className="text-sky-600" />
                Passenger
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => demoLogin('ramesh@auto.in', 'driver123')}
                className="py-3.5 px-3 rounded-2xl border-2 border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-sm sm:text-base font-bold flex flex-col items-center gap-1 shadow-sm"
              >
                <Car size={18} className="text-emerald-600" />
                Driver
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => demoLogin('police@shivamogga.gov.in', 'police123')}
                className="py-3.5 px-3 rounded-2xl border-2 border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 text-sm sm:text-base font-bold flex flex-col items-center gap-1 shadow-sm"
              >
                <ShieldCheck size={18} className="text-amber-600" />
                Police
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
