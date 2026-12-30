import React from 'react';
import { LogOut, ShieldCheck, UserCircle } from 'lucide-react';

export default function Navbar({ user, onLogout }) {
  const roleColor =
    user.role === 'police'
      ? 'bg-amber-400 text-slate-950'
      : user.role === 'driver'
      ? 'bg-emerald-400 text-slate-950'
      : 'bg-sky-400 text-slate-950';

  return (
    <header className="sticky top-0 z-30 w-full bg-slate-900 text-white border-b-2 border-slate-700 shadow-lg">
      <div className="w-full px-4 sm:px-6 lg:px-8 py-3.5 sm:py-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="p-2.5 rounded-xl bg-amber-400 text-slate-950 shrink-0 shadow">
            <ShieldCheck size={24} />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl lg:text-2xl font-extrabold leading-tight truncate tracking-tight">
              Shivamogga Prepaid Auto (KA-14)
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 truncate">
              RTA-Locked Fare & Verification Portal
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="hidden sm:flex items-center gap-2.5 bg-slate-800 px-3.5 py-2 rounded-xl border border-slate-700">
            <UserCircle size={20} className="text-amber-400" />
            <span className="text-sm sm:text-base font-bold">{user.name}</span>
            <span className={`text-xs uppercase font-extrabold px-2 py-0.5 rounded-md ${roleColor}`}>
              {user.role}
            </span>
          </div>
          <button
            onClick={onLogout}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm sm:text-base font-bold transition shadow"
          >
            <LogOut size={18} />
            <span className="hidden sm:inline">Logout</span>
          </button>
        </div>
      </div>
    </header>
  );
}
