import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom"; 
import { motion } from "framer-motion";
import AuthLayout from "../layout/AuthLayout";
import FormError from "../ui/FormError";
import FormInput from "../ui/FormInput";
import PasswordInput from "../ui/PasswordInput";
import Navigation from "../ui/Navigation";
import { API_BASE_URL } from "../../config/api";
import { NETWORK_ERROR, getApiErrorMessage } from "../../lib/apiErrors";
import { getToken, saveToken } from "../../lib/session";

const FIELD_LABELS = { username: "Username", email: "Email", password: "Password" };
const ACCOUNT_CREATED = "Your account was created. Sign in to continue.";

export default function RegisterPage() {
  const navigate = useNavigate();
  // Checked once so that signing in below can continue to profile setup.
  const [wasSignedIn] = useState(() => !!getToken());
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const handleFormSubmit = async (event) => {
    event.preventDefault();
    setError(null);

    const formData = new FormData(event.currentTarget);
    const data = Object.fromEntries(formData.entries());

    if (data.password !== data.repeatPassword) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);
    let registered = false;

    try {
      const registerResponse = await fetch(`${API_BASE_URL}/auth/register`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: data.username, email: data.email, password: data.password }),
      });

      if (!registerResponse.ok) {
        setError(await getApiErrorMessage(registerResponse, FIELD_LABELS));
        return;
      }
      registered = true;

      const loginResponse = await fetch(`${API_BASE_URL}/auth/login`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: data.email, password: data.password }),
      });

      if (loginResponse.ok) {
        const loginData = await loginResponse.json();
        saveToken(loginData.access_token);
        navigate('/profile-setup');
      } else {
        navigate('/profile', { state: { notice: ACCOUNT_CREATED } });
      }
    } catch (err) {
      console.error("Registration failed:", err);
      // Retrying after the account exists would only report a duplicate email.
      if (registered) navigate('/profile', { state: { notice: ACCOUNT_CREATED } });
      else setError(NETWORK_ERROR);
    } finally {
      setLoading(false);
    }
  };

  if (wasSignedIn) return <Navigate to="/dashboard" replace />;

  return (
    <>
      <Navigation />
      <AuthLayout>
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }} className="w-full max-w-[500px] bg-[var(--surface-dark)] border border-[var(--border)] rounded-2xl p-8 shadow-2xl relative z-10 mt-16">
          <h1 className="text-2xl font-semibold text-[var(--text-primary)] mb-6">Sign up</h1>
          <FormError message={error} />
          <form onSubmit={handleFormSubmit} className="space-y-4">
            <FormInput label="Username" id="username" placeholder="johndoe" autoComplete="username" minLength={3} maxLength={50} required />
            <FormInput label="Email" id="email" type="email" placeholder="your@email.com" autoComplete="email" required />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <PasswordInput label="Password" id="password" autoComplete="new-password" minLength={8} maxLength={128} />
              <PasswordInput label="Repeat Password" id="repeatPassword" autoComplete="new-password" />
            </div>
            <p className="text-xs text-[var(--muted)]">Use at least 8 characters for your password.</p>
            <button type="submit" disabled={loading} className={`w-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--text-primary)] font-medium py-2.5 rounded-xl transition-colors mt-4 ${loading ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'}`}>
              {loading ? "Creating..." : "Sign up"}
            </button>
          </form>
          <p className="text-center text-sm text-[var(--muted)] mt-6">
            Already have an account? <Link to="/profile" className="text-[var(--accent)] hover:text-[var(--accent-hover)] hover:underline transition-colors">Sign in</Link>
          </p>
        </motion.div>
      </AuthLayout>
    </>
  );
}