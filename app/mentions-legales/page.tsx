import Link from "next/link";
import { LegalEmail, LegalPage, type LegalSection } from "@/components/legal/LegalPage";

export const metadata = {
  title: "Mentions légales — FutsalHub",
  description: "Éditeur, hébergeur et contact du site et de l'application FutsalHub.",
};

const SECTIONS: LegalSection[] = [
  {
    title: "Éditeur",
    body: (
      <p>
        Le site futsalhub.app et l&apos;application mobile FutsalHub sont édités par Robin Lacroix, à titre
        individuel. Le service est en bêta et gratuit. Directeur de la publication : Robin Lacroix.
      </p>
    ),
  },
  {
    title: "Contact",
    body: (
      <p>
        Pour toute question ou pour signaler un contenu : <LegalEmail />.
      </p>
    ),
  },
  {
    title: "Hébergement",
    body: (
      <ul className="list-disc pl-6 space-y-2">
        <li>
          <strong>Site web</strong> : Vercel Inc., 440 N Barranca Avenue #4133, Covina, CA 91723,
          États-Unis (vercel.com).
        </li>
        <li>
          <strong>Base de données, comptes et fichiers</strong> : Supabase Pte. Ltd., 65 Chulia Street
          #38-02/03, OCBC Centre, Singapour 049513 (supabase.com). La base de données est située à Paris.
        </li>
      </ul>
    ),
  },
  {
    title: "Propriété intellectuelle",
    body: (
      <p>
        Le nom FutsalHub, l&apos;interface et les contenus fournis par l&apos;éditeur ne peuvent pas être
        reproduits sans son accord. Les contenus ajoutés par un club (séances, schémas, documents,
        statistiques) restent ceux du club ou de leurs auteurs.
      </p>
    ),
  },
  {
    title: "Données personnelles",
    body: (
      <p>
        Les données collectées, leur usage et vos droits sont décrits dans la{" "}
        <Link href="/privacy" className="text-[#FFB020] underline">
          politique de confidentialité
        </Link>
        .
      </p>
    ),
  },
];

export default function MentionsLegalesPage() {
  return <LegalPage title="Mentions légales" updatedAt="décembre 2026" sections={SECTIONS} />;
}
