import type { ReactNode } from "react";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" style={{ colorScheme: "light" }}>
      <body
        style={{
          margin: 0,
          background: "#f8f5f1",
          color: "#28201d",
          font: "1rem/1.55 system-ui, sans-serif",
        }}
      >
        {children}
      </body>
    </html>
  );
}
