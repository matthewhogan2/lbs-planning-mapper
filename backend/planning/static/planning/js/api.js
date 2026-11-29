// api.js: the one place the front end talks to the Django REST API.
// Every request goes through api(), so errors and CSRF are handled the same way everywhere.

function getCookie(name) {
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

/**
 * Fetch JSON from the API.
 * Throws an Error whose message is the server's {"error": "..."} text, so callers
 * can show it straight to the user.
 *
 * @param {string} url
 * @param {{method?: string, body?: object, signal?: AbortSignal}} options
 */
export async function api(url, { method = "GET", body, signal } = {}) {
  const headers = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (method !== "GET") headers["X-CSRFToken"] = getCookie("csrftoken"); // Django's CSRF check

  const response = await fetch(url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: "same-origin",
    signal,
  });

  const data = await response.json().catch(() => ({})); // empty or non-JSON body
  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status})`);
  }
  return data;
}

/** Build a query string from an object, e.g. qs({lat: 53.8, n: 10}) -> "lat=53.8&n=10". */
export const qs = (params) => new URLSearchParams(params).toString();
