import type { MetadataRoute } from "next"

// Makes OneCart360 installable to the home screen (PWA).
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "OneCart360 - Smart Home Inventory",
    short_name: "OneCart360",
    description: "Track what your family has at home, and build the shopping cart from it.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#ffffff",
    theme_color: "#16a34a",
    categories: ["shopping", "lifestyle", "productivity"],
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  }
}
