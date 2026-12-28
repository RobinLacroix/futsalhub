import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

// Polices embarquées dans app/fonts (licence OFL) : next/font/google les
// téléchargeait à chaque build et le faisait échouer par intermittence.
const syne = localFont({
  src: [
    { path: "./fonts/Syne.woff2", weight: "400", style: "normal" },
    { path: "./fonts/Syne.woff2", weight: "600", style: "normal" },
    { path: "./fonts/Syne.woff2", weight: "700", style: "normal" },
    { path: "./fonts/Syne.woff2", weight: "800", style: "normal" },
  ],
  variable: "--font-syne",
});

const inter = localFont({
  src: [
    { path: "./fonts/Inter.woff2", weight: "400", style: "normal" },
    { path: "./fonts/Inter.woff2", weight: "500", style: "normal" },
    { path: "./fonts/Inter.woff2", weight: "600", style: "normal" },
  ],
  variable: "--font-inter",
});

// Police display du webapp — identique à celle chargée en .ttf côté mobile
// (mobile/assets/fonts/Archivo-*.ttf), pour que titres et gros chiffres
// rendent pareil sur les deux apps.
const archivo = localFont({
  src: [
    { path: "./fonts/Archivo.woff2", weight: "600", style: "normal" },
    { path: "./fonts/Archivo.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-archivo",
});

// "Archivo Condensed" (utilisée en .ttf côté mobile) n'existe pas comme
// famille statique distincte sur Google Fonts / next/font — Archivo Narrow
// Bold est le substitut le plus proche pour les en-têtes de tableau condensés.
const archivoCondensed = localFont({
  src: [
    { path: "./fonts/ArchivoNarrow.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-archivo-condensed",
});

export const metadata: Metadata = {
  title: "FutsalHub — Conçu pour le terrain",
  description: "Séances, analyses de matchs, schémas tactiques et bibliothèque d'exercices.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr" className="dark">
      <body className={`${syne.variable} ${inter.variable} ${archivo.variable} ${archivoCondensed.variable} antialiased`}>
        {children}
      </body>
    </html>
  );
}
