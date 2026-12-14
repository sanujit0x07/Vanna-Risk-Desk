import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Risk Desk by Vanna",
    short_name: "Risk Desk",
    description: "Lending parameters for Solana tokens, proven with a bad-debt replay.",
    start_url: "/",
    display: "standalone",
    background_color: "#f7f7f7",
    theme_color: "#703ae6",
    icons: [
      { src: "/brand/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/brand/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
    ],
  };
}
