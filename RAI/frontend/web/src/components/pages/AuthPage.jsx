import { useState } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { motion } from "framer-motion";
import AuthLayout from "../layout/AuthLayout";
import FormError from "../ui/FormError";
import FormInput from "../ui/FormInput";
import PasswordInput from "../ui/PasswordInput";
import Navigation from "../ui/Navigation";
import { API_BASE_URL } from "../../config/api";
import { NETWORK_ERROR, getApiErrorMessage } from "../../lib/apiErrors";
import { saveToken, useToken } from "../../lib/session";

const FIELD_LABELS = { email: "Email", password: "Password" };

export default function AuthPage() {
  const token = useToken();
  const { state } = useLocation();
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const handleFormSubmit = async (event) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const loginData = Object.fromEntries(formData.entries());

    setError(null);
    setLoading(true);

    try {
      const response = await fetch(`${API_BASE_URL}/auth/login`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(loginData),
      });
      if (!response.ok) {
        setError(await getApiErrorMessage(response, FIELD_LABELS));
        return;
      }

      const data = await response.json();
      saveToken(data.access_token);
    } catch (err) {
      console.error("Sign in failed:", err);
      setError(NETWORK_ERROR);
    } finally {
      setLoading(false);
    }
  };

  // The dashboard loads the account, redirects incomplete profiles to setup and
  // returns expired sessions here.
  if (token) return <Navigate to="/dashboard" replace />;

  return (
    <>
      <Navigation />
      <AuthLayout>
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }} className="w-full max-w-[450px] bg-[var(--surface-dark)] border border-[var(--border)] rounded-2xl p-8 sm:p-10 shadow-2xl relative z-10 mt-16">
          <h1 className="text-2xl font-semibold text-[var(--text-primary)] mb-6">Sign in</h1>
          {state?.notice && !error && (
            <p role="status" className="mb-6 border border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] p-3 rounded-lg text-sm">{state.notice}</p>
          )}
          <FormError message={error} />
          <form onSubmit={handleFormSubmit} className="space-y-5">
            <FormInput label="Email" id="email" type="email" placeholder="your@email.com" autoComplete="email" required />
            <PasswordInput label="Password" id="password" autoComplete="current-password" />
            <button type="submit" disabled={loading} className={`w-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--text-primary)] font-medium py-2.5 rounded-xl transition-colors ${loading ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'}`}>
              {loading ? "Signing in..." : "Sign in"}
            </button>
          </form>
          <p className="text-center text-sm text-[var(--muted)] mt-6">
            Don't have an account? <Link to="/register" className="text-[var(--accent)] hover:text-[var(--accent-hover)] hover:underline transition-colors">Sign up</Link>
          </p>
        </motion.div>
      </AuthLayout>
    </>
  );
}