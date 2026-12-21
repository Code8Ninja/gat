import "@fontsource/space-grotesk/latin-500.css";
import "@fontsource/space-grotesk/latin-700.css";
import "@fontsource/barlow-condensed/latin-800-italic.css";
import "@fontsource/orbitron/latin-900.css";
import "./globals.css";
export const metadata = {
  title: "Riftvault — Genesis Packs",
  description:
    "Open limited generative art packs and explore the Riftvault collection.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
