"use client";

import { FormEvent, useState } from "react";
import { createClient } from "@/lib/supabase/browser";
import { safeNextPath } from "@/lib/safe-next";
import Link from "next/link";

export default function LoginPage() {
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setBusy(true);
    const formData = new FormData(event.currentTarget);
    const email = String(formData.get("email") ?? "");
    const password = String(formData.get("password") ?? "");
    const username = String(formData.get("username") ?? "");
    try {
      const supabase = createClient();
      const result = mode === "sign-in"
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({
            email,
            password,
            options: {
              data: { username, display_name: username },
              emailRedirectTo: `${window.location.origin}/auth/callback`,
            },
          });
      if (result.error) throw result.error;
      if (mode === "sign-up" && !result.data.session) {
        setMessage("Check your email to confirm your new account.");
      } else {
            const next = safeNextPath(
              new URLSearchParams(window.location.search).get("next"),
              window.location.origin,
            );
            window.location.assign(next);
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Authentication failed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function signInWithGoogle() {
    setMessage("");
    setGoogleBusy(true);
    try {
      const supabase = createClient();
      const next = safeNextPath(
        new URLSearchParams(window.location.search).get("next"),
        window.location.origin,
      );
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
      });
      if (error) throw error;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Google sign-in failed.");
    } finally {
      setGoogleBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-5 py-12">
      <Link href="/" className="mb-8 text-sm text-forge-mint">← SOC Forge by SevenWest</Link>
      <section className="rounded-2xl border border-forge-line bg-forge-panel p-6 sm:p-8">
        <h1 className="text-2xl font-semibold">{mode === "sign-in" ? "Welcome back" : "Create your analyst account"}</h1>
        <p className="mt-2 text-sm text-forge-muted">Use email or Google to save your course and lab progress.</p>
        <button type="button" onClick={signInWithGoogle} disabled={googleBusy || busy} className="mt-6 min-h-11 w-full rounded-lg border border-forge-line px-4 text-sm font-medium hover:border-forge-mint/50 disabled:opacity-60">
          {googleBusy ? "Opening Google…" : "Continue with Google"}
        </button>
        <div className="my-5 flex items-center gap-3 text-xs text-forge-muted"><span className="h-px flex-1 bg-forge-line" />OR EMAIL<span className="h-px flex-1 bg-forge-line" /></div>
        <form onSubmit={submit} className="space-y-4">
          {mode === "sign-up" && (
            <label className="block text-sm">
              Public username
              <input name="username" required minLength={3} maxLength={24} pattern="[A-Za-z0-9_]+" autoComplete="username" className="mt-2 min-h-11 w-full rounded-lg border border-forge-line bg-forge-base px-3" />
            </label>
          )}
          <label className="block text-sm">
            Email
            <input name="email" type="email" required autoComplete="email" className="mt-2 min-h-11 w-full rounded-lg border border-forge-line bg-forge-base px-3" />
          </label>
          <label className="block text-sm">
            Password
            <input name="password" type="password" required minLength={8} autoComplete={mode === "sign-in" ? "current-password" : "new-password"} className="mt-2 min-h-11 w-full rounded-lg border border-forge-line bg-forge-base px-3" />
          </label>
          <button disabled={busy} className="min-h-11 w-full rounded-lg bg-forge-mint px-4 font-semibold text-forge-base disabled:opacity-60">
            {busy ? "Please wait…" : mode === "sign-in" ? "Sign in" : "Create account"}
          </button>
        </form>
        {message && <p role="status" className="mt-4 text-sm text-forge-mint">{message}</p>}
        <p className="mt-5 text-center text-sm text-forge-muted">
          {mode === "sign-in" ? "New here?" : "Already have an account?"}{" "}
          <button type="button" className="text-forge-mint underline" onClick={() => { setMessage(""); setMode(mode === "sign-in" ? "sign-up" : "sign-in"); }}>
            {mode === "sign-in" ? "Create an account" : "Sign in"}
          </button>
        </p>
      </section>
    </main>
  );
}
