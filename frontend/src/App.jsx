import React, { useEffect, useState } from 'react';
import { api, socket } from './api';
import Navbar from './components/Navbar';
import Login from './components/Login';
import PassengerDashboard from './components/PassengerDashboard';
import DriverDashboard from './components/DriverDashboard';
import PoliceDashboard from './components/PoliceDashboard';
import VerifyQR from './components/VerifyQR';

export default function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const params = new URLSearchParams(window.location.search);
  const verifyDriverId = params.get('verify');

  const handleLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setUser(null);
  };

  useEffect(() => {
    const token = localStorage.getItem('token');
    if (!token) {
      setLoading(false);
      return;
    }

    api
      .get('/auth/me')
      .then(({ data }) => {
        if (data?.user?.role) {
          setUser(data.user);
          localStorage.setItem('user', JSON.stringify(data.user));
          socket.emit('join_role', { role: data.user.role, userId: data.user.id });
        } else {
          handleLogout();
        }
      })
      .catch(() => {
        handleLogout();
      })
      .finally(() => setLoading(false));
  }, []);

  const handleAuth = (token, loggedInUser) => {
    localStorage.setItem('token', token);
    localStorage.setItem('user', JSON.stringify(loggedInUser));
    setUser(loggedInUser);
    socket.emit('join_role', { role: loggedInUser.role, userId: loggedInUser.id });
  };

  if (verifyDriverId) {
    return <VerifyQR driverId={verifyDriverId} />;
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 text-slate-700 font-semibold">
        Loading Shivamogga Prepaid Auto...
      </div>
    );
  }

  if (!user || !user.role) {
    return <Login onAuth={handleAuth} />;
  }

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col">
      <Navbar user={user} onLogout={handleLogout} />
      <main className="flex-1">
        {user.role === 'passenger' && <PassengerDashboard user={user} />}
        {user.role === 'driver' && <DriverDashboard user={user} onUserUpdate={setUser} />}
        {user.role === 'police' && <PoliceDashboard user={user} />}
      </main>
    </div>
  );
}
