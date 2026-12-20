import React, { useState, useMemo, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Mail,
  Lock,
  User,
  X,
  Eye,
  EyeOff,
  AlertTriangle,
  Check,
  Sparkles,
  Send,
  Accessibility
} from 'lucide-react';
import {
  registerUserFirebase,
  loginUserFirebase,
  signInWithGoogleFirebase,
  sendResetPasswordEmailFirebase,
  logoutFromFirebase
} from '../lib/firebase';
import sendNowLogo from '../assets/images/send_now_logo_1783803208454.jpg';

interface LoginPageProps {
  onLoginSuccess: () => void;
  onClose: () => void;
  selectedPackage?: { name: string; totalPrice: number } | null;
  initialMode?: 'login' | 'register';
  onOpenAccessibilityStatement?: () => void;
}

function evaluatePasswordStrength(pwd: string): {
  score: number;
  label: string;
  barColor: string;
  textColor: string;
} {
  if (!pwd) {
    return { score: 0, label: '', barColor: 'bg-white/10', textColor: 'text-gray-400' };
  }
  let score = 0;
  if (pwd.length >= 8) score += 1;
  if (pwd.length >= 11) score += 1;
  if (/[0-9]/.test(pwd)) score += 1;
  if (/[A-Z]/.test(pwd) || /[^A-Za-z0-9]/.test(pwd)) score += 1;

  if (pwd.length < 8 || score <= 1) {
    return { score: 1, label: 'חלשה (מינימום 8 תווים)', barColor: 'bg-rose-500', textColor: 'text-rose-400' };
  }
  if (score === 2) {
    return { score: 2, label: 'בינונית — הוסף ספרה או תו מיוחד', barColor: 'bg-amber-400', textColor: 'text-amber-300' };
  }
  if (score === 3) {
    return { score: 3, label: 'טובה ומאובטחת', barColor: 'bg-sky-400', textColor: 'text-sky-300' };
  }
  return { score: 4, label: 'חזקה מאוד 🔒', barColor: 'bg-emerald-400', textColor: 'text-emerald-300' };
}

