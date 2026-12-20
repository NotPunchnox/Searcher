import "./globals.css";

export const metadata = {
  title: "Searcher — OSINT éducatif",
  description:
    "Moteur de recherche OSINT éducatif utilisant uniquement des sources publiques et légales.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
