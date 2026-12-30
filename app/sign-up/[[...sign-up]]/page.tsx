import { SignUp } from "@clerk/nextjs";

export default function SignUpPage() {
  return (
    <main className="auth-card">
      <SignUp />
    </main>
  );
}
