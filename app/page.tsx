"use client";

import { SignInButton, UserButton, useAuth } from "@clerk/nextjs";
import { Dashboard } from "@/components/Dashboard";
import { PublicTools } from "@/components/PublicTools";

export default function Home() {
  const { isLoaded, isSignedIn } = useAuth();

  return (
    <main className="shell">
      <header className="header">
        <div>
          <div className="logo">LendLoop</div>
          <div className="muted small">Neighborhood tool lending</div>
        </div>
        {isLoaded && !isSignedIn && (
          <SignInButton mode="modal">
            <button>Sign in to lend or borrow</button>
          </SignInButton>
        )}
        {isLoaded && isSignedIn && <UserButton />}
      </header>

      {(!isLoaded || !isSignedIn) && (
        <>
        <section className="hero">
          <h1>Borrow what you need. Lend what you don't.</h1>
          <p>
            LendLoop helps neighbors share useful tools without sharing owner details publicly.
            Sign in to list a tool, request a loan, and track reminders.
          </p>
        </section>
        <section className="section">
          <div className="section-title">
            <h2>Available tools</h2>
            <span className="muted small">Public listings show only names and categories.</span>
          </div>
          <PublicTools />
        </section>
        </>
      )}

      {isLoaded && isSignedIn && <Dashboard />}
    </main>
  );
}
