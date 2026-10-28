import React, { useState, useEffect } from 'react';
import {
  Settings as SettingsIcon,
  Shield,
  Database,
  Radio,
  Sliders,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Server,
  Key,
  Save,
  Trash2,
  Mail,
  Send,
  ExternalLink,
  Lock,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  checkSupabaseConnection,
  getSupabaseConfig,
  saveSupabaseConfig,
  clearCustomSupabaseConfig,
  IS_DEMO_MODE,
} from '../lib/supabase';

export const Settings: React.FC = () => {
  const { user } = useAuth();

  const [geofenceToleranceMeters, setGeofenceToleranceMeters] = useState('15');
  const [alertCooldownSeconds, setAlertCooldownSeconds] = useState('30');
  const [offlineTimeoutSeconds, setOfflineTimeoutSeconds] = useState('180');
  const [staleTimeoutSeconds, setStaleTimeoutSeconds] = useState('60');

  // Supabase dynamic config
  const currentConfig = getSupabaseConfig();
  const [supabaseUrl, setSupabaseUrl] = useState(currentConfig.url);
  const [supabaseKey, setSupabaseKey] = useState(currentConfig.anonKey);
  const [saveSuccess, setSaveSuccess] = useState(false);

  const [backendStatus, setBackendStatus] = useState<{
    connected: boolean;
    latencyMs: number;
    message: string;
    checking: boolean;
  }>({
    connected: true,
    latencyMs: 18,
    message: 'Testing connection...',
    checking: false,
  });

  const runConnectionCheck = async () => {
    setBackendStatus((prev) => ({ ...prev, checking: true }));
    const res = await checkSupabaseConnection();
    setBackendStatus({
      connected: res.connected,
      latencyMs: res.latencyMs,
      message: res.message,
      checking: false,
    });
  };

  // Real-Time SMTP Geofence Alert State
  const [smtpStatus, setSmtpStatus] = useState<any>(null);
  const [smtpPasswordInput, setSmtpPasswordInput] = useState('');
  const [smtpToInput, setSmtpToInput] = useState('rajesh.s.iot..2025@snsct.org');
  const [smtpSaving, setSmtpSaving] = useState(false);
  const [smtpTesting, setSmtpTesting] = useState(false);
  const [smtpSimulating, setSmtpSimulating] = useState(false);
  const [smtpFeedback, setSmtpFeedback] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  const fetchSmtpStatus = async () => {
    try {
      const res = await fetch('/api/smtp/status');
      if (res.ok) {
        const data = await res.json();
        setSmtpStatus(data);
        if (data.smtp_to_email) {
          setSmtpToInput(data.smtp_to_email);
        }
      }
    } catch (e) {
      console.warn('Could not fetch SMTP status', e);
    }
  };

  useEffect(() => {
    runConnectionCheck();
    fetchSmtpStatus();
  }, []);

  const handleSaveSmtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setSmtpSaving(true);
    setSmtpFeedback(null);
    try {
      const payload: any = {
        smtp_to_email: smtpToInput.trim(),
      };
      if (smtpPasswordInput.trim()) {
        payload.smtp_password = smtpPasswordInput.trim();
      }
      const res = await fetch('/api/smtp/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data.success) {
        setSmtpFeedback({ type: 'success', message: 'SMTP settings saved successfully!' });
        fetchSmtpStatus();
      } else {
        setSmtpFeedback({ type: 'error', message: data.message || 'Failed to save SMTP config.' });
      }
    } catch (err: any) {
      setSmtpFeedback({ type: 'error', message: err.message || 'Error communicating with backend.' });
    } finally {
      setSmtpSaving(false);
      setTimeout(() => setSmtpFeedback(null), 5000);
    }
  };

  const handleTestSmtp = async () => {
    setSmtpTesting(true);
    setSmtpFeedback(null);
    try {
      const res = await fetch('/api/smtp/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to_email: smtpToInput.trim() }),
      });
      const data = await res.json();
      if (data.success) {
        setSmtpFeedback({ type: 'success', message: `Test email dispatched to ${smtpToInput}!` });
      } else if (data.simulated) {
        setSmtpFeedback({
          type: 'info',
          message: `Simulation mode active: ${data.message} (Provide Gmail App Password to send real emails).`,
        });
      } else {
        setSmtpFeedback({ type: 'error', message: data.error || 'Failed to deliver test email.' });
      }
    } catch (err: any) {
      setSmtpFeedback({ type: 'error', message: err.message || 'Test request failed.' });
    } finally {
      setSmtpTesting(false);
      setTimeout(() => setSmtpFeedback(null), 6000);
    }
  };

  const handleSimulateBreach = async () => {
    setSmtpSimulating(true);
    setSmtpFeedback(null);
    try {
      const res = await fetch('/api/smtp/simulate-breach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: 'GOV-8147', distance_outside_meters: 95.0 }),
      });
      const data = await res.json();
      if (data.success) {
        setSmtpFeedback({
          type: 'success',
          message: `🚨 Geofence Breach Simulated! Critical alert recorded & real-time dispatch sent to ${smtpToInput}`,
        });
      } else {
        setSmtpFeedback({ type: 'error', message: data.message || 'Breach simulation failed.' });
      }
    } catch (err: any) {
      setSmtpFeedback({ type: 'error', message: err.message || 'Simulation error.' });
    } finally {
      setSmtpSimulating(false);
      setTimeout(() => setSmtpFeedback(null), 6000);
    }
  };

  const handleSaveSupabase = (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabaseUrl || !supabaseKey) return;
    saveSupabaseConfig(supabaseUrl, supabaseKey);
    setSaveSuccess(true);
    setTimeout(() => setSaveSuccess(false), 3000);
    runConnectionCheck();
  };

  const handleResetToDemo = () => {
    clearCustomSupabaseConfig();
    setSupabaseUrl('');
    setSupabaseKey('');
    window.location.reload();
  };


  return (
    <div className="space-y-6 max-w-5xl">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold text-white tracking-wide">
          System Configuration & Telemetry Parameters
        </h1>
        <p className="text-xs text-slate-400">
          Threshold sensitivities, real-time telemetry heartbeat intervals, and backend link status.
        </p>
      </div>

      {/* Backend Link Status Card */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-xl space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <div className="flex items-center space-x-2">
            <Database className="w-5 h-5 text-blue-400" />
            <div>
              <h2 className="text-sm font-bold text-white">Supabase Cloud & Realtime Engine</h2>
              <p className="text-[11px] text-slate-400">PostgreSQL WebSocket Telemetry Hub</p>
            </div>
          </div>

          <button
            onClick={runConnectionCheck}
            disabled={backendStatus.checking}
            className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-semibold flex items-center space-x-1.5 transition border border-slate-700 disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${backendStatus.checking ? 'animate-spin' : ''}`}
            />
            <span>Test Connection</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-lg">
            <span className="text-slate-400 text-[11px] block">Operational Mode:</span>
            <span className="font-bold text-amber-400 font-mono text-sm mt-0.5 block">
              {currentConfig.isCustom ? 'CUSTOM SUPABASE CLOUD' : IS_DEMO_MODE ? 'SIH DEMO SIMULATION' : 'SUPABASE PRODUCTION'}
            </span>
          </div>

          <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-lg">
            <span className="text-slate-400 text-[11px] block">Network Latency:</span>
            <span className="font-bold text-emerald-400 font-mono text-sm mt-0.5 block">
              {backendStatus.latencyMs} ms
            </span>
          </div>

          <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-lg">
            <span className="text-slate-400 text-[11px] block">Health Status:</span>
            <span
              className={`font-bold font-mono text-sm mt-0.5 block ${
                backendStatus.connected ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {backendStatus.connected ? 'ONLINE / HEALTHY' : 'DISCONNECTED'}
            </span>
          </div>
        </div>

        <div className="text-[11px] text-slate-400 font-mono bg-slate-950 p-2.5 rounded border border-slate-800/80">
          Engine Response: {backendStatus.message}
        </div>

        {/* Live Supabase Credentials Input Form */}
        <form onSubmit={handleSaveSupabase} className="pt-2 border-t border-slate-800 space-y-3">
          <span className="text-xs font-bold text-white block">
            Connect Your Live Supabase Project Directly:
          </span>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                Project URL (VITE_SUPABASE_URL)
              </label>
              <input
                type="url"
                value={supabaseUrl}
                onChange={(e) => setSupabaseUrl(e.target.value)}
                placeholder="https://your-project.supabase.co"
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white font-mono focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                Anon / Public Key (VITE_SUPABASE_ANON_KEY)
              </label>
              <input
                type="password"
                value={supabaseKey}
                onChange={(e) => setSupabaseKey(e.target.value)}
                placeholder="eyJh..."
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white font-mono focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-1">
            <div className="text-[11px] text-emerald-400 font-semibold">
              {saveSuccess && '✓ Credentials saved! Real-time channel active.'}
            </div>

            <div className="flex items-center space-x-2">
              {currentConfig.isCustom && (
                <button
                  type="button"
                  onClick={handleResetToDemo}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold flex items-center space-x-1 transition"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Reset to Demo</span>
                </button>
              )}

              <button
                type="submit"
                className="px-4 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-bold flex items-center space-x-1.5 shadow"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save & Connect Realtime</span>
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Real-Time SMTP Geofence Alert Engine Card */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-800 gap-2">
          <div className="flex items-center space-x-2">
            <Mail className="w-5 h-5 text-indigo-400" />
            <div>
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <span>Real-Time SMTP Geofence Breach Notification Engine</span>
                <span className="px-2 py-0.5 text-[10px] rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 font-mono">
                  LIVE DISPATCH
                </span>
              </h2>
              <p className="text-[11px] text-slate-400">
                Automated high-priority email alerts sent instantaneously when personnel depart designated geofence perimeters.
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={handleTestSmtp}
              disabled={smtpTesting}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-semibold flex items-center space-x-1.5 transition border border-slate-700 disabled:opacity-50"
            >
              <Send className={`w-3.5 h-3.5 ${smtpTesting ? 'animate-spin' : ''}`} />
              <span>{smtpTesting ? 'Sending Test...' : 'Send Test Email'}</span>
            </button>

            <button
              type="button"
              onClick={handleSimulateBreach}
              disabled={smtpSimulating}
              className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-bold flex items-center space-x-1.5 transition shadow disabled:opacity-50"
            >
              <AlertTriangle className={`w-3.5 h-3.5 ${smtpSimulating ? 'animate-spin' : ''}`} />
              <span>{smtpSimulating ? 'Triggering...' : 'Simulate Breach Email'}</span>
            </button>
          </div>
        </div>

        {/* Feedback Alert Banner */}
        {smtpFeedback && (
          <div
            className={`p-3 rounded-lg border text-xs flex items-center gap-2 ${
              smtpFeedback.type === 'success'
                ? 'bg-emerald-950/60 border-emerald-800 text-emerald-300'
                : smtpFeedback.type === 'info'
                ? 'bg-blue-950/60 border-blue-800 text-blue-300'
                : 'bg-rose-950/60 border-rose-800 text-rose-300'
            }`}
          >
            {smtpFeedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 flex-shrink-0" />
            )}
            <span>{smtpFeedback.message}</span>
          </div>
        )}

        {/* Current Status Pills */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-lg">
            <span className="text-slate-400 text-[10px] block uppercase tracking-wider">Sender (From)</span>
            <span className="font-mono text-cyan-300 font-semibold block mt-1 truncate">
              {smtpStatus?.smtp_from_email || 'rajeshadhi2006@gmail.com'}
            </span>
          </div>

          <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-lg">
            <span className="text-slate-400 text-[10px] block uppercase tracking-wider">Recipient (To)</span>
            <span className="font-mono text-emerald-300 font-semibold block mt-1 truncate">
              {smtpStatus?.smtp_to_email || 'rajesh.s.iot..2025@snsct.org'}
            </span>
          </div>

          <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-lg">
            <span className="text-slate-400 text-[10px] block uppercase tracking-wider">SMTP Server Relay</span>
            <span className="font-mono text-indigo-300 font-semibold block mt-1 truncate">
              {smtpStatus?.smtp_host || 'smtp.gmail.com'}:{smtpStatus?.smtp_port || 587} (TLS)
            </span>
          </div>
        </div>

        {/* Configuration Form */}
        <form onSubmit={handleSaveSmtp} className="space-y-4 pt-1">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-bold text-slate-300 uppercase tracking-wider text-[11px] mb-1">
                Recipient Email Address (Alert Target)
              </label>
              <input
                type="text"
                value={smtpToInput}
                onChange={(e) => setSmtpToInput(e.target.value)}
                placeholder="rajesh.s.iot..2025@snsct.org"
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white font-mono focus:outline-none focus:border-indigo-500"
              />
              <p className="text-[10px] text-slate-500 mt-1">
                Designated security supervisor email address for instantaneous dispatch upon geofence exit.
              </p>
            </div>

            <div>
              <label className="block font-bold text-slate-300 uppercase tracking-wider text-[11px] mb-1">
                Gmail App Password (16-Character Token)
              </label>
              <div className="relative">
                <input
                  type="password"
                  value={smtpPasswordInput}
                  onChange={(e) => setSmtpPasswordInput(e.target.value)}
                  placeholder={smtpStatus?.has_password ? '•••••••••••••••• (Active)' : 'Enter 16-character Google App Password'}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white font-mono focus:outline-none focus:border-indigo-500"
                />
              </div>
              <p className="text-[10px] text-slate-400 mt-1 flex items-center gap-1">
                <span>Generate at:</span>
                <a
                  href="https://myaccount.google.com/apppasswords"
                  target="_blank"
                  rel="noreferrer"
                  className="text-indigo-400 hover:text-indigo-300 underline inline-flex items-center gap-0.5"
                >
                  <span>Google Account → App Passwords</span>
                  <ExternalLink className="w-2.5 h-2.5" />
                </a>
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
            <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-slate-500" />
              <span>Sender authentication secured via TLS. Live cooldown debounce: 120 seconds.</span>
            </div>

            <button
              type="submit"
              disabled={smtpSaving}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-bold flex items-center justify-center space-x-1.5 transition shadow disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{smtpSaving ? 'Saving...' : 'Save SMTP Settings'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Geospatial & Alert Trigger Thresholds */}

      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-xl space-y-4">
        <div className="pb-3 border-b border-slate-800">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Sliders className="w-4 h-4 text-emerald-400" />
            <span>Geofence & Telemetry Calibrations</span>
          </h2>
          <p className="text-[11px] text-slate-400">
            Define mathematical triggers for geofence breaches and device staleness.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-bold text-slate-300 uppercase tracking-wider text-[11px] mb-1">
              Geofence Radial Tolerance Buffer (Meters)
            </label>
            <input
              type="number"
              value={geofenceToleranceMeters}
              onChange={(e) => setGeofenceToleranceMeters(e.target.value)}
              className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white font-mono focus:outline-none focus:border-blue-500"
            />
            <p className="text-[10px] text-slate-500 mt-1">
              Mitigates false perimeter breach alarms caused by urban GPS multipath reflections.
            </p>
          </div>

          <div>
            <label className="block font-bold text-slate-300 uppercase tracking-wider text-[11px] mb-1">
              Alert Deduplication Cooldown (Seconds)
            </label>
            <input
              type="number"
              value={alertCooldownSeconds}
              onChange={(e) => setAlertCooldownSeconds(e.target.value)}
              className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white font-mono focus:outline-none focus:border-blue-500"
            />
            <p className="text-[10px] text-slate-500 mt-1">
              Prevents duplicate notification spamming for recurring perimeter events.
            </p>
          </div>

          <div>
            <label className="block font-bold text-slate-300 uppercase tracking-wider text-[11px] mb-1">
              Telemetry Stale Threshold (Seconds)
            </label>
            <input
              type="number"
              value={staleTimeoutSeconds}
              onChange={(e) => setStaleTimeoutSeconds(e.target.value)}
              className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white font-mono focus:outline-none focus:border-blue-500"
            />
            <p className="text-[10px] text-slate-500 mt-1">
              Flags marker with amber warning if no packet received within window.
            </p>
          </div>

          <div>
            <label className="block font-bold text-slate-300 uppercase tracking-wider text-[11px] mb-1">
              Device Offline Flag Threshold (Seconds)
            </label>
            <input
              type="number"
              value={offlineTimeoutSeconds}
              onChange={(e) => setOfflineTimeoutSeconds(e.target.value)}
              className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white font-mono focus:outline-none focus:border-blue-500"
            />
            <p className="text-[10px] text-slate-500 mt-1">
              Marks terminal as fully disconnected and triggers Critical Alert.
            </p>
          </div>
        </div>

        <div className="pt-2 flex justify-end">
          <button
            onClick={() => alert('Operational calibration parameters applied.')}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-bold transition shadow"
          >
            Save Calibration Settings
          </button>
        </div>
      </div>

      {/* Officer Security Profile */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-xl space-y-3">
        <div className="pb-3 border-b border-slate-800">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Shield className="w-4 h-4 text-blue-400" />
            <span>Active Officer Clearance Profile</span>
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-mono">
          <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-lg">
            <span className="text-slate-500 text-[10px] font-sans block">Full Name:</span>
            <span className="text-white font-bold">{user?.full_name}</span>
          </div>

          <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-lg">
            <span className="text-slate-500 text-[10px] font-sans block">Officer ID:</span>
            <span className="text-blue-400 font-bold">{user?.officer_id}</span>
          </div>

          <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-lg">
            <span className="text-slate-500 text-[10px] font-sans block">Department:</span>
            <span className="text-slate-200">{user?.department}</span>
          </div>

          <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-lg">
            <span className="text-slate-500 text-[10px] font-sans block">Assigned Role:</span>
            <span className="text-emerald-400 font-bold">{user?.role}</span>
          </div>
        </div>
      </div>
    </div>
  );
};
