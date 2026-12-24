import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Iniciar sesión" };

export default function LoginPage(props: PageProps<"/login">) {
  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight">Iniciar sesión</h1>
      <p className="mt-1.5 text-sm text-muted">Accede con la cuenta que te ha facilitado tu empresa.</p>
      <Suspense fallback={<div className="mt-8 h-72 animate-pulse rounded-2xl bg-surface-muted" />}>
        <LoginFormWithNext searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

async function LoginFormWithNext({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const { next } = await searchParams;
  return <LoginForm next={typeof next === "string" ? next : ""} />;
}
