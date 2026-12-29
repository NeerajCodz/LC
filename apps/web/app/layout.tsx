import { Flower2 } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { ThemeSwitcher } from "../components/ThemeSwitcher";
import { themeBootScript } from "../lib/theme";
import "./globals.css";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="current" suppressHydrationWarning>
      <head>
        <script
          id="color-theme"
          dangerouslySetInnerHTML={{ __html: themeBootScript }}
        />
      </head>
      <body className="lc-shell-body">
        <header className="lc-header">
          <Link href="/" className="lc-brand" aria-label="Living Colors home">
            <Flower2 size={27} strokeWidth={1} aria-hidden="true" />
            <span>LC</span>
          </Link>
          <nav className="lc-nav" aria-label="Main navigation">
            <Link href="/">Home</Link>
            <Link href="/gallery/">Gallery</Link>
          </nav>
          <ThemeSwitcher />
        </header>
        {children}
        <footer className="lc-footer">
          <span className="lc-footer-wordmark">
            <Flower2 size={16} aria-hidden="true" />
            <span>living colors</span>
            <small>by NeerajCodz</small>
          </span>
        </footer>
      </body>
    </html>
  );
}
