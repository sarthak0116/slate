import type { MetadataRoute } from "next";

/** What a phone shows when Slate is added to its home screen. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Slate",
    short_name: "Slate",
    description: "Placement prep app for students",
    start_url: "/app",
    display: "standalone",
    background_color: "#c3d7e5",
    theme_color: "#c3d7e5",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
