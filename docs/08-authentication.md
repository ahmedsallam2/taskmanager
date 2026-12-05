# Step 8: Sign-in with App Service Authentication (Easy Auth)

## Goal

Until this step, anyone on the internet who knew the URL could open the app and add or delete tasks. Now only accounts from the organization's own **Microsoft Entra ID tenant** can use it.

## Concept

Writing sign-in code (OAuth, tokens, sessions) is a lot of work and easy to get wrong. **App Service Authentication**, known as **Easy Auth**, does it in front of the app with no sign-in code in the app itself:

```mermaid
flowchart LR
    browser[Browser] --> easy[Easy Auth]
    easy -- "not signed in" --> login[Microsoft sign-in page]
    login -- "signed in" --> easy
    easy -- "signed in: request + user headers" --> app[Task Manager app]
```

It works like a reverse proxy that handles authentication: the same idea as **oauth2-proxy** in front of a Kubernetes service, or authentication on an ingress. Requests from users who are not signed in never reach the app.

After sign-in, Easy Auth adds headers with the user's details to every request. The app reads one of them, `X-MS-CLIENT-PRINCIPAL-NAME`, to show who is signed in.

## App changes

| Change | Why |
|---|---|
| `/api/info` returns `user` from `X-MS-CLIENT-PRINCIPAL-NAME` when present | The page can show who is signed in |
| A bar at the top: "Signed in as …" and **Sign out** (links to `/.auth/logout`) | Shown only when Easy Auth is on |
| API calls send `X-Requested-With: XMLHttpRequest` and reload the page on 401 | Easy Auth answers API calls with an error instead of a redirect, so an expired session sends the user back to sign in |
| `server.max-http-request-header-size=64KB` | See [the 400 error below](#problem-400-bad-request-after-sign-in) |

The app changes were deployed first (Release 4). Without Easy Auth the header is absent and the app behaves exactly as before, so the release was safe to ship ahead of the configuration.

## Configuration

Web App → **Settings** → **Authentication** → **Add identity provider**

![Add an identity provider](images/08-add-identity-provider.png)

| Field | Value | Why |
|---|---|---|
| Identity provider | Microsoft | Microsoft Entra ID accounts |
| Tenant type | Workforce configuration (current tenant) | Company accounts (employees and guests) |
| App registration type | Create new app registration | Azure registers the app in Entra ID so it can request sign-ins |
| Name | `sallam-taskmanager-auth` | Name of the app registration |
| Client secret expiration | 180 days (default) | The secret Easy Auth uses to talk to Entra ID |
| Supported account types | **Current tenant - Single tenant** | Only accounts from the organization's tenant. Any other account is refused |
| Restrict access | **Require authentication** | Nobody reaches the app without signing in |
| Unauthenticated requests | HTTP 302 Found redirect | Browsers are sent to the sign-in page automatically |
| Token store | On | Keeps the user's tokens so the app could call other APIs on their behalf |
| Permissions | `User.Read` (default) | Read the signed-in user's basic profile |

### What Azure created

| Item | Where |
|---|---|
| App registration `sallam-taskmanager-auth` | Microsoft Entra ID → App registrations |
| Client secret | Stored in the App Setting `MICROSOFT_PROVIDER_AUTHENTICATION_SECRET` |
| Redirect URI `https://<app>/.auth/login/aad/callback` | On the app registration |

> ⚠️ The client secret brings a secret back into the App Settings, after [step 6](06-managed-identity.md) removed the database password. Unlike the database login, this secret cannot simply be replaced by the app's managed identity in this setup. In production it would belong in **Key Vault**, referenced from the App Setting. It also expires: it must be renewed before the 180 days run out, or sign-in stops working.

## Tests

### Signed in

After signing in with an organization account, the app shows the user and a **Sign out** button:

![Signed in](images/08-signed-in.png)

### Account from another tenant (negative test)

The browser first picked an account from a different tenant (another company domain). Entra ID refused it:

> Selected user account does not exist in tenant '…' and cannot access the application … The account needs to be added as an external user in the tenant first.

This is the **Single tenant** setting working as intended. Signing in again with an account from the app's own tenant succeeded.

### No sign-in at all (negative test)

Requests sent from outside, with no sign-in session:

| Request | Result |
|---|---|
| `GET /` (the page) | 401 |
| `GET /api/tasks` | 401 |
| `GET /api/tasks` with `X-Requested-With: XMLHttpRequest` | 403 |
| `DELETE /api/tasks/1` | 401 |

Nothing reaches the app without signing in, including changes to data.

## Problem: 400 Bad Request after sign-in

### Symptom

Sign-in succeeded, then the app answered with a Tomcat error page: **HTTP Status 400 – Bad Request**.

### Cause

After sign-in, Easy Auth adds the user's ID token, access token and claims as request headers. Together they are larger than **8 KB**, Tomcat's default limit for request headers, so Tomcat refused the request before it reached the app code. The same thing happens in nginx as "400 Request Header Or Cookie Too Large", fixed there with `large_client_header_buffers`.

### Reproduced locally

| Request | Before the fix | After the fix |
|---|---|---|
| 12 KB header | ❌ 400 | — |
| 24 KB of headers | — | ✅ 200, user read correctly |

### Fix

One line in `application.properties` (Release 5):

```properties
server.max-http-request-header-size=64KB
```

This only shows up with a real sign-in on Azure, which is why testing in the real environment matters.

## Known gap

API calls without a session get **403** when they send `X-Requested-With`, but the page only reloaded on **401**. When a session expired, the page showed an error message instead of going back to the sign-in page.

✅ **Fixed in Release 6** ([step 9](09-monitoring.md#app-change-release-6)): the page reloads on 403 as well as 401.
