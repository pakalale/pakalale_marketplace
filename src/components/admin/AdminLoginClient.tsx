"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { Eye, EyeOff } from "lucide-react";
import { useAuthStore } from "@/store/authStore";
import { homeForRole } from "@/lib/authRedirect";
import type { LoginCredentials } from "@/types";
import { Button, TextField } from "@/components/pk";
import { FormAlert } from "@/components/auth/AuthFrame";
import Logo from "@/components/brand/Logo";

export default function AdminLoginClient() {
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [checkingAccess, setCheckingAccess] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const router = useRouter();
  const { user, isAuthenticated, login, logout } = useAuthStore();

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginCredentials>();

  useEffect(() => {
    let active = true;

    async function verifyAccess() {
      try {
        const res = await fetch("/api/auth/me");
        if (!active) return;

        if (res.ok) {
          const data = await res.json();
          if (data.user) {
            login(data.user);
            if (data.user.role === "admin") {
              router.replace("/admin");
              return;
            }
            router.replace(homeForRole(data.user.role));
            return;
          }
        } else if (res.status === 401 && isAuthenticated) {
          // Clear stale client-only auth state when no server cookie exists.
          logout();
        }
      } catch {
        if (active && isAuthenticated && user) {
          router.replace(user.role === "admin" ? "/admin" : homeForRole(user.role));
          return;
        }
      } finally {
        if (active) setCheckingAccess(false);
      }
    }

    verifyAccess();
    return () => {
      active = false;
    };
  }, [isAuthenticated, login, logout, router, user]);

  const onSubmit = async (data: LoginCredentials) => {
    setIsLoading(true);
    setError("");
    try {
      const res = await fetch("/api/auth/admin-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: data.email, password: data.password }),
      });

      const result = await res.json();

      if (!res.ok) {
        setError(result.error || "That email and password don't match an admin account");
        return;
      }

      if (result.user?.role !== "admin") {
        setError("This account isn't an admin account.");
        return;
      }

      login(result.user);
      setSuccess("Signed in. Opening admin…");
      router.replace("/admin");
    } catch {
      setError("No connection. Try again.");
    } finally {
      setIsLoading(false);
    }
  };

  if (checkingAccess) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-bg" aria-busy="true" aria-label="Checking access">
        <Logo height={32} />
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-bg p-4">
      <div className="w-full max-w-[420px] rounded-[var(--radius-lg)] border border-line bg-surface p-6 sm:p-8">
        <div className="flex items-center gap-2">
          <Link href="/" aria-label="Pakalale home" className="flex items-center">
            <Logo height={32} priority />
          </Link>
          <span className="rounded-full bg-[#002583] px-2 py-0.5 text-caption font-semibold text-white">Admin</span>
        </div>
        <h1 className="mb-0 mt-5 text-title text-ink">Sign in to admin</h1>
        <p className="mb-5 mt-2 text-body-sm text-ink-muted">For the Pakalale team only. Changes you make here are recorded.</p>

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
          {error && <FormAlert title={error} />}
          {success && <p className="m-0 rounded-[var(--radius-md)] bg-success-soft p-3 text-body-sm text-ink" role="status">{success}</p>}
          <TextField
            id="admin-email"
            label="Work email"
            type="email"
            autoComplete="email"
            error={errors.email?.message}
            {...register("email", {
              required: "Enter your email",
              pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: "Check the email" },
            })}
          />
          <div className="pk-field">
            <label className="pk-label" htmlFor="admin-password">
              Password
            </label>
            <div className={`pk-input ${errors.password ? "pk-input-error" : ""}`}>
              <input id="admin-password" type={showPassword ? "text" : "password"} autoComplete="current-password" {...register("password", { required: "Enter your password" })} />
              <button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword(!showPassword)} className="-mr-2 flex h-11 w-11 flex-none items-center justify-center text-ink-muted hover:text-ink">
                {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
              </button>
            </div>
            {errors.password && (
              <p className="pk-help pk-help-error m-0" role="alert">
                {errors.password.message}
              </p>
            )}
          </div>
          <Button type="submit" variant="primary" size="lg" block loading={isLoading}>
            Continue
          </Button>
        </form>
      </div>
    </div>
  );
}
