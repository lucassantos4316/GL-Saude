import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BrandLogo } from "@/components/BrandLogo";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import { ArrowLeft, LoaderCircle } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "wouter";

export default function PasswordRecovery() {
  const [email, setEmail] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNotice("");
    setError("");

    if (!isSupabaseConfigured) {
      setError("Configure o Supabase para recuperar sua senha.");
      return;
    }

    setSubmitting(true);
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(
        email.trim(),
        { redirectTo: `${window.location.origin}/entrar` }
      );
      if (resetError) throw resetError;
      setNotice(
        "Se o e-mail estiver cadastrado, você receberá um link para redefinir sua senha."
      );
    } catch (requestError) {
      console.error("[PasswordRecovery] Reset request failed:", requestError);
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Não foi possível solicitar a recuperação. Tente novamente."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F8FAFC] px-4 py-8 text-slate-900 sm:px-6">
      <div className="w-full max-w-md">
        <div className="mb-8 flex justify-center sm:mb-10">
          <BrandLogo />
        </div>

        <header className="mb-6 text-center">
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-[#2563EB]">
            Recuperação de senha
          </p>
          <h1 className="text-3xl font-bold tracking-tight">
            Esqueceu sua senha?
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Informe o e-mail da sua conta para receber o link de redefinição.
          </p>
        </header>

        <Card className="rounded-2xl border-0 bg-white shadow-[0_20px_60px_rgba(37, 99, 235,0.10)]">
          <CardContent className="p-5 sm:p-7">
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="recovery-email">E-mail</Label>
                <Input
                  id="recovery-email"
                  type="email"
                  autoComplete="email"
                  required
                  maxLength={320}
                  value={email}
                  onChange={event => setEmail(event.target.value)}
                />
              </div>

              {error && (
                <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">
                  {error}
                </p>
              )}
              {notice && (
                <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800" role="status">
                  {notice}
                </p>
              )}

              <Button
                type="submit"
                disabled={submitting}
                className="h-12 w-full bg-[#2563EB] text-base text-white hover:bg-[#1D4ED8]"
              >
                {submitting && <LoaderCircle className="mr-2 h-4 w-4 animate-spin" />}
                Enviar link de recuperação
              </Button>
            </form>
          </CardContent>
        </Card>

        <div className="mt-6 text-center">
          <Link
            href="/entrar"
            className="inline-flex items-center gap-2 text-sm font-semibold text-[#2563EB] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Voltar para o login
          </Link>
        </div>
      </div>
    </main>
  );
}
