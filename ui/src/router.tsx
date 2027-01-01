import { createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import { AppShell } from "./App";
import { ProfilePage } from "./pages/ProfilePage";
import { ReviewDetailPage } from "./pages/ReviewDetailPage";
import { ReviewsPage } from "./pages/ReviewsPage";
import { ThreadDetailPage } from "./pages/ThreadDetailPage";
import { ThreadsPage } from "./pages/ThreadsPage";

const rootRoute = createRootRoute({ component: AppShell });

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: ThreadsPage,
});

const threadRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/threads/$threadId",
  component: function ThreadRoute() {
    const { threadId } = threadRoute.useParams();
    return <ThreadDetailPage threadId={threadId} />;
  },
});

const reviewsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/reviews",
  component: ReviewsPage,
});

const reviewDetailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/reviews/$owner/$repo/$number",
  component: function ReviewDetailRoute() {
    const { owner, repo, number } = reviewDetailRoute.useParams();
    return <ReviewDetailPage owner={owner} repo={repo} number={Number(number)} />;
  },
});

const profileRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/profile",
  component: ProfilePage,
});

const routeTree = rootRoute.addChildren([
  indexRoute,
  threadRoute,
  reviewsRoute,
  reviewDetailRoute,
  profileRoute,
]);

export const router = createRouter({
  routeTree,
  defaultPreload: "intent",
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