export default function LoginPage({ onLoginSuccess, onClose, selectedPackage, initialMode = 'login', onOpenAccessibilityStatement }: LoginPageProps) {
  const [authMode, setAuthMode] = useState<'login' | 'register'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const passwordStrength = useMemo(() => evaluatePasswordStrength(password), [password]);

  useEffect(() => {
    try {
      localStorage.removeItem('topsms_remembered_email');
    } catch {
      // ignore
    }
    return () => {
      setEmail('');
      setPassword('');
      setName('');
    };
  }, []);

  // Close with Escape key
  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setEmail('');
        setPassword('');
        setName('');
        setError('');
        setSuccessMessage('');
        onClose();
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [onClose]);

  const clearEnteredFields = () => {
    setEmail('');
    setPassword('');
    setName('');
    setError('');
    setSuccessMessage('');
  };

  const handleCloseModal = () => {
    clearEnteredFields();
    onClose();
  };

  const handleSuccess = () => {
    try {
      localStorage.removeItem('topsms_remembered_email');
    } catch {
      // ignore
    }
    clearEnteredFields();
    onLoginSuccess();
  };

  const handleResetPassword = async () => {
    setError('');
    setSuccessMessage('');
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      setError('אנא הזן את כתובת האימייל שלך כדי לקבל קישור לאיפוס סיסמה.');
      return;
    }

    setIsLoading(true);
    try {
      await sendResetPasswordEmailFirebase(cleanEmail);
      setSuccessMessage('קישור להגדרת/איפוס סיסמה נשלח לכתובת האימייל שלך (בדוק גם בתיקיית הספאם).');
    } catch {
      setError('לא ניתן לשלוח כעת מייל איפוס. ודא שכתובת האימייל תקינה ורשומה במערכת.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMessage('');

    const cleanEmail = email.trim().toLowerCase();

    if (!cleanEmail) {
      setError('אנא הזן כתובת אימייל תקינה');
      return;
    }

    if (authMode === 'register') {
      if (!name.trim()) {
        setError('אנא הזן שם העסק');
        return;
      }
      if (password.length < 8) {
        setError('הסיסמה חייבת להכיל לפחות 8 תווים');
        return;
      }

      setIsLoading(true);
      try {
        await registerUserFirebase(cleanEmail, name, password);
        setSuccessMessage('נרשמת בהצלחה!');
        setIsLoading(false);
        handleSuccess();
      } catch (err: any) {
        setIsLoading(false);
        const code = err?.code || err?.message || '';
        if (code.includes('email-already-in-use')) {
          setError('משתמש עם אימייל זה כבר קיים במערכת.');
        } else if (code.includes('weak-password')) {
          setError('הסיסמה חלשה מדי. יש לבחור סיסמה בת 8 תווים לפחות.');
        } else if (code.includes('invalid-email')) {
          setError('כתובת האימייל אינה תקינה.');
        } else {
          setError('שגיאה בתהליך ההרשמה. בדוק את הפרטים ונסה שוב.');
        }
      }
    } else {
      if (!password) {
        setError('אנא הזן סיסמה');
        return;
      }

      setIsLoading(true);
      try {
        const userData = await loginUserFirebase(cleanEmail, password, rememberMe);
        const status = userData.status || 'approved';

        if (status === 'blocked' || userData.isBlocked) {
          await logoutFromFirebase();
          setError('החשבון שלך נחסם על ידי מנהל המערכת.');
          setIsLoading(false);
          return;
        }

        if (status === 'archived') {
          await logoutFromFirebase();
          setError('חשבון זה הועבר לארכיון ואינו פעיל יותר.');
          setIsLoading(false);
          return;
        }

        setSuccessMessage('התחברת בהצלחה!');
        setIsLoading(false);
        handleSuccess();
      } catch (err: any) {
        setIsLoading(false);
        const code = err?.code || err?.message || '';
        if (code.includes('auth/user-not-registered')) {
          setError('משתמש זה אינו רשום במערכת. אנא בצע הרשמה תחילה.');
        } else if (
          code.includes('auth/invalid-credential') ||
          code.includes('auth/wrong-password') ||
          code.includes('auth/user-not-found')
        ) {
          setError('כתובת המייל או הסיסמה אינם נכונים. אם החשבון הועבר מהגרסה הקודמת, לחץ על "שכחתי / איפוס סיסמה".');
        } else if (code.includes('auth/too-many-requests')) {
          setError('בוצעו יותר מדי ניסיונות כניסה. נסה שוב בעוד מספר דקות או בצע איפוס סיסמה.');
        } else {
          setError('לא ניתן להתחבר כעת. בדוק את פרטי ההתחברות ונסה שוב.');
        }
      }
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setSuccessMessage('');
    setIsLoading(true);

    try {
      const userData = await signInWithGoogleFirebase(authMode === 'register');
      if (userData?.redirecting) {
        return;
      }
      if (userData.status === 'blocked' || userData.isBlocked) {
        await logoutFromFirebase();
        setError('החשבון שלך נחסם על ידי מנהל המערכת.');
        setIsLoading(false);
        return;
      }
      setSuccessMessage('התחברת בהצלחה באמצעות Google!');
      setIsLoading(false);
      handleSuccess();
    } catch (err: any) {
      setIsLoading(false);
      const errCode = err?.code || err?.message || '';
      if (errCode.includes('auth/user-not-registered')) {
        setError('משתמש זה אינו רשום במערכת. אנא עבור ללשונית "הרשמה חדשה" תחילה.');
      } else if (errCode.includes('popup-closed-by-user')) {
        setError('ההתחברות בוטלה - חלון הבחירה של Google נסגר.');
      } else if (errCode.includes('cancelled-popup-request')) {
        setError('בקשת ההתחברות בוטלה. אנא לחץ שוב על כפתור ההתחברות עם Google.');
      } else if (errCode.includes('popup-blocked')) {
        setError('הדפדפן חסם את חלון הכניסה של Google. אנא אפשר חלונות קופצים בדפדפן או פתח ישירות בדפדפן רגיל (Safari / Chrome).');
      } else if (errCode.includes('unauthorized-domain')) {
        setError('הדומיין אינו מורשה להתחברות Google בהגדרות המערכת.');
      } else if (errCode.includes('network-request-failed')) {
        setError('אין חיבור יציב לאינטרנט. בדוק את החיבור ונסה שוב.');
      } else if (errCode.includes('web-storage-unsupported') || errCode.includes('cookie')) {
        setError('הדפדפן חוסם חלונות קופצים או אחסון מקומי. פתח בחלון חדש או התחבר באמצעות אימייל וסיסמה.');
      } else {
        setError('שגיאה בהתחברות עם Google. נסה שוב.');
      }
    }
  };

  const isRegister = authMode === 'register';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 overflow-y-auto" dir="rtl">
      {/* Backdrop */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={handleCloseModal}
        className="fixed inset-0 bg-slate-950/85 backdrop-blur-md"
      />

      {/* Centered Clean Modal Card */}
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label={isRegister ? 'הרשמה למערכת Send now' : 'כניסה למערכת Send now'}
        initial={{ opacity: 0, scale: 0.94, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.94, y: 20 }}
        transition={{ type: 'spring', damping: 24, stiffness: 280 }}
        className="w-full max-w-md bg-[#091224] border border-white/15 rounded-3xl relative overflow-hidden z-10 shadow-[0_32px_90px_rgba(0,0,0,0.85)] my-auto"
      >
        {/* Top dynamic mode gradient bar */}
        <motion.div
          animate={{
            background: isRegister
              ? 'linear-gradient(90deg, #a855f7, #0ea5e9, #38bdf8)'
              : 'linear-gradient(90deg, #0ea5e9, #38bdf8, #6366f1)',
          }}
          transition={{ duration: 0.5 }}
          className="absolute top-0 left-0 w-full h-1 z-30"
        />

        {/* Close Button */}
        <button
          type="button"
          onClick={handleCloseModal}
          aria-label="סגור חלון התחברות"
          className="absolute top-4 left-4 p-2 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-gray-300 hover:text-white transition-all cursor-pointer z-30"
          title="סגור"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>

        {/* Auth Form Body */}
        <div className="p-6 sm:p-8 flex flex-col justify-center text-right relative z-20 bg-[#091224]/95">
          {/* Compact Animated Orbital Logo Header */}
          <div className="flex flex-col items-center text-center mb-5">
            <div className="relative mb-3">
              <motion.div
                animate={{ rotate: 360 }}
                transition={{ duration: 16, repeat: Infinity, ease: 'linear' }}
                className="absolute -inset-2 rounded-2xl border border-dashed border-sky-400/40 pointer-events-none"
              />
              <motion.div
                animate={{ y: [0, -4, 0] }}
                transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
                className="w-16 h-16 rounded-2xl overflow-hidden shadow-lg shadow-sky-500/25 border border-sky-400/40 bg-[#071124] relative"
              >
                <img src={sendNowLogo} alt="Send now Logo" className="w-full h-full object-cover" />
                <motion.div
                  animate={{ x: ['-140%', '160%'] }}
                  transition={{ duration: 2.8, repeat: Infinity, repeatDelay: 2.5, ease: 'easeInOut' }}
                  className="absolute inset-y-0 w-8 bg-gradient-to-r from-transparent via-white/30 to-transparent skew-x-[-20deg]"
                />
              </motion.div>
            </div>

            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-500/10 border border-sky-400/25 text-[11px] font-bold text-sky-300 mb-2">
              <Sparkles className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
              <span>{isRegister ? 'פתיחת חשבון עסקי תוך שניות' : 'גישה מיידית לחשבון שלך'}</span>
            </div>

            <h2 className="text-2xl font-black text-white tracking-tight">
              {isRegister ? 'הצטרפו ל־Send now' : 'ברוכים השבים'}
            </h2>
            <p className="text-gray-400 text-xs mt-1 font-medium">
              {isRegister
                ? 'צרו חשבון מאובטח והתחילו לשלוח הודעות בלחיצת כפתור'
                : 'התחברו לניהול קמפיינים, רשימות נמענים ויתרת SMS'}
            </p>
          </div>

          {selectedPackage && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              className="bg-sky-500/10 border border-sky-500/25 rounded-2xl p-3 mb-4 text-center"
            >
              <span className="text-[11px] text-gray-300 block">החבילה שנבחרה:</span>
              <span className="text-sm font-black text-sky-400">
                {selectedPackage.name} ב־₪{selectedPackage.totalPrice.toLocaleString()}
              </span>
            </motion.div>
          )}

          {/* Sliding Tab Switcher */}
          <div className="relative grid grid-cols-2 mb-5 bg-slate-950/70 p-1 rounded-2xl border border-white/10">
            {[
              { id: 'login' as const, label: 'כניסה למערכת' },
              { id: 'register' as const, label: 'הרשמה חדשה' },
            ].map((tab) => {
              const active = authMode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setAuthMode(tab.id);
                    clearEnteredFields();
                  }}
                  className={`relative z-10 py-2.5 text-xs font-extrabold rounded-xl transition-colors cursor-pointer ${
                    active ? 'text-slate-950' : 'text-gray-300 hover:text-white'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="authTabPill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className={`absolute inset-0 rounded-xl shadow-md -z-10 ${
                        isRegister
                          ? 'bg-gradient-to-l from-violet-400 to-sky-400'
                          : 'bg-gradient-to-l from-sky-400 to-cyan-400'
                      }`}
                    />
                  )}
                  {tab.label}
                </button>
              );
            })}
          </div>

          <form onSubmit={handleLogin} autoComplete="off" className="space-y-3.5">
            <AnimatePresence mode="wait">
              {error && (
                <motion.div
                  key="auth-error"
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  className="bg-rose-500/10 border border-rose-500/30 rounded-xl p-3 text-xs text-rose-300 flex items-start gap-2"
                >
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{error}</span>
                </motion.div>
              )}

              {successMessage && (
                <motion.div
                  key="auth-success"
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-3 text-xs text-emerald-300 flex items-start gap-2"
                >
                  <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{successMessage}</span>
                </motion.div>
              )}
            </AnimatePresence>

            <AnimatePresence initial={false}>
              {isRegister && (
                <motion.div
                  key="business-name-field"
                  initial={{ opacity: 0, height: 0, y: -8 }}
                  animate={{ opacity: 1, height: 'auto', y: 0 }}
                  exit={{ opacity: 0, height: 0, y: -8 }}
                  transition={{ duration: 0.22 }}
                  className="overflow-hidden"
                >
                  <label className="block text-xs font-bold text-gray-200 mb-1.5">שם העסק</label>
                  <div className="relative">
                    <span className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none text-gray-400">
                      <User className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <input
                      type="text"
                      name="client_business_name"
                      autoComplete="off"
                      data-lpignore="true"
                      maxLength={100}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="לדוגמה: סטודיו דיגיטל בע״מ"
                      className="w-full bg-slate-950/60 border border-white/15 focus:border-sky-400 focus:outline-none rounded-xl py-2.5 pr-10 pl-4 text-sm transition-all text-white text-right placeholder-gray-500"
                      required={isRegister}
                      disabled={isLoading}
                    />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <div>
              <label className="block text-xs font-bold text-gray-200 mb-1.5">כתובת אימייל</label>
              <div className="relative">
                <span className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none text-gray-400">
                  <Mail className="w-4 h-4" aria-hidden="true" />
                </span>
                <input
                  type="email"
                  name="client_auth_email"
                  autoComplete="off"
                  data-lpignore="true"
                  maxLength={120}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full bg-slate-950/60 border border-white/15 focus:border-sky-400 focus:outline-none rounded-xl py-2.5 pr-10 pl-4 text-sm transition-all text-white text-left placeholder-gray-500 font-medium"
                  required
                  disabled={isLoading}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-200 mb-1.5">סיסמה</label>
              <div className="relative">
                <span className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none text-gray-400">
                  <Lock className="w-4 h-4" aria-hidden="true" />
                </span>
                <input
                  type={showPassword ? 'text' : 'password'}
                  name="client_auth_secret"
                  autoComplete="new-password"
                  data-lpignore="true"
                  value={password}
                  minLength={isRegister ? 8 : undefined}
                  maxLength={128}
                  placeholder={!isRegister ? 'סיסמת כניסה' : 'לפחות 8 תווים'}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-slate-950/60 border border-white/15 focus:border-sky-400 focus:outline-none rounded-xl py-2.5 pr-10 pl-11 text-sm transition-all text-white text-right placeholder-gray-500 font-medium"
                  required
                  disabled={isLoading}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'הסתר סיסמה' : 'הצג סיסמה'}
                  className="absolute inset-y-0 left-0 flex items-center pl-3 text-gray-400 hover:text-white cursor-pointer"
                  title={showPassword ? 'הסתר סיסמה' : 'הצג סיסמה'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}
                </button>
              </div>

              {/* Real-time Password Strength Meter in Register Mode */}
              {isRegister && password.length > 0 && (
                <div className="mt-2 space-y-1">
                  <div className="grid grid-cols-4 gap-1 h-1.5">
                    {[1, 2, 3, 4].map((level) => (
                      <div
                        key={level}
                        className={`rounded-full transition-all duration-300 ${
                          passwordStrength.score >= level ? passwordStrength.barColor : 'bg-white/10'
                        }`}
                      />
                    ))}
                  </div>
                  <div className={`text-[11px] font-bold ${passwordStrength.textColor}`}>
                    חוזק סיסמה: {passwordStrength.label}
                  </div>
                </div>
              )}
            </div>

            {!isRegister && (
              <div className="flex items-center justify-between text-xs px-1 gap-2 flex-wrap">
                <button
                  type="button"
                  role="switch"
                  aria-checked={rememberMe}
                  onClick={() => setRememberMe((prev) => !prev)}
                  disabled={isLoading}
                  className="inline-flex items-center gap-2 text-gray-200 hover:text-white font-bold cursor-pointer py-1 px-1.5 rounded-lg transition-colors"
                >
                  <span
                    className={`w-4 h-4 rounded-md border flex items-center justify-center transition-colors ${
                      rememberMe
                        ? 'bg-[#0EA5E9] border-[#38BDF8] text-slate-950'
                        : 'bg-[#050d1c] border-white/25 text-transparent'
                    }`}
                  >
                    <Check className="w-3 h-3 stroke-[3]" aria-hidden="true" />
                  </span>
                  <span>התחברות אוטומטית (הישאר מחובר)</span>
                </button>

                <button
                  type="button"
                  onClick={handleResetPassword}
                  disabled={isLoading}
                  className="text-sky-400 hover:text-sky-300 font-bold cursor-pointer"
                >
                  שכחתי / איפוס סיסמה
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={isLoading}
              className="group relative overflow-hidden w-full py-3.5 bg-gradient-to-r from-sky-400 via-sky-500 to-indigo-500 text-slate-950 font-black rounded-xl transition-all shadow-lg shadow-sky-500/20 hover:scale-[1.01] active:scale-[0.99] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 mt-2"
            >
              <span className="relative z-10 text-white font-black">
                {isLoading ? 'מאמת נתונים...' : !isRegister ? 'כניסה למערכת' : 'צור חשבון והתחל לשלוח'}
              </span>
              {!isLoading && <Send className="w-4 h-4 text-white relative z-10" aria-hidden="true" />}
            </button>
          </form>

          <div className="relative my-4 flex items-center justify-center">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-white/10" />
            </div>
            <span className="relative px-3 bg-[#091224] text-xs text-gray-400 font-medium">
              או התחברות מהירה עם
            </span>
          </div>

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={isLoading}
            style={{ backgroundColor: '#ffffff', color: '#0f172a' }}
            className="w-full py-3 px-4 rounded-xl border border-slate-200 hover:bg-slate-100 text-sm font-black shadow-md transition-all active:scale-[0.99] flex items-center justify-center gap-3 cursor-pointer disabled:opacity-50 touch-manipulation select-none"
          >
            <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
              />
            </svg>
            <span className="text-slate-900 font-black">
              כניסה באמצעות Google
            </span>
          </button>

          {onOpenAccessibilityStatement && (
            <div className="mt-4 pt-3 border-t border-white/10 flex justify-center">
              <button
                type="button"
                onClick={onOpenAccessibilityStatement}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-sky-300 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
              >
                <Accessibility className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>הצהרת נגישות</span>
              </button>
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
}
