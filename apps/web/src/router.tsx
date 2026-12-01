import { buttonVariants } from "@linguamaxima/ui/components/button";
import {
  Link,
  createRouter as createTanStackRouter,
} from "@tanstack/react-router";
import type { ErrorComponentProps } from "@tanstack/react-router";
import { AlertTriangle, Compass, Home } from "lucide-react";

import Loader from "./components/loader";
import { getQueryClient } from "./lib/query-client";
import { routeTree } from "./routeTree.gen";

function RouterNotFound() {
  return (
    <div className="container mx-auto max-w-2xl space-y-5 px-4 py-20 text-center">
      <div className="mx-auto flex size-16 items-center justify-center rounded-2xl border border-border bg-card text-primary">
        <Compass className="size-8" />
      </div>
      <div className="space-y-2">
        <h1 className="font-extrabold text-3xl text-foreground tracking-tight">
          404 — Page Not Found
        </h1>
        <p className="text-muted-foreground text-sm">
          The page or story you requested does not exist or has moved.
        </p>
      </div>
      <Link
        className={buttonVariants({
          className: "gap-2 font-semibold",
        })}
        to="/"
      >
        <Home className="size-4" />
        Back to Stories
      </Link>
    </div>
  );
}

function RouterError({ reset }: ErrorComponentProps) {
  return (
    <div className="container mx-auto max-w-2xl space-y-5 px-4 py-20 text-center">
      <div className="mx-auto flex size-16 items-center justify-center rounded-2xl border border-destructive/30 bg-destructive/10 text-destructive">
        <AlertTriangle className="size-8" />
      </div>
      <div className="space-y-2">
        <h1 className="font-extrabold text-2xl text-foreground tracking-tight">
          Something went wrong
        </h1>
        <p className="text-muted-foreground text-sm">
          We couldn&apos;t complete this request right now. Please try again or
          return to Stories.
        </p>
      </div>
      <div className="flex items-center justify-center gap-3">
        <button
          className={buttonVariants({ variant: "outline" })}
          onClick={reset}
          type="button"
        >
          Try again
        </button>
        <Link
          className={buttonVariants({
            className: "gap-2 font-semibold",
          })}
          to="/"
        >
          <Home className="size-4" />
          Back to Stories
        </Link>
      </div>
    </div>
  );
}

export const getRouter = () => {
  const queryClient = getQueryClient();
  const router = createTanStackRouter({
    context: { queryClient },
    defaultErrorComponent: RouterError,
    defaultNotFoundComponent: RouterNotFound,
    defaultPendingComponent: () => <Loader />,
    defaultPreloadStaleTime: 0,
    routeTree,
    scrollRestoration: true,
  });

  return router;
};

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
