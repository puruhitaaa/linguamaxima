import { Toaster } from "@linguamaxima/ui/components/sonner";
import { QueryClientProvider } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import {
  HeadContent,
  Outlet,
  Scripts,
  createRootRouteWithContext,
} from "@tanstack/react-router";
import { TanStackRouterDevtools } from "@tanstack/react-router-devtools";
import { ThemeProvider } from "next-themes";

import { GlobalModalsProvider } from "../components/global-modals";
import Header from "../components/header";
import { LanguagePairProvider, useLanguagePair } from "../lib/language-context";
import { getQueryClient } from "../lib/query-client";

import appCss from "../index.css?url";

export interface RouterAppContext {
  queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<RouterAppContext>()({
  head: () => ({
    links: [
      {
        href: "/favicon.ico",
        rel: "icon",
        sizes: "32x32",
      },
      {
        href: "/favicon.svg",
        rel: "icon",
        type: "image/svg+xml",
      },
      {
        href: "/favicon-32x32.png",
        rel: "icon",
        sizes: "32x32",
        type: "image/png",
      },
      {
        href: "/favicon-16x16.png",
        rel: "icon",
        sizes: "16x16",
        type: "image/png",
      },
      {
        href: "/apple-touch-icon.png",
        rel: "apple-touch-icon",
        sizes: "180x180",
      },
      {
        href: "/site.webmanifest",
        rel: "manifest",
      },
      {
        href: appCss,
        rel: "stylesheet",
      },
    ],
    meta: [
      {
        charSet: "utf-8",
      },
      {
        content: "width=device-width, initial-scale=1",
        name: "viewport",
      },
      {
        content: "#0ea5e9",
        name: "theme-color",
      },
      {
        title: "LinguaMaxima — AI-Powered Multi-Language Reader",
      },
      {
        content:
          "Master languages through AI-generated parallel bilingual stories and smart spaced-repetition flashcards.",
        name: "description",
      },
      {
        content: "LinguaMaxima — AI-Powered Multi-Language Reader",
        property: "og:title",
      },
      {
        content:
          "Master languages through AI-generated parallel bilingual stories and smart spaced-repetition flashcards.",
        property: "og:description",
      },
      {
        content: "website",
        property: "og:type",
      },
      {
        content: "https://linguamaxima-web.vercel.app",
        property: "og:url",
      },
      {
        content: "https://linguamaxima-web.vercel.app/og-image.png",
        property: "og:image",
      },
      {
        content: "1200",
        property: "og:image:width",
      },
      {
        content: "630",
        property: "og:image:height",
      },
      {
        content: "image/png",
        property: "og:image:type",
      },
      {
        content:
          "LinguaMaxima — AI-Powered Multi-Language Reader & Spaced Repetition Platform",
        property: "og:image:alt",
      },
      {
        content: "summary_large_image",
        name: "twitter:card",
      },
      {
        content: "LinguaMaxima — AI-Powered Multi-Language Reader",
        name: "twitter:title",
      },
      {
        content:
          "Master languages through AI-generated parallel bilingual stories and smart spaced-repetition flashcards.",
        name: "twitter:description",
      },
      {
        content: "https://linguamaxima-web.vercel.app/og-image.png",
        name: "twitter:image",
      },
      {
        content:
          "LinguaMaxima — AI-Powered Multi-Language Reader & Spaced Repetition Platform",
        name: "twitter:image:alt",
      },
    ],
  }),

  component: RootDocument,
});

function RootDocument() {
  const routeContext = Route.useRouteContext();
  const queryClient = routeContext?.queryClient ?? getQueryClient();

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider
        attribute="class"
        defaultTheme="dark"
        disableTransitionOnChange
        enableSystem
      >
        <LanguagePairProvider>
          <GlobalModalsProvider>
            <DocumentShell />
          </GlobalModalsProvider>
        </LanguagePairProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

function DocumentShell() {
  const { originLanguage } = useLanguagePair();

  return (
    <html
      suppressHydrationWarning
      dir={originLanguage?.code === "ar" ? "rtl" : "ltr"}
      lang={originLanguage?.code || "en"}
    >
      <head>
        <HeadContent />
      </head>
      <body className="min-h-screen bg-background font-sans text-foreground antialiased selection:bg-primary/20 selection:text-primary">
        <a
          className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:font-semibold focus:text-primary-foreground focus:text-sm focus:shadow-lg"
          href="#main-content"
        >
          Skip to main content
        </a>
        <div className="flex min-h-screen flex-col bg-background text-foreground">
          <Header />
          <main
            className="flex-1 bg-background text-foreground"
            id="main-content"
          >
            <Outlet />
          </main>
        </div>
        <Toaster position="top-right" richColors />
        {import.meta.env.DEV ? (
          <TanStackRouterDevtools position="bottom-left" />
        ) : null}
        <Scripts />
      </body>
    </html>
  );
}
