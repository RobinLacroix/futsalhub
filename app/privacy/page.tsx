import { LegalEmail, LegalPage, type LegalSection } from "@/components/legal/LegalPage";

export const metadata = {
  title: "Politique de confidentialité — FutsalHub",
  description: "Politique de confidentialité de l'application FutsalHub.",
};

const SECTIONS: LegalSection[] = [
  {
    title: "Responsable du traitement",
    body: (
      <p>
        FutsalHub est édité par Robin Lacroix, à titre individuel. Pour toute question relative
        à vos données personnelles, contactez{" "}
        <LegalEmail />.
      </p>
    ),
  },
  {
    title: "Données collectées",
    body: (
      <>
        <p>FutsalHub collecte les données suivantes, strictement nécessaires au fonctionnement du service :</p>
        <ul className="list-disc pl-6 space-y-1 mt-2">
          <li>
            Données de compte : adresse e-mail, nom, mot de passe (stocké de façon chiffrée) et, si vous les
            renseignez, téléphone et pays.
          </li>
          <li>
            Fiche joueur, remplie par le staff : nom, âge ou date de naissance, téléphone, poste, pied fort,
            numéro, et, le cas échéant, nom et téléphone d&apos;un parent.
          </li>
          <li>
            Suivi sportif, rempli par le staff : présences, retards et motifs d&apos;absence, statistiques de
            match, cartons, tests physiques, évaluations, plan individuel et notes du staff.
          </li>
          <li>
            Réponses des joueurs : questionnaires d&apos;après séance et d&apos;après match (effort ressenti,
            forme, plaisir, auto-évaluation), votes et réponses au plan individuel.
          </li>
          <li>
            Messages et documents publiés dans l&apos;équipe, et leur consultation par les joueurs.
          </li>
          <li>Jeton de notification push, si vous autorisez les notifications sur l&apos;application mobile.</li>
          <li>
            <strong>Données de santé</strong> : les douleurs déclarées par le joueur (zone du corps,
            intensité, commentaire) et les blessures ou indisponibilités enregistrées par le staff (type,
            zone, durée, date de retour prévue). Elles sont visibles par le staff du club. Il s&apos;agit
            d&apos;une catégorie particulière de données au sens du RGPD (article 9).
          </li>
          <li>
            Photos, si vous choisissez d&apos;importer une image ou un document depuis votre appareil
            (ex. photo de profil). L&apos;accès à votre photothèque n&apos;est déclenché que par cette
            action volontaire.
          </li>
          <li>
            Voix, si vous utilisez la saisie vocale pendant un match : le son est transcrit par le service
            de reconnaissance vocale de votre téléphone (Apple ou Google), qui peut le traiter sur ses
            serveurs. FutsalHub ne conserve pas l&apos;enregistrement.
          </li>
        </ul>
        <p className="mt-2">
          FutsalHub n&apos;utilise aucun outil d&apos;analytics ou de tracking publicitaire tiers.
        </p>
      </>
    ),
  },
  {
    title: "Finalité du traitement",
    body: (
      <p>
        Ces données sont utilisées exclusivement pour faire fonctionner le service : gestion des équipes et
        des joueurs, suivi des séances et des matchs, envoi de notifications liées à l&apos;activité de votre
        club (convocations, rappels). Aucune donnée n&apos;est utilisée à des fins publicitaires.
      </p>
    ),
  },
  {
    title: "Base légale",
    body: (
      <p>
        Le traitement repose sur l&apos;exécution du service auquel vous ou votre club avez souscrit
        (exécution du contrat) et, pour les notifications, sur votre consentement explicite.
        Les données de santé reposent sur le consentement explicite du joueur (article 9.2.a du RGPD).
        Il est demandé au joueur avant sa première déclaration de douleur, et sa date est conservée.
        Déclarer une douleur est toujours facultatif. Avant d&apos;enregistrer lui-même une blessure, le
        staff doit avoir obtenu l&apos;accord du joueur. Ce consentement peut être retiré à tout moment, en
        demandant la suppression des données concernées.
      </p>
    ),
  },
  {
    title: "Joueurs mineurs",
    body: (
      <>
        <p>
          Un club peut suivre des joueurs mineurs. Avant de créer leur fiche, il doit informer leurs parents
          (ou représentants légaux) des données enregistrées et de leur usage.
        </p>
        <ul className="list-disc pl-6 space-y-1 mt-2">
          <li>
            Avant 15 ans, un joueur ne peut créer un compte, répondre à un questionnaire ou déclarer une
            douleur qu&apos;avec l&apos;accord de ses parents.
          </li>
          <li>
            Le staff ne doit enregistrer les données de santé d&apos;un joueur mineur qu&apos;avec
            l&apos;accord de ses parents.
          </li>
          <li>
            Les parents peuvent demander à consulter, corriger ou supprimer les données de leur enfant, en
            écrivant à <LegalEmail />.
          </li>
        </ul>
      </>
    ),
  },
  {
    title: "Hébergement et sécurité",
    body: (
      <p>
        Les données sont hébergées et sécurisées via Supabase (base de données et authentification), sur
        des serveurs situés à Paris. Les échanges entre l&apos;application et les serveurs sont chiffrés (HTTPS). L&apos;accès aux données
        d&apos;un club est restreint par des règles d&apos;isolation au niveau de la base de données, garantissant
        qu&apos;un utilisateur ne peut accéder qu&apos;aux données de son ou ses club(s).
      </p>
    ),
  },
  {
    title: "Partage des données",
    body: (
      <>
        <p>
          FutsalHub ne vend aucune donnée personnelle et ne les partage avec aucun tiers à des fins
          commerciales ou publicitaires. Le service s&apos;appuie sur ces prestataires techniques :
        </p>
        <ul className="list-disc pl-6 space-y-1 mt-2">
          <li>Supabase : base de données, comptes et fichiers.</li>
          <li>Vercel : hébergement du site web.</li>
          <li>Brevo : envoi des e-mails de compte (confirmation, mot de passe oublié).</li>
          <li>Apple, Google et Expo : envoi des notifications sur l&apos;application mobile.</li>
          <li>
            YouTube (Google) : lecture des vidéos partagées par le staff. YouTube peut alors déposer ses
            propres cookies.
          </li>
        </ul>
        <p className="mt-2">
          Certains de ces prestataires sont établis hors de l&apos;Union européenne, notamment aux États-Unis
          et à Singapour, et peuvent y traiter des données.
        </p>
      </>
    ),
  },
  {
    title: "Durée de conservation",
    body: (
      <p>
        Les données sont conservées tant que le compte ou le club reste actif sur FutsalHub. En cas de
        suppression d&apos;un joueur, les données sont conservées en statut &laquo; Parti &raquo; (aucune perte
        d&apos;historique) sauf demande explicite de suppression définitive. Vous pouvez supprimer votre
        compte vous-même depuis les paramètres : votre accès et vos données de compte sont effacés, mais
        votre historique sportif reste dans le club. Pour l&apos;effacer aussi, écrivez-nous.
      </p>
    ),
  },
  {
    title: "Vos droits",
    body: (
      <p>
        Conformément au RGPD, vous disposez d&apos;un droit d&apos;accès, de rectification, d&apos;effacement,
        de limitation, d&apos;opposition et de portabilité de vos données. Pour exercer ces droits,
        contactez <LegalEmail />. Vous pouvez aussi adresser une réclamation à la CNIL (cnil.fr).
      </p>
    ),
  },
  {
    title: "Modifications",
    body: (
      <p>
        Cette politique peut être mise à jour. La date de dernière mise à jour figure en haut de cette page.
      </p>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <LegalPage title="Politique de confidentialité" updatedAt="décembre 2026" sections={SECTIONS} />
  );
}
