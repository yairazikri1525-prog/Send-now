import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Mail, Lock, Shield, ArrowRight, AlertCircle, Eye, EyeOff } from 'lucide-react';
import { User } from '../../types';
import {
  AUTHORIZED_ADMIN_EMAIL,
  loginAdminWithFirebase,
  loginAdminWithGoogleFirebase
} from '../../lib/firebase';

interface AdminLoginProps {
  onLoginSuccess: (user: User) => void;
  onBackToClient: () => void;
}

export default function AdminLogin({ onLoginSuccess, onBackToClient }: AdminLoginProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const cleanEmail = email.trim().toLowerCase();
    if (cleanEmail !== AUTHORIZED_ADMIN_EMAIL) {
      setError('גישה לממשק הניהול מותרת למייל המנהל המורשה בלבד.');
      return;
    }

    setIsLoading(true);
    try {
      const adminUser = await loginAdminWithFirebase(cleanEmail, password);
      onLoginSuccess(adminUser);
    } catch (err: any) {
      const code = String(err?.code || '');
      const message = String(err?.message || '');
      if (code === 'auth/user-not-found' || message.includes('auth/user-not-found')) {
        setError('כתובת האימייל לא קיימת במערכת.');
      } else if (code === 'auth/wrong-password' || message.includes('auth/wrong-password')) {
        setError('הסיסמה שהוזנה שגויה.');
      } else if (code === 'auth/invalid-credential' || message.includes('auth/invalid-credential')) {
        setError('כתובת האימייל לא קיימת או שהסיסמה שגויה.');
      } else if (code === 'auth/invalid-email' || message.includes('auth/invalid-email')) {
        setError('כתובת האימייל אינה תקינה.');
      } else if (code === 'auth/operation-not-allowed' || message.includes('operation-not-allowed')) {
        setError('התחברות באמצעות אימייל וסיסמה עדיין לא הופעלה ב-Firebase Console.');
      } else if (message.includes('הרשאת מנהל') || message.includes('מותר')) {
        setError(message);
      } else if (message.includes('חסום')) {
        setError('החשבון חסום ואינו מורשה לגשת לממשק הניהול.');
      } else if (code === 'auth/too-many-requests' || message.includes('too-many-requests')) {
        setError('בוצעו יותר מדי ניסיונות כניסה. נסה שוב מאוחר יותר.');
      } else {
        setError('שגיאה בתהליך האימות. ודא את הפרטים ונסה שוב.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleAdminLogin = async () => {
    setError('');
    setIsLoading(true);
    try {
      const adminUser = await loginAdminWithGoogleFirebase();
      onLoginSuccess(adminUser);
    } catch (err: any) {
      const code = String(err?.code || '');
      const message = String(err?.message || '');
      if (code === 'auth/popup-closed-by-user') {
        setError('ההתחברות בוטלה - חלון Google נסגר.');
      } else if (code === 'auth/unauthorized-domain') {
        setError('הדומיין אינו מורשה להתחברות Google בהגדרות Firebase.');
      } else if (message) {
        setError(message);
      } else {
        setError('שגיאה באימות Google למנהל.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex flex-col items-center justify-center bg-[#090d16] text-white p-4 relative overflow-hidden" dir="rtl">
      <div className="absolute top-[-20%] left-[-10%] w-[60vw] h-[60vw] max-w-[600px] rounded-full bg-rose-500/5 blur-[120px] pointer-events-none z-0" />
      <div className="absolute bottom-[-10%] right-[-10%] w-[50vw] h-[50vw] max-w-[500px] rounded-full bg-amber-500/5 blur-[120px] pointer-events-none z-0" />
      <div className="absolute top-[30%] right-[20%] w-[40vw] h-[40vw] max-w-[400px] rounded-full bg-rose-500/5 blur-[100px] pointer-events-none z-0" />

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="w-full max-w-md z-10"
      >
        <button
          onClick={onBackToClient}
          className="mb-8 flex items-center gap-2 text-xs text-gray-400 hover:text-white transition-colors bg-white/5 hover:bg-white/10 px-3 py-1.5 rounded-lg border border-white/5 cursor-pointer"
        >
          <ArrowRight className="w-4 h-4" />
          <span>חזרה לאתר הלקוחות</span>
        </button>

        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center bg-rose-500/10 border border-rose-500/20 p-4 rounded-2xl mb-4">
            <Shield className="w-8 h-8 text-rose-500" />
          </div>
          <h1 className="text-2xl md:text-3xl font-black tracking-tight text-white">
            מערכת ניהול <span className="bg-gradient-to-l from-rose-400 to-amber-500 bg-clip-text text-transparent">Send now Admin</span>
          </h1>
          <p className="text-gray-400 text-xs mt-2 font-medium">
            כניסה מאובטחת באימות מלא למנהל המערכת המורשה בלבד
          </p>
        </div>

        <div className="bg-[#0f1626]/90 border border-white/5 rounded-3xl p-6 md:p-8 shadow-[0_24px_64px_rgba(0,0,0,0.6)] backdrop-blur-xl relative">
          <div className="absolute top-0 left-0 w-full h-[2px] bg-gradient-to-r from-rose-500 to-amber-500" />

          {error && (
            <motion.div
              initial={{ opacity: 0, y: -5 }}
              animate={{ opacity: 1, y: 0 }}
              className="bg-rose-500/10 border border-rose-500/20 rounded-xl p-3.5 text-xs text-rose-300 flex items-start gap-2 text-right mb-5"
            >
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <div className="flex-1">
                <span className="font-bold block mb-1">שגיאת אימות:</span>
                <span className="text-[11px] leading-relaxed">{error}</span>
              </div>
            </motion.div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="block text-xs font-bold text-gray-300 mb-2">אימייל מנהל מורשה</label>
              <div className="relative">
                <span className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none text-gray-400">
                  <Mail className="w-4 h-4" />
                </span>
                <input
                  type="email"
                  name="admin-email"
                  autoComplete="username"
                  maxLength={120}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@gmail.com"
                  className="w-full bg-slate-950/40 border border-white/10 focus:border-rose-500/60 focus:outline-none rounded-xl py-3 pr-10 pl-4 text-sm transition-all text-white text-left placeholder-gray-600 font-medium"
                  required
                  disabled={isLoading}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-300 mb-2">סיסמה</label>
              <div className="relative">
                <span className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none text-gray-400">
                  <Lock className="w-4 h-4" />
                </span>
                <input
                  type={showPassword ? 'text' : 'password'}
                  name="admin-password"
                  autoComplete="current-password"
                  minLength={8}
                  maxLength={128}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-slate-950/40 border border-white/10 focus:border-rose-500/60 focus:outline-none rounded-xl py-3 pr-10 pl-11 text-sm transition-all text-white text-right placeholder-gray-600 font-medium font-mono"
                  required
                  disabled={isLoading}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 left-0 flex items-center pl-3 text-gray-400 hover:text-white cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-3 mt-2 bg-gradient-to-r from-rose-500 to-amber-600 hover:from-rose-600 hover:to-amber-700 text-white font-bold text-sm rounded-xl transition-all shadow-lg shadow-rose-500/10 hover:shadow-rose-500/20 active:scale-[0.98] cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {isLoading ? (
                <>
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>מאמת הרשאות...</span>
                </>
              ) : (
                <span>כניסה למערכת הניהול</span>
              )}
            </button>
          </form>

          <div className="relative my-5 flex items-center justify-center">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-white/10" />
            </div>
            <span className="relative px-3 bg-[#0f1626] text-[11px] text-gray-400 font-medium">
              או התחברות מאומתת עם Google
            </span>
          </div>

          <button
            type="button"
            onClick={handleGoogleAdminLogin}
            disabled={isLoading}
            className="w-full py-2.5 bg-white hover:bg-gray-50 border border-gray-300 rounded-xl text-xs font-bold text-gray-800 shadow-sm transition-all hover:shadow-md active:scale-[0.99] flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-50"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
            </svg>
            <span>כניסה מאובטחת באמצעות Google (מנהל מורשה בלבד)</span>
          </button>
        </div>

        <div className="mt-6 text-center text-[11px] text-gray-500 flex items-center justify-center gap-1">
          <Shield className="w-3.5 h-3.5 text-rose-500/50" />
          <span>כניסה ללא סיסמה בוטלה. הגישה מוגבלת לחשבון המנהל המאומת בלבד.</span>
        </div>
      </motion.div>
    </div>
  );
}
