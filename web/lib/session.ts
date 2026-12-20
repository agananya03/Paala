import { forgetForecast } from "./savedForecast";
import { UserManager, WebStorageStateStore } from "oidc-client-ts";

const issuer = process.env.NEXT_PUBLIC_COGNITO_ISSUER;
const clientId = process.env.NEXT_PUBLIC_COGNITO_CLIENT_ID;
const domain = process.env.NEXT_PUBLIC_COGNITO_DOMAIN;
export const apiBase = (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/+$/, "");
// Demo deployment branch: bypass Cognito Hosted UI. Set NEXT_PUBLIC_DEMO_NO_AUTH=0 to restore auth.
export const demoNoAuth = process.env.NODE_ENV !== "test" && process.env.NEXT_PUBLIC_DEMO_NO_AUTH !== "0";
export const configured = demoNoAuth || !!(issuer?.startsWith("https://") && clientId &&
  domain?.startsWith("https://") && apiBase.startsWith("https://"));

let manager: UserManager | undefined;

function client() {
  if (!configured) throw new Error("Account service unavailable");
  return manager ??= new UserManager({
    authority: issuer!,
    client_id: clientId!,
    redirect_uri: window.location.origin + "/auth/callback",
    response_type: "code",
    scope: "openid email",
    loadUserInfo: false,
    userStore: new WebStorageStateStore({ store: window.sessionStorage }),
    stateStore: new WebStorageStateStore({ store: window.sessionStorage }),
  });
}

export async function signIn() {
  const returnTo = location.pathname + location.hash;
  await client().signinRedirect({ state: { returnTo } });
}

export async function finishLogin() {
  const user = await client().signinRedirectCallback();
  forgetForecast();
  const path = (user.state as {returnTo?: string} | undefined)?.returnTo;
  const target = new URL(path || "/fields", location.origin);
  location.replace(target.origin === location.origin ? target.href : "/fields");
}

export async function signOut() {
  forgetForecast();
  await client().removeUser();
  const url = new URL("/logout", domain);
  url.searchParams.set("client_id", clientId!);
  url.searchParams.set("logout_uri", location.origin + "/");
  location.replace(url.href);
}

export async function forecastOwner() {
  if (demoNoAuth) return "demo-user";
  if (!configured) return "";
  const user = await client().getUser();
  return user && !user.expired && user.profile.sub ? JSON.stringify([issuer, clientId, user.profile.sub]) : "";
}

export async function accessToken() {
  if (demoNoAuth) return "demo-no-auth";
  if (!configured) return null;
  const user = await client().getUser();
  if (!user) return null;
  if (!user.expired) return user.access_token;
  if (!user.refresh_token) return null;
  return (await client().signinSilent())?.access_token ?? null;
}

export function onExpired(callback: () => void) {
  return client().events.addAccessTokenExpired(callback);
}
