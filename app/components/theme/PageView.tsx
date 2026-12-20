import { useState, type FormEvent } from "react";
import type { Page } from "~/db/schema";
import type { NormalizedSiteSettings } from "~/components/theme/ThemeTokens";

interface PageViewProps {
  page: Page;
  settings: NormalizedSiteSettings;
  isPreview?: boolean;
}

export function PageView({
  page,
  settings,
  isPreview = false,
}: PageViewProps) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState<"idle" | "submitting" | "success" | "error">("idle");
  const [errorText, setErrorText] = useState<string | null>(null);

  const isArabic = settings.siteInfo.locale.startsWith("ar");
  const containerClass =
    page.template === "full_width" || page.template === "landing"
      ? "mx-auto max-w-6xl px-4 py-10"
      : "mx-auto max-w-3xl px-4 py-10";

  async function handleContactSubmit(e: FormEvent) {
    e.preventDefault();
    if (isPreview) return;

    setStatus("submitting");
    setErrorText(null);
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, subject, message }),
      });
      if (res.ok) {
        setStatus("success");
        setName("");
        setEmail("");
        setSubject("");
        setMessage("");
      } else {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setErrorText(data.error ?? "Unable to submit message.");
        setStatus("error");
      }
    } catch {
      setErrorText("Network error. Please try again.");
      setStatus("error");
    }
  }

  return (
    <section className={containerClass}>
      <header className="mb-8 border-b border-[var(--cms-border)] pb-6">
        <h1 className="font-serif text-3xl font-bold tracking-tight sm:text-4xl">
          {page.title}
        </h1>
      </header>

      <div
        className="prose-editorial"
        dangerouslySetInnerHTML={{ __html: page.contentHtml }}
      />

      {page.template === "contact" && (
        <div className="mt-10 rounded-[var(--cms-radius)] border border-[var(--cms-border)] bg-[var(--cms-surface)] p-6 sm:p-8">
          <h2 className="font-serif text-2xl font-bold">
            {isArabic ? "أرسل رسالة" : "Send a Message"}
          </h2>
          <form
            action="/api/contact"
            method="post"
            onSubmit={handleContactSubmit}
            className="mt-5 space-y-4"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[var(--cms-text-muted)]">
                  {isArabic ? "الاسم" : "Name"}
                </label>
                <input
                  type="text"
                  name="name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-md border border-[var(--cms-border)] bg-[var(--cms-bg)] px-3 py-2 text-sm focus:border-[var(--cms-primary)] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[var(--cms-text-muted)]">
                  {isArabic ? "البريد الإلكتروني" : "Email"}
                </label>
                <input
                  type="email"
                  name="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-md border border-[var(--cms-border)] bg-[var(--cms-bg)] px-3 py-2 text-sm focus:border-[var(--cms-primary)] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[var(--cms-text-muted)]">
                {isArabic ? "الموضوع" : "Subject"}
              </label>
              <input
                type="text"
                name="subject"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full rounded-md border border-[var(--cms-border)] bg-[var(--cms-bg)] px-3 py-2 text-sm focus:border-[var(--cms-primary)] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[var(--cms-text-muted)]">
                {isArabic ? "الرسالة" : "Message"}
              </label>
              <textarea
                name="message"
                rows={5}
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="w-full rounded-md border border-[var(--cms-border)] bg-[var(--cms-bg)] px-3 py-2 text-sm focus:border-[var(--cms-primary)] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={status === "submitting" || isPreview}
              className="rounded-md bg-[var(--cms-primary)] px-6 py-2.5 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
            >
              {status === "submitting"
                ? isArabic
                  ? "جاري الإرسال..."
                  : "Sending..."
                : isArabic
                  ? "إرسال"
                  : "Send Message"}
            </button>

            {status === "success" && (
              <p className="text-sm font-medium text-[var(--cms-primary)]">
                {isArabic
                  ? "تم استلام رسالتك بنجاح."
                  : "Thank you. Your message has been received."}
              </p>
            )}
            {status === "error" && errorText && (
              <p className="text-sm font-medium text-red-600">{errorText}</p>
            )}
          </form>
        </div>
      )}
    </section>
  );
}
