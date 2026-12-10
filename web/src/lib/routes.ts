export function routeFor(pathname: string, signedIn: boolean): { redirect: string } | null {
  const inApp = pathname === "/app" || pathname.startsWith("/app/");
  if (inApp && !signedIn) return { redirect: "/signin" };
  if (pathname === "/signin" && signedIn) return { redirect: "/app" };
  return null;
}
