/* global __ENV, __VU */
/**
 * Optional k6 script (not run in CI). Simulates one tab: map bundle once, then 30s polls.
 * Run only against local wrangler dev — see loadtest/README.md.
 *
 *   k6 run --vus 50 --duration 2m loadtest/k6/user-session.js
 */
import http from "k6/http";
import { sleep } from "k6";

const BASE = __ENV.SIMBUS_BASE || "http://127.0.0.1:8787";
const headers = {
  Origin: "http://127.0.0.1:5173",
  "CF-Connecting-IP": `203.0.113.${__VU % 250}`,
};

export default function () {
  http.get(`${BASE}/api/network/map`, { headers });
  http.get(`${BASE}/api/network/lines`, { headers });
  http.get(`${BASE}/api/vehicles`, { headers });
  http.get(
    `${BASE}/api/stops/nearby?lat=40.643&lon=-74.077`,
    { headers },
  );
  http.get(
    `${BASE}/api/stops/monitoring?ids=200535,203614`,
    { headers },
  );
  sleep(30);
}