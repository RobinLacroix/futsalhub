import Link from "next/link";

/** Adresse publiée sur les pages légales. Un seul endroit à changer. */
export const LEGAL_EMAIL = "robin.j.lacroix@gmail.com";

export type LegalSection = { title: string; body: React.ReactNode };

export function LegalEmail() {
  return (
    <a href={`mailto:${LEGAL_EMAIL}`} className="text-[#FFB020] underline">
      {LEGAL_EMAIL}
    </a>
  );
}

/** Cadre commun aux mentions légales et à la politique de confidentialité. */
export function LegalPage({
  title,
  updatedAt,
  sections,
}: {
  title: string;
  updatedAt: string;
  sections: LegalSection[];
}) {
  return (
    <main className="min-h-screen bg-[#0E0E10] text-white px-6 py-16">
      <div className="max-w-2xl mx-auto">
        <h1 className="text-3xl font-bold mb-2">{title}</h1>
        <p className="text-white/50 text-sm mb-10">Dernière mise à jour : {updatedAt}</p>

        <div className="space-y-8">
          {sections.map((section) => (
            <section key={section.title}>
              <h2 className="text-lg font-semibold mb-2 text-[#FFB020]">{section.title}</h2>
              <div className="text-white/80 leading-relaxed text-sm">{section.body}</div>
            </section>
          ))}
        </div>

        <nav
          aria-label="Pages légales"
          className="mt-12 pt-6 border-t border-white/10 flex flex-wrap gap-x-6 gap-y-3 text-sm text-white/60"
        >
          <Link href="/" className="hover:text-white">Accueil</Link>
          <Link href="/mentions-legales" className="hover:text-white">Mentions légales</Link>
          <Link href="/privacy" className="hover:text-white">Politique de confidentialité</Link>
        </nav>
      </div>
    </main>
  );
}
