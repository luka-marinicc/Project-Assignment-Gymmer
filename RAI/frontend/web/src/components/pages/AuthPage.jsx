import { Link, useLocation, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import AuthLayout from "../layout/AuthLayout";
import FormInput from "../ui/FormInput";
import PasswordInput from "../ui/PasswordInput";
import Navigation from "../ui/Navigation";
import { API_BASE_URL } from "../../config/api";

export default function AuthPage() {
  const navigate = useNavigate();
  const { state } = useLocation();

  const handleFormSubmit = async (event) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const loginData = Object.fromEntries(formData.entries());

    try {
      const response = await fetch(`${API_BASE_URL}/auth/login`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(loginData),
      });
      const data = await response.json();
      if (!response.ok) {
        alert(`POST /auth/login ${response.status}: ` + (typeof data.detail === "string" ? data.detail : JSON.stringify(data.detail)));
        return;
      }
      localStorage.setItem("access_token", data.access_token);
      const meResponse = await fetch(`${API_BASE_URL}/auth/me`, { headers: { Authorization: `Bearer ${data.access_token}` } });
      const meData = await meResponse.json();
      if (!meResponse.ok) return alert("Failed to fetch current user");
      
      if (meData.profile_completed) navigate("/dashboard");
      else navigate("/profile-setup");
    } catch (error) {
      alert(`POST /auth/login error: ${error.message}`);
    }
  };

  return (
    <>
      <Navigation />
      <AuthLayout>
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }} className="w-full max-w-[450px] bg-[var(--surface-dark)] border border-[var(--border)] rounded-2xl p-8 sm:p-10 shadow-2xl relative z-10 mt-16">
          <h1 className="text-2xl font-semibold text-[var(--text-primary)] mb-6">Sign in</h1>
          {state?.notice && (
            <p role="status" className="mb-6 border border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] p-3 rounded-lg text-sm">{state.notice}</p>
          )}
          <form onSubmit={handleFormSubmit} className="space-y-5">
            <FormInput label="Email" id="email" type="email" placeholder="your@email.com" required />
            <PasswordInput label="Password" id="password" />
            <button type="submit" className="w-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--text-primary)] font-medium py-2.5 rounded-xl transition-colors cursor-pointer">Sign in</button>
          </form>
          <p className="text-center text-sm text-[var(--muted)] mt-6">
            Don't have an account? <Link to="/register" className="text-[var(--accent)] hover:text-[var(--accent-hover)] hover:underline transition-colors">Sign up</Link>
          </p>
        </motion.div>
      </AuthLayout>
    </>
  );
}